/**
 * Pure deterministic engine for "Memory Match" (Match the Pair!)
 * All cards sit face-down on the table; flip two cards to find matching pairs.
 * Matching a pair keeps them revealed, scores +1, and grants an extra turn!
 * Supports big boards up to 48 cards (24 unique pairs).
 */

export type MemoryGridId = '4x4' | '6x4' | '6x6' | '8x6';
export type MemorySeat = 0 | 1;
export type MemoryMode = 'local' | 'bot';
export type MemoryDifficulty = 'easy' | 'medium' | 'hard';

export interface MemoryGridConfig {
  id: MemoryGridId;
  label: string;
  cols: number;
  rows: number;
  pairs: number;
  cards: number;
}

export const MEMORY_GRIDS: ReadonlyArray<MemoryGridConfig> = [
  { id: '4x4', label: '4×4', cols: 4, rows: 4, pairs: 8, cards: 16 },
  { id: '6x4', label: '6×4', cols: 4, rows: 6, pairs: 12, cards: 24 },
  { id: '6x6', label: '6×6', cols: 6, rows: 6, pairs: 18, cards: 36 },
  { id: '8x6', label: '8×6', cols: 6, rows: 8, pairs: 24, cards: 48 },
];

export interface MemorySymbolDef {
  pairId: number;
  glyph: string;
  accent: string;
}

/** 24 unmistakably distinct, colorful pair symbols for up to 48-card boards */
export const MEMORY_SYMBOLS: ReadonlyArray<MemorySymbolDef> = [
  { pairId: 0, glyph: '💖', accent: '#FB7185' },
  { pairId: 1, glyph: '🌟', accent: '#FACC15' },
  { pairId: 2, glyph: '🦋', accent: '#38BDF8' },
  { pairId: 3, glyph: '🍓', accent: '#F43F5E' },
  { pairId: 4, glyph: '🌙', accent: '#A78BFA' },
  { pairId: 5, glyph: '🍀', accent: '#4ADE80' },
  { pairId: 6, glyph: '🔥', accent: '#FB923C' },
  { pairId: 7, glyph: '💎', accent: '#22D3EE' },
  { pairId: 8, glyph: '🎵', accent: '#E879F9' },
  { pairId: 9, glyph: '🌸', accent: '#F472B6' },
  { pairId: 10, glyph: '👑', accent: '#FBBF24' },
  { pairId: 11, glyph: '🚀', accent: '#60A5FA' },
  { pairId: 12, glyph: '🍉', accent: '#34D399' },
  { pairId: 13, glyph: '⚡', accent: '#FDE047' },
  { pairId: 14, glyph: '🍩', accent: '#F9A8D4' },
  { pairId: 15, glyph: '🌈', accent: '#818CF8' },
  { pairId: 16, glyph: '🐼', accent: '#E2E8F0' },
  { pairId: 17, glyph: '🌹', accent: '#E11D48' },
  { pairId: 18, glyph: '🎯', accent: '#F87171' },
  { pairId: 19, glyph: '🍦', accent: '#FCD34D' },
  { pairId: 20, glyph: '🎈', accent: '#FB7185' },
  { pairId: 21, glyph: '🐬', accent: '#2DD4BF' },
  { pairId: 22, glyph: '🍒', accent: '#EF4444' },
  { pairId: 23, glyph: '☀️', accent: '#F59E0B' },
];

export interface MemoryCard {
  id: number;
  pairId: number;
  matchedBy: MemorySeat | null;
}

export interface MemoryGameState {
  gridId: MemoryGridId;
  cols: number;
  rows: number;
  mode: MemoryMode;
  difficulty: MemoryDifficulty;
  turn: MemorySeat;
  cards: MemoryCard[];
  /** Currently flipped card indices (0, 1, or 2 while checking mismatch) */
  flipped: number[];
  scores: [number, number];
  movesCount: number;
  phase: 'playing' | 'gameover';
  winner: MemorySeat | 'draw' | null;
  playerNames: [string, string];
  lastStatus: string;
  /** Bot memory map: card index -> pairId seen previously */
  known: Record<string, number>;
}

export function getMemoryGridConfig(gridId: MemoryGridId): MemoryGridConfig {
  return MEMORY_GRIDS.find((g) => g.id === gridId) ?? MEMORY_GRIDS[2];
}

