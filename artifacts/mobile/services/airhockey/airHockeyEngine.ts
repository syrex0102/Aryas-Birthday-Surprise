/**
 * Pure deterministic, refresh-rate-independent Air Hockey physics engine.
 * Table coordinates: 0..TABLE_W (width), 0..TABLE_H (height).
 * Seat 0 (Anup / bottom player) defends y = TABLE_H (goal at bottom).
 * Seat 1 (Arya / top player) defends y = 0 (goal at top).
 */

export type AirHockeyMode = 'online' | 'ai' | 'local';
export type AirHockeyDifficulty = 'easy' | 'medium' | 'hard';
export type AirHockeySeat = 0 | 1;

export const TABLE_W = 1000;
export const TABLE_H = 1600;
export const GOAL_W = 400;
export const GOAL_LEFT = (TABLE_W - GOAL_W) / 2;
export const GOAL_RIGHT = (TABLE_W + GOAL_W) / 2;
export const PUCK_R = 38;
export const MALLET_R = 62;
export const MAX_PUCK_SPEED = 2400;
export const MAX_MALLET_SPEED = 3200;
export const DEFAULT_TARGET_GOALS = 7;
export const DEFAULT_MATCH_SECONDS = 180;

export interface Vec2 {
  x: number;
  y: number;
}

