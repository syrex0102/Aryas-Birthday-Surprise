import React, { useCallback, useMemo, useRef, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAppThemeMode } from '@/context/ThemePreferenceContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';
import {
  TOURNAMENT_GAMES,
  cancelTournament,
  computeTournamentStandings,
  computeTournamentTrophies,
  createTournament,
  getUtcDailyKey,
  getUtcWeeklyKey,
  loadTournaments,
  recordTournamentMatch,
  saveTournaments,
  type TournamentCadence,
  type TournamentFormat,
  type TournamentGameType,
  type TournamentMatchRecord,
  type TournamentPlayer,
  type TournamentRecord,
} from '@/services/tournaments/tournamentEngine';
import {
  cancelServerTournament,
  createServerTournament,
  listServerTournaments,
  recordServerTournamentMatch,
  type ServerTournamentRow,
} from '@/services/games/gameRoomService';
import { playGameSfx } from '@/services/games/gameSfx';

function mapServerTournament(row: ServerTournamentRow): TournamentRecord {
  return {
    id: row.id,
    title: row.title,
    gameType: row.game_type,
    format: row.format,
    cadence: row.cadence,
    periodKey: row.period_key,
    status: row.status,
    targetWins: row.target_wins,
    anupWins: row.anup_wins,
    aryaWins: row.arya_wins,
    draws: row.draws,
    winner: row.winner_role,
    matches: Array.isArray(row.matches_json) ? (row.matches_json as TournamentMatchRecord[]) : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function TournamentsScreenContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode: appThemeMode } = useAppThemeMode();
  const privateSpace = useOptionalPrivateSpace();
  const myRole: TournamentPlayer = privateSpace?.identity?.role === 'paired' ? 'arya' : 'anup';

  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [selectedGame, setSelectedGame] = useState<TournamentGameType>('carrom');
  const [selectedFormat, setSelectedFormat] = useState<TournamentFormat>('bo3');
  const [selectedCadence, setSelectedCadence] = useState<TournamentCadence>('daily');
  const [recordReason, setRecordReason] = useState<'normal' | 'resign' | 'timeout' | 'abandoned'>('normal');

  const vaultId = privateSpace?.identity?.vaultId ?? null;
  const deviceId = privateSpace?.identity?.deviceId ?? null;

  const gameMetaById = useMemo(
    () => new Map(TOURNAMENT_GAMES.map((g) => [g.id, g] as const)),
    [],
  );
  const gameStripRef = useRef<ScrollViewInstance | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        const localList = await loadTournaments();
        if (active) setTournaments(localList);
        if (!vaultId || !deviceId) return;
        try {
          const res = await listServerTournaments({ vaultId, deviceId });
          if (!active) return;
          let mapped = res.tournaments.map(mapServerTournament);
          // Reconcile any match auto-recorded offline/locally into matching cloud series
          for (const srv of mapped) {
            if (srv.status !== 'active') continue;
            const localCopy = localList.find((l) => l.id === srv.id);
            if (!localCopy) continue;
            const knownIds = new Set(srv.matches.map((m) => m.matchId));
            const unsynced = localCopy.matches.filter((m) => !knownIds.has(m.matchId));
            for (const missing of unsynced) {
              try {
                const syncRes = await recordServerTournamentMatch({
                  vaultId,
                  deviceId,
                  tournamentId: srv.id,
                  matchId: missing.matchId,
                  outcome: missing.outcome,
                  reason: missing.reason,
                });
                mapped = mapped.map((row) =>
                  row.id === srv.id ? mapServerTournament(syncRes.tournament) : row,
                );
              } catch {
                // Keep unsynced match cleanly in local list until next sync
              }
            }
          }
          if (!active) return;
          setCloudSynced(true);
          setTournaments(mapped);
          await saveTournaments(mapped);
        } catch {
          if (active) setCloudSynced(false);
        }
      })();
      return () => {
        active = false;
      };
    }, [deviceId, vaultId]),
  );

  const activeTournaments = useMemo(
    () => tournaments.filter((t) => t.status === 'active'),
    [tournaments],
  );
  const completedTournaments = useMemo(
    () => tournaments.filter((t) => t.status !== 'active').slice(0, 12),
    [tournaments],
  );
  const standings = useMemo(() => computeTournamentStandings(tournaments), [tournaments]);
  const trophies = useMemo(() => computeTournamentTrophies(tournaments), [tournaments]);

  const persist = useCallback(async (next: TournamentRecord[]) => {
    setTournaments(next);
    await saveTournaments(next);
  }, []);

  const handleCreate = useCallback(async () => {
    playGameSfx('ui_tap', 0.5, 40);
    const periodKey =
      selectedCadence === 'daily'
        ? getUtcDailyKey()
        : selectedCadence === 'weekly'
          ? getUtcWeeklyKey()
          : '';
    if (
      periodKey &&
      activeTournaments.some(
        (t) =>
          t.gameType === selectedGame &&
          t.cadence === selectedCadence &&
          t.periodKey === periodKey,
      )
    ) {
      const gameLabel = gameMetaById.get(selectedGame)?.label ?? selectedGame;
      Alert.alert(
        'Series already active',
        `There is already an active ${selectedCadence} ${gameLabel} series for ${periodKey} UTC.`,
      );
      return;
    }
    const created = createTournament({
      gameType: selectedGame,
      format: selectedFormat,
      cadence: selectedCadence,
    });
    if (vaultId && deviceId) {
      try {
        const res = await createServerTournament({
          vaultId,
          deviceId,
          gameType: created.gameType,
          format: created.format,
          cadence: created.cadence,
          periodKey: created.periodKey,
          title: created.title,
        });
        setCloudSynced(true);
        await persist([mapServerTournament(res.tournament), ...tournaments]);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('already exists')) {
          Alert.alert('Series already active', msg);
          return;
        }
        setCloudSynced(false);
      }
    }
    await persist([created, ...tournaments]);
  }, [activeTournaments, deviceId, persist, selectedCadence, selectedFormat, selectedGame, tournaments, vaultId]);

  const handleRecordWin = useCallback(
    async (tournament: TournamentRecord, outcome: 'anup' | 'arya' | 'draw') => {
      const matchId = `${tournament.id}-g${tournament.matches.length + 1}-${Date.now().toString(36)}`;
      let updatedTournament: TournamentRecord | null = null;
      if (vaultId && deviceId && /^[0-9a-f-]{36}$/i.test(tournament.id)) {
        try {
          const serverRes = await recordServerTournamentMatch({
            vaultId,
            deviceId,
            tournamentId: tournament.id,
            matchId,
            outcome,
            reason: recordReason,
          });
          setCloudSynced(true);
          if (serverRes.duplicate) return;
          updatedTournament = mapServerTournament(serverRes.tournament);
        } catch {
          setCloudSynced(false);
        }
      }
      if (!updatedTournament) {
        const res = recordTournamentMatch(tournament, {
          matchId,
          outcome,
          reason: recordReason,
          recordedBy: myRole,
        });
        if (res.rejectedReason || res.duplicate) return;
        updatedTournament = res.tournament;
      }
      const next = tournaments.map((t) => (t.id === tournament.id ? updatedTournament! : t));
      await persist(next);
      playGameSfx(updatedTournament.status === 'completed' ? 'victory' : 'ui_tap', 0.6, 40);
      if (updatedTournament.status === 'completed' && updatedTournament.winner) {
        const winnerName = updatedTournament.winner === 'anup' ? 'Anup' : 'Arya';
        Alert.alert('Tournament Complete!', `${winnerName} wins ${updatedTournament.title}!`);
      }
    },
    [deviceId, myRole, persist, recordReason, tournaments, vaultId],
  );

  const handleCancel = useCallback(
    (tournament: TournamentRecord) => {
      Alert.alert('Cancel this series?', tournament.title, [
        { text: 'Keep playing', style: 'cancel' },
        {
          text: 'Cancel series',
          style: 'destructive',
          onPress: () => {
            if (vaultId && deviceId && /^[0-9a-f-]{36}$/i.test(tournament.id)) {
              void cancelServerTournament({ vaultId, deviceId, tournamentId: tournament.id }).catch(() => undefined);
            }
            const next = tournaments.map((t) =>
              t.id === tournament.id ? cancelTournament(t) : t,
            );
            void persist(next);
          },
        },
      ]);
    },
    [persist, tournaments],
  );

  return (
    <LinearGradient
      colors={appThemeMode === 'light' ? ['#3B1D5E', '#2A1447', '#160B28'] : ['#090412', '#17082B', '#06030C']}
      style={styles.root}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 14) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))}
            style={styles.iconBtn}
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>PRIVATE 1V1 • ANUP VS ARYA</Text>
            <Text style={styles.title}>Tournaments</Text>
          </View>
        </View>

        {/* Standings Banner */}
        <View style={styles.standingsCard}>
          <View style={styles.standingsCol}>
            <Text style={styles.playerLabel}>Anup</Text>
            <Text style={styles.cupNum}>{standings.anupChampionships}</Text>
            <Text style={styles.ptsLabel}>{standings.anupPoints} pts</Text>
          </View>
          <View style={styles.standingsMid}>
            <Ionicons name="trophy" size={22} color="#F4C97A" />
            <Text style={styles.midTitle}>{standings.totalCompleted} Completed</Text>
            <Text style={styles.midSub}>UTC Daily: {getUtcDailyKey()}</Text>
          </View>
          <View style={styles.standingsCol}>
            <Text style={[styles.playerLabel, { color: '#FDE68A' }]}>Arya</Text>
            <Text style={[styles.cupNum, { color: '#FDE68A' }]}>{standings.aryaChampionships}</Text>
            <Text style={styles.ptsLabel}>{standings.aryaPoints} pts</Text>
          </View>
        </View>

        {/* Create New Series */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Start Private 1v1 Series</Text>

          <View style={styles.fieldHeaderRow}>
            <Text style={styles.fieldLabel}>Game</Text>
            <Text style={styles.fieldCount}>{TOURNAMENT_GAMES.length} Games</Text>
          </View>
          <ScrollView
            ref={gameStripRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToAlignment="start"
            decelerationRate="fast"
            contentContainerStyle={styles.gameStripContent}
            accessibilityRole="tablist"
            accessibilityLabel="Tournament game"
          >
            {TOURNAMENT_GAMES.map((g) => {
              const selected = selectedGame === g.id;
              return (
                <Pressable
                  key={g.id}
                  onPress={() => {
                    playGameSfx('ui_tap', 0.35, 30);
                    setSelectedGame(g.id);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={g.label}
                  style={({ pressed }) => [
                    styles.gameChip,
                    selected && {
                      backgroundColor: `${g.color}28`,
                      borderColor: g.color,
                    },
                    pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
                  ]}
                >
                  <Ionicons
                    name={g.icon}
                    size={15}
                    color={selected ? g.color : '#CBD5E1'}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.gameChipText,
                      selected && { color: '#FFFFFF', fontWeight: '900' },
                    ]}
                  >
                    {g.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={styles.fieldLabel}>Format</Text>
          <PillSegmentedTabs
            value={selectedFormat}
            onChange={setSelectedFormat}
            palette={SECTION_TAB_PALETTES.tournaments}
            height={40}
            accessibilityLabel="Tournament format"
            items={[
              { id: 'bo3', label: 'Best of 3' },
              { id: 'bo5', label: 'Best of 5' },
            ]}
          />

          <Text style={styles.fieldLabel}>Schedule (UTC)</Text>
          <PillSegmentedTabs
            value={selectedCadence}
            onChange={setSelectedCadence}
            palette={SECTION_TAB_PALETTES.tournaments}
            height={40}
            accessibilityLabel="Tournament schedule"
            items={[
              { id: 'daily', label: 'Daily' },
              { id: 'weekly', label: 'Weekly' },
              { id: 'custom', label: 'Custom' },
            ]}
          />

          <TouchableOpacity onPress={() => void handleCreate()} style={styles.primaryBtn}>
            <Ionicons name="add-circle" size={18} color="#0A0614" />
            <Text style={styles.primaryBtnText}>Create 1v1 Series</Text>
          </TouchableOpacity>
        </View>

        {/* Active Series */}
        <Text style={styles.sectionHeader}>Active Series ({activeTournaments.length})</Text>
        {activeTournaments.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No active tournament series. Pick any game above to start a private 1v1 series.
            </Text>
          </View>
        ) : (
          activeTournaments.map((t) => {
            const meta = TOURNAMENT_GAMES.find((g) => g.id === t.gameType) ?? TOURNAMENT_GAMES[0];
            return (
              <View key={t.id} style={styles.seriesCard}>
                <View style={styles.seriesTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.seriesMeta}>
                      {meta.label.toUpperCase()} • {t.periodKey} UTC • First to {t.targetWins}
                    </Text>
                    <Text style={styles.seriesTitle}>{t.title}</Text>
                  </View>
                  <TouchableOpacity onPress={() => handleCancel(t)} style={styles.cancelIcon}>
                    <Ionicons name="close" size={16} color="#FCA5A5" />
                  </TouchableOpacity>
                </View>

                <View style={styles.scoreLine}>
                  <Text style={styles.scorePlayer}>Anup</Text>
                  <Text style={styles.scoreBig}>
                    {t.anupWins} – {t.aryaWins}
                  </Text>
                  <Text style={[styles.scorePlayer, { color: '#FDE68A' }]}>Arya</Text>
                </View>
                {t.draws > 0 ? <Text style={styles.drawsText}>{t.draws} draw(s)</Text> : null}

                {t.matches.length > 0 ? (
                  <View style={styles.chipRow}>
                    {t.matches.map((m) => (
                      <View key={m.matchId} style={[styles.chip, { paddingVertical: 3, paddingHorizontal: 8 }]}>
                        <Text style={[styles.chipText, { fontSize: 10 }]}>
                          G{m.gameNumber}: {m.outcome === 'draw' ? 'Draw' : m.outcome === 'anup' ? 'Anup' : 'Arya'}
                          {m.reason && m.reason !== 'normal' ? ` (${m.reason})` : ''}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                <View style={styles.chipRow}>
                  {(['normal', 'resign', 'timeout', 'abandoned'] as const).map((r) => (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setRecordReason(r)}
                      style={[
                        styles.chip,
                        { paddingVertical: 4, paddingHorizontal: 8 },
                        recordReason === r && styles.chipActiveGold,
                      ]}
                    >
                      <Text style={[styles.chipText, { fontSize: 10 }, recordReason === r && styles.chipTextGold]}>
                        {r}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    onPress={() => router.push(meta.route as never)}
                    style={[styles.launchBtn, { borderColor: meta.color }]}
                  >
                    <Ionicons name="play" size={14} color={meta.color} />
                    <Text style={[styles.launchBtnTxt, { color: meta.color }]}>Launch Match</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => void handleRecordWin(t, 'anup')} style={styles.winBtnPink}>
                    <Text style={styles.winBtnTxt}>+ Anup</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => void handleRecordWin(t, 'arya')} style={styles.winBtnGold}>
                    <Text style={styles.winBtnTxt}>+ Arya</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => void handleRecordWin(t, 'draw')} style={styles.drawBtn}>
                    <Text style={styles.drawBtnTxt}>Draw</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}

        {/* Trophies */}
        <Text style={styles.sectionHeader}>Trophies</Text>
        <View style={styles.trophyGrid}>
          {trophies.map((tr) => (
            <View key={tr.id} style={[styles.trophyCard, tr.unlocked && styles.trophyUnlocked]}>
              <Ionicons
                name={tr.icon}
                size={20}
                color={tr.unlocked ? '#F4C97A' : 'rgba(255,255,255,0.28)'}
              />
              <Text style={[styles.trophyTitle, !tr.unlocked && { opacity: 0.55 }]}>{tr.title}</Text>
              <Text style={styles.trophySub}>{tr.subtitle}</Text>
            </View>
          ))}
        </View>

        {/* History */}
        {completedTournaments.length > 0 ? (
          <>
            <Text style={styles.sectionHeader}>History ({completedTournaments.length})</Text>
            {completedTournaments.map((t) => (
              <View key={t.id} style={styles.historyRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.historyTitle}>{t.title}</Text>
                  <Text style={styles.historyMeta}>
                    {t.periodKey} • {t.status === 'completed' ? `Winner: ${t.winner === 'anup' ? 'Anup' : 'Arya'}` : 'Cancelled'}
                  </Text>
                </View>
                <Text style={styles.historyScore}>
                  {t.anupWins}–{t.aryaWins}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setSelectedGame(t.gameType);
                    setSelectedFormat(t.format);
                    setSelectedCadence('custom');
                    const rem = createTournament({
                      gameType: t.gameType,
                      format: t.format,
                      cadence: 'custom',
                      title: `${t.title} (Rematch)`,
                    });
                    void persist([rem, ...tournaments]);
                  }}
                  style={[styles.launchBtn, { marginLeft: 8, borderColor: '#F4C97A', paddingVertical: 4, paddingHorizontal: 8 }]}
                >
                  <Text style={[styles.launchBtnTxt, { color: '#FDE68A', fontSize: 10.5 }]}>Rematch</Text>
                </TouchableOpacity>
              </View>
            ))}
          </>
        ) : null}

        <Text style={styles.footerNote}>
          {cloudSynced
            ? 'Synced live with Supabase (strictly 1v1 Anup vs Arya).'
            : 'Saved locally on this device; will sync automatically when connected.'}
        </Text>
      </ScrollView>
    </LinearGradient>
  );
}

export default function TournamentsScreen() {
  return (
    <PrivateContentGate sectionLabel="Couple Tournaments">
      <TournamentsScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 14 },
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
  standingsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.32)',
  },
  standingsCol: { alignItems: 'center', minWidth: 70 },
  playerLabel: { color: '#FF8BC2', fontSize: 12, fontWeight: '800' },
  cupNum: { color: '#FFF8ED', fontSize: 30, fontWeight: '900', lineHeight: 34 },
  ptsLabel: { color: '#BFAFD0', fontSize: 10.5, fontWeight: '700' },
  standingsMid: { alignItems: 'center', gap: 2 },
  midTitle: { color: '#FFF8ED', fontSize: 12, fontWeight: '800' },
  midSub: { color: '#A996BA', fontSize: 10, fontWeight: '600' },
  card: {
    padding: 15,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    gap: 10,
  },
  sectionTitle: { color: '#FFF8ED', fontSize: 16, fontWeight: '800' },
  sectionHeader: { color: '#D8CAE6', fontSize: 11, fontWeight: '900', letterSpacing: 1.1, textTransform: 'uppercase' },
  fieldLabel: { color: '#C6B4D6', fontSize: 11, fontWeight: '700' },
  fieldHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldCount: { color: '#38BDF8', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4 },
  gameStripContent: { gap: 8, paddingVertical: 2, paddingRight: 10 },
  gameChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(12, 16, 36, 0.72)',
  },
  gameChipText: { color: '#CBDDF6', fontSize: 12.5, fontWeight: '700' },
  dualRow: { flexDirection: 'row', gap: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  chipActiveGold: { borderColor: '#F4C97A', backgroundColor: 'rgba(244,201,122,0.16)' },
  chipText: { color: '#E2D4EE', fontSize: 12, fontWeight: '700' },
  chipTextGold: { color: '#FDE68A' },
  primaryBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: '#F4C97A',
  },
  primaryBtnText: { color: '#0A0614', fontSize: 13.5, fontWeight: '900' },
  emptyCard: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  emptyText: { color: '#BFAFD0', fontSize: 12.5, lineHeight: 18, textAlign: 'center' },
  seriesCard: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.28)',
    gap: 10,
  },
  seriesTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  seriesMeta: { color: '#F4C97A', fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  seriesTitle: { color: '#FFF8ED', fontSize: 16.5, fontWeight: '800' },
  cancelIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248,113,113,0.12)',
  },
  scoreLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  scorePlayer: { color: '#FF8BC2', fontSize: 13, fontWeight: '800' },
  scoreBig: { color: '#FFF8ED', fontSize: 28, fontWeight: '900' },
  drawsText: { color: '#BFAFD0', fontSize: 11, textAlign: 'center' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  launchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  launchBtnTxt: { fontSize: 11.5, fontWeight: '800' },
  winBtnPink: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, backgroundColor: '#BE185D' },
  winBtnGold: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, backgroundColor: '#B45309' },
  winBtnTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  drawBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  drawBtnTxt: { color: '#E2D4EE', fontSize: 11.5, fontWeight: '700' },
  trophyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  trophyCard: {
    width: '48%',
    padding: 12,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 4,
  },
  trophyUnlocked: { borderColor: 'rgba(244,201,122,0.5)', backgroundColor: 'rgba(244,201,122,0.08)' },
  trophyTitle: { color: '#FFF8ED', fontSize: 13, fontWeight: '800' },
  trophySub: { color: '#BFAFD0', fontSize: 11, lineHeight: 15 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  historyTitle: { color: '#FFF8ED', fontSize: 13.5, fontWeight: '700' },
  historyMeta: { color: '#BFAFD0', fontSize: 11 },
  historyScore: { color: '#FDE68A', fontSize: 16, fontWeight: '900' },
  footerNote: { color: '#9D8BAE', fontSize: 11, lineHeight: 16, textAlign: 'center', paddingTop: 4 },
});
