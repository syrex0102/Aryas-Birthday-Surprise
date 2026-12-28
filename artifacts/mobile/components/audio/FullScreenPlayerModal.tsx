import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';
import AudioSeekBar from '@/components/audio/AudioSeekBar';
import { LiveAudioWaveform } from '@/components/audio/LiveAudioWaveform';
import { MusicEqualizer } from '@/components/audio/MusicEqualizer';
import VolumeControlBar from '@/components/audio/VolumeControlBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import {
  buildMissingAudioGuidance,
  describeBackgroundPlaybackMode,
} from '@/services/audio/AudioValidation';
import {
  type CrossfadeDurationSec,
  type PlaybackSpeedOption,
} from '@/services/audio/AudioPlaybackFeatures';
import { formatAudioTime, getTrackById, type TrackId } from '@/services/audio/soundtrackCatalog';
import { formatSyncHealthLabel, LISTEN_DRIFT_HARD_SEEK_MS } from '@/services/audio/sharedMusicModel';
import {
  resolveTrackWithOverrides,
  useTrackMetadataOverrides,
} from '@/services/audio/trackMetadataStore';

const SERIF_FONT = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const USE_NATIVE_DRIVER = Platform.OS !== 'web';
type PlayerTab = 'now' | 'queue' | 'room' | 'tuning';

/**
 * Redesigned Dedicated Full-Screen Music Player & Together Listening Room.
 * Uses strictly the single MusicPlayerContext + SharedMusicSyncCoordinator session.
 */
