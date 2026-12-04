import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import FloatingHearts from '@/components/FloatingHearts';
import { GlassView } from '@/components/Glass';
import TabScene, { useScreenFocused } from '@/components/TabScene';
import AudioSeekBar from '@/components/audio/AudioSeekBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import { buildMissingAudioGuidance } from '@/services/audio/AudioValidation';
import {
  formatAudioTime,
  type SoundtrackTrackMetadata,
  type TrackId,
} from '@/services/audio/soundtrackCatalog';

function VolumeControlRow({
  volume,
  muted,
  onSetVolume,
  onToggleMute,
}: {
  volume: number;
  muted: boolean;
  onSetVolume: (next: number) => void;
  onToggleMute: () => void;
}) {
  const widthRef = useRef(0);
  const [barWidth, setBarWidth] = useState(0);

  const commitFromEvent = useCallback(
    (event: GestureResponderEvent) => {
      const w = widthRef.current;
      if (w <= 0) return;
      const ratio = Math.min(1, Math.max(0, event.nativeEvent.locationX / w));
      onSetVolume(ratio);
    },
    [onSetVolume],
  );

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: commitFromEvent,
        onPanResponderMove: commitFromEvent,
        onPanResponderRelease: commitFromEvent,
      }),
    [commitFromEvent],
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    widthRef.current = w;
    setBarWidth(w);
  }, []);

  const effectivePercent = muted ? 0 : Math.round(volume * 100);

  return (
    <View style={styles.volumeRow}>
      <TouchableOpacity
        onPress={onToggleMute}
        style={styles.iconPillBtn}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={muted ? 'Unmute audio' : 'Mute audio'}
      >
        <AppIcon name={muted || volume === 0 ? 'volume-x' : 'volume-2'} size={16} color="#FFB8DB" />
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => onSetVolume(volume - 0.15)}
        style={styles.stepVolBtn}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Decrease volume"
      >
        <Text style={styles.stepVolText}>-</Text>
      </TouchableOpacity>

      <View
        onLayout={handleLayout}
        {...responder.panHandlers}
        style={styles.volumeBarTouch}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Volume"
        accessibilityValue={{ min: 0, max: 100, now: effectivePercent }}
      >
        <View style={styles.volumeTrack}>
          <View style={[styles.volumeFill, { width: `${effectivePercent}%` }]} />
        </View>
        {barWidth > 0 && (
          <View
            pointerEvents="none"
            style={[
              styles.volumeThumb,
              { left: Math.max(0, Math.min(barWidth - 10, (barWidth * effectivePercent) / 100 - 5)) },
            ]}
          />
        )}
      </View>

      <TouchableOpacity
        onPress={() => onSetVolume(volume + 0.15)}
        style={styles.stepVolBtn}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Increase volume"
      >
        <Text style={styles.stepVolText}>+</Text>
      </TouchableOpacity>

      <Text style={styles.volumePctText}>{effectivePercent}%</Text>
    </View>
  );
}

