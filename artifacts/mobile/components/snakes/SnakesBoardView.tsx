import React from 'react';
import { StyleSheet, View } from 'react-native';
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

/** Classic alternating royal Snakes & Ladders tile colors */
const CELL_PALETTE = ['#FFFBEB', '#BAE6FD', '#FEF08A', '#BBF7D0', '#FDE68A'];

const StaticSnakesBoard = React.memo(function StaticSnakesBoard({ size }: { size: number }) {
  const squares = Array.from({ length: 100 }, (_, i) => i + 1);
  return (
    <Svg width={size} height={size} viewBox="-26 -26 1052 1052" style={StyleSheet.absoluteFill}>
      <Defs>
        <SvgLinearGradient id="snkWood" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#854D0E" />
          <Stop offset="50%" stopColor="#5C2D0C" />
          <Stop offset="100%" stopColor="#3B1A06" />
        </SvgLinearGradient>
      </Defs>

      {/* Polished wood frame */}
      <Rect x={-26} y={-26} width={1052} height={1052} rx={24} fill="url(#snkWood)" stroke="#FDE047" strokeWidth={4} />
      <Rect x={-4} y={-4} width={1008} height={1008} rx={6} fill="#3F210D" />

      {/* 10x10 Serpentine Classic Grid */}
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

      {/* Realistic 3D Bamboo / Wood Ladders */}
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
            {/* Ground shadow */}
            <Line x1={a.x + nx + 5} y1={a.y + ny + 7} x2={b.x + nx + 5} y2={b.y + ny + 7} stroke="rgba(15,23,42,0.28)" strokeWidth={13} strokeLinecap="round" />
            <Line x1={a.x - nx + 5} y1={a.y - ny + 7} x2={b.x - nx + 5} y2={b.y - ny + 7} stroke="rgba(15,23,42,0.28)" strokeWidth={13} strokeLinecap="round" />
            {/* Rungs with wood shading & rope ties */}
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
            {/* Twin outer rails with glossy wood highlight */}
            <Line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} stroke="#78350F" strokeWidth={13} strokeLinecap="round" />
            <Line x1={a.x - nx} y1={a.y - ny} x2={b.x - nx} y2={b.y - ny} stroke="#78350F" strokeWidth={13} strokeLinecap="round" />
            <Line x1={a.x + nx - 1.5} y1={a.y + ny - 1.5} x2={b.x + nx - 1.5} y2={b.y + ny - 1.5} stroke="#F59E0B" strokeWidth={4.5} strokeLinecap="round" />
            <Line x1={a.x - nx - 1.5} y1={a.y - ny - 1.5} x2={b.x - nx - 1.5} y2={b.y - ny - 1.5} stroke="#F59E0B" strokeWidth={4.5} strokeLinecap="round" />
          </G>
        );
      })}

      {/* Expressive Curved Glossy Snakes */}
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

        // Compute head orientation toward curve start
        const ang = (Math.atan2(c1y - head.y, c1x - head.x) * 180) / Math.PI;

        return (
          <G key={`snk-${idx}`}>
            {/* Drop shadow */}
            <Path d={path} fill="none" stroke="rgba(15,23,42,0.28)" strokeWidth={28} strokeLinecap="round" transform="translate(5,6)" />
            {/* Dark outer outline */}
            <Path d={path} fill="none" stroke={pal.dark} strokeWidth={27} strokeLinecap="round" />
            {/* Rich main body */}
            <Path d={path} fill="none" stroke={pal.body} strokeWidth={21} strokeLinecap="round" />
            {/* Diamond pattern stripes */}
            <Path d={path} fill="none" stroke={pal.stripe} strokeWidth={9} strokeDasharray="10 18" strokeLinecap="round" opacity={0.88} />
            {/* Specular sheen */}
            <Path d={path} fill="none" stroke="#FFFFFF" strokeWidth={3.5} strokeLinecap="round" opacity={0.28} transform="translate(-2,-2)" />
            {/* Coiled Head + forked tongue + glossy eyes */}
            <G transform={`translate(${head.x}, ${head.y}) rotate(${ang + 180})`}>
              {/* Forked red tongue */}
              <Path d="M 18 0 L 34 0 L 42 -6 M 34 0 L 42 6" fill="none" stroke="#EF4444" strokeWidth={3.5} strokeLinecap="round" />
              {/* Head shape */}
              <Path d="M -18 -14 Q 10 -22 24 0 Q 10 22 -18 14 Q -24 0 -18 -14 Z" fill={pal.body} stroke={pal.dark} strokeWidth={3.5} />
              {/* Eyes */}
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
  );
});

export const SnakesBoardView = React.memo(function SnakesBoardView({
  players,
  size,
}: SnakesBoardViewProps) {
  const grouped = new Map<number, SnakesPlayer[]>();
  players.forEach((p) => {
    const list = grouped.get(p.position) ?? [];
    list.push(p);
    grouped.set(p.position, list);
  });

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <StaticSnakesBoard size={size} />
      <Svg
        width={size}
        height={size}
        viewBox="-26 -26 1052 1052"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        {/* Teardrop Map-Pin Player Pieces matching Ludo King! */}
        {Array.from(grouped.entries()).map(([pos, stack]) => {
          const base = squareToBoardCenter(pos);
          return stack.map((p, i) => {
            const spread = stack.length > 1 ? 22 : 0;
            const ang = (i * Math.PI * 2) / stack.length;
            const cx = base.x + (stack.length > 1 ? Math.cos(ang) * spread : 0);
            const cy = base.y + (stack.length > 1 ? Math.sin(ang) * spread : 0);
            return (
              <PinTokenSvg
                key={p.id}
                color={p.color}
                darkColor="#0F172A"
                lightColor={p.accent}
                cx={cx}
                cy={cy}
                scale={stack.length > 1 ? 0.85 : 1.05}
                embedded
                showBaseRing
              />
            );
          });
        })}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.5,
    shadowRadius: 22,
    elevation: 18,
  },
});
