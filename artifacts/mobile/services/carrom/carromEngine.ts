/**
 * Pure deterministic 2D physics & rules engine for Carrom Pool.
 * Supports 3 authentic modes:
 *  - 'carrom'    : Classic Carrom (9 white, 9 black, 1 red Queen with cover rule)
 *  - 'freestyle' : Points race (White 20, Black 10, Queen 50 w/ cover, first to 120)
 *  - 'disc_pool' : Disc Pool (9 white, 9 black, no Queen — clear your color first)
 */

export type CarromMode = 'carrom' | 'freestyle' | 'disc_pool';
export type CarromPieceKind = 'white' | 'black' | 'queen' | 'striker';
export type CarromSeat = 0 | 1;
export type CarromAiDifficulty = 'easy' | 'medium' | 'pro';

export interface CarromModeInfo {
  id: CarromMode;
  title: string;
  tagline: string;
  badge: string;
  accent: string;
  winRule: string;
}

export const CARROM_MODES: readonly CarromModeInfo[] = [
  {
    id: 'disc_pool',
    title: 'Disc Pool',
    tagline: 'Pocket all 9 of your discs first. No Queen — fast, pure skill.',
    badge: 'POPULAR',
    accent: '#38BDF8',
    winRule: 'First to clear all 9 discs wins',
  },
  {
    id: 'carrom',
    title: 'Classic Carrom',
    tagline: 'Traditional 19-coin board with the iconic Red Queen cover rule.',
    badge: 'CLASSIC',
    accent: '#F43F8E',
    winRule: 'Cover Queen + clear your discs',
  },
  {
    id: 'freestyle',
    title: 'Freestyle',
    tagline: 'Score points with any disc. White 20 · Black 10 · Queen 50.',
    badge: 'POINTS',
    accent: '#F4C97A',
    winRule: 'First to 120 points wins',
  },
] as const;

export const BOARD_SIZE = 1000;
export const BOARD_CENTER = 500;
export const COIN_RADIUS = 23;
export const STRIKER_RADIUS = 30;
export const POCKET_OFFSET = 58;
export const POCKET_RADIUS = 50;
export const POCKET_CAPTURE_RADIUS = 56;
export const POCKET_PULL_RADIUS = 92;
export const BASELINE_BOTTOM_Y = 824;
export const BASELINE_TOP_Y = 176;
export const BASELINE_MIN_X = 186;
export const BASELINE_MAX_X = 814;
export const MAX_PULL_DISTANCE = 165;
// Fast, snappy Miniclip Carrom speeds (real-time, zero slow-motion)
export const MAX_LAUNCH_SPEED = 2650;
export const MIN_LAUNCH_SPEED = 260;
export const FREESTYLE_TARGET_SCORE = 120;

export const POCKETS: ReadonlyArray<{ id: number; x: number; y: number }> = [
  { id: 0, x: POCKET_OFFSET, y: POCKET_OFFSET },
  { id: 1, x: BOARD_SIZE - POCKET_OFFSET, y: POCKET_OFFSET },
  { id: 2, x: POCKET_OFFSET, y: BOARD_SIZE - POCKET_OFFSET },
  { id: 3, x: BOARD_SIZE - POCKET_OFFSET, y: BOARD_SIZE - POCKET_OFFSET },
];

export interface CarromPiece {
  id: string;
  kind: CarromPieceKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  pocketed: boolean;
  /** Visual fall progress 0..1 while animating down a pocket funnel */
  sinkProgress?: number;
}

export interface CarromShotSummary {
  pocketedIds: string[];
  pocketedKinds: CarromPieceKind[];
  strikerFoul: boolean;
  queenPocketedNow: boolean;
  queenCoveredNow: boolean;
  queenReturned: boolean;
  penaltyReturned: boolean;
  extraTurn: boolean;
  pointsAwarded: [number, number];
  banner: string | null;
}

export interface CarromGameState {
  mode: CarromMode;
  turn: CarromSeat;
  /** Assigned colors per seat for carrom/disc_pool (0 = white, 1 = black) */
  seatColor: ['white', 'black'];
  pieces: CarromPiece[];
  scores: [number, number];
  pocketedCounts: [{ white: number; black: number; queen: number }, { white: number; black: number; queen: number }];
  queenOwner: CarromSeat | null;
  queenPendingCover: CarromSeat | null;
  shotSeq: number;
  strikerX: number;
  phase: 'aiming' | 'shooting' | 'gameover';
  winner: CarromSeat | 'draw' | null;
  winReason: string | null;
  lastBanner: string | null;
}

export interface CarromPhysicsEvents {
  coinHitStrength: number;
  wallHitStrength: number;
  pocketedIds: string[];
  /** Board coordinate of strongest coin collision this step (for shatter shockwave FX) */
  impactPoint?: { x: number; y: number } | null;
}

export interface CarromAimPreview {
  valid: boolean;
  hitPoint: { x: number; y: number } | null;
  hitKind: 'piece' | 'wall' | 'none';
  targetPieceId: string | null;
  targetDir: { x: number; y: number } | null;
  reflectDir: { x: number; y: number } | null;
  powerRatio: number;
}

export function getBaselineY(seat: CarromSeat): number {
  return seat === 0 ? BASELINE_BOTTOM_Y : BASELINE_TOP_Y;
}

/**
 * Single authoritative ownership mapping between player seat ID and coin color.
 * Seat 0 is ALWAYS White; Seat 1 is ALWAYS Black. Never depends on board rotation.
 */
