import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import {
  useOptionalPrivateSpace,
  type LiveListenSyncPayload,
} from '@/context/PrivateSpaceContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { isVaultSyncConfigured } from '@/modules/private-vault/VaultSyncService';
import { useCallManager } from '@/services/calls/CallManagerContext';
import {
  OUR_SOUNDTRACK_TRACKS,
  SOUNDTRACK_TRACKS,
  type TrackId,
} from '@/services/audio/soundtrackCatalog';
import { PRIMARY_PERMANENT_DISPLAY_NAME } from '@/services/sync/privateSpaceModel';
import {
  LISTEN_DRIFT_HARD_SEEK_MS,
  LISTEN_DRIFT_SEEK_COOLDOWN_MS,
  LISTEN_TIGHT_SEEK_COOLDOWN_MS,
  MUSIC_PLAYBACK_RECORD_ID,
  MUSIC_PLAYBACK_RECORD_TYPE,
  MUSIC_PLAYLIST_RECORD_ID,
  MUSIC_PLAYLIST_RECORD_TYPE,
  buildMusicPlaybackPayload,
  buildMusicPlaylistPayload,
  computeClockOffsetSample,
  computeDriftCorrectionAction,
  computeListenTargetPositionSec,
  computeLocalDelayUntilExecutionMs,
  computeScheduledExecuteAtMs,
  pickPartnerPlayback,
  selectBestClockOffsetMs,
  shouldAcceptListenSync,
  shouldRemoteWinSimultaneousSync,
  type ClockOffsetSample,
  type ListenSyncKind,
  type ListenSyncOrderState,
} from '@/services/audio/sharedMusicModel';
import { shouldSuppressRemoteEcho } from '@/services/audio/singlePlayerLifecycle';

const DRIFT_PULSE_INTERVAL_MS = 4500;
const REMOTE_APPLY_SUPPRESS_MS = 2200;
const STORED_STATE_MAX_AGE_MS = 180_000;
const STORED_STATE_MAX_AGE_FOR_JOIN_MS = 10 * 60_000;

