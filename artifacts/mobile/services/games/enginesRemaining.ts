// Remaining game engines (simple turn-based scoring games).

import type {
  BotDifficulty,
  EngineAction,
  GameEngine,
  GameView,
  GameViewChoice,
  PlayerSeat,
  Rng,
} from './types';

const ACCURACY: Record<BotDifficulty, number> = { easy: 0.4, medium: 0.65, hard: 0.85, expert: 1 };

function rndInt(rng: Rng, n: number): number {
  return Math.floor(rng() * n);
}

function nextPlayer(players: PlayerSeat[], turn: number): number {
  return (turn + 1) % players.length;
}

interface BaseState {
  players: PlayerSeat[];
  turn: number;
  finished: boolean;
  winnerIds: string[];
}

interface PickState extends BaseState {
  scores: Record<string, number>;
  target: number;
  options: string[];
  winning: string;
  message: string;
  prompt: string;
}

function makePickEngine(config: {
  family: string;
  target: number;
  prompt: string;
  options: string[];
}): GameEngine {
  return {
    family: config.family,
    createInitialState(players, options): PickState {
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        scores: Object.fromEntries(players.map((p) => [p.id, 0])),
        target: config.target,
        options: config.options,
        winning: config.options[rndInt(options.rng, config.options.length)],
        message: config.prompt,
        prompt: config.prompt,
      };
    },
    getCurrentPlayerId(state: any) {
      return state.finished ? null : state.players[state.turn]?.id ?? null;
    },
    applyAction(state: PickState, playerId, action, rng) {
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      const value =
        typeof action.value === 'string'
          ? action.value
          : typeof action.choice === 'string'
            ? action.choice
            : '';
      if (!state.options.includes(value)) return { state, error: 'Bad choice.' };
      const correct = value === state.winning;
      const scores = { ...state.scores };
      if (correct) scores[playerId] = (scores[playerId] ?? 0) + 1;
      const finished = correct && (scores[playerId] ?? 0) >= state.target;
      let winnerIds: string[] = [];
      if (finished) winnerIds = [playerId];
      const nextWinning = finished
        ? state.winning
        : state.options[rndInt(rng, state.options.length)];
      return {
        state: {
          ...state,
          scores,
          finished,
          winnerIds,
          turn: finished ? state.turn : nextPlayer(state.players, state.turn),
          winning: nextWinning,
          message: finished
            ? `${current.name} wins!`
            : correct
              ? 'Good pick! +1 point'
              : `Not the best pick. The winning pick was ${state.winning}.`,
        },
      };
    },
    botAction(state: any, playerId, difficulty, rng) {
      const winning = state.winning as string;
      const correct = rng() < ACCURACY[difficulty];
      const value = correct
        ? winning
        : (state.options as string[])[rndInt(rng, (state.options as string[]).length)];
      return { value };
    },
    isFinished(state: any) {
      return state.finished;
    },
    getWinners(state: any) {
      return state.winnerIds;
    },
    getView(state: PickState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
      return {
        headline: state.finished
          ? winnerName
            ? `${winnerName} wins!`
            : 'Draw!'
          : `${current?.name ?? ''}'s turn`,
        prompt: state.finished ? 'Tap Rematch to play again.' : state.message,
        scores: state.players.map((p, idx) => ({
          label: p.id,
          value: `${state.scores[p.id] ?? 0} / ${state.target}`,
          active: !state.finished && idx === state.turn,
          winner: state.finished && state.winnerIds.includes(p.id),
        })),
        info: state.prompt,
        board: {
          cols: 2,
          cells: state.options.map((option) => ({
            label: option,
            tone: option === state.winning ? 'win' : 'muted',
            disabled: true,
          })),
        },
        choices: state.finished
          ? undefined
          : state.options.map((option) => ({
              label: option,
              action: { value: option } as EngineAction,
              disabled: !myTurn,
            })) as GameViewChoice[],
      };
    },
  };
}

// ---------- Physics-style sports engines ----------

interface Vec { x: number; y: number; }

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Pool / Billiards
interface PoolBall { id: string; x: number; y: number; vx: number; vy: number; pocketed: boolean; }
interface PoolState extends BaseState {
  balls: PoolBall[];
  cue: PoolBall;
  scores: Record<string, number>;
  target: number;
  message: string;
  turnCount: number;
  maxTurns: number;
}

const POOL_POCKETS: Vec[] = [
  { x: 5, y: 5 }, { x: 95, y: 5 }, { x: 5, y: 95 }, { x: 95, y: 95 },
  { x: 50, y: 3 }, { x: 50, y: 97 },
];

