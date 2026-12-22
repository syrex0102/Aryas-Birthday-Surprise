import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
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
  MAX_LAUNCH_SPEED,
  MAX_PULL_DISTANCE,
  MIN_LAUNCH_SPEED,
  POCKETS,
  POCKET_RADIUS,
  computeAimPreview,
  getBaselineY,
  isStrikerPlacementValid,
  type CarromPiece,
  type CarromSeat,
} from '@/services/carrom/carromEngine';
import {
  CARROM_POCKETS,
  CARROM_POWERS,
  CARROM_PUCKS,
  CARROM_TRAILS,
  type PocketEffectDef,
  type PowerDef,
  type PuckDef,
  type TrailDef,
} from '@/services/carrom/carromEquipment';
import { PowerRingSvg, StrikerDiscSvg } from '@/components/carrom/CarromArtwork';

export type CarromBoardThemeId = 'classic' | 'royal' | 'walnut';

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
];

export interface StrikerTrailPoint {
  x: number;
  y: number;
}

export interface CarromBoardViewHandle {
  /**
   * Moves pieces directly on GPU-composited native transforms without re-rendering
   * the board SVG or parent React screen! Guarantees silky real-time 60 FPS shatter!
   */
  syncPiecesDirect: (pieces: CarromPiece[], flipBoard: boolean) => void;
  /** Moves only the striker along the baseline instantaneously with zero React lag */
  syncStrikerXDirect: (strikerX: number, seat: CarromSeat, flipBoard: boolean) => void;
  /** Shows a brief crisp shatter ring flash on hard coin collision */
  triggerImpact: (boardX: number, boardY: number, strength: number) => void;
  /** Shows an expanding equipped Pocket Effect burst when a coin drops in a corner pocket */
  triggerPocketBurst: (boardX: number, boardY: number) => void;
  /** Updates the fast flying striker trail ribbon without re-rendering parent */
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
  trailId?: string;
  pocketId?: string;
  boardTheme?: CarromBoardThemeId;
  /** Real striker Force stat 1..15 scales shot speed */
  forceStat?: number;
  /** Real striker Aim stat 1..15 scales dotted guideline length */
  aimStat?: number;
  onShoot: (strikerX: number, vx: number, vy: number) => void;
  size: number;
}

const FRAME_PADDING = 34;
const VIEW_MIN = -FRAME_PADDING;
const VIEW_SIZE = BOARD_SIZE + FRAME_PADDING * 2;

/**
 * STATIC BOARD LAYER: Memoized once per theme/pocket/size!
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
    <Svg
      width={size}
      height={size}
      viewBox={`${VIEW_MIN} ${VIEW_MIN} ${VIEW_SIZE} ${VIEW_SIZE}`}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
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
      {/* Subtle delicate outer frame border line inside playing surface */}
      <Rect x={22} y={22} width={BOARD_SIZE - 44} height={BOARD_SIZE - 44} rx={26} fill="none" stroke="#78350F" strokeWidth={1.6} opacity={0.28} />

      {/* Realistic Fine Wood Grain Curves */}
      {Array.from({ length: 28 }).map((_, i) => {
        const gy = 30 + i * 34;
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

      {/* 4 Classic Tournament Diagonal Aiming Arrows + Ornate Crescent Arcs */}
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

      {/* Ornate 16-Petal Royal Burgundy & Gold Center Mandala Compass Rosette */}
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

      {/* Horizontal Mahogany Baselines with Ruby-Gold Beveled Medallions */}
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

      {/* Vertical Side Decorative Baselines */}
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

      {/* Subtle Satin Varnish Sheen across the Playing Surface */}
      <Rect x={0} y={0} width={BOARD_SIZE} height={BOARD_SIZE} rx={36} fill="url(#cbVarnish)" />

      {/* Velvet-Lined Recessed Obsidian Corner Pockets + Brushed Gold Rim */}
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
            <Circle cx={pk.x} cy={pk.y} r={POCKET_RADIUS - 8} fill="none" stroke={pocket.innerColor} strokeWidth={2.5} opacity={0.78} />
          )}
        </G>
      ))}
    </Svg>
  );
});

/**
 * Authentic classic lathe-turned Carrom coin sprite (crisp Ivory White, Jet Black,
 * and Royal Crimson+Gold Queen). Unmistakable at a glance on every board theme.
 */
