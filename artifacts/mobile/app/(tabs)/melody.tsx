import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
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
import { LiveAudioWaveform } from '@/components/audio/LiveAudioWaveform';
import { MiniProgressHairline, MusicEqualizer } from '@/components/audio/MusicEqualizer';
import VolumeControlBar from '@/components/audio/VolumeControlBar';
import { PlaybackProgressStore } from '@/context/PlaybackProgressStore';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import {
  buildMissingAudioGuidance,
  describeBackgroundPlaybackMode,
} from '@/services/audio/AudioValidation';
import {
  MUSIC_PLAYLIST_RECORD_ID,
  MUSIC_PLAYLIST_RECORD_TYPE,
  buildMusicPlaylistPayload,
  mergeSharedPlaylists,
  pickPartnerPlayback,
} from '@/services/audio/sharedMusicModel';
import {
  OUR_SOUNDTRACK_TRACKS,
  SPECIAL_SONGS_TRACKS,
  formatAudioTime,
  getTrackById,
  type SoundtrackTrackMetadata,
  type TrackId,
} from '@/services/audio/soundtrackCatalog';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

type CollectionFilter = 'all' | 'soundtrack' | 'special' | 'favorites' | 'recent';

const SpecialSongCard = React.memo(function SpecialSongCard({
  track,
  isCurrent,
  isPlayingThis,
  isLoadingThis,
  isMissing,
  onSelectPlay,
  onOpenExpanded,
}: {
  track: SoundtrackTrackMetadata;
  isCurrent: boolean;
  isPlayingThis: boolean;
  isLoadingThis: boolean;
  isMissing: boolean;
  onSelectPlay: (trackId: TrackId) => void;
  onOpenExpanded: (trackId: TrackId) => void;
}) {
  const artwork = BUNDLED_SOUNDTRACK_ASSETS[track.id].artworkAsset;
  const isAakhri = track.id === 'aakhri_saans_ho';

  return (
    <TouchableOpacity
      onPress={() => onSelectPlay(track.id)}
      activeOpacity={0.84}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} by ${track.artist}, ${track.sectionLabel}`}
      style={styles.specialCardOuter}
    >
      <GlassView
        radius={22}
        tintColor={isAakhri ? 'rgba(92, 12, 46, 0.44)' : 'rgba(64, 14, 70, 0.36)'}
        style={[
          styles.specialCard,
          isAakhri && styles.specialCardAakhri,
          isCurrent && styles.specialCardCurrent,
        ]}
      >
        <LinearGradient
          colors={
            isAakhri
              ? ['rgba(104, 16, 52, 0.80)', 'rgba(42, 6, 26, 0.93)', 'rgba(18, 2, 12, 0.96)']
              : ['rgba(86, 18, 76, 0.68)', 'rgba(34, 8, 46, 0.88)', 'rgba(16, 3, 24, 0.95)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View
          pointerEvents="none"
          style={[styles.specialAccentBar, { backgroundColor: track.accentColor }]}
        />
        <View pointerEvents="none" style={styles.subtleTopRim} />

        <View style={styles.specialCardRow}>
          <View
            style={[
              styles.specialArtHalo,
              {
                borderColor: isCurrent
                  ? '#F5D28A'
                  : isAakhri
                    ? 'rgba(245, 210, 138, 0.5)'
                    : `${track.accentColor}66`,
              },
            ]}
          >
            <Image source={artwork} style={styles.specialArt} />
            {isPlayingThis && (
              <View style={styles.thumbEqOverlay}>
                <MusicEqualizer active size="sm" color="#F5D28A" />
              </View>
            )}
          </View>

          <View style={styles.specialMetaCol}>
            <View style={styles.specialChipLine}>
              <View style={styles.specialSectionChip}>
                <View style={[styles.dotSmall, { backgroundColor: track.accentColor }]} />
                <Text numberOfLines={1} style={styles.specialChipText}>
                  {track.sectionLabel.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.specialDurTag}>
                {isMissing ? 'Pending' : formatAudioTime(track.expectedDurationSec)}
              </Text>
            </View>

            <Text numberOfLines={1} style={styles.specialTitle}>
              {track.title}
            </Text>
            <Text numberOfLines={1} style={styles.specialArtist}>
              {track.artist}
            </Text>
            <Text numberOfLines={2} style={styles.specialQuote}>
              {track.subtitleQuote ?? track.dedicatedNote}
            </Text>
          </View>

          <View style={styles.specialActions}>
            <LinearGradient
              colors={
                isMissing
                  ? ['#4D2B3E', '#351D2B']
                  : isAakhri
                    ? ['#E13676', '#941443']
                    : ['#FF2D95', '#B920C8']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.specialPlayCircle}
            >
              {isLoadingThis ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <AppIcon
                  name={isMissing ? 'alert-circle' : isPlayingThis ? 'pause' : 'play'}
                  size={15}
                  color="#FFFFFF"
                />
              )}
            </LinearGradient>

            {isCurrent && !isMissing && (
              <TouchableOpacity
                onPress={() => onOpenExpanded(track.id)}
                style={styles.miniExpandBtn}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Open full player for ${track.title}`}
              >
                <AppIcon name="maximize" size={12} color="#F5D28A" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </GlassView>
    </TouchableOpacity>
  );
});