export function getSeatPieceColor(state: Pick<CarromGameState, 'seatColor'>, seat: CarromSeat): 'white' | 'black' {
  return state.seatColor[seat];
}

export function getSeatRemainingCoins(state: CarromGameState, seat: CarromSeat): number {
  const color = getSeatPieceColor(state, seat);
  return countRemainingByKind(state.pieces, color);
}

export function clampStrikerX(x: number): number {
  return Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, x));
}

export function createInitialPieces(mode: CarromMode): CarromPiece[] {
  const pieces: CarromPiece[] = [];
  const d = COIN_RADIUS * 2 + 1.4;

  if (mode === 'disc_pool') {
    // Authentic symmetrical Disc Pool cluster: center cross + outer ring
    const add = (id: string, kind: CarromPieceKind, x: number, y: number) =>
      pieces.push({ id, kind, x, y, vx: 0, vy: 0, radius: COIN_RADIUS, pocketed: false });

    // 9 White + 9 Black arranged neatly around the center rosette
    let w = 0;
    let b = 0;
    const innerRingCount = 6;
    for (let i = 0; i < innerRingCount; i += 1) {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      const isWhite = i % 2 === 0;
      add(
        isWhite ? `w${w++}` : `b${b++}`,
        isWhite ? 'white' : 'black',
        BOARD_CENTER + Math.cos(a) * d,
        BOARD_CENTER + Math.sin(a) * d,
      );
    }
    const outerRingCount = 12;
    for (let i = 0; i < outerRingCount; i += 1) {
      const a = (i * Math.PI) / 6 - Math.PI / 2;
      const rad = i % 2 === 0 ? d * 2 : d * Math.sqrt(3);
      const isWhite = i % 2 === 0;
      add(
        isWhite ? `w${w++}` : `b${b++}`,
        isWhite ? 'white' : 'black',
        BOARD_CENTER + Math.cos(a) * rad,
        BOARD_CENTER + Math.sin(a) * rad,
      );
    }
  } else {
    // Classic Carrom / Freestyle 19-coin hex rack with Queen dead center
    pieces.push({
      id: 'q0',
      kind: 'queen',
      x: BOARD_CENTER,
      y: BOARD_CENTER,
      vx: 0,
      vy: 0,
      radius: COIN_RADIUS,
      pocketed: false,
    });
    let w = 0;
    let b = 0;
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      const isWhite = i % 2 === 0;
      pieces.push({
        id: isWhite ? `w${w++}` : `b${b++}`,
        kind: isWhite ? 'white' : 'black',
        x: BOARD_CENTER + Math.cos(a) * d,
        y: BOARD_CENTER + Math.sin(a) * d,
        vx: 0,
        vy: 0,
        radius: COIN_RADIUS,
        pocketed: false,
      });
    }
    for (let i = 0; i < 12; i += 1) {
      const a = (i * Math.PI) / 6 - Math.PI / 2;
      const rad = i % 2 === 0 ? d * 2 : d * Math.sqrt(3);
      const isWhite = i % 2 === 0;
      pieces.push({
        id: isWhite ? `w${w++}` : `b${b++}`,
        kind: isWhite ? 'white' : 'black',
        x: BOARD_CENTER + Math.cos(a) * rad,
        y: BOARD_CENTER + Math.sin(a) * rad,
        vx: 0,
        vy: 0,
        radius: COIN_RADIUS,
        pocketed: false,
      });
    }
  }

  pieces.push({
    id: 'striker',
    kind: 'striker',
    x: BOARD_CENTER,
    y: BASELINE_BOTTOM_Y,
    vx: 0,
    vy: 0,
    radius: STRIKER_RADIUS,
    pocketed: false,
  });

  return pieces;
}

export function createInitialGameState(mode: CarromMode, startingSeat: CarromSeat = 0): CarromGameState {
  const pieces = createInitialPieces(mode);
  const striker = pieces.find((p) => p.kind === 'striker');
  if (striker) {
    striker.x = BOARD_CENTER;
    striker.y = getBaselineY(startingSeat);
  }
  return {
    mode,
    turn: startingSeat,
    seatColor: ['white', 'black'],
    pieces,
    scores: [0, 0],
    pocketedCounts: [
      { white: 0, black: 0, queen: 0 },
      { white: 0, black: 0, queen: 0 },
    ],
    queenOwner: null,
    queenPendingCover: null,
    shotSeq: 0,
    strikerX: BOARD_CENTER,
    phase: 'aiming',
    winner: null,
    winReason: null,
    lastBanner: null,
  };
}

export function isStrikerPlacementValid(pieces: CarromPiece[], x: number, seat: CarromSeat): boolean {
  const sx = clampStrikerX(x);
  const sy = getBaselineY(seat);
  const minGap = 4;
  for (const p of pieces) {
    if (p.pocketed || p.kind === 'striker') continue;
    const dist = Math.hypot(p.x - sx, p.y - sy);
    if (dist < p.radius + STRIKER_RADIUS + minGap) {
      return false;
    }
  }
  return true;
}

