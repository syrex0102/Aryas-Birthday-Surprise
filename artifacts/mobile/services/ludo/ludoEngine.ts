/**
 * Official 15x15 Ludo King rules engine supporting:
 *  - Duel (Me vs Arya)
 *  - Free-For-All (Me vs Arya vs Bot 1 vs Bot 2)
 *  - Team Up: Me + Arya vs Bot 1 + Bot 2
 *  - Team Up: Me + Bot 1 vs Arya + Bot 2
 *  - Fully customizable per-seat controller, team, quick mode, triple-6 rule & blockades
 */

export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';
export type LudoSeatController = 'anup' | 'arya' | 'bot' | 'off';
export type LudoTeamId = 'A' | 'B' | null;
export type LudoPresetId = 'duel' | 'ffa4' | 'team_couples' | 'team_mixed' | 'custom';
export type LudoAiDifficulty = 'easy' | 'medium' | 'hard';

export interface LudoColorPalette {
  id: LudoColor;
  label: string;
  main: string;
  dark: string;
  light: string;
  startIndex: number;
}

export const LUDO_COLORS: Record<LudoColor, LudoColorPalette> = {
  red: { id: 'red', label: 'Red', main: '#EF4444', dark: '#991B1B', light: '#FCA5A5', startIndex: 0 },
  green: { id: 'green', label: 'Green', main: '#22C55E', dark: '#166534', light: '#86EFAC', startIndex: 13 },
  yellow: { id: 'yellow', label: 'Yellow', main: '#FACC15', dark: '#A16207', light: '#FEF08A', startIndex: 26 },
  blue: { id: 'blue', label: 'Blue', main: '#3B82F6', dark: '#1E40AF', light: '#93C5FD', startIndex: 39 },
};

export const LUDO_COLOR_ORDER: readonly LudoColor[] = ['red', 'green', 'yellow', 'blue'];

/**
 * Exact 52-square clockwise outer ring on a 15x15 grid.
 * Index 0 = Red start (13,6), 13 = Green start (6,1), 26 = Yellow start (1,8), 39 = Blue start (8,13).
 */
