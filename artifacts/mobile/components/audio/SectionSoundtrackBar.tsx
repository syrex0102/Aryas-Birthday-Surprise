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
import { useRouter } from 'expo-router';
import { GlassView } from '@/components/Glass';
import AppIcon from '@/components/AppIcon';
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
          onPress={handlePrimaryAction}
          style={styles.pillPlayBtn}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel={
            isPlaying ? `Pause ${activeTrack.title}` : `Play ${recommendedTrack.title}`
          }
        >
          {isLoading && isThisTrackSelected ? (
            <ActivityIndicator size="small" color="#FFE5F1" />
          ) : (
            <AppIcon
              name={isPlaying ? 'pause' : 'play'}
              size={14}
              color="#FFE5F1"
            />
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
            <Text style={styles.pillSwitchText}>Play {recommendedTrack.title}</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  const isSlideshow = variant === 'slideshow';
  const isEnding = variant === 'ending';

  const statusLine = isMissingOrBroken
    ? sourceState?.errorMessage ?? `Add authorized file: ${recommendedTrack.bundledAudioFilename}`
    : isThisTrackSelected && isPlaying
      ? `Playing now · ${recommendedTrack.artist}`
      : isPlaying
        ? `Playing "${activeTrack.title}" · Tap Play to switch`
        : isThisTrackSelected && playbackStatus === 'paused'
          ? `Paused · ${recommendedTrack.title}`
          : subtitleOverride ?? recommendedTrack.dedicatedNote;

  return (
    <GlassView
      radius={isSlideshow ? 16 : 18}
      floating
      tintColor={
        isEnding
          ? 'rgba(255, 112, 166, 0.18)'
          : isSlideshow
            ? 'rgba(18, 4, 34, 0.72)'
            : 'rgba(255, 20, 147, 0.10)'
      }
      style={[
        styles.strip,
        isSlideshow && styles.slideshowStrip,
        isEnding && styles.endingStrip,
      ]}
    >
      <Image source={artworkSource} style={styles.thumb} />

      <View style={styles.infoCol}>
        <Text numberOfLines={1} style={styles.eyebrow}>
          {recommendedTrack.sectionLabel.toUpperCase()}
        </Text>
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
        {isMissingOrBroken ? (
          <TouchableOpacity
            onPress={handleImport}
            disabled={importing}
            style={styles.importBtn}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel={`Supply audio for ${recommendedTrack.title}`}
          >
            {importing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <AppIcon name="upload" size={14} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={handlePrimaryAction}
            disabled={isLoading && isThisTrackSelected}
            style={[styles.playBtn, isThisTrackSelected && isPlaying && styles.playBtnActive]}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel={
              isThisTrackSelected && isPlaying
                ? `Pause ${recommendedTrack.title}`
                : `Play ${recommendedTrack.title}`
            }
          >
            {isLoading && isThisTrackSelected ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <AppIcon
                name={isThisTrackSelected && isPlaying ? 'pause' : 'play'}
                size={15}
                color="#FFFFFF"
              />
            )}
          </TouchableOpacity>
        )}

        <TouchableOpacity
          onPress={openMelodyScreen}
          style={styles.openBtn}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Open Aaru's Melody"
        >
          <AppIcon name="music" size={14} color="#FFB8DB" />
        </TouchableOpacity>
      </View>
    </GlassView>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 11,
  },
  slideshowStrip: {
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.34)',
  },
  endingStrip: {
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.28)',
    marginTop: 14,
  },
  thumb: {
    width: 42,
    height: 42,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 222, 0.35)',
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    color: '#FFD700',
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  title: {
    color: '#FFEAF4',
    fontSize: 14.5,
    fontWeight: '700',
    marginTop: 1,
  },
  subtitle: {
    color: '#D59CBE',
    fontSize: 11.5,
    marginTop: 1,
  },
  errorSubtitle: {
    color: '#FF9EB5',
  },
  actionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FF1493',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtnActive: {
    backgroundColor: '#C026D3',
  },
  importBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 86, 150, 0.4)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 200, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  openBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 105, 180, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 220, 0.22)',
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
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 20, 147, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 200, 0.35)',
    maxWidth: 148,
  },
  pillText: {
    color: '#FFE5F1',
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  pillSwitchBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(192, 38, 211, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(232, 121, 249, 0.3)',
  },
  pillSwitchText: {
    color: '#F5D0FE',
    fontSize: 10.5,
    fontWeight: '600',
  },
});
