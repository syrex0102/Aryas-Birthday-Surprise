import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import {
  SNAKES_LADDERS,
  SNAKES_SLIDES,
  squareToBoardCenter,
  squareToGridCoords,
  type SnakesPlayer,
} from '@/services/snakes/snakesEngine';
import { PinTokenSvg } from '@/components/games/WhiteDice';

interface SnakesBoardViewProps {
  players: SnakesPlayer[];
  movingPlayerId?: string | null;
  slideKind?: 'ladder' | 'snake' | null;
  colorOverrides?: Record<string, { main: string; accent: string }>;
  size: number;
}

const SNAKE_PALETTES: Array<{ body: string; belly: string; stripe: string; dark: string }> = [
  { body: '#16A34A', belly: '#DCFCE7', stripe: '#FACC15', dark: '#14532D' },
  { body: '#DC2626', belly: '#FEE2E2', stripe: '#FDE047', dark: '#7F1D1D' },
  { body: '#7C3AED', belly: '#EDE9FE', stripe: '#F472B6', dark: '#4C1D95' },
  { body: '#EA580C', belly: '#FFEDD5', stripe: '#FEF08A', dark: '#7C2D12' },
  { body: '#0284C7', belly: '#E0F2FE', stripe: '#38BDF8', dark: '#0C4A6E' },
  { body: '#BE123C', belly: '#FFE4E6', stripe: '#FDA4AF', dark: '#4C0519' },
  { body: '#65A30D', belly: '#ECFCCB', stripe: '#FEF08A', dark: '#365314' },
  { body: '#9333EA', belly: '#F3E8FF', stripe: '#FDE047', dark: '#3B0764' },
  { body: '#D97706', belly: '#FEF3C7', stripe: '#FDE68A', dark: '#78350F' },
];

const CELL_PALETTE = ['#FFFBEB', '#BAE6FD', '#FEF08A', '#BBF7D0', '#FDE68A'];

const VIEW_PAD = 26;
const VIEW_TOTAL = 1000 + VIEW_PAD * 2;

