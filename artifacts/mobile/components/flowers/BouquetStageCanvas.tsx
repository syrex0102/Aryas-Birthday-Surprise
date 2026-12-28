/**
 * Interactive Signature Flower Bouquet Theater Stage.
 * Executes the 10-step botanical growth and bouquet reveal choreography
 * (atmosphere -> glow/stars -> growing stems -> staggered leaves -> buds ->
 * per-variety blooming flowers -> arrangement -> ribbon/bow -> sakura petals ->
 * personalized message card reveal) cleanly across 60Hz and 120Hz Android screens
 * with zero black flicker and full background/reduced-motion safety.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  useAdaptivePerformance,
  useHighRefreshRateForGame,
} from '@/modules/adaptive-performance';
import {
  getFlowerSpecies,
  getFlowerTheme,
  getStemFoliagePalette,
  type StemFoliagePalette,
} from '@/services/flowers/flowerCatalog';
import {
  buildBouquetScenePlan,
  getSpeedTimeScale,
  resolveSakuraParticleBudget,
  type BouquetConfig,
  type ResolvedBloomNode,
} from '@/services/flowers/flowerBouquetModel';
import { AnimatedFlowerBloomHead } from '@/components/flowers/FlowerSpeciesSvg';
import { FlowerRibbonSvg } from '@/components/flowers/FlowerRibbonSvg';
import { SakuraPetalFallLayer } from '@/components/flowers/SakuraPetalFallLayer';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const SparkleNode = React.memo(function SparkleNode({
  x,
  y,
  size,
  color,
  delayMs,
  paused,
  reducedMotion,
}: {
  x: number;
  y: number;
  size: number;
  color: string;
  delayMs: number;
  paused: boolean;
  reducedMotion: boolean;
}) {
  const pulse = useSharedValue(reducedMotion ? 0.65 : 0.15);

  useEffect(() => {
    if (reducedMotion) {
      pulse.value = 0.65;
      return;
    }
    if (paused) {
      cancelAnimation(pulse);
      return;
    }
    pulse.value = 0.15;
    pulse.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(
          withTiming(0.95, { duration: 1300, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.2, { duration: 1300, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(pulse);
  }, [delayMs, paused, pulse, reducedMotion]);

  const style = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ scale: 0.72 + pulse.value * 0.35 }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: x, top: y, width: size, height: size }, style]}
    >
      <Svg width={size} height={size} viewBox="-12 -12 24 24">
        <Path
          d="M0,-10 L2.2,-2.2 L10,0 L2.2,2.2 L0,10 L-2.2,2.2 L-10,0 L-2.2,-2.2 Z"
          fill={color}
        />
      </Svg>
    </Animated.View>
  );
});

const AnimatedStemAndLeaves = React.memo(function AnimatedStemAndLeaves({
  node,
  stageWidth,
  stageHeight,
  stemPalette,
  speedScale,
  reducedMotion,
  paused,
  replayKey,
  quickDelayMs = null,
}: {
  node: ResolvedBloomNode;
  stageWidth: number;
  stageHeight: number;
  stemPalette: StemFoliagePalette;
  speedScale: number;
  reducedMotion: boolean;
  paused: boolean;
  replayKey: number;
  quickDelayMs?: number | null;
}) {
  const growProgress = useSharedValue(reducedMotion ? 1 : 0);
  const leafProgress = useSharedValue(reducedMotion ? 1 : 0);
  const replayKeyRef = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion) {
      growProgress.value = 1;
      leafProgress.value = 1;
      replayKeyRef.current = replayKey;
      return;
    }
    if (paused) {
      cancelAnimation(growProgress);
      cancelAnimation(leafProgress);
      return;
    }
    const replayChanged = replayKeyRef.current !== replayKey;
    if (!replayChanged && growProgress.value >= 0.98 && leafProgress.value >= 0.98) {
      return;
    }
    if (replayChanged) {
      growProgress.value = 0;
      leafProgress.value = 0;
      replayKeyRef.current = replayKey;
    }
    const useQuick = typeof quickDelayMs === 'number';
    const stemDelay = useQuick ? quickDelayMs : replayChanged ? node.stemDelayMs : 0;
    const leafDelay = useQuick ? quickDelayMs + 50 : replayChanged ? node.leafDelayMs : 0;
    const stemDur = useQuick ? 240 : Math.round(520 * speedScale);
    const leafDur = useQuick ? 200 : Math.round(440 * speedScale);

    growProgress.value = withDelay(
      stemDelay,
      withTiming(1, {
        duration: stemDur,
        easing: Easing.out(Easing.cubic),
      }),
    );
    leafProgress.value = withDelay(
      leafDelay,
      withTiming(1, {
        duration: leafDur,
        easing: Easing.out(Easing.back(1.25)),
      }),
    );
    return () => {
      cancelAnimation(growProgress);
      cancelAnimation(leafProgress);
    };
  }, [
    growProgress,
    leafProgress,
    node.leafDelayMs,
    node.stemDelayMs,
    paused,
    quickDelayMs,
    reducedMotion,
    replayKey,
    speedScale,
  ]);

  const species = getFlowerSpecies(node.speciesId);
  const isWoodySakura = species.leafStyle === 'blossom-twig';
  const strokeColor = isWoodySakura ? '#5C3A2E' : stemPalette.stemPrimary;

  // Tight SVG bounding box avoids allocating 18 full-stage offscreen SVG layers
  const xs = [node.baseX, node.controlX, node.headX - 32, node.headX + 30];
  const ys = [node.baseY, node.controlY, node.headY - 20, node.headY + 18];
  const minX = Math.max(0, Math.floor(Math.min(...xs) - 8));
  const minY = Math.max(0, Math.floor(Math.min(...ys) - 8));
  const maxX = Math.min(stageWidth, Math.ceil(Math.max(...xs) + 8));
  const maxY = Math.min(stageHeight, Math.ceil(Math.max(...ys) + 8));
  const boxW = Math.max(24, maxX - minX);
  const boxH = Math.max(24, maxY - minY);

  // GPU transform only (scaleY + anchored translateY) — zero Android Yoga layout passes
  const stemTransformStyle = useAnimatedStyle(() => {
    const p = growProgress.value;
    return {
      opacity: p <= 0.02 ? 0 : Math.min(1, p * 2.4),
      transform: [
        { translateY: (1 - p) * (boxH * 0.5) },
        { scaleY: 0.06 + p * 0.94 },
      ],
    };
  });

  const leafLeftStyle = useAnimatedStyle(() => ({
    opacity: leafProgress.value,
    transform: [
      { scale: interpolate(leafProgress.value, [0, 1], [0.2, 1]) },
      { rotate: `${interpolate(leafProgress.value, [0, 1], [18, 0])}deg` },
    ],
  }));

  const leafRightStyle = useAnimatedStyle(() => ({
    opacity: leafProgress.value,
    transform: [
      { scale: interpolate(leafProgress.value, [0, 1], [0.2, 1]) },
      { rotate: `${interpolate(leafProgress.value, [0, 1], [-18, 0])}deg` },
    ],
  }));

  // Compute point along quadratic Bezier at t for left & right leaf placements
  const evalQuad = (t: number) => {
    const mt = 1 - t;
    const x = mt * mt * node.baseX + 2 * mt * t * node.controlX + t * t * node.headX;
    const y = mt * mt * node.baseY + 2 * mt * t * node.controlY + t * t * node.headY;
    return { x, y };
  };

  const leftAnchor = evalQuad(node.leafLeftYRatio);
  const rightAnchor = evalQuad(node.leafRightYRatio);
  const leafPathLeft =
    species.leafStyle === 'broad-plumeria'
      ? 'M0,0 C-14,-4 -24,-15 -20,-24 C-11,-24 -2,-13 0,0 Z'
      : species.leafStyle === 'lance'
        ? 'M0,0 C-6,-10 -8,-25 -3,-32 C2,-23 3,-11 0,0 Z'
        : species.leafStyle === 'slender'
          ? 'M0,0 C-9,-3 -17,-10 -15,-16 C-8,-15 -2,-8 0,0 Z'
          : 'M0,0 C-13,-3 -20,-13 -15,-20 C-7,-20 -1,-10 0,0 Z';
  const leafPathRight =
    species.leafStyle === 'broad-plumeria'
      ? 'M0,0 C14,-4 24,-15 20,-24 C11,-24 2,-13 0,0 Z'
      : species.leafStyle === 'lance'
        ? 'M0,0 C6,-10 8,-25 3,-32 C-2,-23 -3,-11 0,0 Z'
        : species.leafStyle === 'slender'
          ? 'M0,0 C9,-3 17,-10 15,-16 C8,-15 2,-8 0,0 Z'
          : 'M0,0 C13,-3 20,-13 15,-20 C7,-20 1,-10 0,0 Z';

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: minX,
            top: minY,
            width: boxW,
            height: boxH,
          },
          stemTransformStyle,
        ]}
      >
        <Svg width={boxW} height={boxH} viewBox={`${minX} ${minY} ${boxW} ${boxH}`}>
          <Path
            d={`M ${node.baseX} ${node.baseY} Q ${node.controlX} ${node.controlY} ${node.headX} ${node.headY}`}
            stroke={strokeColor}
            strokeWidth={3.1 * Math.max(0.82, node.scale)}
            strokeLinecap="round"
            fill="none"
          />
          {node.clusterMode && (node.speciesId === 'chafa' || node.speciesId === 'sakura') && (
            <>
              <Path
                d={`M ${node.headX} ${node.headY + 12} Q ${node.headX - 18} ${node.headY - 2} ${node.headX - 28} ${node.headY - 16}`}
                stroke={strokeColor}
                strokeWidth={2}
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d={`M ${node.headX} ${node.headY + 14} Q ${node.headX + 16} ${node.headY + 4} ${node.headX + 26} ${node.headY + 12}`}
                stroke={strokeColor}
                strokeWidth={2}
                strokeLinecap="round"
                fill="none"
              />
            </>
          )}
        </Svg>
      </Animated.View>

      {/* Left Staggered Foliage */}
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: leftAnchor.x - 28,
            top: leftAnchor.y - 34,
            width: 56,
            height: 44,
          },
          leafLeftStyle,
        ]}
      >
        <Svg width={56} height={44} viewBox="-28 -34 56 44">
          <Path d={leafPathLeft} fill={stemPalette.leafFill} stroke={stemPalette.leafShadow} strokeWidth={0.7} />
          <Path d="M-1,-1 L-12,-14" stroke={stemPalette.leafVein} strokeWidth={0.7} opacity={0.7} />
        </Svg>
      </Animated.View>

      {/* Right Staggered Foliage */}
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: rightAnchor.x - 28,
            top: rightAnchor.y - 34,
            width: 56,
            height: 44,
          },
          leafRightStyle,
        ]}
      >
        <Svg width={56} height={44} viewBox="-28 -34 56 44">
          <Path d={leafPathRight} fill={stemPalette.leafFill} stroke={stemPalette.leafShadow} strokeWidth={0.7} />
          <Path d="M1,-1 L12,-14" stroke={stemPalette.leafVein} strokeWidth={0.7} opacity={0.7} />
        </Svg>
      </Animated.View>
    </View>
  );
});