function makePoolBalls(): { balls: PoolBall[]; cue: PoolBall } {
  const balls: PoolBall[] = [];
  const rows = 5;
  let id = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c <= r; c++) {
      balls.push({
        id: `b${id++}`,
        x: 50 + (c - r / 2) * 2.6,
        y: 30 + r * 2.6,
        vx: 0, vy: 0, pocketed: false,
      });
    }
  }
  const cue: PoolBall = { id: 'cue', x: 50, y: 80, vx: 0, vy: 0, pocketed: false };
  return { balls, cue };
}

function simulatePool(state: PoolState): { pocketed: number; scratch: boolean } {
  const balls = [state.cue, ...state.balls];
  const R = 1.3;
  const POCKET_R = 3.6;
  let pocketed = 0;
  let scratch = false;
  for (let step = 0; step < 400; step++) {
    let moving = false;
    for (const b of balls) {
      if (b.pocketed) continue;
      b.x += b.vx;
      b.y += b.vy;
      b.vx *= 0.985;
      b.vy *= 0.985;
      // pockets
      for (const p of POOL_POCKETS) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < POCKET_R) {
          b.pocketed = true;
          b.vx = 0; b.vy = 0;
          if (b.id === 'cue') scratch = true;
          else pocketed++;
          break;
        }
      }
      if (b.pocketed) continue;
      if (b.x < R) { b.x = R; b.vx = -b.vx * 0.7; }
      if (b.x > 100 - R) { b.x = 100 - R; b.vx = -b.vx * 0.7; }
      if (b.y < R) { b.y = R; b.vy = -b.vy * 0.7; }
      if (b.y > 100 - R) { b.y = 100 - R; b.vy = -b.vy * 0.7; }
      if (Math.hypot(b.vx, b.vy) > 0.05) moving = true;
    }
    // collisions
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i]; const b = balls[j];
        if (a.pocketed || b.pocketed) continue;
        const dx = b.x - a.x; const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = R * 2;
        if (d === 0 || d >= min) continue;
        const nx = dx / d; const ny = dy / d;
        const overlap = min - d;
        a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const impulse = rel * 0.95;
          a.vx += impulse * nx; a.vy += impulse * ny;
          b.vx -= impulse * nx; b.vy -= impulse * ny;
        }
      }
    }
    if (!moving) break;
  }
  return { pocketed, scratch };
}

