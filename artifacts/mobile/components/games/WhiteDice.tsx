import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

const PIP_MAP: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

/**
 * Crisp 3D rounded white die with smooth tumbling roll animation.
 */
export const WhiteDice = React.memo(function WhiteDice({
  value,
  size = 48,
  rolling = false,
  dimmed = false,
}: {
  value: number;
  size?: number;
  rolling?: boolean;
  dimmed?: boolean;
}) {
  const spinAnim = useRef(new Animated.Value(0)).current;
  const bounceAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!rolling) {
      spinAnim.stopAnimation();
      bounceAnim.stopAnimation();
      Animated.parallel([
        Animated.spring(spinAnim, {
          toValue: 0,
          friction: 6,
          tension: 140,
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(bounceAnim, {
            toValue: 0.25,
            duration: 90,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.spring(bounceAnim, {
            toValue: 0,
            friction: 5,
            tension: 160,
            useNativeDriver: true,
          }),
        ]),
      ]).start();
      return;
    }

    const spinLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(spinAnim, { toValue: 1, duration: 95, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(spinAnim, { toValue: -1, duration: 95, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    const hopLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounceAnim, { toValue: 1, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(bounceAnim, { toValue: 0, duration: 120, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    spinLoop.start();
    hopLoop.start();
    return () => {
      spinLoop.stop();
      hopLoop.stop();
    };
  }, [rolling, spinAnim, bounceAnim]);

  const clamped = Math.max(1, Math.min(6, Math.round(value || 1)));
  const pips = PIP_MAP[clamped] ?? PIP_MAP[1];
  const pipRadius = clamped === 1 ? 11.5 : 8.5;

  const rotate = spinAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-24deg', '24deg'],
  });
  const scale = bounceAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.18],
  });
  const translateY = bounceAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -5],
  });

  return (
    <Animated.View
      style={[
        styles.diceWrap,
        {
          width: size,
          height: size,
          opacity: dimmed ? 0.52 : 1,
          transform: [{ translateY }, { rotate }, { scale }],
        },
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <SvgLinearGradient id="diceBody" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" />
            <Stop offset="76%" stopColor="#F1F5F9" />
            <Stop offset="100%" stopColor="#CBD5E1" />
          </SvgLinearGradient>
          <RadialGradient id="diceFace" cx="42%" cy="32%" r="72%">
            <Stop offset="0%" stopColor="#FFFFFF" />
            <Stop offset="78%" stopColor="#F8FAFC" />
            <Stop offset="100%" stopColor="#E2E8F0" />
          </RadialGradient>
        </Defs>
        <Rect x={6} y={9} width={88} height={86} rx={18} fill="rgba(15,23,42,0.22)" />
        <Rect x={5} y={4} width={90} height={88} rx={18} fill="url(#diceBody)" stroke="#94A3B8" strokeWidth={3} />
        <Rect x={12} y={10} width={76} height={74} rx={14} fill="url(#diceFace)" />
        <Rect x={18} y={13} width={64} height={14} rx={7} fill="#FFFFFF" opacity={0.78} />
        {pips.map(([px, py], i) => (
          <G key={i}>
            <Circle cx={px} cy={py + 1.2} r={pipRadius} fill="rgba(0,0,0,0.18)" />
            <Circle cx={px} cy={py} r={pipRadius} fill={clamped === 1 ? '#DC2626' : '#18181B'} />
            <Circle cx={px - pipRadius * 0.25} cy={py - pipRadius * 0.25} r={pipRadius * 0.24} fill="#FFFFFF" opacity={0.35} />
          </G>
        ))}
      </Svg>
    </Animated.View>
  );
});

/**
 * Perfectly centered glossy board-game pin token.
 * The base pedestal & optional selection ring are anchored strictly around (0, 0)
 * so the visual token, selection indicator, and native touch hitbox NEVER drift apart.
 */
export const PinTokenSvg = React.memo(function PinTokenSvg({
  color,
  darkColor,
  lightColor,
  cx,
  cy,
  scale = 1,
  size = 34,
  embedded = false,
  showBaseRing = true,
  highlight = false,
  selected = false,
  dimmed = false,
}: {
  color: string;
  darkColor: string;
  lightColor: string;
  cx?: number;
  cy?: number;
  scale?: number;
  size?: number;
  embedded?: boolean;
  showBaseRing?: boolean;
  highlight?: boolean;
  selected?: boolean;
  dimmed?: boolean;
}) {
  // In standalone 100x100 viewBox:
  // - With pedestal ring, base sits at (50, 70) so head + shadow fit comfortably inside 0..100.
  // - Without pedestal ring (HUD/card badges), center the teardrop vertically around y=50.
  const effCx = cx ?? (embedded ? 0 : 50);
  const effCy = cy ?? (embedded ? 0 : showBaseRing ? 70 : 84);
  const effScale = embedded ? scale : scale * (showBaseRing ? 0.92 : 1.06);

  const pinGroup = (
    <G transform={`translate(${effCx}, ${effCy}) scale(${effScale})`} opacity={dimmed ? 0.62 : 1}>
      {/* Contact shadow centered on tile */}
      {showBaseRing && (
        <Circle cx={0} cy={4} r={24} fill="rgba(15,23,42,0.28)" />
      )}
      {/* Colored base ring pedestal centered at (0, 0) */}
      {showBaseRing && (
        <>
          <Circle cx={0} cy={0} r={22} fill={color} stroke={darkColor} strokeWidth={3.5} />
          <Circle cx={0} cy={0} r={14} fill="#FFFFFF" opacity={0.92} />
        </>
      )}
      {/* Crisp teardrop pin silhouette rising cleanly from (0, 0) */}
      <Path
        d="M0 3 C-16 -14 -27 -27 -27 -40 A27 27 0 1 1 27 -40 C27 -27 16 -14 0 3 Z"
        fill="rgba(15,23,42,0.22)"
        transform="translate(2, 3)"
      />
      <Path
        d="M0 2 C-16 -15 -27 -28 -27 -41 A27 27 0 1 1 27 -41 C27 -28 16 -15 0 2 Z"
        fill="#FFFFFF"
        stroke={selected ? '#FACC15' : highlight ? '#0F172A' : '#475569'}
        strokeWidth={selected ? 5 : 3.2}
      />
      {/* Inner glossy jewel */}
      <Circle cx={0} cy={-41} r={18.5} fill={color} stroke={darkColor} strokeWidth={2.8} />
      <Circle cx={0} cy={-41} r={11.5} fill={darkColor} opacity={0.22} />
      <Circle cx={-6.5} cy={-47.5} r={5.5} fill={lightColor} opacity={0.92} />
      <Circle cx={-7.5} cy={-48.5} r={2.5} fill="#FFFFFF" opacity={0.95} />
    </G>
  );

  if (embedded) return pinGroup;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {pinGroup}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  diceWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
