import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { createAudioPlayer } from 'expo-audio';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { beginForegroundAudio } from '@/context/AudioCoordinator';
import type { ChatAttachmentMeta } from '@/services/sync/privateSpaceModel';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

interface EncryptedMediaViewerProps {
  attachment: ChatAttachmentMeta;
  kind?: 'photo' | 'video' | 'audio' | null;
  style?: StyleProp<ViewStyle>;
  height?: number;
  autoLoad?: boolean;
}

function DecryptedAudioBox({ uri }: { uri: string }) {
  const theme = useSanctuaryTheme();
  const [playing, setPlaying] = useState(false);
  const playerRef = React.useRef<ReturnType<typeof createAudioPlayer> | null>(null);

  useEffect(() => {
    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.pause();
          playerRef.current.remove();
        } catch {
          // Ignore teardown error
        }
        playerRef.current = null;
      }
    };
  }, []);

  const togglePlay = () => {
    if (!playerRef.current) {
      const p = createAudioPlayer(uri);
      playerRef.current = p;
      beginForegroundAudio(() => {
        try {
          p.pause();
          setPlaying(false);
        } catch {
          // Ignore
        }
      });
      p.play();
      setPlaying(true);
      return;
    }
    if (playing) {
      playerRef.current.pause();
      setPlaying(false);
    } else {
      playerRef.current.play();
      setPlaying(true);
    }
  };

  return (
    <TouchableOpacity
      onPress={togglePlay}
      style={[
        styles.audioBar,
        { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder },
      ]}
    >
      <Ionicons name={playing ? 'pause-circle' : 'play-circle'} size={28} color={theme.accentPrimary} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '800' }}>
          {playing ? 'Playing Encrypted Voice Note…' : 'Play Encrypted Voice Note'}
        </Text>
        <Text style={{ color: theme.textSecondary, fontSize: 11 }}>End-to-end encrypted audio memory</Text>
      </View>
    </TouchableOpacity>
  );
}

function DecryptedVideoBox({ uri, height }: { uri: string; height: number }) {
  const player = useVideoPlayer(uri, (p) => {
    beginForegroundAudio(() => {
      try {
        p.pause();
      } catch {
        // Ignore teardown pause failure
      }
    });
  });

  useEffect(() => {
    return () => {
      try {
        player.pause();
      } catch {
        // Ignore cleanup failure
      }
    };
  }, [player]);

  return (
    <View style={[styles.videoFrame, { height }]}>
      <VideoView
        player={player}
        style={{ width: '100%', height: '100%' }}
        nativeControls
      />
    </View>
  );
}

/**
 * Shared E2EE attachment renderer for private two-person features.
 * Never constructs public storage URLs — always fetches & decrypts via `PrivateSpaceContext`
 * (`downloadEncryptedAttachmentFile`) using the Signal-wrapped attachment key.
 */
export function EncryptedMediaViewer({
  attachment,
  kind,
  style,
  height = 190,
  autoLoad = true,
}: EncryptedMediaViewerProps) {
  const theme = useSanctuaryTheme();
  const privateSpace = useOptionalPrivateSpace();
  const isVideo = kind === 'video' || attachment.mimeType.startsWith('video/');
  const isAudio = kind === 'audio' || attachment.mimeType.startsWith('audio/');

  const [localUri, setLocalUri] = useState<string | null>(attachment.localUri ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (attachment.localUri) {
      setLocalUri(attachment.localUri);
      setError(null);
      return;
    }
    if (!autoLoad || !privateSpace?.downloadEncryptedAttachmentFile) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void privateSpace
      .downloadEncryptedAttachmentFile(attachment)
      .then((uri) => {
        if (!cancelled) {
          setLocalUri(uri);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to decrypt attachment.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    attachment,
    autoLoad,
    privateSpace,
    reloadNonce,
  ]);

  if (localUri) {
    if (isAudio) {
      return (
        <View style={style}>
          <DecryptedAudioBox uri={localUri} />
        </View>
      );
    }
    if (isVideo) {
      return (
        <View style={style}>
          <DecryptedVideoBox uri={localUri} height={height} />
        </View>
      );
    }
    return (
      <Image
        source={{ uri: localUri }}
        style={[{ width: '100%', height, borderRadius: 14 }, style as never]}
        contentFit="cover"
        transition={160}
      />
    );
  }

  return (
    <View
      style={[
        styles.placeholder,
        {
          height,
          backgroundColor: theme.surfaceInput,
          borderColor: theme.borderSubtle,
        },
        style,
      ]}
    >
      {loading ? (
        <>
          <ActivityIndicator color={theme.accentPrimary} />
          <Text style={[styles.hint, { color: theme.textSecondary }]}>
            Decrypting private {isVideo ? 'video' : 'photo'}…
          </Text>
        </>
      ) : (
        <>
          <Ionicons
            name={isVideo ? 'videocam-outline' : 'image-outline'}
            size={24}
            color={theme.accentPrimary}
          />
          <Text style={[styles.hint, { color: theme.textSecondary }]} numberOfLines={2}>
            {error || (autoLoad ? 'Private attachment' : `Tap to load encrypted ${isVideo ? 'video' : 'photo'}`)}
          </Text>
          <TouchableOpacity
            onPress={() => {
              setLoading(true);
              setError(null);
              if (!privateSpace?.downloadEncryptedAttachmentFile) {
                setLoading(false);
                setError('Private vault sync is locked.');
                return;
              }
              void privateSpace
                .downloadEncryptedAttachmentFile(attachment)
                .then((uri) => {
                  setLocalUri(uri);
                  setLoading(false);
                })
                .catch((err) => {
                  setError(err instanceof Error ? err.message : 'Unable to decrypt attachment.');
                  setLoading(false);
                  setReloadNonce((n) => n + 1);
                });
            }}
            style={[styles.btn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
          >
            <Text style={[styles.btnTxt, { color: theme.accentChipText }]}>
              {error ? 'Retry' : 'Load Encrypted Media'}
            </Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  videoFrame: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  placeholder: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    gap: 8,
  },
  audioBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    width: '100%',
  },
  hint: {
    fontSize: 12,
    textAlign: 'center',
  },
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  btnTxt: {
    fontSize: 12,
    fontWeight: '800',
  },
});