function makePoolEngine(): GameEngine {
  return {
    family: 'pool-physics',
    createInitialState(players): PoolState {
      const { balls, cue } = makePoolBalls();
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        balls,
        cue,
        scores: Object.fromEntries(players.map((p) => [p.id, 0])),
        target: 7,
        message: 'Aim and shoot to pocket balls.',
        turnCount: 0,
        maxTurns: 40,
      };
    },
    getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
    applyAction(state: PoolState, playerId, action, rng) {
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      const angle = Number(action.angle);
      const power = clamp(Number(action.power), 0.1, 1);
      if (!Number.isFinite(angle) || !Number.isFinite(power)) return { state, error: 'Bad shot.' };
      const balls = state.balls.map((b) => ({ ...b, vx: 0, vy: 0, pocketed: b.pocketed }));
      const cue = { ...state.cue, vx: 0, vy: 0 };
      if (cue.pocketed) { cue.pocketed = false; cue.x = 50; cue.y = 80; }
      cue.vx = Math.cos(angle) * power * 60;
      cue.vy = Math.sin(angle) * power * 60;
      const simState: PoolState = { ...state, balls, cue };
      const { pocketed, scratch } = simulatePool(simState);
      const scores = { ...state.scores };
      let message = '';
      let turn = state.turn;
      if (scratch) {
        cue.pocketed = false; cue.x = 50; cue.y = 80;
        turn = (state.turn + 1) % state.players.length;
        message = 'Scratch! Turn passes.';
      } else if (pocketed > 0) {
        scores[playerId] = (scores[playerId] ?? 0) + pocketed;
        message = `Pocketed ${pocketed}. Shoot again.`;
      } else {
        turn = (state.turn + 1) % state.players.length;
        message = 'Miss. Turn passes.';
      }
      const finished = (scores[playerId] ?? 0) >= state.target;
      let winnerIds: string[] = [];
      if (finished) { winnerIds = [playerId]; message = `${current.name} wins!`; }
      const turnCount = state.turnCount + 1;
      const doneByTurns = turnCount >= state.maxTurns;
      if (doneByTurns && !finished) {
        // finish by best score
        const best = Math.max(...state.players.map((p) => scores[p.id] ?? 0));
        const leaders = state.players.filter((p) => (scores[p.id] ?? 0) === best);
        winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
      }
      return {
        state: {
          ...state,
          balls: simState.balls,
          cue: simState.cue,
          scores,
          finished: finished || doneByTurns,
          winnerIds,
          turn: finished ? state.turn : turn,
          message,
          turnCount,
        },
      };
    },
    botAction(state: any, playerId, difficulty, rng) {
      const cue = state.cue as PoolBall;
      const balls = (state.balls as PoolBall[]).filter((b) => !b.pocketed);
      if (balls.length === 0) return { angle: 0, power: 0.5 };
      // aim at ball nearest a pocket
      let best: { ball: PoolBall; pocket: Vec; score: number } | null = null;
      for (const b of balls) {
        for (const p of POOL_POCKETS) {
          const d = dist(b, p);
          if (!best || d < best.score) best = { ball: b, pocket: p, score: d };
        }
      }
      const b = best!.ball; const p = best!.pocket;
      // aim cue toward ball, slightly toward pocket
      const aimX = b.x + (p.x - b.x) * 0.1;
      const aimY = b.y + (p.y - b.y) * 0.1;
      const ang = Math.atan2(aimY - cue.y, aimX - cue.x);
      const power = clamp(dist(cue, b) / 80 + 0.4, 0.3, 0.9);
      const err = { easy: 0.35, medium: 0.18, hard: 0.08, expert: 0.02 }[difficulty as BotDifficulty];
      return { angle: ang + (rng() * 2 - 1) * err, power: clamp(power + (rng() * 2 - 1) * 0.05, 0.2, 1) };
    },
    isFinished(state: any) { return state.finished; },
    getWinners(state: any) { return state.winnerIds; },
    getView(state: PoolState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      return {
        headline: state.finished ? `${state.players.find((p) => p.id === state.winnerIds[0])?.name ?? 'Player'} wins!` : `${current?.name ?? ''}'s turn`,
        prompt: state.message,
        scores: state.players.map((p, idx) => ({
          label: p.id,
          value: `${state.scores[p.id] ?? 0} / ${state.target}`,
          active: !state.finished && idx === state.turn,
          winner: state.finished && state.winnerIds.includes(p.id),
        })),
        info: `Balls left: ${state.balls.filter((b) => !b.pocketed).length}`,
        board: {
          cols: 10,
          cells: Array.from({ length: 100 }, (_, i) => {
            const c = i % 10;
            const r = Math.floor(i / 10);
            const x = c * 10 + 5;
            const y = r * 10 + 5;
            const ball = state.balls.find((b) => !b.pocketed && Math.hypot(b.x - x, b.y - y) < 3);
            const cue = !state.cue.pocketed && Math.hypot(state.cue.x - x, state.cue.y - y) < 3;
            let label = '';
            let tone = (r + c) % 2 === 0 ? 'hidden' : 'muted';
            if (ball) { label = '🔴'; tone = 'p1'; }
            if (cue) { label = '⚪'; tone = 'accent'; }
            return { label, tone: tone as any, disabled: true };
          }),
        },
        buttons: [
          { label: 'Shoot Center', action: { angle: -Math.PI / 2, power: 0.6 }, disabled: !myTurn },
          { label: 'Shoot Left', action: { angle: -Math.PI / 2 - 0.4, power: 0.6 }, disabled: !myTurn },
          { label: 'Shoot Right', action: { angle: -Math.PI / 2 + 0.4, power: 0.6 }, disabled: !myTurn },
          { label: 'Hard Shot', action: { angle: -Math.PI / 2, power: 0.9 }, kind: 'secondary', disabled: !myTurn },
        ],
        choices: undefined,
      };
    },
  };
}

// Rally game (Ping Pong / Air Hockey)
interface RallyState extends BaseState {
  scores: Record<string, number>;
  target: number;
  targetY: number;
  tolerance: number;
  message: string;
  turnCount: number;
  maxTurns: number;
}