export function findNearestValidStrikerX(pieces: CarromPiece[], desiredX: number, seat: CarromSeat): number {
  const clamped = clampStrikerX(desiredX);
  if (isStrikerPlacementValid(pieces, clamped, seat)) return clamped;
  const maxSpan = BASELINE_MAX_X - BASELINE_MIN_X;
  for (let delta = 4; delta <= maxSpan; delta += 4) {
    const right = clamped + delta;
    if (right <= BASELINE_MAX_X && isStrikerPlacementValid(pieces, right, seat)) return right;
    const left = clamped - delta;
    if (left >= BASELINE_MIN_X && isStrikerPlacementValid(pieces, left, seat)) return left;
  }
  // If every slot is crowded, pick the coordinate with maximum clearance from all coins.
  const sy = getBaselineY(seat);
  let bestX = clamped;
  let bestClearance = -Infinity;
  for (let cand = BASELINE_MIN_X; cand <= BASELINE_MAX_X; cand += 4) {
    let minClear = Infinity;
    for (const p of pieces) {
      if (p.pocketed || p.kind === 'striker') continue;
      const c = Math.hypot(p.x - cand, p.y - sy) - (p.radius + STRIKER_RADIUS);
      if (c < minClear) minClear = c;
    }
    if (minClear > bestClearance) {
      bestClearance = minClear;
      bestX = cand;
    }
  }
  return bestX;
}

export function findOpenCenterSpot(pieces: CarromPiece[], radius = COIN_RADIUS): { x: number; y: number } {
  const isClear = (cx: number, cy: number) =>
    pieces.every((p) => p.pocketed || p.kind === 'striker' || Math.hypot(p.x - cx, p.y - cy) >= p.radius + radius + 3);
  if (isClear(BOARD_CENTER, BOARD_CENTER)) return { x: BOARD_CENTER, y: BOARD_CENTER };
  for (let r = radius * 1.4; r <= 240; r += 10) {
    const steps = 16;
    for (let i = 0; i < steps; i += 1) {
      const a = (i * Math.PI * 2) / steps;
      const cx = BOARD_CENTER + Math.cos(a) * r;
      const cy = BOARD_CENTER + Math.sin(a) * r;
      if (isClear(cx, cy)) return { x: cx, y: cy };
    }
  }
  return { x: BOARD_CENTER, y: BOARD_CENTER };
}

/**
 * Advances physics by dt seconds using sub-stepping so high-speed shots never tunnel.
 */
