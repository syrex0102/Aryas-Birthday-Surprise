import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import {
  BASELINE_BOTTOM_Y,
  BASELINE_MAX_X,
  BASELINE_MIN_X,
  BASELINE_TOP_Y,
  BOARD_CENTER,
  BOARD_SIZE,
  COIN_RADIUS,
  MAX_LAUNCH_SPEED,
  MAX_PULL_DISTANCE,
  MIN_LAUNCH_SPEED,
  POCKETS,
  POCKET_CAPTURE_RADIUS,
  POCKET_PULL_RADIUS,
  POCKET_RADIUS,
  STRIKER_RADIUS,
  clipSegmentToBoard,
  computeAimPreview,
  getBaselineY,
  isStrikerPlacementValid,
  type CarromPiece,
  type CarromSeat,
} from '@/services/carrom/carromEngine';
import {
  CARROM_POCKETS,
  CARROM_POWERS,
  CARROM_TRAILS,
  resolvePuckAppearance,
  resolvePuckDef,
  type PocketEffectDef,
  type PowerDef,
  type PuckDef,
  type TrailDef,
} from '@/services/carrom/carromEquipment';
import { PowerRingSvg, StrikerDiscSvg } from '@/components/carrom/CarromArtwork';
import { useMatchPalette } from '@/services/games/gamePaletteStore';
import type { ResolvedMatchPalette } from '@/services/games/gamePuckPalettes';

export type CarromBoardThemeId = 'classic' | 'royal' | 'walnut' | 'midnight';

export const CARROM_BOARD_THEMES: ReadonlyArray<{
  id: CarromBoardThemeId;
  label: string;
  surface: [string, string, string];
  frame: [string, string, string];
  tableBg: [string, string];
  ink: string;
  orange: string;
}> = [
  {
    id: 'classic',
    label: 'Wood Classic',
    surface: ['#ECCBA0', '#DCAC75', '#C79156'],
    frame: ['#5E2D12', '#3B1908', '#220D03'],
    tableBg: ['#731D11', '#380A05'],
    ink: '#5A3217',
    orange: '#F97316',
  },
  {
    id: 'royal',
    label: 'Royal Walnut',
    surface: ['#F2DFC2', '#E2C398', '#CBA068'],
    frame: ['#4A2511', '#2B1307', '#160802'],
    tableBg: ['#1E3A5F', '#0B1629'],
    ink: '#45240E',
    orange: '#EA580C',
  },
  {
    id: 'walnut',
    label: 'Golden Maple',
    surface: ['#F7E9CE', '#EBD2A8', '#D7B27B'],
    frame: ['#612F14', '#3D1C0B', '#210E04'],
    tableBg: ['#14532D', '#052E16'],
    ink: '#5C3315',
    orange: '#F59E0B',
  },
  {
    id: 'midnight',
    label: 'Midnight Plum',
    surface: ['#F3E2CA', '#E4C7A1', '#CFA571'],
    frame: ['#3B0764', '#22053D', '#10021E'],
    tableBg: ['#2E1065', '#0D0018'],
    ink: '#4A1D5E',
    orange: '#EC4899',
  },
];

export interface StrikerTrailPoint {
  x: number;
  y: number;
}

export interface CarromShotCallbacks {
  onCoinHit: (boardX: number, boardY: number, strength: number) => void;
  onWallHit: (strength: number) => void;
  onPocket: (pieceId: string, boardX: number, boardY: number) => void;
  onSettled: (pieces: CarromPiece[], pocketedIds: string[]) => void;
}

export interface CarromBoardViewHandle {
  /** Snap pieces instantaneously to a given snapshot on the GPU UI thread. */
  syncPiecesDirect: (pieces: CarromPiece[], flipBoard: boolean) => void;
  /** Slide only the striker along the baseline on the GPU UI thread (120 FPS). */
  syncStrikerXDirect: (strikerX: number, seat: CarromSeat, flipBoard: boolean) => void;
  /** Start full physics simulation directly on the UI thread at native 60/90/120 Hz. */
  startShotSimulation: (
    pieces: CarromPiece[],
    strikerX: number,
    seat: CarromSeat,
    vx: number,
    vy: number,
    flipBoard: boolean,
    callbacks: CarromShotCallbacks,
  ) => void;
  /** Stop any running UI-thread shot simulation immediately. */
  cancelShotSimulation: () => void;
  /** Snapshot current UI-thread simulated piece positions safely clamped to the board. */
  getCurrentPieces: () => CarromPiece[];
  /** Trigger crisp GPU shockwave ring at board coordinates. */
  triggerImpact: (boardX: number, boardY: number, strength: number) => void;
  /** Trigger corner pocket burst ring at board coordinates. */
  triggerPocketBurst: (boardX: number, boardY: number) => void;
  /** Legacy no-op-safe trail updater kept for compatibility. */
  syncTrailDirect: (points: StrikerTrailPoint[]) => void;
}

interface CarromBoardViewProps {
  pieces: CarromPiece[];
  activeSeat: CarromSeat;
  flipBoard: boolean;
  canShoot: boolean;
  strikerX: number;
  strikerId?: string;
  powerId?: string;
  puckId?: string;
  /** Optional per-color authoritative puck IDs for 1v1 online sync (Seat 0 = white, Seat 1 = black). */
  whitePuckId?: string;
  blackPuckId?: string;
  /** Single authoritative synced P1/P2/Queen palette across board and HUD. */
  matchPalette?: ResolvedMatchPalette;
  trailId?: string;
  pocketId?: string;
  boardTheme?: CarromBoardThemeId;
  forceStat?: number;
  aimStat?: number;
  remoteAimPreview?: {
    active: boolean;
    aimDx: number;
    aimDy: number;
    powerRatio: number;
    strikerX?: number;
  } | null;
  onAimPreview?: (preview: { active: boolean; aimDx: number; aimDy: number; powerRatio: number; strikerX?: number }) => void;
  onShoot: (strikerX: number, vx: number, vy: number) => void;
  size: number;
}

interface SimPiece {
  id: string;
  kind: 'white' | 'black' | 'queen' | 'striker';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  pocketed: boolean;
  sinkAnim: number; // 0 = alive, 0..1 = shrinking into pocket, 1 = gone
  pocketX: number;
  pocketY: number;
  spinDeg: number;
}

const FRAME_PADDING = 34;
const VIEW_MIN = -FRAME_PADDING;
const VIEW_SIZE = BOARD_SIZE + FRAME_PADDING * 2;
const TRAIL_SLOT_COUNT = 8;
const MAX_PIECE_SLOTS = 24;

// Precomputed pocket coordinates for worklet safety (no closure issues)
const POCKET_COORDS: ReadonlyArray<readonly [number, number]> = [
  [POCKETS[0].x, POCKETS[0].y],
  [POCKETS[1].x, POCKETS[1].y],
  [POCKETS[2].x, POCKETS[2].y],
  [POCKETS[3].x, POCKETS[3].y],
];

/**
 * STATIC BOARD LAYER: Cached as a SINGLE hardware GPU texture on Android!
 * Zero SVG re-rasterization while pieces glide at 120 FPS above it.
 */