function makeRallyEngine(family: string, target: number, tolerance: number, prompt: string): GameEngine {
  return {
    family,
    createInitialState(players): RallyState {
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        scores: Object.fromEntries(players.map((p) => [p.id, 0])),
        target,
        targetY: 50,
        tolerance,
        message: prompt,
        turnCount: 0,
        maxTurns: target * 4 + 4,
      };
    },
    getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
    applyAction(state: RallyState, playerId, action, rng) {
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      const y = clamp(Number(action.y), 0, 100);
      if (!Number.isFinite(y)) return { state, error: 'Bad position.' };
      const hit = Math.abs(y - state.targetY) <= state.tolerance;
      const scores = { ...state.scores };
      let message = '';
      let turn = state.turn;
      const turnCount = state.turnCount + 1;
      let winnerIds: string[] = [];
      let finished = false;
      if (hit) {
        state.targetY = 10 + rng() * 80;
        message = 'Good return! Rally continues.';
        turn = (state.turn + 1) % state.players.length;
      } else {
        const scorer = state.players[(state.turn + 1) % state.players.length].id;
        scores[scorer] = (scores[scorer] ?? 0) + 1;
        message = `${state.players.find((p) => p.id === scorer)?.name ?? 'Player'} scores!`;
        state.targetY = 50;
        if ((scores[scorer] ?? 0) >= state.target) {
          finished = true;
          winnerIds = [scorer];
          message = `${state.players.find((p) => p.id === scorer)?.name ?? 'Player'} wins!`;
        } else {
          // scorer serves next
          turn = state.players.findIndex((p) => p.id === scorer);
          if (turn < 0) turn = 0;
        }
      }
      if (turnCount >= state.maxTurns && !finished) {
        finished = true;
        const best = Math.max(...state.players.map((p) => scores[p.id] ?? 0));
        const leaders = state.players.filter((p) => (scores[p.id] ?? 0) === best);
        winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
        message = 'Match over.';
      }
      return {
        state: {
          ...state,
          scores,
          targetY: state.targetY,
          finished,
          winnerIds,
          turn,
          message,
          turnCount,
        },
      };
    },
    botAction(state: any, playerId, difficulty, rng) {
      const targetY = state.targetY as number;
      const acc = { easy: 0.4, medium: 0.65, hard: 0.85, expert: 1 }[difficulty as BotDifficulty];
      if (rng() < acc) return { y: targetY };
      return { y: clamp(targetY + (rng() * 2 - 1) * 30, 0, 100) };
    },
    isFinished(state: any) { return state.finished; },
    getWinners(state: any) { return state.winnerIds; },
    getView(state: RallyState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      return {
        headline: state.finished ? `${state.players.find((p) => p.id === state.winnerIds[0])?.name ?? 'Player'} wins!` : `${current?.name ?? ''}'s turn`,
        prompt: state.message,
        scores: state.players.map((p, idx) => ({
          label: p.id,
          value: `${state.scores[p.id] ?? 0} / ${state.target}`,
          active: !state.finished && idx === state.turn,
          winner: state.finished && state.winnerIds.includes(p.id),
        })),
        info: `Ball arrives at position ${Math.round(state.targetY)}`,
        board: {
          cols: 10,
          cells: Array.from({ length: 100 }, (_, i) => {
            const c = i % 10; const r = Math.floor(i / 10);
            const y = r * 10 + 5;
            const target = Math.round(state.targetY / 10);
            let label = '';
            let tone = (r === target) ? 'accent' : 'hidden';
            if (r === 0 || r === 9) tone = 'p0';
            if (c === 0 || c === 9) tone = 'p1';
            return { label, tone: tone as any, disabled: true };
          }),
        },
        buttons: [
          { label: 'Return High', action: { y: 20 }, disabled: !myTurn },
          { label: 'Return Mid', action: { y: 50 }, disabled: !myTurn },
          { label: 'Return Low', action: { y: 80 }, disabled: !myTurn },
        ],
        choices: undefined,
      };
    },
  };
}

// Racing Cars
interface RacingState extends BaseState {
  progress: Record<string, number>;
  speed: Record<string, number>;
  lapLength: number;
  targetLaps: number;
  message: string;
  turnCount: number;
  maxTurns: number;
}

