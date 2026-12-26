import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { triggerCelebration } from '@/services/features/celebrationBus';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import {
  createDefaultDailyChallengeState,
  getDailyChallengeForDate,
  loadDailyChallengeState,
  saveDailyChallengeState,
  type DailyChallengeState,
} from '@/services/games/achievementsAndChallenges';

export function DailyChallengeCard({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const privateSpace = useOptionalPrivateSpace();
  const theme = useSanctuaryTheme();
  const myRole = privateSpace?.identity?.role === 'paired' ? 'arya' : 'anup';
  const def = getDailyChallengeForDate();
  const [state, setState] = useState<DailyChallengeState>(createDefaultDailyChallengeState);

  useEffect(() => {
    void loadDailyChallengeState().then(setState);
  }, []);

  const persist = useCallback((next: DailyChallengeState) => {
    setState(next);
    void saveDailyChallengeState(next);
  }, []);

  const isSkippedToday = state.skippedDayKeys.includes(def.dayKey);
  const anupDone = state.anupCompletedDayKeys.includes(def.dayKey);
  const aryaDone = state.aryaCompletedDayKeys.includes(def.dayKey);
  const myDone = myRole === 'anup' ? anupDone : aryaDone;

  const handleToggleDone = () => {
    const arrKey = myRole === 'anup' ? 'anupCompletedDayKeys' : 'aryaCompletedDayKeys';
    const current = state[arrKey];
    const nextList = current.includes(def.dayKey)
      ? current.filter((d) => d !== def.dayKey)
      : [...current, def.dayKey];
    const next = { ...state, dayKey: def.dayKey, [arrKey]: nextList };
    persist(next);
    if (!current.includes(def.dayKey)) {
      triggerCelebration({
        id: `dc-${def.dayKey}-${myRole}`,
        title: 'Daily Challenge Complete!',
        subtitle: def.title,
        accent: '#5EEAD4',
      });
    }
  };

  if (state.disabled) {
    return (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={styles.rowBetween}>
          <Text style={[styles.mutedTxt, { color: theme.textMuted }]}>Daily Two-Player Challenges are paused</Text>
          <TouchableOpacity
            onPress={() => persist({ ...state, disabled: false })}
            style={[styles.smallBtn, { backgroundColor: theme.accentSoftBg }]}
          >
            <Text style={[styles.smallBtnTxt, { color: theme.accentChipText }]}>Enable</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      <View style={styles.rowBetween}>
        <View style={styles.badge}>
          <Ionicons name="sparkles" size={11} color={theme.goldAccent} />
          <Text style={[styles.badgeTxt, { color: theme.goldAccent }]}>DAILY CHALLENGE · {def.dayKey}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <TouchableOpacity
            onPress={() =>
              persist({
                ...state,
                skippedDayKeys: isSkippedToday
                  ? state.skippedDayKeys.filter((d) => d !== def.dayKey)
                  : [...state.skippedDayKeys, def.dayKey],
              })
            }
            style={[styles.ghostChip, { backgroundColor: theme.surfaceInput }]}
          >
            <Text style={[styles.ghostChipTxt, { color: theme.textSecondary }]}>{isSkippedToday ? 'Unskip' : 'Skip'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => persist({ ...state, disabled: true })}
            style={[styles.ghostChip, { backgroundColor: theme.surfaceInput }]}
          >
            <Text style={[styles.ghostChipTxt, { color: theme.textSecondary }]}>Pause</Text>
          </TouchableOpacity>
        </View>
      </View>

      {isSkippedToday ? (
        <Text style={[styles.mutedTxt, { color: theme.textMuted }]}>
          Today&apos;s optional challenge ({def.title}) is skipped — zero streak penalty!
        </Text>
      ) : (
        <>
          <Text style={[styles.title, { color: theme.textPrimary }]}>{def.title}</Text>
          {!compact && <Text style={[styles.desc, { color: theme.textSecondary }]}>{def.description}</Text>}
          <View style={styles.statusRow}>
            <View
              style={[
                styles.playerPill,
                { backgroundColor: theme.surfaceInput },
                anupDone && { backgroundColor: theme.successTint, borderWidth: 1, borderColor: theme.successText },
              ]}
            >
              <Text style={[styles.playerPillTxt, { color: anupDone ? theme.successText : theme.textSecondary }]}>
                Anup: {anupDone ? 'Done ✓' : 'Open'}
              </Text>
            </View>
            <View
              style={[
                styles.playerPill,
                { backgroundColor: theme.surfaceInput },
                aryaDone && { backgroundColor: theme.successTint, borderWidth: 1, borderColor: theme.successText },
              ]}
            >
              <Text style={[styles.playerPillTxt, { color: aryaDone ? theme.successText : theme.textSecondary }]}>
                Arya: {aryaDone ? 'Done ✓' : 'Open'}
              </Text>
            </View>
          </View>
          <View style={styles.btnRow}>
            <TouchableOpacity
              onPress={() => router.push(def.routePath as never)}
              style={[styles.primaryBtn, { backgroundColor: theme.accentGradient[0] }]}
            >
              <Text style={[styles.primaryBtnTxt, { color: theme.textOnAccent }]}>{def.ctaLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleToggleDone}
              style={[
                styles.secondaryBtn,
                { backgroundColor: myDone ? '#059669' : theme.accentSoftBg },
              ]}
            >
              <Text style={[styles.secondaryBtnTxt, { color: myDone ? '#FFFFFF' : theme.accentChipText }]}>
                {myDone ? 'Completed ✓' : 'Mark Done'}
              </Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    padding: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(253,230,138,0.28)',
    gap: 8,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  badgeTxt: { color: '#FDE68A', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  ghostChip: {
    paddingHorizontal: 9,
    height: 26,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostChipTxt: { color: '#E2D4EE', fontSize: 10.5, fontWeight: '700' },
  smallBtn: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(253,230,138,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnTxt: { color: '#FDE68A', fontSize: 11.5, fontWeight: '800' },
  title: { color: '#FFF7ED', fontSize: 16, fontWeight: '800' },
  desc: { color: '#D8B4FE', fontSize: 12, lineHeight: 17 },
  mutedTxt: { color: '#C4A6BA', fontSize: 12 },
  statusRow: { flexDirection: 'row', gap: 8 },
  playerPill: {
    flex: 1,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerPillDone: {
    backgroundColor: 'rgba(16,185,129,0.24)',
    borderWidth: 1,
    borderColor: '#34D399',
  },
  playerPillTxt: { color: '#FFF', fontSize: 11.5, fontWeight: '700' },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  primaryBtn: {
    flex: 1.2,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#C026D3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  secondaryBtn: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnDone: { backgroundColor: '#059669' },
  secondaryBtnTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
});