const PlaylistTrackCard = React.memo(function PlaylistTrackCard({
  track,
  isCurrent,
  isPlayingThis,
  isLoadingThis,
  isMissing,
  isCorrupt,
  isImported,
  importedName,
  onSelectPlay,
  onImportFile,
}: {
  track: SoundtrackTrackMetadata;
  isCurrent: boolean;
  isPlayingThis: boolean;
  isLoadingThis: boolean;
  isMissing: boolean;
  isCorrupt: boolean;
  isImported: boolean;
  importedName?: string;
  onSelectPlay: (trackId: TrackId) => void;
  onImportFile: (trackId: TrackId) => void;
}) {
  const artwork = BUNDLED_SOUNDTRACK_ASSETS[track.id].artworkAsset;
  const unavailable = isMissing || isCorrupt;

  return (
    <TouchableOpacity
      onPress={() => onSelectPlay(track.id)}
      activeOpacity={0.84}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} by ${track.artist}, ${track.sectionLabel}`}
      style={styles.trackTouchable}
    >
      <GlassView
        radius={18}
        tintColor={isCurrent ? 'rgba(255, 20, 147, 0.19)' : 'rgba(255, 20, 147, 0.06)'}
        style={[
          styles.trackCard,
          isCurrent && styles.trackCardActive,
          unavailable && styles.trackCardUnavailable,
        ]}
      >
        <View style={styles.trackLeft}>
          <Image source={artwork} style={styles.trackThumb} />
          <View style={styles.trackBadgeNum}>
            <Text style={styles.trackBadgeNumText}>{track.order}</Text>
          </View>
        </View>

        <View style={styles.trackCenter}>
          <View style={styles.trackTopLine}>
            <Text numberOfLines={1} style={[styles.trackTitle, isCurrent && styles.trackTitleActive]}>
              {track.title}
            </Text>
            {track.isOriginalHomeSong && (
              <View style={styles.homeOrigTag}>
                <Text style={styles.homeOrigTagText}>HOME</Text>
              </View>
            )}
          </View>

          <Text numberOfLines={1} style={styles.trackArtist}>
            {track.artist}
          </Text>

          <View style={styles.trackMetaRow}>
            <View style={styles.sectionChip}>
              <Text numberOfLines={1} style={styles.sectionChipText}>
                {track.sectionLabel}
              </Text>
            </View>
            <Text style={styles.trackDurationText}>
              {unavailable
                ? isMissing
                  ? 'Missing file'
                  : 'Corrupted file'
                : `${formatAudioTime(track.expectedDurationSec)}${isImported ? ' · Custom' : ''}`}
            </Text>
          </View>

          {unavailable && (
            <Text style={styles.missingRowNote} numberOfLines={2}>
              {buildMissingAudioGuidance(track)}
            </Text>
          )}
          {isImported && importedName && !unavailable && (
            <Text style={styles.importedRowNote} numberOfLines={1}>
              Private Sandbox: {importedName}
            </Text>
          )}
        </View>

        <View style={styles.trackRight}>
          <TouchableOpacity
            onPress={() => onImportFile(track.id)}
            style={styles.smallImportBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Supply or replace audio file for ${track.title}`}
          >
            <AppIcon name="upload" size={14} color="#E6B2CE" />
          </TouchableOpacity>

          <View style={[styles.rowPlayCircle, isPlayingThis && styles.rowPlayCircleActive]}>
            {isLoadingThis ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <AppIcon
                name={unavailable ? 'alert-circle' : isPlayingThis ? 'pause' : 'play'}
                size={15}
                color="#FFFFFF"
              />
            )}
          </View>
        </View>
      </GlassView>
    </TouchableOpacity>
  );
});

