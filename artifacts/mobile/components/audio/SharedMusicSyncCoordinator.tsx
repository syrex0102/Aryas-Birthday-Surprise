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
  type TrackId,
} from '@/services/audio/soundtrackCatalog';
import { PRIMARY_PERMANENT_DISPLAY_NAME } from '@/services/sync/privateSpaceModel';
import {
  LISTEN_DRIFT_SEEK_COOLDOWN_MS,
  MUSIC_PLAYBACK_RECORD_ID,
  MUSIC_PLAYBACK_RECORD_TYPE,
  MUSIC_PLAYLIST_RECORD_ID,
  MUSIC_PLAYLIST_RECORD_TYPE,
  buildMusicPlaybackPayload,
  buildMusicPlaylistPayload,
  computeListenTargetPositionSec,
  shouldAcceptListenSync,
  shouldSeekForDrift,
  type ListenSyncKind,
  type ListenSyncOrderState,
} from '@/services/audio/sharedMusicModel';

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
    isPlaying,
    seekRevision,
    stopRevision,
    listeningTogetherOn,
    setListeningTogetherOn,
    setSyncingTogether,
    setListenTogetherPartner,
    registerListenTogetherToggleHandler,
    selectTrack,
    resume,
    pause,
    seekTo,
    getLivePositionSec,
    favoriteTrackIds,
  } = useMusicPlayer();

  const stateRef = useRef({
    currentTrackId,
    currentTrackTitle: currentTrack.title,
    isPlaying,
    listeningTogetherOn,
    stopRevision,
    callPhase: callState.phase,
    unlocked,
  });
  stateRef.current = {
    currentTrackId,
    currentTrackTitle: currentTrack.title,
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
  const remoteOrderBySenderRef = useRef(new Map<string, ListenSyncOrderState>());
  const lastLiveReceivedAtRef = useRef(new Map<string, number>());
  const applyingRemoteCountRef = useRef(0);
  const applyGenerationRef = useRef(0);
  const lastRemoteAppliedRef = useRef<{
    trackId: string;
    isPlaying: boolean;
    atMs: number;
  } | null>(null);
  const lastPublishedStopRevisionRef = useRef(stopRevision);
  const lastLocalPublishAtRef = useRef(0);
  const lastRemoteSnapshotRef = useRef<{ trackId: string; isPlaying: boolean } | null>(null);
  const lastRemoteSeekAtRef = useRef(0);
  const lastPublishedSeekRevisionRef = useRef(seekRevision);
  const userLeftAtRef = useRef(0);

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
      },
    ): LiveListenSyncPayload | null => {
      const id = privateSpace?.identity;
      if (!id || (id.role !== 'primary' && id.role !== 'paired')) return null;
      const myRole = id.role;
      const senderName = resolveSenderName(myRole);
      outSeqRef.current += 1;
      const trackId = overrides?.trackId ?? stateRef.current.currentTrackId;
      const positionSec =
        overrides?.positionSec !== undefined
          ? Math.max(0, overrides.positionSec)
          : Math.max(0, livePositionRef.current());
      return {
        sessionId: sessionIdRef.current,
        seq: outSeqRef.current,
        trackId,
        trackTitle:
          overrides?.trackTitle ??
          (trackId === stateRef.current.currentTrackId
            ? stateRef.current.currentTrackTitle
            : OUR_SOUNDTRACK_TRACKS.find((t) => t.id === trackId)?.title ?? ''),
        isPlaying: overrides?.isPlaying ?? stateRef.current.isPlaying,
        positionSec,
        senderName,
        senderDeviceId: id.deviceId,
        senderRole: myRole,
        sentAtMs: Date.now(),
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

      const orderNext: ListenSyncOrderState = {
        sessionId: payload.sessionId || 'legacy',
        seq: Number.isFinite(payload.seq) ? payload.seq : 0,
        sentAtMs: payload.sentAtMs,
        origin,
      };
      const previous = remoteOrderBySenderRef.current.get(senderKey) ?? null;
      if (!shouldAcceptListenSync({ previous, next: orderNext })) return false;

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
      // change. If the incoming state is the old partner state and not the new
      // local action, ignore it; a genuinely new partner action still wins.
      const lastRemoteSnap = lastRemoteSnapshotRef.current;
      if (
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

      const track = OUR_SOUNDTRACK_TRACKS.find((t) => t.id === payload.trackId);
      if (!track) {
        // Unknown song ID: do not play another song in its place.
        setListenTogetherPartner(null);
        return false;
      }

      const kind: ListenSyncKind = payload.kind === 'stop' ? 'stop' : 'state';
      const isPlayingTarget = kind === 'stop' ? false : Boolean(payload.isPlaying);
      lastRemoteSnapshotRef.current = { trackId: track.id, isPlaying: isPlayingTarget };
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
      try {
        setListeningTogetherOn(true);
        if (kind === 'stop') {
          pause();
          if (generation !== applyGenerationRef.current) return true;
          await seekTo(0);
          return true;
        }

        if (stateRef.current.currentTrackId !== track.id) {
          await selectTrack(track.id as TrackId, {
            autoplay: isPlayingTarget,
            startPositionSec: targetPos,
            explicitUserChoice: true,
          });
          return true;
        }

        if (isPlayingTarget !== stateRef.current.isPlaying) {
          if (isPlayingTarget) {
            await resume();
          } else {
            pause();
          }
          if (generation !== applyGenerationRef.current) return true;
        }

        const livePos = livePositionRef.current();
        const driftTooLarge = shouldSeekForDrift(livePos, targetPos);
        const cooldownElapsed = Date.now() - lastRemoteSeekAtRef.current >= LISTEN_DRIFT_SEEK_COOLDOWN_MS;
        // Never interrupt smooth local playback with micro-seeks on Android ExoPlayer!
        if (!isPlayingTarget) {
          if (Math.abs(livePos - targetPos) > 0.75) {
            lastRemoteSeekAtRef.current = Date.now();
            await seekTo(targetPos);
          }
        } else if (driftTooLarge && cooldownElapsed) {
          lastRemoteSeekAtRef.current = Date.now();
          await seekTo(targetPos);
        }
        return true;
      } finally {
        applyingRemoteCountRef.current = Math.max(0, applyingRemoteCountRef.current - 1);
      }
    },
    [
      pause,
      privateSpace?.identity,
      resume,
      seekTo,
      selectTrack,
      setListenTogetherPartner,
      setListeningTogetherOn,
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

        // Sync ON: if the partner is already playing, join that session first.
        let joinedPartner = false;
        if (sharedRecords && sharedRecords.length > 0) {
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
            if (Date.now() - sentAtMs <= Math.min(STORED_STATE_MAX_AGE_MS, STORED_STATE_MAX_AGE_FOR_JOIN_MS)) {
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

        if (!joinedPartner) {
          setListeningTogetherOn(true);
          if (!stateRef.current.isPlaying) {
            await resume();
            await delay(80);
          }
        }

        const payload = buildPayload(true, 'state');
        if (!payload) return;
        await broadcastListenSync(payload, true);
        await publishSharedMusicRecords(payload);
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
    setSyncingTogether,
    sharedRecords,
  ]);

  // Push local track / play / pause / stop / seek updates immediately while Sync is ON.
  // Remote-applied state & remote-applied seeks are skipped so phones never ping-pong!
  useEffect(() => {
    if (!listeningTogetherOn || !unlocked || !identity || !broadcastListenSync) {
      lastPublishedStopRevisionRef.current = stopRevision;
      lastPublishedSeekRevisionRef.current = seekRevision;
      return;
    }
    if (applyingRemoteCountRef.current > 0) {
      lastPublishedSeekRevisionRef.current = seekRevision;
      return;
    }

    const kind: ListenSyncKind =
      stopRevision !== lastPublishedStopRevisionRef.current ? 'stop' : 'state';
    const seekChanged = seekRevision !== lastPublishedSeekRevisionRef.current;

    const lastRemote = lastRemoteAppliedRef.current;
    const withinRemoteWindow =
      lastRemote !== null && Date.now() - lastRemote.atMs < REMOTE_APPLY_SUPPRESS_MS;
    const matchesRemoteEcho =
      withinRemoteWindow &&
      lastRemote.trackId === currentTrackId &&
      lastRemote.isPlaying === isPlaying;
    // Ignore echo caused by a remote seek triggering seekRevision right after applyingRemoteCount drops to 0
    const isRemoteSeekEcho =
      seekChanged && Date.now() - lastRemoteSeekAtRef.current < REMOTE_APPLY_SUPPRESS_MS;

    if (matchesRemoteEcho || isRemoteSeekEcho) {
      lastPublishedStopRevisionRef.current = stopRevision;
      lastPublishedSeekRevisionRef.current = seekRevision;
      return;
    }

    lastPublishedStopRevisionRef.current = stopRevision;
    lastPublishedSeekRevisionRef.current = seekRevision;
    const payload = buildPayload(true, kind);
    if (!payload) return;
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
      if (applyingRemoteCountRef.current > 0) return;
      const payload = buildPayload(true, 'state');
      if (!payload) return;
      tick += 1;
      const persist = tick % 3 === 0;
      void broadcastListenSync(payload, persist).catch(() => undefined);
      if (persist) {
        void publishSharedMusicRecords(payload);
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

  // Clear Listen Together cleanly if the vault locks
  useEffect(() => {
    if (!unlocked && stateRef.current.listeningTogetherOn) {
      setListeningTogetherOn(false);
      setListenTogetherPartner(null);
    }
  }, [setListenTogetherPartner, setListeningTogetherOn, unlocked]);

  return null;
}
