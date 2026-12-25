import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import TabScene, { useScreenFocused } from '@/components/TabScene';
import { MusicEqualizer } from '@/components/audio/MusicEqualizer';
import { MusicSyncCard } from '@/components/audio/MusicSyncCard';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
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
  pickPartnerPlayback,
} from '@/services/audio/sharedMusicModel';
import {
  OUR_SOUNDTRACK_TRACKS,
  SPECIAL_SONGS_TRACKS,
  formatAudioTime,
  type SoundtrackTrackMetadata,
  type TrackId,
} from '@/services/audio/soundtrackCatalog';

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
  onPress: (trackId: TrackId) => void;
  onToggleFavorite: (trackId: TrackId) => void;
  onEnqueue: (trackId: TrackId) => void;
}) {
  const artwork = BUNDLED_SOUNDTRACK_ASSETS[track.id].artworkAsset;

  return (
    <TouchableOpacity
      onPress={() => onPress(track.id)}
      activeOpacity={0.84}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} by ${track.artist}`}
      style={[styles.trackRow, isCurrent && styles.trackRowActive]}
    >
      <View style={styles.trackThumbBox}>
        <Image source={artwork} style={styles.trackThumb} />
        {isPlayingThis ? (
          <View style={styles.thumbPlayingMask}>
            <MusicEqualizer active size="sm" color="#F5D28A" />
          </View>
        ) : (
          <View style={styles.thumbOrderTag}>
            <Text style={styles.thumbOrderTxt}>{displayIndex}</Text>
          </View>
        )}
      </View>

      <View style={styles.trackMeta}>
        <View style={styles.trackTitleLine}>
          <Text numberOfLines={1} style={[styles.trackTitle, isCurrent && styles.trackTitleActive]}>
            {track.title}
          </Text>
          {track.isOriginalHomeSong && (
            <View style={styles.badgePill}>
              <Text style={styles.badgeTxt}>HOME</Text>
            </View>
          )}
          {track.isFeaturedSpecial && (
            <View style={styles.badgePill}>
              <Text style={styles.badgeTxt}>SPECIAL</Text>
            </View>
          )}
        </View>
        <Text numberOfLines={1} style={styles.trackArtist}>
          {track.artist}
        </Text>
        <Text numberOfLines={1} style={styles.trackSub}>
          {track.sectionLabel} · {isUnavailable ? 'Unavailable' : formatAudioTime(track.expectedDurationSec)}
        </Text>
      </View>

      <View style={styles.trackActions}>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation();
            onEnqueue(track.id);
          }}
          style={styles.actionSqBtn}
          accessibilityRole="button"
          accessibilityLabel={`Add ${track.title} to queue`}
        >
          <Text style={styles.actionSqTxt}>+Q</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation();
            onToggleFavorite(track.id);
          }}
          style={[styles.actionSqBtn, isFavorite && styles.actionSqFav]}
          accessibilityRole="button"
          accessibilityLabel={`Favorite ${track.title}`}
        >
          <AppIcon
            name={isFavorite ? 'heart-filled' : 'heart'}
            size={14}
            color={isFavorite ? '#FF5FA5' : '#D9A7C7'}
          />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation();
            onPress(track.id);
          }}
          style={[styles.actionPlayBtn, isPlayingThis && styles.actionPlayBtnActive]}
          accessibilityRole="button"
          accessibilityLabel={isPlayingThis ? `Pause ${track.title}` : `Play ${track.title}`}
        >
          {isLoadingThis ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <AppIcon name={isPlayingThis ? 'pause' : 'play'} size={14} color="#FFFFFF" />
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
export default function AarusMelodyScreen() {
  const insets = useSafeAreaInsets();
  const isFocused = useScreenFocused();
  const { appForeground } = useAdaptivePerformance();
  const privateSpace = useOptionalPrivateSpace();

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
    next,
    previous,
    openFullPlayer,
    listeningTogetherOn,
    syncingTogether,
    listenTogetherPartner,
    toggleListeningTogether,
  } = useMusicPlayer();

  const [collectionFilter, setCollectionFilter] = useState<CollectionFilter>('all');
  const [selectedMood, setSelectedMood] = useState<MoodCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [customMoods, setCustomMoods] = useState<CustomMoodTagMap>({});
  const [memoryDraft, setMemoryDraft] = useState('');
  const [memorySavedToast, setMemorySavedToast] = useState(false);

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
      const track = OUR_SOUNDTRACK_TRACKS.find((t) => t.id === persisted.trackId);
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
    let base: readonly SoundtrackTrackMetadata[] = tracks;
    if (selectedMood !== 'all') {
      base = getTracksForMood(selectedMood, customMoods, availableIdSet);
    } else if (collectionFilter === 'soundtrack') {
      base = OUR_SOUNDTRACK_TRACKS;
    } else if (collectionFilter === 'special') {
      base = SPECIAL_SONGS_TRACKS;
    } else if (collectionFilter === 'favorites') {
      const favSet = new Set(favoriteTrackIds);
      base = tracks.filter((t) => favSet.has(t.id));
    } else if (collectionFilter === 'recent') {
      const byId = new Map(tracks.map((t) => [t.id, t] as const));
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
  }, [availableIdSet, collectionFilter, customMoods, favoriteTrackIds, recentlyPlayed, searchQuery, selectedMood, tracks]);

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
        <ScrollView
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(insets.top, 10) + 8,
              paddingBottom: Math.max(insets.bottom, 14) + 104,
            },
          ]}
        >
          {/* Editorial Melody Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>OUR MUSIC LIBRARY · {tracks.length} SONGS</Text>
              <Text style={styles.screenTitle}>Melody</Text>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => openFullPlayer({ showQueue: true })}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel="Open queue"
              >
                <AppIcon name="list" size={17} color="#F5D28A" />
                {upNextQueue.length > 0 && (
                  <View style={styles.queueDot}>
                    <Text style={styles.queueDotTxt}>{upNextQueue.length}</Text>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => openFullPlayer({ showQueue: false })}
                style={[styles.iconBtn, styles.iconBtnPrimary]}
                accessibilityRole="button"
                accessibilityLabel="Open dedicated Music Player"
              >
                <AppIcon name="maximize" size={17} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Compact Now Spinning Player Bridge Card */}
          <TouchableOpacity
            onPress={() => openFullPlayer({ showQueue: false })}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel="Open full screen music player"
          >
            <GlassView radius={22} tintColor="rgba(76, 14, 72, 0.42)" style={styles.nowSpinningCard}>
              <LinearGradient
                colors={['rgba(104, 18, 76, 0.65)', 'rgba(32, 6, 44, 0.92)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <Image source={currentArtwork} style={styles.nowArt} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {isPlaying && <MusicEqualizer active={isFocused && appForeground} size="sm" color="#F5D28A" />}
                  <Text style={styles.nowEyebrow}>
                    {listeningTogetherOn ? 'SYNCED WITH PARTNER' : isPlaying ? 'NOW PLAYING' : 'TAP FOR FULL PLAYER'}
                  </Text>
                </View>
                <Text numberOfLines={1} style={styles.nowTitle}>{currentTrack.title}</Text>
                <Text numberOfLines={1} style={styles.nowArtist}>{currentTrack.artist}</Text>
              </View>
              <View style={styles.nowControls}>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    void previous();
                  }}
                  style={styles.miniTransportBtn}
                >
                  <AppIcon name="skip-back" size={15} color="#FDE68A" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    void togglePlayPause();
                  }}
                  style={styles.miniPlayBtn}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <AppIcon name={isPlaying ? 'pause' : 'play'} size={16} color="#FFFFFF" />
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    void next();
                  }}
                  style={styles.miniTransportBtn}
                >
                  <AppIcon name="skip-forward" size={15} color="#FDE68A" />
                </TouchableOpacity>
              </View>
            </GlassView>
          </TouchableOpacity>

          {/* Mood-Based Discovery Shelf */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.sectionHeading}>Mood Playlists</Text>
              {selectedMood !== 'all' && (
                <TouchableOpacity onPress={() => setSelectedMood('all')} style={styles.clearLink}>
                  <Text style={styles.clearLinkTxt}>Reset Mood</Text>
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
                      active && { borderColor: mood.accent, backgroundColor: `${mood.accent}24` },
                    ]}
                  >
                    <View style={[styles.moodDot, { backgroundColor: mood.accent }]} />
                    <Text numberOfLines={1} style={styles.moodTitle}>{mood.label}</Text>
                    <Text numberOfLines={1} style={styles.moodSub}>{mood.subtitle}</Text>
                    <Text style={[styles.moodCount, { color: mood.accent }]}>{count} songs</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Unified Search + Single-Height Filter Pills */}
          <View style={styles.searchBar}>
            <AppIcon name="search" size={15} color="#D4A4C6" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search songs, artists, or albums…"
              placeholderTextColor="rgba(220, 184, 210, 0.5)"
              style={styles.searchInput}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <AppIcon name="x" size={15} color="#D4A4C6" />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRail}>
            {(
              [
                { id: 'all', label: `All (${tracks.length})` },
                { id: 'soundtrack', label: `Soundtrack (${OUR_SOUNDTRACK_TRACKS.length})` },
                { id: 'special', label: `Special (${SPECIAL_SONGS_TRACKS.length})` },
                { id: 'favorites', label: `Favorites (${favoriteTrackIds.length})` },
                { id: 'recent', label: `Recent (${recentlyPlayed.length})` },
              ] as const
            ).map((chip) => {
              const active = selectedMood === 'all' && collectionFilter === chip.id;
              return (
                <TouchableOpacity
                  key={chip.id}
                  onPress={() => {
                    setSelectedMood('all');
                    setCollectionFilter(chip.id);
                  }}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillTxt, active && styles.filterPillTxtActive]}>
                    {chip.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Track Catalog List */}
          {visibleTracks.length === 0 ? (
            <View style={styles.emptyCard}>
              <AppIcon name="music" size={24} color="#F5D28A" />
              <Text style={styles.emptyTitle}>No matching songs</Text>
              <Text style={styles.emptySub}>Try another search, mood, or mark favorite songs.</Text>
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
                    onPress={handleTrackPress}
                    onToggleFavorite={toggleFavoriteTrack}
                    onEnqueue={enqueueTrack}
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
            partner={partnerListening}
            sharedPlaylist={sharedPlaylist}
            favoriteCount={favoriteTrackIds.length}
            onToggleSync={toggleListeningTogether}
            onJoinPartner={handleJoinPartnerTrack}
            onSyncPlaylist={syncOurSongs}
            onPlayPlaylistTrack={(id) => playTrack(id)}
          />

          <View style={styles.memoryBox}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.memoryHeading}>Note for &quot;{currentTrack.title}&quot;</Text>
              <Text style={styles.statsMini}>
                {Math.floor(listeningStats.totalListeningSec / 60)}m listened together
              </Text>
            </View>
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
      </View>
    </TabScene>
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.34)',
    overflow: 'hidden',
  },
  nowArt: { width: 52, height: 52, borderRadius: 14 },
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
    ...StyleSheet.absoluteFillObject,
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