export default function AarusMelodyScreen() {
  const insets = useSafeAreaInsets();
  const isFocused = useScreenFocused();
  const { tier, effectMultiplier } = useAdaptivePerformance();
  const {
    tracks,
    currentTrack,
    currentTrackId,
    playbackStatus,
    isPlaying,
    isLoading,
    volume,
    muted,
    repeatMode,
    shuffle,
    backgroundPlaybackEnabled,
    errorMessage,
    interruptionNotice,
    sandboxProtected,
    trackSources,
    importedTracks,
    playTrack,
    togglePlayPause,
    next,
    previous,
    seekTo,
    setVolume,
    toggleMute,
    cycleRepeatMode,
    toggleShuffle,
    setBackgroundPlaybackEnabled,
    importAuthorizedFileForTrack,
    restoreBundledAudioForTrack,
  } = useMusicPlayer();

  const [showVaultManager, setShowVaultManager] = useState(false);
  const [busyTrackId, setBusyTrackId] = useState<TrackId | null>(null);

  const currentSource = trackSources[currentTrackId];
  const currentArtwork = BUNDLED_SOUNDTRACK_ASSETS[currentTrackId].artworkAsset;
  const currentCustomImport = importedTracks[currentTrackId];
  const isCurrentUnavailable =
    playbackStatus === 'missing' ||
    playbackStatus === 'error' ||
    (currentSource ? !currentSource.uri : false);

  const handleSelectOrToggleTrack = useCallback(
    (trackId: TrackId) => {
      if (trackId === currentTrackId) {
        void togglePlayPause();
      } else {
        void playTrack(trackId);
      }
    },
    [currentTrackId, playTrack, togglePlayPause],
  );

  const handleImportForTrack = useCallback(
    async (trackId: TrackId) => {
      setBusyTrackId(trackId);
      try {
        const result = await importAuthorizedFileForTrack(trackId);
        if (!result.canceled) {
          Alert.alert(
            result.success ? "Saved to Private Vault" : 'Unable to Import Audio',
            result.message,
          );
        }
      } finally {
        setBusyTrackId(null);
      }
    },
    [importAuthorizedFileForTrack],
  );

  const handleRestoreBundled = useCallback(
    async (trackId: TrackId) => {
      setBusyTrackId(trackId);
      try {
        await restoreBundledAudioForTrack(trackId);
      } finally {
        setBusyTrackId(null);
      }
    },
    [restoreBundledAudioForTrack],
  );

  const repeatLabel = useMemo(() => {
    if (repeatMode === 'one') return '1';
    if (repeatMode === 'all') return 'All';
    return 'Off';
  }, [repeatMode]);

  const statusPillText = useMemo(() => {
    if (playbackStatus === 'missing') return 'Missing Audio File';
    if (playbackStatus === 'error') return 'File Unplayable';
    if (playbackStatus === 'loading') return 'Preparing Track…';
    if (playbackStatus === 'playing') return 'Playing Offline';
    if (playbackStatus === 'paused') return 'Paused';
    if (currentCustomImport) return 'Private Sandbox Ready';
    return 'Offline Ready';
  }, [currentCustomImport, playbackStatus]);

  // Subtle particles only when actively playing, screen focused, and device allows headroom
  const heartCount = isFocused && isPlaying && tier !== 'low' ? Math.max(2, Math.round(3 * effectMultiplier)) : 0;

  return (
    <TabScene>
      <View style={styles.root}>
        {heartCount > 0 && <FloatingHearts active count={heartCount} />}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 14,
            paddingBottom: insets.bottom + 110 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
      >
        {/* Header */}
        <View style={styles.headerBlock}>
          <View style={styles.privacyRow}>
            <View style={styles.privacyPill}>
              <AppIcon name="shield" size={12} color="#FFD700" />
              <Text style={styles.privacyPillText}>
                {sandboxProtected ? 'OFFLINE PRIVATE SANDBOX' : 'OFFLINE ROMANTIC SOUNDTRACK'}
              </Text>
            </View>
          </View>
          <Text style={styles.screenTitle}>Aaru&apos;s Melody ❤️</Text>
          <Text style={styles.screenSubtitle}>&quot;Every song reminds me of you ♡&quot;</Text>
        </View>

        {/* Now Playing Hero Showcase */}
        <GlassView
          radius={26}
          floating
          tintColor="rgba(255, 20, 147, 0.13)"
          style={styles.heroCard}
        >
          <LinearGradient
            colors={['rgba(255, 20, 147, 0.14)', 'rgba(130, 30, 180, 0.08)', 'rgba(13, 0, 24, 0.35)']}
            style={StyleSheet.absoluteFill}
          />

          <View style={styles.statusRow}>
            <View style={[styles.sectionPill, { borderColor: `${currentTrack.accentColor}66` }]}>
              <Text style={[styles.sectionPillText, { color: '#FFE8F4' }]}>
                {currentTrack.sectionLabel}
              </Text>
            </View>
            <View style={[styles.statusBadge, isCurrentUnavailable && styles.statusBadgeError]}>
              <Text style={styles.statusBadgeText}>{statusPillText}</Text>
            </View>
          </View>

          <View style={[styles.artworkFrame, isPlaying && styles.artworkFramePlaying]}>
            <Image source={currentArtwork} style={styles.heroArtwork} />
          </View>

          <Text style={styles.heroTitle}>{currentTrack.title}</Text>
          <Text style={styles.heroArtist}>{currentTrack.artist}</Text>
          <Text style={styles.heroQuote}>{currentTrack.dedicatedNote}</Text>

          {interruptionNotice && (
            <View style={styles.noticeBanner}>
              <AppIcon name="alert-circle" size={14} color="#FFD77A" />
              <Text style={styles.noticeBannerText}>{interruptionNotice}</Text>
            </View>
          )}

          {isCurrentUnavailable && (
            <View style={styles.missingBanner}>
              <Text style={styles.missingBannerTitle}>Authorized Audio File Needed</Text>
              <Text style={styles.missingBannerText}>
                {errorMessage ?? buildMissingAudioGuidance(currentTrack)}
              </Text>
              <TouchableOpacity
                onPress={() => void handleImportForTrack(currentTrackId)}
                disabled={busyTrackId === currentTrackId}
                style={styles.supplyActionBtn}
                activeOpacity={0.85}
              >
                {busyTrackId === currentTrackId ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <AppIcon name="upload" size={15} color="#FFFFFF" />
                    <Text style={styles.supplyActionText}>Supply Authorized File</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* Seek Bar + Timestamps */}
          <AudioSeekBar
            durationFallbackSec={currentSource?.durationSec ?? currentTrack.expectedDurationSec}
            disabled={isCurrentUnavailable}
            onSeek={seekTo}
            accentColor={currentTrack.accentColor}
          />

          {/* Main Transport Controls */}
          <View style={styles.transportRow}>
            <TouchableOpacity
              onPress={toggleShuffle}
              style={[styles.secondaryCtrlBtn, shuffle && styles.ctrlBtnHighlighted]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: shuffle }}
              accessibilityLabel={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            >
              <AppIcon name="shuffle" size={18} color={shuffle ? '#FF7BC2' : '#CE9BB8'} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void previous()}
              style={styles.skipBtn}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="Previous song"
            >
              <AppIcon name="skip-back" size={22} color="#FFE8F4" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void togglePlayPause()}
              disabled={isLoading || isCurrentUnavailable}
              activeOpacity={0.86}
              accessibilityRole="button"
              accessibilityState={{ disabled: isLoading || isCurrentUnavailable, selected: isPlaying }}
              accessibilityLabel={isPlaying ? `Pause ${currentTrack.title}` : `Play ${currentTrack.title}`}
            >
              <LinearGradient
                colors={
                  isCurrentUnavailable
                    ? ['#4B324A', '#362138']
                    : ['#FF1493', '#C026D3']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.heroPlayBtn}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <AppIcon name={isPlaying ? 'pause' : 'play'} size={26} color="#FFFFFF" />
                )}
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void next()}
              style={styles.skipBtn}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="Next song"
            >
              <AppIcon name="skip-forward" size={22} color="#FFE8F4" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={cycleRepeatMode}
              style={[
                styles.secondaryCtrlBtn,
                repeatMode !== 'off' && styles.ctrlBtnHighlighted,
              ]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Repeat mode ${repeatMode}`}
            >
              <AppIcon
                name="repeat"
                size={18}
                color={repeatMode !== 'off' ? '#FF7BC2' : '#CE9BB8'}
              />
              <Text
                style={[
                  styles.repeatTag,
                  repeatMode !== 'off' && styles.repeatTagActive,
                ]}
              >
                {repeatLabel}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Volume Control */}
          <VolumeControlRow
            volume={volume}
            muted={muted}
            onSetVolume={setVolume}
            onToggleMute={toggleMute}
          />

          {/* Quick Options Row */}
          <View style={styles.optionsRow}>
            <TouchableOpacity
              onPress={() => setBackgroundPlaybackEnabled(!backgroundPlaybackEnabled)}
              style={[
                styles.optionChip,
                backgroundPlaybackEnabled && styles.optionChipActive,
              ]}
              activeOpacity={0.82}
              accessibilityRole="switch"
              accessibilityState={{ checked: backgroundPlaybackEnabled }}
            >
              <AppIcon
                name="disc"
                size={13}
                color={backgroundPlaybackEnabled ? '#FFE5F1' : '#BB88A8'}
              />
              <Text style={styles.optionChipText}>
                Background Play: {backgroundPlaybackEnabled ? 'On' : 'Off'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setShowVaultManager((prev) => !prev)}
              style={styles.optionChip}
              activeOpacity={0.82}
              accessibilityRole="button"
            >
              <AppIcon name="lock" size={13} color="#FFD700" />
              <Text style={styles.optionChipText}>
                {showVaultManager ? 'Hide Private Vault' : 'Audio Storage'}
              </Text>
            </TouchableOpacity>
          </View>

          {showVaultManager && (
            <View style={styles.vaultPanel}>
              <Text style={styles.vaultPanelTitle}>Private Offline Storage Details</Text>
              <Text style={styles.vaultPanelText}>
                • Source: {currentCustomImport ? `Imported (${currentCustomImport.fileName})` : `Bundled (${currentTrack.bundledAudioFilename})`}
                {'\n'}• Privacy: Protected inside app-private storage with `.nomedia` (excluded from public gallery/music scanners).
                {'\n'}• Zero duplicates, zero external uploads, works 100% offline.
              </Text>
              <View style={styles.vaultBtnRow}>
                <TouchableOpacity
                  onPress={() => void handleImportForTrack(currentTrackId)}
                  style={styles.vaultActionBtn}
                  activeOpacity={0.84}
                >
                  <AppIcon name="upload" size={14} color="#FFFFFF" />
                  <Text style={styles.vaultActionText}>Import Custom Audio</Text>
                </TouchableOpacity>

                {currentCustomImport && (
                  <TouchableOpacity
                    onPress={() => void handleRestoreBundled(currentTrackId)}
                    style={styles.vaultRestoreBtn}
                    activeOpacity={0.84}
                  >
                    <Text style={styles.vaultRestoreText}>Restore Default</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
        </GlassView>

        {/* Full Soundtrack Playlist */}
        <View style={styles.playlistHeader}>
          <Text style={styles.playlistHeading}>Your Birthday Soundtrack</Text>
          <Text style={styles.playlistSubheading}>
            {tracks.length} tracks · Every section holds its own melody
          </Text>
        </View>

        <View style={styles.playlistStack}>
          {tracks.map((track) => {
            const src = trackSources[track.id];
            const isCurrent = track.id === currentTrackId;
            return (
              <PlaylistTrackCard
                key={track.id}
                track={track}
                isCurrent={isCurrent}
                isPlayingThis={isCurrent && isPlaying}
                isLoadingThis={isCurrent && isLoading}
                isMissing={src ? src.availability === 'missing' : false}
                isCorrupt={src ? src.availability === 'corrupt' || src.availability === 'unsupported' : false}
                isImported={Boolean(importedTracks[track.id])}
                importedName={importedTracks[track.id]?.fileName}
                onSelectPlay={handleSelectOrToggleTrack}
                onImportFile={handleImportForTrack}
              />
            );
          })}
        </View>

        {/* Emotional Footer */}
        <GlassView radius={20} tintColor="rgba(255, 20, 147, 0.08)" style={styles.footerCard}>
          <Text style={styles.footerQuote}>&quot;Our love, our memories, our forever.&quot;</Text>
          <Text style={styles.footerSignature}>Made with endless love by Anup ❤️</Text>
        </GlassView>
      </ScrollView>
      </View>
    </TabScene>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
  },
  headerBlock: {
    alignItems: 'center',
    marginBottom: 18,
  },
  privacyRow: {
    marginBottom: 8,
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 215, 0, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.25)',
  },
  privacyPillText: {
    color: '#FFE599',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  screenTitle: {
    color: '#FFE5F1',
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  screenSubtitle: {
    color: '#E5A3C7',
    fontSize: 14,
    fontStyle: 'italic',
    marginTop: 4,
    textAlign: 'center',
  },
  heroCard: {
    padding: 18,
    overflow: 'hidden',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 130, 200, 0.28)',
    marginBottom: 24,
  },
  statusRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  sectionPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 20, 147, 0.16)',
    borderWidth: 1,
    flexShrink: 1,
  },
  sectionPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  statusBadgeError: {
    backgroundColor: 'rgba(239, 68, 68, 0.24)',
  },
  statusBadgeText: {
    color: '#FFD9EB',
    fontSize: 10.5,
    fontWeight: '700',
  },
  artworkFrame: {
    width: 176,
    height: 176,
    borderRadius: 24,
    padding: 4,
    backgroundColor: 'rgba(255, 105, 180, 0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 180, 224, 0.35)',
    marginBottom: 16,
  },
  artworkFramePlaying: {
    borderColor: '#FF69B4',
  },
  heroArtwork: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
  },
  heroTitle: {
    color: '#FFF0F7',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  heroArtist: {
    color: '#EDAAC9',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  heroQuote: {
    color: '#CA8CAE',
    fontSize: 12.5,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 12,
    paddingHorizontal: 8,
  },
  noticeBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 215, 0, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.25)',
    marginBottom: 10,
  },
  noticeBannerText: {
    color: '#FFE6A3',
    fontSize: 12,
    flex: 1,
  },
  missingBanner: {
    width: '100%',
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.36)',
    marginBottom: 10,
  },
  missingBannerTitle: {
    color: '#FFD4DA',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  missingBannerText: {
    color: '#FBCFE8',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
  },
  supplyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#FF1493',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  supplyActionText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  transportRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingHorizontal: 4,
  },
  secondaryCtrlBtn: {
    minWidth: 46,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 6,
  },
  ctrlBtnHighlighted: {
    backgroundColor: 'rgba(255, 20, 147, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 123, 194, 0.42)',
  },
  repeatTag: {
    color: '#CE9BB8',
    fontSize: 10,
    fontWeight: '700',
  },
  repeatTagActive: {
    color: '#FF7BC2',
  },
  skipBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPlayBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  volumeRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
  },
  iconPillBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVolBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 105, 180, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVolText: {
    color: '#FFE5F1',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 18,
  },
  volumeBarTouch: {
    flex: 1,
    height: 26,
    justifyContent: 'center',
    position: 'relative',
  },
  volumeTrack: {
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  volumeFill: {
    height: '100%',
    backgroundColor: '#FF69B4',
  },
  volumeThumb: {
    position: 'absolute',
    top: 8,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFF5FA',
  },
  volumePctText: {
    color: '#D8A2C0',
    fontSize: 11,
    fontWeight: '700',
    width: 34,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  optionsRow: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    marginTop: 14,
  },
  optionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 224, 0.18)',
  },
  optionChipActive: {
    backgroundColor: 'rgba(255, 20, 147, 0.2)',
    borderColor: 'rgba(255, 105, 180, 0.45)',
  },
  optionChipText: {
    color: '#FFE5F1',
    fontSize: 11.5,
    fontWeight: '600',
  },
  vaultPanel: {
    width: '100%',
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(13, 0, 24, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 224, 0.22)',
  },
  vaultPanelTitle: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  vaultPanelText: {
    color: '#DEB2CD',
    fontSize: 11.5,
    lineHeight: 17,
  },
  vaultBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  vaultActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FF1493',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 11,
  },
  vaultActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  vaultRestoreBtn: {
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 224, 0.35)',
    justifyContent: 'center',
  },
  vaultRestoreText: {
    color: '#FFB8DB',
    fontSize: 12,
    fontWeight: '600',
  },
  playlistHeader: {
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  playlistHeading: {
    color: '#FFE5F1',
    fontSize: 18,
    fontWeight: '800',
  },
  playlistSubheading: {
    color: '#CA8CAE',
    fontSize: 12,
    marginTop: 2,
  },
  playlistStack: {
    gap: 10,
    marginBottom: 22,
  },
  trackTouchable: {
    borderRadius: 18,
  },
  trackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    gap: 11,
  },
  trackCardActive: {
    borderWidth: 1,
    borderColor: 'rgba(255, 105, 180, 0.58)',
  },
  trackCardUnavailable: {
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  trackLeft: {
    position: 'relative',
  },
  trackThumb: {
    width: 48,
    height: 48,
    borderRadius: 12,
  },
  trackBadgeNum: {
    position: 'absolute',
    top: -4,
    left: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#1A0030',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackBadgeNumText: {
    color: '#FFD700',
    fontSize: 9.5,
    fontWeight: '800',
  },
  trackCenter: {
    flex: 1,
    minWidth: 0,
  },
  trackTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trackTitle: {
    color: '#FFE5F1',
    fontSize: 14.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  trackTitleActive: {
    color: '#FFA6CA',
  },
  homeOrigTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 215, 0, 0.16)',
  },
  homeOrigTagText: {
    color: '#FFD700',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  trackArtist: {
    color: '#C995B2',
    fontSize: 11.5,
    marginTop: 1,
  },
  trackMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
  },
  sectionChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    maxWidth: '72%',
  },
  sectionChipText: {
    color: '#F3B8D8',
    fontSize: 10,
    fontWeight: '600',
  },
  trackDurationText: {
    color: '#AA7896',
    fontSize: 10.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  missingRowNote: {
    color: '#FCA5A5',
    fontSize: 10.5,
    marginTop: 4,
  },
  importedRowNote: {
    color: '#FCD34D',
    fontSize: 10.5,
    marginTop: 4,
  },
  trackRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  smallImportBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowPlayCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 20, 147, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowPlayCircleActive: {
    backgroundColor: '#C026D3',
  },
  footerCard: {
    padding: 18,
    alignItems: 'center',
    marginBottom: 8,
  },
  footerQuote: {
    color: '#FFE5F1',
    fontSize: 14,
    fontStyle: 'italic',
    fontWeight: '600',
    textAlign: 'center',
  },
  footerSignature: {
    color: '#FF78B8',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 6,
    textAlign: 'center',
  },
});
