import React, { useCallback, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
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
import { MusicEqualizer } from '@/components/audio/MusicEqualizer';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import { getHomeRecommendationTracks } from '@/services/audio/soundtrackCatalog';

const USE_NATIVE = Platform.OS !== 'web';
const { existing: HOME_SONG, additional: HOME_EXTRA_SONG } = getHomeRecommendationTracks();

export default function MusicPlayer({ active = true }: { active?: boolean }) {
  const router = useRouter();
  const { width: viewportWidth } = useWindowDimensions();
  const isNarrowCard = viewportWidth < 430;
  const { appForeground, tier } = useAdaptivePerformance();
  const theme = useSanctuaryTheme();
  const {
    currentTrack,
    currentTrackId,
    playbackStatus,
    isPlaying,
    isLoading,
    errorMessage,
    trackSources,
    playTrack,
    next,
    previous,
    togglePlayPause,
    openFullPlayer,
    seekTo,
  } = useMusicPlayer();

  const rotateAnim = useRef(new Animated.Value(0)).current;
  const edgeGlow = useSharedValue(0);

  const isSabTereSelected = currentTrackId === HOME_SONG.id;
  const isSabTerePlaying = isSabTereSelected && isPlaying;
  const isSabTereLoading = isSabTereSelected && isLoading;
  const isExtraSelected = currentTrackId === HOME_EXTRA_SONG.id;
  const isExtraPlaying = isExtraSelected && isPlaying;
  const isOtherTrackActive = !isSabTereSelected && !isExtraSelected;

  const sabTereSource = trackSources[HOME_SONG.id];
  const sabTereMissingOrError =
    (sabTereSource ? !sabTereSource.uri : false) ||
    (isSabTereSelected && (playbackStatus === 'missing' || playbackStatus === 'error'));
  const extraSource = trackSources[HOME_EXTRA_SONG.id];
  const extraUnavailable = extraSource ? !extraSource.uri : false;

  const shouldAnimate = active && appForeground && isSabTerePlaying;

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
    if (!(active && appForeground && isPlaying)) {
      edgeGlow.value = 0;
      return;
    }

    if (tier === 'low') {
      edgeGlow.value = 0.45;
      return;
    }

    edgeGlow.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1600, easing: ReanimatedEasing.inOut(ReanimatedEasing.ease) }),
        withTiming(0, { duration: 1600, easing: ReanimatedEasing.inOut(ReanimatedEasing.ease) }),
      ),
      -1,
      false,
    );
  }, [active, appForeground, edgeGlow, isPlaying, tier]);

  const edgeAnimatedStyle = useAnimatedStyle(() => {
    const borderColor = interpolateColor(
      edgeGlow.value,
      [0, 0.5, 1],
      ['rgba(255, 120, 190, 0.78)', 'rgba(255, 215, 140, 0.85)', 'rgba(255, 120, 190, 0.78)'],
    );
    return {
      borderColor,
      opacity: 0.78 + edgeGlow.value * 0.22,
    };
  });

  const handleSabTerePress = useCallback(async () => {
    if (sabTereMissingOrError) return;

    if (isSabTereSelected) {
      await togglePlayPause();
    } else {
      await playTrack(HOME_SONG.id);
    }
  }, [
    isSabTereSelected,
    playTrack,
    sabTereMissingOrError,
    togglePlayPause,
  ]);

  const handleExtraPress = useCallback(async () => {
    if (extraUnavailable) return;

    if (isExtraSelected) {
      await togglePlayPause();
    } else {
      await playTrack(HOME_EXTRA_SONG.id);
    }
  }, [
    extraUnavailable,
    isExtraSelected,
    playTrack,
    togglePlayPause,
  ]);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const sabTereStatusText = sabTereMissingOrError
    ? sabTereSource?.errorMessage ?? errorMessage ?? `Offline asset unavailable (${HOME_SONG.bundledAudioFilename})`
    : isSabTereLoading
      ? 'Preparing Sab Tere…'
      : isSabTerePlaying
        ? 'Now Playing · Your Home Song'
        : playbackStatus === 'paused' && isSabTereSelected
          ? 'Paused · Tap play to resume'
          : !isSabTereSelected && isPlaying
            ? `Playing "${currentTrack.title}" · Tap play for Sab Tere`
            : 'Our signature birthday melody';

  const activeHomeTrack = isExtraSelected ? HOME_EXTRA_SONG : HOME_SONG;
  const activeHomeSource = trackSources[activeHomeTrack.id];
  const activeHomeUnavailable = activeHomeTrack.id === HOME_SONG.id ? sabTereMissingOrError : extraUnavailable;

  return (
    <View
      style={[
        styles.playerShell,
        { borderColor: isPlaying ? theme.borderStrong : theme.borderSubtle },
        isPlaying && styles.playerShellActive,
      ]}
    >
      <GlassView
        radius={26}
        floating
        tintColor={theme.isLight ? 'rgba(255, 248, 252, 0.96)' : 'rgba(255, 20, 147, 0.14)'}
        style={styles.sanctuaryCard}
      >
        <LinearGradient
          colors={theme.musicCardGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View pointerEvents="none" style={[styles.topCrystalHighlight, { backgroundColor: theme.isLight ? 'rgba(255,255,255,0.9)' : 'rgba(255, 232, 246, 0.45)' }]} />

        {/* Card Header Bar */}
        <View style={[styles.headerBar, isNarrowCard && styles.headerBarStacked]}>
          <View style={styles.eyebrowGroup}>
            <MusicEqualizer active={active && appForeground && isPlaying} size="sm" color={theme.accentPrimary} />
            <Text style={[styles.headerEyebrow, { color: theme.accentPrimary }]} numberOfLines={1}>
              HOME SOUNDTRACK
            </Text>
          </View>

          <View style={[styles.headerActionsRow, isNarrowCard && styles.headerActionsRowFull]}>
            <Pressable
              onPress={() => openFullPlayer({ showQueue: false })}
              style={({ pressed }) => [
                styles.melodyChip,
                isNarrowCard && styles.melodyChipFluid,
                {
                  backgroundColor: theme.isLight ? 'rgba(255, 255, 255, 0.88)' : theme.accentSoftBg,
                  borderColor: theme.isLight ? theme.borderStrong : theme.accentBorder,
                },
                pressed && styles.melodyChipPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Open Full Screen Music Player"
            >
              <AppIcon name="maximize" size={14} color={theme.accentPrimary} />
              <Text style={[styles.melodyChipText, { color: theme.textPrimary }]} numberOfLines={1}>
                Full Player
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)/melody')}
              style={({ pressed }) => [
                styles.melodyChip,
                isNarrowCard && styles.melodyChipFluid,
                {
                  backgroundColor: theme.accentSoftBg,
                  borderColor: theme.accentBorder,
                },
                pressed && styles.melodyChipPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Open Aaru's Melody full music player"
            >
              <AppIcon name="music" size={14} color={theme.goldAccent} />
              <Text style={[styles.melodyChipText, { color: theme.textPrimary }]} numberOfLines={1}>
                Melody
              </Text>
              <AppIcon name="chevron-right" size={14} color={theme.accentPrimary} />
            </Pressable>
          </View>
        </View>

        {/* Preserved Original Home Song — Sab Tere ❤️ */}
        <View style={styles.featuredRow}>
          <View style={[styles.discOuterAura, { backgroundColor: theme.accentSoftBg }]}>
            <View
              style={[
                styles.discHalo,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: isSabTerePlaying ? theme.accentPrimary : theme.borderStrong,
                },
              ]}
            >
              <Animated.View style={[styles.disc, { transform: [{ rotate }] }]}>
                <Image
                  source={BUNDLED_SOUNDTRACK_ASSETS[HOME_SONG.id].artworkAsset}
                  style={styles.artworkThumb}
                />
                <View style={styles.discCenterPin} />
              </Animated.View>
            </View>
          </View>

          <View style={styles.info}>
            <View style={styles.titleLine}>
              <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
                {HOME_SONG.title}
              </Text>
              <View style={[styles.homeTag, { backgroundColor: theme.badgeBg, borderColor: theme.badgeBorder }]}>
                <Text style={[styles.homeTagText, { color: theme.badgeText }]}>HOME SONG</Text>
              </View>
            </View>

            <Text style={[styles.artistLine, { color: theme.textSecondary }]} numberOfLines={2}>
              {HOME_SONG.artist}
            </Text>

            <Text
              numberOfLines={sabTereMissingOrError ? 2 : 1}
              style={[
                styles.statusLine,
                { color: theme.textMuted },
                isSabTerePlaying && { color: theme.accentPrimary, fontWeight: '700' },
                sabTereMissingOrError && { color: theme.dangerText },
              ]}
            >
              {sabTereStatusText}
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => void handleSabTerePress()}
            disabled={sabTereMissingOrError}
            activeOpacity={0.84}
            accessibilityRole="button"
            accessibilityState={{ disabled: isSabTereLoading || sabTereMissingOrError, selected: isSabTerePlaying }}
            accessibilityLabel={
              sabTereMissingOrError
                ? 'Sab Tere audio unavailable'
                : isSabTerePlaying
                  ? 'Pause Sab Tere'
                  : 'Play Sab Tere'
            }
          >
            <LinearGradient
              colors={
                sabTereMissingOrError
                  ? ['rgba(120, 48, 86, 0.72)', 'rgba(84, 30, 62, 0.72)']
                  : theme.accentGradient
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.playBtn}
            >
              {isSabTereLoading ? (
                <ActivityIndicator size="small" color={theme.textOnAccent} />
              ) : (
                <AppIcon
                  name={sabTereMissingOrError ? 'alert-circle' : isSabTerePlaying ? 'pause' : 'play'}
                  size={20}
                  color={theme.textOnAccent}
                />
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* Live Seek Bar when Home's song (Sab Tere or Tum Se Hi) is active */}
        {(isSabTereSelected || isExtraSelected) && !activeHomeUnavailable && (
          <View style={styles.seekWrap}>
            <AudioSeekBar
              compact
              durationFallbackSec={activeHomeSource?.durationSec ?? activeHomeTrack.expectedDurationSec}
              onSeek={seekTo}
              accentColor={theme.accentPrimary}
            />
          </View>
        )}

        {/* Quick Global Deck if user is currently listening to another section's song */}
        {isOtherTrackActive && (isPlaying || playbackStatus === 'paused') && (
          <View style={[styles.nowPlayingStrip, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Image
              source={
                BUNDLED_SOUNDTRACK_ASSETS[currentTrackId]?.artworkAsset ??
                BUNDLED_SOUNDTRACK_ASSETS[HOME_SONG.id].artworkAsset
              }
              style={styles.nowPlayingThumb}
            />
            <TouchableOpacity
              onPress={() => openFullPlayer({ showQueue: false })}
              style={styles.nowPlayingInfo}
              activeOpacity={0.8}
            >
              <Text style={[styles.nowPlayingLabel, { color: theme.accentPrimary }]}>CURRENTLY PLAYING</Text>
              <Text numberOfLines={1} style={[styles.nowPlayingTitle, { color: theme.textPrimary }]}>
                {currentTrack.title} · {currentTrack.sectionLabel}
              </Text>
            </TouchableOpacity>
            <View style={styles.miniTransport}>
              <TouchableOpacity
                onPress={() => void previous()}
                style={[styles.miniDeckBtn, { backgroundColor: theme.surfaceCard }]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Previous song"
              >
                <AppIcon name="skip-back" size={13} color={theme.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void togglePlayPause()}
                style={[styles.miniDeckBtn, { backgroundColor: theme.accentGradient[0] }]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={isPlaying ? 'Pause current song' : 'Play current song'}
              >
                <AppIcon name={isPlaying ? 'pause' : 'play'} size={13} color={theme.textOnAccent} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void next()}
                style={[styles.miniDeckBtn, { backgroundColor: theme.surfaceCard }]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Next song"
              >
                <AppIcon name="skip-forward" size={13} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={[styles.divider, { backgroundColor: theme.divider }]} />

        {/* Integrated Additional Home Song - Tum Se Hi */}
        <TouchableOpacity
          onPress={() => void handleExtraPress()}
          activeOpacity={0.82}
          style={[
            styles.extraRow,
            { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
            isExtraSelected && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Home song ${HOME_EXTRA_SONG.title}`}
        >
          <View style={[styles.extraArtworkWrap, { borderColor: theme.borderStrong }]}>
            <Image
              source={BUNDLED_SOUNDTRACK_ASSETS[HOME_EXTRA_SONG.id].artworkAsset}
              style={styles.extraArtwork}
            />
            {isExtraPlaying && (
              <View style={styles.extraEqOverlay}>
                <MusicEqualizer active size="sm" color="#FFFFFF" />
              </View>
            )}
          </View>

          <View style={styles.extraInfo}>
            <View style={styles.extraTopLine}>
              <Text style={[styles.extraEyebrow, { color: theme.accentPrimary }]}>BIRTHDAY HOME</Text>
              {isExtraPlaying && <Text style={[styles.extraNowTag, { color: theme.accentChipText }]}>· Playing</Text>}
            </View>
            <Text style={[styles.extraTitle, { color: theme.textPrimary }]} numberOfLines={1}>
              {HOME_EXTRA_SONG.title}
            </Text>
            <Text style={[styles.extraArtist, { color: theme.textSecondary }]} numberOfLines={1}>
              {extraUnavailable
                ? `Unavailable (${HOME_EXTRA_SONG.bundledAudioFilename})`
                : HOME_EXTRA_SONG.artist}
            </Text>
          </View>

          <LinearGradient
            colors={theme.accentGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.extraActionPill, { borderColor: theme.accentBorder }]}
          >
            {(isExtraSelected && isLoading) ? (
              <ActivityIndicator size="small" color={theme.textOnAccent} />
            ) : (
              <>
                <AppIcon
                  name={extraUnavailable ? 'alert-circle' : isExtraPlaying ? 'pause' : 'play'}
                  size={12}
                  color={theme.textOnAccent}
                />
                <Text style={[styles.extraActionText, { color: theme.textOnAccent }]}>
                  {extraUnavailable ? 'Offline' : isExtraPlaying ? 'Pause' : 'Play'}
                </Text>
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </GlassView>

      {isPlaying && (
        <ReanimatedAnimated.View pointerEvents="none" style={[styles.glowFrame, edgeAnimatedStyle]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  playerShell: {
    position: 'relative',
    borderRadius: 27,
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 224, 0.34)',
  },
  playerShellActive: {
    borderColor: 'rgba(255, 130, 200, 0.78)',
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 0 18px rgba(255, 63, 164, 0.45), 0 0 32px rgba(180, 104, 255, 0.28)',
        }
      : Platform.OS === 'ios'
        ? {
            shadowColor: '#FF69B4',
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.42,
            shadowRadius: 12,
          }
        : {}),
  },
  sanctuaryCard: {
    paddingVertical: 15,
    paddingHorizontal: 15,
    overflow: 'hidden',
  },
  topCrystalHighlight: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255, 232, 246, 0.45)',
  },
  glowFrame: {
    ...(StyleSheet.absoluteFillObject as ViewStyle),
    borderRadius: 27,
    borderWidth: 1.5,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  headerBarStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
  },
  eyebrowGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
    minWidth: 0,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  headerActionsRowFull: {
    width: '100%',
  },
  headerEyebrow: {
    color: '#FFE599',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.35,
    flexShrink: 1,
  },
  melodyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 20, 147, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 222, 0.42)',
  },
  melodyChipFluid: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
  },
  melodyChipPressed: {
    transform: [{ scale: 0.965 }],
    opacity: 0.88,
  },
  melodyChipText: {
    color: '#FFF0F8',
    fontSize: 12,
    fontWeight: '700',
  },
  featuredRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  discOuterAura: {
    padding: 3,
    borderRadius: 37,
    backgroundColor: 'rgba(255, 105, 180, 0.14)',
  },
  discOuterAuraActive: {
    backgroundColor: 'rgba(255, 20, 147, 0.26)',
  },
  discHalo: {
    padding: 2.5,
    borderRadius: 34,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 200, 232, 0.46)',
    backgroundColor: 'rgba(24, 4, 34, 0.65)',
  },
  discHaloActive: {
    borderColor: 'rgba(255, 215, 0, 0.85)',
  },
  disc: {
    width: 58,
    height: 58,
    borderRadius: 29,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  artworkThumb: {
    width: '100%',
    height: '100%',
  },
  discCenterPin: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 238, 248, 0.92)',
    borderWidth: 2,
    borderColor: 'rgba(255, 20, 147, 0.72)',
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
    color: '#FFF5FA',
    fontSize: 18.5,
    fontWeight: '800',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  homeTag: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 215, 0, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.42)',
  },
  homeTagText: {
    color: '#FFE885',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  artistLine: {
    color: '#F7C2DF',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  statusLine: {
    color: '#DBA6C5',
    fontSize: 11,
    marginTop: 3,
  },
  statusLineActive: {
    color: '#FFADE0',
    fontWeight: '700',
  },
  errorText: {
    color: '#FF99B0',
  },
  playBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 220, 240, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekWrap: {
    marginTop: 12,
  },
  nowPlayingStrip: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 20, 147, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 222, 0.30)',
  },
  nowPlayingThumb: {
    width: 32,
    height: 32,
    borderRadius: 9,
  },
  nowPlayingInfo: {
    flex: 1,
    minWidth: 0,
  },
  nowPlayingLabel: {
    color: '#FFB8DF',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  nowPlayingTitle: {
    color: '#FFF2F8',
    fontSize: 12,
    fontWeight: '700',
  },
  miniTransport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  miniDeckBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniDeckPlay: {
    backgroundColor: '#FF1493',
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 195, 230, 0.18)',
    marginVertical: 12,
  },
  extraRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 222, 0.24)',
  },
  extraRowActive: {
    backgroundColor: 'rgba(255, 20, 147, 0.18)',
    borderColor: 'rgba(255, 140, 203, 0.56)',
  },
  extraArtworkWrap: {
    position: 'relative',
    width: 40,
    height: 40,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 200, 232, 0.42)',
  },
  extraArtwork: {
    width: '100%',
    height: '100%',
  },
  extraEqOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 2, 24, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  extraInfo: {
    flex: 1,
    minWidth: 0,
  },
  extraTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  extraEyebrow: {
    color: '#FFE599',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.0,
  },
  extraNowTag: {
    color: '#FF9BD1',
    fontSize: 9.5,
    fontWeight: '700',
  },
  extraTitle: {
    color: '#FFF2F8',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 1,
  },
  extraArtist: {
    color: '#DFB0CB',
    fontSize: 11,
  },
  extraActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7.5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 222, 0.42)',
  },
  extraActionPillActive: {
    borderColor: 'rgba(245, 208, 254, 0.62)',
  },
  extraActionText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
});
