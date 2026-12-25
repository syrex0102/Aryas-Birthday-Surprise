import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { usePlaybackProgress } from '@/context/PlaybackProgressStore';
import { useReducedMotion } from '@/hooks/useReducedMotion';

interface MusicEqualizerProps {
  active: boolean;
  color?: string;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

function EqualizerBar({
  active,
  delayMs,
  minScale,
  maxScale,
  height,
  width,
  color,
}: {
  active: boolean;
  delayMs: number;
  minScale: number;
  maxScale: number;
  height: number;
  width: number;
  color: string;
}) {
  const scale = useSharedValue(minScale);

  useEffect(() => {
    if (!active) {
      scale.value = withTiming(0.28, { duration: 180, easing: Easing.out(Easing.quad) });
      return;
    }
    scale.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(
          withTiming(maxScale, { duration: 340, easing: Easing.inOut(Easing.ease) }),
          withTiming(minScale, { duration: 340, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        false,
      ),
    );
  }, [active, delayMs, maxScale, minScale, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: scale.value }],
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: width / 2,
          backgroundColor: color,
        },
        animatedStyle,
      ]}
    />
  );
}

/**
 * Ultra-lightweight 3-bar GPU-composited audio visualizer.
 * Runs exclusively on the UI thread when `active` is true and halts immediately on pause/blur.
 */
export const MusicEqualizer = React.memo(function MusicEqualizer({
  active,
  color = '#FF8CCB',
  size = 'sm',
  style,
}: MusicEqualizerProps) {
  const reduceMotion = useReducedMotion();
  const isAnimating = active && !reduceMotion;
  const barHeight = size === 'md' ? 16 : 12;
  const barWidth = size === 'md' ? 3 : 2.5;
  const gap = size === 'md' ? 3 : 2;

  return (
    <View
      pointerEvents="none"
      style={[styles.eqRow, { height: barHeight, gap }, style]}
    >
      <EqualizerBar
        active={isAnimating}
        delayMs={0}
        minScale={0.32}
        maxScale={0.92}
        width={barWidth}
        height={barHeight}
        color={color}
      />
      <EqualizerBar
        active={isAnimating}
        delayMs={130}
        minScale={0.36}
        maxScale={1.0}
        width={barWidth}
        height={barHeight}
        color={color}
      />
      <EqualizerBar
        active={isAnimating}
        delayMs={240}
        minScale={0.28}
        maxScale={0.85}
        width={barWidth}
        height={barHeight}
        color={color}
      />
    </View>
  );
});

/**
 * Isolated leaf progress hairline subscribed to PlaybackProgressStore so host cards never re-render per tick.
 * Uses UI scaleX transform to eliminate Yoga layout recalculation on every tick.
 */
export const MiniProgressHairline = React.memo(function MiniProgressHairline({
  durationFallbackSec,
  visible = true,
  accentColor = '#FF4DA6',
}: {
  durationFallbackSec: number;
  visible?: boolean;
  accentColor?: string;
}) {
  const progress = usePlaybackProgress();
  if (!visible) return null;

  const duration = progress.duration > 0 ? progress.duration : Math.max(1, durationFallbackSec);
  const ratio = Math.min(1, Math.max(0, progress.currentTime / duration));

  return (
    <View pointerEvents="none" style={styles.hairlineTrack}>
      <View
        style={[
          styles.hairlineFill,
          {
            width: '100%',
            backgroundColor: accentColor,
            transformOrigin: 'left',
            transform: [{ scaleX: ratio }],
          },
        ]}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  eqRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  hairlineTrack: {
    width: '100%',
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  hairlineFill: {
    height: '100%',
  },
});