const StaticCarromBoard = React.memo(function StaticCarromBoard({
  size,
  theme,
  pocket,
}: {
  size: number;
  theme: (typeof CARROM_BOARD_THEMES)[number];
  pocket: PocketEffectDef;
}) {
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
    >
      <Svg
        width={size}
        height={size}
        viewBox={`${VIEW_MIN} ${VIEW_MIN} ${VIEW_SIZE} ${VIEW_SIZE}`}
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <SvgLinearGradient id="cbFrame" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={theme.frame[0]} />
            <Stop offset="50%" stopColor={theme.frame[1]} />
            <Stop offset="100%" stopColor={theme.frame[2]} />
          </SvgLinearGradient>
          <SvgLinearGradient id="cbGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FEF08A" />
            <Stop offset="45%" stopColor="#D97706" />
            <Stop offset="100%" stopColor="#92400E" />
          </SvgLinearGradient>
          <SvgLinearGradient id="cbVarnish" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
            <Stop offset="38%" stopColor="#FFFFFF" stopOpacity="0.03" />
            <Stop offset="100%" stopColor="#3B1A08" stopOpacity="0.16" />
          </SvgLinearGradient>
          <RadialGradient id="cbSurface" cx="48%" cy="42%" r="72%">
            <Stop offset="0%" stopColor={theme.surface[0]} />
            <Stop offset="58%" stopColor={theme.surface[1]} />
            <Stop offset="100%" stopColor={theme.surface[2]} />
          </RadialGradient>
          <RadialGradient id="cbPocket" cx="40%" cy="38%" r="62%">
            <Stop offset="0%" stopColor="#010101" />
            <Stop offset="66%" stopColor="#090504" />
            <Stop offset="100%" stopColor="#241309" />
          </RadialGradient>
        </Defs>

        {/* Deep Carved Royal Mahogany Frame */}
        <Rect
          x={VIEW_MIN}
          y={VIEW_MIN}
          width={VIEW_SIZE}
          height={VIEW_SIZE}
          rx={62}
          fill="url(#cbFrame)"
          stroke="url(#cbGold)"
          strokeWidth={4.5}
        />

        {/* Burnished Amber-Gold Corner Bumpers */}
        <Path
          d={`M ${VIEW_MIN} 112 L ${VIEW_MIN} ${VIEW_MIN + 60} Q ${VIEW_MIN} ${VIEW_MIN} ${VIEW_MIN + 60} ${VIEW_MIN} L 112 ${VIEW_MIN} L 112 -10 L 34 -10 Q -10 -10 -10 34 L -10 112 Z`}
          fill="url(#cbGold)"
        />
        <Path
          d={`M ${BOARD_SIZE - 112} ${VIEW_MIN} L ${BOARD_SIZE + FRAME_PADDING - 60} ${VIEW_MIN} Q ${BOARD_SIZE + FRAME_PADDING} ${VIEW_MIN} ${BOARD_SIZE + FRAME_PADDING} ${VIEW_MIN + 60} L ${BOARD_SIZE + FRAME_PADDING} 112 L ${BOARD_SIZE + 10} 112 L ${BOARD_SIZE + 10} 34 Q ${BOARD_SIZE + 10} -10 ${BOARD_SIZE - 34} -10 L ${BOARD_SIZE - 112} -10 Z`}
          fill="url(#cbGold)"
        />
        <Path
          d={`M ${VIEW_MIN} ${BOARD_SIZE - 112} L ${VIEW_MIN} ${BOARD_SIZE + FRAME_PADDING - 60} Q ${VIEW_MIN} ${BOARD_SIZE + FRAME_PADDING} ${VIEW_MIN + 60} ${BOARD_SIZE + FRAME_PADDING} L 112 ${BOARD_SIZE + FRAME_PADDING} L 112 ${BOARD_SIZE + 10} L 34 ${BOARD_SIZE + 10} Q -10 ${BOARD_SIZE + 10} -10 ${BOARD_SIZE - 34} L -10 ${BOARD_SIZE - 112} Z`}
          fill="url(#cbGold)"
        />
        <Path
          d={`M ${BOARD_SIZE - 112} ${BOARD_SIZE + FRAME_PADDING} L ${BOARD_SIZE + FRAME_PADDING - 60} ${BOARD_SIZE + FRAME_PADDING} Q ${BOARD_SIZE + FRAME_PADDING} ${BOARD_SIZE + FRAME_PADDING} ${BOARD_SIZE + FRAME_PADDING} ${BOARD_SIZE + FRAME_PADDING - 60} L ${BOARD_SIZE + FRAME_PADDING} ${BOARD_SIZE - 112} L ${BOARD_SIZE + 10} ${BOARD_SIZE - 112} L ${BOARD_SIZE + 10} ${BOARD_SIZE - 34} Q ${BOARD_SIZE + 10} ${BOARD_SIZE + 10} ${BOARD_SIZE - 34} ${BOARD_SIZE + 10} L ${BOARD_SIZE - 112} ${BOARD_SIZE + 10} Z`}
          fill="url(#cbGold)"
        />

        {/* Domed Brushed-Brass Corner Rivets */}
        {[
          [VIEW_MIN + 20, VIEW_MIN + 20],
          [BOARD_SIZE + FRAME_PADDING - 20, VIEW_MIN + 20],
          [VIEW_MIN + 20, BOARD_SIZE + FRAME_PADDING - 20],
          [BOARD_SIZE + FRAME_PADDING - 20, BOARD_SIZE + FRAME_PADDING - 20],
        ].map(([rx, ry], ri) => (
          <G key={`riv-${ri}`}>
            <Circle cx={rx} cy={ry} r={8.5} fill="#78350F" />
            <Circle cx={rx} cy={ry} r={6.5} fill="url(#cbGold)" />
            <Circle cx={rx - 1.8} cy={ry - 1.8} r={2.2} fill="#FFFBEB" opacity={0.85} />
          </G>
        ))}

        {/* Inner Chamfered Walnut Recess + Gold Pinstripe Inlay */}
        <Rect x={-12} y={-12} width={BOARD_SIZE + 24} height={BOARD_SIZE + 24} rx={44} fill="#240D04" stroke="#B45309" strokeWidth={2} />

        {/* Hand-Inlaid Honey-Teak Playing Surface */}
        <Rect x={0} y={0} width={BOARD_SIZE} height={BOARD_SIZE} rx={36} fill="url(#cbSurface)" />
        <Rect x={22} y={22} width={BOARD_SIZE - 44} height={BOARD_SIZE - 44} rx={26} fill="none" stroke="#78350F" strokeWidth={1.6} opacity={0.28} />

        {/* Fine Wood Grain Curves */}
        {Array.from({ length: 24 }).map((_, i) => {
          const gy = 34 + i * 39;
          return (
            <Path
              key={`wg-${i}`}
              d={`M 14 ${gy} Q ${BOARD_CENTER} ${gy + (i % 2 === 0 ? 8 : -7)} ${BOARD_SIZE - 14} ${gy}`}
              fill="none"
              stroke="#7C441B"
              strokeWidth={i % 4 === 0 ? 2.1 : 1.1}
              opacity={i % 5 === 0 ? 0.11 : 0.055}
            />
          );
        })}

        {/* 4 Classic Tournament Diagonal Aiming Arrows */}
        {[
          { sx: 368, sy: 368, ex: 138, ey: 138, cx: 238, cy: 238 },
          { sx: 632, sy: 368, ex: 862, ey: 138, cx: 762, cy: 238 },
          { sx: 368, sy: 632, ex: 138, ey: 862, cx: 238, cy: 762 },
          { sx: 632, sy: 632, ex: 862, ey: 862, cx: 762, cy: 762 },
        ].map((a, idx) => (
          <G key={`arr-${idx}`} opacity={0.82}>
            <Line x1={a.sx} y1={a.sy} x2={a.ex} y2={a.ey} stroke="#4A1E0A" strokeWidth={3} />
            <Circle cx={a.cx} cy={a.cy} r={36} fill="none" stroke="#4A1E0A" strokeWidth={2.4} />
            <Circle cx={a.cx} cy={a.cy} r={29} fill="none" stroke="#9F1239" strokeWidth={1.6} opacity={0.78} />
            <Circle cx={a.cx} cy={a.cy} r={22} fill="none" stroke="#D97706" strokeWidth={1.1} opacity={0.7} />
            <Circle cx={a.ex} cy={a.ey} r={7.5} fill="#9F1239" stroke="#FDE68A" strokeWidth={1.8} />
          </G>
        ))}

        {/* Ornate 16-Petal Royal Burgundy & Gold Center Mandala */}
        <Circle cx={BOARD_CENTER} cy={BOARD_CENTER} r={146} fill="none" stroke="#4A1E0A" strokeWidth={3.4} opacity={0.88} />
        <Circle cx={BOARD_CENTER} cy={BOARD_CENTER} r={136} fill="none" stroke="#9F1239" strokeWidth={2.4} opacity={0.82} />
        <Circle cx={BOARD_CENTER} cy={BOARD_CENTER} r={126} fill="none" stroke="#B45309" strokeWidth={1.5} strokeDasharray="6 6" opacity={0.7} />
        {Array.from({ length: 16 }).map((_, i) => {
          const ang = (i * Math.PI) / 8;
          const tipR = i % 2 === 0 ? 122 : 96;
          const x1 = BOARD_CENTER + Math.cos(ang) * tipR;
          const y1 = BOARD_CENTER + Math.sin(ang) * tipR;
          const x2 = BOARD_CENTER + Math.cos(ang + 0.14) * 38;
          const y2 = BOARD_CENTER + Math.sin(ang + 0.14) * 38;
          const x3 = BOARD_CENTER + Math.cos(ang - 0.14) * 38;
          const y3 = BOARD_CENTER + Math.sin(ang - 0.14) * 38;
          return (
            <Path
              key={`mp-${i}`}
              d={`M ${BOARD_CENTER} ${BOARD_CENTER} L ${x2} ${y2} L ${x1} ${y1} L ${x3} ${y3} Z`}
              fill={i % 2 === 0 ? '#881337' : '#3E1A08'}
              stroke="#FDE68A"
              strokeWidth={0.8}
              opacity={0.88}
            />
          );
        })}
        <Circle cx={BOARD_CENTER} cy={BOARD_CENTER} r={34} fill="#881337" stroke="#FDE68A" strokeWidth={3} />
        <Circle cx={BOARD_CENTER} cy={BOARD_CENTER} r={22} fill="none" stroke="#D97706" strokeWidth={2} />
        <Circle cx={BOARD_CENTER} cy={BOARD_CENTER} r={12} fill="url(#cbGold)" />

        {/* Horizontal Mahogany Baselines */}
        {[BASELINE_BOTTOM_Y, BASELINE_TOP_Y].map((by, idx) => (
          <G key={`bh-${idx}`}>
            <Rect x={BASELINE_MIN_X + 20} y={by - 26} width={BASELINE_MAX_X - BASELINE_MIN_X - 40} height={52} rx={26} fill="rgba(255,250,235,0.18)" />
            <Line x1={BASELINE_MIN_X + 26} y1={by - 26} x2={BASELINE_MAX_X - 26} y2={by - 26} stroke="#4A1E0A" strokeWidth={2.8} opacity={0.85} />
            <Line x1={BASELINE_MIN_X + 26} y1={by + 26} x2={BASELINE_MAX_X - 26} y2={by + 26} stroke="#4A1E0A" strokeWidth={2.8} opacity={0.85} />
            {[BASELINE_MIN_X + 18, BASELINE_MAX_X - 18].map((cx, ci) => (
              <G key={`bc-${ci}`}>
                <Circle cx={cx} cy={by} r={28} fill="#3E1A08" />
                <Circle cx={cx} cy={by} r={24} fill="#9F1239" stroke="#FDE68A" strokeWidth={2.5} />
                <Circle cx={cx} cy={by} r={15} fill="none" stroke="#FDE68A" strokeWidth={1.5} opacity={0.75} />
                <Circle cx={cx} cy={by} r={7.5} fill="url(#cbGold)" />
              </G>
            ))}
          </G>
        ))}

        {/* Vertical Decorative Baselines */}
        {[BASELINE_TOP_Y - 12, BASELINE_BOTTOM_Y + 12].map((bx, idx) => (
          <G key={`bv-${idx}`} opacity={0.82}>
            <Line x1={bx - 24} y1={BASELINE_MIN_X + 46} x2={bx - 24} y2={BASELINE_MAX_X - 46} stroke="#4A1E0A" strokeWidth={2.4} opacity={0.72} />
            <Line x1={bx + 24} y1={BASELINE_MIN_X + 46} x2={bx + 24} y2={BASELINE_MAX_X - 46} stroke="#4A1E0A" strokeWidth={2.4} opacity={0.72} />
            {[BASELINE_MIN_X + 36, BASELINE_MAX_X - 36].map((cy, ci) => (
              <G key={`bvc-${ci}`}>
                <Circle cx={bx} cy={cy} r={25} fill="#3E1A08" />
                <Circle cx={bx} cy={cy} r={21} fill="#9F1239" stroke="#FDE68A" strokeWidth={2} />
                <Circle cx={bx} cy={cy} r={7} fill="url(#cbGold)" />
              </G>
            ))}
          </G>
        ))}

        {/* Satin Varnish Sheen */}
        <Rect x={0} y={0} width={BOARD_SIZE} height={BOARD_SIZE} rx={36} fill="url(#cbVarnish)" />

        {/* Corner Pockets */}
        {POCKETS.map((pk) => (
          <G key={`pk-${pk.id}`}>
            {pocket.style !== 'none' && (
              <>
                <Circle cx={pk.x} cy={pk.y} r={POCKET_RADIUS + 11} fill={pocket.outerColor} opacity={0.36} />
                <Circle
                  cx={pk.x}
                  cy={pk.y}
                  r={POCKET_RADIUS + 5.5}
                  fill="none"
                  stroke={pocket.ringColor}
                  strokeWidth={5.5}
                  strokeDasharray={pocket.style === 'jade' || pocket.style === 'spectral' ? '14 8' : undefined}
                  opacity={0.9}
                />
              </>
            )}
            <Circle cx={pk.x} cy={pk.y} r={POCKET_RADIUS + 4} fill="url(#cbGold)" opacity={0.78} />
            <Circle cx={pk.x} cy={pk.y} r={POCKET_RADIUS + 1.5} fill="#2A1206" />
            <Circle cx={pk.x} cy={pk.y} r={POCKET_RADIUS} fill="url(#cbPocket)" />
            {pocket.style !== 'none' && (
              <>
                <Circle cx={pk.x} cy={pk.y} r={POCKET_RADIUS - 8} fill="none" stroke={pocket.innerColor} strokeWidth={2.5} opacity={0.78} />
                {pocket.style === 'mystic' && (
                  <>
                    <Line x1={pk.x - POCKET_RADIUS + 4} y1={pk.y} x2={pk.x + POCKET_RADIUS - 4} y2={pk.y} stroke={pocket.ringColor} strokeWidth={1.6} opacity={0.55} />
                    <Line x1={pk.x} y1={pk.y - POCKET_RADIUS + 4} x2={pk.x} y2={pk.y + POCKET_RADIUS - 4} stroke={pocket.ringColor} strokeWidth={1.6} opacity={0.55} />
                  </>
                )}
                {pocket.style === 'plasma' && (
                  <Circle cx={pk.x} cy={pk.y} r={POCKET_RADIUS - 14} fill="none" stroke="#FFFBEB" strokeWidth={1.8} strokeDasharray="6 6" opacity={0.7} />
                )}
              </>
            )}
          </G>
        ))}
      </Svg>
    </View>
  );
});