export interface BouquetStageCanvasProps {
  bouquet: BouquetConfig;
  stageWidth: number;
  stageHeight?: number;
  replayKey?: number;
  paused?: boolean;
  isScreenActive?: boolean;
  reducedMotionOverride?: boolean;
  showMessageCard?: boolean;
  compactPreview?: boolean;
  onRevealComplete?: () => void;
}

export const BouquetStageCanvas = React.memo(function BouquetStageCanvas({
  bouquet,
  stageWidth,
  stageHeight = 350,
  replayKey = 1,
  paused = false,
  isScreenActive = true,
  reducedMotionOverride = false,
  showMessageCard = true,
  compactPreview = false,
  onRevealComplete,
}: BouquetStageCanvasProps) {
  useHighRefreshRateForGame();
  const perf = useAdaptivePerformance();
  const theme = getFlowerTheme(bouquet.themeId);
  const stemPalette = getStemFoliagePalette(bouquet.stemStyle);
  const reducedMotion = reducedMotionOverride;
  const effectivePaused = paused || !isScreenActive || !perf.appForeground;

  const scene = useMemo(
    () => buildBouquetScenePlan(bouquet, { width: stageWidth, height: stageHeight }),
    [bouquet, stageHeight, stageWidth],
  );
  const speedScale = getSpeedTimeScale(bouquet.speed);

  const particleBudget = useMemo(
    () =>
      resolveSakuraParticleBudget({
        enabled: bouquet.effects.sakuraPetalFall,
        tier: perf.tier,
        reducedMotion,
        lowEffectsMode: bouquet.effects.lowEffectsMode,
      }),
    [bouquet.effects.lowEffectsMode, bouquet.effects.sakuraPetalFall, perf.tier, reducedMotion],
  );

  const msgOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const glowScale = useSharedValue(reducedMotion ? 1 : 0.7);
  const glowOpacity = useSharedValue(reducedMotion ? 0.9 : 0);

  const ribbonRevealDelay = useMemo(() => {
    const maxBloom = scene.nodes.reduce((m, n) => Math.max(m, n.bloomDelayMs), 0);
    return maxBloom + Math.round(280 * speedScale);
  }, [scene.nodes, speedScale]);

  const msgRevealDelay = ribbonRevealDelay + Math.round(380 * speedScale);
  const stageRevealKeyRef = useRef<number | null>(null);
  const msgReplayKeyRef = useRef<number | null>(null);
  const seenNodeKeysRef = useRef<Set<string>>(new Set());
  const isIncrementalEdit = Boolean(compactPreview && stageRevealKeyRef.current === replayKey);

  useEffect(() => {
    stageRevealKeyRef.current = replayKey;
    seenNodeKeysRef.current = new Set(scene.nodes.map((n) => n.key));
  }, [replayKey, scene.nodes]);

  useEffect(() => {
    if (reducedMotion) {
      msgOpacity.value = 1;
      glowScale.value = 1;
      glowOpacity.value = 0.9;
      msgReplayKeyRef.current = replayKey;
      return;
    }
    if (effectivePaused) {
      cancelAnimation(msgOpacity);
      cancelAnimation(glowScale);
      cancelAnimation(glowOpacity);
      return;
    }
    if (
      compactPreview &&
      glowOpacity.value >= 0.85 &&
      msgOpacity.value >= 0.95 &&
      msgReplayKeyRef.current === replayKey
    ) {
      return;
    }
    msgReplayKeyRef.current = replayKey;
    msgOpacity.value = 0;
    glowScale.value = 0.72;
    glowOpacity.value = 0;

    glowOpacity.value = withDelay(
      compactPreview ? 0 : 120,
      withTiming(0.95, { duration: Math.round((compactPreview ? 320 : 900) * speedScale), easing: Easing.out(Easing.cubic) }),
    );
    glowScale.value = withDelay(
      compactPreview ? 0 : 120,
      withTiming(1, { duration: Math.round((compactPreview ? 360 : 1200) * speedScale), easing: Easing.out(Easing.cubic) }),
    );
    msgOpacity.value = withDelay(
      compactPreview ? 120 : msgRevealDelay,
      withTiming(1, { duration: Math.round((compactPreview ? 280 : 620) * speedScale), easing: Easing.out(Easing.cubic) }),
    );

    const doneTimer = setTimeout(() => {
      onRevealComplete?.();
    }, compactPreview ? 420 : scene.totalRevealDurationMs);

    return () => {
      clearTimeout(doneTimer);
      cancelAnimation(msgOpacity);
      cancelAnimation(glowScale);
      cancelAnimation(glowOpacity);
    };
  }, [
    compactPreview,
    effectivePaused,
    glowOpacity,
    glowScale,
    msgOpacity,
    msgRevealDelay,
    onRevealComplete,
    reducedMotion,
    replayKey,
    scene.totalRevealDurationMs,
    speedScale,
  ]);

  const msgStyle = useAnimatedStyle(() => ({
    opacity: msgOpacity.value,
    transform: [{ translateY: interpolate(msgOpacity.value, [0, 1], [10, 0]) }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
    transform: [{ scale: glowScale.value }],
  }));

  const sparkleAnchors = useMemo(() => {
    if (!bouquet.effects.sparkles || particleBudget.sparkleCount <= 0) return [];
    const list: Array<{ id: number; x: number; y: number; size: number; delayMs: number }> = [];
    for (let i = 0; i < particleBudget.sparkleCount; i++) {
      list.push({
        id: i,
        x: Math.round((((i * 0.618034) % 0.86) + 0.07) * stageWidth),
        y: Math.round((((i * 0.381966) % 0.78) + 0.06) * stageHeight),
        size: 10 + (i % 4) * 3,
        delayMs: i * 190,
      });
    }
    return list;
  }, [bouquet.effects.sparkles, particleBudget.sparkleCount, stageHeight, stageWidth]);

  const hasMessageText = Boolean(
    bouquet.message.message.trim() ||
      bouquet.message.recipientName.trim() ||
      bouquet.message.senderName.trim(),
  );

  const fontStyle =
    bouquet.message.typography === 'editorial-serif'
      ? { fontFamily: SERIF, fontStyle: 'normal' as const }
      : bouquet.message.typography === 'poetic-italic'
        ? { fontFamily: SERIF, fontStyle: 'italic' as const }
        : { fontFamily: undefined, fontStyle: 'normal' as const };

  const messageCardElement =
    showMessageCard && hasMessageText && !compactPreview ? (
      <Animated.View
        style={[
          styles.messageCardWrap,
          {
            backgroundColor: theme.cardBg,
            borderColor: theme.cardBorder,
          },
          msgStyle,
        ]}
      >
        {bouquet.message.recipientName.trim() ? (
          <Text style={[styles.recipientLine, { color: theme.accentColor }]}>
            For {bouquet.message.recipientName.trim()}
          </Text>
        ) : null}
        {bouquet.message.message.trim() ? (
          <Text style={[styles.messageBody, { color: theme.textPrimary }, fontStyle]}>
            {bouquet.message.message.trim()}
          </Text>
        ) : null}
        {(bouquet.message.senderName.trim() || bouquet.message.dateLabel.trim()) && (
          <View style={styles.signatureRow}>
            {bouquet.message.senderName.trim() ? (
              <Text style={[styles.signatureText, { color: theme.textSecondary }]}>
                — {bouquet.message.senderName.trim()}
              </Text>
            ) : (
              <View />
            )}
            {bouquet.message.dateLabel.trim() ? (
              <Text style={[styles.dateText, { color: theme.textSecondary }]}>
                {bouquet.message.dateLabel.trim()}
              </Text>
            ) : null}
          </View>
        )}
      </Animated.View>
    ) : null;

  return (
    <View
      collapsable={false}
      style={[
        styles.outerStage,
        {
          borderColor: theme.cardBorder,
        },
      ]}
    >
      <LinearGradient
        colors={theme.gradientColors}
        start={{ x: 0.12, y: 0 }}
        end={{ x: 0.88, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {bouquet.effects.vignetteFrame && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.vignetteBorder,
            { borderColor: theme.isDark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.45)' },
          ]}
        />
      )}

      {/* Optional message placed ABOVE bouquet */}
      {bouquet.message.placement === 'above' && messageCardElement}

      {/* Bouquet Visual Canvas */}
      <View
        style={{
          width: stageWidth,
          height: stageHeight,
          alignSelf: 'center',
          overflow: 'hidden',
        }}
      >
        {/* Subtle Backdrop Stars / Ambient Halo */}
        {bouquet.effects.ambientGlow && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.radialGlowWrap,
              {
                left: stageWidth * 0.5 - 125,
                top: stageHeight * 0.38 - 125,
              },
              glowStyle,
            ]}
          >
            <Svg width={250} height={250} viewBox="0 0 250 250">
              <Circle cx={125} cy={125} r={112} fill={theme.radialGlowColor} />
            </Svg>
          </Animated.View>
        )}

        {/* Behind-Bouquet Sakura Petal Fall */}
        <SakuraPetalFallLayer
          petalCount={compactPreview ? Math.min(8, particleBudget.petalCount) : particleBudget.petalCount}
          depthLayer="back"
          stageWidth={stageWidth}
          stageHeight={stageHeight}
          speedMultiplier={particleBudget.speedMultiplier}
          active={particleBudget.active}
          paused={effectivePaused}
        />

        {/* Twinkling Ambient Stars / Light Glints */}
        {(compactPreview ? sparkleAnchors.slice(0, 4) : sparkleAnchors).map((sp) => (
          <SparkleNode
            key={sp.id}
            x={sp.x}
            y={sp.y}
            size={sp.size}
            color={theme.starColor}
            delayMs={sp.delayMs}
            paused={effectivePaused}
            reducedMotion={reducedMotion}
          />
        ))}

        {/* Stems & Leaves */}
        {scene.nodes.map((node) => {
          const isQuickAdd = isIncrementalEdit && !seenNodeKeysRef.current.has(node.key);
          return (
            <AnimatedStemAndLeaves
              key={`st-${node.key}`}
              node={node}
              stageWidth={stageWidth}
              stageHeight={stageHeight}
              stemPalette={stemPalette}
              speedScale={speedScale}
              reducedMotion={reducedMotion}
              paused={effectivePaused}
              replayKey={replayKey}
              quickDelayMs={isQuickAdd ? 0 : null}
            />
          );
        })}

        {/* Empty State Placeholder inside Stage */}
        {scene.nodes.length === 0 && (
          <View style={styles.emptyStageOverlay}>
            <Text style={[styles.emptyStageTitle, { color: theme.textPrimary }]}>
              Choose flowers below to begin your bouquet
            </Text>
          </View>
        )}

        {/* Flowers arranged by botanical depth */}
        {scene.nodes.map((node) => {
          const box = Math.round(108 * node.scale);
          const isQuickAdd = isIncrementalEdit && !seenNodeKeysRef.current.has(node.key);
          return (
            <View
              key={`hd-${node.key}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: node.headX - box * 0.5,
                top: node.headY - box * 0.5,
                width: box,
                height: box,
              }}
            >
              <AnimatedFlowerBloomHead
                speciesId={node.speciesId}
                colorId={node.colorId}
                clusterMode={node.clusterMode}
                uid={`fl-${node.key}`}
                budDelayMs={isQuickAdd ? 0 : node.budDelayMs}
                bloomDelayMs={isQuickAdd ? 40 : node.bloomDelayMs}
                speedScale={speedScale}
                reducedMotion={reducedMotion}
                paused={effectivePaused}
                replayKey={replayKey}
                scale={node.scale}
                tiltDeg={node.tiltDeg}
                stemPalette={stemPalette}
              />
            </View>
          );
        })}

        {/* Wrapping Ribbon + Bow + Keepsake Gift Tag */}
        {scene.nodes.length > 0 && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: scene.bindingPoint.x - Math.round(69 * scene.ribbonScale),
              top: scene.bindingPoint.y - Math.round(18 * scene.ribbonScale),
            }}
          >
            <FlowerRibbonSvg
              ribbon={bouquet.ribbon}
              scale={scene.ribbonScale}
              revealDelayMs={compactPreview ? 0 : ribbonRevealDelay}
              speedScale={speedScale}
              reducedMotion={reducedMotion}
              paused={effectivePaused}
              replayKey={replayKey}
            />
          </View>
        )}

        {/* Foreground Sakura Petal Fall */}
        <SakuraPetalFallLayer
          petalCount={particleBudget.petalCount}
          depthLayer="front"
          stageWidth={stageWidth}
          stageHeight={stageHeight}
          speedMultiplier={particleBudget.speedMultiplier}
          active={particleBudget.active}
          paused={effectivePaused}
        />
      </View>

      {/* Optional message placed BELOW bouquet */}
      {bouquet.message.placement === 'below' && messageCardElement}
    </View>
  );
});

const styles = StyleSheet.create({
  outerStage: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    paddingBottom: 14,
  },
  vignetteBorder: {
    borderRadius: 24,
    borderWidth: 6,
  },
  radialGlowWrap: {
    position: 'absolute',
    width: 250,
    height: 250,
  },
  emptyStageOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyStageTitle: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  messageCardWrap: {
    marginHorizontal: 14,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 18,
    borderWidth: 1,
    gap: 6,
  },
  recipientLine: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  messageBody: {
    fontSize: 15,
    lineHeight: 22,
  },
  signatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  signatureText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  dateText: {
    fontSize: 11.5,
    opacity: 0.85,
  },
});