function makeRacingEngine(): GameEngine {
  return {
    family: 'racing-physics',
    createInitialState(players): RacingState {
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        progress: Object.fromEntries(players.map((p) => [p.id, 0])),
        speed: Object.fromEntries(players.map((p) => [p.id, 0])),
        lapLength: 100,
        targetLaps: 3,
        message: 'Choose throttle to race.',
        turnCount: 0,
        maxTurns: 60,
      };
    },
    getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
    applyAction(state: RacingState, playerId, action, rng) {
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      const throttle = clamp(Number(action.throttle), -1, 1);
      if (!Number.isFinite(throttle)) return { state, error: 'Bad throttle.' };
      const speed = { ...state.speed };
      const progress = { ...state.progress };
      speed[playerId] = clamp((speed[playerId] ?? 0) + throttle * 0.25 - 0.05, 0, 2);
      progress[playerId] = (progress[playerId] ?? 0) + (speed[playerId] ?? 0);
      const message = `${current.name} throttle ${throttle >= 0 ? '+' : ''}${throttle}.`;
      const turnCount = state.turnCount + 1;
      let finished = false;
      let winnerIds: string[] = [];
      const target = state.targetLaps * state.lapLength;
      if ((progress[playerId] ?? 0) >= target) {
        finished = true;
        winnerIds = [playerId];
      }
      let turn = (state.turn + 1) % state.players.length;
      if (turnCount >= state.maxTurns && !finished) {
        finished = true;
        const best = Math.max(...state.players.map((p) => progress[p.id] ?? 0));
        const leaders = state.players.filter((p) => (progress[p.id] ?? 0) === best);
        winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
      }
      return {
        state: {
          ...state,
          speed,
          progress,
          finished,
          winnerIds,
          turn,
          message: finished && winnerIds.length ? `${state.players.find((p) => p.id === winnerIds[0])?.name ?? 'Player'} wins!` : message,
          turnCount,
        },
      };
    },
    botAction(state: any, playerId, difficulty, rng) {
      return { throttle: 1 };
    },
    isFinished(state: any) { return state.finished; },
    getWinners(state: any) { return state.winnerIds; },
    getView(state: RacingState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      return {
        headline: state.finished ? `${state.players.find((p) => p.id === state.winnerIds[0])?.name ?? 'Player'} wins!` : `${current?.name ?? ''}'s turn`,
        prompt: state.message,
        scores: state.players.map((p, idx) => ({
          label: p.id,
          value: `Lap ${Math.floor((state.progress[p.id] ?? 0) / state.lapLength) + 1} · ${Math.round(state.progress[p.id] ?? 0)}m`,
          active: !state.finished && idx === state.turn,
          winner: state.finished && state.winnerIds.includes(p.id),
        })),
        info: 'Throttle +1 to speed up.',
        board: {
          cols: 10,
          cells: Array.from({ length: 30 }, (_, i) => {
            const c = i % 10; const r = Math.floor(i / 10);
            let label = '';
            let tone = 'hidden';
            for (const p of state.players) {
              const pos = Math.floor((state.progress[p.id] ?? 0) % 10);
              if (pos === c && r === 1) { label = '🏎️'; tone = p.id === 'p0' ? 'p0' : 'p1'; }
            }
            if (r === 1 && c === 0) tone = 'accent';
            return { label, tone: tone as any, disabled: true };
          }),
        },
        buttons: [
          { label: 'Accelerate', action: { throttle: 1 }, disabled: !myTurn },
          { label: 'Coast', action: { throttle: 0 }, kind: 'secondary', disabled: !myTurn },
          { label: 'Brake', action: { throttle: -1 }, kind: 'secondary', disabled: !myTurn },
        ],
      };
    },
  };
}

// Mini Golf
interface MiniGolfBall { x: number; y: number; vx: number; vy: number; inHole: boolean; }
interface MiniGolfState extends BaseState {
  hole: number;
  holes: { tee: Vec; hole: Vec; par: number }[];
  balls: Record<string, MiniGolfBall>;
  strokes: Record<string, number>;
  completed: Record<string, boolean>;
  message: string;
  turnCount: number;
  maxTurns: number;
}

function simulateMiniGolf(ball: MiniGolfBall, hole: Vec): void {
  const FRICTION = 0.96;
  const HOLE_R = 2.2;
  for (let step = 0; step < 120; step++) {
    if (ball.inHole) break;
    ball.x += ball.vx;
    ball.y += ball.vy;
    ball.vx *= FRICTION;
    ball.vy *= FRICTION;
    // walls
    if (ball.x < 2) { ball.x = 2; ball.vx = -ball.vx * 0.6; }
    if (ball.x > 98) { ball.x = 98; ball.vx = -ball.vx * 0.6; }
    if (ball.y < 2) { ball.y = 2; ball.vy = -ball.vy * 0.6; }
    if (ball.y > 98) { ball.y = 98; ball.vy = -ball.vy * 0.6; }
    if (dist(ball, hole) < HOLE_R) { ball.inHole = true; ball.vx = 0; ball.vy = 0; }
    if (Math.hypot(ball.vx, ball.vy) < 0.05) break;
  }
}

