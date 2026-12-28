import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import { formatAudioTime, type SoundtrackTrackMetadata, type TrackId } from '@/services/audio/soundtrackCatalog';
import { formatSyncHealthLabel, LISTEN_DRIFT_HARD_SEEK_MS } from '@/services/audio/sharedMusicModel';

export interface MusicSyncPartnerInfo {
  senderName: string;
  track: SoundtrackTrackMetadata;
  playing: boolean;
  estimatedPos: number;
  stale: boolean;
}

interface MusicSyncCardProps {
  isPaired: boolean;
  isSyncOn: boolean;
  isSyncing: boolean;
  isPlaying: boolean;
  currentTrackId: TrackId;
  driftMs?: number | null;
  partner: MusicSyncPartnerInfo | null;
  sharedPlaylist: SoundtrackTrackMetadata[];
  favoriteCount: number;
  onToggleSync: () => Promise<void> | void;
  onJoinPartner: () => Promise<void> | void;
  onSyncPlaylist: () => Promise<void>;
  onPlayPlaylistTrack: (trackId: TrackId) => Promise<void> | void;
}

/**
 * Clean, minimal Listen Together card.
 * One primary toggle, one clear status line, optional live partner bar,
 * and a collapsible shared playlist row so it never feels crowded or confusing.
 */