const CoinDiscSprite = React.memo(function CoinDiscSprite({
  kind,
  diameter,
  puck,
  matchPalette,
}: {
  kind: 'white' | 'black' | 'queen';
  diameter: number;
  puck: PuckDef;
  matchPalette?: ResolvedMatchPalette;
}) {
  const appearance = resolvePuckAppearance(puck.id);
  const coinSpec =
    matchPalette && kind !== 'queen'
      ? kind === 'white'
        ? matchPalette.p1Color
        : matchPalette.p2Color
      : null;
  const queenSpec = matchPalette?.queen;

  const baseColor =
    kind === 'queen'
      ? queenSpec?.primary ?? '#C81E3A'
      : coinSpec?.primary ?? (kind === 'white' ? appearance.whiteBase : appearance.blackBase);
  const borderColor =
    kind === 'queen'
      ? queenSpec?.outerGoldRing ?? '#F5C542'
      : coinSpec?.rim ?? (kind === 'white' ? appearance.whiteBorder : appearance.blackBorder);
  const ridgeColor =
    kind === 'queen'
      ? queenSpec?.innerGoldRing ?? '#F5C542'
      : coinSpec?.innerRing ?? (kind === 'white' ? appearance.whiteRidge : appearance.blackRidge);
  const centerColor =
    kind === 'queen'
      ? queenSpec?.centerFill ?? '#FFFBEB'
      : coinSpec?.centerFill ?? (kind === 'white' ? appearance.whiteCenter : appearance.blackCenter);
  const specularColor =
    kind === 'queen'
      ? queenSpec?.highlight ?? '#FB7185'
      : coinSpec?.highlight ?? '#FFFFFF';

  return (
    <View
      pointerEvents="none"
      style={{
        width: diameter,
        height: diameter,
        borderRadius: diameter / 2,
        backgroundColor: baseColor,
        borderWidth: kind === 'queen' ? 2.2 : 2,
        borderColor,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1.5 },
        shadowOpacity: 0.35,
        shadowRadius: 2.5,
      }}
    >
      {/* Signature cosmetic stripe only when no unified matchPalette overrides classic cosmetic skin */}
      {!coinSpec && kind === 'white' && appearance.stripeColor ? (
        <View
          style={{
            position: 'absolute',
            width: diameter * 1.15,
            height: Math.max(3, diameter * 0.16),
            backgroundColor: appearance.stripeColor,
            opacity: 0.85,
            transform: [{ rotate: '32deg' }],
          }}
        />
      ) : null}
      <View
        style={{
          width: diameter * 0.74,
          height: diameter * 0.74,
          borderRadius: (diameter * 0.74) / 2,
          borderWidth: kind === 'queen' ? 1.8 : 1.4,
          borderColor: ridgeColor,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: diameter * 0.42,
            height: diameter * 0.42,
            borderRadius: (diameter * 0.42) / 2,
            backgroundColor: centerColor,
            borderWidth: kind === 'queen' ? 1.5 : 1,
            borderColor: kind === 'queen' ? queenSpec?.rim ?? '#7F1224' : ridgeColor,
            opacity: kind === 'queen' ? 1 : coinSpec?.isLightSurface || kind === 'white' ? 0.92 : 0.78,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {kind === 'queen' ? (
            <View
              style={{
                width: diameter * 0.34,
                height: diameter * 0.34,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 1 }}>
                <View
                  style={{
                    width: Math.max(1.5, diameter * 0.065),
                    height: Math.max(2.5, diameter * 0.12),
                    borderRadius: 1,
                    backgroundColor: '#7F1224',
                    transform: [{ rotate: '-18deg' }],
                  }}
                />
                <View
                  style={{
                    width: Math.max(2, diameter * 0.085),
                    height: Math.max(3.5, diameter * 0.18),
                    borderRadius: 1.5,
                    backgroundColor: '#7F1224',
                  }}
                />
                <View
                  style={{
                    width: Math.max(1.5, diameter * 0.065),
                    height: Math.max(2.5, diameter * 0.12),
                    borderRadius: 1,
                    backgroundColor: '#7F1224',
                    transform: [{ rotate: '18deg' }],
                  }}
                />
              </View>
              <View
                style={{
                  width: Math.max(4, diameter * 0.24),
                  height: Math.max(1.5, diameter * 0.055),
                  borderRadius: 1,
                  backgroundColor: '#7F1224',
                  marginTop: 0.5,
                }}
              />
            </View>
          ) : null}
        </View>
      </View>
      <View
        style={{
          position: 'absolute',
          top: diameter * 0.12,
          left: diameter * 0.18,
          width: diameter * 0.32,
          height: diameter * 0.15,
          borderRadius: diameter * 0.1,
          backgroundColor: specularColor,
          opacity: kind === 'queen' ? 0.56 : coinSpec?.isLightSurface || kind === 'white' ? 0.68 : 0.38,
          transform: [{ rotate: '-22deg' }],
        }}
      />
    </View>
  );
});

/**
 * Single GPU-composited Carrom piece driven directly from UI-thread SharedValue!
 * Zero React re-renders, zero setNativeProps, silky 120 FPS translate + sink scale.
 */
const AnimatedCarromPiece = React.memo(function AnimatedCarromPiece({
  slotIndex,
  diameter,
  isStriker,
  kind,
  coordsSV,
  flipSV,
  sizeSV,
  turnPulseSV,
  remoteStrikerXSV,
  useSmoothRemoteSV,
  simActiveSV,
  puck,
  matchPalette,
  activeTurnAccent,
  strikerId,
  power,
  canShoot,
  strikerValid,
  dragActive,
}: {
  slotIndex: number;
  diameter: number;
  isStriker: boolean;
  kind: CarromPiece['kind'];
  coordsSV: SharedValue<number[]>;
  flipSV: SharedValue<number>;
  sizeSV: SharedValue<number>;
  turnPulseSV: SharedValue<number>;
  remoteStrikerXSV: SharedValue<number>;
  useSmoothRemoteSV: SharedValue<number>;
  simActiveSV: SharedValue<boolean>;
  puck: PuckDef;
  matchPalette?: ResolvedMatchPalette;
  activeTurnAccent: string;
  strikerId: string;
  power: PowerDef | null;
  canShoot: boolean;
  strikerValid: boolean;
  dragActive: boolean;
}) {
  const half = diameter / 2;
  const animatedStyle = useAnimatedStyle(() => {
    const arr = coordsSV.value;
    const base = slotIndex * 5;
    const rawX = arr[base] ?? -500;
    // Never clamp or override striker X with baseline remoteStrikerXSV while 2D physics simulation is active!
    const x = isStriker && !simActiveSV.value && useSmoothRemoteSV.value === 1 ? remoteStrikerXSV.value : rawX;
    const y = arr[base + 1] ?? -500;
    const opacity = arr[base + 2] ?? 0;
    const scale = arr[base + 3] ?? 1;
    const rotDeg = arr[base + 4] ?? 0;
    const s = sizeSV.value / VIEW_SIZE;
    const bx = flipSV.value === 1 ? BOARD_SIZE - x : x;
    const by = flipSV.value === 1 ? BOARD_SIZE - y : y;
    return {
      opacity,
      transform: [
        { translateX: (bx - VIEW_MIN) * s - half },
        { translateY: (by - VIEW_MIN) * s - half },
        { scale },
        { rotate: `${rotDeg}deg` },
      ],
    };
  });

  const turnHaloStyle = useAnimatedStyle(() => {
    if (!isStriker) return { opacity: 0, transform: [{ scale: 1 }] };
    const p = turnPulseSV.value;
    return {
      opacity: p > 0 ? 0.25 + (1 - p) * 0.48 : 0,
      transform: [{ scale: 1.05 + p * 0.28 }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.sprite,
        {
          width: diameter,
          height: diameter,
          zIndex: isStriker ? 12 : 6,
        },
        animatedStyle,
      ]}
    >
      {isStriker ? (
        <View style={styles.strikerSpriteWrap}>
          {canShoot && !dragActive && strikerValid && (
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: 'absolute',
                  width: diameter * 1.44,
                  height: diameter * 1.44,
                  borderRadius: diameter * 0.72,
                  borderWidth: 2.5,
                  borderColor: activeTurnAccent,
                  backgroundColor: `${activeTurnAccent}24`,
                },
                turnHaloStyle,
              ]}
            />
          )}
          {power && canShoot && (
            <View
              style={{
                position: 'absolute',
                width: diameter * 1.56,
                height: diameter * 1.56,
                opacity: dragActive ? 0.92 : 0.68,
              }}
            >
              <PowerRingSvg power={power} size={diameter * 1.56} />
            </View>
          )}
          <StrikerDiscSvg id={strikerId} size={diameter} />
          {!strikerValid && canShoot && (
            <View
              style={[
                StyleSheet.absoluteFill,
                { borderRadius: half, backgroundColor: 'rgba(239,68,68,0.45)' },
              ]}
            />
          )}
        </View>
      ) : (
        <CoinDiscSprite
          kind={kind as 'white' | 'black' | 'queen'}
          diameter={diameter}
          puck={puck}
          matchPalette={matchPalette}
        />
      )}
    </Animated.View>
  );
});