function makeMiniGolfEngine(): GameEngine {
  const holes = [
    { tee: { x: 50, y: 85 }, hole: { x: 50, y: 15 }, par: 2 },
    { tee: { x: 20, y: 80 }, hole: { x: 80, y: 20 }, par: 3 },
    { tee: { x: 50, y: 90 }, hole: { x: 50, y: 10 }, par: 2 },
  ];
  return {
    family: 'minigolf-physics',
    createInitialState(players): MiniGolfState {
      const balls: Record<string, MiniGolfBall> = {};
      const strokes: Record<string, number> = {};
      const completed: Record<string, boolean> = {};
      for (const p of players) {
        balls[p.id] = { x: holes[0].tee.x, y: holes[0].tee.y, vx: 0, vy: 0, inHole: false };
        strokes[p.id] = 0;
        completed[p.id] = false;
      }
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        hole: 0,
        holes,
        balls,
        strokes,
        completed,
        message: 'Putt toward the hole.',
        turnCount: 0,
        maxTurns: 60,
      };
    },
    getCurrentPlayerId(state: any) {
      if (state.finished) return null;
      let t = state.turn;
      for (let i = 0; i < state.players.length; i++) {
        const p = state.players[t];
        if (p && !state.completed[p.id]) return p.id;
        t = (t + 1) % state.players.length;
      }
      return state.players[state.turn]?.id ?? null;
    },
    applyAction(state: MiniGolfState, playerId, action, rng) {
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      if (state.completed[playerId]) return { state, error: 'Already in hole.' };
      const angle = Number(action.angle);
      const power = clamp(Number(action.power), 0.1, 1);
      if (!Number.isFinite(angle) || !Number.isFinite(power)) return { state, error: 'Bad putt.' };
      const ball = { ...state.balls[playerId] };
      ball.vx = Math.cos(angle) * power * 12;
      ball.vy = Math.sin(angle) * power * 12;
      const targetHole = state.holes[state.hole].hole;
      simulateMiniGolf(ball, targetHole);
      const balls = { ...state.balls, [playerId]: ball };
      const strokes = { ...state.strokes, [playerId]: (state.strokes[playerId] ?? 0) + 1 };
      const completed = { ...state.completed };
      if (ball.inHole) completed[playerId] = true;
      let message = ball.inHole ? `${current.name} is in the hole!` : 'Putt taken.';
      // advance to next non-completed player
      let turn = state.turn;
      for (let i = 0; i < state.players.length; i++) {
        turn = (turn + 1) % state.players.length;
        if (!completed[state.players[turn].id]) break;
      }
      // if all completed, next hole
      let nextHole = state.hole;
      const allDone = state.players.every((p) => completed[p.id]);
      if (allDone) {
        if (nextHole >= state.holes.length - 1) {
          // finish
          const finished = true;
          const best = Math.min(...state.players.map((p) => strokes[p.id] ?? 0));
          const leaders = state.players.filter((p) => (strokes[p.id] ?? 0) === best);
          const winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
          return {
            state: {
              ...state,
              balls,
              strokes,
              completed,
              finished,
              winnerIds,
              turn: state.turn,
              message: winnerIds.length ? `${state.players.find((p) => p.id === winnerIds[0])?.name ?? 'Player'} wins!` : 'Draw!',
              turnCount: state.turnCount + 1,
            },
          };
        }
        nextHole = nextHole + 1;
        // reset balls
        for (const p of state.players) {
          balls[p.id] = { x: state.holes[nextHole].tee.x, y: state.holes[nextHole].tee.y, vx: 0, vy: 0, inHole: false };
          completed[p.id] = false;
        }
        message = `Hole ${nextHole + 1}!`;
        turn = 0;
      }
      const turnCount = state.turnCount + 1;
      let finished = false;
      let winnerIds: string[] = [];
      if (turnCount >= state.maxTurns && !finished) {
        finished = true;
        const best = Math.min(...state.players.map((p) => strokes[p.id] ?? 0));
        const leaders = state.players.filter((p) => (strokes[p.id] ?? 0) === best);
        winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
        message = 'Match over.';
      }
      return {
        state: {
          ...state,
          hole: nextHole,
          balls,
          strokes,
          completed,
          finished,
          winnerIds,
          turn,
          message,
          turnCount,
        },
      };
    },
    botAction(state: any, playerId, difficulty, rng) {
      const ball = state.balls[playerId];
      const hole = state.holes[state.hole].hole;
      const ang = Math.atan2(hole.y - ball.y, hole.x - ball.x);
      const d = dist(ball, hole);
      const power = clamp(d / 60, 0.2, 0.9);
      const err = { easy: 0.4, medium: 0.2, hard: 0.08, expert: 0.02 }[difficulty as BotDifficulty];
      return { angle: ang + (rng() * 2 - 1) * err, power: clamp(power + (rng() * 2 - 1) * 0.05, 0.1, 1) };
    },
    isFinished(state: any) { return state.finished; },
    getWinners(state: any) { return state.winnerIds; },
    getView(state: MiniGolfState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      return {
        headline: state.finished ? `${state.players.find((p) => p.id === state.winnerIds[0])?.name ?? 'Player'} wins!` : `${current?.name ?? ''}'s turn`,
        prompt: state.message,
        scores: state.players.map((p, idx) => ({
          label: p.id,
          value: `Hole ${state.hole + 1} · ${state.strokes[p.id] ?? 0} strokes`,
          active: !state.finished && idx === state.turn,
          winner: state.finished && state.winnerIds.includes(p.id),
        })),
        info: `Hole ${state.hole + 1} of ${state.holes.length}`,
        board: {
          cols: 10,
          cells: Array.from({ length: 100 }, (_, i) => {
            const c = i % 10; const r = Math.floor(i / 10);
            const x = c * 10 + 5; const y = r * 10 + 5;
            const hole = state.holes[state.hole].hole;
            const ball = state.balls[Object.keys(state.balls)[0]];
            let label = '';
            let tone = 'hidden';
            if (Math.hypot(x - hole.x, y - hole.y) < 4) { label = '🕳️'; tone = 'win'; }
            if (ball && Math.hypot(ball.x - x, ball.y - y) < 4) { label = '⚪'; tone = 'accent'; }
            return { label, tone: tone as any, disabled: true };
          }),
        },
        buttons: [
          { label: 'Putt Up', action: { angle: -Math.PI / 2, power: 0.5 }, disabled: !myTurn },
          { label: 'Putt Left', action: { angle: -Math.PI / 2 - 0.5, power: 0.5 }, disabled: !myTurn },
          { label: 'Putt Right', action: { angle: -Math.PI / 2 + 0.5, power: 0.5 }, disabled: !myTurn },
          { label: 'Hard Putt', action: { angle: -Math.PI / 2, power: 0.9 }, kind: 'secondary', disabled: !myTurn },
        ],
      };
    },
  };
}

