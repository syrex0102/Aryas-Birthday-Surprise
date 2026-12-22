/**
 * Royal Snakes & Ladders (1-100 serpentine board) rules engine.
 * Supports Duel (Anup vs Arya), 4-Player (Me vs Arya vs Bot 1 vs Bot 2), and Practice vs Bot.
 */

export type SnakePlayerController = 'anup' | 'arya' | 'bot';
export type SnakesPresetId = 'duel' | 'vs_bot' | 'ffa4';

export interface SnakesPlayer {
  id: string;
  name: string;
  controller: SnakePlayerController;
  color: string;
  accent: string;
  position: number; // 0 = off board, 1..100
}

export interface SnakesLink {
  from: number;
  to: number;
}

/** Authentic balanced Ludo King-inspired Ladders (bottom -> top) */
export const SNAKES_LADDERS: ReadonlyArray<SnakesLink> = [
  { from: 4, to: 14 },
  { from: 9, to: 31 },
  { from: 21, to: 42 },
  { from: 28, to: 84 },
  { from: 36, to: 44 },
  { from: 51, to: 67 },
  { from: 71, to: 91 },
  { from: 80, to: 99 },
];

/** Authentic curved Snakes (head -> tail) */
export const SNAKES_SLIDES: ReadonlyArray<SnakesLink> = [
  { from: 16, to: 6 },
  { from: 47, to: 26 },
  { from: 49, to: 11 },
  { from: 56, to: 53 },
  { from: 62, to: 19 },
  { from: 64, to: 60 },
  { from: 87, to: 24 },
  { from: 95, to: 75 },
  { from: 98, to: 78 },
];

export interface SnakesPresetInfo {
  id: SnakesPresetId;
  title: string;
  subtitle: string;
  accent: string;
}

export const SNAKES_PRESETS: readonly SnakesPresetInfo[] = [
  { id: 'duel', title: 'Anup vs Arya', subtitle: 'Classic 2-player race to 100', accent: '#F43F8E' },
  { id: 'ffa4', title: '4-Player Royal', subtitle: 'Me vs Arya vs Bot 1 vs Bot 2', accent: '#38BDF8' },
  { id: 'vs_bot', title: 'Solo vs Bot', subtitle: 'Quick practice against Royal Bot', accent: '#F4C97A' },
] as const;

export interface SnakesGameState {
  preset: SnakesPresetId;
  players: SnakesPlayer[];
  turnIndex: number;
  lastDice: number | null;
  lastEvent: string | null;
  lastMove: {
    playerId: string;
    from: number;
    landed: number;
    finalPos: number;
    kind: 'normal' | 'ladder' | 'snake' | 'blocked' | 'win' | 'need_six' | 'enter';
  } | null;
  phase: 'roll' | 'gameover';
  winner: SnakesPlayer | null;
  exactFinish: boolean;
  sixToStart?: boolean;
}

const LADDER_MAP = new Map<number, number>(SNAKES_LADDERS.map((l) => [l.from, l.to]));
const SNAKE_MAP = new Map<number, number>(SNAKES_SLIDES.map((s) => [s.from, s.to]));

/** Returns serpentine [row 0..9 top->bottom, col 0..9 left->right] for square 1..100 */
export function squareToGridCoords(square: number): { row: number; col: number } {
  const clamped = Math.max(1, Math.min(100, Math.round(square)));
  const zeroIdx = clamped - 1;
  const rowFromBottom = Math.floor(zeroIdx / 10);
  const colRaw = zeroIdx % 10;
  const col = rowFromBottom % 2 === 0 ? colRaw : 9 - colRaw;
  return { row: 9 - rowFromBottom, col };
}

