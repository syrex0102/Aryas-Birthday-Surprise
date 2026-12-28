/**
 * Signature Sakura / Cherry-Blossom Petal Fall particle overlay.
 * Drives a bounded pool of softly notched SVG petals exclusively through
 * Reanimated UI-thread shared values (sine breeze drift, gentle tumbling,
 * staggered vertical descent, back/front depth separation, and auto-pause
 * on background/unmount/reduced-motion).
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

interface PetalSpec {
  id: number;
  depth: 'back' | 'front';
  startXFrac: number;
  swayAmp: number;
  swayFreq: number;
  fallDurationMs: number;
  delayMs: number;
  size: number;
  baseOpacity: number;
  initialRotDeg: number;
  spinDeg: number;
  fillColor: string;
  edgeColor: string;
}

const PETAL_PALETTE = [
  { fill: '#FFD1E2', edge: '#F7A1C4' },
  { fill: '#FFE5EF', edge: '#FBC2DA' },
  { fill: '#FFF5F8', edge: '#F5CADB' },
  { fill: '#FFC2D9', edge: '#EB88B2' },
] as const;

const SingleFallingPetal = React.memo(function SingleFallingPetal({
  spec,
  stageWidth,
  stageHeight,
  paused,
}: {
  spec: PetalSpec;
  stageWidth: number;
  stageHeight: number;
  paused: boolean;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (paused) {
      cancelAnimation(progress);
      return;
    }
    progress.value = 0;
    progress.value = withDelay(
      spec.delayMs,
      withRepeat(
        withTiming(1, {
          duration: spec.fallDurationMs,
          easing: Easing.linear,
        }),
        -1,
        false,
      ),
    );
    return () => {
      cancelAnimation(progress);
    };
  }, [paused, progress, spec.delayMs, spec.fallDurationMs]);

  const animStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const xBase = spec.startXFrac * stageWidth;
    const windDrift = Math.sin(t * Math.PI * 2 * spec.swayFreq + spec.id) * spec.swayAmp;
    const breezeBias = t * 18;
    const y = -26 + t * (stageHeight + 52);
    const fadeIn = t < 0.12 ? t / 0.12 : 1;
    const fadeOut = t > 0.84 ? Math.max(0, (1 - t) / 0.16) : 1;
    const rotZ = spec.initialRotDeg + t * spec.spinDeg;
    const flutterScaleY = 0.58 + Math.abs(Math.cos(t * Math.PI * 2.4 + spec.id)) * 0.42;

    return {
      opacity: spec.baseOpacity * fadeIn * fadeOut,
      transform: [
        { translateX: xBase + windDrift + breezeBias },
        { translateY: y },
        { rotate: `${rotZ}deg` },
        { scaleY: flutterScaleY },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.petalItem,
        { width: spec.size, height: spec.size },
        animStyle,
      ]}
    >
      <Svg width={spec.size} height={spec.size} viewBox="-12 -14 24 28">
        <Path
          d="M0,11 C-6,6 -9,-4 -5,-10 C-3,-13 -1,-12 0,-8 C1,-12 3,-13 5,-10 C9,-4 6,6 0,11 Z"
          fill={spec.fillColor}
          stroke={spec.edgeColor}
          strokeWidth={0.7}
        />
      </Svg>
    </Animated.View>
  );
});

export const SakuraPetalFallLayer = React.memo(function SakuraPetalFallLayer({
  petalCount,
  depthLayer,
  stageWidth,
  stageHeight,
  speedMultiplier = 1,
  active,
  paused,
}: {
  petalCount: number;
  depthLayer: 'back' | 'front';
  stageWidth: number;
  stageHeight: number;
  speedMultiplier?: number;
  active: boolean;
  paused: boolean;
}) {
  const specs = useMemo<PetalSpec[]>(() => {
    if (!active || petalCount <= 0) return [];
    const safeTotal = Math.max(0, Math.min(26, Math.round(petalCount)));
    const list: PetalSpec[] = [];
    for (let i = 0; i < safeTotal; i++) {
      const layer: 'back' | 'front' = i % 3 === 0 ? 'back' : 'front';
      if (layer !== depthLayer) continue;

      const palette = PETAL_PALETTE[i % PETAL_PALETTE.length];
      // Golden-ratio distribution keeps horizontal spawn natural without vertical lanes
      const startXFrac = ((i * 0.6180339887) % 0.92) + 0.04;
      const swayAmp = (layer === 'back' ? 14 : 22) + (i % 5) * 4;
      const swayFreq = 1.1 + (i % 3) * 0.35;
      const baseDur = layer === 'back' ? 7600 : 6200;
      const fallDurationMs = Math.round((baseDur + (i % 6) * 650) / Math.max(0.5, speedMultiplier));
      const delayMs = ((i * 530) % fallDurationMs);
      const size = layer === 'back' ? 11 + (i % 4) * 1.5 : 14 + (i % 5) * 2.1;
      const baseOpacity = layer === 'back' ? 0.46 + (i % 3) * 0.07 : 0.72 + (i % 3) * 0.08;

      list.push({
        id: i,
        depth: layer,
        startXFrac,
        swayAmp,
        swayFreq,
        fallDurationMs,
        delayMs,
        size,
        baseOpacity,
        initialRotDeg: (i * 47) % 360,
        spinDeg: (i % 2 === 0 ? 1 : -1) * (150 + (i % 4) * 55),
        fillColor: palette.fill,
        edgeColor: palette.edge,
      });
    }
    return list;
  }, [active, depthLayer, petalCount, speedMultiplier]);

  if (!active || specs.length === 0 || stageWidth <= 0 || stageHeight <= 0) {
    return null;
  }

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.container]}>
      {specs.map((spec) => (
        <SingleFallingPetal
          key={`${depthLayer}-${spec.id}`}
          spec={spec}
          stageWidth={stageWidth}
          stageHeight={stageHeight}
          paused={paused}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  petalItem: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});