const StaticSnakesBoard = React.memo(function StaticSnakesBoard({ size }: { size: number }) {
  const squares = useMemo(() => Array.from({ length: 100 }, (_, i) => i + 1), []);
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
    >
      <Svg width={size} height={size} viewBox={`-${VIEW_PAD} -${VIEW_PAD} ${VIEW_TOTAL} ${VIEW_TOTAL}`} style={StyleSheet.absoluteFill}>
      <Defs>
        <SvgLinearGradient id="snkWood" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#854D0E" />
          <Stop offset="50%" stopColor="#5C2D0C" />
          <Stop offset="100%" stopColor="#3B1A06" />
        </SvgLinearGradient>
      </Defs>

      <Rect x={-VIEW_PAD} y={-VIEW_PAD} width={VIEW_TOTAL} height={VIEW_TOTAL} rx={24} fill="url(#snkWood)" stroke="#FDE047" strokeWidth={4} />
      <Rect x={-4} y={-4} width={1008} height={1008} rx={6} fill="#3F210D" />

      {squares.map((num) => {
        const { row, col } = squareToGridCoords(num);
        const x = col * 100;
        const y = row * 100;
        const fill =
          num === 100
            ? '#FACC15'
            : num === 1
              ? '#4ADE80'
              : CELL_PALETTE[(row * 3 + col) % CELL_PALETTE.length];
        return (
          <G key={`sq-${num}`}>
            <Rect x={x} y={y} width={100} height={100} fill={fill} stroke="#94A3B8" strokeWidth={2.5} />
            <Rect x={x + 2} y={y + 2} width={96} height={14} fill="#FFFFFF" opacity={0.35} />
            <SvgText
              x={x + 12}
              y={y + 28}
              fontSize={num === 100 ? 27 : 22}
              fontWeight="900"
              fill={num === 100 ? '#78350F' : num === 1 ? '#052E16' : '#1E293B'}
            >
              {num}
            </SvgText>
            {num === 1 && (
              <SvgText x={x + 50} y={y + 72} fontSize={18} fontWeight="900" textAnchor="middle" fill="#064E3B">
                START
              </SvgText>
            )}
            {num === 100 && (
              <Polygon
                points={`${x + 50},${y + 38} ${x + 58},${y + 56} ${x + 78},${y + 58} ${x + 63},${y + 71} ${x + 67},${y + 90} ${x + 50},${y + 80} ${x + 33},${y + 90} ${x + 37},${y + 71} ${x + 22},${y + 58} ${x + 42},${y + 56}`}
                fill="#FFFFFF"
                stroke="#B45309"
                strokeWidth={3}
              />
            )}
          </G>
        );
      })}

      {/* 3D Wood & Rope Ladders */}
      {SNAKES_LADDERS.map((l, idx) => {
        const a = squareToBoardCenter(l.from);
        const b = squareToBoardCenter(l.to);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * 16;
        const ny = (dx / len) * 16;
        const steps = Math.max(3, Math.floor(len / 44));

        return (
          <G key={`lad-${idx}`}>
            <Line x1={a.x + nx + 5} y1={a.y + ny + 7} x2={b.x + nx + 5} y2={b.y + ny + 7} stroke="rgba(15,23,42,0.28)" strokeWidth={13} strokeLinecap="round" />
            <Line x1={a.x - nx + 5} y1={a.y - ny + 7} x2={b.x - nx + 5} y2={b.y - ny + 7} stroke="rgba(15,23,42,0.28)" strokeWidth={13} strokeLinecap="round" />
            {Array.from({ length: steps - 1 }).map((_, si) => {
              const t = (si + 1) / steps;
              const mx = a.x + dx * t;
              const my = a.y + dy * t;
              return (
                <G key={`rg-${si}`}>
                  <Line x1={mx - nx + 3} y1={my - ny + 4} x2={mx + nx + 3} y2={my + ny + 4} stroke="rgba(0,0,0,0.2)" strokeWidth={10} strokeLinecap="round" />
                  <Line x1={mx - nx} y1={my - ny} x2={mx + nx} y2={my + ny} stroke="#B45309" strokeWidth={11} strokeLinecap="round" />
                  <Line x1={mx - nx} y1={my - ny} x2={mx + nx} y2={my + ny} stroke="#FDE68A" strokeWidth={5.5} strokeLinecap="round" />
                  <Circle cx={mx - nx} cy={my - ny} r={5} fill="#78350F" />
                  <Circle cx={mx + nx} cy={my + ny} r={5} fill="#78350F" />
                </G>
              );
            })}
            <Line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} stroke="#78350F" strokeWidth={13} strokeLinecap="round" />
            <Line x1={a.x - nx} y1={a.y - ny} x2={b.x - nx} y2={b.y - ny} stroke="#78350F" strokeWidth={13} strokeLinecap="round" />
            <Line x1={a.x + nx - 1.5} y1={a.y + ny - 1.5} x2={b.x + nx - 1.5} y2={b.y + ny - 1.5} stroke="#F59E0B" strokeWidth={4.5} strokeLinecap="round" />
            <Line x1={a.x - nx - 1.5} y1={a.y - ny - 1.5} x2={b.x - nx - 1.5} y2={b.y - ny - 1.5} stroke="#F59E0B" strokeWidth={4.5} strokeLinecap="round" />
          </G>
        );
      })}

      {/* Expressive Curved Snakes */}
      {SNAKES_SLIDES.map((s, idx) => {
        const head = squareToBoardCenter(s.from);
        const tail = squareToBoardCenter(s.to);
        const midX = (head.x + tail.x) / 2;
        const midY = (head.y + tail.y) / 2;
        const curve = idx % 2 === 0 ? 92 : -92;
        const c1x = (head.x + midX) / 2 + curve;
        const c1y = (head.y + midY) / 2;
        const c2x = (tail.x + midX) / 2 - curve;
        const c2y = (tail.y + midY) / 2;
        const pal = SNAKE_PALETTES[idx % SNAKE_PALETTES.length];
        const path = `M ${head.x} ${head.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tail.x} ${tail.y}`;
        const ang = (Math.atan2(c1y - head.y, c1x - head.x) * 180) / Math.PI;

        return (
          <G key={`snk-${idx}`}>
            <Path d={path} fill="none" stroke="rgba(15,23,42,0.28)" strokeWidth={28} strokeLinecap="round" transform="translate(5,6)" />
            <Path d={path} fill="none" stroke={pal.dark} strokeWidth={27} strokeLinecap="round" />
            <Path d={path} fill="none" stroke={pal.body} strokeWidth={21} strokeLinecap="round" />
            <Path d={path} fill="none" stroke={pal.stripe} strokeWidth={9} strokeDasharray="10 18" strokeLinecap="round" opacity={0.88} />
            <Path d={path} fill="none" stroke="#FFFFFF" strokeWidth={3.5} strokeLinecap="round" opacity={0.28} transform="translate(-2,-2)" />
            <G transform={`translate(${head.x}, ${head.y}) rotate(${ang + 180})`}>
              <Path d="M 18 0 L 34 0 L 42 -6 M 34 0 L 42 6" fill="none" stroke="#EF4444" strokeWidth={3.5} strokeLinecap="round" />
              <Path d="M -18 -14 Q 10 -22 24 0 Q 10 22 -18 14 Q -24 0 -18 -14 Z" fill={pal.body} stroke={pal.dark} strokeWidth={3.5} />
              <Circle cx={4} cy={-8} r={6} fill="#FFFFFF" stroke={pal.dark} strokeWidth={1.5} />
              <Circle cx={4} cy={8} r={6} fill="#FFFFFF" stroke={pal.dark} strokeWidth={1.5} />
              <Circle cx={6} cy={-8} r={2.8} fill="#0F172A" />
              <Circle cx={6} cy={8} r={2.8} fill="#0F172A" />
              <Circle cx={7} cy={-9} r={1} fill="#FFFFFF" />
              <Circle cx={7} cy={7} r={1} fill="#FFFFFF" />
            </G>
          </G>
        );
      })}
    </Svg>
    </View>
  );
});

