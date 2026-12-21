import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { GlassView } from '@/components/Glass';
import AppIcon from '@/components/AppIcon';
import { MiniProgressHairline, MusicEqualizer } from '@/components/audio/MusicEqualizer';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import {
  getTrackById,
  getRecommendedTrackIdForSection,
  type SoundtrackSectionId,
} from '@/services/audio/soundtrackCatalog';

interface SectionSoundtrackBarProps {
  section: SoundtrackSectionId;
  variant?: 'strip' | 'pill' | 'slideshow' | 'ending';
  subtitleOverride?: string;
}

export default function SectionSoundtrackBar({
  section,
  variant = 'strip',
  subtitleOverride,
}: SectionSoundtrackBarProps) {
  const router = useRouter();
  const {
    currentTrackId,
    playbackStatus,
    isPlaying,
    isLoading,
    trackSources,
    playTrack,
    next,
    togglePlayPause,
    openFullPlayer,
  } = useMusicPlayer();

  const recommendedId = getRecommendedTrackIdForSection(section);
  const recommendedTrack = getTrackById(recommendedId);
  const isThisTrackSelected = currentTrackId === recommendedId;
  const activeTrack = getTrackById(currentTrackId);
  const sourceState = trackSources[recommendedId];
  const isMissingOrBroken = sourceState ? !sourceState.uri : false;
  const isThisPlaying = isThisTrackSelected && isPlaying;
  const isThisLoading = isThisTrackSelected && isLoading;

  const artworkSource = BUNDLED_SOUNDTRACK_ASSETS[recommendedId].artworkAsset;

  const handlePrimaryAction = useCallback(async () => {
    if (isThisTrackSelected) {
      await togglePlayPause();
    } else {
      await playTrack(recommendedId);
    }
  }, [isThisTrackSelected, playTrack, recommendedId, togglePlayPause]);

  const openMelodyScreen = useCallback(() => {
    router.push('/(tabs)/melody');
  }, [router]);

  if (variant === 'pill') {
    const activeForDisplay = isPlaying ? activeTrack : recommendedTrack;
    const displayArtwork = BUNDLED_SOUNDTRACK_ASSETS[activeForDisplay.id].artworkAsset;
    return (
      <View style={styles.pillRow}>
        <TouchableOpacity
          onPress={() => void handlePrimaryAction()}
          style={[styles.pillPlayBtn, isPlaying && styles.pillPlayBtnActive]}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel={
            isPlaying ? `Pause ${activeTrack.title}` : `Play ${recommendedTrack.title}`
          }
        >
          <Image source={displayArtwork} style={styles.pillThumb} />
          {isThisLoading ? (
            <ActivityIndicator size="small" color="#FFE5F1" />
          ) : isPlaying ? (
            <MusicEqualizer active size="sm" color="#FFB6DC" />
          ) : (
            <AppIcon name="play" size={12} color="#FFE5F1" />
          )}
          <Text numberOfLines={1} style={styles.pillText}>
            {isPlaying ? activeForDisplay.title : recommendedTrack.title}
          </Text>
        </TouchableOpacity>
        {isPlaying && !isThisTrackSelected && (
          <TouchableOpacity
            onPress={() => void playTrack(recommendedId)}
            style={styles.pillSwitchBtn}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel={`Switch to ${recommendedTrack.title}`}
          >
            <Text numberOfLines={1} style={styles.pillSwitchText}>
              {recommendedTrack.title}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  const isSlideshow = variant === 'slideshow';
  const isEnding = variant === 'ending';

  const statusLine = isMissingOrBroken
    ? sourceState?.errorMessage ?? `Offline asset unavailable (${recommendedTrack.bundledAudioFilename})`
    : isThisPlaying
      ? `Playing now · ${recommendedTrack.artist}`
      : isPlaying
        ? `Playing "${activeTrack.title}" · Tap to switch`
        : isThisTrackSelected && playbackStatus === 'paused'
          ? `Paused · ${recommendedTrack.artist}`
          : subtitleOverride ?? recommendedTrack.dedicatedNote;

  const gradientColors: [string, string, string] = isEnding
    ? ['rgba(122, 24, 88, 0.72)', 'rgba(54, 10, 56, 0.88)', 'rgba(22, 4, 30, 0.94)']
    : isSlideshow
      ? ['rgba(58, 18, 92, 0.82)', 'rgba(28, 7, 50, 0.90)', 'rgba(15, 3, 28, 0.95)']
      : ['rgba(108, 22, 92, 0.68)', 'rgba(46, 10, 62, 0.86)', 'rgba(20, 4, 32, 0.94)'];

  return (
    <GlassView
      radius={isSlideshow ? 24 : 26}
      floating
      tintColor={
        isEnding
          ? 'rgba(255, 112, 166, 0.16)'
          : isSlideshow
            ? 'rgba(40, 12, 68, 0.78)'
            : 'rgba(255, 20, 147, 0.10)'
      }
      style={[
        styles.stripOuter,
        isSlideshow && styles.slideshowOuter,
        isEnding && styles.endingOuter,
        isThisPlaying && styles.stripOuterActive,
      ]}
    >
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.topSpecularSheen} />

      <View style={styles.stripInner}>
        <TouchableOpacity
          onPress={() => openFullPlayer({ showQueue: false })}
          activeOpacity={0.84}
          accessibilityRole="button"
          accessibilityLabel={`Open full player for ${recommendedTrack.title}`}
          style={[
            styles.artworkHalo,
            {
              borderColor: isThisPlaying
                ? isEnding
                  ? 'rgba(255, 215, 0, 0.85)'
                  : recommendedTrack.accentColor
                : 'rgba(255, 196, 232, 0.30)',
            },
          ]}
        >
          <View style={styles.artworkWrap}>
            <Image source={artworkSource} style={styles.thumb} />
            {isThisPlaying && (
              <View style={styles.thumbEqOverlay}>
                <MusicEqualizer active size="sm" color="#FFFFFF" />
              </View>
            )}
          </View>
        </TouchableOpacity>

        <View style={styles.infoCol}>
          <View style={styles.eyebrowRow}>
            <View
              style={[
                styles.eyebrowDot,
                { backgroundColor: isEnding ? '#FFD700' : recommendedTrack.accentColor },
              ]}
            />
            <Text numberOfLines={1} style={[styles.eyebrow, isEnding && styles.eyebrowEnding]}>
              {recommendedTrack.sectionLabel.toUpperCase()}
            </Text>
            {isThisPlaying && (
              <View style={styles.liveTag}>
                <Text style={styles.liveTagText}>NOW PLAYING</Text>
              </View>
            )}
          </View>

          <Text numberOfLines={1} style={styles.title}>
            {recommendedTrack.title}
          </Text>

          <Text
            numberOfLines={isMissingOrBroken ? 2 : 1}
            style={[styles.subtitle, isMissingOrBroken && styles.errorSubtitle]}
          >
            {statusLine}
          </Text>

          <View style={styles.infoProgress}>
            <MiniProgressHairline
              durationFallbackSec={sourceState?.durationSec ?? recommendedTrack.expectedDurationSec}
              visible={isThisTrackSelected && !isMissingOrBroken}
              accentColor={isEnding ? '#FFD700' : recommendedTrack.accentColor}
            />
          </View>
        </View>

        <View style={styles.actionsCol}>
          <View style={styles.transportRow}>
            {isThisTrackSelected && !isMissingOrBroken && (
              <TouchableOpacity
                onPress={() => void next()}
                style={styles.miniStepBtn}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Next soundtrack song"
              >
                <AppIcon name="skip-forward" size={15} color="#FCE0F0" />
              </TouchableOpacity>
            )}

            {isMissingOrBroken ? (
              <View style={styles.importBtn}>
                <AppIcon name="alert-circle" size={16} color="#FFB8D3" />
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => void handlePrimaryAction()}
                activeOpacity={0.84}
                accessibilityRole="button"
                accessibilityLabel={
                  isThisPlaying ? `Pause ${recommendedTrack.title}` : `Play ${recommendedTrack.title}`
                }
              >
                <LinearGradient
                  colors={
                    isEnding
                      ? ['#FF2D95', '#EAB308']
                      : isThisPlaying
                        ? ['#FF5FAE', '#C026D3']
                        : ['#FF6BB8', '#D92694']
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.playBtn}
                >
                  {isThisLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <AppIcon
                      name={isThisPlaying ? 'pause' : 'play'}
                      size={17}
                      color="#FFFFFF"
                    />
                  )}
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            onPress={openMelodyScreen}
            style={styles.openBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open Aaru's Melody"
          >
            <AppIcon name="music" size={13} color="#FFD8EE" />
            <Text style={styles.openBtnText}>MELODY</Text>
          </TouchableOpacity>
        </View>
      </View>
    </GlassView>
  );
}

const styles = StyleSheet.create({
  stripOuter: {
    borderWidth: 1,
    borderColor: 'rgba(255, 178, 224, 0.34)',
    overflow: 'hidden',
  },
  stripOuterActive: {
    borderColor: 'rgba(255, 130, 198, 0.78)',
  },
  slideshowOuter: {
    borderColor: 'rgba(202, 168, 255, 0.44)',
  },
  endingOuter: {
    borderColor: 'rgba(255, 215, 0, 0.44)',
    marginTop: 14,
  },
  topSpecularSheen: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: 1,
    backgroundColor: 'rgba(255, 232, 246, 0.38)',
  },
  stripInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 13,
    gap: 12,
  },
  artworkHalo: {
    padding: 2.5,
    borderRadius: 19,
    borderWidth: 1.5,
    backgroundColor: 'rgba(255, 20, 147, 0.10)',
  },
  artworkWrap: {
    position: 'relative',
    width: 52,
    height: 52,
    borderRadius: 16,
    overflow: 'hidden',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  thumbEqOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 2, 24, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrow: {
    color: '#FFE599',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.15,
    flexShrink: 1,
  },
  eyebrowEnding: {
    color: '#FFE87A',
  },
  liveTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 20, 147, 0.34)',
    borderWidth: 1,
    borderColor: 'rgba(255, 170, 218, 0.56)',
  },
  liveTagText: {
    color: '#FFF0F8',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  title: {
    color: '#FFF5FA',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 2,
  },
  subtitle: {
    color: '#EAC0D8',
    fontSize: 11.5,
    marginTop: 2,
  },
  errorSubtitle: {
    color: '#FF9EB5',
  },
  infoProgress: {
    marginTop: 5,
  },
  actionsCol: {
    alignItems: 'center',
    gap: 8,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  miniStepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 200, 232, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 220, 240, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  importBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 86, 150, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 215, 0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  openBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 105, 180, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 230, 0.28)',
    justifyContent: 'center',
  },
  openBtnText: {
    color: '#FFD8EE',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  pillPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 5,
    paddingRight: 11,
    paddingVertical: 5,
    borderRadius: 18,
    backgroundColor: 'rgba(62, 12, 60, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(255, 165, 215, 0.42)',
    maxWidth: 168,
  },
  pillPlayBtnActive: {
    backgroundColor: 'rgba(255, 20, 147, 0.28)',
    borderColor: 'rgba(255, 165, 215, 0.72)',
  },
  pillThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 200, 232, 0.45)',
  },
  pillText: {
    color: '#FFF2F8',
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  pillSwitchBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(192, 38, 211, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(232, 121, 249, 0.38)',
    maxWidth: 108,
  },
  pillSwitchText: {
    color: '#F5D0FE',
    fontSize: 10.5,
    fontWeight: '700',
  },
});
