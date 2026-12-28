/**
 * Gift-wrap ribbon collar, center knot, twin satin/velvet bow loops, tails,
 * and optional keepsake gift tag anchored cleanly around the bouquet stem binding point.
 */
import React, { useEffect, useRef } from 'react';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { getRibbonDefinition } from '@/services/flowers/flowerCatalog';
import type { RibbonConfig } from '@/services/flowers/flowerBouquetModel';

export const FlowerRibbonSvg = React.memo(function FlowerRibbonSvg({
  ribbon,
  scale = 1,
  revealDelayMs,
  speedScale,
  reducedMotion,
  paused,
  replayKey,
}: {
  ribbon: RibbonConfig;
  scale?: number;
  revealDelayMs: number;
  speedScale: number;
  reducedMotion: boolean;
  paused: boolean;
  replayKey: number;
}) {
  const def = getRibbonDefinition(ribbon.colorId);
  const wrapProgress = useSharedValue(reducedMotion ? 1 : 0);
  const bowProgress = useSharedValue(reducedMotion ? 1 : 0);
  const lastReplayRef = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion) {
      wrapProgress.value = 1;
      bowProgress.value = 1;
      lastReplayRef.current = replayKey;
      return;
    }
    if (paused) {
      cancelAnimation(wrapProgress);
      cancelAnimation(bowProgress);
      return;
    }
    const replayChanged = lastReplayRef.current !== replayKey;
    if (!replayChanged && wrapProgress.value >= 0.98 && bowProgress.value >= 0.98) {
      return;
    }
    if (replayChanged) {
      wrapProgress.value = 0;
      bowProgress.value = 0;
      lastReplayRef.current = replayKey;
    }
    const delay = replayChanged ? revealDelayMs : 0;

    wrapProgress.value = withDelay(
      delay,
      withTiming(1, {
        duration: Math.round((replayChanged ? 420 : 220) * speedScale),
        easing: Easing.out(Easing.cubic),
      }),
    );
    bowProgress.value = withDelay(
      delay + Math.round((replayChanged ? 180 : 60) * speedScale),
      withTiming(1, {
        duration: Math.round((replayChanged ? 520 : 240) * speedScale),
        easing: Easing.out(Easing.back(1.35)),
      }),
    );

    return () => {
      cancelAnimation(wrapProgress);
      cancelAnimation(bowProgress);
    };
  }, [
    bowProgress,
    paused,
    reducedMotion,
    replayKey,
    revealDelayMs,
    speedScale,
    wrapProgress,
  ]);

  const wrapStyle = useAnimatedStyle(() => ({
    opacity: wrapProgress.value,
    transform: [{ scaleX: interpolate(wrapProgress.value, [0, 1], [0.25, 1]) }],
  }));

  const bowStyle = useAnimatedStyle(() => ({
    opacity: bowProgress.value,
    transform: [{ scale: interpolate(bowProgress.value, [0, 1], [0.25, 1]) }],
  }));

  const width = Math.round(138 * scale);
  const height = Math.round(112 * scale);
  const tagText = (ribbon.giftTagText ?? '').trim().slice(0, 18);
  const shimmerOpacity =
    ribbon.finish === 'shimmer' ? 0.85 : ribbon.finish === 'satin' ? 0.52 : 0.16;

  return (
    <Animated.View
      pointerEvents="none"
      style={[{ width, height, alignItems: 'center', justifyContent: 'center' }, wrapStyle]}
    >
      <Svg width={width} height={height} viewBox="-69 -32 138 112">
        <Defs>
          <SvgLinearGradient id={`rib-${def.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={def.highlight} />
            <Stop offset="45%" stopColor={def.primary} />
            <Stop offset="100%" stopColor={def.secondary} />
          </SvgLinearGradient>
        </Defs>

        {/* Flowing Ribbon Tails */}
        <Path
          d="M-6,4 C-14,24 -25,45 -32,68 L-19,60 L-12,73 C-6,49 -2,28 -1,6 Z"
          fill={def.secondary}
          stroke={def.shadow}
          strokeWidth={0.8}
        />
        <Path
          d="M6,4 C14,24 25,45 32,68 L19,60 L12,73 C6,49 2,28 1,6 Z"
          fill={`url(#rib-${def.id})`}
          stroke={def.shadow}
          strokeWidth={0.8}
        />

        {/* Stem Collar Wrap */}
        <Rect
          x={-16}
          y={-9}
          width={32}
          height={15}
          rx={6}
          fill={`url(#rib-${def.id})`}
          stroke={def.shadow}
          strokeWidth={0.9}
        />
        <Path
          d="M-12,-4 L12,-4"
          stroke={def.highlight}
          strokeWidth={1.6}
          strokeLinecap="round"
          opacity={shimmerOpacity}
        />
      </Svg>

      {ribbon.showBow && (
        <Animated.View
          style={[{ position: 'absolute', width, height }, bowStyle]}
        >
          <Svg width={width} height={height} viewBox="-69 -32 138 112">
            {/* Left Loop */}
            <Path
              d="M-4,-2 C-24,-24 -46,-16 -42,-2 C-39,12 -18,12 -4,2 Z"
              fill={def.primary}
              stroke={def.shadow}
              strokeWidth={0.9}
            />
            <Path
              d="M-10,-3 C-23,-14 -34,-10 -32,-2"
              fill="none"
              stroke={def.highlight}
              strokeWidth={1.5}
              strokeLinecap="round"
              opacity={shimmerOpacity}
            />
            {/* Right Loop */}
            <Path
              d="M4,-2 C24,-24 46,-16 42,-2 C39,12 18,12 4,2 Z"
              fill={def.primary}
              stroke={def.shadow}
              strokeWidth={0.9}
            />
            <Path
              d="M10,-3 C23,-14 34,-10 32,-2"
              fill="none"
              stroke={def.highlight}
              strokeWidth={1.5}
              strokeLinecap="round"
              opacity={shimmerOpacity}
            />
            {/* Center Knot */}
            <Rect
              x={-8}
              y={-9}
              width={16}
              height={16}
              rx={5.5}
              fill={def.secondary}
              stroke={def.highlight}
              strokeWidth={0.85}
            />

            {/* Optional Keepsake Gift Tag */}
            {ribbon.showGiftTag && tagText.length > 0 && (
              <Path
                d="M6,5 Q19,14 21,23"
                fill="none"
                stroke={def.highlight}
                strokeWidth={1.1}
              />
            )}
            {ribbon.showGiftTag && tagText.length > 0 && (
              <Path
                d="M16,22 L54,22 L61,32 L54,42 L16,42 Z"
                fill="#FFFDF8"
                stroke={def.secondary}
                strokeWidth={1}
              />
            )}
            {ribbon.showGiftTag && tagText.length > 0 && (
              <Circle cx={21} cy={32} r={1.8} fill={def.secondary} />
            )}
            {ribbon.showGiftTag && tagText.length > 0 && (
              <SvgText
                x={41}
                y={35}
                fontSize={7.2}
                fontWeight="700"
                fill={def.tagText}
                textAnchor="middle"
              >
                {tagText.slice(0, 10)}
              </SvgText>
            )}
          </Svg>
        </Animated.View>
      )}
    </Animated.View>
  );
});
