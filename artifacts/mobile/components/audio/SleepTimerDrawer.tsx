import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AppIcon from '@/components/AppIcon';
import {
  SLEEP_TIMER_PRESETS,
  formatSleepTimerRemaining,
  type SleepTimerPresetId,
  type SleepTimerState,
} from '@/services/audio/AudioPlaybackFeatures';

interface SleepTimerDrawerProps {
  timer: SleepTimerState;
  onSelectPreset: (preset: SleepTimerPresetId) => void;
}

export function useSleepTimerLabel(timer: SleepTimerState): string {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (timer.mode !== 'minutes' || !timer.endsAtMs) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer.endsAtMs, timer.mode]);

  return formatSleepTimerRemaining(timer, nowMs);
}

export default function SleepTimerDrawer({ timer, onSelectPreset }: SleepTimerDrawerProps) {
  const countdown = useSleepTimerLabel(timer);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <AppIcon name="moon" size={14} color="#F5D28A" />
          <Text style={styles.title}>Sleep Timer</Text>
        </View>
        <Text style={styles.statusText}>
          {timer.mode === 'off' ? 'Inactive' : `Pauses in ${countdown}`}
        </Text>
      </View>

      <View style={styles.presetGrid}>
        {SLEEP_TIMER_PRESETS.map((preset) => {
          const active =
            (preset.id === 'off' && timer.mode === 'off') ||
            (preset.id === 'end-of-track' && timer.mode === 'end-of-track') ||
            (timer.mode === 'minutes' && `${timer.durationMinutes}m` === preset.id);
          return (
            <TouchableOpacity
              key={preset.id}
              onPress={() => onSelectPreset(preset.id)}
              activeOpacity={0.82}
              style={[styles.presetBtn, active && styles.presetBtnActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Sleep timer ${preset.label}`}
            >
              <Text style={[styles.presetText, active && styles.presetTextActive]}>
                {preset.shortLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(18, 4, 28, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.30)',
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    color: '#F5D28A',
    fontSize: 12,
    fontWeight: '800',
  },
  statusText: {
    color: '#E8BFD6',
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  presetBtnActive: {
    backgroundColor: 'rgba(245, 210, 138, 0.18)',
    borderColor: 'rgba(245, 210, 138, 0.65)',
  },
  presetText: {
    color: '#D5ABC4',
    fontSize: 11.5,
    fontWeight: '700',
  },
  presetTextActive: {
    color: '#F5D28A',
  },
});
