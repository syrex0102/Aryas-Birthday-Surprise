import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import { PlaybackProgressStore, usePlaybackProgress } from '@/context/PlaybackProgressStore';

interface LiveAudioWaveformProps {
  bins: number[] | null;
  isPlaying: boolean;
  appForeground?: boolean;
  accentColor?: string;
  height?: number;
  barCount?: number;
  loading?: boolean;
}

/**
 * Renders real PCM RMS amplitude envelope bars extracted natively from the active audio file.
 * Highlights progress up to the active playhead and animates subtly only when playing in foreground.
 */
export const LiveAudioWaveform = React.memo(function LiveAudioWaveform({
  bins,
  isPlaying,
  appForeground = true,
  accentColor = '#F5D28A',
  height = 38,
  barCount = 40,
  loading = false,
}: LiveAudioWaveformProps) {
  const { currentTime, duration } = usePlaybackProgress();
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const activeIdx = bins && bins.length > 0 ? Math.floor(progressRatio * bins.length) : -1;

  if (!bins || bins.length === 0) {
    return (
      <View
        style={[styles.emptyWrap, { height }]}
        accessibilityLabel={loading ? 'Reading track waveform' : 'Track waveform ready'}
      >
        <View style={styles.baselineRow}>
          {Array.from({ length: barCount }, (_, i) => {
            const passed = duration > 0 && i / barCount <= progressRatio;
            return (
              <View
                key={i}
                style={[
                  styles.bar,
                  {
                    height: 4,
                    backgroundColor: passed ? accentColor : 'rgba(255, 224, 240, 0.20)',
                  },
                ]}
              />
            );
          })}
        </View>
        {loading && (
          <Text style={styles.caption}>Analyzing song waveform…</Text>
        )}
      </View>
    );
  }

  // Resample native bins cleanly to requested display bar count
  const displayBins: number[] = [];
  for (let i = 0; i < barCount; i += 1) {
    const start = Math.floor((i / barCount) * bins.length);
    const end = Math.max(start + 1, Math.floor(((i + 1) / barCount) * bins.length));
    let peak = 0;
    for (let j = start; j < end && j < bins.length; j += 1) {
      if (bins[j] > peak) peak = bins[j];
    }
    displayBins.push(Math.min(1, Math.max(0.14, peak)));
  }

  const displayActiveIdx = Math.floor(progressRatio * barCount);
  const pulseActive = isPlaying && appForeground && !reduceMotion;
  const minBarHeight = Math.max(4, Math.round(height * 0.14));
  const maxBarHeight = Math.max(12, height - 4);

  return (
    <View
      style={[styles.container, { height }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Audio amplitude waveform"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progressRatio * 100) }}
    >
      <View style={styles.barsRow}>
        {displayBins.map((amp, i) => {
          const distanceFromPlayhead = Math.abs(i - displayActiveIdx);
          const isPlayhead = pulseActive && distanceFromPlayhead <= 1;
          const passed = i <= displayActiveIdx && activeIdx >= 0;
          const liveBoost = isPlayhead ? (distanceFromPlayhead === 0 ? 1.15 : 1.07) : 1;
          const barHeight = Math.min(
            maxBarHeight,
            Math.max(minBarHeight, Math.round((minBarHeight + amp * (maxBarHeight - minBarHeight)) * liveBoost)),
          );
          return (
            <View
              key={i}
              style={[
                styles.bar,
                {
                  height: barHeight,
                  backgroundColor: isPlayhead
                    ? '#FF62AE'
                    : passed
                      ? accentColor
                      : 'rgba(255, 224, 240, 0.24)',
                  opacity: isPlayhead ? 1 : passed ? 0.94 : 0.72,
                },
              ]}
            />
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    justifyContent: 'center',
  },
  emptyWrap: {
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  baselineRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  barsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Platform.OS === 'web' ? 3 : 2,
  },
  bar: {
    flex: 1,
    minWidth: 2,
    maxWidth: 6,
    borderRadius: 99,
  },
  caption: {
    color: 'rgba(247, 216, 236, 0.72)',
    fontSize: 10,
    fontWeight: '600',
  },
});