/** Normalized center coordinates (0..1000) for rendering SVG snakes, ladders, and tokens */
export function squareToBoardCenter(square: number): { x: number; y: number } {
  const { row, col } = squareToGridCoords(square);
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

export function createInitialSnakesState(
  preset: SnakesPresetId = 'duel',
  exactFinish = true,
  sixToStart = false,
): SnakesGameState {
  const startPos = sixToStart ? 0 : 1;
  const players: SnakesPlayer[] =
    preset === 'vs_bot'
      ? [
          { id: 'p0', name: 'Anup', controller: 'anup', color: '#F43F8E', accent: '#FDE68A', position: startPos },
          { id: 'p1', name: 'Royal Bot', controller: 'bot', color: '#38BDF8', accent: '#E0F2FE', position: startPos },
        ]
      : preset === 'ffa4'
        ? [
            { id: 'p0', name: 'Anup', controller: 'anup', color: '#EF4444', accent: '#FECACA', position: startPos },
            { id: 'p1', name: 'Arya', controller: 'arya', color: '#FACC15', accent: '#FEF9C3', position: startPos },
            { id: 'p2', name: 'Bot 1', controller: 'bot', color: '#22C55E', accent: '#DCFCE7', position: startPos },
            { id: 'p3', name: 'Bot 2', controller: 'bot', color: '#3B82F6', accent: '#DBEAFE', position: startPos },
          ]
        : [
            { id: 'p0', name: 'Anup', controller: 'anup', color: '#F43F8E', accent: '#FBCFE8', position: startPos },
            { id: 'p1', name: 'Arya', controller: 'arya', color: '#F4C97A', accent: '#FEF3C7', position: startPos },
          ];

  return {
    preset,
    players,
    turnIndex: 0,
    lastDice: null,
    lastEvent: null,
    lastMove: null,
    phase: 'roll',
    winner: null,
    exactFinish,
    sixToStart,
  };
}

/** Ordered square sequence for smooth step-by-step cell animation. */
export function getSnakesStepPath(from: number, landed: number): number[] {
  if (from <= 0 && landed >= 1) return [1];
  if (landed <= from) return [];
  const steps: number[] = [];
  for (let s = from + 1; s <= landed; s += 1) steps.push(s);
  return steps;
}

export function applySnakesRoll(state: SnakesGameState, rolledValue: number): SnakesGameState {
  if (state.phase !== 'roll') return state;
  const dice = Math.max(1, Math.min(6, Math.round(rolledValue)));
  const players = state.players.map((p) => ({ ...p }));
  const current = players[state.turnIndex];
  const from = current.position;

  // Optional classic six-to-start rule
  if (from === 0) {
    if (dice !== 6) {
      return {
        ...state,
        players,
        lastDice: dice,
        turnIndex: (state.turnIndex + 1) % players.length,
        lastEvent: `${current.name} needs a 6 to start!`,
        lastMove: { playerId: current.id, from: 0, landed: 0, finalPos: 0, kind: 'need_six' },
      };
    }
    current.position = 1;
    return {
      ...state,
      players,
      lastDice: dice,
      turnIndex: state.turnIndex,
      lastEvent: `${current.name} rolled 6 and entered! Roll again`,
      lastMove: { playerId: current.id, from: 0, landed: 1, finalPos: 1, kind: 'enter' },
    };
  }

  let target = from + dice;

  if (target > 100) {
    if (state.exactFinish) {
      const nextTurn = dice === 6 ? state.turnIndex : (state.turnIndex + 1) % players.length;
      return {
        ...state,
        players,
        lastDice: dice,
        turnIndex: nextTurn,
        lastEvent: `${current.name} needs exact ${100 - from} to win!`,
        lastMove: { playerId: current.id, from, landed: from, finalPos: from, kind: 'blocked' },
      };
    }
    target = 100;
  }

  let finalPos = target;
  let kind: 'normal' | 'ladder' | 'snake' | 'blocked' | 'win' = 'normal';
  let eventText = `${current.name} rolled ${dice} → ${target}`;

  if (LADDER_MAP.has(target)) {
    finalPos = LADDER_MAP.get(target)!;
    kind = 'ladder';
    eventText = `🪜 ${current.name} climbed ${target} → ${finalPos}!`;
  } else if (SNAKE_MAP.has(target)) {
    finalPos = SNAKE_MAP.get(target)!;
    kind = 'snake';
    eventText = `🐍 Oh no! ${current.name} slid ${target} → ${finalPos}`;
  }

  current.position = finalPos;

  if (finalPos >= 100) {
    return {
      ...state,
      players,
      lastDice: dice,
      phase: 'gameover',
      winner: current,
      lastEvent: `👑 ${current.name} reached 100 and won!`,
      lastMove: { playerId: current.id, from, landed: target, finalPos: 100, kind: 'win' },
    };
  }

  const nextTurn = dice === 6 ? state.turnIndex : (state.turnIndex + 1) % players.length;
  if (dice === 6) {
    eventText += ' · Extra roll!';
  }

  return {
    ...state,
    players,
    lastDice: dice,
    turnIndex: nextTurn,
    lastEvent: eventText,
    lastMove: { playerId: current.id, from, landed: target, finalPos, kind },
  };
}
