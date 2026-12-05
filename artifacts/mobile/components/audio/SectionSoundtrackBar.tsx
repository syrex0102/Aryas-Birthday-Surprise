import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
    importAuthorizedFileForTrack,
  } = useMusicPlayer();

  const [importing, setImporting] = useState(false);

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

  const handleImport = useCallback(async () => {
    setImporting(true);
    try {
      const outcome = await importAuthorizedFileForTrack(recommendedId);
      if (!outcome.canceled) {
        Alert.alert(
          outcome.success ? "Saved to Aaru's Melody" : 'Audio Not Added',
          outcome.message,
        );
      }
    } finally {
      setImporting(false);
    }
  }, [importAuthorizedFileForTrack, recommendedId]);

  const openMelodyScreen = useCallback(() => {
    router.push('/(tabs)/melody');
  }, [router]);

  if (variant === 'pill') {
    const activeForDisplay = isPlaying ? activeTrack : recommendedTrack;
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
          {isThisLoading ? (
            <ActivityIndicator size="small" color="#FFE5F1" />
          ) : isPlaying ? (
            <MusicEqualizer active size="sm" color="#FF8CCB" />
          ) : (
            <AppIcon name="play" size={13} color="#FFE5F1" />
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
    ? sourceState?.errorMessage ?? `Add authorized file: ${recommendedTrack.bundledAudioFilename}`
    : isThisPlaying
      ? `Playing now · ${recommendedTrack.artist}`
      : isPlaying
        ? `Playing "${activeTrack.title}" · Tap to switch`
        : isThisTrackSelected && playbackStatus === 'paused'
          ? `Paused · ${recommendedTrack.artist}`
          : subtitleOverride ?? recommendedTrack.dedicatedNote;

  return (
    <GlassView
      radius={isSlideshow ? 18 : 20}
      floating
      tintColor={
        isEnding
          ? 'rgba(255, 112, 166, 0.16)'
          : isSlideshow
            ? 'rgba(18, 4, 34, 0.78)'
            : 'rgba(255, 20, 147, 0.11)'
      }
      style={[
        styles.stripOuter,
        isSlideshow && styles.slideshowOuter,
        isEnding && styles.endingOuter,
        isThisPlaying && styles.stripOuterActive,
      ]}
    >
      <LinearGradient
        colors={
          isEnding
            ? ['rgba(58, 12, 48, 0.85)', 'rgba(26, 5, 30, 0.92)']
            : isSlideshow
              ? ['rgba(26, 6, 38, 0.88)', 'rgba(14, 3, 24, 0.94)']
              : ['rgba(44, 10, 44, 0.72)', 'rgba(20, 4, 28, 0.84)']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.stripInner}>
        <View style={[styles.artworkWrap, isThisPlaying && styles.artworkWrapActive]}>
          <Image source={artworkSource} style={styles.thumb} />
          {isThisPlaying && (
            <View style={styles.thumbEqOverlay}>
              <MusicEqualizer active size="sm" color="#FFFFFF" />
            </View>
          )}
        </View>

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
                <Text style={styles.liveTagText}>PLAYING</Text>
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
        </View>

        <View style={styles.actionsCol}>
          {isThisTrackSelected && !isMissingOrBroken && (
            <TouchableOpacity
              onPress={() => void next()}
              style={styles.miniStepBtn}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Next soundtrack song"
            >
              <AppIcon name="skip-forward" size={14} color="#F7C2E0" />
            </TouchableOpacity>
          )}

          {isMissingOrBroken ? (
            <TouchableOpacity
              onPress={() => void handleImport()}
              disabled={importing}
              style={styles.importBtn}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel={`Supply audio for ${recommendedTrack.title}`}
            >
              {importing ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <AppIcon name="upload" size={15} color="#FFFFFF" />
              )}
            </TouchableOpacity>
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
                  isThisPlaying
                    ? ['#FF2D95', '#C026D3']
                    : ['#FF1493', '#D92694']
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
                    size={16}
                    color="#FFFFFF"
                  />
                )}
              </LinearGradient>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={openMelodyScreen}
            style={styles.openBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open Aaru's Melody"
          >
            <AppIcon name="music" size={14} color="#FFD2EB" />
          </TouchableOpacity>
        </View>
      </View>

      <MiniProgressHairline
        durationFallbackSec={sourceState?.durationSec ?? recommendedTrack.expectedDurationSec}
        visible={isThisTrackSelected && !isMissingOrBroken}
        accentColor={isEnding ? '#FFD700' : recommendedTrack.accentColor}
      />
    </GlassView>
  );
}

const styles = StyleSheet.create({
  stripOuter: {
    borderWidth: 1,
    borderColor: 'rgba(255, 165, 215, 0.24)',
    overflow: 'hidden',
  },
  stripOuterActive: {
    borderColor: 'rgba(255, 110, 185, 0.62)',
  },
  slideshowOuter: {
    borderColor: 'rgba(255, 160, 212, 0.34)',
  },
  endingOuter: {
    borderColor: 'rgba(255, 215, 0, 0.34)',
    marginTop: 14,
  },
  stripInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 13,
    gap: 12,
  },
  artworkWrap: {
    position: 'relative',
    width: 48,
    height: 48,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 180, 222, 0.32)',
    overflow: 'hidden',
  },
  artworkWrapActive: {
    borderColor: 'rgba(255, 105, 180, 0.85)',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  thumbEqOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 2, 24, 0.48)',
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
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  eyebrow: {
    color: '#F5B8DC',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.15,
    flexShrink: 1,
  },
  eyebrowEnding: {
    color: '#FFE066',
  },
  liveTag: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 20, 147, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.45)',
  },
  liveTagText: {
    color: '#FFE5F1',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  title: {
    color: '#FFF2F8',
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: 0.15,
    marginTop: 2,
  },
  subtitle: {
    color: '#D59CBE',
    fontSize: 11.5,
    marginTop: 2,
  },
  errorSubtitle: {
    color: '#FF9EB5',
  },
  actionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  miniStepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 220, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  importBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 86, 150, 0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 200, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  openBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 105, 180, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 220, 0.26)',
    alignItems: 'center',
    justifyContent: 'center',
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
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 18,
    backgroundColor: 'rgba(42, 8, 44, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.36)',
    maxWidth: 156,
  },
  pillPlayBtnActive: {
    backgroundColor: 'rgba(255, 20, 147, 0.24)',
    borderColor: 'rgba(255, 140, 203, 0.68)',
  },
  pillText: {
    color: '#FFF0F7',
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  pillSwitchBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(192, 38, 211, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(232, 121, 249, 0.34)',
    maxWidth: 108,
  },
  pillSwitchText: {
    color: '#F5D0FE',
    fontSize: 10.5,
    fontWeight: '700',
  },
});