/**
 * Pure GPU striker motion trail dot (fixed size, transform + opacity ONLY — zero layout thrash!)
 */
const AnimatedTrailDot = React.memo(function AnimatedTrailDot({
  slotIndex,
  baseSize,
  color,
  particleColor,
  trailStyle,
  trailSV,
  flipSV,
  sizeSV,
}: {
  slotIndex: number;
  baseSize: number;
  color: string;
  particleColor?: string;
  trailStyle: TrailDef['style'];
  trailSV: SharedValue<number[]>;
  flipSV: SharedValue<number>;
  sizeSV: SharedValue<number>;
}) {
  const half = baseSize / 2;
  const animatedStyle = useAnimatedStyle(() => {
    const arr = trailSV.value;
    const base = slotIndex * 4;
    const x = arr[base] ?? -500;
    const y = arr[base + 1] ?? -500;
    const opacity = arr[base + 2] ?? 0;
    const scale = arr[base + 3] ?? 0;
    const s = sizeSV.value / VIEW_SIZE;
    const bx = flipSV.value === 1 ? BOARD_SIZE - x : x;
    const by = flipSV.value === 1 ? BOARD_SIZE - y : y;
    const extraScale = trailStyle === 'smoke' ? 1.32 : trailStyle === 'flame' ? 1.15 : 1;
    const rotation =
      trailStyle === 'stars' || trailStyle === 'confetti'
        ? `${((slotIndex * 37) % 90) - 45}deg`
        : '0deg';
    return {
      opacity,
      transform: [
        { translateX: (bx - VIEW_MIN) * s - half },
        { translateY: (by - VIEW_MIN) * s - half },
        { scale: scale * extraScale },
        { rotate: rotation },
      ],
    };
  });

  const isStarOrConfetti = trailStyle === 'stars' || trailStyle === 'confetti';
  const radius = isStarOrConfetti ? Math.max(2, half * 0.35) : half;
  const showHalo = trailStyle === 'flame' || trailStyle === 'electric' || trailStyle === 'glow';

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.sprite,
        {
          width: baseSize,
          height: baseSize,
          borderRadius: radius,
          backgroundColor: color,
          borderWidth: showHalo ? 1.5 : 0,
          borderColor: particleColor || '#FFFFFF',
          zIndex: 5,
        },
        animatedStyle,
      ]}
    />
  );
});