export default function FullScreenPlayerModal() {
  const insets = useSafeAreaInsets();
  const { height: viewportHeight, width: viewportWidth } = useWindowDimensions();
  const { appForeground, tier } = useAdaptivePerformance();
  const reduceMotion = useReducedMotion();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const {
    tracks: rawTracks,
    currentTrack: rawCurrentTrack,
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
    trackSources,
    crossfadeDurationSec,
    upNextQueue,
    allowQueueDuplicates,
    playbackRate,
    normalizationEnabled,
    soundProfileId,
    equalizerCapabilities,
    liveSpectrumLevels,
    songMemories,
    currentTrackWaveform,
    waveformLoading,
    isFavoriteTrack,
    toggleFavoriteTrack,
    enqueueTrack,
    playNextTrack,
    removeQueuedTrack,
    reorderQueuedTrack,
    clearQueue,
    toggleAllowQueueDuplicates,
    setPlaybackRate,
    toggleNormalization,
    setSoundProfile,
    isFullPlayerOpen,
    fullPlayerShowQueue,
    playTrack,
    selectTrack,
    togglePlayPause,
    stop,
    next,
    previous,
    seekTo,
    setVolume,
    toggleMute,
    cycleRepeatMode,
    toggleShuffle,
    setBackgroundPlaybackEnabled,
    closeFullPlayer,
    listeningTogetherOn,
    syncingTogether,
    syncDriftMs,
    syncRttMs,
    listenTogetherPartner,
    toggleListeningTogether,
  } = useMusicPlayer();

  const metadataOverrides = useTrackMetadataOverrides();
  const tracks = useMemo(
    () => rawTracks.map((t) => resolveTrackWithOverrides(t, metadataOverrides)),
    [metadataOverrides, rawTracks],
  );
  const currentTrack = useMemo(
    () => resolveTrackWithOverrides(rawCurrentTrack, metadataOverrides),
    [metadataOverrides, rawCurrentTrack],
  );

  const [activeTab, setActiveTab] = useState<PlayerTab>('now');
  const isCurrentFavorite = isFavoriteTrack(currentTrackId);
  const haloAnim = useRef(new Animated.Value(0)).current;
  const artSwapAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (isFullPlayerOpen) {
      setActiveTab(fullPlayerShowQueue ? 'queue' : 'now');
    }
  }, [fullPlayerShowQueue, isFullPlayerOpen]);

  useEffect(() => {
    if (!isFullPlayerOpen || reduceMotion) {
      artSwapAnim.setValue(1);
      return;
    }
    artSwapAnim.setValue(0.88);
    Animated.timing(artSwapAnim, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [artSwapAnim, currentTrackId, isFullPlayerOpen, reduceMotion]);

  useEffect(() => {
    if (!isFullPlayerOpen || !isPlaying || !appForeground || tier === 'low' || reduceMotion) {
      haloAnim.setValue(0.35);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(haloAnim, {
          toValue: 1,
          duration: 2800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(haloAnim, {
          toValue: 0,
          duration: 2800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [appForeground, haloAnim, isFullPlayerOpen, isPlaying, reduceMotion, tier]);

  const handleSelectQueueTrack = useCallback(
    (trackId: TrackId) => {
      if (trackId === currentTrackId) {
        void togglePlayPause();
      } else {
        void playTrack(trackId);
      }
    },
    [currentTrackId, playTrack, togglePlayPause],
  );

  const isAakhriSaans = currentTrackId === 'aakhri_saans_ho';
  const currentSource = trackSources[currentTrackId];
  const isUnavailable =
    playbackStatus === 'missing' ||
    playbackStatus === 'error' ||
    (currentSource ? !currentSource.uri : false);
  const currentArtwork =
    BUNDLED_SOUNDTRACK_ASSETS[currentTrackId]?.artworkAsset ??
    BUNDLED_SOUNDTRACK_ASSETS['sab-tere'].artworkAsset;
  const bgInfo = useMemo(
    () => describeBackgroundPlaybackMode(backgroundPlaybackEnabled),
    [backgroundPlaybackEnabled],
  );
  const repeatLabel = repeatMode === 'one' ? '1' : repeatMode === 'all' ? 'All' : 'Off';

  const artworkSize = Math.min(252, Math.max(176, Math.min(viewportWidth - 96, viewportHeight * 0.29)));
  const haloScale = haloAnim.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.05] });
  const haloOpacity = haloAnim.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.7] });

  if (!isFullPlayerOpen) return null;

  return (
    <Modal
      visible
      animationType={reduceMotion ? 'none' : 'slide'}
      transparent={false}
      statusBarTranslucent
      onRequestClose={closeFullPlayer}
    >
      <GestureHandlerRootView style={[styles.root, { backgroundColor: theme.bgPage }]}>
        <LinearGradient
          colors={
            theme.isLight
              ? theme.backdropColors
              : isAakhriSaans
                ? ['#3B0620', '#1B0212', '#0B0109', '#050004']
                : ['#230538', '#120220', '#090013', '#050009']
          }
          locations={[0, 0.36, 0.74, 1]}
          style={StyleSheet.absoluteFill}
        />

        <View
          style={[
            styles.content,
            {
              paddingTop: Math.max(insets.top, 12) + 6,
              paddingBottom: Math.max(insets.bottom, 14) + 8,
            },
          ]}
        >
          {/* Aligned Top Header Row (40x40 symmetric touch targets) */}
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={closeFullPlayer}
              style={[styles.topBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Minimize player"
            >
              <AppIcon name="chevron-down" size={20} color={theme.textPrimary} />
            </TouchableOpacity>

            <View style={styles.topCenter}>
              <Text style={[styles.topEyebrow, { color: theme.accentPrimary }]} numberOfLines={1}>
                {listeningTogetherOn ? 'PAIRED SYNC ACTIVE' : isAakhriSaans ? 'SPECIAL SONG' : 'MUSIC PLAYER'}
              </Text>
              <Text numberOfLines={1} style={[styles.topSectionLabel, { color: theme.textSecondary }]}>
                {currentTrack.sectionLabel} · Track {currentTrack.order}/{tracks.length}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => toggleFavoriteTrack(currentTrackId)}
              style={[
                styles.topBtn,
                { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                isCurrentFavorite && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary },
              ]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: isCurrentFavorite }}
              accessibilityLabel={isCurrentFavorite ? 'Remove song from favorites' : 'Favorite song'}
            >
              <AppIcon
                name={isCurrentFavorite ? 'heart-filled' : 'heart'}
                size={18}
                color={isCurrentFavorite ? theme.accentPrimary : theme.textPrimary}
              />
            </TouchableOpacity>
          </View>

          {/* Smooth Capsule 4-Mode Switcher */}
          <PillSegmentedTabs
            value={activeTab}
            onChange={setActiveTab}
            palette={pillPalette}
            height={42}
            style={{ marginBottom: 10 }}
            accessibilityLabel="Music player tabs"
            items={[
              { id: 'now', label: 'Player' },
              { id: 'queue', label: 'Queue', count: upNextQueue.length > 0 ? upNextQueue.length : undefined },
              { id: 'room', label: listeningTogetherOn ? 'Room ●' : 'Together' },
              { id: 'tuning', label: 'Tuning' },
            ]}
          />

          {/* TAB 1: NOW PLAYING */}
          {activeTab === 'now' && (
            <View style={styles.playerBody}>
              <View style={styles.artworkArea}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.artworkAura,
                    {
                      width: artworkSize + 30,
                      height: artworkSize + 30,
                      borderRadius: (artworkSize + 30) / 2,
                      borderColor: isAakhriSaans
                        ? 'rgba(245, 210, 138, 0.48)'
                        : `${currentTrack.accentColor}66`,
                      backgroundColor: `${currentTrack.accentColor}14`,
                      opacity: haloOpacity,
                      transform: [{ scale: haloScale }],
                    },
                  ]}
                />

                <Animated.View
                  style={[
                    styles.artworkPedestal,
                    {
                      width: artworkSize,
                      height: artworkSize,
                      borderColor: isAakhriSaans
                        ? 'rgba(245, 210, 138, 0.65)'
                        : 'rgba(255, 198, 232, 0.36)',
                      opacity: artSwapAnim,
                      transform: [{ scale: artSwapAnim }],
                    },
                  ]}
                >
                  <Image source={currentArtwork} style={{ width: '100%', height: '100%' }} />
                  {isPlaying && (
                    <View
                      style={[
                        styles.eqCornerBadge,
                        {
                          backgroundColor: theme.surfaceElevated,
                          borderColor: theme.accentBorder,
                        },
                      ]}
                    >
                      <MusicEqualizer active={appForeground} size="sm" color={theme.accentPrimary} />
                    </View>
                  )}
                </Animated.View>
              </View>

              {/* Real-Time Spectrum Visualizer Strip when active */}
              {liveSpectrumLevels.length > 0 && isPlaying && (
                <View style={styles.spectrumRow} accessibilityLabel="Live audio spectrum">
                  {liveSpectrumLevels.slice(0, 16).map((lv, idx) => (
                    <View
                      key={`spec-${idx}`}
                      style={[
                        styles.spectrumBar,
                        {
                          height: Math.max(4, Math.round(lv * 22)),
                          backgroundColor:
                            idx % 3 === 0 ? theme.accentPrimary : isAakhriSaans ? theme.goldAccent : currentTrack.accentColor,
                        },
                      ]}
                    />
                  ))}
                </View>
              )}

              <View style={styles.metaBlock}>
                <Text style={[styles.songTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {currentTrack.title}
                </Text>
                <Text style={[styles.songArtist, { color: theme.textSecondary }]} numberOfLines={1}>
                  {currentTrack.artist}
                </Text>
                <Text style={[styles.songQuote, { color: theme.textMuted }]} numberOfLines={2}>
                  {songMemories[currentTrackId]?.memoryNote ||
                    currentTrack.subtitleQuote ||
                    currentTrack.dedicatedNote}
                </Text>
                {(playbackRate !== 1 || soundProfileId !== 'natural' || normalizationEnabled) && (
                  <TouchableOpacity
                    onPress={() => setActiveTab('tuning')}
                    activeOpacity={0.8}
                    style={[
                      styles.activeOptionBadgeRow,
                      { backgroundColor: theme.badgeBg, borderColor: theme.badgeBorder },
                    ]}
                  >
                    <AppIcon name="sliders" size={11} color={theme.badgeText} />
                    <Text style={[styles.activeOptionBadgeTxt, { color: theme.badgeText }]}>
                      {[
                        playbackRate !== 1 ? `${playbackRate}x Speed` : null,
                        soundProfileId !== 'natural'
                          ? soundProfileId === 'warm-night'
                            ? 'Warm Mode'
                            : 'Clarity Mode'
                          : null,
                        normalizationEnabled ? 'Normalized' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {interruptionNotice ? (
                <View style={[styles.noticePill, { backgroundColor: theme.badgeBg, borderColor: theme.badgeBorder, borderWidth: 1 }]}>
                  <AppIcon name="alert-circle" size={13} color={theme.goldAccent} />
                  <Text style={[styles.noticeText, { color: theme.textPrimary }]} numberOfLines={2}>
                    {interruptionNotice}
                  </Text>
                </View>
              ) : null}

              {isUnavailable ? (
                <GlassView radius={14} tintColor={theme.dangerTint} style={[styles.unavailableBox, { borderColor: theme.dangerText, borderWidth: 1 }]}>
                  <Text style={[styles.unavailableText, { color: theme.dangerText }]}>
                    {errorMessage ?? buildMissingAudioGuidance(currentTrack)}
                  </Text>
                </GlassView>
              ) : null}

              <View style={styles.waveformWrap}>
                <LiveAudioWaveform
                  bins={currentTrackWaveform}
                  loading={waveformLoading}
                  isPlaying={isPlaying}
                  appForeground={appForeground}
                  accentColor={isAakhriSaans ? '#F5D28A' : currentTrack.accentColor}
                  height={28}
                  barCount={44}
                />
              </View>

              <View style={styles.seekWrap}>
                <AudioSeekBar
                  durationFallbackSec={currentSource?.durationSec ?? currentTrack.expectedDurationSec}
                  disabled={isUnavailable}
                  onSeek={seekTo}
                  accentColor={isAakhriSaans ? '#F5D28A' : currentTrack.accentColor}
                />
              </View>

              {/* Strictly Symmetric 5-Button Transport Deck */}
              <View style={styles.transportRow}>
                <TouchableOpacity
                  onPress={toggleShuffle}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                    shuffle && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary },
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ selected: shuffle }}
                  accessibilityLabel={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                >
                  <AppIcon name="shuffle" size={17} color={shuffle ? theme.accentPrimary : theme.textMuted} />
                  {shuffle && <View style={[styles.modeDot, { backgroundColor: theme.accentPrimary }]} />}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void previous()}
                  style={[
                    styles.stepBtn,
                    {
                      backgroundColor: theme.surfaceCard,
                      borderWidth: 1,
                      borderColor: theme.borderSubtle,
                    },
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Previous song"
                >
                  <AppIcon name="skip-back" size={22} color={theme.textPrimary} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void togglePlayPause()}
                  disabled={isUnavailable}
                  activeOpacity={0.86}
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? `Pause ${currentTrack.title}` : `Play ${currentTrack.title}`}
                  style={[styles.playOrbShadow, { shadowColor: theme.accentPrimary }]}
                >
                  <LinearGradient
                    colors={
                      isUnavailable
                        ? ['#4A3248', '#362136']
                        : theme.accentGradient
                    }
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.playOrb}
                  >
                    {isLoading ? (
                      <ActivityIndicator size="small" color={theme.textOnAccent} />
                    ) : (
                      <AppIcon name={isPlaying ? 'pause' : 'play'} size={26} color={theme.textOnAccent} />
                    )}
                  </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void next()}
                  style={[
                    styles.stepBtn,
                    {
                      backgroundColor: theme.surfaceCard,
                      borderWidth: 1,
                      borderColor: theme.borderSubtle,
                    },
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Next song"
                >
                  <AppIcon name="skip-forward" size={22} color={theme.textPrimary} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={cycleRepeatMode}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                    repeatMode !== 'off' && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary },
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Repeat mode ${repeatMode}`}
                >
                  <AppIcon
                    name="repeat"
                    size={16}
                    color={repeatMode !== 'off' ? theme.accentPrimary : theme.textMuted}
                  />
                  {repeatMode === 'one' ? (
                    <Text style={[styles.repeatTag, { color: theme.accentPrimary }]}>1</Text>
                  ) : repeatMode === 'all' ? (
                    <View style={[styles.modeDot, { backgroundColor: theme.accentPrimary }]} />
                  ) : null}
                </TouchableOpacity>
              </View>

              {/* Uniform Equal-Width Status & Options Action Strip (never truncates) */}
              <View style={styles.statusFooterStrip}>
                <TouchableOpacity
                  onPress={() => void stop()}
                  style={[styles.footerPill, { backgroundColor: theme.dangerTint, borderColor: theme.dangerText }]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Stop audio playback"
                >
                  <AppIcon name="stop" size={12.5} color={theme.dangerText} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    style={[styles.footerPillTxt, { color: theme.dangerText }]}
                  >
                    Stop
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setBackgroundPlaybackEnabled(!backgroundPlaybackEnabled)}
                  style={[
                    styles.footerPill,
                    { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                    backgroundPlaybackEnabled && { borderColor: theme.accentPrimary, backgroundColor: theme.accentSoftBg },
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: backgroundPlaybackEnabled }}
                  accessibilityLabel={bgInfo.pillLabel}
                >
                  <AppIcon name="disc" size={13} color={backgroundPlaybackEnabled ? theme.accentPrimary : theme.textMuted} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    style={[
                      styles.footerPillTxt,
                      { color: backgroundPlaybackEnabled ? theme.accentChipText : theme.textSecondary },
                    ]}
                  >
                    {bgInfo.compactLabel}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setActiveTab('room')}
                  style={[
                    styles.footerPill,
                    { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                    listeningTogetherOn && { borderColor: theme.accentPrimary, backgroundColor: theme.accentSoftBg },
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Open together listening room"
                >
                  <AppIcon name="users" size={13} color={listeningTogetherOn ? theme.accentPrimary : theme.goldAccent} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    style={[
                      styles.footerPillTxt,
                      { color: listeningTogetherOn ? theme.accentChipText : theme.textPrimary },
                    ]}
                  >
                    {listeningTogetherOn ? 'Synced' : 'Together'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setActiveTab('tuning')}
                  style={[
                    styles.footerPill,
                    { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                    (muted || playbackRate !== 1 || soundProfileId !== 'natural') && {
                      borderColor: theme.accentBorder,
                      backgroundColor: theme.accentSoftBg,
                    },
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Open audio tuning options"
                >
                  <AppIcon name="sliders" size={13} color={muted ? theme.dangerText : theme.goldAccent} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    style={[styles.footerPillTxt, { color: muted ? theme.dangerText : theme.textPrimary }]}
                  >
                    {muted ? 'Muted' : `${Math.round(volume * 100)}%`}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* TAB 2: QUEUE & LIBRARY */}
          {activeTab === 'queue' && (
            <ScrollView
              style={styles.flexScroll}
              contentContainerStyle={styles.scrollPad}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Up Next ({upNextQueue.length})</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <TouchableOpacity
                    onPress={toggleAllowQueueDuplicates}
                    style={[
                      styles.smallBtn,
                      { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                      !allowQueueDuplicates && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary },
                    ]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: theme.textPrimary }]}>
                      {allowQueueDuplicates ? 'Dupes: On' : 'Unique'}
                    </Text>
                  </TouchableOpacity>
                  {upNextQueue.length > 0 && (
                    <TouchableOpacity onPress={clearQueue} style={[styles.smallBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                      <Text style={[styles.smallBtnTxt, { color: theme.textPrimary }]}>Clear</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {upNextQueue.length === 0 ? (
                <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard }]}>
                  <Text style={[styles.emptyTxt, { color: theme.textMuted }]}>
                    Queue is empty. Tap Next or +Q on any song below.
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 6, marginBottom: 14 }}>
                  {upNextQueue.map((queuedId, qIndex) => {
                    const qTrack = getTrackById(queuedId);
                    return (
                      <View key={`upnext-${queuedId}-${qIndex}`} style={[styles.upNextRow, { backgroundColor: theme.surfaceCard }]}>
                        <Text style={[styles.upNextIdx, { color: theme.accentPrimary }]}>{qIndex + 1}.</Text>
                        <Text numberOfLines={1} style={[styles.upNextTitle, { color: theme.textPrimary }]}>
                          {qTrack.title}
                        </Text>
                        <View style={styles.upNextBtns}>
                          {qIndex > 0 && (
                            <TouchableOpacity
                              onPress={() => reorderQueuedTrack(qIndex, qIndex - 1)}
                              style={[styles.miniSqBtn, { backgroundColor: theme.surfaceInput }]}
                            >
                              <Text style={[styles.miniSqTxt, { color: theme.textPrimary }]}>↑</Text>
                            </TouchableOpacity>
                          )}
                          {qIndex < upNextQueue.length - 1 && (
                            <TouchableOpacity
                              onPress={() => reorderQueuedTrack(qIndex, qIndex + 1)}
                              style={[styles.miniSqBtn, { backgroundColor: theme.surfaceInput }]}
                            >
                              <Text style={[styles.miniSqTxt, { color: theme.textPrimary }]}>↓</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            onPress={() => removeQueuedTrack(qIndex)}
                            style={[styles.miniSqBtn, { backgroundColor: theme.dangerTint }]}
                          >
                            <AppIcon name="x" size={11} color={theme.dangerText} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              <Text style={[styles.sectionTitle, { marginBottom: 8, color: theme.textPrimary }]}>
                All Bundled Soundtracks ({tracks.length})
              </Text>
              {tracks.map((track) => {
                const src = trackSources[track.id];
                const unavailable = src ? !src.uri : false;
                const isCurrent = track.id === currentTrackId;
                const art = BUNDLED_SOUNDTRACK_ASSETS[track.id].artworkAsset;
                return (
                  <TouchableOpacity
                    key={track.id}
                    onPress={() => handleSelectQueueTrack(track.id)}
                    activeOpacity={0.82}
                    style={[
                      styles.queueRow,
                      { backgroundColor: theme.surfaceCard },
                      isCurrent && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder },
                    ]}
                  >
                    <Image source={art} style={styles.queueThumb} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.queueTitleRow}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.queueTitle,
                            { color: isCurrent ? theme.accentPrimary : theme.textPrimary, flexShrink: 1 },
                          ]}
                        >
                          {track.title}
                        </Text>
                        {isCurrent && (
                          <View style={[styles.nowPlayingMiniBadge, { backgroundColor: theme.badgeBg, borderColor: theme.badgeBorder }]}>
                            <Text style={[styles.nowPlayingMiniTxt, { color: theme.badgeText }]}>
                              {isPlaying ? 'PLAYING' : 'SELECTED'}
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text numberOfLines={1} style={[styles.queueArtist, { color: theme.textSecondary }]}>
                        {track.artist} · {unavailable ? 'Pending' : formatAudioTime(track.expectedDurationSec)}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        playNextTrack(track.id);
                      }}
                      style={[styles.smallBtn, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                    >
                      <Text style={[styles.smallBtnTxt, { color: theme.textPrimary }]}>Next</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        enqueueTrack(track.id);
                      }}
                      style={[styles.smallBtn, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                    >
                      <Text style={[styles.smallBtnTxt, { color: theme.accentPrimary }]}>+Q</Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* TAB 3: TOGETHER LISTENING ROOM (Single Shared Session, Zero Duplicate Engines) */}
          {activeTab === 'room' && (() => {
            const partnerActive = Boolean(listenTogetherPartner);
            const withinTolerance =
              listeningTogetherOn &&
              partnerActive &&
              (syncDriftMs === null || Math.abs(syncDriftMs) <= LISTEN_DRIFT_HARD_SEEK_MS);
            const badgeText = syncingTogether
              ? 'SYNCING…'
              : !listeningTogetherOn
                ? 'INDEPENDENT'
                : !partnerActive
                  ? 'WAITING'
                  : withinTolerance
                    ? 'SYNCHRONIZED'
                    : 'RESYNCING';
            const healthLabel = formatSyncHealthLabel({
              isSyncOn: listeningTogetherOn,
              isSyncing: syncingTogether,
              hasPartner: partnerActive,
              driftMs: syncDriftMs,
            });
            return (
            <ScrollView
              style={styles.flexScroll}
              contentContainerStyle={styles.scrollPad}
              showsVerticalScrollIndicator={false}
            >
              <GlassView radius={22} tintColor={theme.surfaceCard} style={[styles.roomCard, { borderColor: theme.borderSubtle }]}>
                <View style={styles.sectionHeaderRow}>
                  <View style={styles.roomHeaderTitleCol}>
                    <Text style={[styles.topEyebrow, { color: theme.accentPrimary }]} numberOfLines={1}>
                      PRIVATE TWO-PERSON ROOM
                    </Text>
                    <Text style={[styles.roomTitle, { color: theme.textPrimary }]} numberOfLines={2}>
                      Together Listening Room
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.roomStatusBadge,
                      { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                      withinTolerance && { borderColor: theme.accentPrimary, backgroundColor: theme.accentSoftBg },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      allowFontScaling={false}
                      style={[
                        styles.roomStatusTxt,
                        { color: withinTolerance ? theme.accentChipText : theme.textSecondary },
                      ]}
                    >
                      {badgeText}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.roomDesc, { color: theme.textSecondary }]}>
                  Uses one shared session with monotonic Lamport epochs and RTT clock calibration so play, pause, seek, and song switches stay locked across both linked phones.
                </Text>

                <View style={[styles.participantCard, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.participantRole, { color: theme.accentPrimary }]}>THIS PHONE</Text>
                  <Text style={[styles.participantTrack, { color: theme.textPrimary }]} numberOfLines={1}>
                    {currentTrack.title} · {isPlaying ? 'Playing' : playbackStatus === 'loading' ? 'Preparing…' : 'Paused'}
                  </Text>
                  <Text style={[styles.participantSub, { color: theme.textMuted }]}>
                    {listeningTogetherOn
                      ? `${healthLabel}${syncRttMs !== null ? ` · RTT ${syncRttMs} ms` : ''}`
                      : upNextQueue.length > 0
                        ? `${upNextQueue.length} queued next`
                        : `All ${tracks.length} offline tracks available locally`}
                  </Text>
                </View>

                <View style={[styles.participantCard, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.participantRole, { color: theme.accentPrimary }]}>
                    {listenTogetherPartner ? `${listenTogetherPartner.senderName.toUpperCase()} (PARTNER)` : 'PARTNER STATUS'}
                  </Text>
                  {listenTogetherPartner ? (
                    <>
                      <Text style={[styles.participantTrack, { color: theme.textPrimary }]} numberOfLines={1}>
                        {listenTogetherPartner.trackTitle} · {listenTogetherPartner.isPlaying ? 'Playing' : 'Paused'} · {formatAudioTime(listenTogetherPartner.estimatedPos)}
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          void selectTrack(listenTogetherPartner.trackId, {
                            autoplay: listenTogetherPartner.isPlaying,
                            startPositionSec:
                              listenTogetherPartner.estimatedPos >= 2
                                ? listenTogetherPartner.estimatedPos
                                : 0,
                            explicitUserChoice: true,
                            skipCrossfade: true,
                          });
                        }}
                        style={[styles.roomSecondaryBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                      >
                        <Text style={[styles.roomSecondaryTxt, { color: theme.accentChipText }]}>Jump to Partner&apos;s Exact Position</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <Text style={[styles.participantSub, { color: theme.textMuted }]}>
                      No live partner session active right now. Turn on Pair Sync below to share your room.
                    </Text>
                  )}
                </View>

                <TouchableOpacity
                  onPress={() => void toggleListeningTogether()}
                  disabled={syncingTogether}
                  style={styles.roomPrimaryBtn}
                  activeOpacity={0.85}
                >
                  <LinearGradient
                    colors={theme.accentGradient}
                    style={styles.roomPrimaryInner}
                  >
                    <AppIcon name="users" size={16} color={theme.textOnAccent} />
                    <Text style={[styles.roomPrimaryTxt, { color: theme.textOnAccent }]}>
                      {syncingTogether
                        ? 'Connecting…'
                        : listeningTogetherOn
                          ? 'Leave Shared Listening Room'
                          : 'Enter Shared Listening Room'}
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              </GlassView>
            </ScrollView>
            );
          })()}

          {/* TAB 4: AUDIO TUNING */}
          {activeTab === 'tuning' && (
            <ScrollView
              style={styles.flexScroll}
              contentContainerStyle={styles.scrollPad}
              showsVerticalScrollIndicator={false}
            >
              <VolumeControlBar
                volume={volume}
                muted={muted}
                accentColor={theme.accentPrimary}
                onSetVolume={setVolume}
                onToggleMute={toggleMute}
              />

              <View style={[styles.tuningCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                <View style={styles.sectionHeaderRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.tuningLabel, { color: theme.accentPrimary }]}>{bgInfo.title}</Text>
                    <Text style={[styles.hardwareNote, { color: theme.textSecondary, marginTop: 2 }]}>
                      {bgInfo.summary}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setBackgroundPlaybackEnabled(!backgroundPlaybackEnabled)}
                    style={[
                      styles.smallBtn,
                      { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                      backgroundPlaybackEnabled && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary },
                    ]}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: backgroundPlaybackEnabled }}
                  >
                    <Text
                      style={[
                        styles.smallBtnTxt,
                        { color: backgroundPlaybackEnabled ? theme.accentChipText : theme.textPrimary },
                      ]}
                    >
                      {backgroundPlaybackEnabled ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.tuningLabel, { marginTop: 12, color: theme.accentPrimary }]}>Playback Speed</Text>
                <View style={styles.tuningRow}>
                  {([0.75, 1, 1.25, 1.5, 2] as PlaybackSpeedOption[]).map((r) => (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setPlaybackRate(r)}
                      style={[
                        styles.tuningChip,
                        { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                        playbackRate === r && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary },
                      ]}
                    >
                      <Text style={[styles.tuningChipTxt, { color: playbackRate === r ? theme.accentChipText : theme.textPrimary }]}>{r}x</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.tuningLabel, { marginTop: 14, color: theme.accentPrimary }]}>Track Transition Mode</Text>
                <View style={styles.tuningChipRowSingle}>
                  <View style={[styles.tuningChip, { paddingHorizontal: 14, backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary }]}>
                    <Text style={[styles.tuningChipTxt, { color: theme.accentChipText }]}>Single-Source Clean Cut (Zero Overlap)</Text>
                  </View>
                </View>

                <View style={[styles.sectionHeaderRow, { marginTop: 16 }]}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.tuningLabel, { color: theme.accentPrimary }]}>Loudness Normalization</Text>
                    <Text style={[styles.hardwareNote, { color: theme.textMuted, marginTop: 2 }]}>
                      Evens out quiet and loud tracks smoothly during playback.
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={toggleNormalization}
                    style={[
                      styles.smallBtn,
                      { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                      normalizationEnabled && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary },
                    ]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: normalizationEnabled ? theme.accentChipText : theme.textPrimary }]}>
                      {normalizationEnabled ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.tuningLabel, { marginTop: 12, color: theme.accentPrimary }]}>Sound Profile</Text>
                <View style={styles.tuningRow}>
                  {(['natural', 'warm-night', 'clarity'] as const).map((pid) => (
                    <TouchableOpacity
                      key={pid}
                      onPress={() => setSoundProfile(pid)}
                      style={[
                        styles.tuningChip,
                        { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                        soundProfileId === pid && { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary },
                      ]}
                    >
                      <Text style={[styles.tuningChipTxt, { color: soundProfileId === pid ? theme.accentChipText : theme.textPrimary }]}>
                        {pid === 'natural' ? 'Natural' : pid === 'warm-night' ? 'Warm (-8%)' : 'Clarity'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={[styles.hardwareNote, { color: theme.textSecondary }]}>
                  {soundProfileId === 'warm-night'
                    ? 'Warm Night: softens peak ceiling by 8% for comfortable late-night listening.'
                    : soundProfileId === 'clarity'
                      ? 'Clarity: opens clean treble headroom with natural dynamics.'
                      : 'Natural: faithful uncolored playback matching the original track.'}
                </Text>
                <Text style={[styles.hardwareNote, { color: theme.textMuted }]}>{equalizerCapabilities.note}</Text>

                {(muted || volume !== 1 || playbackRate !== 1 || normalizationEnabled || soundProfileId !== 'natural') && (
                  <TouchableOpacity
                    onPress={() => {
                      if (muted) toggleMute();
                      setVolume(1, true);
                      setPlaybackRate(1);
                      if (normalizationEnabled) toggleNormalization();
                      setSoundProfile('natural');
                    }}
                    style={[
                      styles.resetTuningBtn,
                      { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                    ]}
                  >
                    <AppIcon name="refresh-cw" size={13} color={theme.accentPrimary} />
                    <Text style={[styles.resetTuningTxt, { color: theme.accentPrimary }]}>
                      Reset Audio Options to Default
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>
          )}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0A000E' },
  content: { flex: 1, paddingHorizontal: 18 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
    marginBottom: 8,
  },
  topBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBtnFav: {
    backgroundColor: 'rgba(255, 95, 165, 0.16)',
    borderColor: 'rgba(255, 95, 165, 0.55)',
  },
  topCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  topEyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  topSectionLabel: { color: '#F8DFEE', fontSize: 12, fontWeight: '600', marginTop: 2 },
  modeRail: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.18)',
    marginBottom: 10,
  },
  modeTab: {
    flex: 1,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  modeTabActive: {
    backgroundColor: 'rgba(245,210,138,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.45)',
  },
  modeTabText: { color: '#C4A6BA', fontSize: 11.5, fontWeight: '700' },
  modeTabTextActive: { color: '#FFF7ED', fontWeight: '800' },
  playerBody: { flex: 1, justifyContent: 'space-between', alignItems: 'center', paddingBottom: 4 },
  artworkArea: { alignItems: 'center', justifyContent: 'center', marginVertical: 4 },
  artworkAura: { position: 'absolute', borderWidth: 1 },
  artworkPedestal: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    backgroundColor: '#190524',
  },
  eqCornerBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(13, 0, 24, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.4)',
  },
  metaBlock: { width: '100%', alignItems: 'center', gap: 3, paddingHorizontal: 8 },
  songTitle: {
    color: '#FFF7FB',
    fontSize: 22,
    fontWeight: '800',
    fontFamily: SERIF_FONT,
    textAlign: 'center',
  },
  songArtist: { color: '#DFB6D0', fontSize: 13.5, fontWeight: '600', textAlign: 'center' },
  songQuote: { color: '#C49AB6', fontSize: 12, fontStyle: 'italic', textAlign: 'center', marginTop: 2 },
  noticePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
  },
  noticeText: { color: '#FDE68A', fontSize: 11.5 },
  unavailableBox: { width: '100%', padding: 10 },
  unavailableText: { color: '#FECDD3', fontSize: 12, textAlign: 'center' },
  waveformWrap: { width: '100%', paddingHorizontal: 4 },
  seekWrap: { width: '100%' },
  transportRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  secondaryBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  secondaryBtnActive: {
    backgroundColor: 'rgba(245,210,138,0.18)',
    borderColor: 'rgba(245,210,138,0.5)',
  },
  stepBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  playOrb: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playOrbShadow: {
    borderRadius: 33,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  modeDot: {
    position: 'absolute',
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  activeOptionBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  activeOptionBadgeTxt: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  queueTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nowPlayingMiniBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  nowPlayingMiniTxt: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  resetTuningBtn: {
    marginTop: 10,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  resetTuningTxt: {
    fontSize: 12,
    fontWeight: '700',
  },
  repeatTag: {
    position: 'absolute',
    bottom: 2,
    right: 4,
    color: '#F5D28A',
    fontSize: 9,
    fontWeight: '900',
  },
  statusFooterStrip: {
    width: '100%',
    flexDirection: 'row',
    gap: 7,
  },
  footerPill: {
    flex: 1,
    minWidth: 0,
    height: 38,
    borderRadius: 13,
    paddingHorizontal: 6,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  footerPillActive: {
    borderColor: 'rgba(94,234,212,0.45)',
    backgroundColor: 'rgba(94,234,212,0.12)',
  },
  footerPillSync: {
    borderColor: '#5EEAD4',
    backgroundColor: 'rgba(20, 184, 166, 0.2)',
  },
  footerPillStop: {
    borderColor: 'rgba(251, 113, 133, 0.36)',
    backgroundColor: 'rgba(190, 18, 60, 0.16)',
  },
  footerPillTxt: { color: '#F5D8EA', fontSize: 11, fontWeight: '700' },
  spectrumRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 5,
    height: 24,
    paddingHorizontal: 12,
  },
  spectrumBar: {
    width: 4,
    borderRadius: 2,
    opacity: 0.9,
  },
  tuningChipRowSingle: {
    flexDirection: 'row',
    marginTop: 4,
  },
  flexScroll: { flex: 1 },
  scrollPad: { paddingBottom: 24, gap: 10 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  roomHeaderTitleCol: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  sectionTitle: { color: '#FFF4FA', fontSize: 15, fontWeight: '800', fontFamily: SERIF_FONT },
  smallBtn: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnActive: { backgroundColor: 'rgba(245,210,138,0.24)', borderColor: '#F5D28A' },
  smallBtnTxt: { color: '#FFF3FA', fontSize: 11, fontWeight: '700' },
  emptyBox: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
  },
  emptyTxt: { color: '#C4A6BA', fontSize: 12.5, textAlign: 'center' },
  upNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  upNextIdx: { color: '#F5D28A', fontSize: 12, fontWeight: '800', width: 22 },
  upNextTitle: { flex: 1, color: '#FFF5FB', fontSize: 13, fontWeight: '700' },
  upNextBtns: { flexDirection: 'row', gap: 5 },
  miniSqBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniSqTxt: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  queueRowActive: {
    backgroundColor: 'rgba(232,74,127,0.18)',
    borderColor: 'rgba(245,210,138,0.45)',
  },
  queueThumb: { width: 42, height: 42, borderRadius: 10 },
  queueTitle: { color: '#FFF5FA', fontSize: 13.5, fontWeight: '700' },
  queueTitleActive: { color: '#FDE68A' },
  queueArtist: { color: '#C9A4BC', fontSize: 11.5 },
  roomCard: { padding: 16, gap: 12, borderWidth: 1, borderColor: 'rgba(245,210,138,0.28)' },
  roomTitle: { color: '#FFF7ED', fontSize: 19, fontWeight: '900', fontFamily: SERIF_FONT },
  roomStatusBadge: {
    flexShrink: 0,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  roomStatusTxt: { color: '#E2E8F0', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  roomDesc: { color: '#D8B4FE', fontSize: 12.5, lineHeight: 18 },
  participantCard: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 4,
  },
  participantRole: { color: '#F5D28A', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  participantTrack: { color: '#FFF7FB', fontSize: 14, fontWeight: '800' },
  participantSub: { color: '#C4A6BA', fontSize: 12, lineHeight: 17 },
  roomSecondaryBtn: {
    marginTop: 6,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(94,234,212,0.16)',
    borderWidth: 1,
    borderColor: '#5EEAD4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomSecondaryTxt: { color: '#5EEAD4', fontSize: 12, fontWeight: '800' },
  roomPrimaryBtn: { borderRadius: 14, overflow: 'hidden', marginTop: 4 },
  roomPrimaryInner: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  roomPrimaryTxt: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  tuningCard: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.2)',
    gap: 8,
  },
  tuningLabel: { color: '#FDE68A', fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  tuningRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tuningChip: {
    flex: 1,
    minWidth: 64,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tuningChipActive: { backgroundColor: 'rgba(245,210,138,0.24)', borderColor: '#F5D28A' },
  tuningChipTxt: { color: '#FFF5FA', fontSize: 12, fontWeight: '700' },
  hardwareNote: { color: '#BFA0B4', fontSize: 11, lineHeight: 16, marginTop: 6 },
});
