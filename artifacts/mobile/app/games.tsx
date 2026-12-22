import React, { useCallback, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  createEmptyArcadeStats,
  getOverallTotals,
  loadArcadeStats,
  type ArcadeStatsSnapshot,
} from '@/services/games/gameStatsStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const GAME_CARDS = [
  {
    id: 'carrom' as const,
    route: '/carrom',
    title: 'Carrom Pool',
    badge: 'MINICLIP STYLE',
    accent: '#F4C97A',
    colors: ['#1E5F9E', '#3A1D0E', '#110619'] as const,
    emoji: '🎯',
    desc: 'Disc Pool, Classic Carrom & Freestyle with 5 striker skins, 3 board themes & live online invites.',
    tags: ['Online 1v1', '3 Modes', 'Pro Bot'],
  },
  {
    id: 'ludo' as const,
    route: '/ludo',
    title: 'Ludo King',
    badge: 'TEAM UP 2V2',
    accent: '#25D366',
    colors: ['#1B4332', '#172554', '#0B0618'] as const,
    emoji: '🎲',
    desc: 'Anup vs Arya Duel, 4-Player Battle, Me + Arya vs Bots, or Mixed Team Fight with custom seats!',
    tags: ['Online Invites', 'Team 2v2', 'Master AI'],
  },
  {
    id: 'snakes' as const,
    route: '/snakes',
    title: 'Snakes & Ladders',
    badge: 'ROYAL EDITION',
    accent: '#38BDF8',
    colors: ['#4C1D95', '#0F3460', '#090314'] as const,
    emoji: '🐍',
    desc: 'Classic 1–100 serpentine board with illustrated snakes, bamboo ladders & live online races!',
    tags: ['Anup vs Arya', '4-Player', 'Exact 100'],
  },
  {
    id: 'rope' as const,
    route: '/rope',
    title: 'Pull the Rope',
    badge: 'FIRST TO 3',
    accent: '#FB7185',
    colors: ['#9F1239', '#1E1B4B', '#090D16'] as const,
    emoji: '🪢',
    desc: 'Fast pure tug-of-war battle! First to 3 wins — play Online, vs Noob/Pro/Hard/Hacker Bot, or Split-Screen.',
    tags: ['First to 3', '4 Bot Levels', 'Online 1v1'],
  },
  {
    id: 'dots' as const,
    route: '/dots',
    title: 'Dots & Boxes',
    badge: 'ROYAL STRATEGY',
    accent: '#FACC15',
    colors: ['#0C4A6E', '#1E293B', '#090D16'] as const,
    emoji: '⬜',
    desc: 'Luxury brass-peg tabletop strategy! Claim boxes for bonus turns on 3×3, 4×4, or 5×5 grids.',
    tags: ['Smart AI', '3 Grid Sizes', 'Pass & Play'],
  },
] as const;