const CoinDiscSprite = React.memo(function CoinDiscSprite({
  kind,
  diameter,
  puck,
}: {
  kind: 'white' | 'black' | 'queen';
  diameter: number;
  puck: PuckDef;
}) {
  const isClassic = puck.id === 'white' || puck.id === 'black';
  const baseColor =
    kind === 'white'
      ? (isClassic ? '#FBF3E2' : puck.whiteFill[1])
      : kind === 'black'
        ? (isClassic ? '#1F2329' : puck.blackFill[1])
        : '#C81E32';
  const borderColor =
    kind === 'white'
      ? '#8B6235'
      : kind === 'black'
        ? '#090A0C'
        : '#FEF08A';
  const ridgeColor =
    kind === 'white'
      ? '#C8A574'
      : kind === 'black'
        ? '#525866'
        : '#FACC15';
  const centerColor =
    kind === 'white'
      ? '#FFFDF7'
      : kind === 'black'
        ? '#3A404B'
        : '#FDE047';

  return (
    <View
      pointerEvents="none"
      style={{
        width: diameter,
        height: diameter,
        borderRadius: diameter / 2,
        backgroundColor: baseColor,
        borderWidth: 2,
        borderColor,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Outer lathe-turned concentric groove */}
      <View
        style={{
          width: diameter * 0.74,
          height: diameter * 0.74,
          borderRadius: (diameter * 0.74) / 2,
          borderWidth: 1.5,
          borderColor: ridgeColor,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Inner crown / emblem */}
        <View
          style={{
            width: diameter * 0.42,
            height: diameter * 0.42,
            borderRadius: (diameter * 0.42) / 2,
            backgroundColor: centerColor,
            borderWidth: kind === 'queen' ? 1.4 : 1,
            borderColor: kind === 'queen' ? '#991B1B' : ridgeColor,
            opacity: kind === 'queen' ? 0.98 : kind === 'black' ? 0.65 : 0.9,
          }}
        />
      </View>
      {/* Glossy top-left specular catchlight */}
      <View
        style={{
          position: 'absolute',
          top: diameter * 0.13,
          left: diameter * 0.19,
          width: diameter * 0.3,
          height: diameter * 0.15,
          borderRadius: diameter * 0.1,
          backgroundColor: '#FFFFFF',
          opacity: kind === 'black' ? 0.32 : 0.68,
          transform: [{ rotate: '-22deg' }],
        }}
      />
    </View>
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
      trailId = 'none',
      pocketId = 'none',
      boardTheme = 'classic',
      forceStat = 8,
      aimStat = 8,
      onShoot,
      size,
    },
    ref,
  ) {
    const [dragState, setDragState] = useState<{
      pullDx: number;
      pullDy: number;
      aimDx: number;
      aimDy: number;
      powerRatio: number;
      active: boolean;
    }>({ pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: false });

    // Pre-mounted GPU-animated shockwave & pocket burst rings (ZERO React re-render during physics!)
    const impactAnim = useRef(new Animated.Value(0)).current;
    const impactRef = useRef<View | null>(null);
    const impactOpacity = useMemo(
      () => impactAnim.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 0.92, 0] }),
      [impactAnim],
    );
    const impactScale = useMemo(
      () => impactAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.2] }),
      [impactAnim],
    );

    const burstAnim = useRef(new Animated.Value(0)).current;
    const burstRef = useRef<View | null>(null);
    const burstOpacity = useMemo(
      () => burstAnim.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 1, 0] }),
      [burstAnim],
    );
    const burstScale = useMemo(
      () => burstAnim.interpolate({ inputRange: [0, 1], outputRange: [0.55, 2.15] }),
      [burstAnim],
    );

    // Pre-mounted native striker trail dots (ZERO SVG / React re-render per frame!)
    const TRAIL_SLOT_COUNT = 8;
    const trailRefs = useRef<Array<View | null>>([]);

    // Direct native View refs for every piece (ZERO React re-render during physics ticks!)
    const spriteRefs = useRef<Map<string, View>>(new Map());
    const layoutSizeRef = useRef(size);
    layoutSizeRef.current = size;

    const propsRef = useRef({ canShoot, strikerX, activeSeat, flipBoard, onShoot, forceStat });
    propsRef.current = { canShoot, strikerX, activeSeat, flipBoard, onShoot, forceStat };
    const currentAimRef = useRef({ aimDx: 0, aimDy: 0, powerRatio: 0 });
    const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
    const moveRafRef = useRef<number | null>(null);
    const pendingDragRef = useRef<typeof dragState | null>(null);

    // Immediately cancel any lingering drag/aim preview whenever human loses shoot ownership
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
    const puck: PuckDef = useMemo(
      () => CARROM_PUCKS.find((p) => p.id === puckId) ?? CARROM_PUCKS[0],
      [puckId],
    );
    const power: PowerDef | null = useMemo(
      () => CARROM_POWERS.find((p) => p.id === powerId) ?? null,
      [powerId],
    );
    const trail: TrailDef = useMemo(
      () => CARROM_TRAILS.find((t) => t.id === trailId) ?? CARROM_TRAILS[0],
      [trailId],
    );
    const trailRef = useRef<TrailDef>(trail);
    trailRef.current = trail;
    const pocket: PocketEffectDef = useMemo(
      () => CARROM_POCKETS.find((p) => p.id === pocketId) ?? CARROM_POCKETS[0],
      [pocketId],
    );

    const pxPerUnit = size / VIEW_SIZE;
    const toScreenX = (bx: number, flip = flipBoard) =>
      ((flip ? BOARD_SIZE - bx : bx) - VIEW_MIN) * pxPerUnit;
    const toScreenY = (by: number, flip = flipBoard) =>
      ((flip ? BOARD_SIZE - by : by) - VIEW_MIN) * pxPerUnit;

    const toViewX = (bx: number) => (flipBoard ? BOARD_SIZE - bx : bx);
    const toViewY = (by: number) => (flipBoard ? BOARD_SIZE - by : by);

    useImperativeHandle(ref, () => ({
      syncPiecesDirect(livePieces, isFlipped) {
        const s = layoutSizeRef.current / VIEW_SIZE;
        for (const p of livePieces) {
          const el = spriteRefs.current.get(p.id);
          if (!el) continue;
          const rPx = p.radius * s;
          if (p.pocketed) {
            el.setNativeProps({ style: { opacity: 0 } });
            continue;
          }
          const bx = isFlipped ? BOARD_SIZE - p.x : p.x;
          const by = isFlipped ? BOARD_SIZE - p.y : p.y;
          const tx = (bx - VIEW_MIN) * s - rPx;
          const ty = (by - VIEW_MIN) * s - rPx;
          el.setNativeProps({
            style: {
              opacity: 1,
              transform: [{ translateX: tx }, { translateY: ty }],
            },
          });
        }
      },
      syncStrikerXDirect(nextStrikerX, seat, isFlipped) {
        const el = spriteRefs.current.get('striker');
        if (!el) return;
        const s = layoutSizeRef.current / VIEW_SIZE;
        const rPx = 30 * s;
        const bx = isFlipped ? BOARD_SIZE - nextStrikerX : nextStrikerX;
        const by = isFlipped ? BOARD_SIZE - getBaselineY(seat) : getBaselineY(seat);
        const tx = (bx - VIEW_MIN) * s - rPx;
        const ty = (by - VIEW_MIN) * s - rPx;
        el.setNativeProps({
          style: {
            opacity: 1,
            transform: [{ translateX: tx }, { translateY: ty }],
          },
        });
      },
      triggerImpact(bx, by, strength) {
        if (strength < 0.28) return;
        const s = layoutSizeRef.current / VIEW_SIZE;
        const vx = propsRef.current.flipBoard ? BOARD_SIZE - bx : bx;
        const vy = propsRef.current.flipBoard ? BOARD_SIZE - by : by;
        impactRef.current?.setNativeProps({
          style: { left: (vx - VIEW_MIN) * s - 18, top: (vy - VIEW_MIN) * s - 18 },
        });
        impactAnim.stopAnimation();
        impactAnim.setValue(0);
        Animated.timing(impactAnim, {
          toValue: 1,
          duration: 210,
          useNativeDriver: true,
        }).start();
      },
      triggerPocketBurst(bx, by) {
        const s = layoutSizeRef.current / VIEW_SIZE;
        const vx = propsRef.current.flipBoard ? BOARD_SIZE - bx : bx;
        const vy = propsRef.current.flipBoard ? BOARD_SIZE - by : by;
        burstRef.current?.setNativeProps({
          style: { left: (vx - VIEW_MIN) * s - 28, top: (vy - VIEW_MIN) * s - 28 },
        });
        burstAnim.stopAnimation();
        burstAnim.setValue(0);
        Animated.timing(burstAnim, {
          toValue: 1,
          duration: 420,
          useNativeDriver: true,
        }).start();
      },
      syncTrailDirect(points) {
        const s = layoutSizeRef.current / VIEW_SIZE;
        const isFlipped = propsRef.current.flipBoard;
        const activeTrail = trailRef.current;
        for (let i = 0; i < TRAIL_SLOT_COUNT; i += 1) {
          const el = trailRefs.current[i];
          if (!el) continue;
          const pt = points[points.length - 1 - i];
          if (!pt || activeTrail.style === 'none') {
            el.setNativeProps({ style: { opacity: 0 } });
            continue;
          }
          const bx = isFlipped ? BOARD_SIZE - pt.x : pt.x;
          const by = isFlipped ? BOARD_SIZE - pt.y : pt.y;
          const ratio = 1 - i / TRAIL_SLOT_COUNT;
          const dotSize = Math.max(8, (14 + ratio * 28) * s);
          el.setNativeProps({
            style: {
              opacity: ratio * 0.56,
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: i < 3 ? activeTrail.colors[0] : activeTrail.colors[1],
              transform: [
                { translateX: (bx - VIEW_MIN) * s - dotSize / 2 },
                { translateY: (by - VIEW_MIN) * s - dotSize / 2 },
              ],
            },
          });
        }
      },
    }));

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
            const { canShoot: allowed, strikerX: sx, onShoot: fire, forceStat: fStat } = propsRef.current;
            currentAimRef.current = { aimDx: 0, aimDy: 0, powerRatio: 0 };
            setDragState({ pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: false });
            if (!hadOrigin || !allowed || powerRatio < 0.085) return;
            const forceScale = 0.96 + (fStat / 15) * 0.24;
            const speed = Math.max(
              MIN_LAUNCH_SPEED,
              Math.pow(powerRatio, 0.96) * MAX_LAUNCH_SPEED * forceScale,
            );
            fire(sx, aimDx * speed, aimDy * speed);
          },
          onPanResponderTerminate: () => {
            if (moveRafRef.current !== null) {
              cancelAnimationFrame(moveRafRef.current);
              moveRafRef.current = null;
            }
            dragOriginRef.current = null;
            currentAimRef.current = { aimDx: 0, aimDy: 0, powerRatio: 0 };
            setDragState({ pullDx: 0, pullDy: 0, aimDx: 0, aimDy: 0, powerRatio: 0, active: false });
          },
        }),
      [],
    );

    const handleLayout = (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      if (w > 0) layoutSizeRef.current = w;
    };

    const strikerValid = isStrikerPlacementValid(pieces, strikerX, activeSeat);
    const strikerPosY = getBaselineY(activeSeat);

    const aimPreview = useMemo(() => {
      if (!dragState.active || !canShoot || dragState.powerRatio < 0.085) return null;
      return computeAimPreview(
        pieces,
        strikerX,
        activeSeat,
        dragState.aimDx,
        dragState.aimDy,
        dragState.powerRatio,
      );
    }, [activeSeat, canShoot, dragState, pieces, strikerX]);

    const svx = toViewX(strikerX);
    const svy = toViewY(strikerPosY);
    const powerColor =
      dragState.powerRatio > 0.8
        ? '#EF4444'
        : dragState.powerRatio > 0.5
          ? '#F97316'
          : dragState.powerRatio > 0.28
            ? '#FACC15'
            : '#4ADE80';

    let aimEndX = svx;
    let aimEndY = svy;
    const targetArrowLength = 120 + (aimStat / 15) * 110;
    if (aimPreview?.hitPoint) {
      const hx = toViewX(aimPreview.hitPoint.x);
      const hy = toViewY(aimPreview.hitPoint.y);
      const dx = hx - svx;
      const dy = hy - svy;
      const dist = Math.hypot(dx, dy);
      const maxLine = 460 + (aimStat / 15) * 560;
      if (dist > maxLine) {
        aimEndX = svx + (dx / dist) * maxLine;
        aimEndY = svy + (dy / dist) * maxLine;
      } else {
        aimEndX = hx;
        aimEndY = hy;
      }
    }

    const coinDiameter = 23 * 2 * pxPerUnit;
    const strikerDiameter = 30 * 2 * pxPerUnit;

    return (
      <View
        style={[styles.wrap, { width: size, height: size }]}
        onLayout={handleLayout}
        {...panResponder.panHandlers}
      >
        {/* Layer 1: Static Wood Board SVG (memoized once!) */}
        <StaticCarromBoard size={size} theme={theme} pocket={pocket} />

        {/* Layer 2: Pre-mounted GPU-Direct Striker Motion Trail (zero React re-render!) */}
        {Array.from({ length: TRAIL_SLOT_COUNT }).map((_, idx) => (
          <View
            key={`tr-${idx}`}
            ref={(node) => {
              trailRefs.current[idx] = node;
            }}
            pointerEvents="none"
            style={[
              styles.sprite,
              {
                width: 16,
                height: 16,
                borderRadius: 8,
                opacity: 0,
                backgroundColor: trail.colors[0] === 'transparent' ? '#FFFFFF' : trail.colors[0],
                zIndex: 5,
              },
            ]}
          />
        ))}

        {/* Layer 3: GPU-Accelerated Native Sprite Layer (60 FPS ZERO SVG REBUILD!) */}
        {pieces.map((p) => {
          const diam = p.kind === 'striker' ? strikerDiameter : coinDiameter;
          const tx = toScreenX(p.x) - diam / 2;
          const ty = toScreenY(p.y) - diam / 2;
          return (
            <View
              key={p.id}
              ref={(node) => {
                if (node) spriteRefs.current.set(p.id, node);
                else spriteRefs.current.delete(p.id);
              }}
              pointerEvents="none"
              style={[
                styles.sprite,
                {
                  width: diam,
                  height: diam,
                  opacity: p.pocketed ? 0 : 1,
                  transform: [{ translateX: tx }, { translateY: ty }],
                  zIndex: p.kind === 'striker' ? 12 : 6,
                },
              ]}
            >
              {p.kind === 'striker' ? (
                <View style={styles.strikerSpriteWrap}>
                  {/* Glowing Equipped Power Ring Aura (exact Screenshot 6 look!) */}
                  {power && canShoot && (
                    <View
                      style={{
                        position: 'absolute',
                        width: diam * 1.56,
                        height: diam * 1.56,
                        opacity: dragState.active ? 0.92 : 0.68,
                      }}
                    >
                      <PowerRingSvg power={power} size={diam * 1.56} />
                    </View>
                  )}
                  <StrikerDiscSvg id={strikerId} size={diam} />
                  {!strikerValid && canShoot && (
                    <View
                      style={[
                        StyleSheet.absoluteFill,
                        { borderRadius: diam / 2, backgroundColor: 'rgba(239,68,68,0.45)' },
                      ]}
                    />
                  )}
                </View>
              ) : (
                <CoinDiscSprite kind={p.kind} diameter={diam} puck={puck} />
              )}
            </View>
          );
        })}

        {/* Layer 4: Aiming Sling, Dotted Guideline & Ghost Target (only when dragging!) */}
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
                {/* Subtle ivory/gold target direction indicator (BLUE line completely removed!) */}
                {aimPreview.targetDir &&
                  Math.hypot(
                    aimEndX - toViewX(aimPreview.hitPoint.x),
                    aimEndY - toViewY(aimPreview.hitPoint.y),
                  ) < 12 && (
                    <Line
                      x1={aimEndX}
                      y1={aimEndY}
                      x2={
                        aimEndX +
                        (flipBoard ? -aimPreview.targetDir.x : aimPreview.targetDir.x) *
                          Math.min(targetArrowLength, 140)
                      }
                      y2={
                        aimEndY +
                        (flipBoard ? -aimPreview.targetDir.y : aimPreview.targetDir.y) *
                          Math.min(targetArrowLength, 140)
                      }
                      stroke="#FEF3C7"
                      strokeWidth={4.5}
                      strokeDasharray="9 8"
                      strokeLinecap="round"
                      opacity={0.86}
                    />
                  )}
                {aimPreview.reflectDir &&
                  Math.hypot(
                    aimEndX - toViewX(aimPreview.hitPoint.x),
                    aimEndY - toViewY(aimPreview.hitPoint.y),
                  ) < 12 && (
                    <Line
                      x1={aimEndX}
                      y1={aimEndY}
                      x2={
                        aimEndX +
                        (flipBoard ? -aimPreview.reflectDir.x : aimPreview.reflectDir.x) * 145
                      }
                      y2={
                        aimEndY +
                        (flipBoard ? -aimPreview.reflectDir.y : aimPreview.reflectDir.y) * 145
                      }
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
              {
                borderColor: dragState.powerRatio < 0.085 ? '#94A3B8' : powerColor,
              },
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

        {/* Layer 5: Pre-mounted Shatter Impact Flash Ring (zero re-render!) */}
        <Animated.View
          ref={impactRef}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: -100,
            top: -100,
            width: 36,
            height: 36,
            borderRadius: 18,
            borderWidth: 3,
            borderColor: '#FFFFFF',
            zIndex: 25,
            opacity: impactOpacity,
            transform: [{ scale: impactScale }],
          }}
        />

        {/* Layer 6: Pre-mounted Corner Pocket Effect Burst Ring (zero re-render!) */}
        <Animated.View
          ref={burstRef}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: -100,
            top: -100,
            width: 56,
            height: 56,
            borderRadius: 28,
            borderWidth: 5,
            borderColor: pocket.style !== 'none' ? pocket.ringColor : '#FACC15',
            backgroundColor: pocket.style !== 'none' ? `${pocket.innerColor}33` : 'rgba(250,204,21,0.22)',
            zIndex: 26,
            opacity: burstOpacity,
            transform: [{ scale: burstScale }],
          }}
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
