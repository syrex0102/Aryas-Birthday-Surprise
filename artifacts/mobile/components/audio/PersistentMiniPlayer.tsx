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
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import { MiniProgressHairline, MusicEqualizer } from '@/components/audio/MusicEqualizer';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { shouldShowMiniPlayer } from '@/services/audio/AudioPlaybackFeatures';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import {
  resolveTrackWithOverrides,
  useTrackMetadataOverrides,
} from '@/services/audio/trackMetadataStore';

interface PersistentMiniPlayerProps {
  activeRouteName?: string;
}

/**
 * Persistent bottom-docked mini-player rendered in the tab-bar vertical stack
 * directly above BottomNavigation so it never overlaps controls or page content,
 * reflects the single centralized audio engine state, and expands to FullScreenPlayerModal.
 */
export default React.memo(function PersistentMiniPlayer({
  activeRouteName,
}: PersistentMiniPlayerProps) {
  const { appForeground } = useAdaptivePerformance();
  const metadataOverrides = useTrackMetadataOverrides();
  const {
    currentTrack: rawCurrentTrack,
    currentTrackId,
    playbackStatus,
    isPlaying,
    isLoading,
    trackSources,
    togglePlayPause,
    next,
    openFullPlayer,
    listeningTogetherOn,
    toggleListeningTogether,
  } = useMusicPlayer();

  const handleExpand = useCallback(() => {
    openFullPlayer({ showQueue: false });
  }, [openFullPlayer]);

  const currentTrack = rawCurrentTrack
    ? resolveTrackWithOverrides(rawCurrentTrack, metadataOverrides)
    : rawCurrentTrack;

  // Render the mini-player ONLY when music is actively playing (and outside Melody).
  // When paused, stopped, idle, buffering without active play, or no track selected,
  // return null cleanly so layout space above BottomNavigation is reclaimed without interrupting audio.
  if (
    !shouldShowMiniPlayer({
      activeRouteName,
      hasCurrentTrack: Boolean(currentTrack),
      playbackStatus,
      isPlaying,
    })
  ) {
    return null;
  }

  const currentSource = trackSources[currentTrackId];
  const isUnavailable =
    playbackStatus === 'missing' ||
    playbackStatus === 'error' ||
    (currentSource ? !currentSource.uri : false);
  const isAakhriSaans = currentTrackId === 'aakhri_saans_ho';
  const artwork =
    BUNDLED_SOUNDTRACK_ASSETS[currentTrackId]?.artworkAsset ??
    BUNDLED_SOUNDTRACK_ASSETS['sab-tere'].artworkAsset;

  return (
    <View style={styles.outerWrap}>
      <GlassView
        radius={20}
        floating
        tintColor={isAakhriSaans ? 'rgba(58, 8, 28, 0.94)' : 'rgba(34, 8, 48, 0.94)'}
        style={[
          styles.card,
          isAakhriSaans && styles.cardAakhri,
          isPlaying && styles.cardPlaying,
        ]}
      >
        <LinearGradient
          colors={
            isAakhriSaans
              ? ['rgba(86, 12, 42, 0.92)', 'rgba(34, 4, 20, 0.97)']
              : ['rgba(68, 16, 74, 0.90)', 'rgba(22, 4, 34, 0.96)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View pointerEvents="none" style={styles.topSheen} />

        <View style={styles.row}>
          <TouchableOpacity
            onPress={handleExpand}
            activeOpacity={0.84}
            style={styles.infoTapArea}
            accessibilityRole="button"
            accessibilityLabel={`Expand player for ${currentTrack.title} by ${currentTrack.artist}`}
          >
            <View
              style={[
                styles.artRing,
                { borderColor: isAakhriSaans ? 'rgba(245, 210, 138, 0.72)' : `${currentTrack.accentColor}88` },
              ]}
            >
              <Image source={artwork} style={styles.art} />
            </View>

            <View style={styles.metaCol}>
              <View style={styles.titleRow}>
                {isPlaying && <MusicEqualizer active={appForeground} size="sm" color="#F5D28A" />}
                <Text numberOfLines={1} style={styles.title}>
                  {currentTrack.title}
                </Text>
                {listeningTogetherOn ? (
                  <TouchableOpacity
                    onPress={() => void toggleListeningTogether()}
                    style={[styles.specialChip, { backgroundColor: 'rgba(94, 234, 212, 0.2)', borderColor: '#5EEAD4', borderWidth: 1 }]}
                    accessibilityLabel="Synced music active, tap to stop sharing"
                  >
                    <Text style={[styles.specialChipText, { color: '#5EEAD4' }]}>2 PHONES</Text>
                  </TouchableOpacity>
                ) : isAakhriSaans ? (
                  <View style={styles.specialChip}>
                    <Text style={styles.specialChipText}>SPECIAL</Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={1} style={styles.subtitle}>
                {isUnavailable
                  ? 'Offline audio pending'
                  : currentTrack.artist}
              </Text>
            </View>
          </TouchableOpacity>

          <View style={styles.controls}>
            <TouchableOpacity
              onPress={() => void togglePlayPause()}
              disabled={isUnavailable}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? `Pause ${currentTrack.title}` : `Play ${currentTrack.title}`}
            >
              <LinearGradient
                colors={
                  isUnavailable
                    ? ['#4B324A', '#362138']
                    : isAakhriSaans
                      ? ['#D82E6E', '#9B1646']
                      : ['#FF2D95', '#B920C8']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.playBtn}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <AppIcon name={isPlaying ? 'pause' : 'play'} size={15} color="#FFFFFF" />
                )}
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void next()}
              style={styles.nextBtn}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Next song"
            >
              <AppIcon name="skip-forward" size={14} color="#FCE4F2" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleExpand}
              style={styles.nextBtn}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Open full screen player"
            >
              <AppIcon name="maximize" size={13} color="#F5D28A" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.progressWrap}>
          <MiniProgressHairline
            durationFallbackSec={currentSource?.durationSec ?? currentTrack.expectedDurationSec}
            visible={!isUnavailable}
            accentColor={isAakhriSaans ? '#F5D28A' : currentTrack.accentColor}
          />
        </View>
      </GlassView>
    </View>
  );
});

const styles = StyleSheet.create({
  outerWrap: {
    paddingHorizontal: 12,
    paddingTop: 4,
  },
  card: {
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.28)',
    overflow: 'hidden',
  },
  cardAakhri: {
    borderColor: 'rgba(245, 210, 138, 0.48)',
  },
  cardPlaying: {
    borderColor: 'rgba(255, 165, 218, 0.56)',
  },
  topSheen: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 232, 245, 0.42)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  infoTapArea: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  artRing: {
    padding: 1.5,
    borderRadius: 12,
    borderWidth: 1.2,
  },
  art: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  metaCol: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    color: '#FFF6FA',
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  specialChip: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.48)',
  },
  specialChipText: {
    color: '#F5D28A',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  subtitle: {
    color: '#DFB6CE',
    fontSize: 11,
    marginTop: 1,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 224, 240, 0.4)',
  },
  nextBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressWrap: {
    width: '100%',
  },
});