export const CarromBoardView = React.memo(
  forwardRef<CarromBoardViewHandle, CarromBoardViewProps>(function CarromBoardView(
    {
      pieces,
      activeSeat,
      flipBoard,
      canShoot,
      strikerX,
      strikerId = 'spirit',
      powerId = 'spirit_pwr',
      puckId = 'white',
      whitePuckId,
      blackPuckId,
      matchPalette: matchPaletteProp,
      trailId = 'none',
      pocketId = 'none',
      boardTheme = 'classic',
      forceStat = 8,
      aimStat = 8,
      remoteAimPreview = null,
      onAimPreview,
      onShoot,
      size,
    },
    ref,
  ) {
    const { palette: storePalette } = useMatchPalette();
    const resolvedPalette = matchPaletteProp ?? storePalette;
    const [dragState, setDragState] = useState<{
      pullDx: number;
      pullDy: number;
      aimDx: number;
      aimDy: number;
      powerRatio: number;
      active: boolean;
    }>({ pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: false });

    // Stable slot order mapping piece.id -> slot index (0..MAX_PIECE_SLOTS-1)
    const pieceIds = useMemo(() => pieces.map((p) => p.id), [pieces]);
    const pieceSlotMapRef = useRef<Map<string, number>>(new Map());
    const idOrderSignature = pieceIds.join('|');
    useMemo(() => {
      const m = new Map<string, number>();
      pieceIds.forEach((id, i) => m.set(id, i));
      pieceSlotMapRef.current = m;
    }, [idOrderSignature]);

    // Shared values driving ALL 120 FPS UI-thread visuals
    const sizeSV = useSharedValue(size);
    const flipSV = useSharedValue(flipBoard ? 1 : 0);
    const coordsSV = useSharedValue<number[]>(new Array(MAX_PIECE_SLOTS * 5).fill(0));
    const trailSV = useSharedValue<number[]>(new Array(TRAIL_SLOT_COUNT * 4).fill(0));
    const trailEnabledSV = useSharedValue(trailId !== 'none' ? 1 : 0);
    const turnPulseSV = useSharedValue(0);
    const remoteStrikerXSV = useSharedValue(strikerX);
    const useSmoothRemoteSV = useSharedValue(!canShoot ? 1 : 0);
    const liveStrikerXRef = useRef(Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, strikerX)));
    const smoothTargetXRef = useRef(strikerX);
    // UI-thread physics state
    const simActiveSV = useSharedValue(false);
    const simPiecesSV = useSharedValue<SimPiece[]>([]);
    const simPocketedIdsSV = useSharedValue<string[]>([]);
    const simTrailPtsSV = useSharedValue<number[]>([]); // flat [x0,y0,x1,y1,...]
    const simMetaSV = useSharedValue({
      elapsed: 0,
      accumulator: 0,
      lastHitMs: 0,
      lastWallMs: 0,
      strikerIdx: -1,
    });

    useEffect(() => {
      if (simActiveSV.value) return;
      const clamped = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, strikerX));
      liveStrikerXRef.current = clamped;
      useSmoothRemoteSV.value = !canShoot ? 1 : 0;
      if (Math.abs(smoothTargetXRef.current - clamped) > 0.5) {
        smoothTargetXRef.current = clamped;
        remoteStrikerXSV.value = clamped;
      }
    }, [canShoot, remoteStrikerXSV, simActiveSV, strikerX, useSmoothRemoteSV]);

    useEffect(() => {
      if (canShoot && !dragState.active) {
        turnPulseSV.value = withRepeat(
          withSequence(
            withTiming(1, { duration: 780, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 780, easing: Easing.in(Easing.quad) }),
          ),
          -1,
          false,
        );
      } else {
        cancelAnimation(turnPulseSV);
        turnPulseSV.value = 0;
      }
      return () => {
        cancelAnimation(turnPulseSV);
      };
    }, [canShoot, dragState.active, turnPulseSV]);

    // GPU impact shockwave & pocket burst rings
    const impactXSV = useSharedValue(-200);
    const impactYSV = useSharedValue(-200);
    const impactAnimSV = useSharedValue(0);
    const burstXSV = useSharedValue(-200);
    const burstYSV = useSharedValue(-200);
    const burstAnimSV = useSharedValue(0);

    const shotCallbacksRef = useRef<CarromShotCallbacks | null>(null);
    const layoutSizeRef = useRef(size);
    layoutSizeRef.current = size;

    useEffect(() => {
      sizeSV.value = size;
    }, [size, sizeSV]);

    useEffect(() => {
      flipSV.value = flipBoard ? 1 : 0;
    }, [flipBoard, flipSV]);

    useEffect(() => {
      trailEnabledSV.value = trailId !== 'none' ? 1 : 0;
    }, [trailEnabledSV, trailId]);

    const packPieces = useCallback((livePieces: CarromPiece[]) => {
      const slotMap = pieceSlotMapRef.current;
      const arr = new Array(MAX_PIECE_SLOTS * 5).fill(0);
      for (const p of livePieces) {
        const idx = slotMap.get(p.id);
        if (idx === undefined || idx >= MAX_PIECE_SLOTS) continue;
        const base = idx * 5;
        arr[base] = p.x;
        arr[base + 1] = p.y;
        arr[base + 2] = p.pocketed ? 0 : 1;
        arr[base + 3] = 1;
        arr[base + 4] = 0;
      }
      coordsSV.value = arr;
    }, [coordsSV]);

    // Sync initial/settled React piece snapshot to GPU whenever not simulating
    useEffect(() => {
      if (simActiveSV.value) return;
      packPieces(pieces);
    }, [packPieces, pieces, simActiveSV]);

    const triggerImpactUI = useCallback((bx: number, by: number, strength: number) => {
      if (strength < 0.28) return;
      impactXSV.value = bx;
      impactYSV.value = by;
      impactAnimSV.value = 0;
      impactAnimSV.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) });
    }, [impactAnimSV, impactXSV, impactYSV]);

    const triggerPocketBurstUI = useCallback((bx: number, by: number) => {
      burstXSV.value = bx;
      burstYSV.value = by;
      burstAnimSV.value = 0;
      burstAnimSV.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) });
    }, [burstAnimSV, burstXSV, burstYSV]);

    const handleWorkletCoinHit = useCallback((bx: number, by: number, strength: number) => {
      triggerImpactUI(bx, by, strength);
      shotCallbacksRef.current?.onCoinHit(bx, by, strength);
    }, [triggerImpactUI]);

    const handleWorkletWallHit = useCallback((strength: number) => {
      shotCallbacksRef.current?.onWallHit(strength);
    }, []);

    const handleWorkletPocket = useCallback((id: string, bx: number, by: number) => {
      triggerPocketBurstUI(bx, by);
      shotCallbacksRef.current?.onPocket(id, bx, by);
    }, [triggerPocketBurstUI]);

    const frameCallbackRef = useRef<{ setActive: (active: boolean) => void } | null>(null);

    const handleWorkletSettled = useCallback((finalPieces: SimPiece[], pocketedIds: string[]) => {
      frameCallbackRef.current?.setActive(false);
      useSmoothRemoteSV.value = 0;
      const cb = shotCallbacksRef.current;
      shotCallbacksRef.current = null;
      const converted: CarromPiece[] = finalPieces.map((p) => ({
        id: p.id,
        kind: p.kind,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        radius: p.radius,
        pocketed: p.pocketed,
        sinkProgress: p.pocketed ? 1 : 0,
      }));
      cb?.onSettled(converted, pocketedIds);
    }, [useSmoothRemoteSV]);

    /**
     * FULL CARROM PHYSICS + SINK ANIMATION + TRAIL RUNNING ON UI THREAD (60/90/120 Hz!)
     * Fixed 1/120s sub-stepping guarantees ZERO judder on 120 Hz Android screens
     * and identical real-time speed across 60/90/120 Hz displays.
     */
    const frameCallback = useFrameCallback((frameInfo) => {
      'worklet';
      if (!simActiveSV.value) return;
      const list = simPiecesSV.value;
      const meta = simMetaSV.value;
      const n = list.length;
      if (n === 0) {
        simActiveSV.value = false;
        return;
      }

      const FIXED_DT = 1 / 120; // Perfect 1:1 lock with 120 Hz displays!
      const SUBSTEPS = 3;
      const MAX_FRAME_DT = 0.085;
      const MAX_SIM_SEC = 4.2;
      const linearDragPerSec = 1.48;
      const minStopSpeed = 24;
      const restitutionCoin = 0.935;
      const restitutionWall = 0.86;
      const coulombRate = 265;

      const rawMs = frameInfo.timeSincePreviousFrame ?? 8.333;
      const realDt = Math.min(MAX_FRAME_DT, Math.max(0.001, rawMs / 1000));
      meta.elapsed += realDt;
      meta.accumulator += realDt;

      let maxCoinHit = 0;
      let hitX = 0;
      let hitY = 0;
      let maxWallHit = 0;
      let pocketedNow: Array<{ id: string; x: number; y: number }> | null = null;

      let ticks = 0;
      while (meta.accumulator >= FIXED_DT && ticks < 10) {
        meta.accumulator -= FIXED_DT;
        ticks += 1;
        const h = FIXED_DT / SUBSTEPS;
        const expFactor = Math.exp(-linearDragPerSec * h);
        const coulombDecel = coulombRate * h;

        for (let step = 0; step < SUBSTEPS; step += 1) {
          // 1. Integrate & smooth sliding friction (progressive low-speed settling)
          for (let i = 0; i < n; i += 1) {
            const p = list[i];
            if (p.pocketed) continue;
            if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
              p.x = p.kind === 'striker' ? BOARD_CENTER : BOARD_CENTER;
              p.y = p.kind === 'striker' ? BASELINE_BOTTOM_Y : BOARD_CENTER;
              p.vx = 0;
              p.vy = 0;
              continue;
            }
            if (!Number.isFinite(p.vx) || !Number.isFinite(p.vy)) {
              p.vx = 0;
              p.vy = 0;
              continue;
            }
            const speed = Math.hypot(p.vx, p.vy);
            if (speed > 0.01) {
              p.x += p.vx * h;
              p.y += p.vy * h;
              p.spinDeg = (p.spinDeg + (p.vx - p.vy * 0.55) * h * 0.22) % 360;
              const glideEase = speed < 110 ? 1.5 : 1.0;
              const nextSpeed = Math.max(0, speed * expFactor - coulombDecel * glideEase);
              if (nextSpeed < minStopSpeed || !Number.isFinite(nextSpeed)) {
                p.vx = 0;
                p.vy = 0;
              } else {
                const ratio = nextSpeed / speed;
                p.vx *= ratio;
                p.vy *= ratio;
              }
            } else {
              p.vx = 0;
              p.vy = 0;
            }
          }

          // 2. Pocket funnel pull & capture
          for (let i = 0; i < n; i += 1) {
            const p = list[i];
            if (p.pocketed) continue;
            for (let k = 0; k < 4; k += 1) {
              const pkx = POCKET_COORDS[k][0];
              const pky = POCKET_COORDS[k][1];
              const dx = pkx - p.x;
              const dy = pky - p.y;
              const dist = Math.hypot(dx, dy);
              const captureR = p.kind === 'striker' ? POCKET_CAPTURE_RADIUS - 4 : POCKET_CAPTURE_RADIUS;
              if (dist < captureR) {
                p.pocketed = true;
                p.vx = 0;
                p.vy = 0;
                p.pocketX = pkx;
                p.pocketY = pky;
                p.sinkAnim = 0.001;
                simPocketedIdsSV.value.push(p.id);
                if (pocketedNow === null) pocketedNow = [];
                pocketedNow.push({ id: p.id, x: pkx, y: pky });
                break;
              }
              if (dist < POCKET_PULL_RADIUS && dist > 1) {
                const speed = Math.hypot(p.vx, p.vy);
                if (speed < 1650) {
                  const pull = ((POCKET_PULL_RADIUS - dist) / POCKET_PULL_RADIUS) * 4200 * h;
                  p.vx += (dx / dist) * pull;
                  p.vy += (dy / dist) * pull;
                }
              }
            }
          }

          // 3. Cushion wall bounces
          for (let i = 0; i < n; i += 1) {
            const p = list[i];
            if (p.pocketed) continue;
            let nearCorner = false;
            for (let k = 0; k < 4; k += 1) {
              if (Math.hypot(p.x - POCKET_COORDS[k][0], p.y - POCKET_COORDS[k][1]) < POCKET_PULL_RADIUS * 1.15) {
                nearCorner = true;
                break;
              }
            }
            if (nearCorner) {
              if (p.x < 8) { p.x = 8; p.vx = Math.abs(p.vx) * 0.5; }
              else if (p.x > BOARD_SIZE - 8) { p.x = BOARD_SIZE - 8; p.vx = -Math.abs(p.vx) * 0.5; }
              if (p.y < 8) { p.y = 8; p.vy = Math.abs(p.vy) * 0.5; }
              else if (p.y > BOARD_SIZE - 8) { p.y = BOARD_SIZE - 8; p.vy = -Math.abs(p.vy) * 0.5; }
              continue;
            }
            const min = p.radius;
            const max = BOARD_SIZE - p.radius;
            if (p.x < min) {
              p.x = min;
              const imp = Math.abs(p.vx);
              if (imp > 40) {
                const st = imp / MAX_LAUNCH_SPEED;
                if (st > maxWallHit) maxWallHit = st;
              }
              p.vx = Math.abs(p.vx) * restitutionWall;
            } else if (p.x > max) {
              p.x = max;
              const imp = Math.abs(p.vx);
              if (imp > 40) {
                const st = imp / MAX_LAUNCH_SPEED;
                if (st > maxWallHit) maxWallHit = st;
              }
              p.vx = -Math.abs(p.vx) * restitutionWall;
            }
            if (p.y < min) {
              p.y = min;
              const imp = Math.abs(p.vy);
              if (imp > 40) {
                const st = imp / MAX_LAUNCH_SPEED;
                if (st > maxWallHit) maxWallHit = st;
              }
              p.vy = Math.abs(p.vy) * restitutionWall;
            } else if (p.y > max) {
              p.y = max;
              const imp = Math.abs(p.vy);
              if (imp > 40) {
                const st = imp / MAX_LAUNCH_SPEED;
                if (st > maxWallHit) maxWallHit = st;
              }
              p.vy = -Math.abs(p.vy) * restitutionWall;
            }
          }

          // 4. Elastic circle-circle collisions
          for (let i = 0; i < n; i += 1) {
            const a = list[i];
            if (a.pocketed) continue;
            for (let j = i + 1; j < n; j += 1) {
              const b = list[j];
              if (b.pocketed) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const minDist = a.radius + b.radius;
              const distSq = dx * dx + dy * dy;
              if (distSq >= minDist * minDist) continue;
              const dist = distSq >= 0.0001 ? Math.sqrt(distSq) : 0.01;
              const nx = distSq >= 0.0001 ? dx / dist : 1;
              const ny = distSq >= 0.0001 ? dy / dist : 0;
              const invA = a.kind === 'striker' ? 1 / 2.6 : 1;
              const invB = b.kind === 'striker' ? 1 / 2.6 : 1;
              const totalInv = invA + invB;
              const overlap = minDist - dist;
              a.x -= nx * overlap * (invA / totalInv);
              a.y -= ny * overlap * (invA / totalInv);
              b.x += nx * overlap * (invB / totalInv);
              b.y += ny * overlap * (invB / totalInv);
              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const relN = rvx * nx + rvy * ny;
              if (relN > 0) continue;
              const impulse = (-(1 + restitutionCoin) * relN) / totalInv;
              a.vx -= impulse * invA * nx;
              a.vy -= impulse * invA * ny;
              b.vx += impulse * invB * nx;
              b.vy += impulse * invB * ny;
              const strength = Math.min(1, Math.abs(relN) / 1100);
              if (strength > 0.06 && strength >= maxCoinHit) {
                maxCoinHit = strength;
                hitX = (a.x + b.x) * 0.5;
                hitY = (a.y + b.y) * 0.5;
              }
            }
          }
        }
      }

      // Advance smooth pocket sink spiral animations & write packed GPU coords array
      const coords = new Array(MAX_PIECE_SLOTS * 5).fill(0);
      let anyMoving = false;
      let anySinking = false;
      for (let i = 0; i < n; i += 1) {
        const p = list[i];
        const base = i * 5;
        if (p.pocketed) {
          if (p.sinkAnim > 0 && p.sinkAnim < 1) {
            p.sinkAnim = Math.min(1, p.sinkAnim + realDt / 0.22);
            const t = p.sinkAnim;
            p.x += (p.pocketX - p.x) * Math.min(1, realDt * 20);
            p.y += (p.pocketY - p.y) * Math.min(1, realDt * 20);
            coords[base] = p.x;
            coords[base + 1] = p.y;
            coords[base + 2] = 1 - Math.pow(t, 1.35);
            coords[base + 3] = 1 - t * t * 0.76;
            coords[base + 4] = t * 210;
            anySinking = true;
          } else {
            coords[base] = p.pocketX;
            coords[base + 1] = p.pocketY;
            coords[base + 2] = 0;
            coords[base + 3] = 0.24;
            coords[base + 4] = 210;
          }
        } else {
          coords[base] = p.x;
          coords[base + 1] = p.y;
          coords[base + 2] = 1;
          coords[base + 3] = 1;
          coords[base + 4] = p.spinDeg;
          if (Math.abs(p.vx) > 0.5 || Math.abs(p.vy) > 0.5) anyMoving = true;
        }
      }
      coordsSV.value = coords;

      // Update GPU striker trail (transform + opacity only!)
      const trailArr = new Array(TRAIL_SLOT_COUNT * 4).fill(0);
      const pts = simTrailPtsSV.value;
      const sIdx = meta.strikerIdx;
      if (trailEnabledSV.value === 1 && sIdx >= 0 && sIdx < n) {
        const st = list[sIdx];
        const stSpeed = Math.hypot(st.vx, st.vy);
        if (!st.pocketed && stSpeed > 150) {
          pts.push(st.x, st.y);
          if (pts.length > TRAIL_SLOT_COUNT * 2) {
            pts.splice(0, pts.length - TRAIL_SLOT_COUNT * 2);
          }
        } else if (pts.length >= 2) {
          pts.splice(0, 2);
        }
        const pairCount = pts.length / 2;
        for (let i = 0; i < TRAIL_SLOT_COUNT; i += 1) {
          const pIdx = pairCount - 1 - i;
          if (pIdx < 0) continue;
          const ratio = 1 - i / TRAIL_SLOT_COUNT;
          const base = i * 4;
          trailArr[base] = pts[pIdx * 2];
          trailArr[base + 1] = pts[pIdx * 2 + 1];
          trailArr[base + 2] = ratio * 0.52;
          trailArr[base + 3] = 0.35 + ratio * 0.65;
        }
      } else if (pts.length > 0) {
        pts.length = 0;
      }
      trailSV.value = trailArr;

      // Discrete event notifications back to JS (never blocks frame!)
      const nowMs = meta.elapsed * 1000;
      if (pocketedNow !== null) {
        for (let i = 0; i < pocketedNow.length; i += 1) {
          runOnJS(handleWorkletPocket)(pocketedNow[i].id, pocketedNow[i].x, pocketedNow[i].y);
        }
      } else if (maxCoinHit > 0.24 && nowMs - meta.lastHitMs > 68) {
        meta.lastHitMs = nowMs;
        runOnJS(handleWorkletCoinHit)(hitX, hitY, maxCoinHit);
      } else if (maxWallHit > 0.34 && nowMs - meta.lastWallMs > 85) {
        meta.lastWallMs = nowMs;
        runOnJS(handleWorkletWallHit)(maxWallHit);
      }

      if ((!anyMoving && !anySinking) || meta.elapsed >= MAX_SIM_SEC) {
        if (meta.elapsed >= MAX_SIM_SEC) {
          for (let i = 0; i < n; i += 1) {
            list[i].vx = 0;
            list[i].vy = 0;
          }
        }
        trailSV.value = new Array(TRAIL_SLOT_COUNT * 4).fill(0);
        simTrailPtsSV.value = [];
        simActiveSV.value = false;
        const snapshot: SimPiece[] = [];
        for (let i = 0; i < n; i += 1) {
          const p = list[i];
          snapshot.push({ ...p });
        }
        const ids = simPocketedIdsSV.value.slice();
        runOnJS(handleWorkletSettled)(snapshot, ids);
      }
    }, false);

    frameCallbackRef.current = frameCallback;

    useEffect(() => {
      return () => {
        simActiveSV.value = false;
        frameCallback.setActive(false);
        shotCallbacksRef.current = null;
      };
    }, [frameCallback, simActiveSV]);

    const propsRef = useRef({ canShoot, strikerX, activeSeat, flipBoard, onShoot, onAimPreview, forceStat });
    propsRef.current = { canShoot, strikerX, activeSeat, flipBoard, onShoot, onAimPreview, forceStat };
    const currentAimRef = useRef({ aimDx: 0, aimDy: 0, powerRatio: 0 });
    const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
    const moveRafRef = useRef<number | null>(null);
    const pendingDragRef = useRef<typeof dragState | null>(null);
    const lastAimBroadcastMsRef = useRef(0);

    useEffect(() => {
      if (canShoot) return;
      if (moveRafRef.current !== null) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      dragOriginRef.current = null;
      pendingDragRef.current = null;
      currentAimRef.current = { aimDx: 0, aimDy: 0, powerRatio: 0 };
      setDragState((prev) =>
        prev.active ? { pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: false } : prev,
      );
    }, [canShoot]);

    const theme = useMemo(
      () => CARROM_BOARD_THEMES.find((t) => t.id === boardTheme) ?? CARROM_BOARD_THEMES[0],
      [boardTheme],
    );
    const puck: PuckDef = useMemo(() => resolvePuckDef(puckId), [puckId]);
    const whitePuck: PuckDef = useMemo(
      () => (whitePuckId ? resolvePuckDef(whitePuckId) : puck),
      [puck, whitePuckId],
    );
    const blackPuck: PuckDef = useMemo(
      () => (blackPuckId ? resolvePuckDef(blackPuckId) : puck),
      [blackPuckId, puck],
    );
    const power: PowerDef | null = useMemo(
      () => CARROM_POWERS.find((p) => p.id === powerId) ?? null,
      [powerId],
    );
    const trail: TrailDef = useMemo(
      () => CARROM_TRAILS.find((t) => t.id === trailId) ?? CARROM_TRAILS[0],
      [trailId],
    );
    const pocket: PocketEffectDef = useMemo(
      () => CARROM_POCKETS.find((p) => p.id === pocketId) ?? CARROM_POCKETS[0],
      [pocketId],
    );

    const pxPerUnit = size / VIEW_SIZE;
    const toViewX = (bx: number) => (flipBoard ? BOARD_SIZE - bx : bx);
    const toViewY = (by: number) => (flipBoard ? BOARD_SIZE - by : by);

    useImperativeHandle(ref, () => ({
      syncPiecesDirect(livePieces, _isFlipped) {
        if (simActiveSV.value) return;
        packPieces(livePieces);
      },
      syncStrikerXDirect(nextStrikerX, seat, _isFlipped) {
        if (simActiveSV.value) return;
        const clamped = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, nextStrikerX));
        liveStrikerXRef.current = clamped;
        smoothTargetXRef.current = clamped;
        const baselineY = getBaselineY(seat);
        const idx = pieceSlotMapRef.current.get('striker');
        if (!canShoot) {
          useSmoothRemoteSV.value = 1;
          if (idx !== undefined) {
            const arr = coordsSV.value.slice();
            arr[idx * 5 + 1] = baselineY;
            coordsSV.value = arr;
          }
          remoteStrikerXSV.value = withTiming(clamped, {
            duration: 95,
            easing: Easing.out(Easing.cubic),
          });
          return;
        }
        useSmoothRemoteSV.value = 0;
        remoteStrikerXSV.value = clamped;
        if (idx === undefined) return;
        const arr = coordsSV.value.slice();
        const base = idx * 5;
        arr[base] = clamped;
        arr[base + 1] = baselineY;
        arr[base + 2] = 1;
        arr[base + 3] = 1;
        arr[base + 4] = 0;
        coordsSV.value = arr;
      },
      startShotSimulation(livePieces, sx, seat, vx, vy, isFlipped, callbacks) {
        shotCallbacksRef.current = callbacks;
        flipSV.value = isFlipped ? 1 : 0;
        const clampedStartX = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, sx));
        remoteStrikerXSV.value = clampedStartX;
        useSmoothRemoteSV.value = 0;
        const m = new Map<string, number>();
        let strikerIdx = -1;
        const simList: SimPiece[] = livePieces.map((p, i) => {
          m.set(p.id, i);
          if (p.kind === 'striker') {
            strikerIdx = i;
            return {
              id: p.id,
              kind: p.kind,
              x: Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, sx)),
              y: getBaselineY(seat),
              vx,
              vy,
              radius: p.radius || STRIKER_RADIUS,
              pocketed: false,
              sinkAnim: 0,
              pocketX: 0,
              pocketY: 0,
              spinDeg: 0,
            };
          }
          return {
            id: p.id,
            kind: p.kind,
            x: p.x,
            y: p.y,
            vx: 0,
            vy: 0,
            radius: p.radius || COIN_RADIUS,
            pocketed: p.pocketed,
            sinkAnim: p.pocketed ? 1 : 0,
            pocketX: p.x,
            pocketY: p.y,
            spinDeg: 0,
          };
        });
        pieceSlotMapRef.current = m;
        simPocketedIdsSV.value = [];
        simTrailPtsSV.value = [];
        trailSV.value = new Array(TRAIL_SLOT_COUNT * 4).fill(0);
        simPiecesSV.value = simList;
        simMetaSV.value = {
          elapsed: 0,
          accumulator: 0,
          lastHitMs: 0,
          lastWallMs: 0,
          strikerIdx,
        };
        simActiveSV.value = true;
        frameCallback.setActive(true);
      },
      cancelShotSimulation() {
        simActiveSV.value = false;
        frameCallback.setActive(false);
        shotCallbacksRef.current = null;
        trailSV.value = new Array(TRAIL_SLOT_COUNT * 4).fill(0);
        simTrailPtsSV.value = [];
      },
      getCurrentPieces() {
        const list = simPiecesSV.value;
        if (!Array.isArray(list) || list.length === 0) return [];
        return list.map((p) => {
          const r = Number.isFinite(p.radius) ? p.radius : p.kind === 'striker' ? STRIKER_RADIUS : COIN_RADIUS;
          const x = Number.isFinite(p.x) ? Math.max(r, Math.min(BOARD_SIZE - r, p.x)) : BOARD_CENTER;
          const y = Number.isFinite(p.y) ? Math.max(r, Math.min(BOARD_SIZE - r, p.y)) : BOARD_CENTER;
          return {
            id: p.id,
            kind: p.kind,
            x,
            y,
            vx: 0,
            vy: 0,
            radius: r,
            pocketed: Boolean(p.pocketed),
            sinkProgress: p.pocketed ? 1 : 0,
          };
        });
      },
      triggerImpact: triggerImpactUI,
      triggerPocketBurst: triggerPocketBurstUI,
      syncTrailDirect() {
        // Trail is driven directly on the UI thread inside useFrameCallback!
      },
    }), [coordsSV, flipSV, frameCallback, packPieces, simActiveSV, simMetaSV, simPiecesSV, simPocketedIdsSV, simTrailPtsSV, trailSV, triggerImpactUI, triggerPocketBurstUI]);

    const scheduleDragUpdate = (next: typeof dragState) => {
      pendingDragRef.current = next;
      if (moveRafRef.current !== null) return;
      moveRafRef.current = requestAnimationFrame(() => {
        moveRafRef.current = null;
        if (pendingDragRef.current) setDragState(pendingDragRef.current);
      });
    };

    const panResponder = useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder: (evt) =>
            propsRef.current.canShoot && evt.nativeEvent.touches.length === 1,
          onMoveShouldSetPanResponder: (evt, g) =>
            propsRef.current.canShoot &&
            evt.nativeEvent.touches.length === 1 &&
            Math.hypot(g.dx, g.dy) > 3,
          onPanResponderTerminationRequest: () => false,
          onPanResponderGrant: (evt) => {
            if (!propsRef.current.canShoot || evt.nativeEvent.touches.length > 1) return;
            dragOriginRef.current = {
              x: evt.nativeEvent.pageX,
              y: evt.nativeEvent.pageY,
            };
            currentAimRef.current = { aimDx: 0, aimDy: 0, powerRatio: 0 };
            setDragState({ pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: true });
          },
          onPanResponderMove: (evt) => {
            if (!propsRef.current.canShoot || !dragOriginRef.current) return;
            if (evt.nativeEvent.touches.length > 1) {
              dragOriginRef.current = null;
              setDragState({ pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: false });
              return;
            }
            const scale = VIEW_SIZE / Math.max(layoutSizeRef.current, 1);
            const rawDx = (evt.nativeEvent.pageX - dragOriginRef.current.x) * scale;
            const rawDy = (evt.nativeEvent.pageY - dragOriginRef.current.y) * scale;
            const pullDx = propsRef.current.flipBoard ? -rawDx : rawDx;
            const pullDy = propsRef.current.flipBoard ? -rawDy : rawDy;
            const pullDist = Math.hypot(pullDx, pullDy);
            const clampedDist = Math.min(MAX_PULL_DISTANCE, pullDist);
            const ratio = clampedDist / MAX_PULL_DISTANCE;
            const ux = pullDist > 1 ? -pullDx / pullDist : 0;
            const uy = pullDist > 1 ? -pullDy / pullDist : 0;
            currentAimRef.current = { aimDx: ux, aimDy: uy, powerRatio: ratio };
            const nowMs = Date.now();
            if (propsRef.current.onAimPreview && nowMs - lastAimBroadcastMsRef.current > 55) {
              lastAimBroadcastMsRef.current = nowMs;
              propsRef.current.onAimPreview({
                active: true,
                aimDx: ux,
                aimDy: uy,
                powerRatio: ratio,
                strikerX: liveStrikerXRef.current,
              });
            }
            scheduleDragUpdate({
              pullDx: pullDist > 1 ? (pullDx / pullDist) * clampedDist : 0,
              pullDy: pullDist > 1 ? (pullDy / pullDist) * clampedDist : 0,
              aimDx: ux,
              aimDy: uy,
              powerRatio: ratio,
              active: true,
            });
          },
          onPanResponderRelease: () => {
            if (moveRafRef.current !== null) {
              cancelAnimationFrame(moveRafRef.current);
              moveRafRef.current = null;
            }
            const hadOrigin = dragOriginRef.current !== null;
            dragOriginRef.current = null;
            const { aimDx, aimDy, powerRatio } = currentAimRef.current;
            const { canShoot: allowed, onShoot: fire, forceStat: fStat } = propsRef.current;
            const liveSx = liveStrikerXRef.current;
            currentAimRef.current = { aimDx: 0, aimDy: 0, powerRatio: 0 };
            propsRef.current.onAimPreview?.({
              active: false,
              aimDx: 0,
              aimDy: 0,
              powerRatio: 0,
              strikerX: liveSx,
            });
            setDragState({ pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: false });
            if (!hadOrigin || !allowed || powerRatio < 0.085) return;
            const forceScale = 0.96 + (fStat / 15) * 0.24;
            const speed = Math.max(
              MIN_LAUNCH_SPEED,
              Math.pow(powerRatio, 0.96) * MAX_LAUNCH_SPEED * forceScale,
            );
            fire(liveSx, aimDx * speed, aimDy * speed);
          },
          onPanResponderTerminate: () => {
            if (moveRafRef.current !== null) {
              cancelAnimationFrame(moveRafRef.current);
              moveRafRef.current = null;
            }
            dragOriginRef.current = null;
            currentAimRef.current = { aimDx: 0, aimDy: 0, powerRatio: 0 };
            propsRef.current.onAimPreview?.({ active: false, aimDx: 0, aimDy: 0, powerRatio: 0 });
            setDragState({ pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: false });
          },
        }),
      [],
    );

    const handleLayout = (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      if (w > 0) {
        layoutSizeRef.current = w;
        sizeSV.value = w;
      }
    };

    const impactStyle = useAnimatedStyle(() => {
      const s = sizeSV.value / VIEW_SIZE;
      const bx = flipSV.value === 1 ? BOARD_SIZE - impactXSV.value : impactXSV.value;
      const by = flipSV.value === 1 ? BOARD_SIZE - impactYSV.value : impactYSV.value;
      const p = impactAnimSV.value;
      const op = p <= 0 || p >= 1 ? 0 : p < 0.08 ? p / 0.08 : 1 - (p - 0.08) / 0.92;
      return {
        opacity: op * 0.92,
        transform: [
          { translateX: (bx - VIEW_MIN) * s - 18 },
          { translateY: (by - VIEW_MIN) * s - 18 },
          { scale: 0.4 + p * 1.9 },
        ],
      };
    });

    const burstStyle = useAnimatedStyle(() => {
      const s = sizeSV.value / VIEW_SIZE;
      const bx = flipSV.value === 1 ? BOARD_SIZE - burstXSV.value : burstXSV.value;
      const by = flipSV.value === 1 ? BOARD_SIZE - burstYSV.value : burstYSV.value;
      const p = burstAnimSV.value;
      const op = p <= 0 || p >= 1 ? 0 : p < 0.06 ? p / 0.06 : 1 - (p - 0.06) / 0.94;
      return {
        opacity: op,
        transform: [
          { translateX: (bx - VIEW_MIN) * s - 28 },
          { translateY: (by - VIEW_MIN) * s - 28 },
          { scale: 0.55 + p * 1.9 },
        ],
      };
    });

    const burstInnerStyle = useAnimatedStyle(() => {
      const s = sizeSV.value / VIEW_SIZE;
      const bx = flipSV.value === 1 ? BOARD_SIZE - burstXSV.value : burstXSV.value;
      const by = flipSV.value === 1 ? BOARD_SIZE - burstYSV.value : burstYSV.value;
      const p = Math.min(1, burstAnimSV.value * 1.35);
      const op = p <= 0 || p >= 1 ? 0 : 1 - p;
      return {
        opacity: op * 0.95,
        transform: [
          { translateX: (bx - VIEW_MIN) * s - 18 },
          { translateY: (by - VIEW_MIN) * s - 18 },
          { scale: 0.4 + p * 1.45 },
        ],
      };
    });

    const activeBoardStrikerX = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, liveStrikerXRef.current));
    const strikerValid = isStrikerPlacementValid(pieces, activeBoardStrikerX, activeSeat);
    const strikerPosY = getBaselineY(activeSeat);

    const aimPreview = useMemo(() => {
      if (!dragState.active || !canShoot || dragState.powerRatio < 0.085) return null;
      return computeAimPreview(
        pieces,
        activeBoardStrikerX,
        activeSeat,
        dragState.aimDx,
        dragState.aimDy,
        dragState.powerRatio,
      );
    }, [activeBoardStrikerX, activeSeat, canShoot, dragState, pieces]);

    const svx = toViewX(activeBoardStrikerX);
    const svy = toViewY(strikerPosY);
    const powerColor =
      dragState.powerRatio > 0.8
        ? '#EF4444'
        : dragState.powerRatio > 0.5
          ? '#F97316'
          : dragState.powerRatio > 0.28
            ? '#FACC15'
            : '#4ADE80';

    let aimEndBoardX = activeBoardStrikerX;
    let aimEndBoardY = strikerPosY;
    const targetArrowLength = 120 + (aimStat / 15) * 110;
    if (aimPreview?.hitPoint) {
      const dx = aimPreview.hitPoint.x - activeBoardStrikerX;
      const dy = aimPreview.hitPoint.y - strikerPosY;
      const dist = Math.hypot(dx, dy);
      const maxLine = 460 + (aimStat / 15) * 560;
      const clippedHit =
        dist > maxLine
          ? clipSegmentToBoard(activeBoardStrikerX, strikerPosY, dx, dy, maxLine, STRIKER_RADIUS)
          : clipSegmentToBoard(activeBoardStrikerX, strikerPosY, dx, dy, dist, STRIKER_RADIUS);
      aimEndBoardX = clippedHit.x;
      aimEndBoardY = clippedHit.y;
    }
    const aimEndX = toViewX(aimEndBoardX);
    const aimEndY = toViewY(aimEndBoardY);

    const coinDiameter = COIN_RADIUS * 2 * pxPerUnit;
    const strikerDiameter = STRIKER_RADIUS * 2 * pxPerUnit;
    const trailDotBase = Math.max(12, Math.round(strikerDiameter * 0.72));
    const activeTurnAccent =
      activeSeat === 0 ? resolvedPalette.p1Color.primary : resolvedPalette.p2Color.primary;
    // Single source of truth for remote/bot aim vector & ring position
    const remoteAimBoardX = Math.max(
      BASELINE_MIN_X,
      Math.min(
        BASELINE_MAX_X,
        remoteAimPreview?.strikerX !== undefined ? remoteAimPreview.strikerX : activeBoardStrikerX,
      ),
    );
    const remoteSvx = toViewX(remoteAimBoardX);
    const remoteAimLine =
      !canShoot && remoteAimPreview?.active && remoteAimPreview.powerRatio >= 0.085
        ? computeAimPreview(
            pieces,
            remoteAimBoardX,
            activeSeat,
            remoteAimPreview.aimDx,
            remoteAimPreview.aimDy,
            remoteAimPreview.powerRatio,
          )
        : null;
    const remoteHitClipped = remoteAimLine?.hitPoint
      ? clipSegmentToBoard(
          remoteAimBoardX,
          strikerPosY,
          remoteAimLine.hitPoint.x - remoteAimBoardX,
          remoteAimLine.hitPoint.y - strikerPosY,
          Math.hypot(remoteAimLine.hitPoint.x - remoteAimBoardX, remoteAimLine.hitPoint.y - strikerPosY),
          STRIKER_RADIUS,
        )
      : null;
    const remoteTargetEnd =
      remoteHitClipped && remoteAimLine?.targetDir
        ? clipSegmentToBoard(
            remoteHitClipped.x,
            remoteHitClipped.y,
            remoteAimLine.targetDir.x,
            remoteAimLine.targetDir.y,
            Math.min(targetArrowLength, 140),
            COIN_RADIUS,
          )
        : null;
    const remoteReflectEnd =
      remoteHitClipped && remoteAimLine?.reflectDir
        ? clipSegmentToBoard(
            remoteHitClipped.x,
            remoteHitClipped.y,
            remoteAimLine.reflectDir.x,
            remoteAimLine.reflectDir.y,
            145,
            STRIKER_RADIUS,
          )
        : null;
    const humanTargetEnd =
      aimPreview?.hitPoint &&
      aimPreview.targetDir &&
      Math.hypot(aimEndBoardX - aimPreview.hitPoint.x, aimEndBoardY - aimPreview.hitPoint.y) < 12
        ? clipSegmentToBoard(
            aimEndBoardX,
            aimEndBoardY,
            aimPreview.targetDir.x,
            aimPreview.targetDir.y,
            Math.min(targetArrowLength, 140),
            COIN_RADIUS,
          )
        : null;
    const humanReflectEnd =
      aimPreview?.hitPoint &&
      aimPreview.reflectDir &&
      Math.hypot(aimEndBoardX - aimPreview.hitPoint.x, aimEndBoardY - aimPreview.hitPoint.y) < 12
        ? clipSegmentToBoard(
            aimEndBoardX,
            aimEndBoardY,
            aimPreview.reflectDir.x,
            aimPreview.reflectDir.y,
            145,
            STRIKER_RADIUS,
          )
        : null;

    return (
      <View
        style={[styles.wrap, { width: size, height: size }]}
        onLayout={handleLayout}
        {...panResponder.panHandlers}
      >
        {/* Layer 1: Hardware-cached static wood board texture */}
        <StaticCarromBoard size={size} theme={theme} pocket={pocket} />

        {/* Layer 2: Pre-mounted 120 FPS UI-thread striker motion trail */}
        {trail.style !== 'none' && Array.from({ length: TRAIL_SLOT_COUNT }).map((_, idx) => {
          const paletteColors = trail.colors.filter((c) => c && c !== 'transparent');
          const pickedColor = paletteColors[idx % Math.max(1, paletteColors.length)] ?? '#FFFFFF';
          return (
            <AnimatedTrailDot
              key={`tr-${idx}`}
              slotIndex={idx}
              baseSize={trailDotBase}
              color={pickedColor}
              particleColor={trail.particleColor}
              trailStyle={trail.style}
              trailSV={trailSV}
              flipSV={flipSV}
              sizeSV={sizeSV}
            />
          );
        })}

        {/* Layer 3: 120 FPS GPU-composited pieces driven by UI-thread worklet physics */}
        {pieces.map((p, idx) => (
          <AnimatedCarromPiece
            key={p.id}
            slotIndex={idx}
            diameter={p.kind === 'striker' ? strikerDiameter : coinDiameter}
            isStriker={p.kind === 'striker'}
            kind={p.kind}
            coordsSV={coordsSV}
            flipSV={flipSV}
            sizeSV={sizeSV}
            turnPulseSV={turnPulseSV}
            remoteStrikerXSV={remoteStrikerXSV}
            useSmoothRemoteSV={useSmoothRemoteSV}
            simActiveSV={simActiveSV}
            puck={
              p.kind === 'white'
                ? whitePuck
                : p.kind === 'black'
                  ? blackPuck
                  : puck
            }
            matchPalette={resolvedPalette}
            activeTurnAccent={activeTurnAccent}
            strikerId={strikerId}
            power={power}
            canShoot={canShoot}
            strikerValid={strikerValid}
            dragActive={dragState.active}
          />
        ))}

        {/* Remote / Bot live aim guide — anchored to exact live striker coordinate */}
        {remoteHitClipped && (
          <Svg
            width={size}
            height={size}
            viewBox={`${VIEW_MIN} ${VIEW_MIN} ${VIEW_SIZE} ${VIEW_SIZE}`}
            style={[StyleSheet.absoluteFill, { zIndex: 19, opacity: 0.78 }]}
            pointerEvents="none"
          >
            <Circle
              cx={remoteSvx}
              cy={svy}
              r={36 + (remoteAimPreview?.powerRatio ?? 0) * 62}
              fill="rgba(255,255,255,0.05)"
              stroke={activeTurnAccent}
              strokeWidth={4}
            />
            <Line
              x1={remoteSvx}
              y1={svy}
              x2={toViewX(remoteHitClipped.x)}
              y2={toViewY(remoteHitClipped.y)}
              stroke="#FFFFFF"
              strokeWidth={4.5}
              strokeDasharray="11 9"
              strokeLinecap="round"
            />
            <Circle
              cx={toViewX(remoteHitClipped.x)}
              cy={toViewY(remoteHitClipped.y)}
              r={18}
              fill="rgba(255,255,255,0.14)"
              stroke={activeTurnAccent}
              strokeWidth={2.5}
            />
            {remoteTargetEnd && (
              <Line
                x1={toViewX(remoteHitClipped.x)}
                y1={toViewY(remoteHitClipped.y)}
                x2={toViewX(remoteTargetEnd.x)}
                y2={toViewY(remoteTargetEnd.y)}
                stroke="#FEF3C7"
                strokeWidth={4}
                strokeDasharray="9 8"
                strokeLinecap="round"
                opacity={0.86}
              />
            )}
            {remoteReflectEnd && (
              <Line
                x1={toViewX(remoteHitClipped.x)}
                y1={toViewY(remoteHitClipped.y)}
                x2={toViewX(remoteReflectEnd.x)}
                y2={toViewY(remoteReflectEnd.y)}
                stroke="#FDE68A"
                strokeWidth={4}
                strokeDasharray="8 8"
                strokeLinecap="round"
              />
            )}
          </Svg>
        )}

        {/* Layer 4: Aiming Sling & Guideline */}
        {dragState.active && canShoot && (
          <Svg
            width={size}
            height={size}
            viewBox={`${VIEW_MIN} ${VIEW_MIN} ${VIEW_SIZE} ${VIEW_SIZE}`}
            style={[StyleSheet.absoluteFill, { zIndex: 20 }]}
            pointerEvents="none"
          >
            <Circle
              cx={svx}
              cy={svy}
              r={36 + dragState.powerRatio * 74}
              fill="rgba(255,255,255,0.06)"
              stroke={dragState.powerRatio < 0.085 ? '#94A3B8' : powerColor}
              strokeWidth={5}
            />
            <Line
              x1={svx}
              y1={svy}
              x2={svx + (flipBoard ? -dragState.pullDx : dragState.pullDx)}
              y2={svy + (flipBoard ? -dragState.pullDy : dragState.pullDy)}
              stroke={powerColor}
              strokeWidth={6}
              strokeLinecap="round"
            />
            <Circle
              cx={svx + (flipBoard ? -dragState.pullDx : dragState.pullDx)}
              cy={svy + (flipBoard ? -dragState.pullDy : dragState.pullDy)}
              r={13}
              fill={powerColor}
              stroke="#FFFFFF"
              strokeWidth={2.5}
            />
            {aimPreview?.hitPoint && (
              <>
                <Line
                  x1={svx}
                  y1={svy}
                  x2={aimEndX}
                  y2={aimEndY}
                  stroke={strikerValid ? '#FFFFFF' : '#EF4444'}
                  strokeWidth={5.5}
                  strokeDasharray="13 10"
                  strokeLinecap="round"
                />
                <Circle
                  cx={aimEndX}
                  cy={aimEndY}
                  r={30}
                  fill="rgba(255,255,255,0.18)"
                  stroke={strikerValid ? '#FFFFFF' : '#EF4444'}
                  strokeWidth={3.5}
                />
                {humanTargetEnd && (
                  <Line
                    x1={aimEndX}
                    y1={aimEndY}
                    x2={toViewX(humanTargetEnd.x)}
                    y2={toViewY(humanTargetEnd.y)}
                    stroke="#FEF3C7"
                    strokeWidth={4.5}
                    strokeDasharray="9 8"
                    strokeLinecap="round"
                    opacity={0.86}
                  />
                )}
                {humanReflectEnd && (
                  <Line
                    x1={aimEndX}
                    y1={aimEndY}
                    x2={toViewX(humanReflectEnd.x)}
                    y2={toViewY(humanReflectEnd.y)}
                    stroke="#FDE68A"
                    strokeWidth={4.5}
                    strokeDasharray="8 8"
                    strokeLinecap="round"
                  />
                )}
              </>
            )}
          </Svg>
        )}

        {/* Power % / Cancel Badge while aiming */}
        {dragState.active && canShoot && (
          <View
            pointerEvents="none"
            style={[
              styles.powerBadge,
              { borderColor: dragState.powerRatio < 0.085 ? '#94A3B8' : powerColor },
            ]}
          >
            <Text
              style={[
                styles.powerBadgeText,
                { color: dragState.powerRatio < 0.085 ? '#CBD5E1' : powerColor },
              ]}
            >
              {dragState.powerRatio < 0.085 ? 'CANCEL' : `${Math.round(dragState.powerRatio * 100)}%`}
            </Text>
          </View>
        )}

        {/* Layer 5: Pre-mounted GPU Shatter Impact Ring */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sprite,
            {
              width: 36,
              height: 36,
              borderRadius: 18,
              borderWidth: 3,
              borderColor: '#FFFFFF',
              zIndex: 25,
            },
            impactStyle,
          ]}
        />

        {/* Layer 6: Pre-mounted GPU Dual Pocket Effect Burst Waves */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sprite,
            {
              width: 56,
              height: 56,
              borderRadius: 28,
              borderWidth: 5,
              borderColor: pocket.style !== 'none' ? pocket.ringColor : '#FACC15',
              backgroundColor: pocket.style !== 'none' ? `${pocket.innerColor}33` : 'rgba(250,204,21,0.22)',
              zIndex: 26,
            },
            burstStyle,
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sprite,
            {
              width: 36,
              height: 36,
              borderRadius: 18,
              borderWidth: 3.5,
              borderColor: '#FEF9C3',
              backgroundColor: 'rgba(254, 249, 195, 0.25)',
              zIndex: 27,
            },
            burstInnerStyle,
          ]}
        />
      </View>
    );
  }),
);

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.62,
    shadowRadius: 28,
    elevation: 22,
  },
  sprite: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  strikerSpriteWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  powerBadge: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.86)',
    borderWidth: 1.5,
    zIndex: 28,
  },
  powerBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
});
