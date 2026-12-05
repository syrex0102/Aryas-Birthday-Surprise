import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { usePlaybackProgress } from '@/context/PlaybackProgressStore';
import { clampSeekPosition, formatAudioTime } from '@/services/audio/soundtrackCatalog';

interface AudioSeekBarProps {
  durationFallbackSec: number;
  disabled?: boolean;
  compact?: boolean;
  onSeek: (seconds: number) => Promise<void> | void;
  accentColor?: string;
}

export default function AudioSeekBar({
  durationFallbackSec,
  disabled = false,
  compact = false,
  onSeek,
  accentColor = '#FF69B4',
}: AudioSeekBarProps) {
  const progress = usePlaybackProgress();
  const [barWidth, setBarWidth] = useState(0);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const widthRef = useRef(0);

  const effectiveDuration =
    progress.duration > 0 ? progress.duration : Math.max(0, durationFallbackSec);

  const displayTime = useMemo(() => {
    if (disabled) return 0;
    if (dragRatio !== null && effectiveDuration > 0) {
      return dragRatio * effectiveDuration;
    }
    return Math.min(progress.currentTime, effectiveDuration || progress.currentTime);
  }, [disabled, dragRatio, effectiveDuration, progress.currentTime]);

  const progressRatio = useMemo(() => {
    if (disabled || effectiveDuration <= 0) return 0;
    if (dragRatio !== null) return dragRatio;
    return Math.min(1, Math.max(0, progress.currentTime / effectiveDuration));
  }, [disabled, dragRatio, effectiveDuration, progress.currentTime]);

  const ratioFromEvent = useCallback((event: GestureResponderEvent) => {
    const w = widthRef.current;
    if (w <= 0) return 0;
    return Math.min(1, Math.max(0, event.nativeEvent.locationX / w));
  }, []);

  const commitRatio = useCallback(
    (ratio: number) => {
      if (disabled || effectiveDuration <= 0) return;
      const target = clampSeekPosition(ratio * effectiveDuration, effectiveDuration);
      void onSeek(target);
    },
    [disabled, effectiveDuration, onSeek],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled && effectiveDuration > 0,
        onMoveShouldSetPanResponder: () => !disabled && effectiveDuration > 0,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          setDragRatio(ratioFromEvent(event));
        },
        onPanResponderMove: (event) => {
          setDragRatio(ratioFromEvent(event));
        },
        onPanResponderRelease: (event) => {
          const finalRatio = ratioFromEvent(event);
          setDragRatio(null);
          commitRatio(finalRatio);
        },
        onPanResponderTerminate: () => {
          setDragRatio(null);
        },
      }),
    [commitRatio, disabled, effectiveDuration, ratioFromEvent],
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    widthRef.current = w;
    setBarWidth(w);
  }, []);

  const thumbLeft = barWidth > 0 ? Math.max(0, Math.min(barWidth - 14, barWidth * progressRatio - 7)) : 0;

  if (disabled) {
    return (
      <View style={compact ? styles.compactContainer : styles.container}>
        <View style={[styles.track, compact && styles.compactTrack, styles.disabledTrack]} />
        <View style={styles.timeRow}>
          <Text style={styles.timeTextMuted}>0:00</Text>
          <Text style={styles.timeTextMuted}>Unavailable offline</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={compact ? styles.compactContainer : styles.container}>
      <View
        onLayout={handleLayout}
        {...panResponder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Playback seek bar"
        accessibilityValue={{
          min: 0,
          max: Math.round(effectiveDuration),
          now: Math.round(displayTime),
        }}
        style={[styles.touchArea, compact && styles.compactTouchArea]}
      >
        <View style={[styles.track, compact && styles.compactTrack]}>
          <View style={[styles.fillWrap, { width: `${Math.round(progressRatio * 1000) / 10}%` }]}>
            <LinearGradient
              colors={[accentColor, '#FF68BE', '#FFD6EB']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
        </View>
        {!compact && barWidth > 0 && (
          <View
            pointerEvents="none"
            style={[
              styles.thumbHalo,
              dragRatio !== null && styles.thumbActive,
              { left: thumbLeft },
            ]}
          >
            <View style={[styles.thumb, { borderColor: accentColor }]} />
          </View>
        )}
      </View>

      <View style={styles.timeRow}>
        <Text style={[styles.timeText, compact && styles.compactTime]}>
          {formatAudioTime(displayTime)}
        </Text>
        <Text style={[styles.timeText, compact && styles.compactTime]}>
          {formatAudioTime(effectiveDuration)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  compactContainer: {
    width: '100%',
    marginTop: 6,
  },
  touchArea: {
    height: 30,
    justifyContent: 'center',
    position: 'relative',
  },
  compactTouchArea: {
    height: 20,
  },
  track: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 224, 242, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  compactTrack: {
    height: 4.5,
  },
  disabledTrack: {
    backgroundColor: 'rgba(255, 105, 180, 0.14)',
    marginVertical: 8,
  },
  fillWrap: {
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
  },
  thumbHalo: {
    position: 'absolute',
    top: 5,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 140, 203, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: '#FFF5FA',
    borderWidth: 2,
  },
  thumbActive: {
    transform: [{ scale: 1.22 }],
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  timeText: {
    color: '#F4BCDB',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
  compactTime: {
    fontSize: 10.5,
  },
  timeTextMuted: {
    color: '#9C6886',
    fontSize: 11,
  },
});