export function createInitialCardMatchState(
  mode: MemoryMode = 'bot',
  difficulty: MemoryDifficulty = 'medium',
  names?: [string, string],
  gridId: MemoryGridId = '6x6',
): MemoryGameState {
  const cfg = getMemoryGridConfig(gridId);
  const cards: MemoryCard[] = [];
  for (let p = 0; p < cfg.pairs; p += 1) {
    cards.push({ id: p * 2, pairId: p, matchedBy: null });
    cards.push({ id: p * 2 + 1, pairId: p, matchedBy: null });
  }
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = cards[i];
    cards[i] = cards[j];
    cards[j] = tmp;
  }

  return {
    gridId: cfg.id,
    cols: cfg.cols,
    rows: cfg.rows,
    mode,
    difficulty,
    turn: 0,
    cards,
    flipped: [],
    scores: [0, 0],
    movesCount: 0,
    phase: 'playing',
    winner: null,
    playerNames: names ?? ['Anup', mode === 'bot' ? `Bot (${difficulty.toUpperCase()})` : 'Arya'],
    lastStatus: `Find all ${cfg.pairs} matching pairs!`,
    known: {},
  };
}

export function flipMemoryCard(
  state: MemoryGameState,
  seat: MemorySeat,
  cardIndex: number,
): MemoryGameState {
  if (state.phase !== 'playing' || state.turn !== seat) return state;
  if (state.flipped.length >= 2) return state;
  const card = state.cards[cardIndex];
  if (!card || card.matchedBy !== null) return state;
  if (state.flipped.includes(cardIndex)) return state;

  const known = { ...state.known, [String(cardIndex)]: card.pairId };
  const flipped = [...state.flipped, cardIndex];

  // First card of the turn
  if (flipped.length === 1) {
    return {
      ...state,
      flipped,
      known,
      movesCount: state.movesCount + 1,
      lastStatus: `${state.playerNames[seat]} flipped a card… pick its pair!`,
    };
  }

  // Second card — check immediate match
  const [firstIdx, secondIdx] = flipped;
  const first = state.cards[firstIdx];
  const second = state.cards[secondIdx];

  if (first.pairId === second.pairId) {
    const cards = state.cards.map((c, idx) =>
      idx === firstIdx || idx === secondIdx ? { ...c, matchedBy: seat } : c,
    );
    const scores: [number, number] = [state.scores[0], state.scores[1]];
    scores[seat] += 1;
    const totalPairs = cards.length / 2;
    const matchedTotal = scores[0] + scores[1];
    const done = matchedTotal >= totalPairs;
    const winner: MemorySeat | 'draw' | null = done
      ? scores[0] > scores[1]
        ? 0
        : scores[1] > scores[0]
          ? 1
          : 'draw'
      : null;

    return {
      ...state,
      cards,
      flipped: [],
      scores,
      known,
      movesCount: state.movesCount + 1,
      phase: done ? 'gameover' : 'playing',
      winner,
      turn: seat, // Matching pair earns an extra turn!
      lastStatus: done
        ? 'All pairs found!'
        : `MATCH! ${state.playerNames[seat]} +1 & extra turn!`,
    };
  }

  // Mismatch: keep both revealed until resolveMemoryMismatch runs
  return {
    ...state,
    flipped,
    known,
    movesCount: state.movesCount + 1,
    lastStatus: 'Not a match — remember where they are!',
  };
}

export function resolveMemoryMismatch(state: MemoryGameState): MemoryGameState {
  if (state.phase !== 'playing' || state.flipped.length !== 2) return state;
  const nextTurn: MemorySeat = state.turn === 0 ? 1 : 0;
  return {
    ...state,
    flipped: [],
    turn: nextTurn,
    lastStatus: `${state.playerNames[nextTurn]}'s turn to flip!`,
  };
}

export function chooseBotMemoryFlip(state: MemoryGameState): number | null {
  if (state.phase !== 'playing' || state.flipped.length >= 2) return null;

  const available: number[] = [];
  for (let i = 0; i < state.cards.length; i += 1) {
    if (state.cards[i].matchedBy === null && !state.flipped.includes(i)) {
      available.push(i);
    }
  }
  if (available.length === 0) return null;

  const recallChance =
    state.difficulty === 'hard' ? 0.92 : state.difficulty === 'medium' ? 0.58 : 0.22;

  // If 1 card already flipped, try to recall its mate
  if (state.flipped.length === 1 && Math.random() < recallChance) {
    const firstIdx = state.flipped[0];
    const targetPair = state.cards[firstIdx].pairId;
    for (const idx of available) {
      if (state.known[String(idx)] === targetPair) return idx;
    }
  }

  // On first flip, see if bot remembers any unmatched pair
  if (state.flipped.length === 0 && Math.random() < recallChance) {
    const seenByPair = new Map<number, number[]>();
    for (const idx of available) {
      const p = state.known[String(idx)];
      if (typeof p === 'number') {
        const list = seenByPair.get(p) ?? [];
        list.push(idx);
        if (list.length >= 2) return list[0];
        seenByPair.set(p, list);
      }
    }
  }

  // Otherwise prefer an unseen card so bot gathers fresh memory
  const unseen = available.filter((idx) => typeof state.known[String(idx)] !== 'number');
  const pool = unseen.length > 0 && state.difficulty !== 'easy' ? unseen : available;
  return pool[Math.floor(Math.random() * pool.length)];
}
