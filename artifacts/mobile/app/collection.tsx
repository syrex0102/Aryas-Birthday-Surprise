import React, { useCallback, useState } from 'react';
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
import { useFocusEffect, useRouter } from 'expo-router';
import { useAppThemeMode } from '@/context/ThemePreferenceContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AIR_HOCKEY_THEMES,
  CHESS_PIECE_STYLES,
  CHESS_THEMES,
  PROFILE_FRAMES,
  computePlayerProgress,
  createDefaultCollectionState,
  isAirHockeyThemeUnlocked,
  isChessThemeUnlocked,
  isFrameUnlocked,
  loadCollectionState,
  saveCollectionState,
  type CollectionState,
} from '@/services/collection/collectionCatalog';
import {
  createEmptyArcadeStats,
  getOverallTotals,
  loadArcadeStats,
  type ArcadeStatsSnapshot,
} from '@/services/games/gameStatsStore';
import { loadTournaments, type TournamentRecord } from '@/services/tournaments/tournamentEngine';
import { ChessPieceSvg } from '@/components/chess/ChessPieceSvg';
import { playGameSfx } from '@/services/games/gameSfx';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

type CollectionTab = 'airhockey' | 'chess' | 'frames';

function CollectionScreenContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode: appThemeMode } = useAppThemeMode();
  const [tab, setTab] = useState<CollectionTab>('frames');
  const [collection, setCollection] = useState<CollectionState>(createDefaultCollectionState);
  const [stats, setStats] = useState<ArcadeStatsSnapshot>(createEmptyArcadeStats);
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void Promise.all([loadCollectionState(), loadArcadeStats(), loadTournaments()]).then(
        ([col, st, tr]) => {
          if (!active) return;
          setCollection(col);
          setStats(st);
          setTournaments(tr);
        },
      );
      return () => {
        active = false;
      };
    }, []),
  );

  const totals = getOverallTotals(stats);
  const progress = computePlayerProgress(stats, tournaments);

  const updateCollection = useCallback(async (patch: Partial<CollectionState>) => {
    const next: CollectionState = { ...collection, ...patch, updatedAt: new Date().toISOString() };
    setCollection(next);
    await saveCollectionState(next);
    playGameSfx('ui_tap', 0.5, 40);
  }, [collection]);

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
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))}
            style={styles.iconBtn}
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>100% FREE • EARNED BY PLAYING</Text>
            <Text style={styles.title}>Collection</Text>
          </View>
        </View>

        {/* Link to existing Carrom Gear & Powers (single source of truth) */}
        <TouchableOpacity
          onPress={() => router.push('/carrom' as never)}
          style={styles.carromLinkCard}
        >
          <Ionicons name="disc" size={22} color="#F4C97A" />
          <View style={{ flex: 1 }}>
            <Text style={styles.carromLinkTitle}>Carrom Gear & Powers</Text>
            <Text style={styles.carromLinkSub}>Open your existing strikers, pucks, trails & pockets</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#F4C97A" />
        </TouchableOpacity>

        {/* Progress strip */}
        <View style={styles.progressCard}>
          <Text style={styles.progressText}>
            Level {progress.level} • {progress.xp} XP • {totals.totalMatches} Matches • {progress.tournamentsWon} Cups
          </Text>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                { width: `${Math.min(100, Math.round((progress.xpIntoLevel / progress.xpPerLevel) * 100))}%` },
              ]}
            />
          </View>
        </View>

        {/* Capsule Category Tabs */}
        <PillSegmentedTabs
          value={tab}
          onChange={setTab}
          palette={SECTION_TAB_PALETTES.collection}
          height={44}
          accessibilityLabel="Collection categories"
          items={[
            { id: 'frames', label: 'Frames' },
            { id: 'airhockey', label: 'Air Hockey' },
            { id: 'chess', label: 'Chess' },
          ]}
        />

        {tab === 'frames' &&
          PROFILE_FRAMES.map((frame) => {
            const unlocked = isFrameUnlocked(frame, stats, tournaments);
            const equipped = collection.equippedFrameId === frame.id;
            return (
              <View key={frame.id} style={[styles.itemCard, equipped && styles.itemCardEquipped]}>
                <LinearGradient colors={frame.ringColors} style={styles.framePreview}>
                  <View style={styles.frameInner}>
                    <Ionicons name="person" size={18} color="#FFF8ED" />
                  </View>
                </LinearGradient>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.itemTitle}>{frame.name}</Text>
                  <Text style={styles.itemSub}>{frame.unlockRequirement}</Text>
                </View>
                <TouchableOpacity
                  disabled={!unlocked || equipped}
                  onPress={() => void updateCollection({ equippedFrameId: frame.id })}
                  style={[
                    styles.equipBtn,
                    equipped && styles.equippedBtn,
                    !unlocked && styles.lockedBtn,
                  ]}
                >
                  <Text style={styles.equipTxt}>
                    {equipped ? 'Equipped' : unlocked ? 'Equip' : 'Locked'}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          })}

        {tab === 'airhockey' &&
          AIR_HOCKEY_THEMES.map((theme) => {
            const unlocked = isAirHockeyThemeUnlocked(theme, totals.totalMatches);
            const equipped = collection.equippedAirHockeyThemeId === theme.id;
            return (
              <View key={theme.id} style={[styles.itemCard, equipped && styles.itemCardEquipped]}>
                <LinearGradient colors={theme.tableColors} style={styles.boardPreview}>
                  <View style={[styles.dot, { backgroundColor: theme.malletAnup }]} />
                  <View style={[styles.dotSmall, { backgroundColor: theme.puckColor }]} />
                  <View style={[styles.dot, { backgroundColor: theme.malletArya }]} />
                </LinearGradient>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.itemTitle}>{theme.name}</Text>
                  <Text style={styles.itemSub}>{theme.unlockRequirement}</Text>
                </View>
                <TouchableOpacity
                  disabled={!unlocked || equipped}
                  onPress={() => void updateCollection({ equippedAirHockeyThemeId: theme.id })}
                  style={[
                    styles.equipBtn,
                    equipped && styles.equippedBtn,
                    !unlocked && styles.lockedBtn,
                  ]}
                >
                  <Text style={styles.equipTxt}>
                    {equipped ? 'Equipped' : unlocked ? 'Equip' : 'Locked'}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          })}

        {tab === 'chess' && (
          <>
            {CHESS_THEMES.map((theme) => {
              const unlocked = isChessThemeUnlocked(theme, totals.totalMatches);
              const equipped = collection.equippedChessThemeId === theme.id;
              return (
                <View key={theme.id} style={[styles.itemCard, equipped && styles.itemCardEquipped]}>
                  <View style={styles.chessPreview}>
                    <View style={[styles.sq, { backgroundColor: theme.lightSquare }]} />
                    <View style={[styles.sq, { backgroundColor: theme.darkSquare }]} />
                    <View style={[styles.sq, { backgroundColor: theme.darkSquare }]} />
                    <View style={[styles.sq, { backgroundColor: theme.lightSquare }]} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.itemTitle}>{theme.name}</Text>
                    <Text style={styles.itemSub}>{theme.unlockRequirement}</Text>
                  </View>
                  <TouchableOpacity
                    disabled={!unlocked || equipped}
                    onPress={() => void updateCollection({ equippedChessThemeId: theme.id })}
                    style={[
                      styles.equipBtn,
                      equipped && styles.equippedBtn,
                      !unlocked && styles.lockedBtn,
                    ]}
                  >
                    <Text style={styles.equipTxt}>
                      {equipped ? 'Equipped' : unlocked ? 'Equip' : 'Locked'}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
            <Text style={[styles.progressText, { marginTop: 6 }]}>Chess Piece Styles</Text>
            {CHESS_PIECE_STYLES.map((ps) => {
              const unlocked = totals.totalMatches >= ps.minMatches;
              const equipped = (collection.equippedChessPieceStyleId ?? CHESS_PIECE_STYLES[0].id) === ps.id;
              return (
                <View key={ps.id} style={[styles.itemCard, equipped && styles.itemCardEquipped]}>
                  <View style={{ width: 58, height: 48, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 0 }}>
                    <ChessPieceSvg type="k" color="w" size={28} styleDef={ps} />
                    <ChessPieceSvg type="q" color="b" size={28} styleDef={ps} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.itemTitle}>{ps.name}</Text>
                    <Text style={styles.itemSub}>{ps.unlockRequirement}</Text>
                  </View>
                  <TouchableOpacity
                    disabled={!unlocked || equipped}
                    onPress={() => void updateCollection({ equippedChessPieceStyleId: ps.id })}
                    style={[styles.equipBtn, equipped && styles.equippedBtn, !unlocked && styles.lockedBtn]}
                  >
                    <Text style={styles.equipTxt}>{equipped ? 'Equipped' : unlocked ? 'Equip' : 'Locked'}</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </>
        )}

        <TouchableOpacity
          onPress={() => void updateCollection(createDefaultCollectionState())}
          style={[styles.carromLinkCard, { backgroundColor: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.14)', justifyContent: 'center' }]}
        >
          <Ionicons name="refresh" size={16} color="#D8CAE6" />
          <Text style={{ color: '#D8CAE6', fontSize: 12.5, fontWeight: '700' }}>Reset Equipped Cosmetics to Default</Text>
        </TouchableOpacity>
      </ScrollView>
    </LinearGradient>
  );
}

export default function CollectionScreen() {
  return (
    <PrivateContentGate sectionLabel="Sanctuary Collection">
      <CollectionScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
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
  carromLinkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(244,201,122,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.35)',
  },
  carromLinkTitle: { color: '#FFF8ED', fontSize: 14.5, fontWeight: '800' },
  carromLinkSub: { color: '#D8CAE6', fontSize: 11.5 },
  progressCard: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 8,
  },
  progressText: { color: '#FDE68A', fontSize: 12, fontWeight: '800' },
  barTrack: { height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#F4C97A', borderRadius: 4 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  tabPillActive: { backgroundColor: 'rgba(244,201,122,0.18)', borderColor: '#F4C97A' },
  tabTxt: { color: '#D8CAE6', fontSize: 12.5, fontWeight: '700' },
  tabTxtActive: { color: '#FDE68A', fontWeight: '900' },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  itemCardEquipped: { borderColor: '#F4C97A', backgroundColor: 'rgba(244,201,122,0.08)' },
  framePreview: { width: 46, height: 46, borderRadius: 23, padding: 3 },
  frameInner: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: '#160728',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardPreview: {
    width: 46,
    height: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotSmall: { width: 6, height: 6, borderRadius: 3 },
  chessPreview: { width: 46, height: 46, borderRadius: 8, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap' },
  sq: { width: 23, height: 23 },
  itemTitle: { color: '#FFF8ED', fontSize: 14.5, fontWeight: '800' },
  itemSub: { color: '#BFAFD0', fontSize: 11.5 },
  equipBtn: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, backgroundColor: '#F4C97A' },
  equippedBtn: { backgroundColor: '#16A34A' },
  lockedBtn: { backgroundColor: 'rgba(255,255,255,0.14)' },
  equipTxt: { color: '#090D16', fontSize: 11.5, fontWeight: '900' },
});
