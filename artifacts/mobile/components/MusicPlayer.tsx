import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import ReanimatedAnimated, {
  Easing as ReanimatedEasing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import AudioSeekBar from '@/components/audio/AudioSeekBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import { getHomeRecommendationTracks } from '@/services/audio/soundtrackCatalog';

const USE_NATIVE = Platform.OS !== 'web';
const { existing: HOME_SONG, additional: HOME_EXTRA_SONG } = getHomeRecommendationTracks();

export default function MusicPlayer({ active = true }: { active?: boolean }) {
  const router = useRouter();
  const { appForeground } = useAdaptivePerformance();
  const {
    currentTrack,
    currentTrackId,
    playbackStatus,
    isPlaying,
    isLoading,
    errorMessage,
    trackSources,
    playTrack,
    togglePlayPause,
    seekTo,
    importAuthorizedFileForTrack,
  } = useMusicPlayer();

  const [importingExtra, setImportingExtra] = useState(false);

  const rotateAnim = useRef(new Animated.Value(0)).current;
  const edgeGlow = useSharedValue(0);

  const isSabTereSelected = currentTrackId === HOME_SONG.id;
  const isSabTerePlaying = isSabTereSelected && isPlaying;
  const isSabTereLoading = isSabTereSelected && isLoading;
  const isExtraSelected = currentTrackId === HOME_EXTRA_SONG.id;
  const isExtraPlaying = isExtraSelected && isPlaying;

  const sabTereSource = trackSources[HOME_SONG.id];
  const sabTereMissingOrError =
    (sabTereSource ? !sabTereSource.uri : false) ||
    (isSabTereSelected && (playbackStatus === 'missing' || playbackStatus === 'error'));
  const extraSource = trackSources[HOME_EXTRA_SONG.id];
  const extraUnavailable = extraSource ? !extraSource.uri : false;

  const shouldAnimate = active && appForeground && isPlaying;

  useEffect(() => {
    if (!shouldAnimate) {
      rotateAnim.stopAnimation();
      return;
    }

    const spin = Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 9500,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE,
      }),
    );
    spin.start();
    return () => spin.stop();
  }, [rotateAnim, shouldAnimate]);

  useEffect(() => {
    if (!shouldAnimate) {
      edgeGlow.value = 0;
      return;
    }

    edgeGlow.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1500, easing: ReanimatedEasing.inOut(ReanimatedEasing.ease) }),
        withTiming(0, { duration: 1500, easing: ReanimatedEasing.inOut(ReanimatedEasing.ease) }),
      ),
      -1,
      false,
    );
  }, [edgeGlow, shouldAnimate]);

  const edgeAnimatedStyle = useAnimatedStyle(() => {
    const borderColor = interpolateColor(
      edgeGlow.value,
      [0, 0.5, 1],
      ['rgba(255, 63, 164, 0.92)', 'rgba(196, 128, 255, 0.95)', 'rgba(255, 63, 164, 0.92)'],
    );
    return {
      borderColor,
      opacity: 0.72 + edgeGlow.value * 0.28,
    };
  });

  const handleSabTerePress = useCallback(async () => {
    if (sabTereMissingOrError) {
      const outcome = await importAuthorizedFileForTrack(HOME_SONG.id);
      if (!outcome.canceled) {
        Alert.alert(outcome.success ? 'Song Added' : 'Audio Unavailable', outcome.message);
      }
      return;
    }

    if (isSabTereSelected) {
      await togglePlayPause();
    } else {
      await playTrack(HOME_SONG.id);
    }
  }, [
    importAuthorizedFileForTrack,
    isSabTereSelected,
    playTrack,
    sabTereMissingOrError,
    togglePlayPause,
  ]);

  const handleExtraPress = useCallback(async () => {
    if (extraUnavailable) {
      setImportingExtra(true);
      try {
        const outcome = await importAuthorizedFileForTrack(HOME_EXTRA_SONG.id);
        if (!outcome.canceled) {
          Alert.alert(outcome.success ? 'Song Added' : 'Audio Unavailable', outcome.message);
        }
      } finally {
        setImportingExtra(false);
      }
      return;
    }

    if (isExtraSelected) {
      await togglePlayPause();
    } else {
      await playTrack(HOME_EXTRA_SONG.id);
    }
  }, [
    extraUnavailable,
    importAuthorizedFileForTrack,
    isExtraSelected,
    playTrack,
    togglePlayPause,
  ]);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const sabTereStatusText = sabTereMissingOrError
    ? sabTereSource?.errorMessage ?? errorMessage ?? `Add ${HOME_SONG.bundledAudioFilename}`
    : isSabTereLoading
      ? 'Preparing Sab Tere…'
      : isSabTerePlaying
        ? 'Now playing · Your Home Song'
        : !isSabTereSelected && isPlaying
          ? `Playing "${currentTrack.title}" · Tap to switch`
          : !isSabTereSelected && playbackStatus === 'paused'
            ? `${HOME_SONG.artist} · Tap play for Sab Tere`
            : playbackStatus === 'paused' && isSabTereSelected
              ? 'Paused · Tap play to continue'
              : HOME_SONG.artist;

  return (
    <View style={styles.wrapper}>
      {/* Preserved Original Home Song Card — Sab Tere ❤️ */}
      <View style={[styles.playerShell, isPlaying && styles.playerShellActive]}>
        <GlassView
          radius={22}
          floating
          tintColor="rgba(255, 20, 147, 0.14)"
          style={[styles.container, { margin: 1 }]}
        >
          <View style={styles.topRow}>
            <Animated.View style={[styles.disc, { transform: [{ rotate }] }]}>
              <Image
                source={BUNDLED_SOUNDTRACK_ASSETS[HOME_SONG.id].artworkAsset}
                style={styles.artworkThumb}
              />
            </Animated.View>

            <View style={styles.info}>
              <View style={styles.titleLine}>
                <Text style={styles.title} numberOfLines={1}>
                  {HOME_SONG.title}
                </Text>
                <View style={styles.homeTag}>
                  <Text style={styles.homeTagText}>HOME SONG</Text>
                </View>
              </View>
              <Text
                numberOfLines={sabTereMissingOrError ? 2 : 1}
                style={[styles.subtitle, sabTereMissingOrError && styles.errorText]}
              >
                {sabTereStatusText}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => void handleSabTerePress()}
              style={styles.playBtn}
              disabled={isSabTereLoading}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ disabled: isSabTereLoading, selected: isSabTerePlaying }}
              accessibilityLabel={
                sabTereMissingOrError
                  ? 'Supply authorized Sab Tere audio file'
                  : isSabTerePlaying
                    ? 'Pause Sab Tere'
                    : 'Play Sab Tere'
              }
            >
              {isSabTereLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <AppIcon
                  name={sabTereMissingOrError ? 'upload' : isSabTerePlaying ? 'pause' : 'play'}
                  size={19}
                  color="#FFFFFF"
                />
              )}
            </TouchableOpacity>
          </View>

          {isSabTereSelected && !sabTereMissingOrError && (
            <AudioSeekBar
              compact
              durationFallbackSec={sabTereSource?.durationSec ?? HOME_SONG.expectedDurationSec}
              onSeek={seekTo}
              accentColor={HOME_SONG.accentColor}
            />
          )}
        </GlassView>

        {isPlaying && (
          <ReanimatedAnimated.View pointerEvents="none" style={[styles.glowFrame, edgeAnimatedStyle]} />
        )}
      </View>

      {/* Additional Home Recommendation — Tum Se Hi + Open Aaru's Melody */}
      <View style={styles.secondaryBar}>
        <TouchableOpacity
          onPress={() => void handleExtraPress()}
          activeOpacity={0.82}
          style={styles.extraTrackCard}
          accessibilityRole="button"
          accessibilityLabel={`Home recommendation ${HOME_EXTRA_SONG.title}`}
        >
          <Image
            source={BUNDLED_SOUNDTRACK_ASSETS[HOME_EXTRA_SONG.id].artworkAsset}
            style={styles.extraArtwork}
          />
          <View style={styles.extraInfo}>
            <Text style={styles.extraEyebrow}>ALSO FOR HOME</Text>
            <Text style={styles.extraTitle} numberOfLines={1}>
              {HOME_EXTRA_SONG.title}
            </Text>
            <Text style={styles.extraArtist} numberOfLines={1}>
              {extraUnavailable
                ? `Add ${HOME_EXTRA_SONG.bundledAudioFilename}`
                : isExtraPlaying
                  ? 'Playing now'
                  : HOME_EXTRA_SONG.artist}
            </Text>
          </View>
          <View style={[styles.extraPlayBtn, isExtraPlaying && styles.extraPlayBtnActive]}>
            {(isExtraSelected && isLoading) || importingExtra ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <AppIcon
                name={extraUnavailable ? 'upload' : isExtraPlaying ? 'pause' : 'play'}
                size={13}
                color="#FFFFFF"
              />
            )}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.push('/(tabs)/melody')}
          activeOpacity={0.84}
          style={styles.melodyLinkBtn}
          accessibilityRole="button"
          accessibilityLabel="Open Aaru's Melody full music player"
        >
          <LinearGradient
            colors={['rgba(255, 20, 147, 0.26)', 'rgba(168, 85, 247, 0.22)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.melodyLinkGrad}
          >
            <AppIcon name="music" size={16} color="#FFD700" />
            <Text style={styles.melodyLinkText}>Aaru&apos;s{'\n'}Melody</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 10,
  },
  playerShell: {
    position: 'relative',
    borderRadius: 23,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  playerShellActive: {
    borderColor: 'rgba(193, 132, 255, 0.9)',
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 0 12px rgba(180, 104, 255, 0.62), 0 0 26px rgba(255, 20, 147, 0.25)',
        }
      : Platform.OS === 'ios'
        ? {
            shadowColor: '#B468FF',
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.45,
            shadowRadius: 10,
          }
        : {}),
  },
  glowFrame: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    borderWidth: 2,
    borderRadius: 25,
    zIndex: 4,
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 0 12px rgba(255, 63, 164, 0.9), 0 0 26px rgba(155, 107, 255, 0.7)',
        }
      : {}),
  } as ViewStyle,
  container: {
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  disc: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 20, 147, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 215, 0, 0.5)',
  },
  artworkThumb: {
    width: '100%',
    height: '100%',
    borderRadius: 24,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  title: {
    color: '#FFD700',
    fontWeight: '700',
    fontSize: 15,
    flexShrink: 1,
  },
  homeTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 215, 0, 0.14)',
  },
  homeTagText: {
    color: '#FFD700',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  subtitle: {
    color: '#FFB3D9',
    fontSize: 12,
    marginTop: 2,
  },
  errorText: {
    color: '#FF9DBF',
  },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FF1493',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF1493',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 5,
  },
  secondaryBar: {
    flexDirection: 'row',
    gap: 9,
    alignItems: 'stretch',
  },
  extraTrackCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 20, 147, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 130, 200, 0.22)',
  },
  extraArtwork: {
    width: 34,
    height: 34,
    borderRadius: 9,
  },
  extraInfo: {
    flex: 1,
    minWidth: 0,
  },
  extraEyebrow: {
    color: '#E597C8',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  extraTitle: {
    color: '#FFE5F1',
    fontSize: 13,
    fontWeight: '700',
  },
  extraArtist: {
    color: '#C78AAD',
    fontSize: 10.5,
  },
  extraPlayBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 20, 147, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  extraPlayBtnActive: {
    backgroundColor: '#C026D3',
  },
  melodyLinkBtn: {
    width: 78,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.3)',
  },
  melodyLinkGrad: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 6,
  },
  melodyLinkText: {
    color: '#FFE5F1',
    fontSize: 10.5,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 12,
  },
});