export const MusicSyncCard = React.memo(function MusicSyncCard({
  isPaired,
  isSyncOn,
  isSyncing,
  isPlaying,
  currentTrackId,
  driftMs = null,
  partner,
  sharedPlaylist,
  favoriteCount,
  onToggleSync,
  onJoinPartner,
  onSyncPlaylist,
  onPlayPlaylistTrack,
}: MusicSyncCardProps) {
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [playlistToast, setPlaylistToast] = useState<string | null>(null);

  const showPartner = Boolean(isPaired && partner && !partner.stale);
  const withinDriftTolerance = driftMs === null || Math.abs(driftMs) <= LISTEN_DRIFT_HARD_SEEK_MS;
  const alreadySyncedWithPartner = Boolean(
    showPartner &&
      isSyncOn &&
      withinDriftTolerance &&
      partner?.track.id === currentTrackId &&
      partner?.playing === isPlaying,
  );

  const syncHealth = formatSyncHealthLabel({
    isSyncOn,
    isSyncing,
    hasPartner: showPartner,
    driftMs,
  });
  const statusText = !isPaired
    ? 'Pair phones in Chat to listen together'
    : isSyncing
      ? 'Connecting both phones…'
      : isSyncOn
        ? `${syncHealth}${showPartner ? ' · Live pair sync' : ''}`
        : 'Tap Sync On to listen together';

  const handleSyncPlaylist = async () => {
    if (savingPlaylist) return;
    setSavingPlaylist(true);
    setPlaylistToast(null);
    try {
      await onSyncPlaylist();
      setPlaylistToast(
        favoriteCount === 0
          ? 'Heart songs first to share them'
          : `Shared ${favoriteCount} favorite${favoriteCount === 1 ? '' : 's'}`,
      );
      setTimeout(() => setPlaylistToast(null), 2600);
    } catch {
      setPlaylistToast('Could not sync playlist');
      setTimeout(() => setPlaylistToast(null), 2600);
    } finally {
      setSavingPlaylist(false);
    }
  };

  return (
    <GlassView
      radius={22}
      tintColor={isSyncOn ? 'rgba(18, 66, 62, 0.34)' : 'rgba(48, 12, 58, 0.30)'}
      style={[styles.card, isSyncOn && styles.cardActive]}
    >
      <LinearGradient
        colors={
          isSyncOn
            ? ['rgba(20, 78, 72, 0.45)', 'rgba(24, 10, 44, 0.84)']
            : ['rgba(74, 18, 76, 0.48)', 'rgba(22, 6, 36, 0.84)']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Row 1: Title + Single Primary Toggle */}
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <View style={styles.titleLine}>
            <View
              style={[
                styles.statusDot,
                isSyncOn ? styles.statusDotOn : isPaired ? styles.statusDotIdle : styles.statusDotOff,
              ]}
            />
            <Text style={styles.title}>Listen Together</Text>
          </View>
          <Text style={styles.subtitle} numberOfLines={1}>
            {statusText}
          </Text>
        </View>

        {isPaired ? (
          <TouchableOpacity
            onPress={() => void onToggleSync()}
            disabled={isSyncing}
            activeOpacity={0.82}
            style={[
              styles.syncToggle,
              isSyncOn ? styles.syncToggleOn : styles.syncToggleOff,
            ]}
            accessibilityRole="switch"
            accessibilityState={{ checked: isSyncOn }}
            accessibilityLabel={isSyncOn ? 'Turn off music sync' : 'Turn on music sync'}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <AppIcon
                  name={isSyncOn ? 'check' : 'music'}
                  size={13}
                  color={isSyncOn ? '#052E2B' : '#FFF4FA'}
                />
                <Text
                  style={[
                    styles.syncToggleText,
                    isSyncOn && styles.syncToggleTextOn,
                  ]}
                >
                  {isSyncOn ? 'Sync On' : 'Sync'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Row 2: Partner Live Bar (only shown when partner is actually active) */}
      {showPartner && partner ? (
        <View style={styles.partnerRow}>
          <View style={styles.partnerMeta}>
            <Text style={styles.partnerTrack} numberOfLines={1}>
              {partner.senderName} · {partner.track.title}
            </Text>
            <Text style={styles.partnerSub} numberOfLines={1}>
              {partner.playing ? 'Playing' : 'Paused'} · {formatAudioTime(partner.estimatedPos)}
            </Text>
          </View>

          {alreadySyncedWithPartner ? (
            <View style={styles.syncedPill}>
              <Text style={styles.syncedPillText}>Synced</Text>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => void onJoinPartner()}
              activeOpacity={0.82}
              style={styles.joinBtn}
              accessibilityRole="button"
              accessibilityLabel={`Join ${partner.senderName} playing ${partner.track.title}`}
            >
              <Text style={styles.joinBtnText}>Join</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {/* Row 3: Compact Shared Playlist Bar (collapsed by default) */}
      {isPaired ? (
        <View style={styles.playlistWrap}>
          <View style={styles.playlistHeader}>
            <TouchableOpacity
              onPress={() => setPlaylistOpen((open) => !open)}
              activeOpacity={0.78}
              style={styles.playlistToggleArea}
              accessibilityRole="button"
              accessibilityLabel="Toggle shared playlist"
            >
              <Ionicons
                name={playlistOpen ? 'chevron-up' : 'chevron-down'}
                size={15}
                color="#E9BFE0"
              />
              <Text style={styles.playlistTitle} numberOfLines={1}>
                Shared Playlist · {sharedPlaylist.length}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void handleSyncPlaylist()}
              disabled={savingPlaylist}
              activeOpacity={0.82}
              style={styles.shareBtn}
              accessibilityRole="button"
              accessibilityLabel="Sync favorite songs to shared playlist"
            >
              {savingPlaylist ? (
                <ActivityIndicator size="small" color="#FFE5F4" />
              ) : (
                <Text style={styles.shareBtnText}>Update</Text>
              )}
            </TouchableOpacity>
          </View>

          {playlistToast ? (
            <Text style={styles.toastText}>{playlistToast}</Text>
          ) : null}

          {playlistOpen ? (
            sharedPlaylist.length === 0 ? (
              <Text style={styles.emptyText}>
                Tap the heart on songs, then tap Update to share them.
              </Text>
            ) : (
              <View style={styles.trackList}>
                {sharedPlaylist.slice(0, 8).map((track) => {
                  const isCurrent = track.id === currentTrackId;
                  return (
                    <TouchableOpacity
                      key={track.id}
                      onPress={() => void onPlayPlaylistTrack(track.id)}
                      activeOpacity={0.78}
                      style={[styles.trackRow, isCurrent && styles.trackRowActive]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[styles.trackTitle, isCurrent && styles.trackTitleActive]}
                      >
                        {track.title}
                      </Text>
                      <AppIcon
                        name={isCurrent && isPlaying ? 'pause' : 'play'}
                        size={13}
                        color={isCurrent ? '#5EEAD4' : '#F49AC6'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            )
          ) : null}
        </View>
      ) : null}
    </GlassView>
  );
});

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 198, 228, 0.18)',
  },
  cardActive: {
    borderColor: 'rgba(94, 234, 212, 0.45)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusDotOn: {
    backgroundColor: '#5EEAD4',
  },
  statusDotIdle: {
    backgroundColor: '#F59CC9',
  },
  statusDotOff: {
    backgroundColor: '#8B7090',
  },
  title: {
    color: '#FFF8FB',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  subtitle: {
    color: '#D8B7D1',
    fontSize: 12,
  },
  syncToggle: {
    minWidth: 92,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  syncToggleOff: {
    backgroundColor: '#D92D8A',
  },
  syncToggleOn: {
    backgroundColor: '#5EEAD4',
  },
  syncToggleText: {
    color: '#FFF8FB',
    fontSize: 12.5,
    fontWeight: '800',
  },
  syncToggleTextOn: {
    color: '#052E2B',
  },
  partnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  partnerMeta: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  partnerTrack: {
    color: '#FFF4F9',
    fontSize: 13,
    fontWeight: '700',
  },
  partnerSub: {
    color: '#DFB6D6',
    fontSize: 11.5,
  },
  joinBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 92, 168, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 210, 0.55)',
  },
  joinBtnText: {
    color: '#FFF4FA',
    fontSize: 12,
    fontWeight: '700',
  },
  syncedPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(94, 234, 212, 0.16)',
  },
  syncedPillText: {
    color: '#5EEAD4',
    fontSize: 11.5,
    fontWeight: '700',
  },
  playlistWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    paddingTop: 10,
    gap: 8,
  },
  playlistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  playlistToggleArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  playlistTitle: {
    color: '#F5D6EA',
    fontSize: 12.5,
    fontWeight: '700',
  },
  shareBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    minWidth: 64,
    alignItems: 'center',
  },
  shareBtnText: {
    color: '#FFE5F4',
    fontSize: 11.5,
    fontWeight: '700',
  },
  toastText: {
    color: '#5EEAD4',
    fontSize: 11.5,
    fontWeight: '600',
  },
  emptyText: {
    color: '#C9A2C2',
    fontSize: 11.5,
    lineHeight: 16,
  },
  trackList: {
    gap: 4,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  trackRowActive: {
    backgroundColor: 'rgba(94, 234, 212, 0.12)',
  },
  trackTitle: {
    color: '#FFEBF6',
    fontSize: 12.5,
    fontWeight: '500',
    flex: 1,
  },
  trackTitleActive: {
    color: '#5EEAD4',
    fontWeight: '700',
  },
});
