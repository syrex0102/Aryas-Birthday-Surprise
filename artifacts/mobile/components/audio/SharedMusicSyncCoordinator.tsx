import { useCallback, useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import {
  useOptionalPrivateSpace,
  type LiveListenSyncPayload,
} from '@/context/PrivateSpaceContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { isVaultSyncConfigured } from '@/modules/private-vault/VaultSyncService';
import { useCallManager } from '@/services/calls/CallManagerContext';
import { PlaybackProgressStore } from '@/context/PlaybackProgressStore';
import {
  OUR_SOUNDTRACK_TRACKS,
  type TrackId,
} from '@/services/audio/soundtrackCatalog';
import { PRIMARY_PERMANENT_DISPLAY_NAME } from '@/services/sync/privateSpaceModel';
import {
  MUSIC_PLAYBACK_RECORD_ID,
  MUSIC_PLAYBACK_RECORD_TYPE,
  MUSIC_PLAYLIST_RECORD_ID,
  MUSIC_PLAYLIST_RECORD_TYPE,
  buildMusicPlaybackPayload,
  buildMusicPlaylistPayload,
} from '@/services/audio/sharedMusicModel';

/**
 * Coordinates app-wide real-time & persistent E2EE Listen Together sync across
 * linked phones without interrupting calls or creating echo feedback loops.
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
    listeningTogetherOn,
    setListeningTogetherOn,
    setSyncingTogether,
    setListenTogetherPartner,
    registerListenTogetherToggleHandler,
    selectTrack,
    resume,
    pause,
    seekTo,
    favoriteTrackIds,
  } = useMusicPlayer();

  const stateRef = useRef({
    currentTrackId,
    currentTrackTitle: currentTrack.title,
    isPlaying,
    listeningTogetherOn,
    callPhase: callState.phase,
    unlocked,
  });
  stateRef.current = {
    currentTrackId,
    currentTrackTitle: currentTrack.title,
    isPlaying,
    listeningTogetherOn,
    callPhase: callState.phase,
    unlocked,
  };

  const sessionIdRef = useRef<string>('pair-listen-room');
  const outSeqRef = useRef(0);
  const lastRemoteSentAtByDeviceRef = useRef(new Map<string, number>());
  const applyingRemoteUntilRef = useRef(0);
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
    (active: boolean): LiveListenSyncPayload | null => {
      const id = privateSpace?.identity;
      if (!id || (id.role !== 'primary' && id.role !== 'paired')) return null;
      const myRole = id.role;
      const senderName = resolveSenderName(myRole);
      outSeqRef.current += 1;
      const snap = PlaybackProgressStore.getSnapshot();
      return {
        sessionId: sessionIdRef.current,
        seq: outSeqRef.current,
        trackId: stateRef.current.currentTrackId,
        trackTitle: stateRef.current.currentTrackTitle,
        isPlaying: stateRef.current.isPlaying,
        positionSec: Math.max(0, snap.currentTime),
        senderName,
        senderDeviceId: id.deviceId,
        senderRole: myRole,
        sentAtMs: Date.now(),
        active,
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
        isPlaying: payload.active && payload.isPlaying,
        positionSec: payload.positionSec,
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
    async (payload: LiveListenSyncPayload) => {
      const id = privateSpace?.identity;
      if (!id || !stateRef.current.unlocked) return;
      if (payload.senderDeviceId.toLowerCase() === id.deviceId.toLowerCase()) return;
      const senderKey = payload.senderDeviceId.toLowerCase();
      const lastForSender = lastRemoteSentAtByDeviceRef.current.get(senderKey) ?? 0;
      if (payload.sentAtMs <= lastForSender) return;
      const ageMs = Date.now() - payload.sentAtMs;
      if (ageMs > 180_000) return; // Ignore stale history older than 3 minutes
      lastRemoteSentAtByDeviceRef.current.set(senderKey, payload.sentAtMs);

      if (!payload.active) {
        setListeningTogetherOn(false);
        setListenTogetherPartner(null);
        return;
      }

      // If this user explicitly turned off shared music very recently, wait until a fresh remote action later
      if (payload.sentAtMs <= userLeftAtRef.current + 1500) {
        return;
      }

      const track = OUR_SOUNDTRACK_TRACKS.find((t) => t.id === payload.trackId);
      if (!track) return;

      const elapsedSec = payload.isPlaying ? Math.max(0, ageMs / 1000) : 0;
      const targetPos = Math.min(
        Math.max(0, track.expectedDurationSec - 0.5),
        Math.max(0, payload.positionSec + elapsedSec),
      );

      setListenTogetherPartner({
        senderName: payload.senderName,
        trackId: track.id as TrackId,
        trackTitle: track.title,
        isPlaying: payload.isPlaying,
        estimatedPos: targetPos,
        sentAtMs: payload.sentAtMs,
      });

      // Never hijack audio hardware while on a voice/video call
      if (stateRef.current.callPhase !== 'idle') return;

      setListeningTogetherOn(true);
      applyingRemoteUntilRef.current = Date.now() + 2200;

      if (stateRef.current.currentTrackId !== track.id) {
        await selectTrack(track.id as TrackId, {
          autoplay: payload.isPlaying,
          startPositionSec: targetPos,
          explicitUserChoice: true,
        });
      } else {
        if (payload.isPlaying !== stateRef.current.isPlaying) {
          if (payload.isPlaying) {
            await resume();
          } else {
            pause();
          }
        }
        const currentPos = PlaybackProgressStore.getSnapshot().currentTime;
        if (Math.abs(currentPos - targetPos) > 1.0) {
          await seekTo(targetPos);
        }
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
        const payload = buildPayload(nextOn);
        if (!payload) return;
        if (!nextOn) {
          userLeftAtRef.current = Date.now();
          setListeningTogetherOn(false);
          setListenTogetherPartner(null);
        }
        await broadcastListenSync(payload, true);
        await publishSharedMusicRecords(payload);
        if (nextOn) {
          setListeningTogetherOn(true);
          // Start playing locally too if user turned Share Now while paused
          if (!stateRef.current.isPlaying) {
            applyingRemoteUntilRef.current = Date.now() + 1800;
            await resume();
          }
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
  ]);

  // Push local track / play / pause / seek updates immediately while Listen Together is enabled
  useEffect(() => {
    if (!listeningTogetherOn || !unlocked || !identity || !broadcastListenSync) return;
    if (Date.now() < applyingRemoteUntilRef.current) return;
    const payload = buildPayload(true);
    if (!payload) return;
    void broadcastListenSync(payload, true).catch(() => undefined);
    void publishSharedMusicRecords(payload);
  }, [
    broadcastListenSync,
    buildPayload,
    currentTrackId,
    favoriteTrackIds,
    identity,
    isPlaying,
    listeningTogetherOn,
    publishSharedMusicRecords,
    seekRevision,
    unlocked,
  ]);

  // Lightweight 8s drift correction pulse over WebSocket broadcast while playing together
  useEffect(() => {
    if (!listeningTogetherOn || !isPlaying || !unlocked || !identity || !broadcastListenSync) return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      if (Date.now() < applyingRemoteUntilRef.current) return;
      const payload = buildPayload(true);
      if (!payload) return;
      void broadcastListenSync(payload, false).catch(() => undefined);
    }, 8000);
    return () => clearInterval(timer);
  }, [broadcastListenSync, buildPayload, identity, isPlaying, listeningTogetherOn, unlocked]);

  // Clear Listen Together cleanly if vault locks
  useEffect(() => {
    if (!unlocked && stateRef.current.listeningTogetherOn) {
      setListeningTogetherOn(false);
      setListenTogetherPartner(null);
    }
  }, [setListenTogetherPartner, setListeningTogetherOn, unlocked]);

  return null;
}