export default function GamesHubScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [stats, setStats] = useState<ArcadeStatsSnapshot>(() => createEmptyArcadeStats());

  useFocusEffect(
    useCallback(() => {
      void loadArcadeStats().then(setStats);
    }, []),
  );

  const totals = getOverallTotals(stats);

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#18092E', '#0A0416', '#06020E']} style={StyleSheet.absoluteFill} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 16) + 8, paddingBottom: Math.max(insets.bottom, 24) + 20 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>OUR PRIVATE ARCADE</Text>
            <Text style={styles.title}>Games Lounge</Text>
          </View>
        </View>

        {/* Live Head-to-Head Anup vs Arya Win Tracker */}
        <LinearGradient
          colors={['rgba(244,63,142,0.22)', 'rgba(244,201,122,0.12)', 'rgba(18,8,34,0.92)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.scoreboardCard}
        >
          <View style={styles.scoreHeaderRow}>
            <Text style={styles.scoreEyebrow}>HEAD-TO-HEAD WIN RECORD</Text>
            {stats.currentStreak.winner && stats.currentStreak.count >= 2 && (
              <View style={styles.streakPill}>
                <Text style={styles.streakText}>
                  🔥 {stats.currentStreak.winner === 'anup' ? 'Anup' : 'Arya'} {stats.currentStreak.count} streak
                </Text>
              </View>
            )}
          </View>
          <View style={styles.scoreMainRow}>
            <View style={styles.playerStatCol}>
              <Text style={styles.playerStatLabel}>Anup</Text>
              <Text style={styles.playerStatNum}>{totals.anup}</Text>
              <Text style={styles.playerStatSub}>wins</Text>
            </View>
            <View style={styles.vsBadge}>
              <Text style={styles.vsText}>VS</Text>
              <Text style={styles.totalMatchesText}>{totals.totalMatches} played</Text>
            </View>
            <View style={styles.playerStatCol}>
              <Text style={[styles.playerStatLabel, { color: '#FDE68A' }]}>Arya</Text>
              <Text style={[styles.playerStatNum, { color: '#FDE68A' }]}>{totals.arya}</Text>
              <Text style={styles.playerStatSub}>wins</Text>
            </View>
          </View>
        </LinearGradient>

        <Text style={styles.subtitle}>
          Send a match invite anytime — Anup &amp; Arya can accept &amp; play long-distance on every game.
        </Text>

        {GAME_CARDS.map((g) => {
          const gs = stats[g.id];
          return (
            <TouchableOpacity
              key={g.route}
              activeOpacity={0.86}
              onPress={() => router.push(g.route as never)}
              style={styles.cardOuter}
            >
              <LinearGradient
                colors={g.colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.card}
              >
                <View style={styles.cardTop}>
                  <View style={[styles.badge, { borderColor: `${g.accent}80`, backgroundColor: `${g.accent}20` }]}>
                    <Text style={[styles.badgeText, { color: g.accent }]}>{g.badge}</Text>
                  </View>
                  <View style={[styles.playBtn, { backgroundColor: g.accent }]}>
                    <Text style={styles.playText}>PLAY</Text>
                  </View>
                </View>
                <View style={styles.bodyRow}>
                  <View style={styles.emojiTile}>
                    <Text style={styles.emoji}>{g.emoji}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.cardTitle}>{g.title}</Text>
                    <Text style={styles.cardDesc}>{g.desc}</Text>
                  </View>
                </View>
                <View style={styles.cardBottomRow}>
                  <View style={styles.tagRow}>
                    {g.tags.map((t) => (
                      <View key={t} style={styles.tag}>
                        <Text style={styles.tagText}>{t}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={styles.gameWinPill}>
                    Anup {gs.anup} – {gs.arya} Arya
                  </Text>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#06020E' },
  content: { paddingHorizontal: 18, gap: 13 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#F4C97A', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#FFF8ED', fontSize: 30, fontWeight: '800', fontFamily: SERIF },
  scoreboardCard: {
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.36)',
    gap: 10,
  },
  scoreHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scoreEyebrow: { color: '#F4C97A', fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  streakPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(244,63,142,0.24)' },
  streakText: { color: '#FFE4F0', fontSize: 10.5, fontWeight: '800' },
  scoreMainRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  playerStatCol: { alignItems: 'center', minWidth: 72 },
  playerStatLabel: { color: '#FF8BC2', fontSize: 13, fontWeight: '800' },
  playerStatNum: { color: '#FFF8ED', fontSize: 34, fontWeight: '900', lineHeight: 38 },
  playerStatSub: { color: '#CBB2CC', fontSize: 10.5, fontWeight: '700' },
  vsBadge: { alignItems: 'center', gap: 2 },
  vsText: { color: '#F4C97A', fontSize: 14, fontWeight: '900', letterSpacing: 1.5 },
  totalMatchesText: { color: '#BFA2C2', fontSize: 10.5, fontWeight: '600' },
  subtitle: { color: '#D3BCD0', fontSize: 12.5, lineHeight: 18 },
  cardOuter: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  card: { padding: 16, gap: 11 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  badgeText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  playBtn: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: 999 },
  playText: { color: '#081018', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  bodyRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  emojiTile: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  emoji: { fontSize: 27 },
  cardTitle: { color: '#FFF8ED', fontSize: 20, fontWeight: '800', fontFamily: SERIF },
  cardDesc: { color: 'rgba(255,248,237,0.82)', fontSize: 12, lineHeight: 17 },
  cardBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  tagText: { color: '#FFF8ED', fontSize: 10, fontWeight: '700' },
  gameWinPill: { color: '#FDE68A', fontSize: 11, fontWeight: '800' },
});