export function stepCarromPhysics(
  pieces: CarromPiece[],
  dtSeconds: number,
  substeps = 8,
): CarromPhysicsEvents {
  const events: CarromPhysicsEvents = {
    coinHitStrength: 0,
    wallHitStrength: 0,
    pocketedIds: [],
    impactPoint: null,
  };

  const clampedDt = Math.min(Math.max(dtSeconds, 0.001), 0.085);
  const h = clampedDt / substeps;
  // Crisp, fast, Miniclip Carrom powder physics: instant break, punchy rebounds, decisive settle
  const linearDragPerSec = 1.48;
  const minStopSpeed = 32;
  const restitutionCoin = 0.93;
  const restitutionWall = 0.86;

  for (let step = 0; step < substeps; step += 1) {
    // 1. Move & apply fast smooth powder friction with strict micro-velocity snap-to-zero
    for (const p of pieces) {
      if (p.pocketed) continue;
      const speed = Math.hypot(p.vx, p.vy);
      if (speed > 0.01) {
        p.x += p.vx * h;
        p.y += p.vy * h;

        const expFactor = Math.exp(-linearDragPerSec * h);
        const lowSpeedDamp = speed < 110 ? 1.45 : 1.0;
        const coulombDecel = 275 * lowSpeedDamp * h;
        const nextSpeed = Math.max(0, speed * expFactor - coulombDecel);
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
    for (const p of pieces) {
      if (p.pocketed) continue;
      for (const pocket of POCKETS) {
        const dx = pocket.x - p.x;
        const dy = pocket.y - p.y;
        const dist = Math.hypot(dx, dy);
        const captureR = p.kind === 'striker' ? POCKET_CAPTURE_RADIUS - 4 : POCKET_CAPTURE_RADIUS;
        if (dist < captureR) {
          p.pocketed = true;
          p.vx = 0;
          p.vy = 0;
          p.x = pocket.x;
          p.y = pocket.y;
          p.sinkProgress = 1;
          events.pocketedIds.push(p.id);
          break;
        }
        if (dist < POCKET_PULL_RADIUS && dist > 1) {
          // Crisp gravity lip pulls discs near the rim cleanly into the pocket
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
    for (const p of pieces) {
      if (p.pocketed) continue;
      const min = p.radius;
      const max = BOARD_SIZE - p.radius;

      // Let pieces near corners glide smoothly into pocket rather than bouncing off invisible square corners
      const nearCorner = POCKETS.some((pk) => Math.hypot(p.x - pk.x, p.y - pk.y) < POCKET_PULL_RADIUS * 1.15);
      if (nearCorner) {
        // Hard outer frame safety clamp so fast corner ricochets never escape the board
        if (p.x < 8) { p.x = 8; p.vx = Math.abs(p.vx) * 0.5; }
        else if (p.x > BOARD_SIZE - 8) { p.x = BOARD_SIZE - 8; p.vx = -Math.abs(p.vx) * 0.5; }
        if (p.y < 8) { p.y = 8; p.vy = Math.abs(p.vy) * 0.5; }
        else if (p.y > BOARD_SIZE - 8) { p.y = BOARD_SIZE - 8; p.vy = -Math.abs(p.vy) * 0.5; }
        continue;
      }

      if (p.x < min) {
        p.x = min;
        const impact = Math.abs(p.vx);
        if (impact > 40) events.wallHitStrength = Math.max(events.wallHitStrength, impact / MAX_LAUNCH_SPEED);
        p.vx = Math.abs(p.vx) * restitutionWall;
      } else if (p.x > max) {
        p.x = max;
        const impact = Math.abs(p.vx);
        if (impact > 40) events.wallHitStrength = Math.max(events.wallHitStrength, impact / MAX_LAUNCH_SPEED);
        p.vx = -Math.abs(p.vx) * restitutionWall;
      }
      if (p.y < min) {
        p.y = min;
        const impact = Math.abs(p.vy);
        if (impact > 40) events.wallHitStrength = Math.max(events.wallHitStrength, impact / MAX_LAUNCH_SPEED);
        p.vy = Math.abs(p.vy) * restitutionWall;
      } else if (p.y > max) {
        p.y = max;
        const impact = Math.abs(p.vy);
        if (impact > 40) events.wallHitStrength = Math.max(events.wallHitStrength, impact / MAX_LAUNCH_SPEED);
        p.vy = -Math.abs(p.vy) * restitutionWall;
      }
    }

    // 4. Circle-circle elastic collisions with mass ratio (striker heavier than coin)
    for (let i = 0; i < pieces.length; i += 1) {
      const a = pieces[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < pieces.length; j += 1) {
        const b = pieces[j];
        if (b.pocketed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist || distSq < 0.0001) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;

        const massA = a.kind === 'striker' ? 2.6 : 1.0;
        const massB = b.kind === 'striker' ? 2.6 : 1.0;
        const invMassA = 1 / massA;
        const invMassB = 1 / massB;
        const totalInvMass = invMassA + invMassB;

        // Positional correction (prevent overlap/sticking)
        const overlap = minDist - dist;
        a.x -= nx * overlap * (invMassA / totalInvMass);
        a.y -= ny * overlap * (invMassA / totalInvMass);
        b.x += nx * overlap * (invMassB / totalInvMass);
        b.y += ny * overlap * (invMassB / totalInvMass);

        // Relative velocity along normal
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const relVelNormal = rvx * nx + rvy * ny;
        if (relVelNormal > 0) continue;

        const impulse = (-(1 + restitutionCoin) * relVelNormal) / totalInvMass;
        a.vx -= impulse * invMassA * nx;
        a.vy -= impulse * invMassA * ny;
        b.vx += impulse * invMassB * nx;
        b.vy += impulse * invMassB * ny;

        const strength = Math.min(1, Math.abs(relVelNormal) / 1100);
        if (strength > 0.06 && strength >= events.coinHitStrength) {
          events.coinHitStrength = strength;
          events.impactPoint = {
            x: (a.x + b.x) * 0.5,
            y: (a.y + b.y) * 0.5,
          };
        }
      }
    }
  }

  return events;
}

export function arePiecesSettled(pieces: CarromPiece[]): boolean {
  for (const p of pieces) {
    if (p.pocketed) continue;
    if (Math.abs(p.vx) > 0.5 || Math.abs(p.vy) > 0.5) return false;
  }
  return true;
}

export function countRemainingByKind(pieces: CarromPiece[], kind: CarromPieceKind): number {
  let count = 0;
  for (const p of pieces) {
    if (!p.pocketed && p.kind === kind) count += 1;
  }
  return count;
}

/**
 * Computes Miniclip-style dotted trajectory aim preview, first hit point,
 * ghost target disc arrow, and reflected cue line.
 */
export function computeAimPreview(
  pieces: CarromPiece[],
  strikerX: number,
  seat: CarromSeat,
  dirX: number,
  dirY: number,
  powerRatio: number,
): CarromAimPreview {
  const valid = isStrikerPlacementValid(pieces, strikerX, seat);
  const len = Math.hypot(dirX, dirY);
  if (len < 0.001 || powerRatio <= 0.01) {
    return {
      valid,
      hitPoint: null,
      hitKind: 'none',
      targetPieceId: null,
      targetDir: null,
      reflectDir: null,
      powerRatio: 0,
    };
  }
  const ux = dirX / len;
  const uy = dirY / len;
  const sx = clampStrikerX(strikerX);
  const sy = getBaselineY(seat);

  let closestT = Infinity;
  let hitKind: 'piece' | 'wall' | 'none' = 'none';
  let targetPiece: CarromPiece | null = null;

  // Test collision against all coins
  for (const p of pieces) {
    if (p.pocketed || p.kind === 'striker') continue;
    const ocX = p.x - sx;
    const ocY = p.y - sy;
    const proj = ocX * ux + ocY * uy;
    if (proj <= 0) continue;
    const perpSq = ocX * ocX + ocY * ocY - proj * proj;
    const sumR = STRIKER_RADIUS + p.radius;
    if (perpSq >= sumR * sumR) continue;
    const t = proj - Math.sqrt(sumR * sumR - perpSq);
    if (t > 0 && t < closestT) {
      closestT = t;
      hitKind = 'piece';
      targetPiece = p;
    }
  }

  // Test walls
  const maxDist = Math.min(closestT, 950);
  let wallNormal: { x: number; y: number } | null = null;
  if (ux < -0.0001) {
    const t = (STRIKER_RADIUS - sx) / ux;
    if (t > 0 && t < closestT) {
      closestT = t;
      hitKind = 'wall';
      targetPiece = null;
      wallNormal = { x: 1, y: 0 };
    }
  } else if (ux > 0.0001) {
    const t = (BOARD_SIZE - STRIKER_RADIUS - sx) / ux;
    if (t > 0 && t < closestT) {
      closestT = t;
      hitKind = 'wall';
      targetPiece = null;
      wallNormal = { x: -1, y: 0 };
    }
  }
  if (uy < -0.0001) {
    const t = (STRIKER_RADIUS - sy) / uy;
    if (t > 0 && t < closestT) {
      closestT = t;
      hitKind = 'wall';
      targetPiece = null;
      wallNormal = { x: 0, y: 1 };
    }
  } else if (uy > 0.0001) {
    const t = (BOARD_SIZE - STRIKER_RADIUS - sy) / uy;
    if (t > 0 && t < closestT) {
      closestT = t;
      hitKind = 'wall';
      targetPiece = null;
      wallNormal = { x: 0, y: -1 };
    }
  }

  if (!Number.isFinite(closestT) || closestT > 1200) {
    const clipped = clipSegmentToBoard(sx, sy, ux, uy, maxDist, STRIKER_RADIUS);
    return {
      valid,
      hitPoint: clipped,
      hitKind: 'none',
      targetPieceId: null,
      targetDir: null,
      reflectDir: null,
      powerRatio,
    };
  }

  const hitX = sx + ux * closestT;
  const hitY = sy + uy * closestT;

  if (hitKind === 'piece' && targetPiece) {
    const nx = targetPiece.x - hitX;
    const ny = targetPiece.y - hitY;
    const nl = Math.hypot(nx, ny) || 1;
    const tdx = nx / nl;
    const tdy = ny / nl;
    return {
      valid,
      hitPoint: { x: hitX, y: hitY },
      hitKind: 'piece',
      targetPieceId: targetPiece.id,
      targetDir: { x: tdx, y: tdy },
      reflectDir: null,
      powerRatio,
    };
  }

  if (hitKind === 'wall' && wallNormal) {
    const dot = ux * wallNormal.x + uy * wallNormal.y;
    return {
      valid,
      hitPoint: { x: hitX, y: hitY },
      hitKind: 'wall',
      targetPieceId: null,
      targetDir: null,
      reflectDir: { x: ux - 2 * dot * wallNormal.x, y: uy - 2 * dot * wallNormal.y },
      powerRatio,
    };
  }

  return {
    valid,
    hitPoint: { x: hitX, y: hitY },
    hitKind: 'none',
    targetPieceId: null,
    targetDir: null,
    reflectDir: null,
    powerRatio,
  };
}

/**
 * Clips a visual aim/reflection ray strictly inside the playable board area
 * `[margin, BOARD_SIZE - margin]` so preview lines never spill outside walls.
 */
export function clipSegmentToBoard(
  startX: number,
  startY: number,
  dirX: number,
  dirY: number,
  maxLength: number,
  margin = COIN_RADIUS,
): { x: number; y: number } {
  const minB = margin;
  const maxB = BOARD_SIZE - margin;
  const sx = Number.isFinite(startX) ? Math.max(minB, Math.min(maxB, startX)) : BOARD_CENTER;
  const sy = Number.isFinite(startY) ? Math.max(minB, Math.min(maxB, startY)) : BOARD_CENTER;
  const len = Math.hypot(dirX, dirY);
  if (!Number.isFinite(len) || len < 0.0001 || !Number.isFinite(maxLength) || maxLength <= 0) {
    return { x: sx, y: sy };
  }
  const ux = dirX / len;
  const uy = dirY / len;
  let tMax = maxLength;
  if (ux < -1e-6) tMax = Math.min(tMax, (minB - sx) / ux);
  else if (ux > 1e-6) tMax = Math.min(tMax, (maxB - sx) / ux);
  if (uy < -1e-6) tMax = Math.min(tMax, (minB - sy) / uy);
  else if (uy > 1e-6) tMax = Math.min(tMax, (maxB - sy) / uy);
  const clampedT = Math.max(0, tMax);
  return {
    x: Math.max(minB, Math.min(maxB, sx + ux * clampedT)),
    y: Math.max(minB, Math.min(maxB, sy + uy * clampedT)),
  };
}

/**
 * Evaluates a completed shot against the rules of the active mode (Carrom / Freestyle / Disc Pool),
 * updates scores, handles Queen cover & fouls, returns penalty coins, checks win condition,
 * and positions the striker for the next turn.
 */
export function resolveCarromTurn(
  prevState: CarromGameState,
  settledPieces: CarromPiece[],
  pocketedIds: string[],
): { nextState: CarromGameState; summary: CarromShotSummary } {
  const uniqueIds = Array.from(new Set(pocketedIds));
  const pieces = settledPieces.map((p) => ({ ...p, vx: 0, vy: 0 }));
  const seat = prevState.turn;
  const otherSeat: CarromSeat = seat === 0 ? 1 : 0;
  const myColor = prevState.seatColor[seat];
  const oppColor = prevState.seatColor[otherSeat];

  const scores: [number, number] = [prevState.scores[0], prevState.scores[1]];
  const pocketedCounts: [{ white: number; black: number; queen: number }, { white: number; black: number; queen: number }] = [
    { ...prevState.pocketedCounts[0] },
    { ...prevState.pocketedCounts[1] },
  ];
  let queenOwner = prevState.queenOwner;
  let queenPendingCover = prevState.queenPendingCover;

  const pocketedKinds: CarromPieceKind[] = [];
  let strikerFoul = false;
  let myCoinsPocketed = 0;
  let oppCoinsPocketed = 0;
  let queenPocketedNow = false;
  let whitePocketedNow = 0;
  let blackPocketedNow = 0;

  for (const id of uniqueIds) {
    const piece = pieces.find((p) => p.id === id);
    if (!piece) continue;
    pocketedKinds.push(piece.kind);
    if (piece.kind === 'striker') {
      strikerFoul = true;
    } else if (piece.kind === 'queen') {
      queenPocketedNow = true;
    } else if (piece.kind === 'white') {
      whitePocketedNow += 1;
      if (myColor === 'white') myCoinsPocketed += 1;
      else oppCoinsPocketed += 1;
    } else if (piece.kind === 'black') {
      blackPocketedNow += 1;
      if (myColor === 'black') myCoinsPocketed += 1;
      else oppCoinsPocketed += 1;
    }
  }

  let queenCoveredNow = false;
  let queenReturned = false;
  let penaltyReturned = false;
  let extraTurn = false;
  let banner: string | null = null;
  const pointsAwarded: [number, number] = [0, 0];

  const returnPieceToCenter = (kind: CarromPieceKind): boolean => {
    const candidate = pieces.find((p) => p.pocketed && p.kind === kind);
    if (!candidate) return false;
    const spot = findOpenCenterSpot(pieces, COIN_RADIUS);
    candidate.pocketed = false;
    candidate.sinkProgress = 0;
    candidate.x = spot.x;
    candidate.y = spot.y;
    candidate.vx = 0;
    candidate.vy = 0;
    return true;
  };

  if (prevState.mode === 'freestyle') {
    const gained = whitePocketedNow * 20 + blackPocketedNow * 10;
    if (gained > 0 && !strikerFoul) {
      scores[seat] += gained;
      pointsAwarded[seat] += gained;
      pocketedCounts[seat].white += whitePocketedNow;
      pocketedCounts[seat].black += blackPocketedNow;
      extraTurn = true;
    } else if (gained > 0 && strikerFoul) {
      // Score still registers in freestyle minus penalty of 10
      scores[seat] = Math.max(0, scores[seat] + gained - 10);
      pointsAwarded[seat] += gained - 10;
      pocketedCounts[seat].white += whitePocketedNow;
      pocketedCounts[seat].black += blackPocketedNow;
    }

    if (queenPocketedNow) {
      if (!strikerFoul && gained > 0) {
        // Covered on same shot!
        queenOwner = seat;
        queenPendingCover = null;
        queenCoveredNow = true;
        scores[seat] += 50;
        pointsAwarded[seat] += 50;
        pocketedCounts[seat].queen += 1;
        extraTurn = true;
        banner = 'Queen Covered! +50';
      } else if (strikerFoul) {
        queenReturned = returnPieceToCenter('queen');
        queenPendingCover = null;
        banner = 'Foul! Queen returned';
      } else {
        queenPendingCover = seat;
        extraTurn = true;
        banner = 'Queen Pocketed! Cover it now';
      }
    } else if (queenPendingCover === seat) {
      if (!strikerFoul && gained > 0) {
        queenOwner = seat;
        queenPendingCover = null;
        queenCoveredNow = true;
        scores[seat] += 50;
        pointsAwarded[seat] += 50;
        pocketedCounts[seat].queen += 1;
        extraTurn = true;
        banner = 'Queen Covered! +50';
      } else {
        queenReturned = returnPieceToCenter('queen');
        queenPendingCover = null;
        banner = 'Queen not covered · Returned';
      }
    }

    if (strikerFoul) {
      extraTurn = false;
      if (!banner) banner = 'Striker Foul! -10 pts';
      if (gained === 0) {
        scores[seat] = Math.max(0, scores[seat] - 10);
        pointsAwarded[seat] -= 10;
      }
      penaltyReturned = returnPieceToCenter('black') || returnPieceToCenter('white');
    } else if (!banner && gained > 0) {
      banner = `+${gained} points! Extra turn`;
    }
  } else if (prevState.mode === 'disc_pool') {
    pocketedCounts[seat].white += myColor === 'white' ? myCoinsPocketed : 0;
    pocketedCounts[seat].black += myColor === 'black' ? myCoinsPocketed : 0;
    pocketedCounts[otherSeat].white += oppColor === 'white' ? oppCoinsPocketed : 0;
    pocketedCounts[otherSeat].black += oppColor === 'black' ? oppCoinsPocketed : 0;
    scores[seat] = 9 - countRemainingByKind(pieces, myColor);
    scores[otherSeat] = 9 - countRemainingByKind(pieces, oppColor);

    if (strikerFoul) {
      extraTurn = false;
      penaltyReturned = returnPieceToCenter(myColor);
      banner = penaltyReturned ? 'Foul! 1 disc returned' : 'Striker Foul!';
      scores[seat] = 9 - countRemainingByKind(pieces, myColor);
    } else if (myCoinsPocketed > 0) {
      extraTurn = true;
      banner = oppCoinsPocketed > 0 ? 'Nice shot · Opponent disc too' : 'Great pot! Shoot again';
    } else if (oppCoinsPocketed > 0) {
      banner = `Pocketed ${oppColor} disc · Turn passed`;
    }
  } else {
    // Classic Carrom with Queen Cover rule
    pocketedCounts[seat].white += myColor === 'white' ? myCoinsPocketed : 0;
    pocketedCounts[seat].black += myColor === 'black' ? myCoinsPocketed : 0;
    pocketedCounts[otherSeat].white += oppColor === 'white' ? oppCoinsPocketed : 0;
    pocketedCounts[otherSeat].black += oppColor === 'black' ? oppCoinsPocketed : 0;

    if (queenPocketedNow) {
      if (!strikerFoul && myCoinsPocketed > 0) {
        queenOwner = seat;
        queenPendingCover = null;
        queenCoveredNow = true;
        pocketedCounts[seat].queen += 1;
        extraTurn = true;
        banner = 'Queen Covered! Awesome shot';
      } else if (strikerFoul) {
        queenReturned = returnPieceToCenter('queen');
        queenPendingCover = null;
        banner = 'Foul! Queen returned';
      } else {
        queenPendingCover = seat;
        extraTurn = true;
        banner = 'Queen Pocketed! Cover with your disc';
      }
    } else if (queenPendingCover === seat) {
      if (!strikerFoul && myCoinsPocketed > 0) {
        queenOwner = seat;
        queenPendingCover = null;
        queenCoveredNow = true;
        pocketedCounts[seat].queen += 1;
        extraTurn = true;
        banner = 'Queen Covered!';
      } else {
        queenReturned = returnPieceToCenter('queen');
        queenPendingCover = null;
        banner = 'Missed cover · Queen returned';
      }
    }

    if (strikerFoul) {
      extraTurn = false;
      penaltyReturned = returnPieceToCenter(myColor);
      if (!banner) banner = penaltyReturned ? 'Foul! 1 coin returned' : 'Striker Foul!';
    } else if (!banner && myCoinsPocketed > 0) {
      extraTurn = true;
      banner = 'Clean pot! Go again';
    }

    scores[seat] = 9 - countRemainingByKind(pieces, myColor) + (queenOwner === seat ? 3 : 0);
    scores[otherSeat] = 9 - countRemainingByKind(pieces, oppColor) + (queenOwner === otherSeat ? 3 : 0);
  }

  // Check game over conditions
  let winner: CarromSeat | 'draw' | null = null;
  let winReason: string | null = null;

  if (prevState.mode === 'freestyle') {
    const remainingCoins =
      countRemainingByKind(pieces, 'white') +
      countRemainingByKind(pieces, 'black') +
      countRemainingByKind(pieces, 'queen');
    if (scores[0] >= FREESTYLE_TARGET_SCORE && scores[0] > scores[1]) {
      winner = 0;
      winReason = `Reached ${scores[0]} points!`;
    } else if (scores[1] >= FREESTYLE_TARGET_SCORE && scores[1] > scores[0]) {
      winner = 1;
      winReason = `Reached ${scores[1]} points!`;
    } else if (remainingCoins === 0) {
      if (scores[0] > scores[1]) {
        winner = 0;
        winReason = `Board cleared (${scores[0]} - ${scores[1]})`;
      } else if (scores[1] > scores[0]) {
        winner = 1;
        winReason = `Board cleared (${scores[1]} - ${scores[0]})`;
      } else {
        winner = 'draw';
        winReason = `Tied at ${scores[0]} points!`;
      }
    }
  } else {
    const whiteLeft = countRemainingByKind(pieces, 'white');
    const blackLeft = countRemainingByKind(pieces, 'black');
    const queenLeft = prevState.mode === 'carrom' ? countRemainingByKind(pieces, 'queen') : 0;

    const seat0Color = prevState.seatColor[0] as 'white' | 'black';
    if (whiteLeft === 0 && (prevState.mode === 'disc_pool' || queenLeft === 0 || queenOwner !== null)) {
      winner = seat0Color === 'white' ? 0 : 1;
      winReason = prevState.mode === 'carrom' && queenOwner === winner
        ? 'Cleared all discs & covered the Queen!'
        : 'Cleared all White discs!';
    } else if (blackLeft === 0 && (prevState.mode === 'disc_pool' || queenLeft === 0 || queenOwner !== null)) {
      winner = seat0Color === 'black' ? 0 : 1;
      winReason = prevState.mode === 'carrom' && queenOwner === winner
        ? 'Cleared all discs & covered the Queen!'
        : 'Cleared all Black discs!';
    } else if (prevState.mode === 'carrom' && (whiteLeft === 0 || blackLeft === 0) && queenLeft > 0) {
      // Classic safeguard: if a player cleared their last coin before covering the Queen, return 1 coin so game stays playable
      const clearedColor = whiteLeft === 0 ? 'white' : 'black';
      returnPieceToCenter(clearedColor);
      banner = 'Must pocket Queen before finishing!';
    }
  }

  const nextTurn: CarromSeat = winner !== null ? seat : extraTurn ? seat : otherSeat;
  const striker = pieces.find((p) => p.kind === 'striker');
  const nextStrikerX = findNearestValidStrikerX(pieces, BOARD_CENTER, nextTurn);
  if (striker) {
    striker.pocketed = false;
    striker.sinkProgress = 0;
    striker.vx = 0;
    striker.vy = 0;
    striker.x = nextStrikerX;
    striker.y = getBaselineY(nextTurn);
  }

  const nextState: CarromGameState = {
    ...prevState,
    turn: nextTurn,
    pieces,
    scores,
    pocketedCounts,
    queenOwner,
    queenPendingCover,
    shotSeq: prevState.shotSeq + 1,
    strikerX: nextStrikerX,
    phase: winner !== null ? 'gameover' : 'aiming',
    winner,
    winReason,
    lastBanner: banner,
  };

  return {
    nextState,
    summary: {
      pocketedIds: uniqueIds,
      pocketedKinds,
      strikerFoul,
      queenPocketedNow,
      queenCoveredNow,
      queenReturned,
      penaltyReturned,
      extraTurn: winner === null && extraTurn,
      pointsAwarded,
      banner,
    },
  };
}

/**
 * Smart practice AI shot picker targeting valid coins aligned toward corner pockets.
 */
export function computeAiShot(
  state: CarromGameState,
  seat: CarromSeat,
  difficulty: CarromAiDifficulty = 'medium',
): { strikerX: number; vx: number; vy: number } {
  const myColor = state.seatColor[seat];
  const preferredTargets = state.pieces.filter((p) => {
    if (p.pocketed || p.kind === 'striker') return false;
    if (state.mode === 'freestyle') {
      return state.queenPendingCover === seat ? p.kind !== 'queen' : true;
    }
    if (state.queenPendingCover === seat) return p.kind === myColor;
    if (state.mode === 'carrom' && p.kind === 'queen') return true;
    return p.kind === myColor;
  });

  const targets = preferredTargets.length > 0
    ? preferredTargets
    : state.pieces.filter((p) => !p.pocketed && p.kind !== 'striker');

  let bestScore = -Infinity;
  let best = { strikerX: BOARD_CENTER, vx: 0, vy: seat === 0 ? -980 : 980 };
  const baseY = getBaselineY(seat);

  for (const target of targets) {
    for (const pocket of POCKETS) {
      const tpX = pocket.x - target.x;
      const tpY = pocket.y - target.y;
      const tpLen = Math.hypot(tpX, tpY);
      if (tpLen < 1) continue;
      const dirX = tpX / tpLen;
      const dirY = tpY / tpLen;

      // Ghost contact point behind target coin
      const contactX = target.x - dirX * (COIN_RADIUS + STRIKER_RADIUS);
      const contactY = target.y - dirY * (COIN_RADIUS + STRIKER_RADIUS);

      // Compute line intersection with baseline y = baseY
      if (Math.abs(dirY) < 0.12) continue;
      const t = (baseY - contactY) / dirY;
      // Want target to move AWAY from baseline (t < 0 means contact is between baseline and pocket)
      if (t >= 0) continue;
      const sx = contactX + dirX * t;
      if (sx < BASELINE_MIN_X || sx > BASELINE_MAX_X) continue;
      if (!isStrikerPlacementValid(state.pieces, sx, seat)) continue;

      const shotDist = Math.hypot(contactX - sx, contactY - baseY);
      // Prefer clear lanes with shorter shots & Queen bonus
      let blocked = false;
      for (const obs of state.pieces) {
        if (obs.pocketed || obs.id === target.id || obs.kind === 'striker') continue;
        const proj = (obs.x - sx) * dirX + (obs.y - baseY) * dirY;
        if (proj > 10 && proj < shotDist - 5) {
          const perp = Math.abs((obs.x - sx) * -dirY + (obs.y - baseY) * dirX);
          if (perp < STRIKER_RADIUS + COIN_RADIUS + 4) {
            blocked = true;
            break;
          }
        }
      }
      const queenBonus = target.kind === 'queen' ? 360 : 0;
      const whiteBonus = state.mode === 'freestyle' && target.kind === 'white' ? 160 : 0;
      const straightBonus = Math.abs(dirX) < 0.72 ? 65 : 0;
      // Check path from target coin to pocket too so Pro bot never shoots into blocked pockets
      let pocketBlocked = false;
      for (const obs of state.pieces) {
        if (obs.pocketed || obs.id === target.id || obs.kind === 'striker') continue;
        const proj = (obs.x - target.x) * dirX + (obs.y - target.y) * dirY;
        if (proj > 6 && proj < tpLen - 18) {
          const perp = Math.abs((obs.x - target.x) * -dirY + (obs.y - target.y) * dirX);
          if (perp < COIN_RADIUS * 2 + 2) {
            pocketBlocked = true;
            break;
          }
        }
      }
      const score =
        (blocked ? -720 : 0) +
        (pocketBlocked ? -520 : 0) +
        queenBonus +
        whiteBonus +
        straightBonus -
        shotDist * 0.42 -
        tpLen * 0.48;
      if (score > bestScore) {
        bestScore = score;
        const power = Math.min(MAX_LAUNCH_SPEED * 0.9, Math.max(820, 620 + (shotDist + tpLen) * 0.85));
        best = { strikerX: sx, vx: dirX * power, vy: dirY * power };
      }
    }
  }

  // Fallback direct shot if no clean pocket line exists
  if (bestScore === -Infinity && targets.length > 0) {
    const t = targets[0];
    const sx = findNearestValidStrikerX(state.pieces, clampStrikerX(t.x), seat);
    const dx = t.x - sx;
    const dy = t.y - baseY;
    const l = Math.hypot(dx, dy) || 1;
    best = { strikerX: sx, vx: (dx / l) * 980, vy: (dy / l) * 980 };
  }

  // Final strict placement guard so Bot NEVER overlaps a puck or leaves the baseline
  const safeStrikerX = findNearestValidStrikerX(state.pieces, best.strikerX, seat);

  // Grandmaster-sharp AI precision
  const spread = difficulty === 'easy' ? 0.08 : difficulty === 'medium' ? 0.025 : 0.004;
  const angle = Math.atan2(best.vy, best.vx) + (Math.random() - 0.5) * spread;
  const speed = Math.hypot(best.vx, best.vy) * (1 + (Math.random() - 0.5) * spread);
  return {
    strikerX: safeStrikerX,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
  };
}