export const LUDO_MAIN_PATH: ReadonlyArray<readonly [number, number]> = [
  // Red up left side of bottom arm (0..4)
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // Left arm bottom row going left (5..10)
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // Left arm middle (11) & top row going right (12..17)
  [7, 0], [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // Top arm left column going up (18..23)
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // Top arm middle (24) & right column going down (25..30)
  [0, 7], [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // Right arm top row going right (31..36)
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // Right arm middle (37) & bottom row going left (38..43)
  [7, 14], [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // Bottom arm right column going down (44..49)
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // Bottom arm middle (50) & corner back to start (51)
  [14, 7], [14, 6],
];

/** 5-cell colored home columns leading to center [7,7] (step 52..56, finish 57). */
export const LUDO_HOME_COLUMNS: Record<LudoColor, ReadonlyArray<readonly [number, number]>> = {
  red: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  green: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  yellow: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  blue: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
};

/** 4 token resting slots inside each corner home yard (row, col). */
export const LUDO_YARD_SLOTS: Record<LudoColor, ReadonlyArray<readonly [number, number]>> = {
  red: [[10.7, 1.7], [10.7, 3.3], [12.3, 1.7], [12.3, 3.3]],
  green: [[1.7, 1.7], [1.7, 3.3], [3.3, 1.7], [3.3, 3.3]],
  yellow: [[1.7, 10.7], [1.7, 12.3], [3.3, 10.7], [3.3, 12.3]],
  blue: [[10.7, 10.7], [10.7, 12.3], [12.3, 10.7], [12.3, 12.3]],
};

/** Official 8 safe star squares on the 52-tile ring (starts + mid-arms). */
export const LUDO_SAFE_INDICES: ReadonlySet<number> = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const LUDO_HOME_STEP = 57;

export interface LudoRules {
  quickMode: boolean; // start with 1 token already open on the start tile
  tokensPerPlayer: 2 | 4;
  tripleSixPenalty: boolean;
  safeBlockades: boolean; // 2+ same-color tokens on a tile cannot be captured
}

export const DEFAULT_LUDO_RULES: LudoRules = {
  quickMode: false,
  tokensPerPlayer: 4,
  tripleSixPenalty: true,
  safeBlockades: true,
};

export interface LudoSeatConfig {
  color: LudoColor;
  controller: LudoSeatController;
  name: string;
  team: LudoTeamId;
}

export interface LudoPresetInfo {
  id: LudoPresetId;
  title: string;
  subtitle: string;
  badge: string;
  accent: string;
  isTeam: boolean;
}

export const LUDO_PRESETS: readonly LudoPresetInfo[] = [
  {
    id: 'duel',
    title: 'Anup vs Arya',
    subtitle: 'Classic 1v1 duel in opposite corners',
    badge: '1V1 DUEL',
    accent: '#F43F8E',
    isTeam: false,
  },
  {
    id: 'ffa4',
    title: '4-Player Battle',
    subtitle: 'Me vs Arya vs Bot 1 vs Bot 2',
    badge: 'FREE FOR ALL',
    accent: '#38BDF8',
    isTeam: false,
  },
  {
    id: 'team_couples',
    title: 'Me + Arya vs Bots',
    subtitle: 'Team A (You & Arya) vs Team B (Bot 1 & Bot 2)',
    badge: 'TEAM 2V2',
    accent: '#25D366',
    isTeam: true,
  },
  {
    id: 'team_mixed',
    title: 'Mixed Team Fight',
    subtitle: 'Team A (You & Bot 1) vs Team B (Arya & Bot 2)',
    badge: 'TEAM 2V2',
    accent: '#F4C97A',
    isTeam: true,
  },
] as const;

export function buildSeatsForPreset(preset: LudoPresetId): LudoSeatConfig[] {
  if (preset === 'duel') {
    return [
      { color: 'red', controller: 'anup', name: 'Anup', team: null },
      { color: 'green', controller: 'off', name: 'Off', team: null },
      { color: 'yellow', controller: 'arya', name: 'Arya', team: null },
      { color: 'blue', controller: 'off', name: 'Off', team: null },
    ];
  }
  if (preset === 'team_couples') {
    return [
      { color: 'red', controller: 'anup', name: 'Anup', team: 'A' },
      { color: 'green', controller: 'bot', name: 'Bot 1', team: 'B' },
      { color: 'yellow', controller: 'arya', name: 'Arya', team: 'A' },
      { color: 'blue', controller: 'bot', name: 'Bot 2', team: 'B' },
    ];
  }
  if (preset === 'team_mixed') {
    return [
      { color: 'red', controller: 'anup', name: 'Anup', team: 'A' },
      { color: 'green', controller: 'arya', name: 'Arya', team: 'B' },
      { color: 'yellow', controller: 'bot', name: 'Bot 1', team: 'A' },
      { color: 'blue', controller: 'bot', name: 'Bot 2', team: 'B' },
    ];
  }
  // ffa4 default
  return [
    { color: 'red', controller: 'anup', name: 'Anup', team: null },
    { color: 'green', controller: 'bot', name: 'Bot 1', team: null },
    { color: 'yellow', controller: 'arya', name: 'Arya', team: null },
    { color: 'blue', controller: 'bot', name: 'Bot 2', team: null },
  ];
}

export interface LudoToken {
  id: string;
  color: LudoColor;
  slotIndex: number; // 0..3
  /** 0 = in yard, 1..51 = outer path step, 52..56 = home column, 57 = finished */
  progress: number;
}

export interface LudoGameState {
  preset: LudoPresetId;
  seats: LudoSeatConfig[];
  rules: LudoRules;
  tokens: LudoToken[];
  turnColor: LudoColor;
  diceValue: number | null;
  phase: 'roll' | 'move' | 'gameover';
  consecutiveSixes: number;
  finishOrder: LudoColor[];
  winnerText: string | null;
  winningTeam: LudoTeamId;
  lastEvent: string | null;
}

export function getActiveColors(seats: LudoSeatConfig[]): LudoColor[] {
  return seats.filter((s) => s.controller !== 'off').map((s) => s.color);
}

export function getRingIndex(color: LudoColor, progress: number): number | null {
  if (progress < 1 || progress > 51) return null;
  return (LUDO_COLORS[color].startIndex + progress - 1) % 52;
}

export function getTokenProgressCoords(
  color: LudoColor,
  progress: number,
  slotIndex = 0,
): readonly [number, number] {
  if (progress === 0) {
    return LUDO_YARD_SLOTS[color][slotIndex] ?? LUDO_YARD_SLOTS[color][0];
  }
  if (progress >= LUDO_HOME_STEP) {
    const centerMap: Record<LudoColor, readonly [number, number]> = {
      red: [7.8, 7],
      green: [7, 6.2],
      yellow: [6.2, 7],
      blue: [7, 7.8],
    };
    return centerMap[color];
  }
  if (progress <= 51) {
    const idx = getRingIndex(color, progress)!;
    return LUDO_MAIN_PATH[idx];
  }
  return LUDO_HOME_COLUMNS[color][progress - 52];
}

export function getTokenGridCoords(token: LudoToken): readonly [number, number] {
  return getTokenProgressCoords(token.color, token.progress, token.slotIndex);
}

/**
 * Returns the ordered sequence of intermediate progress numbers a token hops
 * through during a legal move (e.g., yard 0 -> [1], or 10 + 4 -> [11, 12, 13, 14]).
 */
export function getTokenMoveProgressSteps(token: LudoToken, dice: number): number[] {
  if (token.progress >= LUDO_HOME_STEP) return [];
  if (token.progress === 0) {
    return dice === 6 ? [1] : [];
  }
  const target = token.progress + dice;
  if (target > LUDO_HOME_STEP) return [];
  const steps: number[] = [];
  for (let p = token.progress + 1; p <= target; p += 1) {
    steps.push(p);
  }
  return steps;
}

export interface LudoMoveEvents {
  nextState: LudoGameState;
  movedTokenId: string;
  moverColor: LudoColor;
  progressSteps: number[];
  capturedTokenIds: string[];
  reachedHome: boolean;
  enteredSafeZone: boolean;
  enteredHomeColumn: boolean;
  extraTurn: boolean;
  winnerText: string | null;
}

export function createInitialLudoState(
  seats: LudoSeatConfig[],
  rules: LudoRules = DEFAULT_LUDO_RULES,
  preset: LudoPresetId = 'ffa4',
): LudoGameState {
  const active = getActiveColors(seats);
  const tokens: LudoToken[] = [];
  for (const color of active) {
    for (let i = 0; i < rules.tokensPerPlayer; i += 1) {
      tokens.push({
        id: `${color}-${i}`,
        color,
        slotIndex: i,
        progress: rules.quickMode && i === 0 ? 1 : 0,
      });
    }
  }
  return {
    preset,
    seats,
    rules,
    tokens,
    turnColor: active[0] ?? 'red',
    diceValue: null,
    phase: 'roll',
    consecutiveSixes: 0,
    finishOrder: [],
    winnerText: null,
    winningTeam: null,
    lastEvent: null,
  };
}

export function isColorFinished(state: LudoGameState, color: LudoColor): boolean {
  const mine = state.tokens.filter((t) => t.color === color);
  return mine.length > 0 && mine.every((t) => t.progress >= LUDO_HOME_STEP);
}

/**
 * In Team Up mode, once your own tokens are all home, you control your teammate's tokens.
 */
export function getControllableColor(state: LudoGameState, turnColor: LudoColor): LudoColor {
  if (!isColorFinished(state, turnColor)) return turnColor;
  const seat = state.seats.find((s) => s.color === turnColor);
  if (!seat || !seat.team) return turnColor;
  const mate = state.seats.find(
    (s) => s.team === seat.team && s.color !== turnColor && s.controller !== 'off' && !isColorFinished(state, s.color),
  );
  return mate ? mate.color : turnColor;
}

export function getLegalMoves(state: LudoGameState, dice: number): LudoToken[] {
  const controlColor = getControllableColor(state, state.turnColor);
  return state.tokens.filter((t) => {
    if (t.color !== controlColor) return false;
    if (t.progress >= LUDO_HOME_STEP) return false;
    if (t.progress === 0) return dice === 6;
    return t.progress + dice <= LUDO_HOME_STEP;
  });
}

function getNextTurnColor(state: LudoGameState, fromColor: LudoColor): LudoColor {
  const active = getActiveColors(state.seats);
  const idx = active.indexOf(fromColor);
  for (let offset = 1; offset <= active.length; offset += 1) {
    const candidate = active[(idx + offset) % active.length];
    if (!isColorFinished(state, candidate)) return candidate;
    // In team mode, a finished player still rolls for their active teammate!
    const seat = state.seats.find((s) => s.color === candidate);
    if (seat?.team) {
      const mateOpen = state.seats.some(
        (s) => s.team === seat.team && s.controller !== 'off' && !isColorFinished(state, s.color),
      );
      if (mateOpen) return candidate;
    }
  }
  return fromColor;
}

export function applyLudoRoll(state: LudoGameState, rolledValue: number): LudoGameState {
  if (state.phase !== 'roll') return state;
  const dice = Math.max(1, Math.min(6, Math.round(rolledValue)));
  const nextSixes = dice === 6 ? state.consecutiveSixes + 1 : 0;

  if (state.rules.tripleSixPenalty && nextSixes >= 3) {
    const nextColor = getNextTurnColor(state, state.turnColor);
    return {
      ...state,
      diceValue: dice,
      turnColor: nextColor,
      consecutiveSixes: 0,
      phase: 'roll',
      lastEvent: `${LUDO_COLORS[state.turnColor].label} rolled 3 sixes! Turn skipped.`,
    };
  }

  const legal = getLegalMoves(state, dice);
  if (legal.length === 0) {
    const nextColor = dice === 6 ? state.turnColor : getNextTurnColor(state, state.turnColor);
    return {
      ...state,
      diceValue: dice,
      turnColor: nextColor,
      consecutiveSixes: dice === 6 ? nextSixes : 0,
      phase: 'roll',
      lastEvent: `Rolled ${dice} · No valid move`,
    };
  }

  return {
    ...state,
    diceValue: dice,
    consecutiveSixes: nextSixes,
    phase: 'move',
    lastEvent:
      legal.length === 1
        ? `Rolled ${dice} · Tap token to move`
        : `Rolled ${dice} · Choose a token`,
  };
}

export function applyLudoMoveWithEvents(state: LudoGameState, tokenId: string): LudoMoveEvents | null {
  if (state.phase !== 'move' || !state.diceValue) return null;
  const dice = state.diceValue;
  const legal = getLegalMoves(state, dice);
  const chosen = legal.find((t) => t.id === tokenId);
  if (!chosen) return null;

  const progressSteps = getTokenMoveProgressSteps(chosen, dice);
  const prevProgress = chosen.progress;

  const tokens = state.tokens.map((t) => ({ ...t }));
  const mover = tokens.find((t) => t.id === tokenId)!;
  const movingSeat = state.seats.find((s) => s.color === mover.color);
  const moverTeam = movingSeat?.team ?? null;

  const nextProgress = mover.progress === 0 ? 1 : mover.progress + dice;
  mover.progress = Math.min(LUDO_HOME_STEP, nextProgress);

  let captured = false;
  const capturedTokenIds: string[] = [];
  const reachedHome = mover.progress >= LUDO_HOME_STEP;
  const enteredHomeColumn = prevProgress <= 51 && mover.progress >= 52 && mover.progress < LUDO_HOME_STEP;
  let enteredSafeZone = false;
  let eventMsg: string | null = null;

  // Check capture or safe zone on outer ring
  if (mover.progress >= 1 && mover.progress <= 51) {
    const destRing = getRingIndex(mover.color, mover.progress)!;
    if (LUDO_SAFE_INDICES.has(destRing)) {
      enteredSafeZone = true;
      if (prevProgress === 0) {
        eventMsg = `${LUDO_COLORS[mover.color].label} entered the board!`;
      } else {
        eventMsg = `★ Safe Zone!`;
      }
    } else {
      const occupants = tokens.filter(
        (t) =>
          t.id !== mover.id &&
          t.color !== mover.color &&
          getRingIndex(t.color, t.progress) === destRing,
      );
      const enemies = occupants.filter((t) => {
        if (!moverTeam) return true;
        const occSeat = state.seats.find((s) => s.color === t.color);
        return occSeat?.team !== moverTeam;
      });
      // Group enemies by color for safe-blockade check
      const colorCounts = new Map<LudoColor, number>();
      enemies.forEach((e) => colorCounts.set(e.color, (colorCounts.get(e.color) ?? 0) + 1));
      enemies.forEach((e) => {
        if (state.rules.safeBlockades && (colorCounts.get(e.color) ?? 0) >= 2) return;
        e.progress = 0;
        capturedTokenIds.push(e.id);
        captured = true;
      });
      if (captured) {
        eventMsg = `${LUDO_COLORS[mover.color].label} captured a token! Extra turn`;
      }
    }
  }

  if (reachedHome) {
    eventMsg = `${LUDO_COLORS[mover.color].label} token reached home! Extra turn`;
  } else if (enteredHomeColumn && !eventMsg) {
    eventMsg = `Entering home stretch!`;
  }

  const finishOrder = [...state.finishOrder];
  const tempState: LudoGameState = { ...state, tokens };
  if (isColorFinished(tempState, mover.color) && !finishOrder.includes(mover.color)) {
    finishOrder.push(mover.color);
  }

  // Check victory conditions (Team Up vs Individual)
  let phase: LudoGameState['phase'] = 'roll';
  let winnerText: string | null = null;
  let winningTeam: LudoTeamId = null;

  const hasTeams = state.seats.some((s) => s.controller !== 'off' && s.team !== null);
  if (hasTeams) {
    for (const team of ['A', 'B'] as const) {
      const members = state.seats.filter((s) => s.controller !== 'off' && s.team === team);
      if (members.length > 0 && members.every((m) => isColorFinished(tempState, m.color))) {
        phase = 'gameover';
        winningTeam = team;
        winnerText = `Team ${team} (${members.map((m) => m.name).join(' + ')}) Wins!`;
        break;
      }
    }
  } else {
    const active = getActiveColors(state.seats);
    if (finishOrder.length >= 1 && active.length <= 2) {
      phase = 'gameover';
      const wSeat = state.seats.find((s) => s.color === finishOrder[0]);
      winnerText = `${wSeat?.name ?? LUDO_COLORS[finishOrder[0]].label} Wins!`;
    } else if (finishOrder.length >= active.length - 1 && finishOrder.length >= 1) {
      phase = 'gameover';
      const wSeat = state.seats.find((s) => s.color === finishOrder[0]);
      winnerText = `${wSeat?.name ?? LUDO_COLORS[finishOrder[0]].label} Wins!`;
    }
  }

  const getsExtraTurn = phase !== 'gameover' && (dice === 6 || captured || reachedHome);
  const nextTurn =
    phase === 'gameover'
      ? state.turnColor
      : getsExtraTurn
        ? state.turnColor
        : getNextTurnColor(tempState, state.turnColor);

  const nextState: LudoGameState = {
    ...state,
    tokens,
    finishOrder,
    turnColor: nextTurn,
    diceValue: null,
    consecutiveSixes: dice === 6 && getsExtraTurn ? state.consecutiveSixes : 0,
    phase,
    winnerText,
    winningTeam,
    lastEvent: winnerText ?? eventMsg ?? (dice === 6 ? 'Rolled 6 · Extra turn!' : null),
  };

  return {
    nextState,
    movedTokenId: mover.id,
    moverColor: mover.color,
    progressSteps,
    capturedTokenIds,
    reachedHome,
    enteredSafeZone,
    enteredHomeColumn,
    extraTurn: getsExtraTurn,
    winnerText,
  };
}

export function applyLudoMove(state: LudoGameState, tokenId: string): LudoGameState {
  return applyLudoMoveWithEvents(state, tokenId)?.nextState ?? state;
}

/** Strategic Ludo AI move selector with Easy / Medium / Hard difficulty tiers */
export function chooseBestLudoMove(
  state: LudoGameState,
  difficulty: LudoAiDifficulty = 'hard',
): string | null {
  if (state.phase !== 'move' || !state.diceValue) return null;
  const dice = state.diceValue;
  const legal = getLegalMoves(state, dice);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0].id;

  if (difficulty === 'easy') {
    return legal[Math.floor(Math.random() * legal.length)].id;
  }

  const moverSeat = state.seats.find((s) => s.color === legal[0].color);
  const moverTeam = moverSeat?.team ?? null;

  const isEnemy = (otherColor: LudoColor) => {
    if (otherColor === legal[0].color) return false;
    if (!moverTeam) return true;
    return state.seats.find((s) => s.color === otherColor)?.team !== moverTeam;
  };

  const countThreatsAtRing = (ringIdx: number) => {
    if (LUDO_SAFE_INDICES.has(ringIdx)) return 0;
    let threats = 0;
    for (const o of state.tokens) {
      if (!isEnemy(o.color) || o.progress < 1 || o.progress > 51) continue;
      const ori = getRingIndex(o.color, o.progress)!;
      const behind = (ringIdx - ori + 52) % 52;
      if (behind >= 1 && behind <= 6) threats += 1;
    }
    return threats;
  };

  let bestId = legal[0].id;
  let bestScore = -Infinity;

  for (const token of legal) {
    let score = 0;
    const nextProg = token.progress === 0 ? 1 : token.progress + dice;
    if (nextProg === LUDO_HOME_STEP) score += 620; // Always finish if possible!
    if (token.progress === 0) score += 210; // Bring pieces into play!
    if (nextProg >= 52 && token.progress < 52) score += 260; // Safe home stretch!

    // Escape current danger if an enemy is 1-6 steps behind
    if (token.progress >= 1 && token.progress <= 51) {
      const curRing = getRingIndex(token.color, token.progress)!;
      const curThreats = countThreatsAtRing(curRing);
      if (curThreats > 0) score += 170 + curThreats * 50;
    }

    if (nextProg >= 1 && nextProg <= 51) {
      const destRing = getRingIndex(token.color, nextProg)!;
      if (LUDO_SAFE_INDICES.has(destRing)) {
        score += 135;
      } else {
        // Capture bonus (huge priority!)
        const hitEnemies = state.tokens.filter(
          (o) => isEnemy(o.color) && getRingIndex(o.color, o.progress) === destRing,
        );
        if (hitEnemies.length === 1) score += 440;
        // Build safe blockade with own token
        const ownAtDest = state.tokens.some(
          (o) => o.id !== token.id && o.color === token.color && getRingIndex(o.color, o.progress) === destRing,
        );
        if (ownAtDest && state.rules.safeBlockades) score += 180;
        // Penalize stepping into enemy capture zone
        const destThreats = countThreatsAtRing(destRing);
        if (destThreats > 0 && !ownAtDest) score -= 115 * destThreats;
      }
    }

    score += nextProg * 1.9;
    if (score > bestScore) {
      bestScore = score;
      bestId = token.id;
    }
  }
  return bestId;
}
