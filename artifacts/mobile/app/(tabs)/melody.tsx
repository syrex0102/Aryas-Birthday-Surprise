import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import TabScene, { useScreenFocused } from '@/components/TabScene';
import { MiniProgressHairline, MusicEqualizer } from '@/components/audio/MusicEqualizer';
import { MusicSyncCard } from '@/components/audio/MusicSyncCard';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { beginForegroundAudio } from '@/context/AudioCoordinator';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useExpansionFeatures } from '@/hooks/useExpansionFeatures';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { getSanctuaryPillPalette, useSanctuaryTheme, type SanctuaryThemeTokens } from '@/services/theme/sanctuaryThemeTokens';
import { BUNDLED_SOUNDTRACK_ASSETS } from '@/services/audio/soundtrackAssets';
import {
  MOOD_CATEGORIES,
  getTracksForMood,
  loadCustomMoodTags,
  type CustomMoodTagMap,
  type MoodCategoryId,
} from '@/services/audio/moodMusic';
import {
  MUSIC_PLAYLIST_RECORD_ID,
  MUSIC_PLAYLIST_RECORD_TYPE,
  buildMusicPlaylistPayload,
  mergeSharedPlaylists,
  moveTrackInPlaylist,
  pickPartnerPlayback,
  resolvePlaylistTrackAvailability,
  type CustomSharedPlaylist,
  type LocalAudioTrackRef,
} from '@/services/audio/sharedMusicModel';
import {
  OUR_SOUNDTRACK_TRACKS,
  SOUNDTRACK_TRACKS,
  SPECIAL_SONGS_TRACKS,
  formatAudioTime,
  type SoundtrackTrackMetadata,
  type TrackId,
} from '@/services/audio/soundtrackCatalog';
import {
  resolveTrackWithOverrides,
  saveTrackMetadataOverride,
  useTrackMetadataOverrides,
} from '@/services/audio/trackMetadataStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
type CollectionFilter = 'all' | 'soundtrack' | 'special' | 'favorites' | 'recent';

