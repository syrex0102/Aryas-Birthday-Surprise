import React, { useCallback, useMemo, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import { evaluateAchievements } from '@/services/games/achievementsAndChallenges';
import { createEmptyArcadeStats, loadArcadeStats, type ArcadeStatsSnapshot } from '@/services/games/gameStatsStore';
import { loadTournaments, type TournamentRecord } from '@/services/tournaments/tournamentEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function AchievementsScreenContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { listeningStats } = useMusicPlayer();
  const { milestones, bucketItems } = useTwoPersonFeatures();

  const [stats, setStats] = useState<ArcadeStatsSnapshot>(createEmptyArcadeStats);
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);

  useFocusEffect(
    useCallback(() => {
      void Promise.all([loadArcadeStats(), loadTournaments()]).then(([s, t]) => {
        setStats(s);
        setTournaments(t);
      });
    }, []),
  );

  const list = useMemo(
    () =>
      evaluateAchievements({
        stats,
        tournaments,
        milestones,
        bucketItems,
        musicStats: listeningStats,
      }),
    [bucketItems, listeningStats, milestones, stats, tournaments],
  );

  const unlockedCount = list.filter((a) => a.unlocked).length;

  return (
    <LinearGradient colors={['#120420', '#24083C', '#080210']} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/player-profile' as never))}
            style={styles.iconBtn}
          >
            <Ionicons name="chevron-back" size={21} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>PRIVATE TWO-PLAYER MILESTONES</Text>
            <Text style={styles.title}>Achievements</Text>
          </View>
          <View style={styles.countPill}>
            <Text style={styles.countTxt}>{unlockedCount}/{list.length}</Text>
          </View>
        </View>

        <View style={{ gap: 10 }}>
          {list.map((ach) => {
            const pct = Math.round((ach.current / Math.max(1, ach.target)) * 100);
            return (
              <View key={ach.id} style={[styles.card, ach.unlocked && styles.cardUnlocked]}>
                <View style={[styles.badgeIcon, ach.unlocked && styles.badgeIconUnlocked]}>
                  <Ionicons
                    name={ach.unlocked ? 'trophy' : 'lock-closed-outline'}
                    size={20}
                    color={ach.unlocked ? '#1E092C' : '#C9A4BC'}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{ach.title}</Text>
                    <Text style={[styles.statusTxt, ach.unlocked && { color: '#FDE68A' }]}>
                      {ach.current}/{ach.target}
                    </Text>
                  </View>
                  <Text style={styles.cardSub}>{ach.description}</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: ach.unlocked ? '#F5D28A' : '#FF2D95' }]} />
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

export default function AchievementsScreen() {
  return (
    <PrivateContentGate sectionLabel="Achievements">
      <AchievementsScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(245,210,138,0.28)', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: '#FFF7ED', fontSize: 26, fontWeight: '900', fontFamily: SERIF },
  countPill: { paddingHorizontal: 12, height: 32, borderRadius: 12, backgroundColor: 'rgba(245,210,138,0.22)', borderWidth: 1, borderColor: '#F5D28A', alignItems: 'center', justifyContent: 'center' },
  countTxt: { color: '#FFF7ED', fontSize: 12.5, fontWeight: '900' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  cardUnlocked: { backgroundColor: 'rgba(245,210,138,0.12)', borderColor: '#F5D28A' },
  badgeIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  badgeIconUnlocked: { backgroundColor: '#F5D28A' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { color: '#FFF7FB', fontSize: 14.5, fontWeight: '800', fontFamily: SERIF },
  statusTxt: { color: '#C9A4BC', fontSize: 11.5, fontWeight: '800' },
  cardSub: { color: '#D4B6CA', fontSize: 12 },
  barTrack: { height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden', marginTop: 2 },
  barFill: { height: '100%', borderRadius: 3 },
});