const PlaylistTrackCard = React.memo(function PlaylistTrackCard({
  track,
  displayOrder,
  isCurrent,
  isPlayingThis,
  isLoadingThis,
  isMissing,
  isCorrupt,
  isFavorite,
  onToggleFavorite,
  onEnqueue,
  onSelectPlay,
}: {
  track: SoundtrackTrackMetadata;
  displayOrder: number;
  isCurrent: boolean;
  isPlayingThis: boolean;
  isLoadingThis: boolean;
  isMissing: boolean;
  isCorrupt: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: (trackId: TrackId) => void;
  onEnqueue?: (trackId: TrackId) => void;
  onSelectPlay: (trackId: TrackId) => void;
}) {
  const artwork = BUNDLED_SOUNDTRACK_ASSETS[track.id].artworkAsset;
  const unavailable = isMissing || isCorrupt;

  return (
    <TouchableOpacity
      onPress={() => onSelectPlay(track.id)}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} by ${track.artist}, ${track.sectionLabel}`}
      style={styles.trackTouchable}
    >
      <GlassView
        radius={20}
        tintColor={isCurrent ? 'rgba(232, 74, 127, 0.24)' : 'rgba(48, 10, 56, 0.22)'}
        style={[
          styles.trackCard,
          isCurrent && styles.trackCardActive,
          unavailable && styles.trackCardUnavailable,
        ]}
      >
        <LinearGradient
          colors={
            isCurrent
              ? ['rgba(108, 20, 82, 0.72)', 'rgba(44, 8, 48, 0.88)']
              : ['rgba(52, 12, 54, 0.56)', 'rgba(20, 4, 28, 0.80)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        <View
          style={[
            styles.trackLeft,
            {
              borderColor: isCurrent ? '#F5D28A' : `${track.accentColor}55`,
            },
          ]}
        >
          <Image source={artwork} style={styles.trackThumb} />
          {isPlayingThis && (
            <View style={styles.trackThumbOverlay}>
              <MusicEqualizer active size="sm" color="#F5D28A" />
            </View>
          )}
          <View style={styles.trackBadgeNum}>
            <Text style={styles.trackBadgeNumText}>{displayOrder}</Text>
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
            {track.isFeaturedSpecial && (
              <View style={styles.homeOrigTag}>
                <Text style={styles.homeOrigTagText}>FEATURED</Text>
              </View>
            )}
            {isCurrent && !track.isOriginalHomeSong && !track.isFeaturedSpecial && (
              <View style={styles.activeNowTag}>
                <Text style={styles.activeNowTagText}>SELECTED</Text>
              </View>
            )}
          </View>

          <Text numberOfLines={1} style={styles.trackArtist}>
            {track.artist}
          </Text>

          <View style={styles.trackMetaRow}>
            <View style={[styles.sectionChip, { borderColor: `${track.accentColor}50` }]}>
              <View style={[styles.sectionMiniDot, { backgroundColor: track.accentColor }]} />
              <Text numberOfLines={1} style={styles.sectionChipText}>
                {track.sectionLabel}
              </Text>
            </View>
            <Text style={styles.trackDurationText}>
              {unavailable
                ? isMissing
                  ? 'Pending audio'
                  : 'File issue'
                : formatAudioTime(track.expectedDurationSec)}
            </Text>
          </View>

          {unavailable && (
            <Text style={styles.missingRowNote} numberOfLines={2}>
              {buildMissingAudioGuidance(track)}
            </Text>
          )}
        </View>

        <View style={styles.trackRight}>
          {onEnqueue && (
            <TouchableOpacity
              onPress={(event) => {
                event.stopPropagation();
                onEnqueue(track.id);
              }}
              hitSlop={8}
              style={styles.rowQueueBtn}
              accessibilityRole="button"
              accessibilityLabel={`Add ${track.title} to queue`}
            >
              <Text style={styles.rowQueueBtnText}>+Q</Text>
            </TouchableOpacity>
          )}
          {onToggleFavorite && (
            <TouchableOpacity
              onPress={(event) => {
                event.stopPropagation();
                onToggleFavorite(track.id);
              }}
              hitSlop={8}
              style={[styles.rowFavBtn, isFavorite && styles.rowFavBtnActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: Boolean(isFavorite) }}
              accessibilityLabel={
                isFavorite
                  ? `Remove ${track.title} from favorites`
                  : `Favorite ${track.title}`
              }
            >
              <AppIcon
                name={isFavorite ? 'heart-filled' : 'heart'}
                size={14}
                color={isFavorite ? '#FF5FA5' : '#D9A7C7'}
              />
            </TouchableOpacity>
          )}
          <LinearGradient
            colors={
              unavailable
                ? ['#4D2B3E', '#351D2B']
                : isPlayingThis
                  ? ['#FF1493', '#C026D3']
                  : isCurrent
                    ? ['rgba(255, 20, 147, 0.7)', 'rgba(192, 38, 211, 0.7)']
                    : ['rgba(245, 210, 138, 0.24)', 'rgba(232, 74, 127, 0.22)']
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
    favoriteTrackIds,
    recentlyPlayed,
    crossfadeDurationSec,
    upNextQueue,
    playbackRate,
    normalizationEnabled,
    soundProfileId,
    listeningStats,
    songMemories,
    equalizerCapabilities,
    currentTrackWaveform,
    waveformLoading,
    isFavoriteTrack,
    toggleFavoriteTrack,
    enqueueTrack,
    cycleCrossfadeDuration,
    cyclePlaybackRate,
    toggleNormalization,
    setSoundProfile,
    setSongMemory,
    resetListeningStats,
    playTrack,
    selectTrack,
    togglePlayPause,
    next,
    previous,
    seekTo,
    stop,
    setVolume,
    toggleMute,
    cycleRepeatMode,
    toggleShuffle,
    setBackgroundPlaybackEnabled,
    openFullPlayer,
    listeningTogetherOn,
    syncingTogether,
    listenTogetherPartner,
    toggleListeningTogether,
  } = useMusicPlayer();

  const [collectionFilter, setCollectionFilter] = useState<CollectionFilter>('all');
  const [showVolumeDrawer, setShowVolumeDrawer] = useState(false);
  const [showAudioSettingsDrawer, setShowAudioSettingsDrawer] = useState(false);
  const [showDockedPlayer, setShowDockedPlayer] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState('');
  const [bgFeedbackHighlighted, setBgFeedbackHighlighted] = useState(false);
  const bgFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isCurrentFavorite = isFavoriteTrack(currentTrackId);
  const privateSpace = useOptionalPrivateSpace();

  const partnerListening = useMemo(() => {
    if (listenTogetherPartner) {
      const track = OUR_SOUNDTRACK_TRACKS.find((t) => t.id === listenTogetherPartner.trackId);
      if (track) {
        const ageSec = Math.max(0, (Date.now() - listenTogetherPartner.sentAtMs) / 1000);
        return {
          track,
          playing: listenTogetherPartner.isPlaying,
          estimatedPos: listenTogetherPartner.estimatedPos,
          senderName: listenTogetherPartner.senderName,
          stale: ageSec > 1800,
        };
      }
    }
    if (!privateSpace?.identity || !privateSpace.sharedRecords?.length) return null;
    const myRole = privateSpace.identity.role;
    const match = privateSpace.sharedRecords
      .filter(
        (rec) =>
          rec.recordType === 'listening_state' &&
          !rec.deletedAt &&
          rec.ownerRole !== myRole,
      )
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
    if (!match || !match.data || match.data.active === false) {
      const persisted = pickPartnerPlayback(privateSpace.sharedRecords, privateSpace.identity.deviceId);
      if (!persisted) return null;
      const track = OUR_SOUNDTRACK_TRACKS.find((t) => t.id === persisted.trackId);
      if (!track) return null;
      const ageSec = Math.max(0, (Date.now() - Date.parse(persisted.updatedAtIso)) / 1000);
      return {
        track,
        playing: persisted.isPlaying,
        estimatedPos: persisted.isPlaying ? Math.min(track.expectedDurationSec, persisted.positionSec + ageSec) : persisted.positionSec,
        senderName: persisted.senderName,
        stale: ageSec > 30 * 24 * 3600,
      };
    }
    const rawTrackId = typeof match.data.trackId === 'string' ? match.data.trackId : '';
    const track = OUR_SOUNDTRACK_TRACKS.find((t) => t.id === rawTrackId);
    if (!track) return null;
    const basePos =
      typeof match.data.positionSec === 'number' && Number.isFinite(match.data.positionSec)
        ? Math.max(0, match.data.positionSec)
        : 0;
    const updatedMs = Date.parse(
      typeof match.data.updatedAtIso === 'string' ? match.data.updatedAtIso : match.updatedAt,
    );
    const playing = Boolean(match.data.isPlaying);
    const ageSec = Number.isFinite(updatedMs) ? Math.max(0, (Date.now() - updatedMs) / 1000) : 0;
    const stale = ageSec > 1800;
    const estimatedPos =
      playing && ageSec < 3600 ? Math.min(track.expectedDurationSec, basePos + ageSec) : basePos;
    const senderName =
      match.ownerRole === 'primary'
        ? 'Anup'
        : (typeof match.data.senderName === 'string' && match.data.senderName.trim()) ||
          privateSpace.pairIdentity?.pairedPermanentName ||
          'Arya';
    return {
      track,
      playing,
      estimatedPos,
      senderName,
      stale,
    };
  }, [listenTogetherPartner, privateSpace?.identity, privateSpace?.pairIdentity?.pairedPermanentName, privateSpace?.sharedRecords]);

  const partnerTrackMemory = useMemo(() => {
    if (!privateSpace?.sharedRecords?.length) return null;
    const hit = privateSpace.sharedRecords.find(
      (r) => r.recordType === 'song_memory' && !r.deletedAt && r.id === currentTrackId,
    );
    const note = typeof hit?.data?.note === 'string' ? hit.data.note.trim() : '';
    if (!note) return null;
    const author =
      hit?.ownerRole === 'primary'
        ? 'Anup'
        : (typeof hit?.data?.authorName === 'string' && hit.data.authorName.trim()) || 'Partner';
    return { note, author };
  }, [currentTrackId, privateSpace?.sharedRecords]);

  const sharedPlaylist = useMemo(() => {
    const ids = mergeSharedPlaylists(privateSpace?.sharedRecords ?? []);
    return ids
      .map((id) => OUR_SOUNDTRACK_TRACKS.find((t) => t.id === id))
      .filter((t): t is SoundtrackTrackMetadata => Boolean(t));
  }, [privateSpace?.sharedRecords]);

  const syncOurSongs = useCallback(async () => {
    if (!privateSpace?.identity) return;
    const authorName =
      privateSpace.identity.role === 'primary'
        ? 'Anup'
        : privateSpace.myDisplayName?.trim() || 'Arya';
    await privateSpace.upsertSharedFeature(
      MUSIC_PLAYLIST_RECORD_TYPE,
      MUSIC_PLAYLIST_RECORD_ID,
      buildMusicPlaylistPayload({ trackIds: favoriteTrackIds, authorName }) as unknown as Record<string, unknown>,
    );
  }, [favoriteTrackIds, privateSpace]);

  const handleToggleListeningTogether = useCallback(async () => {
    await toggleListeningTogether();
  }, [toggleListeningTogether]);

  const handleJoinPartnerTrack = useCallback(async () => {
    if (!partnerListening) return;
    await selectTrack(partnerListening.track.id, {
      autoplay: true,
      startPositionSec: partnerListening.estimatedPos > 1 ? partnerListening.estimatedPos : 0,
      explicitUserChoice: true,
    });
  }, [partnerListening, selectTrack]);

  const handleJoinTrack = useCallback(async (trackId: TrackId) => {
    await playTrack(trackId);
  }, [playTrack]);

  useEffect(() => {
    setMemoryDraft(songMemories[currentTrackId]?.memoryNote ?? '');
  }, [currentTrackId, songMemories]);

  useEffect(() => {
    return () => {
      if (bgFeedbackTimerRef.current) {
        clearTimeout(bgFeedbackTimerRef.current);
      }
    };
  }, []);

  const currentSource = trackSources[currentTrackId];
  const currentArtwork =
    BUNDLED_SOUNDTRACK_ASSETS[currentTrackId]?.artworkAsset ??
    BUNDLED_SOUNDTRACK_ASSETS['sab-tere'].artworkAsset;
  const aakhriSaansTrack = getTrackById('aakhri_saans_ho');
  const aakhriSaansArtwork = BUNDLED_SOUNDTRACK_ASSETS.aakhri_saans_ho.artworkAsset;
  const isAakhriSelected = currentTrackId === 'aakhri_saans_ho';
  const isAakhriPlaying = isAakhriSelected && isPlaying;
  const isAakhriLoading = isAakhriSelected && isLoading;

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

  const handleOpenExpandedForTrack = useCallback(
    async (trackId: TrackId) => {
      if (trackId !== currentTrackId) {
        await playTrack(trackId);
      } else if (!isPlaying) {
        await togglePlayPause();
      }
      openFullPlayer({ showQueue: false });
    },
    [currentTrackId, isPlaying, openFullPlayer, playTrack, togglePlayPause],
  );

  // Clean hysteresis so revealing the flex-docked mini bar below ScrollView never oscillates
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const nextVisible = dockedShownRef.current ? y > 260 : y > 340;
    if (nextVisible !== dockedShownRef.current) {
      dockedShownRef.current = nextVisible;
      setShowDockedPlayer(nextVisible);
    }
  }, []);

  const repeatLabel = useMemo(() => {
    if (repeatMode === 'one') return '1';
    if (repeatMode === 'all') return 'All';
    return 'Off';
  }, [repeatMode]);

  const statusPillText = useMemo(() => {
    if (playbackStatus === 'missing') return 'Audio Needed';
    if (playbackStatus === 'error') return 'File Issue';
    if (playbackStatus === 'loading') return 'Preparing…';
    if (playbackStatus === 'playing') return 'Listening Now';
    if (playbackStatus === 'paused') return 'Paused';
    return 'Ready to Play';
  }, [playbackStatus]);

  const effectivePercent = muted ? 0 : Math.round(volume * 100);
  const bgDescription = useMemo(
    () => describeBackgroundPlaybackMode(backgroundPlaybackEnabled),
    [backgroundPlaybackEnabled],
  );

  const handleToggleBackgroundPlayback = useCallback(() => {
    setBackgroundPlaybackEnabled(!backgroundPlaybackEnabled);
    setBgFeedbackHighlighted(true);
    if (bgFeedbackTimerRef.current) {
      clearTimeout(bgFeedbackTimerRef.current);
    }
    bgFeedbackTimerRef.current = setTimeout(() => {
      setBgFeedbackHighlighted(false);
      bgFeedbackTimerRef.current = null;
    }, 3200);
  }, [backgroundPlaybackEnabled, setBackgroundPlaybackEnabled]);

  const filteredCompleteTracks = useMemo(() => {
    if (collectionFilter === 'soundtrack') return OUR_SOUNDTRACK_TRACKS;
    if (collectionFilter === 'special') return SPECIAL_SONGS_TRACKS;
    if (collectionFilter === 'favorites') {
      const favSet = new Set(favoriteTrackIds);
      return tracks.filter((t) => favSet.has(t.id));
    }
    if (collectionFilter === 'recent') {
      const byId = new Map(tracks.map((t) => [t.id, t] as const));
      const resolved: SoundtrackTrackMetadata[] = [];
      for (const entry of recentlyPlayed) {
        const match = byId.get(entry.trackId);
        if (match) resolved.push(match);
      }
      return resolved;
    }
    return tracks;
  }, [collectionFilter, favoriteTrackIds, recentlyPlayed, tracks]);

  // Subtle atmospheric embers/hearts only when actively playing, focused, and above low-RAM threshold
  const heartCount =
    isFocused && appForeground && isPlaying && tier !== 'low'
      ? Math.max(2, Math.round(3 * effectMultiplier))
      : 0;

  return (
    <TabScene>
      <View style={styles.root}>
        {heartCount > 0 && <FloatingHearts active count={heartCount} />}

        <LinearGradient
          pointerEvents="none"
          colors={['rgba(13, 0, 24, 0.96)', 'rgba(13, 0, 24, 0.72)', 'rgba(13, 0, 24, 0)']}
          style={[styles.topStatusScrim, { height: insets.top + 22 }]}
        />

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
              paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 16,
              paddingBottom: showDockedPlayer ? 16 : 28,
            },
          ]}
        >
          {/* 1. Introductory Hero */}
          <View style={styles.heroIntro}>
            <View style={styles.sanctuaryBadge}>
              <AppIcon name="heart" size={11} color="#F5D28A" />
              <Text style={styles.sanctuaryBadgeText}>
                {sandboxProtected ? 'FOR YOU, ALWAYS' : 'FOR YOU, ARYA'}
              </Text>
            </View>
            <Text style={styles.screenTitle}>Aaru&apos;s Melody ♡</Text>
            <View style={styles.heroDividerRow}>
              <View style={styles.heroDividerLine} />
              <Text style={styles.heroDividerStar}>♡</Text>
              <View style={styles.heroDividerLine} />
            </View>
            <Text style={styles.screenSubtitle}>Every Song Reminds Me of You.</Text>
            <Text style={styles.screenPoeticCaption}>
              Every song I kept here brings my heart straight back to you
            </Text>
          </View>

          {/* 2. Currently Playing Chamber */}
          <GlassView
            radius={28}
            floating
            tintColor={isAakhriSelected ? 'rgba(92, 12, 46, 0.34)' : 'rgba(56, 12, 62, 0.28)'}
            style={[
              styles.heroCard,
              isAakhriSelected && styles.heroCardAakhri,
              isPlaying && styles.heroCardPlaying,
            ]}
          >
            <LinearGradient
              colors={
                isAakhriSelected
                  ? ['rgba(94, 14, 48, 0.85)', 'rgba(38, 6, 26, 0.94)', 'rgba(14, 2, 10, 0.98)']
                  : ['rgba(92, 18, 82, 0.78)', 'rgba(36, 7, 50, 0.90)', 'rgba(15, 2, 24, 0.97)']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View pointerEvents="none" style={styles.heroCrystalHighlight} />

            <View style={styles.statusRow}>
              <View style={[styles.sectionPill, { borderColor: `${currentTrack.accentColor}80` }]}>
                <View style={[styles.sectionDot, { backgroundColor: currentTrack.accentColor }]} />
                <Text numberOfLines={1} style={styles.sectionPillText}>
                  {currentTrack.sectionLabel}
                </Text>
              </View>

              <View style={styles.statusRightRow}>
                <View style={[styles.statusBadge, isCurrentUnavailable && styles.statusBadgeError]}>
                  {isPlaying && (
                    <MusicEqualizer active={isFocused && appForeground} size="sm" color="#F5D28A" />
                  )}
                  <Text style={styles.statusBadgeText}>{statusPillText}</Text>
                </View>

                <TouchableOpacity
                  onPress={() => openFullPlayer({ showQueue: false })}
                  style={styles.expandTopBtn}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Open full screen music player"
                >
                  <AppIcon name="maximize" size={14} color="#F5D28A" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Artwork Pedestal */}
            <TouchableOpacity
              onPress={() => openFullPlayer({ showQueue: false })}
              activeOpacity={0.9}
              style={styles.artworkStage}
              accessibilityRole="button"
              accessibilityLabel={`Open full player for ${currentTrack.title}`}
            >
              <View
                style={[
                  styles.artworkOuterGlow,
                  {
                    borderColor: isPlaying
                      ? '#F5D28A'
                      : isAakhriSelected
                        ? 'rgba(245, 210, 138, 0.55)'
                        : `${currentTrack.accentColor}66`,
                    backgroundColor: `${currentTrack.accentColor}1C`,
                  },
                ]}
              >
                <View style={styles.artworkFrame}>
                  <Image source={currentArtwork} style={styles.heroArtwork} />
                  {isPlaying && (
                    <View style={styles.artworkLivePill}>
                      <MusicEqualizer active={isFocused && appForeground} size="sm" color="#F5D28A" />
                    </View>
                  )}
                </View>
              </View>
            </TouchableOpacity>

            <Text style={styles.heroTitle}>{currentTrack.title}</Text>
            <Text style={styles.heroArtist} numberOfLines={2}>
              {currentTrack.artist}
            </Text>
            <Text style={styles.heroAlbumSub} numberOfLines={1}>
              {currentTrack.album}
            </Text>
            <Text style={styles.heroQuote}>
              {currentTrack.subtitleQuote ?? currentTrack.dedicatedNote}
            </Text>

            {interruptionNotice && (
              <View style={styles.noticeBanner}>
                <AppIcon name="alert-circle" size={14} color="#F5D28A" />
                <Text style={styles.noticeBannerText}>{interruptionNotice}</Text>
              </View>
            )}

            {isCurrentUnavailable && (
              <View style={styles.missingBanner}>
                <Text style={styles.missingBannerTitle}>Offline Audio Pending</Text>
                <Text style={styles.missingBannerText}>
                  {errorMessage ?? buildMissingAudioGuidance(currentTrack)}
                </Text>
              </View>
            )}

            <View style={styles.heroWaveformWrap}>
              <LiveAudioWaveform
                bins={currentTrackWaveform}
                loading={waveformLoading}
                isPlaying={isPlaying}
                appForeground={appForeground && isFocused}
                accentColor={isAakhriSelected ? '#F5D28A' : currentTrack.accentColor}
                height={30}
                barCount={40}
              />
            </View>

            <AudioSeekBar
              durationFallbackSec={currentSource?.durationSec ?? currentTrack.expectedDurationSec}
              disabled={isCurrentUnavailable}
              onSeek={seekTo}
              accentColor={isAakhriSelected ? '#F5D28A' : currentTrack.accentColor}
            />

            {/* Main Transport Deck */}
            <View style={styles.transportRow}>
              <TouchableOpacity
                onPress={toggleShuffle}
                style={[styles.secondaryCtrlBtn, shuffle && styles.ctrlBtnHighlighted]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: shuffle }}
                accessibilityLabel={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
              >
                <AppIcon name="shuffle" size={17} color={shuffle ? '#F5D28A' : '#DAB8CF'} />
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
                    isCurrentUnavailable
                      ? ['#4B324A', '#362138']
                      : isAakhriSelected
                        ? ['#E13676', '#941443']
                        : ['#FF2D95', '#C026D3']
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
                onPress={() => void stop()}
                style={styles.secondaryCtrlBtn}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Stop playback"
              >
                <AppIcon name="stop" size={15} color="#FFE5F1" />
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
                  color={repeatMode !== 'off' ? '#F5D28A' : '#DAB8CF'}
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

            {/* Utility Controls */}
            <View style={styles.optionsRow}>
              <TouchableOpacity
                onPress={() => toggleFavoriteTrack(currentTrackId)}
                style={[styles.optionChip, isCurrentFavorite && styles.optionChipActive]}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrentFavorite }}
                accessibilityLabel={isCurrentFavorite ? 'Remove favorite song' : 'Favorite song'}
              >
                <AppIcon
                  name={isCurrentFavorite ? 'heart-filled' : 'heart'}
                  size={13}
                  color={isCurrentFavorite ? '#FF5FA5' : '#DAB8CF'}
                />
                <Text style={styles.optionChipText}>
                  {isCurrentFavorite ? 'Favorited' : 'Favorite'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setShowVolumeDrawer((prev) => !prev);
                  setShowAudioSettingsDrawer(false);
                }}
                style={[styles.optionChip, showVolumeDrawer && styles.optionChipActive]}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Adjust audio volume"
              >
                <AppIcon
                  name={muted || volume === 0 ? 'volume-x' : 'volume-2'}
                  size={13}
                  color="#F5D28A"
                />
                <Text style={styles.optionChipText}>{effectivePercent}%</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={cycleCrossfadeDuration}
                style={[styles.optionChip, crossfadeDurationSec > 0 && styles.optionChipActive]}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel={`Crossfade ${crossfadeDurationSec === 0 ? 'Off' : `${crossfadeDurationSec} seconds`}`}
              >
                <AppIcon
                  name="sliders"
                  size={12}
                  color={crossfadeDurationSec > 0 ? '#F5D28A' : '#DAB8CF'}
                />
                <Text style={styles.optionChipText}>
                  Fade: {crossfadeDurationSec === 0 ? 'Off' : `${crossfadeDurationSec}s`}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={cyclePlaybackRate}
                style={[styles.optionChip, playbackRate !== 1 && styles.optionChipActive]}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel={`Playback speed ${playbackRate}x`}
              >
                <Text style={styles.optionChipText}>{playbackRate}x</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setShowAudioSettingsDrawer((prev) => !prev);
                  setShowVolumeDrawer(false);
                }}
                style={[
                  styles.optionChip,
                  (showAudioSettingsDrawer || normalizationEnabled || soundProfileId !== 'natural') &&
                    styles.optionChipActive,
                ]}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Audio normalization and sound profiles"
              >
                <AppIcon
                  name="music"
                  size={12}
                  color={normalizationEnabled ? '#F5D28A' : '#DAB8CF'}
                />
                <Text style={styles.optionChipText}>
                  {normalizationEnabled ? 'Norm: On' : 'Audio'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => openFullPlayer({ showQueue: true })}
                style={[styles.optionChip, upNextQueue.length > 0 && styles.optionChipActive]}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel={`Open song queue (${upNextQueue.length} queued)`}
              >
                <AppIcon name="list" size={12} color={upNextQueue.length > 0 ? '#F5D28A' : '#DAB8CF'} />
                <Text style={styles.optionChipText}>
                  Queue{upNextQueue.length > 0 ? ` (${upNextQueue.length})` : ''}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleToggleBackgroundPlayback}
                style={[
                  styles.optionChip,
                  backgroundPlaybackEnabled && styles.optionChipActive,
                ]}
                activeOpacity={0.82}
                accessibilityRole="switch"
                accessibilityState={{ checked: backgroundPlaybackEnabled }}
                accessibilityLabel={`${bgDescription.pillLabel}. ${bgDescription.summary}`}
              >
                <AppIcon
                  name="disc"
                  size={13}
                  color={backgroundPlaybackEnabled ? '#5EEAD4' : '#CFA1BE'}
                />
                <Text style={styles.optionChipText}>{bgDescription.pillLabel}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => openFullPlayer({ showQueue: false })}
                style={styles.optionChip}
                activeOpacity={0.82}
              >
                <AppIcon name="maximize" size={12} color="#F5D28A" />
                <Text style={styles.optionChipText}>Full Player</Text>
              </TouchableOpacity>
            </View>

            {showAudioSettingsDrawer && (
              <View style={styles.audioTuningCard}>
                <View style={styles.audioTuningHeader}>
                  <Text style={styles.audioTuningTitle}>Loudness & Sound Profile</Text>
                  <TouchableOpacity
                    onPress={toggleNormalization}
                    style={[styles.filterPill, normalizationEnabled && styles.filterPillActive]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        normalizationEnabled && styles.filterPillTextActive,
                      ]}
                    >
                      Normalization: {normalizationEnabled ? 'On' : 'Off'}
                    </Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.audioProfileChipsRow}>
                  {(['natural', 'warm-night', 'clarity'] as const).map((pid) => (
                    <TouchableOpacity
                      key={pid}
                      onPress={() => setSoundProfile(pid)}
                      style={[styles.filterPill, soundProfileId === pid && styles.filterPillActive]}
                    >
                      <Text
                        style={[
                          styles.filterPillText,
                          soundProfileId === pid && styles.filterPillTextActive,
                        ]}
                      >
                        {pid === 'natural'
                          ? 'Natural'
                          : pid === 'warm-night'
                            ? 'Warm Night (-8%)'
                            : 'Clarity Max'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.audioTuningNote}>{equalizerCapabilities.note}</Text>
              </View>
            )}

            <View
              style={[
                styles.bgPolicyStrip,
                backgroundPlaybackEnabled ? styles.bgPolicyStripOn : styles.bgPolicyStripOff,
                bgFeedbackHighlighted && styles.bgPolicyStripPulse,
              ]}
            >
              <View
                style={[
                  styles.bgPolicyDot,
                  { backgroundColor: backgroundPlaybackEnabled ? '#5EEAD4' : '#F4A2C8' },
                ]}
              />
              <Text style={styles.bgPolicyText}>
                <Text style={styles.bgPolicyTitle}>{bgDescription.title} · </Text>
                {bgFeedbackHighlighted ? bgDescription.toggleFeedback : bgDescription.summary}
              </Text>
            </View>

            {showVolumeDrawer && (
              <VolumeControlBar
                volume={volume}
                muted={muted}
                accentColor={isAakhriSelected ? '#E84A7F' : currentTrack.accentColor}
                onSetVolume={setVolume}
                onToggleMute={toggleMute}
              />
            )}
          </GlassView>

          {/* 3. Dedicated Featured Special Song Showcase: AAKHRI SAANS HO */}
          <View style={styles.sectionHeaderBlock}>
            <Text style={styles.sectionEyebrow}>SPECIAL SONG</Text>
            <Text style={styles.sectionHeading}>Aakhri Saans Ho</Text>
          </View>

          <GlassView
            radius={26}
            floating
            tintColor="rgba(96, 10, 44, 0.44)"
            style={[styles.featuredCard, isAakhriSelected && styles.featuredCardActive]}
          >
            <LinearGradient
              colors={['#430724', '#260416', '#12020B']}
              start={{ x: 0.05, y: 0 }}
              end={{ x: 0.95, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View pointerEvents="none" style={styles.champagneTopFiligree} />

            <View style={styles.featuredTopBadgeRow}>
              <View style={styles.featuredFoilBadge}>
                <Text style={styles.featuredFoilBadgeText}>FOR MY FOREVER</Text>
              </View>
              <Text style={styles.featuredDuration}>
                {formatAudioTime(aakhriSaansTrack.expectedDurationSec)}
              </Text>
            </View>

            <View style={styles.featuredBodyRow}>
              <View style={styles.featuredArtFrame}>
                <Image source={aakhriSaansArtwork} style={styles.featuredArt} />
                {isAakhriPlaying && (
                  <View style={styles.thumbEqOverlay}>
                    <MusicEqualizer active={isFocused && appForeground} size="sm" color="#F5D28A" />
                  </View>
                )}
              </View>

              <View style={styles.featuredTextCol}>
                <Text style={styles.featuredTitle}>AAKHRI SAANS HO</Text>
                <Text style={styles.featuredQuote}>
                  &quot;Even my last breath would whisper your name. ♡&quot;
                </Text>
                <Text style={styles.featuredArtist}>
                  {aakhriSaansTrack.artist}
                </Text>
              </View>
            </View>

            <View style={styles.featuredActionsRow}>
              <TouchableOpacity
                onPress={() => handleSelectOrToggleTrack('aakhri_saans_ho')}
                activeOpacity={0.85}
                style={styles.featuredPrimaryBtnWrap}
                accessibilityRole="button"
                accessibilityLabel={isAakhriPlaying ? 'Pause Aakhri Saans Ho' : 'Play Aakhri Saans Ho'}
              >
                <LinearGradient
                  colors={['#E13676', '#9B1445']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.featuredPrimaryBtn}
                >
                  {isAakhriLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <AppIcon name={isAakhriPlaying ? 'pause' : 'play'} size={15} color="#FFFFFF" />
                  )}
                  <Text style={styles.featuredPrimaryText}>
                    {isAakhriPlaying ? 'Pause Melody' : 'Play Aakhri Saans Ho'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void handleOpenExpandedForTrack('aakhri_saans_ho')}
                activeOpacity={0.82}
                style={styles.featuredSecondaryBtn}
                accessibilityRole="button"
                accessibilityLabel="Open immersive full-screen player for Aakhri Saans Ho"
              >
                <AppIcon name="maximize" size={14} color="#F5D28A" />
                <Text style={styles.featuredSecondaryText}>Immerse</Text>
              </TouchableOpacity>
            </View>
          </GlassView>

          {/* 4. Special Songs Collection */}
          <View style={styles.sectionHeaderBlock}>
            <View style={styles.sectionTitleSplit}>
              <View>
                <Text style={styles.sectionEyebrow}>SAVED FOR YOU</Text>
                <Text style={styles.sectionHeading}>Special Songs</Text>
              </View>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{SPECIAL_SONGS_TRACKS.length} songs</Text>
              </View>
            </View>
            <Text style={styles.sectionSubnote}>
              Heeriye, Tera Ban Jaunga, and Aakhri Saans Ho, kept here specially for you.
            </Text>
          </View>

          <View style={styles.collectionStack}>
            {SPECIAL_SONGS_TRACKS.map((track) => {
              const src = trackSources[track.id];
              const isCurrent = track.id === currentTrackId;
              return (
                <SpecialSongCard
                  key={track.id}
                  track={track}
                  isCurrent={isCurrent}
                  isPlayingThis={isCurrent && isPlaying}
                  isLoadingThis={isCurrent && isLoading}
                  isMissing={src ? !src.uri : false}
                  onSelectPlay={handleSelectOrToggleTrack}
                  onOpenExpanded={(id) => void handleOpenExpandedForTrack(id)}
                />
              );
            })}
          </View>

          {/* 5. Our Soundtrack Collection */}
          <View style={styles.sectionHeaderBlock}>
            <View style={styles.sectionTitleSplit}>
              <View>
                <Text style={styles.sectionEyebrow}>OUR SONGS</Text>
                <Text style={styles.sectionHeading}>Our Soundtrack</Text>
              </View>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{OUR_SOUNDTRACK_TRACKS.length} songs</Text>
              </View>
            </View>
            <Text style={styles.sectionSubnote}>
              Every song from Home, Gallery, Letters, Shayari, Slideshow, and Birthday Ending.
            </Text>
          </View>

          <View style={styles.playlistStack}>
            {OUR_SOUNDTRACK_TRACKS.map((track, idx) => {
              const src = trackSources[track.id];
              const isCurrent = track.id === currentTrackId;
              return (
                <PlaylistTrackCard
                  key={track.id}
                  track={track}
                  displayOrder={idx + 1}
                  isCurrent={isCurrent}
                  isPlayingThis={isCurrent && isPlaying}
                  isLoadingThis={isCurrent && isLoading}
                  isMissing={src ? src.availability === 'missing' : false}
                  isCorrupt={src ? src.availability === 'corrupt' || src.availability === 'unsupported' : false}
                  isFavorite={isFavoriteTrack(track.id)}
                  onToggleFavorite={toggleFavoriteTrack}
                  onEnqueue={enqueueTrack}
                  onSelectPlay={handleSelectOrToggleTrack}
                />
              );
            })}
          </View>

          {/* 6. Complete Music Collection */}
          <View style={styles.sectionHeaderBlock}>
            <View style={styles.sectionTitleSplit}>
              <View>
                <Text style={styles.sectionEyebrow}>ALL SONGS</Text>
                <Text style={styles.sectionHeading}>Complete Music Collection</Text>
              </View>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>
                  {currentTrack.order} / {tracks.length}
                </Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterPillsRow}
            >
              {([
                ['all', `All (${tracks.length})`],
                ['favorites', `Favorites (${favoriteTrackIds.length})`],
                ['recent', `Recent (${recentlyPlayed.length})`],
                ['soundtrack', `Our Soundtrack (${OUR_SOUNDTRACK_TRACKS.length})`],
                ['special', `Special Songs (${SPECIAL_SONGS_TRACKS.length})`],
              ] as const).map(([key, label]) => {
                const active = collectionFilter === key;
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => setCollectionFilter(key)}
                    style={[styles.filterPill, active && styles.filterPillActive]}
                    activeOpacity={0.82}
                  >
                    <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.playlistStack}>
            {filteredCompleteTracks.length === 0 ? (
              <GlassView radius={18} tintColor="rgba(48, 10, 56, 0.24)" style={styles.emptyCollectionCard}>
                <AppIcon
                  name={collectionFilter === 'favorites' ? 'heart' : 'clock'}
                  size={24}
                  color="#F5D28A"
                />
                <Text style={styles.emptyCollectionTitle}>
                  {collectionFilter === 'favorites'
                    ? 'No favorite songs yet'
                    : 'No recently played songs yet'}
                </Text>
                <Text style={styles.emptyCollectionSub}>
                  {collectionFilter === 'favorites'
                    ? 'Tap the heart on any song to keep it close in Favorites.'
                    : 'Play any melody above and your recent listening trail will appear here.'}
                </Text>
                <TouchableOpacity
                  onPress={() => setCollectionFilter('all')}
                  style={styles.emptyCollectionBtn}
                  activeOpacity={0.85}
                >
                  <Text style={styles.emptyCollectionBtnText}>Show All Songs</Text>
                </TouchableOpacity>
              </GlassView>
            ) : (
              filteredCompleteTracks.map((track) => {
                const src = trackSources[track.id];
                const isCurrent = track.id === currentTrackId;
                return (
                  <PlaylistTrackCard
                    key={`complete-${track.id}`}
                    track={track}
                    displayOrder={track.order}
                    isCurrent={isCurrent}
                    isPlayingThis={isCurrent && isPlaying}
                    isLoadingThis={isCurrent && isLoading}
                    isMissing={src ? src.availability === 'missing' : false}
                    isCorrupt={src ? src.availability === 'corrupt' || src.availability === 'unsupported' : false}
                    isFavorite={isFavoriteTrack(track.id)}
                    onToggleFavorite={toggleFavoriteTrack}
                    onEnqueue={enqueueTrack}
                    onSelectPlay={handleSelectOrToggleTrack}
                  />
                );
              })
            )}
          </View>

          {/* Listening Insights & Song Memory Dedication */}
          <GlassView radius={22} tintColor="rgba(48, 10, 56, 0.28)" style={styles.insightsCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionEyebrow}>OUR MUSIC STORY</Text>
                <Text style={styles.insightsTitle}>Listening Insights & Song Memories</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  Alert.alert(
                    'Reset Listening Insights',
                    'Clear your play counts and listening timer? Your songs, favorites, and song memories stay safe.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Reset Stats', style: 'destructive', onPress: resetListeningStats },
                    ],
                  );
                }}
                style={styles.rowQueueBtn}
                accessibilityRole="button"
                accessibilityLabel="Reset listening insights"
              >
                <Text style={styles.rowQueueBtnText}>Reset Stats</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.insightsStatsRow}>
              <View style={styles.insightBox}>
                <Text style={styles.insightVal}>
                  {Math.floor(listeningStats.totalListeningSec / 60)}m{' '}
                  {Math.round(listeningStats.totalListeningSec % 60)}s
                </Text>
                <Text style={styles.insightLbl}>Listened Together</Text>
              </View>
              <View style={styles.insightBox}>
                <Text style={styles.insightVal}>
                  {Object.values(listeningStats.playCountsByTrack).reduce((a, b) => a + (b ?? 0), 0)}
                </Text>
                <Text style={styles.insightLbl}>Song Plays</Text>
              </View>
              <View style={styles.insightBox}>
                <Text style={styles.insightVal}>{favoriteTrackIds.length}</Text>
                <Text style={styles.insightLbl}>Our Songs</Text>
              </View>
            </View>
            <View style={styles.memoryBox}>
              <Text style={styles.memoryLabel}>Memory for &quot;{currentTrack.title}&quot;</Text>
              <TextInput
                value={memoryDraft}
                onChangeText={setMemoryDraft}
                placeholder="Write a personal note or memory tied to this song…"
                placeholderTextColor="#B07D9E"
                style={styles.memoryInput}
                multiline
              />
              {partnerTrackMemory && partnerTrackMemory.note !== memoryDraft.trim() ? (
                <Text style={{ color: '#F5D28A', fontSize: 11.5, lineHeight: 16 }}>
                  {partnerTrackMemory.author}: &quot;{partnerTrackMemory.note}&quot;
                </Text>
              ) : null}
              <TouchableOpacity
                onPress={() => {
                  setSongMemory(currentTrackId, memoryDraft);
                  if (privateSpace?.identity) {
                    const authorName =
                      privateSpace.identity.role === 'primary'
                        ? 'Anup'
                        : privateSpace.myDisplayName?.trim() || 'Arya';
                    void privateSpace.upsertSharedFeature('song_memory', currentTrackId, {
                      trackId: currentTrackId,
                      note: memoryDraft.trim(),
                      authorName,
                      updatedAtIso: new Date().toISOString(),
                    });
                  }
                }}
                style={styles.memorySaveBtn}
                activeOpacity={0.84}
              >
                <Text style={styles.memorySaveText}>Save Song Memory</Text>
              </TouchableOpacity>
            </View>

            {/* Optional Listening Together Pair Sync */}
            <View style={[styles.memoryBox, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)', paddingTop: 10 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.memoryLabel}>Listen Together (Pair Sync)</Text>
                  <Text style={{ color: '#C99EC0', fontSize: 11.5 }}>
                    {privateSpace?.identity
                      ? listeningTogetherOn
                        ? 'Synced live on both paired phones. Pausing, seeking, or skipping updates both devices automatically.'
                        : 'Plays and syncs your song, position, and play/pause automatically on both linked phones.'
                      : 'Pair both devices in Messenger/Diary to play music together on both phones.'}
                  </Text>
                </View>
                {privateSpace?.identity ? (
                  <TouchableOpacity
                    onPress={() => void handleToggleListeningTogether()}
                    disabled={syncingTogether}
                    style={[
                      styles.memorySaveBtn,
                      listeningTogetherOn && { backgroundColor: 'rgba(94, 234, 212, 0.22)', borderColor: '#5EEAD4' },
                    ]}
                  >
                    <Text style={styles.memorySaveText}>
                      {syncingTogether ? 'Syncing…' : listeningTogetherOn ? 'Sharing On' : 'Share Now'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {privateSpace?.identity ? (
                <View style={{ gap: 6, backgroundColor: 'rgba(255,255,255,0.04)', padding: 10, borderRadius: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={{ color: '#FFF4F9', fontSize: 12, fontWeight: '700' }}>
                      Our Shared Playlist · {sharedPlaylist.length} song{sharedPlaylist.length === 1 ? '' : 's'}
                    </Text>
                    <TouchableOpacity onPress={() => void syncOurSongs()} style={[styles.memorySaveBtn, { alignSelf: 'center' }]}>
                      <Text style={styles.memorySaveText}>Sync Our Songs</Text>
                    </TouchableOpacity>
                  </View>
                  {sharedPlaylist.length === 0 ? (
                    <Text style={{ color: '#C99EC0', fontSize: 11.5 }}>
                      Mark songs as favorites, then tap Sync Our Songs to share the playlist with your partner.
                    </Text>
                  ) : (
                    sharedPlaylist.slice(0, 6).map((track) => (
                      <TouchableOpacity
                        key={track.id}
                        onPress={() => void handleJoinTrack(track.id)}
                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}
                      >
                        <Text style={{ color: '#FFE5F4', fontSize: 12, flex: 1 }} numberOfLines={1}>
                          {track.title}
                        </Text>
                        <Text style={{ color: '#FF9CD0', fontSize: 11 }}>Play</Text>
                      </TouchableOpacity>
                    ))
                  )}
                </View>
              ) : null}
              {partnerListening && !partnerListening.stale ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: 'rgba(255,255,255,0.05)', padding: 10, borderRadius: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: '#FFF4F9', fontSize: 12, fontWeight: '700' }}>
                      {partnerListening.senderName}: {partnerListening.track.title}
                    </Text>
                    <Text style={{ color: '#DFB6D6', fontSize: 11 }}>
                      {partnerListening.playing ? 'Playing' : 'Paused'} · {formatAudioTime(partnerListening.estimatedPos)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => void handleJoinPartnerTrack()}
                    style={[styles.memorySaveBtn, { alignSelf: 'center' }]}
                  >
                    <Text style={styles.memorySaveText}>Join Track</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          </GlassView>

          {/* Footer Signature */}
          <GlassView radius={22} tintColor="rgba(92, 12, 46, 0.24)" style={styles.footerCard}>
            <Text style={styles.footerQuote}>&quot;Every song here brings my heart straight back to you.&quot;</Text>
            <Text style={styles.footerSignature}>Made with love by Anup ❤️</Text>
          </GlassView>
        </ScrollView>

        {/* Grounded Non-Overlapping Now Playing Mini-Bar BELOW ScrollView when scrolled down */}
        {showDockedPlayer && (
          <View style={styles.dockBarRegion}>
            <GlassView
              radius={20}
              floating
              tintColor={isAakhriSelected ? 'rgba(62, 8, 30, 0.96)' : 'rgba(38, 8, 52, 0.95)'}
              style={styles.dockCard}
            >
              <LinearGradient
                colors={
                  isAakhriSelected
                    ? ['rgba(88, 12, 44, 0.92)', 'rgba(34, 4, 20, 0.97)']
                    : ['rgba(94, 18, 82, 0.88)', 'rgba(32, 6, 44, 0.96)']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />

              <TouchableOpacity
                onPress={() => openFullPlayer({ showQueue: false })}
                activeOpacity={0.85}
                style={styles.dockInfoPressable}
                accessibilityRole="button"
                accessibilityLabel={`Expand player for ${currentTrack.title}`}
              >
                <Image source={currentArtwork} style={styles.dockArtwork} />
                <View style={styles.dockTextCol}>
                  <View style={styles.dockTitleRow}>
                    <MusicEqualizer
                      active={isFocused && appForeground && isPlaying}
                      size="sm"
                      color="#F5D28A"
                    />
                    <Text numberOfLines={1} style={styles.dockTitle}>
                      {currentTrack.title}
                    </Text>
                  </View>
                  <Text numberOfLines={1} style={styles.dockSubtitle}>
                    {isCurrentUnavailable ? 'Offline audio pending' : currentTrack.artist}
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
                  <AppIcon name="skip-back" size={15} color="#FFF0F8" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void togglePlayPause()}
                  disabled={isCurrentUnavailable}
                  activeOpacity={0.84}
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? 'Pause song' : 'Play song'}
                >
                  <LinearGradient
                    colors={isAakhriSelected ? ['#E13676', '#941443'] : ['#FF2D95', '#C026D3']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.dockPlayBtn}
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
                  style={styles.dockStepBtn}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Next song"
                >
                  <AppIcon name="skip-forward" size={15} color="#FFF0F8" />
                </TouchableOpacity>
              </View>

              <View style={styles.dockHairlineWrap}>
                <MiniProgressHairline
                  durationFallbackSec={currentSource?.durationSec ?? currentTrack.expectedDurationSec}
                  visible={!isCurrentUnavailable}
                  accentColor={isAakhriSelected ? '#F5D28A' : currentTrack.accentColor}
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
  topStatusScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
  },
  heroIntro: {
    alignItems: 'center',
    marginBottom: 16,
  },
  sanctuaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 210, 138, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.38)',
    marginBottom: 8,
  },
  sanctuaryBadgeText: {
    color: '#F5D28A',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  screenTitle: {
    color: '#FFF8FB',
    fontSize: 30,
    fontWeight: '700',
    fontFamily: SERIF,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  heroDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: 164,
    marginTop: 7,
    marginBottom: 6,
  },
  heroDividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(245, 210, 138, 0.42)',
  },
  heroDividerStar: {
    color: '#F5D28A',
    fontSize: 10,
  },
  screenSubtitle: {
    color: 'rgba(255, 236, 246, 0.76)',
    fontSize: 14,
    fontStyle: 'italic',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  screenPoeticCaption: {
    color: '#CE9EBD',
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 16,
    lineHeight: 16,
  },
  heroCard: {
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 168, 0.24)',
    overflow: 'hidden',
  },
  heroCardAakhri: {
    borderColor: 'rgba(245, 210, 138, 0.52)',
  },
  heroCardPlaying: {
    borderColor: 'rgba(255, 165, 218, 0.62)',
  },
  heroCrystalHighlight: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1,
    backgroundColor: 'rgba(255, 232, 210, 0.38)',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(18, 4, 24, 0.65)',
    flexShrink: 1,
  },
  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sectionPillText: {
    color: '#FCE7F3',
    fontSize: 10.5,
    fontWeight: '700',
  },
  statusRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.42)',
  },
  statusBadgeError: {
    backgroundColor: 'rgba(220, 38, 120, 0.28)',
    borderColor: 'rgba(255, 160, 198, 0.55)',
  },
  statusBadgeText: {
    color: '#FCE7F3',
    fontSize: 10,
    fontWeight: '700',
  },
  expandTopBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  artworkStage: {
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 12,
  },
  artworkOuterGlow: {
    padding: 5,
    borderRadius: 30,
    borderWidth: 1.4,
  },
  artworkFrame: {
    width: 148,
    height: 148,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
  },
  heroArtwork: {
    width: '100%',
    height: '100%',
  },
  artworkLivePill: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(14, 2, 18, 0.8)',
  },
  heroTitle: {
    color: '#FFF6FA',
    fontSize: 22,
    fontWeight: '800',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  heroArtist: {
    color: '#EAC0D8',
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 3,
  },
  heroAlbumSub: {
    color: '#C796B5',
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 2,
  },
  heroQuote: {
    color: '#F3D1BD',
    fontSize: 12,
    fontStyle: 'italic',
    fontFamily: SERIF,
    textAlign: 'center',
    marginTop: 5,
    marginBottom: 10,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 8,
  },
  noticeBannerText: {
    color: '#FCE7B2',
    fontSize: 11.5,
    flex: 1,
  },
  missingBanner: {
    borderRadius: 14,
    padding: 10,
    backgroundColor: 'rgba(120, 18, 56, 0.4)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 160, 198, 0.45)',
    marginBottom: 8,
  },
  missingBannerTitle: {
    color: '#FFE5F1',
    fontSize: 12,
    fontWeight: '800',
  },
  missingBannerText: {
    color: '#EAC0D8',
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingHorizontal: 6,
  },
  secondaryCtrlBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnHighlighted: {
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    borderColor: 'rgba(245, 210, 138, 0.56)',
  },
  repeatTag: {
    position: 'absolute',
    bottom: 2,
    right: 4,
    color: '#CFA1BE',
    fontSize: 8,
    fontWeight: '800',
  },
  repeatTagActive: {
    color: '#F5D28A',
  },
  skipBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.30)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPlayBtn: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 224, 210, 0.5)',
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  optionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.26)',
  },
  optionChipActive: {
    backgroundColor: 'rgba(245, 210, 138, 0.15)',
    borderColor: 'rgba(245, 210, 138, 0.58)',
  },
  optionChipText: {
    color: '#FCE8F3',
    fontSize: 11,
    fontWeight: '700',
  },
  bgPolicyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bgPolicyStripOn: {
    backgroundColor: 'rgba(94, 234, 212, 0.07)',
    borderColor: 'rgba(94, 234, 212, 0.28)',
  },
  bgPolicyStripOff: {
    backgroundColor: 'rgba(255, 160, 204, 0.08)',
    borderColor: 'rgba(255, 160, 204, 0.26)',
  },
  bgPolicyStripPulse: {
    borderColor: 'rgba(245, 210, 138, 0.72)',
  },
  bgPolicyDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  bgPolicyText: {
    flex: 1,
    color: '#E4BBD2',
    fontSize: 11,
    lineHeight: 15,
  },
  bgPolicyTitle: {
    color: '#FFF3FA',
    fontWeight: '800',
  },
  sectionHeaderBlock: {
    marginTop: 22,
    marginBottom: 10,
  },
  sectionTitleSplit: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  sectionEyebrow: {
    color: '#F5D28A',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  sectionHeading: {
    color: '#FFF6FA',
    fontSize: 20,
    fontWeight: '800',
    fontFamily: SERIF,
    marginTop: 2,
  },
  sectionSubnote: {
    color: '#CFA4BE',
    fontSize: 12,
    marginTop: 4,
    lineHeight: 17,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.38)',
  },
  countPillText: {
    color: '#F5D28A',
    fontSize: 11,
    fontWeight: '700',
  },
  featuredCard: {
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.42)',
    overflow: 'hidden',
  },
  featuredCardActive: {
    borderColor: '#F5D28A',
  },
  champagneTopFiligree: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(245, 210, 138, 0.58)',
  },
  featuredTopBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  featuredFoilBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.45)',
  },
  featuredFoilBadgeText: {
    color: '#F5D28A',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  featuredDuration: {
    color: '#E9C6D9',
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  featuredBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  featuredArtFrame: {
    width: 86,
    height: 86,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 210, 138, 0.65)',
  },
  featuredArt: {
    width: '100%',
    height: '100%',
  },
  featuredTextCol: {
    flex: 1,
    minWidth: 0,
  },
  featuredTitle: {
    color: '#FFF6FA',
    fontSize: 18,
    fontWeight: '800',
    fontFamily: SERIF,
    letterSpacing: 0.7,
  },
  featuredQuote: {
    color: '#F7D7C4',
    fontSize: 12.5,
    fontStyle: 'italic',
    fontFamily: SERIF,
    marginTop: 4,
    lineHeight: 18,
  },
  featuredArtist: {
    color: '#DFAAC6',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 5,
  },
  featuredActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  featuredPrimaryBtnWrap: {
    flex: 1,
  },
  featuredPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.52)',
  },
  featuredPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  featuredSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.45)',
  },
  featuredSecondaryText: {
    color: '#F5D28A',
    fontSize: 12.5,
    fontWeight: '800',
  },
  collectionStack: {
    gap: 10,
  },
  specialCardOuter: {
    width: '100%',
  },
  specialCard: {
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.25)',
    overflow: 'hidden',
  },
  specialCardAakhri: {
    borderColor: 'rgba(245, 210, 138, 0.44)',
  },
  specialCardCurrent: {
    borderColor: '#F5D28A',
  },
  subtleTopRim: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 232, 220, 0.34)',
  },
  specialAccentBar: {
    position: 'absolute',
    left: 0,
    top: 14,
    bottom: 14,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    opacity: 0.78,
  },
  specialCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  specialArtHalo: {
    padding: 2,
    borderRadius: 16,
    borderWidth: 1.3,
    position: 'relative',
  },
  specialArt: {
    width: 56,
    height: 56,
    borderRadius: 13,
  },
  thumbEqOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 2, 18, 0.46)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  specialMetaCol: {
    flex: 1,
    minWidth: 0,
  },
  specialChipLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 2,
  },
  specialDurTag: {
    color: '#F5D28A',
    fontSize: 10.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  specialSectionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  dotSmall: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  specialChipText: {
    color: '#F5D28A',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.9,
    flexShrink: 1,
  },
  pendingPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 130, 175, 0.2)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 160, 198, 0.45)',
  },
  pendingPillText: {
    color: '#FFD0E4',
    fontSize: 8,
    fontWeight: '800',
  },
  specialTitle: {
    color: '#FFF6FA',
    fontSize: 15.5,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  specialArtist: {
    color: '#E2B4CE',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
  },
  specialQuote: {
    color: '#C79AB5',
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 2,
    lineHeight: 15,
  },
  specialActions: {
    alignItems: 'center',
    gap: 6,
  },
  specialPlayCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 224, 232, 0.4)',
  },
  miniExpandBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.24)',
  },
  filterPillActive: {
    backgroundColor: 'rgba(245, 210, 138, 0.18)',
    borderColor: 'rgba(245, 210, 138, 0.6)',
  },
  filterPillText: {
    color: '#D5ABC4',
    fontSize: 11.5,
    fontWeight: '700',
  },
  filterPillTextActive: {
    color: '#F5D28A',
  },
  playlistStack: {
    gap: 10,
  },
  trackTouchable: {
    width: '100%',
  },
  trackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.2)',
    overflow: 'hidden',
  },
  trackCardActive: {
    borderColor: 'rgba(245, 210, 138, 0.62)',
  },
  trackCardUnavailable: {
    opacity: 0.9,
  },
  trackLeft: {
    width: 52,
    height: 52,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.2,
    position: 'relative',
  },
  trackThumb: {
    width: '100%',
    height: '100%',
  },
  trackThumbOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 2, 18, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackBadgeNum: {
    position: 'absolute',
    left: 3,
    top: 3,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(12, 2, 18, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackBadgeNumText: {
    color: '#F5D28A',
    fontSize: 9,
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
    color: '#FFF5FA',
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  trackTitleActive: {
    color: '#F5D28A',
  },
  homeOrigTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.45)',
  },
  homeOrigTagText: {
    color: '#F5D28A',
    fontSize: 8.5,
    fontWeight: '800',
  },
  activeNowTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 20, 147, 0.24)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 165, 218, 0.5)',
  },
  activeNowTagText: {
    color: '#FFE5F4',
    fontSize: 8.5,
    fontWeight: '800',
  },
  trackArtist: {
    color: '#DFB6CE',
    fontSize: 11.5,
    marginTop: 2,
  },
  trackMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 5,
  },
  sectionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    flexShrink: 1,
  },
  sectionMiniDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  sectionChipText: {
    color: '#E9C6DA',
    fontSize: 10,
    fontWeight: '600',
    flexShrink: 1,
  },
  trackDurationText: {
    color: '#F5D28A',
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  missingRowNote: {
    color: '#FFACC7',
    fontSize: 10.5,
    marginTop: 4,
    lineHeight: 14,
  },
  trackRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  rowFavBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  rowFavBtnActive: {
    backgroundColor: 'rgba(255, 95, 165, 0.16)',
    borderColor: 'rgba(255, 95, 165, 0.48)',
  },
  heroWaveformWrap: {
    width: '100%',
    paddingHorizontal: 4,
    marginTop: 8,
    marginBottom: 4,
  },
  emptyCollectionCard: {
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.26)',
  },
  emptyCollectionTitle: {
    color: '#F5D28A',
    fontSize: 16,
    fontWeight: '800',
  },
  emptyCollectionSub: {
    color: '#D8B4CB',
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyCollectionBtn: {
    marginTop: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 20, 147, 0.24)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 140, 203, 0.48)',
  },
  emptyCollectionBtnText: {
    color: '#FFF2F8',
    fontSize: 12,
    fontWeight: '700',
  },
  rowPlayCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 224, 240, 0.35)',
  },
  footerCard: {
    marginTop: 22,
    paddingVertical: 18,
    paddingHorizontal: 18,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  footerQuote: {
    color: '#F6E0CC',
    fontSize: 13.5,
    fontStyle: 'italic',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  footerSignature: {
    color: '#F5D28A',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 6,
  },
  dockBarRegion: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 6,
  },
  dockCard: {
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.36)',
    overflow: 'hidden',
  },
  dockInfoPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 10,
    paddingRight: 116,
  },
  dockArtwork: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.45)',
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
    color: '#FFF6FA',
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  dockSubtitle: {
    color: '#DFB6CE',
    fontSize: 11,
    marginTop: 1,
  },
  dockControls: {
    position: 'absolute',
    right: 10,
    top: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dockStepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockHairlineWrap: {
    width: '100%',
  },
  rowQueueBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.34)',
  },
  rowQueueBtnText: {
    color: '#F5D28A',
    fontSize: 10.5,
    fontWeight: '800',
  },
  audioTuningCard: {
    marginTop: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(24, 6, 36, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.25)',
    gap: 8,
  },
  audioTuningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  audioTuningTitle: {
    color: '#F5D28A',
    fontSize: 12.5,
    fontWeight: '800',
  },
  audioProfileChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  audioTuningNote: {
    color: '#C79DB8',
    fontSize: 11,
    lineHeight: 15,
  },
  insightsCard: {
    marginTop: 18,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.28)',
    gap: 10,
  },
  insightsTitle: {
    color: '#FFF4F9',
    fontSize: 16,
    fontWeight: '800',
  },
  insightsStatsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  insightBox: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
  },
  insightVal: {
    color: '#F5D28A',
    fontSize: 14,
    fontWeight: '800',
  },
  insightLbl: {
    color: '#D4A8C4',
    fontSize: 10.5,
    marginTop: 2,
    textAlign: 'center',
  },
  memoryBox: {
    marginTop: 4,
    gap: 6,
  },
  memoryLabel: {
    color: '#F4BCDB',
    fontSize: 12,
    fontWeight: '700',
  },
  memoryInput: {
    borderRadius: 12,
    backgroundColor: 'rgba(12, 2, 20, 0.65)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 188, 224, 0.25)',
    color: '#FFF4F9',
    fontSize: 12.5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 54,
  },
  memorySaveBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(232, 74, 127, 0.25)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 130, 185, 0.5)',
  },
  memorySaveText: {
    color: '#FFF4F9',
    fontSize: 12,
    fontWeight: '700',
  },
});