export interface AirHockeyMallet {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface AirHockeyState {
  phase: 'playing' | 'goal' | 'paused' | 'gameover';
  puck: { x: number; y: number; vx: number; vy: number };
  mallets: [AirHockeyMallet, AirHockeyMallet];
  scores: [number, number];
  targetGoals: number;
  remainingSec: number;
  lastScorer: AirHockeySeat | null;
  winner: AirHockeySeat | 'draw' | null;
  seq: number;
}

export interface AirHockeyStepEvents {
  wallHit: boolean;
  malletHit: boolean;
  hitStrength: number;
  scoredBy: AirHockeySeat | null;
}

export function createInitialAirHockeyState(
  targetGoals = DEFAULT_TARGET_GOALS,
  matchSeconds = DEFAULT_MATCH_SECONDS,
): AirHockeyState {
  return {
    phase: 'playing',
    puck: { x: TABLE_W / 2, y: TABLE_H / 2, vx: 0, vy: 0 },
    mallets: [
      { x: TABLE_W / 2, y: TABLE_H - 220, vx: 0, vy: 0 },
      { x: TABLE_W / 2, y: 220, vx: 0, vy: 0 },
    ],
    scores: [0, 0],
    targetGoals,
    remainingSec: matchSeconds,
    lastScorer: null,
    winner: null,
    seq: 0,
  };
}

export function clampMalletPosition(seat: AirHockeySeat, x: number, y: number): Vec2 {
  const minX = MALLET_R + 14;
  const maxX = TABLE_W - MALLET_R - 14;
  const minY = seat === 0 ? TABLE_H / 2 + MALLET_R + 6 : MALLET_R + 14;
  const maxY = seat === 0 ? TABLE_H - MALLET_R - 14 : TABLE_H / 2 - MALLET_R - 6;
  return {
    x: Math.max(minX, Math.min(maxX, Number.isFinite(x) ? x : TABLE_W / 2)),
    y: Math.max(minY, Math.min(maxY, Number.isFinite(y) ? y : (seat === 0 ? TABLE_H - 220 : 220))),
  };
}

export function resetAfterGoal(state: AirHockeyState, concededBy: AirHockeySeat): AirHockeyState {
  // Spawn puck slightly on the conceding player's side for fair face-off
  const spawnY = concededBy === 0 ? TABLE_H * 0.62 : TABLE_H * 0.38;
  return {
    ...state,
    phase: 'playing',
    puck: { x: TABLE_W / 2, y: spawnY, vx: 0, vy: 0 },
    mallets: [
      { x: TABLE_W / 2, y: TABLE_H - 220, vx: 0, vy: 0 },
      { x: TABLE_W / 2, y: 220, vx: 0, vy: 0 },
    ],
    lastScorer: null,
    seq: state.seq + 1,
  };
}

export function applyMalletTarget(
  state: AirHockeyState,
  seat: AirHockeySeat,
  targetX: number,
  targetY: number,
  dtSec: number,
): AirHockeyState {
  const safeDt = Math.max(0.004, Math.min(0.05, dtSec));
  const clamped = clampMalletPosition(seat, targetX, targetY);
  const cur = state.mallets[seat];
  let vx = (clamped.x - cur.x) / safeDt;
  let vy = (clamped.y - cur.y) / safeDt;
  const speed = Math.hypot(vx, vy);
  if (speed > MAX_MALLET_SPEED) {
    const scale = MAX_MALLET_SPEED / speed;
    vx *= scale;
    vy *= scale;
  }
  const nextMallets: [AirHockeyMallet, AirHockeyMallet] = [
    seat === 0 ? { x: clamped.x, y: clamped.y, vx, vy } : { ...state.mallets[0] },
    seat === 1 ? { x: clamped.x, y: clamped.y, vx, vy } : { ...state.mallets[1] },
  ];
  return { ...state, mallets: nextMallets };
}

/** Balanced bot target constrained strictly to seat 1's half-court and realistic speed. */
export function computeAirHockeyBotTarget(
  state: AirHockeyState,
  difficulty: AirHockeyDifficulty,
  dtSec: number,
): Vec2 {
  const maxSpeed = difficulty === 'hard' ? 1180 : difficulty === 'medium' ? 860 : 580;
  const cur = state.mallets[1];
  const puck = state.puck;

  // Natural guard position well clear of the goal mouth so angled shots have playable lanes
  const standY = difficulty === 'hard' ? 255 : difficulty === 'medium' ? 235 : 215;
  const swayOffset =
    difficulty === 'easy'
      ? Math.sin(state.remainingSec * 1.9) * 44
      : difficulty === 'medium'
        ? Math.sin(state.remainingSec * 2.4) * 20
        : 0;
  let goalX = TABLE_W / 2 + swayOffset;
  let goalY = standY;

  // Chase or attack when puck enters bot territory or travels upward
  if (puck.y < TABLE_H * 0.52 || puck.vy < -120) {
    const leadSec = difficulty === 'hard' ? 0.055 : difficulty === 'medium' ? 0.025 : 0;
    goalX = puck.x + puck.vx * leadSec + swayOffset * 0.45;
    if (puck.y < cur.y - 12 && Math.abs(puck.x - cur.x) < MALLET_R + PUCK_R + 18) {
      // Swing around behind a corner/top puck instead of trapping it against the back wall
      const sidestep = puck.x < TABLE_W / 2 ? 1 : -1;
      goalX = puck.x + sidestep * (MALLET_R + PUCK_R + 28);
      goalY = Math.max(MALLET_R + 18, puck.y - 24);
    } else if (puck.y < TABLE_H / 2 - MALLET_R * 0.25 && puck.y >= 115) {
      // Strike forward toward player's bottom goal
      goalY = Math.min(TABLE_H / 2 - MALLET_R - 8, puck.y + (difficulty === 'hard' ? 18 : 6));
    } else {
      goalY = Math.max(standY - 35, 165);
    }
  }

  const clampedGoal = clampMalletPosition(1, goalX, goalY);
  const dx = clampedGoal.x - cur.x;
  const dy = clampedGoal.y - cur.y;
  const dist = Math.hypot(dx, dy);
  const maxStep = maxSpeed * Math.max(0.004, Math.min(0.05, dtSec));
  if (dist <= maxStep || dist < 0.01) return clampedGoal;
  return {
    x: cur.x + (dx / dist) * maxStep,
    y: cur.y + (dy / dist) * maxStep,
  };
}

function clampPuckSpeed(vx: number, vy: number): { vx: number; vy: number } {
  const sp = Math.hypot(vx, vy);
  if (sp <= MAX_PUCK_SPEED) return { vx, vy };
  const s = MAX_PUCK_SPEED / sp;
  return { vx: vx * s, vy: vy * s };
}

/**
 * Fixed-timestep simulation step (independent of render FPS).
 * Handles wall bounces, goal detection, mallet collisions, friction, and timer.
 */
export function stepAirHockey(
  state: AirHockeyState,
  dtSec: number,
): { state: AirHockeyState; events: AirHockeyStepEvents } {
  const events: AirHockeyStepEvents = {
    wallHit: false,
    malletHit: false,
    hitStrength: 0,
    scoredBy: null,
  };

  if (state.phase !== 'playing') {
    return { state, events };
  }

  const safeDt = Math.max(0.001, Math.min(0.033, dtSec));
  let px = state.puck.x + state.puck.vx * safeDt;
  let py = state.puck.y + state.puck.vy * safeDt;
  let pvx = state.puck.vx;
  let pvy = state.puck.vy;

  // Low air-hockey table friction
  const damping = Math.pow(0.985, safeDt * 60);
  pvx *= damping;
  pvy *= damping;
  if (Math.hypot(pvx, pvy) < 12) {
    pvx = 0;
    pvy = 0;
  }

  // Left & right walls
  const wallRestitution = 0.88;
  if (px - PUCK_R < 0) {
    px = PUCK_R;
    pvx = Math.abs(pvx) * wallRestitution;
    events.wallHit = true;
    events.hitStrength = Math.max(events.hitStrength, Math.min(1, Math.abs(pvx) / 1400));
  } else if (px + PUCK_R > TABLE_W) {
    px = TABLE_W - PUCK_R;
    pvx = -Math.abs(pvx) * wallRestitution;
    events.wallHit = true;
    events.hitStrength = Math.max(events.hitStrength, Math.min(1, Math.abs(pvx) / 1400));
  }

  const inGoalMouth = px > GOAL_LEFT + PUCK_R * 0.18 && px < GOAL_RIGHT - PUCK_R * 0.18;

  // Top edge / Seat 0 scores!
  if (py - PUCK_R < 0) {
    if (inGoalMouth && (py <= PUCK_R * 0.65 || pvy < 0)) {
      events.scoredBy = 0;
    } else {
      py = PUCK_R;
      pvy = Math.abs(pvy) * wallRestitution;
      events.wallHit = true;
      events.hitStrength = Math.max(events.hitStrength, Math.min(1, Math.abs(pvy) / 1400));
    }
  }
  // Bottom edge / Seat 1 scores!
  if (py + PUCK_R > TABLE_H) {
    if (inGoalMouth && (py >= TABLE_H - PUCK_R * 0.65 || pvy > 0)) {
      events.scoredBy = 1;
    } else {
      py = TABLE_H - PUCK_R;
      pvy = -Math.abs(pvy) * wallRestitution;
      events.wallHit = true;
      events.hitStrength = Math.max(events.hitStrength, Math.min(1, Math.abs(pvy) / 1400));
    }
  }

  if (events.scoredBy !== null) {
    const nextScores: [number, number] = [...state.scores];
    nextScores[events.scoredBy] += 1;
    const reachedGoalLimit = nextScores[events.scoredBy] >= state.targetGoals;
    return {
      state: {
        ...state,
        phase: reachedGoalLimit ? 'gameover' : 'goal',
        puck: { x: px, y: py, vx: 0, vy: 0 },
        scores: nextScores,
        lastScorer: events.scoredBy,
        winner: reachedGoalLimit ? events.scoredBy : null,
        seq: state.seq + 1,
      },
      events,
    };
  }

  // Mallet-to-puck elastic collisions with velocity transfer
  const minDist = MALLET_R + PUCK_R;
  for (let seat = 0; seat < 2; seat += 1) {
    const m = state.mallets[seat];
    const dx = px - m.x;
    const dy = py - m.y;
    const dist = Math.hypot(dx, dy);
    if (dist < minDist) {
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : (seat === 0 ? -1 : 1);
      // Separate overlap so puck never gets pinned inside mallet
      px = m.x + nx * (minDist + 1);
      py = m.y + ny * (minDist + 1);

      const relVx = pvx - m.vx;
      const relVy = pvy - m.vy;
      const vn = relVx * nx + relVy * ny;
      if (vn < 0) {
        const bounce = 0.92;
        pvx -= (1 + bounce) * vn * nx;
        pvy -= (1 + bounce) * vn * ny;
        // Transfer crisp striker momentum (capped for fairness)
        pvx += m.vx * 0.28;
        pvy += m.vy * 0.28;
        const clamped = clampPuckSpeed(pvx, pvy);
        pvx = clamped.vx;
        pvy = clamped.vy;
        events.malletHit = true;
        events.hitStrength = Math.max(events.hitStrength, Math.min(1, Math.abs(vn) / 1500));
      }
    }
  }

  // Re-clamp puck inside horizontal walls after mallet separation
  px = Math.max(PUCK_R, Math.min(TABLE_W - PUCK_R, px));
  // Decay mallet velocity so a stationary parked finger does not retain stale impulse
  const malletVelDecay = Math.exp(-20 * safeDt);
  const nextMallets: [AirHockeyMallet, AirHockeyMallet] = [
    {
      ...state.mallets[0],
      vx: Math.abs(state.mallets[0].vx * malletVelDecay) < 4 ? 0 : state.mallets[0].vx * malletVelDecay,
      vy: Math.abs(state.mallets[0].vy * malletVelDecay) < 4 ? 0 : state.mallets[0].vy * malletVelDecay,
    },
    {
      ...state.mallets[1],
      vx: Math.abs(state.mallets[1].vx * malletVelDecay) < 4 ? 0 : state.mallets[1].vx * malletVelDecay,
      vy: Math.abs(state.mallets[1].vy * malletVelDecay) < 4 ? 0 : state.mallets[1].vy * malletVelDecay,
    },
  ];
  const clamped = clampPuckSpeed(pvx, pvy);
  const nextRemaining = Math.max(0, state.remainingSec - safeDt);
  const timedOut = nextRemaining <= 0;

  if (timedOut) {
    const winner: AirHockeySeat | 'draw' =
      state.scores[0] > state.scores[1] ? 0 : state.scores[1] > state.scores[0] ? 1 : 'draw';
    return {
      state: {
        ...state,
        mallets: nextMallets,
        phase: 'gameover',
        puck: { x: px, y: py, vx: 0, vy: 0 },
        remainingSec: 0,
        winner,
        seq: state.seq + 1,
      },
      events,
    };
  }

  return {
    state: {
      ...state,
      mallets: nextMallets,
      puck: { x: px, y: py, vx: clamped.vx, vy: clamped.vy },
      remainingSec: nextRemaining,
    },
    events,
  };
}