const SmoothSnakesToken = React.memo(function SmoothSnakesToken({
  player,
  targetX,
  targetY,
  tokenSize,
  isMoving,
  slideKind,
  colorOverride,
}: {
  player: SnakesPlayer;
  targetX: number;
  targetY: number;
  tokenSize: number;
  isMoving: boolean;
  slideKind: 'ladder' | 'snake' | null;
  colorOverride?: { main: string; accent: string };
}) {
  const tx = useSharedValue(targetX);
  const ty = useSharedValue(targetY);
  const scaleSV = useSharedValue(isMoving ? 1.24 : 1);

  useEffect(() => {
    const dur = slideKind ? 320 : 145;
    tx.value = withTiming(targetX, { duration: dur, easing: Easing.out(Easing.cubic) });
    ty.value = withTiming(targetY, { duration: dur, easing: Easing.out(Easing.cubic) });
  }, [slideKind, targetX, targetY, tx, ty]);

  useEffect(() => {
    scaleSV.value = withSpring(isMoving ? 1.24 : 1, { damping: 14, stiffness: 260 });
  }, [isMoving, scaleSV]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scaleSV.value },
    ],
  }));

  const ringColor =
    isMoving && slideKind === 'ladder'
      ? '#4ADE80'
      : isMoving && slideKind === 'snake'
        ? '#F87171'
        : '#FDE047';

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.tokenPos,
        {
          left: 0,
          top: 0,
          width: tokenSize,
          height: tokenSize,
          zIndex: isMoving ? 30 : 12,
        },
        animStyle,
      ]}
    >
      {isMoving && (
        <View
          style={{
            position: 'absolute',
            width: tokenSize * 1.12,
            height: tokenSize * 1.12,
            borderRadius: tokenSize * 0.56,
            borderWidth: 2.5,
            borderColor: ringColor,
            backgroundColor: `${ringColor}33`,
            top: tokenSize * 0.14,
          }}
        />
      )}
      <PinTokenSvg
        color={colorOverride?.main ?? player.color}
        darkColor="#0F172A"
        lightColor={colorOverride?.accent ?? player.accent}
        size={tokenSize}
        showBaseRing
        selected={isMoving}
      />
    </Animated.View>
  );
});

export const SnakesBoardView = React.memo(function SnakesBoardView({
  players,
  movingPlayerId = null,
  slideKind = null,
  colorOverrides,
  size,
}: SnakesBoardViewProps) {
  const pxPerUnit = size / VIEW_TOTAL;

  const grouped = new Map<number, SnakesPlayer[]>();
  players.forEach((p) => {
    if (p.position <= 0) return;
    const list = grouped.get(p.position) ?? [];
    list.push(p);
    grouped.set(p.position, list);
  });

  const positioned: Array<{
    player: SnakesPlayer;
    tx: number;
    ty: number;
    tokenSize: number;
    isMoving: boolean;
  }> = [];

  Array.from(grouped.entries()).forEach(([pos, stack]) => {
    const base = squareToBoardCenter(pos);
    stack.forEach((p, i) => {
      const count = stack.length;
      const spread = count > 1 ? 24 : 0;
      const ang = (i * Math.PI * 2) / count;
      const bx = base.x + (count > 1 ? Math.cos(ang) * spread : 0);
      const by = base.y + (count > 1 ? Math.sin(ang) * spread : 0);
      const sx = (bx + VIEW_PAD) * pxPerUnit;
      const sy = (by + VIEW_PAD) * pxPerUnit;
      const isMoving = movingPlayerId === p.id;
      const tokenSize = Math.round((count > 1 ? 30 : 36) * (size / 370));
      positioned.push({
        player: p,
        tx: sx - tokenSize / 2,
        ty: sy - tokenSize * 0.7,
        tokenSize,
        isMoving,
      });
    });
  });

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <StaticSnakesBoard size={size} />
      {positioned.map((item) => (
        <SmoothSnakesToken
          key={item.player.id}
          player={item.player}
          targetX={item.tx}
          targetY={item.ty}
          tokenSize={item.tokenSize}
          isMoving={item.isMoving}
          slideKind={item.isMoving ? slideKind : null}
          colorOverride={colorOverrides?.[item.player.id]}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#3B1A06',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.5,
    shadowRadius: 22,
    elevation: 18,
  },
  tokenPos: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