function createSessionId(): string {
  return `listen-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Coordinates app-wide real-time & persistent E2EE Listen Together sync across
 * linked phones without interrupting calls or creating echo feedback loops.
 *
 * Playback authority is last-writer-wins per sender session + sequence number.
 * Wall-clock timestamps are never used to reject live updates because the two
 * phones can have different clocks.
 */
export function SharedMusicSyncCoordinator() {
  const { unlocked } = usePrivateAccess();
  const privateSpace = useOptionalPrivateSpace();
  const { callState } = useCallManager();
  const {
    currentTrack,
    currentTrackId,
    playbackStatus,
    isPlaying,
    seekRevision,
    stopRevision,
    listeningTogetherOn,
    setListeningTogetherOn,
    setSyncingTogether,
    setSyncDriftMs,
    setSyncRttMs,
    applySyncRateMultiplier,
    setListenTogetherPartner,
    registerListenTogetherToggleHandler,
    selectTrack,
    resume,
    pause,
    stop,
    seekTo,
    getLivePositionSec,
    favoriteTrackIds,
  } = useMusicPlayer();

  const stateRef = useRef({
    currentTrackId,
    currentTrackTitle: currentTrack.title,
    playbackStatus,
    isPlaying,
    listeningTogetherOn,
    stopRevision,
    callPhase: callState.phase,
    unlocked,
  });
  stateRef.current = {
    currentTrackId,
    currentTrackTitle: currentTrack.title,
    playbackStatus,
    isPlaying,
    listeningTogetherOn,
    stopRevision,
    callPhase: callState.phase,
    unlocked,
  };

  const livePositionRef = useRef(getLivePositionSec);
  livePositionRef.current = getLivePositionSec;

  const sessionIdRef = useRef<string>(createSessionId());
  const outSeqRef = useRef(0);
  const highestEpochRef = useRef(0);
  const globalOrderRef = useRef<ListenSyncOrderState | null>(null);
  const remoteOrderBySenderRef = useRef(new Map<string, ListenSyncOrderState>());
  const lastLiveReceivedAtRef = useRef(new Map<string, number>());
  const applyingRemoteCountRef = useRef(0);
  const applyGenerationRef = useRef(0);
  const lastRemoteAppliedRef = useRef<{
    trackId: string;
    isPlaying: boolean;
    atMs: number;
  } | null>(null);
  const pendingRemoteEchoGuardRef = useRef<{
    trackId: string;
    isPlaying: boolean;
    expiresAtMs: number;
  } | null>(null);
  const lastPublishedTrackIdRef = useRef<string | null>(null);
  const lastPublishedStopRevisionRef = useRef(stopRevision);
  const lastLocalPublishAtRef = useRef(0);
  const lastSyncOnAtRef = useRef(0);
  const lastRemoteSnapshotRef = useRef<{ trackId: string; isPlaying: boolean } | null>(null);
  const latestPartnerPayloadRef = useRef<{
    payload: LiveListenSyncPayload;
    receivedAtMs: number;
  } | null>(null);
  const lastRemoteSeekAtRef = useRef(0);
  const lastPublishedSeekRevisionRef = useRef(seekRevision);
  const userLeftAtRef = useRef(0);
  const pingSamplesRef = useRef<ClockOffsetSample[]>([]);
  const clockOffsetRef = useRef<{ offsetMs: number; rttMs: number; valid: boolean }>({
    offsetMs: 0,
    rttMs: 0,
    valid: false,
  });
  const processedActionIdsRef = useRef<string[]>([]);

  const resolveSenderName = useCallback(
    (role: 'primary' | 'paired') =>
      role === 'primary'
        ? PRIMARY_PERMANENT_DISPLAY_NAME
        : privateSpace?.myDisplayName?.trim() ||
          privateSpace?.pairIdentity?.pairedPermanentName ||
          'Arya',
    [privateSpace?.myDisplayName, privateSpace?.pairIdentity?.pairedPermanentName],
  );

  const buildPayload = useCallback(
    (
      active: boolean,
      kind: ListenSyncKind = 'state',
      overrides?: {
        trackId?: TrackId;
        trackTitle?: string;
        isPlaying?: boolean;
        positionSec?: number;
        executeAtMs?: number;
        pingId?: string;
        t0Ms?: number;
        t1Ms?: number;
      },
    ): LiveListenSyncPayload | null => {
      const id = privateSpace?.identity;
      if (!id || (id.role !== 'primary' && id.role !== 'paired')) return null;
      const myRole = id.role;
      const senderName = resolveSenderName(myRole);
      outSeqRef.current += 1;
      const nowMs = Date.now();
      const isCommand = kind === 'state' || kind === 'seek' || kind === 'stop';
      const epoch = isCommand ? ++highestEpochRef.current : highestEpochRef.current;
      const trackId = overrides?.trackId ?? stateRef.current.currentTrackId;
      const positionSec =
        overrides?.positionSec !== undefined
          ? Math.max(0, overrides.positionSec)
          : Math.max(0, livePositionRef.current());
      return {
        sessionId: sessionIdRef.current,
        seq: outSeqRef.current,
        actionId: isCommand ? `${sessionIdRef.current}-${outSeqRef.current}-${nowMs.toString(36)}` : undefined,
        epoch,
        trackId,
        trackTitle:
          overrides?.trackTitle ??
          (trackId === stateRef.current.currentTrackId
            ? stateRef.current.currentTrackTitle
            : SOUNDTRACK_TRACKS.find((t) => t.id === trackId)?.title ?? ''),
        isPlaying: overrides?.isPlaying ?? stateRef.current.isPlaying,
        positionSec,
        senderName,
        senderDeviceId: id.deviceId,
        senderRole: myRole,
        sentAtMs: nowMs,
        executeAtMs: overrides?.executeAtMs,
        pingId: overrides?.pingId,
        t0Ms: overrides?.t0Ms,
        t1Ms: overrides?.t1Ms,
        active,
        kind,
        origin: 'live',
      };
    },
    [privateSpace?.identity, resolveSenderName],
  );

  // Persist the shared playback and playlist as encrypted shared records so the
  // partner phone can see and join the last shared song after any restart.
  const publishSharedMusicRecords = useCallback(
    async (payload: LiveListenSyncPayload) => {
      const id = privateSpace?.identity;
      const upsert = privateSpace?.upsertSharedFeature;
      if (!id || (id.role !== 'primary' && id.role !== 'paired') || !upsert) return;
      const playback = buildMusicPlaybackPayload({
        trackId: payload.trackId,
        trackTitle: payload.trackTitle,
        isPlaying: payload.active && payload.kind !== 'stop' && payload.isPlaying,
        positionSec: payload.kind === 'stop' ? 0 : payload.positionSec,
        senderName: payload.senderName,
        senderRole: id.role,
        senderDeviceId: id.deviceId,
        updatedAtIso: new Date(payload.sentAtMs).toISOString(),
      });
      await upsert(
        MUSIC_PLAYBACK_RECORD_TYPE,
        MUSIC_PLAYBACK_RECORD_ID,
        playback as unknown as Record<string, unknown>,
      ).catch(() => undefined);
      const playlist = buildMusicPlaylistPayload({
        trackIds: favoriteTrackIds,
        authorName: payload.senderName,
      });
      await upsert(
        MUSIC_PLAYLIST_RECORD_TYPE,
        MUSIC_PLAYLIST_RECORD_ID,
        playlist as unknown as Record<string, unknown>,
      ).catch(() => undefined);
    },
    [favoriteTrackIds, privateSpace?.identity, privateSpace?.upsertSharedFeature],
  );

  const applyRemoteListenSync = useCallback(
    async (payload: LiveListenSyncPayload, options?: { force?: boolean }): Promise<boolean> => {
      const id = privateSpace?.identity;
      if (!id || !stateRef.current.unlocked) return false;
      if (payload.senderDeviceId.toLowerCase() === id.deviceId.toLowerCase()) return false;
      const senderKey = payload.senderDeviceId.toLowerCase();
      const origin = payload.origin === 'persisted' ? 'persisted' : 'live';
      const now = Date.now();

      // Handle NTP ping/pong clock calibration immediately without altering playback
      if (payload.kind === 'ping' && origin === 'live') {
        const tx = privateSpace?.broadcastListenSync;
        if (tx && payload.pingId && typeof payload.t0Ms === 'number') {
          const pongPayload = buildPayload(stateRef.current.listeningTogetherOn, 'pong', {
            pingId: payload.pingId,
            t0Ms: payload.t0Ms,
            t1Ms: now,
          });
          if (pongPayload) {
            void tx(pongPayload, false).catch(() => undefined);
          }
        }
        return false;
      }
      if (payload.kind === 'pong' && origin === 'live') {
        if (typeof payload.t0Ms === 'number' && typeof payload.t1Ms === 'number') {
          const sample = computeClockOffsetSample({
            t0LocalMs: payload.t0Ms,
            t1RemoteMs: payload.t1Ms,
            t2LocalMs: now,
          });
          if (sample) {
            pingSamplesRef.current = [...pingSamplesRef.current.slice(-7), sample];
            const best = selectBestClockOffsetMs(pingSamplesRef.current);
            clockOffsetRef.current = {
              offsetMs: best.offsetMs,
              rttMs: best.rttMs,
              valid: true,
            };
            setSyncRttMs(best.rttMs);
          }
        }
        return false;
      }

      if (payload.actionId && origin === 'live' && !options?.force) {
        if (processedActionIdsRef.current.includes(payload.actionId)) {
          return false;
        }
        processedActionIdsRef.current = [
          ...processedActionIdsRef.current.slice(-199),
          payload.actionId,
        ];
      }

      const orderNext: ListenSyncOrderState = {
        sessionId: payload.sessionId || 'legacy',
        seq: Number.isFinite(payload.seq) ? payload.seq : 0,
        epoch: typeof payload.epoch === 'number' && payload.epoch > 0 ? payload.epoch : undefined,
        senderDeviceId: payload.senderDeviceId,
        sentAtMs: payload.sentAtMs,
        origin,
      };
      const previous = remoteOrderBySenderRef.current.get(senderKey) ?? null;
      if (!shouldAcceptListenSync({ previous, next: orderNext })) return false;
      // Reject stale lower-epoch packets globally (even across drift pulses / echoes / reconnect snapshots!)
      if (
        orderNext.epoch &&
        globalOrderRef.current?.epoch &&
        !shouldAcceptListenSync({ previous: globalOrderRef.current, next: orderNext })
      ) {
        return false;
      }

      // Always keep the latest partner track cached (even while Sync is OFF) so
      // tapping Sync On or Join IMMEDIATELY adopts the partner's active song!
      const partnerTrackMeta = SOUNDTRACK_TRACKS.find((t) => t.id === payload.trackId);
      if (!payload.active) {
        latestPartnerPayloadRef.current = null;
        if (!stateRef.current.listeningTogetherOn && !options?.force) {
          setListenTogetherPartner(null);
          return false;
        }
      } else if (partnerTrackMeta && (origin === 'live' || now - payload.sentAtMs <= STORED_STATE_MAX_AGE_FOR_JOIN_MS)) {
        const cachedPos = computeListenTargetPositionSec({
          positionSec: payload.positionSec,
          isPlaying: Boolean(payload.isPlaying),
          sentAtMs: payload.sentAtMs,
          receivedAtMs: now,
          origin,
          durationSec: partnerTrackMeta.expectedDurationSec,
        });
        latestPartnerPayloadRef.current = { payload, receivedAtMs: now };
        if (origin === 'live') {
          lastLiveReceivedAtRef.current.set(senderKey, now);
        }
        setListenTogetherPartner({
          senderName: payload.senderName,
          trackId: partnerTrackMeta.id as TrackId,
          trackTitle: partnerTrackMeta.title,
          isPlaying: payload.kind === 'stop' ? false : Boolean(payload.isPlaying),
          estimatedPos: cachedPos,
          sentAtMs: now,
        });
      }

      // Sync OFF means this phone is independent. Never hijack playback and
      // never consume the partner's order while Sync is OFF, so joining later works.
      if (!stateRef.current.listeningTogetherOn && !options?.force) return false;

      if (origin === 'persisted' && !options?.force) {
        const lastLiveAt = lastLiveReceivedAtRef.current.get(senderKey) ?? 0;
        if (now - lastLiveAt < 60_000) return false;
        if (now - payload.sentAtMs > STORED_STATE_MAX_AGE_MS) return false;
      } else if (origin === 'live') {
        lastLiveReceivedAtRef.current.set(senderKey, now);
      }

      // Guard against an in-flight old drift pulse arriving just after a local
      // change — EXCEPT when both phones just tapped Sync ON simultaneously,
      // in which case deterministic deviceId tie-breaking makes both converge!
      const lastRemoteSnap = lastRemoteSnapshotRef.current;
      const simultaneousWinner = shouldRemoteWinSimultaneousSync({
        localDeviceId: id.deviceId,
        incomingDeviceId: payload.senderDeviceId,
        localTrackId: stateRef.current.currentTrackId,
        incomingTrackId: payload.trackId,
        localStartedAtMs: lastSyncOnAtRef.current,
        receivedAtMs: now,
      });
      if (
        !simultaneousWinner &&
        origin === 'live' &&
        lastRemoteSnap &&
        Date.now() - lastLocalPublishAtRef.current < 700 &&
        payload.trackId === lastRemoteSnap.trackId &&
        Boolean(payload.isPlaying) === lastRemoteSnap.isPlaying &&
        (payload.trackId !== stateRef.current.currentTrackId ||
          Boolean(payload.isPlaying) !== stateRef.current.isPlaying)
      ) {
        return false;
      }

      if (!payload.active) {
        remoteOrderBySenderRef.current.set(senderKey, orderNext);
        lastRemoteSnapshotRef.current = null;
        if (stateRef.current.listeningTogetherOn) {
          setListeningTogetherOn(false);
          setListenTogetherPartner(null);
        }
        return true;
      }

      remoteOrderBySenderRef.current.set(senderKey, orderNext);
      if (orderNext.epoch) {
        highestEpochRef.current = Math.max(highestEpochRef.current, orderNext.epoch);
        globalOrderRef.current = orderNext;
      }

      const track = SOUNDTRACK_TRACKS.find((t) => t.id === payload.trackId);
      if (!track) {
        // Unknown song ID: do not play another song in its place.
        setListenTogetherPartner(null);
        return false;
      }

      const kind: ListenSyncKind =
        payload.kind === 'stop' ? 'stop' : payload.kind === 'seek' ? 'seek' : 'state';
      const isPlayingTarget = kind === 'stop' ? false : Boolean(payload.isPlaying);
      lastRemoteSnapshotRef.current = { trackId: track.id, isPlaying: isPlayingTarget };
      const measuredHalfRttSec =
        clockOffsetRef.current.valid && clockOffsetRef.current.rttMs > 0
          ? Math.min(0.45, clockOffsetRef.current.rttMs / 2000)
          : undefined;
      const targetPos =
        kind === 'stop'
          ? 0
          : computeListenTargetPositionSec({
              positionSec: payload.positionSec,
              isPlaying: isPlayingTarget,
              sentAtMs: payload.sentAtMs,
              receivedAtMs: now,
              origin,
              durationSec: track.expectedDurationSec,
              latencyCompSec: measuredHalfRttSec,
            });

      setListenTogetherPartner({
        senderName: payload.senderName,
        trackId: track.id as TrackId,
        trackTitle: track.title,
        isPlaying: isPlayingTarget,
        estimatedPos: targetPos,
        sentAtMs: now,
      });

      // Never hijack audio hardware while on a voice/video call
      if (stateRef.current.callPhase !== 'idle') return true;

      const generation = ++applyGenerationRef.current;
      applyingRemoteCountRef.current += 1;
      lastRemoteAppliedRef.current = {
        trackId: track.id,
        isPlaying: isPlayingTarget,
        atMs: now,
      };
      pendingRemoteEchoGuardRef.current = {
        trackId: track.id,
        isPlaying: isPlayingTarget,
        expiresAtMs: now + 5500,
      };
      try {
        setListeningTogetherOn(true);
        if (kind === 'stop') {
          applySyncRateMultiplier(1);
          setSyncDriftMs(0);
          await stop();
          return true;
        }

        const scheduledDelayMs =
          origin === 'live' &&
          clockOffsetRef.current.valid &&
          typeof payload.executeAtMs === 'number'
            ? computeLocalDelayUntilExecutionMs({
                executeAtMs: payload.executeAtMs,
                nowLocalMs: Date.now(),
                clockOffsetMs: clockOffsetRef.current.offsetMs,
              })
            : 0;

        if (stateRef.current.currentTrackId !== track.id) {
          applySyncRateMultiplier(1);
          // Preload cleanly at targetPos so scheduled start lands seamlessly without pausing partner
          const waitStartAt = Date.now();
          await selectTrack(track.id as TrackId, {
            autoplay: isPlayingTarget && scheduledDelayMs <= 40,
            startPositionSec: targetPos >= 1 ? targetPos : 0,
            explicitUserChoice: true,
            skipCrossfade: true,
          });
          if (generation !== applyGenerationRef.current) return true;
          if (isPlayingTarget && scheduledDelayMs > 40) {
            const elapsedPreloadMs = Date.now() - waitStartAt;
            const remainingMs = Math.max(0, Math.min(500, scheduledDelayMs - elapsedPreloadMs));
            if (remainingMs > 15) {
              await delay(remainingMs);
              if (generation !== applyGenerationRef.current) return true;
            }
            const extraLeadSec = Math.max(0, (Date.now() - now) / 1000);
            if (extraLeadSec >= 0.25 && targetPos + extraLeadSec < track.expectedDurationSec - 1) {
              await seekTo(targetPos + extraLeadSec);
              if (generation !== applyGenerationRef.current) return true;
            }
            await resume();
          }
          setSyncDriftMs(0);
          return true;
        }

        // Never interrupt a player that is currently mid-load on the exact same track!
        const currentlyLoading = stateRef.current.playbackStatus === 'loading';
        if (!currentlyLoading && isPlayingTarget !== stateRef.current.isPlaying) {
          if (scheduledDelayMs > 25 && isPlayingTarget) {
            await delay(Math.min(450, scheduledDelayMs));
            if (generation !== applyGenerationRef.current) return true;
          }
          if (isPlayingTarget) {
            await resume();
          } else {
            applySyncRateMultiplier(1);
            pause();
          }
          if (generation !== applyGenerationRef.current) return true;
        }

        if (currentlyLoading) {
          return true;
        }

        const elapsedSinceArrivalSec = isPlayingTarget ? Math.max(0, (Date.now() - now) / 1000) : 0;
        const adjustedTargetPos = Math.min(
          Math.max(0, track.expectedDurationSec - 0.25),
          targetPos + elapsedSinceArrivalSec,
        );
        const livePos = livePositionRef.current();
        const driftAction = computeDriftCorrectionAction({
          currentPosSec: livePos,
          targetPosSec: adjustedTargetPos,
          isPlaying: isPlayingTarget,
          lastSeekAtMs: lastRemoteSeekAtRef.current,
          nowMs: Date.now(),
          cooldownMs:
            origin === 'live' ? LISTEN_TIGHT_SEEK_COOLDOWN_MS : LISTEN_DRIFT_SEEK_COOLDOWN_MS,
        });
        setSyncDriftMs(driftAction.driftMs);

        // Explicit partner seek -> clean seek when offset > 120ms; ongoing drift ->
        // gentle 0.97..1.03 rate nudge (25-150ms) and clean seek >150ms with zero pause!
        if (kind === 'seek') {
          applySyncRateMultiplier(1);
          if (Math.abs(driftAction.driftMs) > 120) {
            lastRemoteSeekAtRef.current = Date.now();
            await seekTo(adjustedTargetPos);
          }
        } else if (driftAction.kind === 'hard_seek') {
          applySyncRateMultiplier(1);
          lastRemoteSeekAtRef.current = Date.now();
          await seekTo(driftAction.targetPosSec);
        } else if (driftAction.kind === 'rate_nudge') {
          applySyncRateMultiplier(driftAction.targetRate);
        } else {
          applySyncRateMultiplier(1);
        }
        return true;
      } finally {
        applyingRemoteCountRef.current = Math.max(0, applyingRemoteCountRef.current - 1);
      }
    },
    [
      applySyncRateMultiplier,
      buildPayload,
      pause,
      privateSpace?.broadcastListenSync,
      privateSpace?.identity,
      resume,
      seekTo,
      selectTrack,
      setListenTogetherPartner,
      setListeningTogetherOn,
      setSyncDriftMs,
      setSyncRttMs,
      stop,
    ],
  );

  const registerListenSyncListener = privateSpace?.registerListenSyncListener;
  const broadcastListenSync = privateSpace?.broadcastListenSync;
  const identity = privateSpace?.identity ?? null;
  const authorsByDeviceId = privateSpace?.authorsByDeviceId;
  const sharedRecords = privateSpace?.sharedRecords;

  // Subscribe to real-time & sync-derived Listen Together events
  useEffect(() => {
    if (!registerListenSyncListener) return;
    return registerListenSyncListener((payload) => {
      void applyRemoteListenSync(payload).catch(() => undefined);
    });
  }, [applyRemoteListenSync, registerListenSyncListener]);

  // Register global Share Now / Sharing On toggle handler for Melody tab & MiniPlayer
  useEffect(() => {
    const handler = async () => {
      if (!identity || (identity.role !== 'primary' && identity.role !== 'paired')) {
        Alert.alert(
          'Pair Devices First',
          'Unlock your vault and link another phone first so shared music plays on both phones.',
        );
        return;
      }
      if (!isVaultSyncConfigured()) {
        Alert.alert('Sync Unavailable', 'This offline build does not have a sync service configured.');
        return;
      }
      const partnerCount = Object.values(authorsByDeviceId ?? {}).filter(
        (a) => a.deviceId.toLowerCase() !== identity.deviceId.toLowerCase() && Boolean(a.signalIdentityKey),
      ).length;
      const nextOn = !stateRef.current.listeningTogetherOn;
      if (nextOn && partnerCount === 0) {
        Alert.alert(
          'No Linked Partner Online Yet',
          'Link your partner phone in Messenger / Devices and unlock it once so both phones share encryption keys for Listen Together.',
        );
        return;
      }
      if (!broadcastListenSync) return;

      setSyncingTogether(true);
      try {
        if (!nextOn) {
          userLeftAtRef.current = Date.now();
          setListeningTogetherOn(false);
          setListenTogetherPartner(null);
          const offPayload = buildPayload(false);
          if (offPayload) {
            await broadcastListenSync(offPayload, true);
            await publishSharedMusicRecords(offPayload);
          }
          return;
        }

        // Sync ON: ALWAYS adopt an active partner session first so both phones
        // immediately land on the exact same song!
        lastSyncOnAtRef.current = Date.now();
        let joinedPartner = false;

        // 1) Prefer fresh cached live partner event (zero network delay)
        const cached = latestPartnerPayloadRef.current;
        if (
          cached &&
          cached.payload.active !== false &&
          Date.now() - cached.receivedAtMs <= 120_000
        ) {
          setListeningTogetherOn(true);
          joinedPartner = await applyRemoteListenSync(cached.payload, { force: true });
          if (joinedPartner) await delay(80);
        }

        // 2) Next check persisted listening_state record from partner device
        if (!joinedPartner && sharedRecords && sharedRecords.length > 0) {
          const record = sharedRecords
            .filter(
              (r) =>
                r.recordType === 'listening_state' &&
                !r.deletedAt &&
                r.ownerDeviceId.toLowerCase() !== identity.deviceId.toLowerCase() &&
                r.data &&
                typeof r.data.trackId === 'string',
            )
            .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
          if (record?.data && record.data.active !== false) {
            const d = record.data as Record<string, unknown>;
            const updatedMs = Date.parse(record.updatedAt);
            const sentAtMs =
              typeof d.sentAtMs === 'number'
                ? d.sentAtMs
                : Number.isFinite(updatedMs)
                  ? updatedMs
                  : Date.now();
            if (Date.now() - sentAtMs <= STORED_STATE_MAX_AGE_FOR_JOIN_MS) {
              const candidate: LiveListenSyncPayload = {
                sessionId: typeof d.sessionId === 'string' ? d.sessionId : record.id,
                seq: typeof d.seq === 'number' ? d.seq : 0,
                trackId: d.trackId as string,
                trackTitle: typeof d.trackTitle === 'string' ? d.trackTitle : '',
                isPlaying: Boolean(d.isPlaying),
                positionSec: typeof d.positionSec === 'number' ? d.positionSec : 0,
                senderName: typeof d.senderName === 'string' ? d.senderName : 'Partner',
                senderDeviceId: record.ownerDeviceId,
                senderRole: record.ownerRole,
                sentAtMs,
                active: true,
                kind: d.kind === 'stop' ? 'stop' : 'state',
                origin: 'persisted',
              };
              setListeningTogetherOn(true);
              joinedPartner = await applyRemoteListenSync(candidate, { force: true });
              if (joinedPartner) await delay(80);
            }
          }
        }

        // 3) Fallback to music_playback record if listening_state hasn't arrived
        if (!joinedPartner && sharedRecords && sharedRecords.length > 0) {
          const fallback = pickPartnerPlayback(sharedRecords, identity.deviceId);
          const fallbackMs = fallback ? Date.parse(fallback.updatedAtIso) : 0;
          if (fallback && fallback.isPlaying && Date.now() - fallbackMs <= STORED_STATE_MAX_AGE_FOR_JOIN_MS) {
            const candidate: LiveListenSyncPayload = {
              sessionId: `pb-${fallback.senderDeviceId}`,
              seq: 0,
              trackId: fallback.trackId,
              trackTitle: fallback.trackTitle,
              isPlaying: fallback.isPlaying,
              positionSec: fallback.positionSec,
              senderName: fallback.senderName,
              senderDeviceId: fallback.senderDeviceId,
              senderRole: fallback.senderRole,
              sentAtMs: fallbackMs,
              active: true,
              kind: 'state',
              origin: 'persisted',
            };
            setListeningTogetherOn(true);
            joinedPartner = await applyRemoteListenSync(candidate, { force: true });
            if (joinedPartner) await delay(80);
          }
        }

        if (!joinedPartner) {
          setListeningTogetherOn(true);
          if (!stateRef.current.isPlaying) {
            await resume();
            await delay(80);
          }
          const payload = buildPayload(true, 'state');
          if (!payload) return;
          lastLocalPublishAtRef.current = Date.now();
          await broadcastListenSync(payload, true);
          await publishSharedMusicRecords(payload);
        } else {
          // Do NOT echo a high-epoch 'state' pulse right back onto the partner while joining —
          // that causes a spurious 1-2s glitch/seek on the partner phone! Just clear drift once settled.
          setSyncDriftMs(0);
        }
      } catch (err) {
        if (nextOn) setListeningTogetherOn(false);
        Alert.alert(
          'Listen Together Failed',
          err instanceof Error ? err.message : 'Could not sync shared playback with your partner.',
        );
      } finally {
        setSyncingTogether(false);
      }
    };

    registerListenTogetherToggleHandler(handler);
    return () => registerListenTogetherToggleHandler(null);
  }, [
    applyRemoteListenSync,
    authorsByDeviceId,
    broadcastListenSync,
    buildPayload,
    identity,
    publishSharedMusicRecords,
    registerListenTogetherToggleHandler,
    resume,
    setListenTogetherPartner,
    setListeningTogetherOn,
    setSyncDriftMs,
    setSyncingTogether,
    sharedRecords,
  ]);

  // Push local track / play / pause / stop / seek updates reliably while Sync is ON.
  // Defers while native playbackStatus === 'loading' so settled state always broadcasts
  // without dropping track switches or echoing remote buffering transitions back.
  useEffect(() => {
    if (!listeningTogetherOn || !unlocked || !identity || !broadcastListenSync) {
      lastPublishedTrackIdRef.current = currentTrackId;
      lastPublishedStopRevisionRef.current = stopRevision;
      lastPublishedSeekRevisionRef.current = seekRevision;
      return;
    }
    if (applyingRemoteCountRef.current > 0 || playbackStatus === 'loading') {
      lastPublishedSeekRevisionRef.current = seekRevision;
      return;
    }

    const seekChanged = seekRevision !== lastPublishedSeekRevisionRef.current;
    const stopChanged = stopRevision !== lastPublishedStopRevisionRef.current;
    const kind: ListenSyncKind = stopChanged
      ? 'stop'
      : seekChanged
        ? 'seek'
        : 'state';

    const nowMs = Date.now();
    const lastRemote = lastRemoteAppliedRef.current;
    const withinRemoteWindow =
      lastRemote !== null && nowMs - lastRemote.atMs < REMOTE_APPLY_SUPPRESS_MS;
    const matchesRemoteEcho =
      withinRemoteWindow &&
      (lastRemote.trackId === currentTrackId || lastRemote.isPlaying === isPlaying);
    const matchesSlowLoadRemoteEcho =
      !stopChanged &&
      !seekChanged &&
      shouldSuppressRemoteEcho({
        pendingRemote: pendingRemoteEchoGuardRef.current,
        currentTrackId,
        currentIsPlaying: isPlaying,
        nowMs,
      });
    // Ignore echo caused by a remote seek triggering seekRevision right after applyingRemoteCount drops to 0
    const isRemoteSeekEcho =
      seekChanged && nowMs - lastRemoteSeekAtRef.current < REMOTE_APPLY_SUPPRESS_MS;

    if (matchesRemoteEcho || matchesSlowLoadRemoteEcho || isRemoteSeekEcho) {
      if (
        pendingRemoteEchoGuardRef.current &&
        pendingRemoteEchoGuardRef.current.trackId === currentTrackId &&
        pendingRemoteEchoGuardRef.current.isPlaying === isPlaying
      ) {
        pendingRemoteEchoGuardRef.current = {
          ...pendingRemoteEchoGuardRef.current,
          expiresAtMs: nowMs + REMOTE_APPLY_SUPPRESS_MS,
        };
      }
      lastPublishedTrackIdRef.current = currentTrackId;
      lastPublishedStopRevisionRef.current = stopRevision;
      lastPublishedSeekRevisionRef.current = seekRevision;
      return;
    }

    pendingRemoteEchoGuardRef.current = null;
    lastPublishedTrackIdRef.current = currentTrackId;
    lastPublishedStopRevisionRef.current = stopRevision;
    lastPublishedSeekRevisionRef.current = seekRevision;
    const shouldSchedule =
      kind !== 'stop' &&
      isPlaying &&
      clockOffsetRef.current.valid;
    const executeAtMs = shouldSchedule
      ? computeScheduledExecuteAtMs({
          nowLocalMs: nowMs,
          clockOffsetMs: 0,
          rttMs: clockOffsetRef.current.rttMs,
        })
      : undefined;
    const payload = buildPayload(true, kind, executeAtMs ? { executeAtMs } : undefined);
    if (!payload) return;
    if (payload.epoch) {
      globalOrderRef.current = {
        sessionId: payload.sessionId,
        seq: payload.seq,
        epoch: payload.epoch,
        senderDeviceId: payload.senderDeviceId,
        sentAtMs: payload.sentAtMs,
        origin: 'live',
      };
    }
    lastLocalPublishAtRef.current = Date.now();
    void broadcastListenSync(payload, true).catch(() => undefined);
    void publishSharedMusicRecords(payload);
  }, [
    broadcastListenSync,
    buildPayload,
    currentTrackId,
    identity,
    isPlaying,
    listeningTogetherOn,
    playbackStatus,
    publishSharedMusicRecords,
    seekRevision,
    stopRevision,
    unlocked,
  ]);

  // Periodic drift correction pulse while playing together (every 3 seconds).
  // Every third pulse also refreshes the stored session snapshot so a phone that
  // joins later can still adopt a session that has been playing for a long time.
  useEffect(() => {
    if (!listeningTogetherOn || !isPlaying || !unlocked || !identity || !broadcastListenSync) return;
    let tick = 0;
    const timer = setInterval(() => {
      if (applyingRemoteCountRef.current > 0 || stateRef.current.playbackStatus === 'loading') return;
      if (
        lastRemoteAppliedRef.current &&
        Date.now() - lastRemoteAppliedRef.current.atMs < REMOTE_APPLY_SUPPRESS_MS
      ) {
        return;
      }
      const payload = buildPayload(true, 'state');
      if (!payload) return;
      // Drift pulses carry the CURRENT highest epoch instead of bumping it, so they NEVER
      // supersede a fresh track selection from the partner phone!
      const driftPayload: LiveListenSyncPayload = {
        ...payload,
        epoch: Math.max(0, highestEpochRef.current - 1),
      };
      tick += 1;
      const persist = tick % 3 === 0;
      void broadcastListenSync(driftPayload, persist).catch(() => undefined);
      if (persist) {
        void publishSharedMusicRecords(driftPayload);
      }
    }, DRIFT_PULSE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [
    broadcastListenSync,
    buildPayload,
    identity,
    isPlaying,
    listeningTogetherOn,
    publishSharedMusicRecords,
    unlocked,
  ]);

  // Periodic NTP clock-offset ping while listening together (0ms, 1.5s, then every 20s)
  useEffect(() => {
    if (!listeningTogetherOn || !unlocked || !identity || !broadcastListenSync) return;
    const sendPing = () => {
      const pingId = `ping-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const pingPayload = buildPayload(true, 'ping', {
        pingId,
        t0Ms: Date.now(),
      });
      if (pingPayload) {
        void broadcastListenSync(pingPayload, false).catch(() => undefined);
      }
    };
    sendPing();
    const quickTimer = setTimeout(sendPing, 1500);
    const interval = setInterval(sendPing, 20_000);
    return () => {
      clearTimeout(quickTimer);
      clearInterval(interval);
    };
  }, [broadcastListenSync, buildPayload, identity, listeningTogetherOn, unlocked]);

  // Clear Listen Together cleanly if the vault locks
  useEffect(() => {
    if (!unlocked && stateRef.current.listeningTogetherOn) {
      applySyncRateMultiplier(1);
      setSyncDriftMs(null);
      setSyncRttMs(null);
      setListeningTogetherOn(false);
      setListenTogetherPartner(null);
    }
  }, [applySyncRateMultiplier, setListenTogetherPartner, setListeningTogetherOn, setSyncDriftMs, setSyncRttMs, unlocked]);

  return null;
}
