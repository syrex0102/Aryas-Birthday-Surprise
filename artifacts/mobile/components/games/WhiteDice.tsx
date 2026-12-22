import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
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
 * Crisp white 3D rounded die with pure black pips — exact match to Screenshot 8!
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

  useEffect(() => {
    if (!rolling) {
      spinAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(spinAnim, { toValue: 1, duration: 110, useNativeDriver: true }),
        Animated.timing(spinAnim, { toValue: -1, duration: 110, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [rolling, spinAnim]);

  const clamped = Math.max(1, Math.min(6, Math.round(value || 1)));
  const pips = PIP_MAP[clamped] ?? PIP_MAP[1];
  const pipRadius = clamped === 1 ? 11.5 : 8.5;

  const rotate = spinAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-18deg', '18deg'],
  });
  const scale = spinAnim.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [1.08, 1, 1.08],
  });

  return (
    <Animated.View
      style={[
        styles.diceWrap,
        {
          width: size,
          height: size,
          opacity: dimmed ? 0.55 : 1,
          transform: rolling ? [{ rotate }, { scale }] : [],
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
        {/* Soft drop shadow inside box */}
        <Rect x={6} y={9} width={88} height={86} rx={18} fill="rgba(15,23,42,0.2)" />
        {/* Rounded 3D white body */}
        <Rect x={5} y={4} width={90} height={88} rx={18} fill="url(#diceBody)" stroke="#94A3B8" strokeWidth={3} />
        {/* Recessed crisp white face */}
        <Rect x={12} y={10} width={76} height={74} rx={14} fill="url(#diceFace)" />
        {/* Glossy top sheen */}
        <Rect x={18} y={13} width={64} height={14} rx={7} fill="#FFFFFF" opacity={0.75} />
        {/* Jet black pips */}
        {pips.map(([px, py], i) => (
          <G key={i}>
            <Circle cx={px} cy={py + 1.2} r={pipRadius} fill="rgba(0,0,0,0.2)" />
            <Circle cx={px} cy={py} r={pipRadius} fill={clamped === 1 ? '#111827' : '#18181B'} />
            <Circle cx={px - pipRadius * 0.25} cy={py - pipRadius * 0.25} r={pipRadius * 0.24} fill="#52525B" opacity={0.5} />
          </G>
        ))}
      </Svg>
    </Animated.View>
  );
});

/**
 * Glossy Teardrop / Map-Pin Board Game Piece — exact match to Screenshot 8!
 * Can be used embedded inside board <Svg> (embedded=true) OR standalone as a player badge icon!
 */
export const PinTokenSvg = React.memo(function PinTokenSvg({
  color,
  darkColor,
  lightColor,
  cx = 50,
  cy = 50,
  scale = 1,
  size = 34,
  embedded = false,
  showBaseRing = true,
  highlight = false,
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
}) {
  const pinGroup = (
    <G transform={`translate(${cx}, ${cy}) scale(${scale})`}>
      {/* Pulsing white halo for movable pieces */}
      {highlight && (
        <Circle cx={0} cy={4} r={46} fill="rgba(255,255,255,0.26)" stroke="#FFFFFF" strokeWidth={7} strokeDasharray="14 10" />
      )}
      {/* Colored base ring pedestal beneath the pin (exact Screenshot 8 style!) */}
      {showBaseRing && (
        <>
          <Circle cx={0} cy={22} r={28} fill="rgba(15,23,42,0.26)" />
          <Circle cx={0} cy={18} r={26} fill={color} stroke={darkColor} strokeWidth={4} />
          <Circle cx={0} cy={18} r={16} fill="#FFFFFF" opacity={0.85} />
        </>
      )}
      {/* Metallic drop shadow */}
      <Path
        d="M0 19 C-18 -2 -30 -16 -30 -31 A30 30 0 1 1 30 -31 C30 -16 18 -2 0 19 Z"
        fill="rgba(15,23,42,0.28)"
        transform="translate(2, 4)"
      />
      {/* Crisp white/silver outer teardrop rim */}
      <Path
        d="M0 18 C-18 -3 -30 -17 -30 -32 A30 30 0 1 1 30 -32 C30 -17 18 -3 0 18 Z"
        fill="#FFFFFF"
        stroke="#475569"
        strokeWidth={3.5}
      />
      {/* Inner glossy colored teardrop jewel */}
      <Circle cx={0} cy={-32} r={20} fill={color} stroke={darkColor} strokeWidth={3} />
      <Circle cx={0} cy={-32} r={13} fill={darkColor} opacity={0.22} />
      {/* Top crisp specular highlight */}
      <Circle cx={-7} cy={-39} r={6} fill={lightColor} opacity={0.9} />
      <Circle cx={-8} cy={-40} r={3} fill="#FFFFFF" opacity={0.95} />
    </G>
  );

  if (embedded) return pinGroup;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <G transform="translate(50, 74) scale(0.92)">
          {pinGroup}
        </G>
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
