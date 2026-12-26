import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { usePlaybackProgress } from '@/context/PlaybackProgressStore';
import { clampSeekPosition, formatAudioTime } from '@/services/audio/soundtrackCatalog';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

interface AudioSeekBarProps {
  durationFallbackSec: number;
  disabled?: boolean;
  compact?: boolean;
  onSeek: (seconds: number) => Promise<void> | void;
  accentColor?: string;
}

const THUMB_HALO_SIZE = 22;

export default function AudioSeekBar({
  durationFallbackSec,
  disabled = false,
  compact = false,
  onSeek,
  accentColor = '#FF69B4',
}: AudioSeekBarProps) {
  const theme = useSanctuaryTheme();
  const progress = usePlaybackProgress();
  const [barWidth, setBarWidth] = useState(0);
  const [dragRatio, setDragRatio] = useState<number | null>(null);

  const trackWidthSV = useSharedValue(0);
  const ratioSV = useSharedValue(0);
  const isDraggingSV = useSharedValue(false);
  const lastDragUiAtRef = useRef(0);

  const effectiveDuration =
    progress.duration > 0 ? progress.duration : Math.max(0, durationFallbackSec);

  const externalRatio = useMemo(() => {
    if (disabled || effectiveDuration <= 0) return 0;
    return Math.min(1, Math.max(0, progress.currentTime / effectiveDuration));
  }, [disabled, effectiveDuration, progress.currentTime]);

  useEffect(() => {
    if (!isDraggingSV.value && dragRatio === null) {
      ratioSV.value = externalRatio;
    }
  }, [dragRatio, externalRatio, isDraggingSV, ratioSV]);

  const displayTime = useMemo(() => {
    if (disabled) return 0;
    if (dragRatio !== null && effectiveDuration > 0) {
      return dragRatio * effectiveDuration;
    }
    return Math.min(progress.currentTime, effectiveDuration || progress.currentTime);
  }, [disabled, dragRatio, effectiveDuration, progress.currentTime]);

  const updateDragPreview = useCallback((ratio: number) => {
    const now = Date.now();
    if (now - lastDragUiAtRef.current < 36) return;
    lastDragUiAtRef.current = now;
    setDragRatio(ratio);
  }, []);

  const clearDragPreview = useCallback(() => {
    setDragRatio(null);
  }, []);

  const commitRatio = useCallback(
    (ratio: number) => {
      setDragRatio(null);
      if (disabled || effectiveDuration <= 0) return;
      const target = clampSeekPosition(ratio * effectiveDuration, effectiveDuration);
      void onSeek(target);
    },
    [disabled, effectiveDuration, onSeek],
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(!disabled && effectiveDuration > 0)
      .activeOffsetX([-3, 3])
      .failOffsetY([-80, 80])
      .shouldCancelWhenOutside(false)
      .onBegin((event) => {
        const w = trackWidthSV.value;
        if (w <= 0) return;
        isDraggingSV.value = true;
        const r = Math.min(1, Math.max(0, event.x / w));
        ratioSV.value = r;
        runOnJS(updateDragPreview)(r);
      })
      .onUpdate((event) => {
        const w = trackWidthSV.value;
        if (w <= 0) return;
        const r = Math.min(1, Math.max(0, event.x / w));
        ratioSV.value = r;
        runOnJS(updateDragPreview)(r);
      })
      .onEnd((event) => {
        const w = trackWidthSV.value;
        const r = w > 0 ? Math.min(1, Math.max(0, event.x / w)) : ratioSV.value;
        ratioSV.value = r;
        isDraggingSV.value = false;
        runOnJS(commitRatio)(r);
      })
      .onFinalize(() => {
        if (isDraggingSV.value) {
          isDraggingSV.value = false;
          runOnJS(clearDragPreview)();
        }
      });

    const tap = Gesture.Tap()
      .enabled(!disabled && effectiveDuration > 0)
      .onEnd((event, success) => {
        if (!success) return;
        const w = trackWidthSV.value;
        if (w <= 0) return;
        const r = Math.min(1, Math.max(0, event.x / w));
        ratioSV.value = r;
        runOnJS(commitRatio)(r);
      });

    return Gesture.Race(pan, tap);
  }, [clearDragPreview, commitRatio, disabled, effectiveDuration, isDraggingSV, ratioSV, trackWidthSV, updateDragPreview]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.max(0, Math.min(1, ratioSV.value)) }],
  }));

  const thumbStyle = useAnimatedStyle(() => {
    const maxTravel = Math.max(0, trackWidthSV.value - THUMB_HALO_SIZE);
    const x = ratioSV.value * maxTravel;
    return {
      transform: [
        { translateX: x },
        { scale: isDraggingSV.value ? 1.24 : 1 },
      ],
    };
  });

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const w = event.nativeEvent.layout.width;
      trackWidthSV.value = w;
      setBarWidth((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
    },
    [trackWidthSV],
  );

  if (disabled) {
    return (
      <View style={compact ? styles.compactContainer : styles.container}>
        <View
          style={[
            styles.track,
            compact && styles.compactTrack,
            styles.disabledTrack,
            { backgroundColor: theme.dangerTint },
          ]}
        />
        <View style={styles.timeRow}>
          <Text style={[styles.timeTextMuted, { color: theme.textMuted }]}>0:00</Text>
          <Text style={[styles.timeTextMuted, { color: theme.textMuted }]}>Unavailable offline</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={compact ? styles.compactContainer : styles.container}>
      <GestureDetector gesture={gesture}>
        <Animated.View
          collapsable={false}
          onLayout={handleLayout}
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
          <View
            pointerEvents="none"
            style={[
              styles.track,
              compact && styles.compactTrack,
              {
                backgroundColor: theme.isLight
                  ? 'rgba(131, 24, 67, 0.14)'
                  : 'rgba(255, 224, 242, 0.16)',
                borderColor: theme.borderSubtle,
              },
            ]}
          >
            <Animated.View pointerEvents="none" style={[styles.fillWrap, fillStyle]}>
              <LinearGradient
                colors={[accentColor, theme.accentPrimary, theme.goldAccent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </View>
          {!compact && barWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.thumbHalo,
                { backgroundColor: `${accentColor}3A` },
                thumbStyle,
              ]}
            >
              <View style={[styles.thumb, { borderColor: accentColor }]} />
            </Animated.View>
          )}
        </Animated.View>
      </GestureDetector>

      <View style={styles.timeRow}>
        <Text style={[styles.timeText, compact && styles.compactTime, { color: theme.textSecondary }]}>
          {formatAudioTime(displayTime)}
        </Text>
        <Text style={[styles.timeText, compact && styles.compactTime, { color: theme.textSecondary }]}>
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
    height: 34,
    justifyContent: 'center',
    position: 'relative',
  },
  compactTouchArea: {
    height: 24,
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
    width: '100%',
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
    transformOrigin: 'left',
  },
  thumbHalo: {
    position: 'absolute',
    left: 0,
    top: (34 - THUMB_HALO_SIZE) / 2,
    width: THUMB_HALO_SIZE,
    height: THUMB_HALO_SIZE,
    borderRadius: THUMB_HALO_SIZE / 2,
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