// Golf / Target Challenge
interface GolfTargetState extends BaseState {
  scores: Record<string, number>;
  shots: Record<string, number>;
  maxShots: number;
  target: Vec;
  message: string;
  turnCount: number;
  maxTurns: number;
}

function makeGolfTargetEngine(): GameEngine {
  return {
    family: 'golf-target-physics',
    createInitialState(players): GolfTargetState {
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        scores: Object.fromEntries(players.map((p) => [p.id, 0])),
        shots: Object.fromEntries(players.map((p) => [p.id, 5])),
        maxShots: 5,
        target: { x: 50, y: 20 },
        message: 'Shoot toward the target.',
        turnCount: 0,
        maxTurns: 20,
      };
    },
    getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
    applyAction(state: GolfTargetState, playerId, action, rng) {
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      if ((state.shots[playerId] ?? 0) <= 0) return { state, error: 'No shots left.' };
      const angle = Number(action.angle);
      const power = clamp(Number(action.power), 0.1, 1);
      if (!Number.isFinite(angle) || !Number.isFinite(power)) return { state, error: 'Bad shot.' };
      // landing position
      const distShot = power * 60;
      const land: Vec = { x: 50 + Math.cos(angle) * distShot, y: 80 + Math.sin(angle) * distShot };
      // wind
      land.x += (rng() - 0.5) * 8;
      land.y += (rng() - 0.5) * 8;
      const d = dist(land, state.target);
      let points = 0;
      if (d <= 5) points = 10;
      else if (d <= 15) points = 6;
      else if (d <= 25) points = 3;
      const scores = { ...state.scores, [playerId]: (state.scores[playerId] ?? 0) + points };
      const shots = { ...state.shots, [playerId]: (state.shots[playerId] ?? 0) - 1 };
      const message = points > 0 ? `+${points} points!` : 'Miss.';
      const turnCount = state.turnCount + 1;
      let finished = false;
      let winnerIds: string[] = [];
      const allDone = state.players.every((p) => (shots[p.id] ?? 0) <= 0);
      if (allDone) {
        finished = true;
        const best = Math.max(...state.players.map((p) => scores[p.id] ?? 0));
        const leaders = state.players.filter((p) => (scores[p.id] ?? 0) === best);
        winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
      }
      if (turnCount >= state.maxTurns && !finished) {
        finished = true;
        const best = Math.max(...state.players.map((p) => scores[p.id] ?? 0));
        const leaders = state.players.filter((p) => (scores[p.id] ?? 0) === best);
        winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
      }
      return {
        state: {
          ...state,
          scores,
          shots,
          finished,
          winnerIds,
          turn: finished ? state.turn : (state.turn + 1) % state.players.length,
          message: finished && winnerIds.length ? `${state.players.find((p) => p.id === winnerIds[0])?.name ?? 'Player'} wins!` : message,
          turnCount,
        },
      };
    },
    botAction(state: any, playerId, difficulty, rng) {
      const target = state.target as Vec;
      const start: Vec = { x: 50, y: 80 };
      const ang = Math.atan2(target.y - start.y, target.x - start.x);
      const d = dist(start, target);
      const power = clamp(d / 60, 0.2, 0.9);
      const err = { easy: 0.35, medium: 0.18, hard: 0.08, expert: 0.02 }[difficulty as BotDifficulty];
      return { angle: ang + (rng() * 2 - 1) * err, power: clamp(power + (rng() * 2 - 1) * 0.05, 0.1, 1) };
    },
    isFinished(state: any) { return state.finished; },
    getWinners(state: any) { return state.winnerIds; },
    getView(state: GolfTargetState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      return {
        headline: state.finished ? `${state.players.find((p) => p.id === state.winnerIds[0])?.name ?? 'Player'} wins!` : `${current?.name ?? ''}'s turn`,
        prompt: state.message,
        scores: state.players.map((p, idx) => ({
          label: p.id,
          value: `${state.scores[p.id] ?? 0} pts · ${state.shots[p.id] ?? 0} shots`,
          active: !state.finished && idx === state.turn,
          winner: state.finished && state.winnerIds.includes(p.id),
        })),
        info: 'Aim at the target.',
        board: {
          cols: 10,
          cells: Array.from({ length: 100 }, (_, i) => {
            const c = i % 10; const r = Math.floor(i / 10);
            const x = c * 10 + 5; const y = r * 10 + 5;
            const target = state.target;
            let label = '';
            let tone = 'hidden';
            if (Math.hypot(x - target.x, y - target.y) < 4) { label = '🎯'; tone = 'win'; }
            if (Math.hypot(x - 50, y - 80) < 4) { label = '⚪'; tone = 'accent'; }
            return { label, tone: tone as any, disabled: true };
          }),
        },
        buttons: [
          { label: 'Shoot Up', action: { angle: -Math.PI / 2, power: 0.5 }, disabled: !myTurn },
          { label: 'Shoot Left', action: { angle: -Math.PI / 2 - 0.4, power: 0.5 }, disabled: !myTurn },
          { label: 'Shoot Right', action: { angle: -Math.PI / 2 + 0.4, power: 0.5 }, disabled: !myTurn },
          { label: 'Hard Shot', action: { angle: -Math.PI / 2, power: 0.9 }, kind: 'secondary', disabled: !myTurn },
        ],
      };
    },
  };
}