const MelodyTrackRow = React.memo(function MelodyTrackRow({
  track,
  displayIndex,
  isCurrent,
  isPlayingThis,
  isLoadingThis,
  isUnavailable,
  isFavorite,
  isQueued,
  theme,
  onPress,
  onToggleFavorite,
  onEnqueue,
}: {
  track: SoundtrackTrackMetadata;
  displayIndex: number;
  isCurrent: boolean;
  isPlayingThis: boolean;
  isLoadingThis: boolean;
  isUnavailable: boolean;
  isFavorite: boolean;
  isQueued: boolean;
  theme: SanctuaryThemeTokens;
  onPress: (trackId: TrackId) => void;
  onToggleFavorite: (trackId: TrackId) => void;
  onEnqueue: (trackId: TrackId, trackTitle: string) => void;
}) {
  const artwork = BUNDLED_SOUNDTRACK_ASSETS[track.id].artworkAsset;

  return (
    <TouchableOpacity
      onPress={() => onPress(track.id)}
      activeOpacity={0.84}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} by ${track.artist}`}
      style={[
        styles.trackRow,
        {
          backgroundColor: isCurrent ? theme.accentSoftBg : theme.surfaceCard,
          borderColor: isCurrent ? theme.borderStrong : theme.borderSubtle,
        },
      ]}
    >
      {/* Track number placed cleanly OUTSIDE album artwork so cover art is never obscured */}
      <View style={styles.trackIndexCol}>
        <Text
          style={[
            styles.trackIndexNum,
            { color: isCurrent ? theme.accentPrimary : theme.textMuted },
          ]}
        >
          {String(displayIndex).padStart(2, '0')}
        </Text>
      </View>

      <View style={styles.trackThumbBox}>
        <Image source={artwork} style={styles.trackThumb} />
        {isPlayingThis && (
          <View style={styles.thumbPlayingMask}>
            <MusicEqualizer active size="sm" color="#F5D28A" />
          </View>
        )}
      </View>

      <View style={styles.trackMeta}>
        <View style={styles.trackTitleLine}>
          <Text
            numberOfLines={1}
            style={[
              styles.trackTitle,
              { color: isCurrent ? theme.accentPrimary : theme.textPrimary },
            ]}
          >
            {track.title}
          </Text>
          {track.isOriginalHomeSong && (
            <View style={[styles.badgePill, { backgroundColor: theme.badgeBg }]}>
              <Text style={[styles.badgeTxt, { color: theme.badgeText }]}>HOME</Text>
            </View>
          )}
          {track.isFeaturedSpecial && (
            <View style={[styles.badgePill, { backgroundColor: theme.badgeBg }]}>
              <Text style={[styles.badgeTxt, { color: theme.badgeText }]}>SPECIAL</Text>
            </View>
          )}
        </View>
        <Text numberOfLines={1} style={[styles.trackArtist, { color: theme.textSecondary }]}>
          {track.artist}
        </Text>
        <Text numberOfLines={1} style={[styles.trackSub, { color: theme.textMuted }]}>
          {track.sectionLabel} · {isUnavailable ? 'Unavailable' : formatAudioTime(track.expectedDurationSec)}
        </Text>
      </View>

      <View style={styles.trackActions}>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation();
            onEnqueue(track.id, track.title);
          }}
          style={[
            styles.actionSqBtn,
            {
              backgroundColor: isQueued ? theme.accentSoftBg : theme.surfaceInput,
              borderWidth: isQueued ? 1 : 0,
              borderColor: theme.accentBorder,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Add ${track.title} to Up Next queue`}
        >
          <Text style={[styles.actionSqTxt, { color: isQueued ? theme.accentPrimary : theme.goldAccent }]}>
            {isQueued ? '✓Q' : '+Q'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation();
            onToggleFavorite(track.id);
          }}
          style={[
            styles.actionSqBtn,
            { backgroundColor: isFavorite ? theme.accentSoftBg : theme.surfaceInput },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Favorite ${track.title}`}
        >
          <AppIcon
            name={isFavorite ? 'heart-filled' : 'heart'}
            size={14}
            color={isFavorite ? theme.accentPrimary : theme.textMuted}
          />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation();
            onPress(track.id);
          }}
          style={[
            styles.actionPlayBtn,
            { backgroundColor: isPlayingThis ? theme.accentGradient[0] : theme.accentSecondary },
          ]}
          accessibilityRole="button"
          accessibilityLabel={isPlayingThis ? `Pause ${track.title}` : `Play ${track.title}`}
        >
          {isLoadingThis ? (
            <ActivityIndicator size="small" color={theme.textOnAccent} />
          ) : (
            <AppIcon name={isPlayingThis ? 'pause' : 'play'} size={14} color={theme.textOnAccent} />
          )}
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
});

/**
 * Redesigned Melody Section UI (in-place replacement at `/(tabs)/melody`).
 * Dedicated Music Library, Mood Discovery, Song Memories, and Pair Sync hub;
 * opens the redesigned FullScreenPlayerModal + Together Room cleanly without
 * duplicating audio playback logic or competing player controls.
 */
function AarusMelodyScreenContent() {
  const insets = useSafeAreaInsets();
  const isFocused = useScreenFocused();
  const { appForeground } = useAdaptivePerformance();
  const privateSpace = useOptionalPrivateSpace();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);

  const {
    tracks,
    currentTrack,
    currentTrackId,
    playbackStatus,
    isPlaying,
    isLoading,
    trackSources,
    favoriteTrackIds,
    recentlyPlayed,
    upNextQueue,
    listeningStats,
    songMemories,
    isFavoriteTrack,
    toggleFavoriteTrack,
    enqueueTrack,
    setSongMemory,
    playTrack,
    selectTrack,
    togglePlayPause,
    stop,
    next,
    previous,
    openFullPlayer,
    listeningTogetherOn,
    syncingTogether,
    syncDriftMs,
    listenTogetherPartner,
    toggleListeningTogether,
  } = useMusicPlayer();

  const metadataOverrides = useTrackMetadataOverrides();
  const displayTracks = useMemo(
    () => tracks.map((t) => resolveTrackWithOverrides(t, metadataOverrides)),
    [metadataOverrides, tracks],
  );
  const displayCurrentTrack = useMemo(
    () => resolveTrackWithOverrides(currentTrack, metadataOverrides),
    [currentTrack, metadataOverrides],
  );

  const [collectionFilter, setCollectionFilter] = useState<CollectionFilter>('all');
  const [selectedMood, setSelectedMood] = useState<MoodCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [customMoods, setCustomMoods] = useState<CustomMoodTagMap>({});
  const [memoryDraft, setMemoryDraft] = useState('');
  const [memorySavedToast, setMemorySavedToast] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editNote, setEditNote] = useState('');
  const [queueToast, setQueueToast] = useState<string | null>(null);
  const { customPlaylists, myDeviceId, saveCustomPlaylist, deleteCustomPlaylist } = useExpansionFeatures();
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [playlistNameDraft, setPlaylistNameDraft] = useState('');
  const [localPlayingId, setLocalPlayingId] = useState<string | null>(null);
  const localAudioRef = useRef<AudioPlayer | null>(null);

  const stopLocalPlaylistAudio = useCallback(() => {
    if (localAudioRef.current) {
      try {
        localAudioRef.current.pause();
        localAudioRef.current.remove();
      } catch {
        // Ignore teardown failure
      }
      localAudioRef.current = null;
    }
    setLocalPlayingId(null);
  }, []);

  useEffect(() => () => stopLocalPlaylistAudio(), [stopLocalPlaylistAudio]);

  const catalogIdSet = useMemo(() => new Set<string>(tracks.map((t) => t.id)), [tracks]);

  const handlePlayCustomEntry = useCallback(
    (playlist: CustomSharedPlaylist, entryId: string) => {
      const resolved = resolvePlaylistTrackAvailability({
        trackId: entryId,
        catalogTrackIds: catalogIdSet,
        localRefs: playlist.localRefs,
        currentDeviceId: myDeviceId,
      });
      if (catalogIdSet.has(entryId)) {
        stopLocalPlaylistAudio();
        void playTrack(entryId as TrackId);
        return;
      }
      if (resolved.status !== 'available' || !resolved.localUri) {
        Alert.alert(
          'Local File on Partner Device',
          'This custom audio reference lives on your partner’s phone storage and has not been transferred to this device yet.',
        );
        return;
      }
      if (localPlayingId === entryId && localAudioRef.current) {
        stopLocalPlaylistAudio();
        return;
      }
      void stop();
      stopLocalPlaylistAudio();
      const player = createAudioPlayer(resolved.localUri);
      localAudioRef.current = player;
      beginForegroundAudio(() => stopLocalPlaylistAudio());
      player.play();
      setLocalPlayingId(entryId);
    },
    [catalogIdSet, localPlayingId, myDeviceId, playTrack, stop, stopLocalPlaylistAudio],
  );

  const handleAddLocalSongToPlaylist = useCallback(
    async (playlist: CustomSharedPlaylist) => {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['audio/*'],
        copyToCacheDirectory: false,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const picked = res.assets[0];
      const devKey = myDeviceId ?? 'local-device';
      const refId = `local-${Date.now().toString(36)}`;
      const localRef: LocalAudioTrackRef = {
        id: refId,
        title: (picked.name || 'Local Song').replace(/\.[^.]+$/, ''),
        artist: 'Local Device Audio',
        durationSec: 0,
        localUriByDeviceId: { [devKey]: picked.uri },
      };
      await saveCustomPlaylist({
        id: playlist.id,
        name: playlist.name,
        trackIds: [...playlist.trackIds, refId],
        localRefs: [...playlist.localRefs, localRef],
      });
    },
    [myDeviceId, saveCustomPlaylist],
  );

  const queuedIdSet = useMemo(() => new Set(upNextQueue), [upNextQueue]);

  const handleEnqueueWithFeedback = useCallback(
    (trackId: TrackId, trackTitle: string) => {
      enqueueTrack(trackId);
      const msg = `Added "${trackTitle}" to Up Next Queue`;
      setQueueToast(msg);
      setTimeout(() => setQueueToast((cur) => (cur === msg ? null : cur)), 2400);
    },
    [enqueueTrack],
  );

  useEffect(() => {
    void loadCustomMoodTags().then(setCustomMoods);
  }, []);

  useEffect(() => {
    setMemoryDraft(songMemories[currentTrackId]?.memoryNote ?? '');
  }, [currentTrackId, songMemories]);

  const currentArtwork =
    BUNDLED_SOUNDTRACK_ASSETS[currentTrackId]?.artworkAsset ??
    BUNDLED_SOUNDTRACK_ASSETS['sab-tere'].artworkAsset;

  const partnerListening = useMemo(() => {
    if (listenTogetherPartner) {
      const baseTrack = displayTracks.find((t) => t.id === listenTogetherPartner.trackId);
      if (baseTrack) {
        const ageSec = Math.max(0, (Date.now() - listenTogetherPartner.sentAtMs) / 1000);
        return {
          track: baseTrack,
          playing: listenTogetherPartner.isPlaying,
          estimatedPos: listenTogetherPartner.estimatedPos,
          senderName: listenTogetherPartner.senderName,
          stale: ageSec > 1800,
        };
      }
    }
    if (!privateSpace?.identity || !privateSpace.sharedRecords?.length) return null;
    const myDeviceId = privateSpace.identity.deviceId.toLowerCase();
    const match = privateSpace.sharedRecords
      .filter(
        (rec) =>
          rec.recordType === 'listening_state' &&
          !rec.deletedAt &&
          rec.ownerDeviceId.toLowerCase() !== myDeviceId,
      )
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
    if (!match || !match.data || match.data.active === false) {
      const persisted = pickPartnerPlayback(privateSpace.sharedRecords, privateSpace.identity.deviceId);
      if (!persisted) return null;
      const track = displayTracks.find((t) => t.id === persisted.trackId);
      if (!track) return null;
      const ageSec = Math.max(0, (Date.now() - Date.parse(persisted.updatedAtIso)) / 1000);
      return {
        track,
        playing: persisted.isPlaying,
        estimatedPos: persisted.isPlaying
          ? Math.min(track.expectedDurationSec, persisted.positionSec + ageSec)
          : persisted.positionSec,
        senderName: persisted.senderName,
        stale: ageSec > 30 * 24 * 3600,
      };
    }
    const rawTrackId = typeof match.data.trackId === 'string' ? match.data.trackId : '';
    const track = displayTracks.find((t) => t.id === rawTrackId);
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
    return {
      track,
      playing,
      estimatedPos: playing && ageSec < 3600 ? Math.min(track.expectedDurationSec, basePos + ageSec) : basePos,
      senderName:
        match.ownerRole === 'primary'
          ? 'Anup'
          : (typeof match.data.senderName === 'string' && match.data.senderName.trim()) ||
            privateSpace.pairIdentity?.pairedPermanentName ||
            'Arya',
      stale: ageSec > 1800,
    };
  }, [listenTogetherPartner, privateSpace?.identity, privateSpace?.pairIdentity?.pairedPermanentName, privateSpace?.sharedRecords]);

  const sharedPlaylist = useMemo(() => {
    const ids = mergeSharedPlaylists(privateSpace?.sharedRecords ?? []);
    return ids
      .map((id) => tracks.find((t) => t.id === id))
      .filter((t): t is SoundtrackTrackMetadata => Boolean(t));
  }, [privateSpace?.sharedRecords, tracks]);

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

  const handleJoinPartnerTrack = useCallback(async () => {
    if (!partnerListening) return;
    if (!listeningTogetherOn) {
      await toggleListeningTogether();
      return;
    }
    await selectTrack(partnerListening.track.id, {
      autoplay: partnerListening.playing,
      startPositionSec: partnerListening.estimatedPos > 1 ? partnerListening.estimatedPos : 0,
      explicitUserChoice: true,
      skipCrossfade: true,
    });
  }, [listeningTogetherOn, partnerListening, selectTrack, toggleListeningTogether]);

  const availableIdSet = useMemo(() => {
    const set = new Set<TrackId>();
    for (const t of tracks) {
      const src = trackSources[t.id];
      if (!src || src.uri) set.add(t.id);
    }
    return set;
  }, [trackSources, tracks]);

  const visibleTracks = useMemo(() => {
    let base: readonly SoundtrackTrackMetadata[] = displayTracks;
    if (selectedMood !== 'all') {
      base = getTracksForMood(selectedMood, customMoods, availableIdSet).map((t) =>
        resolveTrackWithOverrides(t, metadataOverrides),
      );
    } else if (collectionFilter === 'soundtrack') {
      base = displayTracks.filter((t) => t.collection === 'soundtrack');
    } else if (collectionFilter === 'special') {
      base = displayTracks.filter((t) => t.collection === 'special');
    } else if (collectionFilter === 'favorites') {
      const favSet = new Set(favoriteTrackIds);
      base = displayTracks.filter((t) => favSet.has(t.id));
    } else if (collectionFilter === 'recent') {
      const byId = new Map(displayTracks.map((t) => [t.id, t] as const));
      const out: SoundtrackTrackMetadata[] = [];
      for (const entry of recentlyPlayed) {
        const hit = byId.get(entry.trackId);
        if (hit) out.push(hit);
      }
      base = out;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.sectionLabel.toLowerCase().includes(q),
    );
  }, [availableIdSet, collectionFilter, customMoods, displayTracks, favoriteTrackIds, metadataOverrides, recentlyPlayed, searchQuery, selectedMood]);

  const handleTrackPress = useCallback(
    (trackId: TrackId) => {
      if (trackId === currentTrackId) {
        void togglePlayPause();
      } else {
        void playTrack(trackId);
      }
    },
    [currentTrackId, playTrack, togglePlayPause],
  );

  const handlePlayMoodCollection = useCallback(
    (moodId: MoodCategoryId) => {
      setSelectedMood(moodId);
      const list = getTracksForMood(moodId, customMoods, availableIdSet);
      if (list.length > 0) {
        void playTrack(list[0].id);
      }
    },
    [availableIdSet, customMoods, playTrack],
  );

  const handleSaveMemory = useCallback(() => {
    const author =
      privateSpace?.identity?.role === 'primary'
        ? 'Anup'
        : privateSpace?.myDisplayName?.trim() || 'Arya';
    setSongMemory(currentTrackId, memoryDraft.trim(), author);
    setMemorySavedToast(true);
    setTimeout(() => setMemorySavedToast(false), 2000);
  }, [currentTrackId, memoryDraft, privateSpace?.identity?.role, privateSpace?.myDisplayName, setSongMemory]);

  return (
    <TabScene>
      <View style={styles.root}>
        <StatusBar
          barStyle={theme.isDark ? 'light-content' : 'dark-content'}
        />
        {insets.top > 0 && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: insets.top,
              backgroundColor: theme.isLight ? 'rgba(252, 231, 243, 0.94)' : 'rgba(13, 0, 24, 0.92)',
              zIndex: 25,
            }}
          />
        )}
        <ScrollView
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(insets.top, 12) + 10,
              paddingBottom: Math.max(insets.bottom, 14) + 104,
            },
          ]}
        >
          {/* Editorial Melody Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: theme.accentPrimary }]}>
                OUR MUSIC LIBRARY · {tracks.length} SONGS
              </Text>
              <Text style={[styles.screenTitle, { color: theme.textPrimary }]}>Melody</Text>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => openFullPlayer({ showQueue: true })}
                style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
                accessibilityRole="button"
                accessibilityLabel="Open queue"
              >
                <AppIcon name="list" size={17} color={theme.goldAccent} />
                {upNextQueue.length > 0 && (
                  <View style={[styles.queueDot, { backgroundColor: theme.accentPrimary }]}>
                    <Text style={[styles.queueDotTxt, { color: theme.textOnAccent }]}>{upNextQueue.length}</Text>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => openFullPlayer({ showQueue: false })}
                style={[
                  styles.fullPlayerPillBtn,
                  { backgroundColor: theme.accentGradient[0], borderColor: theme.accentBorder },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Open Full Screen Music Player"
              >
                <AppIcon name="maximize" size={15} color={theme.textOnAccent} />
                <Text style={[styles.fullPlayerPillTxt, { color: theme.textOnAccent }]}>Full Player</Text>
              </TouchableOpacity>
            </View>
          </View>

          {queueToast && (
            <TouchableOpacity
              onPress={() => openFullPlayer({ showQueue: true })}
              activeOpacity={0.85}
              style={[
                styles.queueToastBanner,
                { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder },
              ]}
            >
              <Text style={[styles.queueToastTxt, { color: theme.accentChipText }]} numberOfLines={1}>
                {queueToast} · Tap to view ({upNextQueue.length})
              </Text>
            </TouchableOpacity>
          )}

          {/* Redesigned Hero Now Spinning Card with Visualizer, Transport + Stop, and Progress Hairline */}
          <TouchableOpacity
            onPress={() => openFullPlayer({ showQueue: false })}
            activeOpacity={0.9}
            accessibilityRole="button"
            accessibilityLabel="Open full screen music player"
          >
            <GlassView
              radius={24}
              tintColor={theme.miniPlayerTint}
              style={[styles.nowSpinningCard, { borderColor: isPlaying ? theme.borderStrong : theme.borderSubtle }]}
            >
              <LinearGradient
                colors={theme.musicCardGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.nowHeroTop}>
                <View style={[styles.nowArtFrame, { borderColor: theme.accentBorder }]}>
                  <Image source={currentArtwork} style={styles.nowArt} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {isPlaying && <MusicEqualizer active={isFocused && appForeground} size="sm" color={theme.accentPrimary} />}
                    <Text style={[styles.nowEyebrow, { color: theme.accentPrimary }]}>
                      {listeningTogetherOn
                        ? 'SYNCED WITH PARTNER'
                        : isPlaying
                          ? 'NOW PLAYING · TAP TO EXPAND'
                          : 'READY IN MELODY'}
                    </Text>
                  </View>
                  <Text numberOfLines={1} style={[styles.nowTitle, { color: theme.textPrimary }]}>
                    {displayCurrentTrack.title}
                  </Text>
                  <Text numberOfLines={1} style={[styles.nowArtist, { color: theme.textSecondary }]}>
                    {displayCurrentTrack.artist} · {displayCurrentTrack.album}
                  </Text>
                </View>
              </View>

              <View style={styles.nowHeroBottom}>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    void stop();
                  }}
                  style={[styles.miniTransportBtn, { backgroundColor: theme.dangerTint }]}
                  accessibilityRole="button"
                  accessibilityLabel="Stop audio"
                >
                  <AppIcon name="stop" size={13} color={theme.dangerText} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    void previous();
                  }}
                  style={[styles.miniTransportBtn, { backgroundColor: theme.surfaceCard }]}
                  accessibilityRole="button"
                  accessibilityLabel="Previous song"
                >
                  <AppIcon name="skip-back" size={15} color={theme.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    void togglePlayPause();
                  }}
                  style={[styles.miniPlayBtn, { backgroundColor: theme.accentGradient[0] }]}
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color={theme.textOnAccent} />
                  ) : (
                    <AppIcon name={isPlaying ? 'pause' : 'play'} size={16} color={theme.textOnAccent} />
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    void next();
                  }}
                  style={[styles.miniTransportBtn, { backgroundColor: theme.surfaceCard }]}
                  accessibilityRole="button"
                  accessibilityLabel="Next song"
                >
                  <AppIcon name="skip-forward" size={15} color={theme.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    openFullPlayer({ showQueue: false });
                  }}
                  style={[styles.expandChipBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                >
                  <AppIcon name="maximize" size={13} color={theme.accentPrimary} />
                  <Text style={[styles.expandChipTxt, { color: theme.accentChipText }]}>Player</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.nowProgressWrap}>
                <MiniProgressHairline
                  durationFallbackSec={trackSources[currentTrackId]?.durationSec ?? currentTrack.expectedDurationSec}
                  visible
                  accentColor={theme.accentPrimary}
                />
              </View>
            </GlassView>
          </TouchableOpacity>

          {/* Featured Soundtrack & Special Artwork Shelf */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionTopRow}>
              <Text style={[styles.sectionHeading, { color: theme.textPrimary }]}>Curated Highlights</Text>
              <Text style={[styles.clearLinkTxt, { color: theme.accentPrimary }]}>{tracks.length} Bundled Offline</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRail}>
              {displayTracks
                .filter((t) =>
                  ['jvke_her', 'reflections', 'khat', 'heeriye', 'tera_ban_jaunga', 'aakhri_saans_ho', 'sab-tere', 'tum-se-hi'].includes(t.id),
                )
                .map((item) => {
                const art = BUNDLED_SOUNDTRACK_ASSETS[item.id].artworkAsset;
                const active = item.id === currentTrackId;
                return (
                  <TouchableOpacity
                    key={`feat-${item.id}`}
                    onPress={() => handleTrackPress(item.id)}
                    activeOpacity={0.86}
                    style={[
                      styles.featuredCard,
                      {
                        backgroundColor: active ? theme.accentSoftBg : theme.surfaceCard,
                        borderColor: active ? theme.accentPrimary : theme.borderSubtle,
                      },
                    ]}
                  >
                    <View style={styles.featuredArtWrap}>
                      <Image source={art} style={styles.featuredArt} />
                      <View style={[styles.featuredPlayBadge, { backgroundColor: theme.accentGradient[0] }]}>
                        <AppIcon
                          name={active && isPlaying ? 'pause' : 'play'}
                          size={12}
                          color={theme.textOnAccent}
                        />
                      </View>
                    </View>
                    <Text numberOfLines={1} style={[styles.featuredTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                    <Text numberOfLines={1} style={[styles.featuredArtist, { color: theme.textSecondary }]}>{item.artist}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Mood-Based Discovery Shelf */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionTopRow}>
              <Text style={[styles.sectionHeading, { color: theme.textPrimary }]}>Mood Playlists</Text>
              {selectedMood !== 'all' && (
                <TouchableOpacity onPress={() => setSelectedMood('all')} style={styles.clearLink}>
                  <Text style={[styles.clearLinkTxt, { color: theme.accentPrimary }]}>Reset Mood</Text>
                </TouchableOpacity>
              )}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRail}>
              {MOOD_CATEGORIES.map((mood) => {
                const active = selectedMood === mood.id;
                const count = getTracksForMood(mood.id, customMoods, availableIdSet).length;
                return (
                  <TouchableOpacity
                    key={mood.id}
                    onPress={() => handlePlayMoodCollection(mood.id)}
                    activeOpacity={0.85}
                    style={[
                      styles.moodCard,
                      {
                        backgroundColor: active ? `${mood.accent}24` : theme.surfaceCard,
                        borderColor: active ? mood.accent : theme.borderSubtle,
                      },
                    ]}
                  >
                    <View style={[styles.moodDot, { backgroundColor: mood.accent }]} />
                    <Text numberOfLines={1} style={[styles.moodTitle, { color: theme.textPrimary }]}>{mood.label}</Text>
                    <Text numberOfLines={1} style={[styles.moodSub, { color: theme.textMuted }]}>{mood.subtitle}</Text>
                    <Text style={[styles.moodCount, { color: theme.isLight ? theme.accentPrimary : mood.accent }]}>{count} songs</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Unified Search + Single-Height Filter Pills */}
          <View style={[styles.searchBar, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder }]}>
            <AppIcon name="search" size={15} color={theme.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search songs, artists, or albums…"
              placeholderTextColor={theme.placeholderText}
              style={[styles.searchInput, { color: theme.textPrimary }]}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <AppIcon name="x" size={15} color={theme.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <PillSegmentedTabs
            value={(selectedMood === 'all' ? collectionFilter : '') as CollectionFilter}
            onChange={(next) => {
              setSelectedMood('all');
              setCollectionFilter(next);
            }}
            palette={pillPalette}
            scrollable
            accessibilityLabel="Melody collection filters"
            items={[
              { id: 'all', label: 'All', count: tracks.length },
              { id: 'soundtrack', label: 'Soundtrack', count: OUR_SOUNDTRACK_TRACKS.length },
              { id: 'special', label: 'Special', count: SPECIAL_SONGS_TRACKS.length },
              { id: 'favorites', label: 'Favorites', count: favoriteTrackIds.length },
              { id: 'recent', label: 'Recent', count: recentlyPlayed.length },
            ]}
          />

          {/* Track Catalog List */}
          {visibleTracks.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: theme.surfaceCard }]}>
              <AppIcon name="music" size={24} color={theme.accentPrimary} />
              <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>No matching songs</Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>Try another search, mood, or mark favorite songs.</Text>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {visibleTracks.map((track) => {
                const src = trackSources[track.id];
                const unavailable = src ? !src.uri : false;
                const isCurrent = track.id === currentTrackId;
                return (
                  <MelodyTrackRow
                    key={track.id}
                    track={track}
                    displayIndex={track.order}
                    isCurrent={isCurrent}
                    isPlayingThis={isCurrent && isPlaying}
                    isLoadingThis={isCurrent && isLoading}
                    isUnavailable={unavailable}
                    isFavorite={isFavoriteTrack(track.id)}
                    isQueued={queuedIdSet.has(track.id)}
                    theme={theme}
                    onPress={handleTrackPress}
                    onToggleFavorite={toggleFavoriteTrack}
                    onEnqueue={handleEnqueueWithFeedback}
                  />
                );
              })}
            </View>
          )}

          {/* Clean Listen Together & Song Memory Section */}
          <MusicSyncCard
            isPaired={Boolean(privateSpace?.identity)}
            isSyncOn={listeningTogetherOn}
            isSyncing={syncingTogether}
            isPlaying={isPlaying}
            currentTrackId={currentTrackId}
            driftMs={syncDriftMs}
            partner={partnerListening}
            sharedPlaylist={sharedPlaylist}
            favoriteCount={favoriteTrackIds.length}
            onToggleSync={toggleListeningTogether}
            onJoinPartner={handleJoinPartnerTrack}
            onSyncPlaylist={syncOurSongs}
            onPlayPlaylistTrack={(id) => playTrack(id)}
          />

          {/* Our Playlist Studio (integrated into Aaru's Melody without a competing player) */}
          <View style={[styles.memoryBox, { gap: 10 }]}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.memoryHeading}>Our Playlist Studio</Text>
              <TouchableOpacity
                onPress={() => {
                  setEditingPlaylistId(null);
                  setPlaylistNameDraft('');
                  setPlaylistModalOpen(true);
                }}
                style={styles.clearLink}
              >
                <Text style={styles.clearLinkTxt}>+ New Playlist</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.statsMini}>
              Named mixes shared across Anup &amp; Arya. Local files are flagged honestly per phone until transferred.
            </Text>
            {customPlaylists.length === 0 ? (
              <TouchableOpacity
                onPress={() =>
                  void saveCustomPlaylist({
                    name: 'Our Late Night Favorites',
                    trackIds: favoriteTrackIds.length > 0 ? favoriteTrackIds : [currentTrackId],
                  })
                }
                style={[styles.filterPill, { alignSelf: 'flex-start', paddingHorizontal: 14 }]}
              >
                <Text style={styles.filterPillTxt}>Create Playlist from Favorites</Text>
              </TouchableOpacity>
            ) : (
              customPlaylists.map((pl) => (
                <View
                  key={pl.id}
                  style={{
                    padding: 12,
                    borderRadius: 14,
                    backgroundColor: 'rgba(255,255,255,0.04)',
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.1)',
                    gap: 8,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: '#FFF8F4', fontSize: 14, fontWeight: '800', flex: 1 }} numberOfLines={1}>
                      {pl.name} ({pl.trackIds.length})
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingPlaylistId(pl.id);
                        setPlaylistNameDraft(pl.name);
                        setPlaylistModalOpen(true);
                      }}
                    >
                      <Text style={{ color: '#F5D28A', fontSize: 11.5, fontWeight: '800' }}>Rename</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => void handleAddLocalSongToPlaylist(pl)}>
                      <Text style={{ color: '#7DD3FC', fontSize: 11.5, fontWeight: '800' }}>+ Local</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        void saveCustomPlaylist({
                          id: pl.id,
                          name: pl.name,
                          trackIds: Array.from(new Set([...pl.trackIds, currentTrackId])),
                          localRefs: pl.localRefs,
                        })
                      }
                    >
                      <Text style={{ color: '#5EEAD4', fontSize: 11.5, fontWeight: '800' }}>+ Current</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        Alert.alert('Delete Playlist?', pl.name, [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Delete', style: 'destructive', onPress: () => void deleteCustomPlaylist(pl.id) },
                        ])
                      }
                    >
                      <Text style={{ color: '#FCA5A5', fontSize: 11.5, fontWeight: '700' }}>Del</Text>
                    </TouchableOpacity>
                  </View>

                  {pl.trackIds.map((tid, idx) => {
                    const catalogTrack = tracks.find((t) => t.id === tid);
                    const localRef = pl.localRefs.find((r) => r.id === tid);
                    const avail = resolvePlaylistTrackAvailability({
                      trackId: tid,
                      catalogTrackIds: catalogIdSet,
                      localRefs: pl.localRefs,
                      currentDeviceId: myDeviceId,
                    });
                    const titleLabel = catalogTrack?.title ?? localRef?.title ?? tid;
                    const isLocalActive = localPlayingId === tid;
                    return (
                      <View
                        key={`${pl.id}-${tid}-${idx}`}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 }}
                      >
                        <TouchableOpacity
                          onPress={() => handlePlayCustomEntry(pl, tid)}
                          style={{ flex: 1 }}
                        >
                          <Text style={{ color: avail.status === 'available' ? '#FFF4FA' : '#C9A2C2', fontSize: 12.5, fontWeight: '700' }} numberOfLines={1}>
                            {isLocalActive ? '⏸ ' : '▶ '}
                            {titleLabel}
                          </Text>
                          {avail.status === 'partner_local_only' ? (
                            <Text style={{ color: '#F59E0B', fontSize: 10.5 }}>
                              Local audio on partner phone only
                            </Text>
                          ) : null}
                        </TouchableOpacity>
                        {idx > 0 ? (
                          <TouchableOpacity
                            onPress={() =>
                              void saveCustomPlaylist({
                                id: pl.id,
                                name: pl.name,
                                trackIds: moveTrackInPlaylist(pl.trackIds, idx, idx - 1),
                                localRefs: pl.localRefs,
                              })
                            }
                          >
                            <Text style={{ color: '#D8B7D1', fontSize: 12, paddingHorizontal: 4 }}>↑</Text>
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity
                          onPress={() =>
                            void saveCustomPlaylist({
                              id: pl.id,
                              name: pl.name,
                              trackIds: pl.trackIds.filter((x) => x !== tid),
                              localRefs: pl.localRefs,
                            })
                          }
                        >
                          <Text style={{ color: '#FCA5A5', fontSize: 12, paddingHorizontal: 4 }}>×</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              ))
            )}
          </View>

          <View style={styles.memoryBox}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.memoryHeading}>Note for &quot;{displayCurrentTrack.title}&quot;</Text>
              <TouchableOpacity
                onPress={() => {
                  setEditTitle(displayCurrentTrack.title);
                  setEditArtist(displayCurrentTrack.artist);
                  setEditAlbum(displayCurrentTrack.album);
                  setEditNote(displayCurrentTrack.dedicatedNote);
                  setInfoModalOpen(true);
                }}
                style={styles.clearLink}
              >
                <Text style={styles.clearLinkTxt}>Edit Track Info</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.statsMini}>
              {Math.floor(listeningStats.totalListeningSec / 60)}m listened together · {SOUNDTRACK_TRACKS.length} total songs
            </Text>
            <View style={styles.memoryInputRow}>
              <TextInput
                value={memoryDraft}
                onChangeText={setMemoryDraft}
                placeholder="Write a quiet memory tied to this song…"
                placeholderTextColor="rgba(220,184,210,0.45)"
                style={styles.memoryInput}
              />
              <TouchableOpacity onPress={handleSaveMemory} style={styles.memorySaveBtn}>
                <Text style={styles.memorySaveTxt}>{memorySavedToast ? 'Saved' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        <Modal
          visible={infoModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setInfoModalOpen(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1, backgroundColor: 'rgba(8,2,16,0.82)', justifyContent: 'center', padding: 18 }}
          >
            <View style={[styles.memoryBox, { backgroundColor: '#19062C', borderColor: 'rgba(245,210,138,0.45)' }]}>
              <View style={styles.sectionTopRow}>
                <Text style={styles.sectionHeading}>Track Details</Text>
                <TouchableOpacity onPress={() => setInfoModalOpen(false)} style={styles.clearLink}>
                  <Text style={styles.clearLinkTxt}>Close</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                value={editTitle}
                onChangeText={setEditTitle}
                placeholder="Song title"
                placeholderTextColor="rgba(220,184,210,0.45)"
                style={styles.memoryInput}
              />
              <TextInput
                value={editArtist}
                onChangeText={setEditArtist}
                placeholder="Artist"
                placeholderTextColor="rgba(220,184,210,0.45)"
                style={styles.memoryInput}
              />
              <TextInput
                value={editAlbum}
                onChangeText={setEditAlbum}
                placeholder="Album"
                placeholderTextColor="rgba(220,184,210,0.45)"
                style={styles.memoryInput}
              />
              <TextInput
                value={editNote}
                onChangeText={setEditNote}
                placeholder="Personal dedication note"
                placeholderTextColor="rgba(220,184,210,0.45)"
                style={styles.memoryInput}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  onPress={() => {
                    void saveTrackMetadataOverride(currentTrackId, null);
                    setInfoModalOpen(false);
                  }}
                  style={[styles.filterPill, { flex: 1 }]}
                >
                  <Text style={styles.filterPillTxt}>Reset Default</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    void saveTrackMetadataOverride(currentTrackId, {
                      title: editTitle,
                      artist: editArtist,
                      album: editAlbum,
                      dedicatedNote: editNote,
                    });
                    setInfoModalOpen(false);
                  }}
                  style={[styles.memorySaveBtn, { flex: 1 }]}
                >
                  <Text style={styles.memorySaveTxt}>Save Info</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        <Modal
          visible={playlistModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setPlaylistModalOpen(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1, backgroundColor: 'rgba(8,2,16,0.82)', justifyContent: 'center', padding: 18 }}
          >
            <View style={[styles.memoryBox, { backgroundColor: '#19062C', borderColor: 'rgba(245,210,138,0.45)', gap: 10 }]}>
              <Text style={styles.sectionHeading}>
                {editingPlaylistId ? 'Rename Shared Playlist' : 'New Shared Playlist'}
              </Text>
              <TextInput
                value={playlistNameDraft}
                onChangeText={setPlaylistNameDraft}
                placeholder="Playlist title (e.g. Moonlight Drive)"
                placeholderTextColor="rgba(220,184,210,0.45)"
                style={styles.memoryInput}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity onPress={() => setPlaylistModalOpen(false)} style={[styles.filterPill, { flex: 1 }]}>
                  <Text style={styles.filterPillTxt}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const existingPl = editingPlaylistId ? customPlaylists.find((p) => p.id === editingPlaylistId) : undefined;
                    void saveCustomPlaylist({
                      id: editingPlaylistId ?? undefined,
                      name: playlistNameDraft.trim() || 'Our Custom Mix',
                      trackIds: existingPl?.trackIds ?? (favoriteTrackIds.length > 0 ? favoriteTrackIds : [currentTrackId]),
                      localRefs: existingPl?.localRefs,
                    });
                    setPlaylistModalOpen(false);
                  }}
                  style={[styles.memorySaveBtn, { flex: 1, height: 38 }]}
                >
                  <Text style={styles.memorySaveTxt}>Save Playlist</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    </TabScene>
  );
}

export default function AarusMelodyScreen() {
  return (
    <PrivateContentGate sectionLabel="Aaru's Melody">
      <AarusMelodyScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, gap: 14 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  eyebrow: { color: '#F5D28A', fontSize: 10.5, fontWeight: '800', letterSpacing: 1.4 },
  screenTitle: { color: '#FFF5FA', fontSize: 30, fontWeight: '900', fontFamily: SERIF },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnPrimary: {
    backgroundColor: '#C026D3',
    borderColor: 'rgba(255,255,255,0.28)',
  },
  fullPlayerPillBtn: {
    height: 40,
    paddingHorizontal: 13,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fullPlayerPillTxt: {
    fontSize: 12,
    fontWeight: '800',
  },
  queueToastBanner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  queueToastTxt: {
    fontSize: 12,
    fontWeight: '800',
  },
  trackIndexCol: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackIndexNum: {
    fontSize: 12,
    fontWeight: '800',
  },
  queueDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FF2D95',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  queueDotTxt: { color: '#FFF', fontSize: 9.5, fontWeight: '900' },
  nowSpinningCard: {
    gap: 10,
    paddingTop: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 136, 198, 0.36)',
    overflow: 'hidden',
  },
  nowHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  nowHeroBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  nowArtFrame: {
    padding: 2,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  nowArt: { width: 58, height: 58, borderRadius: 13 },
  expandChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  expandChipTxt: { color: '#FFF4FA', fontSize: 11.5, fontWeight: '800' },
  nowProgressWrap: { marginHorizontal: -14, marginTop: 2 },
  featuredCard: {
    width: 136,
    padding: 10,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    gap: 6,
  },
  featuredArtWrap: {
    width: '100%',
    height: 114,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  featuredArt: { width: '100%', height: '100%' },
  featuredPlayBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(214, 36, 130, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredTitle: { color: '#FFF6FA', fontSize: 13, fontWeight: '800' },
  featuredArtist: { color: '#D4B2C9', fontSize: 11 },
  nowEyebrow: { color: '#F5D28A', fontSize: 9.5, fontWeight: '800', letterSpacing: 1 },
  nowTitle: { color: '#FFF8FB', fontSize: 15.5, fontWeight: '800', fontFamily: SERIF },
  nowArtist: { color: '#DFB6D0', fontSize: 12 },
  nowControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniTransportBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPlayBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FF2D95',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionBlock: { gap: 8 },
  sectionTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionHeading: { color: '#FFF4FA', fontSize: 16, fontWeight: '800', fontFamily: SERIF },
  clearLink: { paddingVertical: 4, paddingHorizontal: 8 },
  clearLinkTxt: { color: '#F5D28A', fontSize: 12, fontWeight: '700' },
  moodRail: { gap: 10 },
  moodCard: {
    width: 142,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    gap: 4,
  },
  moodDot: { width: 8, height: 8, borderRadius: 4 },
  moodTitle: { color: '#FFF5FA', fontSize: 13.5, fontWeight: '800' },
  moodSub: { color: '#C9A4BC', fontSize: 11 },
  moodCount: { fontSize: 10.5, fontWeight: '800', marginTop: 2 },
  searchBar: {
    height: 42,
    borderRadius: 14,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, color: '#FFF5FA', fontSize: 13.5 },
  filterRail: { gap: 8 },
  filterPill: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: 'rgba(245,210,138,0.22)',
    borderColor: '#F5D28A',
  },
  filterPillTxt: { color: '#D4B6CA', fontSize: 12, fontWeight: '700' },
  filterPillTxtActive: { color: '#FFF7ED', fontWeight: '800' },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(32, 8, 46, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  trackRowActive: {
    backgroundColor: 'rgba(92, 16, 72, 0.85)',
    borderColor: 'rgba(245,210,138,0.55)',
  },
  trackThumbBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  trackThumb: { width: '100%', height: '100%' },
  thumbPlayingMask: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(13,0,24,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbOrderTag: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 6,
    paddingHorizontal: 3,
    backgroundColor: 'rgba(13,0,24,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbOrderTxt: { color: '#F5D28A', fontSize: 9.5, fontWeight: '800' },
  trackMeta: { flex: 1, gap: 2 },
  trackTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trackTitle: { color: '#FFF5FA', fontSize: 14, fontWeight: '800', flexShrink: 1 },
  trackTitleActive: { color: '#FDE68A' },
  badgePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(245,210,138,0.2)',
  },
  badgeTxt: { color: '#F5D28A', fontSize: 9, fontWeight: '900' },
  trackArtist: { color: '#D4B2C9', fontSize: 12 },
  trackSub: { color: '#A5839C', fontSize: 11 },
  trackActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionSqBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionSqFav: { backgroundColor: 'rgba(255,95,165,0.18)' },
  actionSqTxt: { color: '#F5D28A', fontSize: 11, fontWeight: '800' },
  actionPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,45,149,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPlayBtnActive: { backgroundColor: '#FF2D95' },
  emptyCard: {
    padding: 24,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { color: '#FFF5FA', fontSize: 15, fontWeight: '800' },
  emptySub: { color: '#C4A6BA', fontSize: 12, textAlign: 'center' },
  memoryBox: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.2)',
    gap: 8,
  },
  memoryHeading: { color: '#FFF4FA', fontSize: 13.5, fontWeight: '800' },
  statsMini: { color: '#F5D28A', fontSize: 11, fontWeight: '700' },
  memoryInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  memoryInput: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(13,0,24,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    color: '#FFF5FA',
    fontSize: 13,
  },
  memorySaveBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#C026D3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memorySaveTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
});
