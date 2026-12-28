import React, { useCallback, useMemo, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useProfilePhoto } from '@/services/profile/profilePhotoStore';
import {
  createEmptyArcadeStats,
  getOverallTotals,
  loadArcadeStats,
  type ArcadeGameId,
  type ArcadeStatsSnapshot,
} from '@/services/games/gameStatsStore';
import {
  computeTournamentStandings,
  computeTournamentTrophies,
  loadTournaments,
  type TournamentRecord,
} from '@/services/tournaments/tournamentEngine';
import {
  computePlayerProgress,
  createDefaultCollectionState,
  loadCollectionState,
  resolveFrame,
  type CollectionState,
} from '@/services/collection/collectionCatalog';
import { DataBackupModal } from '@/components/backup/DataBackupModal';
import { SanctuaryTrustAndVaultModal } from '@/components/messenger/SanctuaryTrustAndVaultModal';
import { CoupleAvatarSeal } from '@/components/privacy/CoupleAvatarSeal';
import { DailyChallengeCard } from '@/components/games/DailyChallengeCard';
import { useAppThemeMode } from '@/context/ThemePreferenceContext';
import { useSanctuaryPrefs } from '@/services/privacy/SanctuaryVaultAndPrefs';
import {
  resolveAccentDef,
  resolveAvatarDef,
  resolveBackdropDef,
} from '@/services/privacy/sanctuaryPrefsModel';
import { getUtcDailyKey } from '@/services/tournaments/tournamentEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const GAME_LABELS: Array<{
  id: ArcadeGameId;
  label: string;
  route: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
}> = [
  { id: 'carrom', label: 'Carrom', route: '/carrom', icon: 'disc-outline', accent: '#FACC15' },
  { id: 'airhockey', label: 'Air Hockey', route: '/airhockey', icon: 'flash-outline', accent: '#38BDF8' },
  { id: 'chess', label: 'Chess', route: '/chess', icon: 'shield-outline', accent: '#FDE68A' },
  { id: 'ludo', label: 'Ludo', route: '/ludo', icon: 'apps-outline', accent: '#4ADE80' },
  { id: 'snakes', label: 'Snake & Ladders', route: '/snakes', icon: 'git-network-outline', accent: '#2DD4BF' },
  { id: 'connect4', label: 'Connect 4', route: '/connect4', icon: 'ellipse-outline', accent: '#FB923C' },
  { id: 'cardmatch', label: 'Memory Cards', route: '/cardmatch', icon: 'albums-outline', accent: '#E879F9' },
  { id: 'tictactoe', label: 'Tic-Tac-Toe', route: '/tictactoe', icon: 'grid-outline', accent: '#34D399' },
  { id: 'rope', label: 'Pull the Rope', route: '/rope', icon: 'barbell-outline', accent: '#FB7185' },
  { id: 'dots', label: 'Dots & Boxes', route: '/dots', icon: 'stop-outline', accent: '#A78BFA' },
];

function PlayerProfileScreenContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const privateSpace = useOptionalPrivateSpace();
  const music = useMusicPlayer();
  const photo = useProfilePhoto();
  const { mode: appThemeMode, toggleMode: toggleAppTheme } = useAppThemeMode();
  const sanctuaryPrefs = useSanctuaryPrefs();
  const personalAccent = resolveAccentDef(sanctuaryPrefs.accentColorId);
  const personalAvatar = resolveAvatarDef(sanctuaryPrefs.avatarPresetId);
  const personalBackdrop = resolveBackdropDef(sanctuaryPrefs.backdropStyle);

  const [stats, setStats] = useState<ArcadeStatsSnapshot>(createEmptyArcadeStats);
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [collection, setCollection] = useState<CollectionState>(createDefaultCollectionState);
  const [backupOpen, setBackupOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);

  const reload = useCallback(() => {
    void Promise.all([loadArcadeStats(), loadTournaments(), loadCollectionState()]).then(
      ([st, tr, col]) => {
        setStats(st);
        setTournaments(tr);
        setCollection(col);
      },
    );
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const totals = getOverallTotals(stats);
  const progress = computePlayerProgress(stats, tournaments);
  const standings = useMemo(() => computeTournamentStandings(tournaments), [tournaments]);
  const trophies = useMemo(() => computeTournamentTrophies(tournaments), [tournaments]);
  const equippedFrame = resolveFrame(collection.equippedFrameId);

  const favouriteGame = useMemo(() => {
    let best: { label: string; count: number } | null = null;
    for (const g of GAME_LABELS) {
      const count = stats[g.id].totalMatches;
      if (count > 0 && (!best || count > best.count)) {
        best = { label: g.label, count };
      }
    }
    return best?.label ?? 'None yet';
  }, [stats]);

  const myName = privateSpace?.myDisplayName?.trim() || (privateSpace?.identity?.role === 'paired' ? 'Arya' : 'Anup');
  const myDevId = privateSpace?.identity?.deviceId;
  const partnerAuthor =
    Object.values(privateSpace?.authorsByDeviceId ?? {}).find((a) => a.deviceId !== myDevId) ?? null;
  const partnerLastSeen = partnerAuthor?.liveLastSeenAt ?? partnerAuthor?.signalLastSeenAt ?? null;
  const partnerOnline = partnerAuthor?.isOnline
    ? `${partnerAuthor.displayName || 'Partner'} • Online now`
    : partnerLastSeen
      ? `${privateSpace?.connectionLabel || 'Paired'} • Last seen ${new Date(partnerLastSeen).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : privateSpace?.connectionLabel || (privateSpace?.connectionState === 'synced' ? 'Paired & Synced' : 'Offline / Local');

  const dailyChallengeGame = ['Carrom', 'Air Hockey', 'Chess'][new Date().getUTCDate() % 3];
  const recentCompletedTournaments = useMemo(
    () => tournaments.filter((t) => t.status === 'completed').slice(0, 5),
    [tournaments],
  );

  return (
    <LinearGradient
      colors={
        appThemeMode === 'light'
          ? ['#3B1D5E', '#4C1D95', '#1E1B4B']
          : [personalBackdrop.darkColors[0], personalBackdrop.darkColors[1], personalBackdrop.darkColors[3]]
      }
      style={styles.root}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 14) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))}
            style={styles.iconBtn}
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>PRIVATE 2-PLAYER PROFILE</Text>
            <Text style={styles.title}>Player Profile</Text>
          </View>
          <TouchableOpacity
            onPress={() => setStudioOpen(true)}
            style={styles.iconBtn}
            accessibilityLabel="Open Personalization Studio"
          >
            <Ionicons name="color-palette-outline" size={18} color={personalAccent.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={toggleAppTheme}
            style={styles.iconBtn}
            accessibilityLabel={`Switch theme, currently ${appThemeMode}`}
          >
            <Ionicons name={appThemeMode === 'dark' ? 'moon-outline' : 'sunny-outline'} size={18} color="#F4C97A" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setBackupOpen(true)}
            style={styles.iconBtn}
            accessibilityLabel="Open Backup and Restore"
          >
            <Ionicons name="cloud-download-outline" size={20} color="#F4C97A" />
          </TouchableOpacity>
        </View>

        {/* Identity Card with Equipped Profile Frame */}
        <View style={styles.profileCard}>
          <TouchableOpacity onPress={() => router.push('/profile-photo' as never)}>
            <LinearGradient colors={equippedFrame.ringColors} style={styles.avatarRing}>
              {photo ? (
                <Image source={{ uri: photo.uri }} style={styles.avatarImg} contentFit="cover" />
              ) : (
                <CoupleAvatarSeal
                  size={64}
                  accentHex={personalAccent.primary}
                  showRing={false}
                />
              )}
            </LinearGradient>
          </TouchableOpacity>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.playerName}>{myName}</Text>
            <Text style={styles.playerMeta}>
              Level {progress.level} • {progress.xp} XP • Frame: {equippedFrame.name}
            </Text>
            <Text style={styles.statusPill}>{partnerOnline}</Text>
          </View>
        </View>

        {/* Quick Challenge Launcher for ALL Games */}
        <Text style={styles.sectionHeader}>Challenge Partner · All Games</Text>
        <View style={styles.gamesGrid}>
          {GAME_LABELS.map((game) => {
            const s = stats[game.id];
            return (
              <TouchableOpacity
                key={game.id}
                onPress={() => router.push(game.route as never)}
                activeOpacity={0.84}
                style={[styles.gameQuickCard, { borderColor: `${game.accent}44` }]}
              >
                <View style={[styles.gameQuickIcon, { backgroundColor: `${game.accent}22` }]}>
                  <Ionicons name={game.icon} size={15} color={game.accent} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.quickTxt} numberOfLines={1}>{game.label}</Text>
                  <Text style={styles.gameQuickSub} numberOfLines={1}>
                    {s.anup} – {s.arya}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Shared Listening Status */}
        <View style={styles.listeningCard}>
          <Ionicons name="musical-notes" size={18} color="#FF8CCB" />
          <View style={{ flex: 1 }}>
            <Text style={styles.listenTitle}>
              {music.currentTrack ? music.currentTrack.title : 'No song playing'}
            </Text>
            <Text style={styles.listenSub}>
              {music.listenTogetherPartner
                ? `${music.listenTogetherPartner.senderName} is live in Listen Together`
                : 'Shared Listen Together: Tap Open to sync'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(tabs)/melody' as never)} style={styles.smallLink}>
            <Text style={styles.smallLinkTxt}>Open</Text>
          </TouchableOpacity>
        </View>

        {/* Head-to-Head Summary */}
        <View style={styles.h2hCard}>
          <View style={styles.h2hCol}>
            <Text style={styles.h2hLabel}>Anup</Text>
            <Text style={styles.h2hNum}>{totals.anup}</Text>
            <Text style={styles.h2hSub}>
              {totals.totalMatches > 0 ? `${Math.round((totals.anup / totals.totalMatches) * 100)}%` : '0%'} • {standings.anupChampionships} cups
            </Text>
          </View>
          <View style={styles.h2hMid}>
            <Text style={styles.h2hVs}>HEAD TO HEAD</Text>
            <Text style={styles.h2hSub}>Fav: {favouriteGame}</Text>
            {stats.currentStreak.winner ? (
              <Text style={styles.streakTxt}>
                {stats.currentStreak.winner === 'anup' ? 'Anup' : 'Arya'} {stats.currentStreak.count} streak
              </Text>
            ) : null}
          </View>
          <View style={styles.h2hCol}>
            <Text style={[styles.h2hLabel, { color: '#FDE68A' }]}>Arya</Text>
            <Text style={[styles.h2hNum, { color: '#FDE68A' }]}>{totals.arya}</Text>
            <Text style={styles.h2hSub}>
              {totals.totalMatches > 0 ? `${Math.round((totals.arya / totals.totalMatches) * 100)}%` : '0%'} • {standings.aryaChampionships} cups
            </Text>
          </View>
        </View>

        {/* Interactive Daily Two-Player Challenge */}
        <DailyChallengeCard />

        <TouchableOpacity
          onPress={() => router.push('/achievements' as never)}
          style={styles.listeningCard}
        >
          <Ionicons name="ribbon" size={18} color="#C084FC" />
          <View style={{ flex: 1 }}>
            <Text style={styles.listenTitle}>Achievement Collection</Text>
            <Text style={styles.listenSub}>
              View unlocked milestones across games, tournaments, memories &amp; music
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#F4C97A" />
        </TouchableOpacity>

        {recentCompletedTournaments.length > 0 ? (
          <>
            <Text style={styles.sectionHeader}>Recent Tournaments</Text>
            <View style={styles.statsList}>
              {recentCompletedTournaments.map((t) => (
                <View key={t.id} style={styles.statRow}>
                  <Text style={styles.statName}>{t.title}</Text>
                  <Text style={styles.statScore}>{t.anupWins}–{t.aryaWins}</Text>
                  <Text style={styles.statMeta}>{t.winner === 'anup' ? 'Anup' : 'Arya'}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {/* Trophies Strip */}
        <Text style={styles.sectionHeader}>
          Trophies ({trophies.filter((t) => t.unlocked).length}/{trophies.length})
        </Text>
        <View style={styles.trophyRow}>
          {trophies.map((t) => (
            <View key={t.id} style={[styles.trophyChip, t.unlocked && styles.trophyChipOn]}>
              <Ionicons
                name={t.icon}
                size={14}
                color={t.unlocked ? '#F4C97A' : 'rgba(255,255,255,0.28)'}
              />
              <Text style={[styles.trophyTxt, !t.unlocked && { opacity: 0.5 }]}>{t.title}</Text>
            </View>
          ))}
        </View>

        {/* Per-Game Stats */}
        <Text style={styles.sectionHeader}>Per-Game Stats</Text>
        <View style={styles.statsList}>
          {GAME_LABELS.map((g) => {
            const s = stats[g.id];
            return (
              <View key={g.id} style={styles.statRow}>
                <Text style={styles.statName}>{g.label}</Text>
                <Text style={styles.statScore}>
                  {s.anup} – {s.arya}
                </Text>
                <Text style={styles.statMeta}>{s.totalMatches} played</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <DataBackupModal
        visible={backupOpen}
        onClose={() => setBackupOpen(false)}
        onRestored={reload}
      />

      <SanctuaryTrustAndVaultModal
        visible={studioOpen}
        initialTab="studio"
        onClose={() => setStudioOpen(false)}
      />
    </LinearGradient>
  );
}

export default function PlayerProfileScreen() {
  return (
    <PrivateContentGate sectionLabel="Your Sanctuary Profile">
      <PlayerProfileScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 13 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#F4C97A', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: '#FFF8ED', fontSize: 28, fontWeight: '800', fontFamily: SERIF },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.28)',
  },
  avatarRing: { width: 72, height: 72, borderRadius: 36, padding: 3.5 },
  avatarImg: { flex: 1, borderRadius: 32 },
  avatarFallback: {
    flex: 1,
    borderRadius: 32,
    backgroundColor: '#1B0730',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerName: { color: '#FFF8ED', fontSize: 20, fontWeight: '800', fontFamily: SERIF },
  playerMeta: { color: '#D8CAE6', fontSize: 11.5, fontWeight: '600' },
  statusPill: { color: '#4ADE80', fontSize: 11, fontWeight: '800' },
  gamesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gameQuickCard: {
    width: '48.6%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.055)',
    borderWidth: 1,
  },
  gameQuickIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTxt: { color: '#FFF8ED', fontSize: 12, fontWeight: '800' },
  gameQuickSub: { color: '#BFAFD0', fontSize: 10.5, fontWeight: '700' },
  listeningCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 15,
    backgroundColor: 'rgba(255,140,203,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,140,203,0.28)',
  },
  listenTitle: { color: '#FFF8ED', fontSize: 13.5, fontWeight: '800' },
  listenSub: { color: '#D8CAE6', fontSize: 11 },
  smallLink: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.1)' },
  smallLinkTxt: { color: '#FFF8ED', fontSize: 11, fontWeight: '800' },
  h2hCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  h2hCol: { alignItems: 'center', minWidth: 72 },
  h2hLabel: { color: '#FF8BC2', fontSize: 12, fontWeight: '800' },
  h2hNum: { color: '#FFF8ED', fontSize: 28, fontWeight: '900' },
  h2hMid: { alignItems: 'center', gap: 3 },
  h2hVs: { color: '#F4C97A', fontSize: 10.5, fontWeight: '900', letterSpacing: 1.2 },
  h2hSub: { color: '#BFAFD0', fontSize: 10.5 },
  streakTxt: { color: '#FB923C', fontSize: 10.5, fontWeight: '800' },
  sectionHeader: { color: '#D8CAE6', fontSize: 11, fontWeight: '900', letterSpacing: 1.1, textTransform: 'uppercase' },
  trophyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  trophyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  trophyChipOn: { borderColor: 'rgba(244,201,122,0.45)', backgroundColor: 'rgba(244,201,122,0.1)' },
  trophyTxt: { color: '#FFF8ED', fontSize: 11, fontWeight: '700' },
  statsList: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  statName: { flex: 1, color: '#FFF8ED', fontSize: 13, fontWeight: '700' },
  statScore: { color: '#FDE68A', fontSize: 13, fontWeight: '900', marginRight: 12 },
  statMeta: { color: '#BFAFD0', fontSize: 11, minWidth: 56, textAlign: 'right' },
});
