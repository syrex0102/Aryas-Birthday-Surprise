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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import AudioSeekBar from '@/components/audio/AudioSeekBar';
import { LiveAudioWaveform } from '@/components/audio/LiveAudioWaveform';
import { MusicEqualizer } from '@/components/audio/MusicEqualizer';
import SleepTimerDrawer, { useSleepTimerLabel } from '@/components/audio/SleepTimerDrawer';
import VolumeControlBar from '@/components/audio/VolumeControlBar';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import {
  buildMissingAudioGuidance,
  describeBackgroundPlaybackMode,
} from '@/services/audio/AudioValidation';
import { formatAudioTime, type TrackId } from '@/services/audio/soundtrackCatalog';

const SERIF_FONT = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * Full-screen romantic listening chamber synced directly to the centralized MusicPlayerContext.
 * Morphs into a rich deep burgundy & champagne-rose visual sanctuary when playing Aakhri Saans Ho.
 */
export default function FullScreenPlayerModal() {
  const insets = useSafeAreaInsets();
  const { height: viewportHeight, width: viewportWidth } = useWindowDimensions();
  const { appForeground, tier } = useAdaptivePerformance();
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
    trackSources,
    favoriteTrackIds,
    crossfadeDurationSec,
    sleepTimer,
    currentTrackWaveform,
    waveformLoading,
    isFavoriteTrack,
    toggleFavoriteTrack,
    cycleCrossfadeDuration,
    setSleepTimer,
    isFullPlayerOpen,
    fullPlayerShowQueue,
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
    closeFullPlayer,
  } = useMusicPlayer();

  const [showQueue, setShowQueue] = useState(false);
  const [showVolume, setShowVolume] = useState(false);
  const [showSleepTimer, setShowSleepTimer] = useState(false);
  const sleepTimerLabel = useSleepTimerLabel(sleepTimer);
  const isCurrentFavorite = isFavoriteTrack(currentTrackId);
  const haloAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isFullPlayerOpen) {
      setShowQueue(fullPlayerShowQueue);
    }
  }, [fullPlayerShowQueue, isFullPlayerOpen]);

  useEffect(() => {
    if (!isFullPlayerOpen || !isPlaying || !appForeground || tier === 'low') {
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
  }, [appForeground, haloAnim, isFullPlayerOpen, isPlaying, tier]);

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
  const currentArtwork = BUNDLED_SOUNDTRACK_ASSETS[currentTrackId].artworkAsset;
  const bgInfo = useMemo(
    () => describeBackgroundPlaybackMode(backgroundPlaybackEnabled),
    [backgroundPlaybackEnabled],
  );
  const repeatLabel = repeatMode === 'one' ? '1' : repeatMode === 'all' ? 'All' : 'Off';

  const artworkSize = Math.min(256, Math.max(178, Math.min(viewportWidth - 96, viewportHeight * 0.3)));
  const haloScale = haloAnim.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.05] });
  const haloOpacity = haloAnim.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0.72] });

  if (!isFullPlayerOpen) {
    return null;
  }

  return (
    <Modal
      visible
      animationType="slide"
      transparent={false}
      statusBarTranslucent
      onRequestClose={closeFullPlayer}
    >
      <View style={styles.root}>
        <LinearGradient
          colors={
            isAakhriSaans
              ? ['#3B0620', '#1E0314', '#0E0109', '#060004']
              : ['#2A063E', '#140222', '#0B0015', '#06000A']
          }
          locations={[0, 0.35, 0.72, 1]}
          start={{ x: 0.12, y: 0 }}
          end={{ x: 0.88, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        <View
          style={[
            styles.content,
            {
              paddingTop: insets.top + 10,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          {/* Top Bar */}
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={closeFullPlayer}
              style={styles.topBtn}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Minimize player"
            >
              <AppIcon name="chevron-down" size={22} color="#F7D8EC" />
            </TouchableOpacity>

            <View style={styles.topCenter}>
              <Text style={styles.topEyebrow}>
                {isAakhriSaans ? 'DEDICATED SPECIAL SONG' : "AARU'S MELODY"}
              </Text>
              <Text numberOfLines={1} style={styles.topSectionLabel}>
                {currentTrack.sectionLabel}
              </Text>
            </View>

            <View style={styles.topHeaderActions}>
              <TouchableOpacity
                onPress={() => toggleFavoriteTrack(currentTrackId)}
                style={[styles.topBtn, isCurrentFavorite && styles.topBtnFav]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrentFavorite }}
                accessibilityLabel={isCurrentFavorite ? 'Remove song from favorites' : 'Favorite song'}
              >
                <AppIcon
                  name={isCurrentFavorite ? 'heart-filled' : 'heart'}
                  size={17}
                  color={isCurrentFavorite ? '#FF5FA5' : '#F7D8EC'}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowQueue((prev) => !prev)}
                style={[styles.topBtn, showQueue && styles.topBtnActive]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={showQueue ? 'Show player artwork' : 'Open song queue'}
              >
                <AppIcon name="list" size={18} color={showQueue ? '#F5D28A' : '#F7D8EC'} />
              </TouchableOpacity>
            </View>
          </View>

          {showQueue ? (
            <ScrollView
              style={styles.queueScroll}
              contentContainerStyle={styles.queueScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.queueBannerRow}>
                <Text style={styles.queueHeading}>Complete Queue ({tracks.length})</Text>
                <Text style={styles.queueSub}>Tap any song to switch seamlessly</Text>
              </View>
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
                    style={[styles.queueRow, isCurrent && styles.queueRowActive]}
                  >
                    <Image source={art} style={styles.queueThumb} />
                    <View style={styles.queueInfo}>
                      <View style={styles.queueTitleRow}>
                        <Text
                          numberOfLines={1}
                          style={[styles.queueTitle, isCurrent && styles.queueTitleActive]}
                        >
                          {track.title}
                        </Text>
                        {track.collection === 'special' && (
                          <View style={styles.specialTag}>
                            <Text style={styles.specialTagText}>SPECIAL</Text>
                          </View>
                        )}
                      </View>
                      <Text numberOfLines={1} style={styles.queueArtist}>
                        {track.artist}
                      </Text>
                    </View>
                    <Text style={styles.queueDur}>
                      {unavailable ? 'Pending' : formatAudioTime(track.expectedDurationSec)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : (
            <View style={styles.playerBody}>
              {/* Artwork Showcase Stage */}
              <View style={styles.artworkArea}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.artworkAura,
                    {
                      width: artworkSize + 36,
                      height: artworkSize + 36,
                      borderRadius: (artworkSize + 36) / 2,
                      borderColor: isAakhriSaans
                        ? 'rgba(245, 210, 138, 0.52)'
                        : `${currentTrack.accentColor}66`,
                      backgroundColor: isAakhriSaans
                        ? 'rgba(232, 74, 127, 0.14)'
                        : `${currentTrack.accentColor}16`,
                      opacity: haloOpacity,
                      transform: [{ scale: haloScale }],
                    },
                  ]}
                />

                <View
                  style={[
                    styles.artworkPedestal,
                    {
                      width: artworkSize,
                      height: artworkSize,
                      borderColor: isAakhriSaans
                        ? 'rgba(245, 210, 138, 0.65)'
                        : 'rgba(255, 198, 232, 0.42)',
                    },
                  ]}
                >
                  <Image
                    source={currentArtwork}
                    style={{ width: '100%', height: '100%' }}
                  />
                  {isPlaying && (
                    <View style={styles.eqCornerBadge}>
                      <MusicEqualizer active={appForeground} size="sm" color="#F5D28A" />
                    </View>
                  )}
                </View>
              </View>

              {/* Title, Artist & Poetic Note */}
              <View style={styles.metaBlock}>
                <View style={styles.albumChipRow}>
                  <View
                    style={[
                      styles.albumPill,
                      isAakhriSaans && styles.albumPillBurgundy,
                    ]}
                  >
                    <Text style={styles.albumPillText}>
                      {isAakhriSaans ? 'AAKHRI SAANS · SPECIAL MELODY' : currentTrack.album.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <Text style={styles.songTitle} numberOfLines={2}>
                  {currentTrack.title}
                </Text>
                <Text style={styles.songArtist} numberOfLines={2}>
                  {currentTrack.artist}
                </Text>
                <Text style={styles.songQuote} numberOfLines={2}>
                  {currentTrack.subtitleQuote ?? currentTrack.dedicatedNote}
                </Text>
              </View>

              {interruptionNotice && (
                <View style={styles.noticePill}>
                  <AppIcon name="alert-circle" size={13} color="#F5D28A" />
                  <Text style={styles.noticeText} numberOfLines={2}>
                    {interruptionNotice}
                  </Text>
                </View>
              )}

              {isUnavailable && (
                <GlassView radius={14} tintColor="rgba(120, 22, 56, 0.4)" style={styles.unavailableBox}>
                  <Text style={styles.unavailableText}>
                    {errorMessage ?? buildMissingAudioGuidance(currentTrack)}
                  </Text>
                </GlassView>
              )}

              {/* Real PCM Audio Waveform + Seek Bar */}
              <View style={styles.waveformWrap}>
                <LiveAudioWaveform
                  bins={currentTrackWaveform}
                  loading={waveformLoading}
                  isPlaying={isPlaying}
                  appForeground={appForeground}
                  accentColor={isAakhriSaans ? '#F5D28A' : currentTrack.accentColor}
                  height={32}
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

              {/* Main Transport Controls */}
              <View style={styles.transportRow}>
                <TouchableOpacity
                  onPress={toggleShuffle}
                  style={[styles.secondaryBtn, shuffle && styles.secondaryBtnActive]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ selected: shuffle }}
                  accessibilityLabel={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                >
                  <AppIcon
                    name="shuffle"
                    size={18}
                    color={shuffle ? '#F5D28A' : '#DAB8CF'}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void previous()}
                  style={styles.stepBtn}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Previous song"
                >
                  <AppIcon name="skip-back" size={23} color="#FFF3FA" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void togglePlayPause()}
                  disabled={isUnavailable}
                  activeOpacity={0.86}
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? `Pause ${currentTrack.title}` : `Play ${currentTrack.title}`}
                >
                  <LinearGradient
                    colors={
                      isUnavailable
                        ? ['#4A3248', '#362136']
                        : isAakhriSaans
                          ? ['#E13676', '#941443']
                          : ['#FF2D95', '#B920C8']
                    }
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.playOrb}
                  >
                    {isLoading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <AppIcon name={isPlaying ? 'pause' : 'play'} size={28} color="#FFFFFF" />
                    )}
                  </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void next()}
                  style={styles.stepBtn}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Next song"
                >
                  <AppIcon name="skip-forward" size={23} color="#FFF3FA" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={cycleRepeatMode}
                  style={[styles.secondaryBtn, repeatMode !== 'off' && styles.secondaryBtnActive]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Repeat mode ${repeatMode}`}
                >
                  <AppIcon
                    name="repeat"
                    size={18}
                    color={repeatMode !== 'off' ? '#F5D28A' : '#DAB8CF'}
                  />
                  <Text style={styles.repeatTag}>{repeatLabel}</Text>
                </TouchableOpacity>
              </View>

              {/* Utility Strip + Expandable Sleep Timer & Volume */}
              <View style={styles.bottomActions}>
                <TouchableOpacity
                  onPress={() => {
                    setShowVolume((prev) => !prev);
                    setShowSleepTimer(false);
                  }}
                  style={[styles.utilChip, showVolume && styles.utilChipActive]}
                  activeOpacity={0.8}
                >
                  <AppIcon
                    name={muted || volume === 0 ? 'volume-x' : 'volume-2'}
                    size={13}
                    color="#F5D28A"
                  />
                  <Text style={styles.utilChipText}>
                    {muted ? 'Muted' : `${Math.round(volume * 100)}%`}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setShowSleepTimer((prev) => !prev);
                    setShowVolume(false);
                  }}
                  style={[
                    styles.utilChip,
                    (showSleepTimer || sleepTimer.mode !== 'off') && styles.utilChipActive,
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Configure sleep timer"
                >
                  <AppIcon
                    name="moon"
                    size={13}
                    color={sleepTimer.mode !== 'off' ? '#F5D28A' : '#DAB8CF'}
                  />
                  <Text style={styles.utilChipText}>
                    {sleepTimer.mode === 'off' ? 'Sleep' : sleepTimerLabel}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={cycleCrossfadeDuration}
                  style={[
                    styles.utilChip,
                    crossfadeDurationSec > 0 && styles.utilChipActive,
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Crossfade ${crossfadeDurationSec === 0 ? 'Off' : `${crossfadeDurationSec} seconds`}`}
                >
                  <AppIcon
                    name="sliders"
                    size={13}
                    color={crossfadeDurationSec > 0 ? '#F5D28A' : '#DAB8CF'}
                  />
                  <Text style={styles.utilChipText}>
                    Fade: {crossfadeDurationSec === 0 ? 'Off' : `${crossfadeDurationSec}s`}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setBackgroundPlaybackEnabled(!backgroundPlaybackEnabled)}
                  style={[styles.utilChip, backgroundPlaybackEnabled && styles.utilChipActive]}
                  activeOpacity={0.8}
                >
                  <AppIcon
                    name="disc"
                    size={13}
                    color={backgroundPlaybackEnabled ? '#5EEAD4' : '#DAB8CF'}
                  />
                  <Text style={styles.utilChipText}>{bgInfo.pillLabel}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setShowQueue(true)}
                  style={styles.utilChip}
                  activeOpacity={0.8}
                >
                  <AppIcon name="list" size={13} color="#F7D8EC" />
                  <Text style={styles.utilChipText}>
                    {currentTrack.order}/{tracks.length}
                  </Text>
                </TouchableOpacity>
              </View>

              {showSleepTimer && (
                <SleepTimerDrawer
                  timer={sleepTimer}
                  onSelectPreset={(preset) => setSleepTimer(preset)}
                />
              )}

              {showVolume && (
                <VolumeControlBar
                  volume={volume}
                  muted={muted}
                  accentColor={isAakhriSaans ? '#E84A7F' : currentTrack.accentColor}
                  onSetVolume={setVolume}
                  onToggleMute={toggleMute}
                />
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0A000E',
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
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
  topBtnActive: {
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    borderColor: 'rgba(245, 210, 138, 0.65)',
  },
  topBtnFav: {
    backgroundColor: 'rgba(255, 95, 165, 0.16)',
    borderColor: 'rgba(255, 95, 165, 0.55)',
  },
  topHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  waveformWrap: {
    width: '100%',
    paddingHorizontal: 6,
    marginBottom: 4,
  },
  topCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  topEyebrow: {
    color: '#F5D28A',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  topSectionLabel: {
    color: '#F8DFEE',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  playerBody: {
    flex: 1,
    justifyContent: 'space-evenly',
  },
  artworkArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  artworkAura: {
    position: 'absolute',
    borderWidth: 1,
  },
  artworkPedestal: {
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1.5,
    backgroundColor: '#12020D',
    elevation: 8,
  },
  eqCornerBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(12, 2, 16, 0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.45)',
  },
  metaBlock: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  albumChipRow: {
    marginBottom: 8,
  },
  albumPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 198, 232, 0.35)',
  },
  albumPillBurgundy: {
    backgroundColor: 'rgba(232, 74, 127, 0.18)',
    borderColor: 'rgba(245, 210, 138, 0.56)',
  },
  albumPillText: {
    color: '#F5D28A',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  songTitle: {
    color: '#FFF6FA',
    fontSize: 25,
    fontWeight: '800',
    fontFamily: SERIF_FONT,
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  songArtist: {
    color: '#EEBFE0',
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  songQuote: {
    color: '#DFB6CE',
    fontSize: 12.5,
    fontStyle: 'italic',
    fontFamily: SERIF_FONT,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  noticePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.42)',
  },
  noticeText: {
    color: '#FDE8BA',
    fontSize: 11.5,
    flexShrink: 1,
  },
  unavailableBox: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 130, 175, 0.4)',
  },
  unavailableText: {
    color: '#FFD4E6',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  seekWrap: {
    width: '100%',
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  secondaryBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 200, 232, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnActive: {
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    borderColor: 'rgba(245, 210, 138, 0.56)',
  },
  repeatTag: {
    position: 'absolute',
    bottom: 4,
    right: 6,
    color: '#F5D28A',
    fontSize: 8.5,
    fontWeight: '800',
  },
  stepBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playOrb: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.4,
    borderColor: 'rgba(255, 230, 210, 0.58)',
  },
  bottomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  utilChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  utilChipActive: {
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderColor: 'rgba(245, 210, 138, 0.55)',
  },
  utilChipText: {
    color: '#FCE8F3',
    fontSize: 11.5,
    fontWeight: '700',
  },
  queueScroll: {
    flex: 1,
  },
  queueScrollContent: {
    paddingVertical: 8,
    paddingBottom: 24,
    gap: 8,
  },
  queueBannerRow: {
    marginBottom: 4,
  },
  queueHeading: {
    color: '#F5D28A',
    fontSize: 17,
    fontWeight: '800',
    fontFamily: SERIF_FONT,
  },
  queueSub: {
    color: '#D5ABC4',
    fontSize: 12,
    marginTop: 2,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.2)',
  },
  queueRowActive: {
    backgroundColor: 'rgba(232, 74, 127, 0.22)',
    borderColor: 'rgba(245, 210, 138, 0.62)',
  },
  queueThumb: {
    width: 44,
    height: 44,
    borderRadius: 11,
  },
  queueInfo: {
    flex: 1,
    minWidth: 0,
  },
  queueTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  queueTitle: {
    color: '#FFF4F9',
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  queueTitleActive: {
    color: '#F5D28A',
  },
  specialTag: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
  },
  specialTagText: {
    color: '#F5D28A',
    fontSize: 8,
    fontWeight: '800',
  },
  queueArtist: {
    color: '#CE9EB9',
    fontSize: 11.5,
    marginTop: 2,
  },
  queueDur: {
    color: '#E6BFD5',
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