export const REMAINING_ENGINES: Record<string, GameEngine> = {
  'solitaire-duel': makePickEngine({
    family: 'pick-solitaire',
    target: 5,
    prompt: 'Pick the card that clears the layout fastest.',
    options: ['Ace', 'King', 'Queen', 'Jack'],
  }),
  'archery-duel': makePickEngine({
    family: 'pick-archery',
    target: 5,
    prompt: 'Pick the best shot for the wind.',
    options: ['Bullseye', 'Inner ring', 'Middle ring', 'Outer ring'],
  }),
  'tug-of-war': makePickEngine({
    family: 'pick-tug',
    target: 5,
    prompt: 'Pick the strongest pull.',
    options: ['Tap', 'Pull', 'Yank', 'Heave'],
  }),
  'pool-billiards': makePoolEngine(),
  'ping-pong': makeRallyEngine('pingpong-physics', 7, 12, 'Return the ball.'),
  'air-hockey': makeRallyEngine('airhockey-physics', 7, 14, 'Hit the puck into the goal.'),
  'cup-pong': makePickEngine({
    family: 'pick-cuppong',
    target: 6,
    prompt: 'Pick the throw that sinks a cup.',
    options: ['Arc', 'Line', 'Bounce', 'Spin'],
  }),
  'penalty-kicks': makePickEngine({
    family: 'pick-penalty',
    target: 5,
    prompt: 'Pick the corner away from the keeper.',
    options: ['Top left', 'Top right', 'Bottom left', 'Bottom right'],
  }),
  'racing-cars': makeRacingEngine(),
  'mini-golf': makeMiniGolfEngine(),
  'sumo': makePickEngine({
    family: 'pick-sumo',
    target: 5,
    prompt: 'Pick the push that rings out the rival.',
    options: ['Push', 'Slap', 'Dodge', 'Guard'],
  }),
  'golf-target': makeGolfTargetEngine(),
};
