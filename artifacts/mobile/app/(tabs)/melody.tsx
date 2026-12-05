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
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import FloatingHearts from '@/components/FloatingHearts';
import { GlassView } from '@/components/Glass';
import TabScene, { useScreenFocused } from '@/components/TabScene';
import AudioSeekBar from '@/components/audio/AudioSeekBar';
import { MiniProgressHairline, MusicEqualizer } from '@/components/audio/MusicEqualizer';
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
    <View style={styles.volumePanel}>
      <View style={styles.volumeRow}>
        <TouchableOpacity
          onPress={onToggleMute}
          style={styles.iconPillBtn}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Unmute audio' : 'Mute audio'}
        >
          <AppIcon name={muted || volume === 0 ? 'volume-x' : 'volume-2'} size={15} color="#FFD0E8" />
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
          style={styles.volumeSliderWrap}
          onLayout={handleLayout}
          {...responder.panHandlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Music volume"
        >
          <View style={styles.volumeRail} />
          <LinearGradient
            colors={['#FF70BD', '#FF1493']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.volumeFill, { width: barWidth * (effectivePercent / 100) }]}
          />
          <View
            style={[
              styles.volumeKnob,
              {
                left: Math.min(Math.max(barWidth * (effectivePercent / 100) - 6, 0), Math.max(0, barWidth - 12)),
              },
            ]}
          />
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

        <Text style={styles.volumePct}>{effectivePercent}%</Text>
      </View>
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
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} by ${track.artist}, ${track.sectionLabel}`}
      style={styles.trackTouchable}
    >
      <GlassView
        radius={20}
        tintColor={isCurrent ? 'rgba(255, 20, 147, 0.22)' : 'rgba(255, 20, 147, 0.08)'}
        style={[
          styles.trackCard,
          isCurrent && styles.trackCardActive,
          unavailable && styles.trackCardUnavailable,
        ]}
      >
        <LinearGradient
          colors={
            isCurrent
              ? ['rgba(120, 24, 96, 0.68)', 'rgba(54, 10, 62, 0.84)']
              : ['rgba(68, 16, 68, 0.50)', 'rgba(28, 6, 38, 0.72)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        <View
          style={[
            styles.trackLeft,
            {
              borderColor: isCurrent ? track.accentColor : 'rgba(255, 196, 232, 0.34)',
            },
          ]}
        >
          <Image source={artwork} style={styles.trackThumb} />
          {isPlayingThis && (
            <View style={styles.trackThumbOverlay}>
              <MusicEqualizer active size="sm" color="#FFFFFF" />
            </View>
          )}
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
            {isCurrent && !track.isOriginalHomeSong && (
              <View style={styles.activeNowTag}>
                <Text style={styles.activeNowTagText}>SELECTED</Text>
              </View>
            )}
          </View>

          <Text numberOfLines={2} style={styles.trackArtist}>
            {track.artist}
          </Text>

          <View style={styles.trackMetaRow}>
            <View style={[styles.sectionChip, { borderColor: `${track.accentColor}55` }]}>
              <View style={[styles.sectionMiniDot, { backgroundColor: track.accentColor }]} />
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
            <AppIcon name="upload" size={14} color="#F2C0DC" />
          </TouchableOpacity>

          <LinearGradient
            colors={
              unavailable
                ? ['rgba(120, 48, 86, 0.7)', 'rgba(84, 30, 62, 0.7)']
                : isPlayingThis
                  ? ['#FF1493', '#C026D3']
                  : isCurrent
                    ? ['rgba(255, 20, 147, 0.65)', 'rgba(192, 38, 211, 0.65)']
                    : ['rgba(255, 105, 180, 0.28)', 'rgba(168, 85, 247, 0.20)']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.rowPlayCircle}
          >
            {isLoadingThis ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <AppIcon
                name={unavailable ? 'alert-circle' : isPlayingThis ? 'pause' : 'play'}
                size={15}
                color="#FFFFFF"
              />
            )}
          </LinearGradient>
        </View>
      </GlassView>
    </TouchableOpacity>
  );
});

export default function AarusMelodyScreen() {
  const insets = useSafeAreaInsets();
  const isFocused = useScreenFocused();
  const { tier, effectMultiplier, appForeground } = useAdaptivePerformance();
  const scrollViewRef = useRef<ScrollView>(null);
  const dockedShownRef = useRef(false);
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
  const [showVolumeDrawer, setShowVolumeDrawer] = useState(false);
  const [showDockedPlayer, setShowDockedPlayer] = useState(false);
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

  // Use clean hysteresis so revealing the flex-docked mini bar below ScrollView never oscillates
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const nextVisible = dockedShownRef.current ? y > 240 : y > 320;
    if (nextVisible !== dockedShownRef.current) {
      dockedShownRef.current = nextVisible;
      setShowDockedPlayer(nextVisible);
    }
  }, []);

  const scrollToPlayerHero = useCallback(() => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  }, []);

  const repeatLabel = useMemo(() => {
    if (repeatMode === 'one') return '1';
    if (repeatMode === 'all') return 'All';
    return 'Off';
  }, [repeatMode]);

  const statusPillText = useMemo(() => {
    if (playbackStatus === 'missing') return 'Missing Audio';
    if (playbackStatus === 'error') return 'File Unplayable';
    if (playbackStatus === 'loading') return 'Preparing…';
    if (playbackStatus === 'playing') return 'Playing Offline';
    if (playbackStatus === 'paused') return 'Paused';
    if (currentCustomImport) return 'Vault Ready';
    return 'Offline Ready';
  }, [currentCustomImport, playbackStatus]);

  const effectivePercent = muted ? 0 : Math.round(volume * 100);

  // Subtle particles only when actively playing, screen focused, and device allows headroom
  const heartCount =
    isFocused && appForeground && isPlaying && tier !== 'low'
      ? Math.max(2, Math.round(3 * effectMultiplier))
      : 0;

  return (
    <TabScene>
      <View style={styles.root}>
        {heartCount > 0 && <FloatingHearts active count={heartCount} />}

        <ScrollView
          ref={scrollViewRef}
          style={styles.scrollView}
          onScroll={handleScroll}
          scrollEventThrottle={48}
          removeClippedSubviews={Platform.OS === 'android'}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 12,
              paddingBottom: showDockedPlayer ? 16 : 28,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.headerBlock}>
            <View style={styles.privacyRow}>
              <View style={styles.privacyPill}>
                <AppIcon name="shield" size={11} color="#FFE58F" />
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
            radius={28}
            floating
            tintColor="rgba(255, 20, 147, 0.14)"
            style={[styles.heroCard, isPlaying && styles.heroCardPlaying]}
          >
            <LinearGradient
              colors={['rgba(116, 24, 96, 0.72)', 'rgba(46, 9, 60, 0.88)', 'rgba(18, 3, 28, 0.96)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View pointerEvents="none" style={styles.heroCrystalHighlight} />

            <View style={styles.statusRow}>
              <View style={[styles.sectionPill, { borderColor: `${currentTrack.accentColor}88` }]}>
                <View style={[styles.sectionDot, { backgroundColor: currentTrack.accentColor }]} />
                <Text style={styles.sectionPillText}>{currentTrack.sectionLabel}</Text>
              </View>

              <View style={[styles.statusBadge, isCurrentUnavailable && styles.statusBadgeError]}>
                {isPlaying && (
                  <MusicEqualizer active={isFocused && appForeground} size="sm" color="#FFA8DA" />
                )}
                <Text style={styles.statusBadgeText}>{statusPillText}</Text>
              </View>
            </View>

            {/* Artwork Pedestal with per-song aura */}
            <View style={styles.artworkStage}>
              <View
                style={[
                  styles.artworkOuterGlow,
                  {
                    borderColor: isPlaying ? currentTrack.accentColor : `${currentTrack.accentColor}66`,
                    backgroundColor: `${currentTrack.accentColor}1E`,
                  },
                ]}
              >
                <View style={styles.artworkFrame}>
                  <Image source={currentArtwork} style={styles.heroArtwork} />
                  {isPlaying && (
                    <View style={styles.artworkLivePill}>
                      <MusicEqualizer active={isFocused && appForeground} size="sm" color="#FFFFFF" />
                    </View>
                  )}
                </View>
              </View>
            </View>

            <Text style={styles.heroTitle}>{currentTrack.title}</Text>
            <Text style={styles.heroArtist} numberOfLines={2}>
              {currentTrack.artist}
            </Text>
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

            {/* Main 5-Button Transport Deck — Skip buttons always remain responsive */}
            <View style={styles.transportRow}>
              <TouchableOpacity
                onPress={toggleShuffle}
                style={[styles.secondaryCtrlBtn, shuffle && styles.ctrlBtnHighlighted]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: shuffle }}
                accessibilityLabel={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
              >
                <AppIcon name="shuffle" size={17} color={shuffle ? '#FF8FD0' : '#DFB2CE'} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void previous()}
                style={styles.skipBtn}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Previous song"
              >
                <AppIcon name="skip-back" size={21} color="#FFF0F8" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void togglePlayPause()}
                disabled={isCurrentUnavailable}
                activeOpacity={0.86}
                accessibilityRole="button"
                accessibilityState={{ disabled: isCurrentUnavailable, selected: isPlaying }}
                accessibilityLabel={isPlaying ? `Pause ${currentTrack.title}` : `Play ${currentTrack.title}`}
              >
                <LinearGradient
                  colors={
                    isCurrentUnavailable ? ['#4B324A', '#362138'] : ['#FF2D95', '#C026D3']
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.heroPlayBtn}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <AppIcon name={isPlaying ? 'pause' : 'play'} size={25} color="#FFFFFF" />
                  )}
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void next()}
                style={styles.skipBtn}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Next song"
              >
                <AppIcon name="skip-forward" size={21} color="#FFF0F8" />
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
                  size={17}
                  color={repeatMode !== 'off' ? '#FF8FD0' : '#DFB2CE'}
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

            {/* Compact Utility Strip */}
            <View style={styles.optionsRow}>
              <TouchableOpacity
                onPress={() => setShowVolumeDrawer((prev) => !prev)}
                style={[styles.optionChip, showVolumeDrawer && styles.optionChipActive]}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Adjust audio volume"
              >
                <AppIcon
                  name={muted || volume === 0 ? 'volume-x' : 'volume-2'}
                  size={13}
                  color="#FFD0EA"
                />
                <Text style={styles.optionChipText}>{effectivePercent}%</Text>
              </TouchableOpacity>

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
                  color={backgroundPlaybackEnabled ? '#FFF0F8' : '#CFA1BE'}
                />
                <Text style={styles.optionChipText}>
                  Bg Play: {backgroundPlaybackEnabled ? 'On' : 'Off'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowVaultManager((prev) => !prev)}
                style={[styles.optionChip, showVaultManager && styles.optionChipActive]}
                activeOpacity={0.82}
                accessibilityRole="button"
              >
                <AppIcon name="lock" size={13} color="#FFE58F" />
                <Text style={styles.optionChipText}>
                  {showVaultManager ? 'Hide Vault' : 'Audio Vault'}
                </Text>
              </TouchableOpacity>
            </View>

            {showVolumeDrawer && (
              <VolumeControlRow
                volume={volume}
                muted={muted}
                onSetVolume={setVolume}
                onToggleMute={toggleMute}
              />
            )}

            {showVaultManager && (
              <View style={styles.vaultPanel}>
                <Text style={styles.vaultPanelTitle}>Private Offline Storage Details</Text>
                <Text style={styles.vaultPanelText}>
                  • Source:{' '}
                  {currentCustomImport
                    ? `Imported (${currentCustomImport.fileName})`
                    : `Bundled (${currentTrack.bundledAudioFilename})`}
                  {'\n'}• Privacy: Protected inside app-private storage with `.nomedia` (excluded
                  from public music scanners).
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
            <View>
              <Text style={styles.playlistHeading}>Your Birthday Soundtrack</Text>
              <Text style={styles.playlistSubheading}>
                {tracks.length} unique songs · Tap any card to play instantly
              </Text>
            </View>
            <View style={styles.queueCountPill}>
              <Text style={styles.queueCountText}>
                {currentTrack.order} / {tracks.length}
              </Text>
            </View>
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
          <GlassView radius={22} tintColor="rgba(255, 20, 147, 0.12)" style={styles.footerCard}>
            <Text style={styles.footerQuote}>&quot;Our love, our memories, our forever.&quot;</Text>
            <Text style={styles.footerSignature}>Made with endless love by Anup ❤️</Text>
          </GlassView>
        </ScrollView>

        {/* Grounded Non-Overlapping Now Playing Mini-Bar BELOW ScrollView (never overlaps song cards!) */}
        {showDockedPlayer && (
          <View style={styles.dockBarRegion}>
            <GlassView
              radius={20}
              floating
              tintColor="rgba(46, 10, 62, 0.94)"
              style={styles.dockCard}
            >
              <LinearGradient
                colors={['rgba(104, 22, 92, 0.88)', 'rgba(38, 8, 52, 0.96)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />

              <TouchableOpacity
                onPress={scrollToPlayerHero}
                activeOpacity={0.85}
                style={styles.dockInfoPressable}
                accessibilityRole="button"
                accessibilityLabel={`Scroll to ${currentTrack.title} player`}
              >
                <Image source={currentArtwork} style={styles.dockArtwork} />
                <View style={styles.dockTextCol}>
                  <View style={styles.dockTitleRow}>
                    <MusicEqualizer
                      active={isFocused && appForeground && isPlaying}
                      size="sm"
                      color="#FFB6DE"
                    />
                    <Text numberOfLines={1} style={styles.dockTitle}>
                      {currentTrack.title}
                    </Text>
                  </View>
                  <Text numberOfLines={1} style={styles.dockSubtitle}>
                    {isCurrentUnavailable ? 'Audio file missing' : currentTrack.artist}
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={styles.dockControls}>
                <TouchableOpacity
                  onPress={() => void previous()}
                  style={styles.dockStepBtn}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Previous song"
                >
                  <AppIcon name="skip-back" size={16} color="#FFF0F8" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void togglePlayPause()}
                  disabled={isCurrentUnavailable}
                  activeOpacity={0.84}
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
                >
                  <LinearGradient
                    colors={['#FF2D95', '#C026D3']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.dockPlayBtn}
                  >
                    {isLoading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <AppIcon name={isPlaying ? 'pause' : 'play'} size={16} color="#FFFFFF" />
                    )}
                  </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void next()}
                  style={styles.dockStepBtn}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Next song"
                >
                  <AppIcon name="skip-forward" size={16} color="#FFF0F8" />
                </TouchableOpacity>
              </View>

              <View style={styles.dockHairlineWrap}>
                <MiniProgressHairline
                  durationFallbackSec={currentSource?.durationSec ?? currentTrack.expectedDurationSec}
                  visible={!isCurrentUnavailable}
                  accentColor={currentTrack.accentColor}
                />
              </View>
            </GlassView>
          </View>
        )}
      </View>
    </TabScene>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
  },
  headerBlock: {
    alignItems: 'center',
    marginBottom: 14,
  },
  privacyRow: {
    marginBottom: 7,
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4.5,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 215, 0, 0.13)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.34)',
  },
  privacyPillText: {
    color: '#FFE88F',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.35,
  },
  screenTitle: {
    color: '#FFF2F8',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  screenSubtitle: {
    color: '#EAB4D4',
    fontSize: 13.5,
    fontStyle: 'italic',
    marginTop: 3,
    textAlign: 'center',
  },
  heroCard: {
    padding: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 224, 0.34)',
  },
  heroCardPlaying: {
    borderColor: 'rgba(255, 128, 200, 0.72)',
  },
  heroCrystalHighlight: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1,
    backgroundColor: 'rgba(255, 234, 248, 0.45)',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  sectionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sectionPillText: {
    color: '#FFF0F8',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 20, 147, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 165, 215, 0.42)',
  },
  statusBadgeError: {
    backgroundColor: 'rgba(255, 70, 95, 0.24)',
    borderColor: 'rgba(255, 120, 140, 0.48)',
  },
  statusBadgeText: {
    color: '#FFF0F8',
    fontSize: 10.5,
    fontWeight: '700',
  },
  artworkStage: {
    alignItems: 'center',
    marginBottom: 12,
  },
  artworkOuterGlow: {
    padding: 5,
    borderRadius: 30,
    borderWidth: 1.5,
  },
  artworkFrame: {
    position: 'relative',
    width: 162,
    height: 162,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#1B0726',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 238, 0.35)',
  },
  heroArtwork: {
    width: '100%',
    height: '100%',
  },
  artworkLivePill: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(22, 4, 28, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 175, 222, 0.60)',
  },
  heroTitle: {
    color: '#FFF5FA',
    fontSize: 22.5,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  heroArtist: {
    color: '#F7C2E0',
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 3,
    lineHeight: 18,
  },
  heroQuote: {
    color: '#DCA8C8',
    fontSize: 12.5,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 5,
    marginBottom: 14,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 195, 75, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 122, 0.36)',
    marginBottom: 12,
  },
  noticeBannerText: {
    flex: 1,
    color: '#FFE9A8',
    fontSize: 12,
    fontWeight: '600',
  },
  missingBanner: {
    padding: 13,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 72, 118, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 126, 162, 0.42)',
    marginBottom: 14,
    gap: 8,
  },
  missingBannerTitle: {
    color: '#FFE0EA',
    fontSize: 13.5,
    fontWeight: '800',
  },
  missingBannerText: {
    color: '#FFBBD0',
    fontSize: 12,
    lineHeight: 17,
  },
  supplyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FF1493',
    marginTop: 2,
  },
  supplyActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingHorizontal: 6,
  },
  secondaryCtrlBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 232, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnHighlighted: {
    backgroundColor: 'rgba(255, 20, 147, 0.28)',
    borderColor: 'rgba(255, 165, 215, 0.56)',
  },
  repeatTag: {
    position: 'absolute',
    bottom: 2,
    right: 3,
    color: '#CCA0BB',
    fontSize: 8.5,
    fontWeight: '800',
  },
  repeatTagActive: {
    color: '#FFB0DC',
  },
  skipBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 200, 232, 0.30)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPlayBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 224, 244, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
  },
  optionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 230, 0.24)',
  },
  optionChipActive: {
    backgroundColor: 'rgba(255, 20, 147, 0.25)',
    borderColor: 'rgba(255, 165, 215, 0.52)',
  },
  optionChipText: {
    color: '#FFF0F8',
    fontSize: 11,
    fontWeight: '600',
  },
  volumePanel: {
    marginTop: 12,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 232, 0.22)',
  },
  volumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconPillBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVolBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 105, 180, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVolText: {
    color: '#FFF0F8',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 18,
  },
  volumeSliderWrap: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
  },
  volumeRail: {
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  volumeFill: {
    position: 'absolute',
    left: 0,
    height: 4.5,
    borderRadius: 2.25,
  },
  volumeKnob: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#FF69B4',
  },
  volumePct: {
    color: '#F2C0DC',
    fontSize: 11,
    fontWeight: '700',
    minWidth: 34,
    textAlign: 'right',
  },
  vaultPanel: {
    marginTop: 12,
    padding: 13,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.30)',
  },
  vaultPanelTitle: {
    color: '#FFE599',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
  },
  vaultPanelText: {
    color: '#ECC0DB',
    fontSize: 11.5,
    lineHeight: 17,
  },
  vaultBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  vaultActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#FF1493',
  },
  vaultActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  vaultRestoreBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    justifyContent: 'center',
  },
  vaultRestoreText: {
    color: '#FFF0F8',
    fontSize: 12,
    fontWeight: '600',
  },
  playlistHeader: {
    marginTop: 22,
    marginBottom: 12,
    paddingHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  playlistHeading: {
    color: '#FFF2F8',
    fontSize: 19.5,
    fontWeight: '800',
  },
  playlistSubheading: {
    color: '#DCA8C8',
    fontSize: 12,
    marginTop: 2,
  },
  queueCountPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 20, 147, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 165, 215, 0.40)',
  },
  queueCountText: {
    color: '#FFB0DC',
    fontSize: 11,
    fontWeight: '800',
  },
  playlistStack: {
    gap: 11,
  },
  trackTouchable: {
    width: '100%',
  },
  trackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 178, 224, 0.26)',
    overflow: 'hidden',
  },
  trackCardActive: {
    borderColor: 'rgba(255, 130, 198, 0.82)',
  },
  trackCardUnavailable: {
    borderColor: 'rgba(255, 110, 140, 0.45)',
  },
  trackLeft: {
    position: 'relative',
    width: 54,
    height: 54,
    borderRadius: 15,
    overflow: 'hidden',
    borderWidth: 1.5,
  },
  trackThumb: {
    width: '100%',
    height: '100%',
  },
  trackThumbOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 2, 24, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackBadgeNum: {
    position: 'absolute',
    left: 4,
    top: 4,
    width: 17,
    height: 17,
    borderRadius: 8.5,
    backgroundColor: 'rgba(13, 0, 24, 0.80)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 232, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackBadgeNumText: {
    color: '#FFF0F8',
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
    color: '#FFF2F8',
    fontSize: 15.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  trackTitleActive: {
    color: '#FFB6DE',
  },
  homeOrigTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 215, 0, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.42)',
  },
  homeOrigTagText: {
    color: '#FFE88F',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  activeNowTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 20, 147, 0.30)',
    borderWidth: 1,
    borderColor: 'rgba(255, 165, 215, 0.56)',
  },
  activeNowTagText: {
    color: '#FFF0F8',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  trackArtist: {
    color: '#ECC0DB',
    fontSize: 12,
    marginTop: 1.5,
  },
  trackMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
  },
  sectionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 105, 180, 0.16)',
    borderWidth: 1,
    flexShrink: 1,
  },
  sectionMiniDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  sectionChipText: {
    color: '#FFD0E9',
    fontSize: 10,
    fontWeight: '700',
  },
  trackDurationText: {
    color: '#C794B4',
    fontSize: 10.5,
    fontWeight: '600',
  },
  missingRowNote: {
    color: '#FF9FB8',
    fontSize: 10.5,
    marginTop: 4,
    lineHeight: 14,
  },
  importedRowNote: {
    color: '#FFE599',
    fontSize: 10.5,
    marginTop: 3,
  },
  trackRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallImportBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 232, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowPlayCircle: {
    width: 37,
    height: 37,
    borderRadius: 18.5,
    borderWidth: 1,
    borderColor: 'rgba(255, 200, 232, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerCard: {
    marginTop: 22,
    paddingVertical: 20,
    paddingHorizontal: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 178, 224, 0.28)',
  },
  footerQuote: {
    color: '#FFF0F8',
    fontSize: 14.5,
    fontStyle: 'italic',
    fontWeight: '600',
    textAlign: 'center',
  },
  footerSignature: {
    color: '#FFC0E2',
    fontSize: 13.5,
    fontWeight: '800',
    marginTop: 6,
    textAlign: 'center',
  },
  dockBarRegion: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 6,
    backgroundColor: 'transparent',
  },
  dockCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 11,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 150, 212, 0.54)',
    overflow: 'hidden',
  },
  dockInfoPressable: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dockArtwork: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 200, 232, 0.42)',
  },
  dockTextCol: {
    flex: 1,
    minWidth: 0,
  },
  dockTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dockTitle: {
    color: '#FFF2F8',
    fontSize: 13.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  dockSubtitle: {
    color: '#DFB0CB',
    fontSize: 11,
    marginTop: 1,
  },
  dockControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dockStepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockPlayBtn: {
    width: 35,
    height: 35,
    borderRadius: 17.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockHairlineWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
});
