import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { createAudioPlayer } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { beginForegroundAudio } from '@/context/AudioCoordinator';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { formatAudioTime } from '@/services/audio/soundtrackCatalog';

interface VoiceMessagePlayerProps {
  messageId: string;
  localUri?: string | null;
  fileName: string;
  sizeBytes: number;
  isMe: boolean;
  onDecryptAudio: (messageId: string) => Promise<string | null>;
}

const SPEEDS = [1, 1.5, 2] as const;

export function VoiceMessagePlayer({
  messageId,
  localUri,
  fileName,
  sizeBytes,
  isMe,
  onDecryptAudio,
}: VoiceMessagePlayerProps) {
  const [resolvedUri, setResolvedUri] = useState<string | null>(localUri ?? null);
  const [decrypting, setDecrypting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const endForegroundRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (localUri && localUri !== resolvedUri) {
      setResolvedUri(localUri);
    }
  }, [localUri, resolvedUri]);

  useEffect(() => {
    return () => {
      endForegroundRef.current?.();
      endForegroundRef.current = null;
      if (playerRef.current) {
        try {
          playerRef.current.pause();
          playerRef.current.remove();
        } catch {
          // Ignore cleanup errors
        }
        playerRef.current = null;
      }
    };
  }, []);

  const ratio = totalSec > 0 ? Math.min(1, Math.max(0, currentSec / totalSec)) : 0;

  const ensurePlayerAndToggle = useCallback(async () => {
    setErrorMsg(null);
    let uri = resolvedUri;
    if (!uri) {
      setDecrypting(true);
      try {
        uri = await onDecryptAudio(messageId);
        if (!uri) {
          setErrorMsg('Could not decrypt voice note.');
          return;
        }
        setResolvedUri(uri);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Decryption failed.');
        return;
      } finally {
        setDecrypting(false);
      }
    }

    if (!playerRef.current) {
      const nextPlayer = createAudioPlayer(uri);
      nextPlayer.addListener('playbackStatusUpdate', (s) => {
        setPlaying(Boolean(s.playing));
        setCurrentSec(Number.isFinite(s.currentTime) ? s.currentTime : 0);
        setTotalSec(Number.isFinite(s.duration) ? s.duration : 0);
        if (s.didJustFinish) {
          endForegroundRef.current?.();
          endForegroundRef.current = null;
        }
      });
      try {
        nextPlayer.setPlaybackRate(SPEEDS[speedIndex]);
      } catch {
        // Ignore rate setting failure before buffer load
      }
      playerRef.current = nextPlayer;
      endForegroundRef.current?.();
      endForegroundRef.current = beginForegroundAudio(() => {
        try {
          nextPlayer.pause();
        } catch {
          // Ignore pause error on handover
        }
      });
      nextPlayer.play();
      return;
    }

    if (playerRef.current.playing) {
      playerRef.current.pause();
      endForegroundRef.current?.();
      endForegroundRef.current = null;
    } else {
      if (totalSec > 0 && currentSec >= totalSec - 0.2) {
        await playerRef.current.seekTo(0).catch(() => undefined);
      }
      const cur = playerRef.current;
      endForegroundRef.current?.();
      endForegroundRef.current = beginForegroundAudio(() => {
        try {
          cur.pause();
        } catch {
          // Ignore pause error on handover
        }
      });
      cur.play();
    }
  }, [currentSec, messageId, onDecryptAudio, resolvedUri, speedIndex, totalSec]);

  const handleCycleSpeed = useCallback(() => {
    const nextIdx = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(nextIdx);
    if (playerRef.current) {
      try {
        playerRef.current.setPlaybackRate(SPEEDS[nextIdx]);
      } catch {
        // Ignore if not loaded yet
      }
    }
  }, [speedIndex]);

  const handleTranscribeOffline = useCallback(async () => {
    if (transcribing) return;
    setErrorMsg(null);
    setTranscribing(true);
    try {
      let uri = resolvedUri;
      if (!uri) {
        uri = await onDecryptAudio(messageId);
        if (!uri) {
          setErrorMsg('Could not decrypt voice note.');
          return;
        }
        setResolvedUri(uri);
      }
      const res = await AaruAudioSystem.transcribeAudioFileOnDevice(uri, 'en-IN');
      if (res.ok && res.transcript) {
        setTranscript(res.transcript);
      } else {
        setErrorMsg(res.reason || 'On-device transcription unavailable.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transcription error.');
    } finally {
      setTranscribing(false);
    }
  }, [messageId, onDecryptAudio, resolvedUri, transcribing]);

  return (
    <View style={[styles.wrap, isMe ? styles.wrapMe : styles.wrapPartner]}>
      <TouchableOpacity
        onPress={() => void ensurePlayerAndToggle()}
        disabled={decrypting}
        style={styles.playBtn}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause voice note' : 'Play encrypted voice note'}
      >
        {decrypting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Ionicons name={playing ? 'pause' : 'play'} size={17} color="#FFFFFF" />
        )}
      </TouchableOpacity>

      <View style={styles.trackArea}>
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaText} numberOfLines={1}>
            {decrypting
              ? 'Decrypting…'
              : totalSec > 0
                ? `${formatAudioTime(currentSec)} / ${formatAudioTime(totalSec)}`
                : `${Math.max(1, Math.round(sizeBytes / 1024))} KB · Voice`}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <TouchableOpacity
              onPress={() => void handleTranscribeOffline()}
              disabled={transcribing}
              style={styles.speedPill}
              accessibilityLabel="Transcribe voice note offline"
            >
              <Text style={styles.speedText}>{transcribing ? '…' : 'Aa'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleCycleSpeed} style={styles.speedPill}>
              <Text style={styles.speedText}>{SPEEDS[speedIndex]}x</Text>
            </TouchableOpacity>
          </View>
        </View>
        {transcript ? (
          <Text style={styles.transcriptText}>{transcript}</Text>
        ) : null}
        {errorMsg ? <Text style={styles.errText}>{errorMsg}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 210,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
  },
  wrapMe: {
    backgroundColor: 'rgba(13, 3, 24, 0.34)',
  },
  wrapPartner: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FF4B9E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackArea: {
    flex: 1,
    gap: 4,
  },
  barTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: '#5EEAD4',
    borderRadius: 3,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaText: {
    color: '#F5D6EA',
    fontSize: 11,
    fontWeight: '600',
  },
  speedPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  speedText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  transcriptText: {
    color: '#FFEBF6',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  errText: {
    color: '#FCA5A5',
    fontSize: 10.5,
  },
});
