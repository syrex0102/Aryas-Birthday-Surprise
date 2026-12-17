// Pure game engines for Arya Games. No React Native imports so Node can test them.
// Batch 1: 16 playable games. Ludo, Carrom, Chess and the physics/sports games are next.

import type {
  BotDifficulty,
  EngineAction,
  EngineOptions,
  GameEngine,
  GameView,
  GameViewCell,
  PlayerSeat,
  Rng,
} from './types';
import { EXTRA_ENGINES } from './enginesExtra.ts';
import { REMAINING_ENGINES } from './enginesRemaining.ts';

// ---------- shared helpers ----------

const ACCURACY: Record<BotDifficulty, number> = { easy: 0.4, medium: 0.65, hard: 0.85, expert: 1 };
const BOT_MIN_MS: Record<BotDifficulty, [number, number]> = {
  easy: [800, 1300],
  medium: [600, 950],
  hard: [450, 750],
  expert: [300, 520],
};

function rndInt(rng: Rng, n: number): number {
  return Math.floor(rng() * n);
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rndInt(rng, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickSmart<T>(difficulty: BotDifficulty, rng: Rng, legal: T[], best: T[]): T | null {
  if (legal.length === 0) return null;
  const pool = best.length > 0 && rng() < ACCURACY[difficulty] ? best : legal;
  return pool[rndInt(rng, pool.length)];
}

function nextPlayer(players: PlayerSeat[], turn: number, skipIds: string[] = []): number {
  let t = (turn + 1) % players.length;
  for (let i = 0; i < players.length; i++) {
    if (!skipIds.includes(players[t].id)) return t;
    t = (t + 1) % players.length;
  }
  return turn;
}

interface BaseState {
  players: PlayerSeat[];
  turn: number;
  finished: boolean;
  winnerIds: string[];
}

function scoreRows(
  state: BaseState,
  values: Record<string, string> | ((p: PlayerSeat) => string),
): GameView['scores'] {
  return state.players.map((p, idx) => ({
    label: p.id,
    value: typeof values === 'function' ? values(p) : (values[p.id] ?? '0'),
    active: !state.finished && idx === state.turn,
    winner: state.finished && state.winnerIds.includes(p.id),
  }));
}

// ---------- 1. Tic-Tac-Toe ----------

interface TicTacToeState extends BaseState {
  board: (string | null)[];
}

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function ticWinner(board: (string | null)[]): { winner: string | null; line: number[] } {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a] as string, line };
    }
  }
  return { winner: null, line: [] };
}

const ticTacToe: GameEngine = {
  family: 'grid-line',
  createInitialState(players): TicTacToeState {
    return { players, turn: 0, finished: false, winnerIds: [], board: Array(9).fill(null) };
  },
  getCurrentPlayerId(state: any) {
    return state.finished ? null : state.players[state.turn]?.id ?? null;
  },
  applyAction(state: TicTacToeState, playerId, action) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const index = Number(action.index);
    if (!Number.isInteger(index) || index < 0 || index > 8) return { state, error: 'Bad square.' };
    if (state.board[index]) return { state, error: 'Square is taken.' };
    const board = [...state.board];
    board[index] = playerId;
    const { winner } = ticWinner(board);
    const finished = Boolean(winner) || board.every((c) => c !== null);
    return {
      state: {
        ...state,
        board,
        finished,
        winnerIds: winner ? [winner] : [],
        turn: finished ? state.turn : nextPlayer(state.players, state.turn),
      },
    };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const empty = state.board.map((c: string | null, i: number) => (c === null ? i : -1)).filter((i: number) => i >= 0);
    const legal = empty.map((i: number) => ({ index: i }));
    const me = playerId;
    const foe = state.players.find((p: PlayerSeat) => p.id !== playerId)?.id;
    const test = (idx: number) => {
      const b = [...state.board];
      b[idx] = me;
      return ticWinner(b).winner;
    };
    const wins = empty.filter((i: number) => test(i) === me);
    const blocks = empty.filter((i: number) => {
      if (!foe) return false;
      const b = [...state.board];
      b[i] = foe;
      return ticWinner(b).winner === foe;
    });
    const preferred = wins.length ? wins : blocks.length ? blocks : empty.includes(4) ? [4] : empty.filter((i: number) => i % 2 === 0);
    const best = preferred.map((i: number) => ({ index: i }));
    return pickSmart(difficulty, rng, legal, best);
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: TicTacToeState, viewerId): GameView {
    const { winner, line } = ticWinner(state.board);
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const cells: GameViewCell[] = state.board.map((mark, i) => {
      const ownerIdx = mark ? state.players.findIndex((p) => p.id === mark) : -1;
      const isWin = line.includes(i) && Boolean(winner);
      return {
        label: mark ? (ownerIdx === 0 ? '✕' : '◯') : '',
        tone: isWin ? 'win' : ownerIdx === 0 ? 'p0' : ownerIdx >= 0 ? 'p1' : 'muted',
        action: myTurn && !mark ? { index: i } : undefined,
        disabled: !myTurn || Boolean(mark),
      };
    });
    return {
      headline: state.finished
        ? winner
          ? `${state.players.find((p) => p.id === winner)?.name ?? 'Player'} wins!`
          : 'Draw!'
        : `${current?.name ?? ''}'s turn`,
      prompt: state.finished ? 'Tap Rematch to play again.' : 'Tap an empty square.',
      scores: scoreRows(state, (p) => (p.id === winner ? 'Winner' : 'Playing')),
      board: { cols: 3, cells },
    };
  },
};

// ---------- 3. Memory Match ----------

interface MemoryState extends BaseState {
  cards: { emoji: string; matchedBy: string | null }[];
  revealed: number[];
  seen: number[];
  scores: Record<string, number>;
}

const MEMORY_EMOJIS = ['🌸', '💖', '🌙', '⭐', '🎀', '🦋'];

const memoryMatch: GameEngine = {
  family: 'memory-pairs',
  createInitialState(players, options: EngineOptions): MemoryState {
    const deck = shuffle([...MEMORY_EMOJIS, ...MEMORY_EMOJIS], options.rng);
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      cards: deck.map((emoji) => ({ emoji, matchedBy: null })),
      revealed: [],
      seen: [],
      scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: MemoryState, playerId, action) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const index = Number(action.index);
    if (!Number.isInteger(index) || index < 0 || index >= state.cards.length) return { state, error: 'Bad card.' };
    // Clear a previous mismatch reveal when the next card is tapped.
    let revealed = state.revealed.length >= 2 ? [] : [...state.revealed];
    if (state.cards[index].matchedBy || revealed.includes(index)) return { state, error: 'Card is already open.' };
    revealed.push(index);
    const seen = state.seen.includes(index) ? state.seen : [...state.seen, index];
    const cards = state.cards.map((c) => ({ ...c }));
    let turn = state.turn;
    const scores = { ...state.scores };
    if (revealed.length === 2) {
      const [a, b] = revealed;
      if (cards[a].emoji === cards[b].emoji) {
        cards[a].matchedBy = playerId;
        cards[b].matchedBy = playerId;
        scores[playerId] = (scores[playerId] ?? 0) + 1;
        revealed = [];
      } else {
        turn = nextPlayer(state.players, state.turn);
      }
    }
    const finished = cards.every((c) => c.matchedBy !== null);
    let winnerIds: string[] = [];
    if (finished) {
      const best = Math.max(...state.players.map((p) => scores[p.id] ?? 0));
      const leaders = state.players.filter((p) => (scores[p.id] ?? 0) === best);
      winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
    }
    return { state: { ...state, cards, revealed, seen, turn, scores, finished, winnerIds } };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const cards: MemoryState['cards'] = state.cards;
    const revealed: number[] = state.revealed;
    const open = revealed.length >= 2 ? [] : revealed;
    const knownPair = (() => {
      const seen = state.seen as number[];
      const byEmoji = new Map<string, number[]>();
      seen.forEach((idx) => {
        if (cards[idx].matchedBy) return;
        const list = byEmoji.get(cards[idx].emoji) ?? [];
        list.push(idx);
        byEmoji.set(cards[idx].emoji, list);
      });
      for (const list of byEmoji.values()) {
        if (list.length >= 2) return list[0];
      }
      return -1;
    })();
    const smart = rng() < ACCURACY[difficulty];
    let pick = -1;
    if (open.length === 1) {
      const first = open[0];
      const matchIdx = cards.findIndex((c, i) => !c.matchedBy && i !== first && c.emoji === cards[first].emoji);
      if (smart && matchIdx >= 0) pick = matchIdx;
      else {
        const hidden = cards.map((c, i) => (!c.matchedBy && !open.includes(i) ? i : -1)).filter((i) => i >= 0);
        if (smart) {
          const firstUnmatched = cards.findIndex((c, i) => !c.matchedBy && c.emoji === cards[first].emoji && i !== first);
          pick = firstUnmatched >= 0 ? firstUnmatched : hidden[rndInt(rng, hidden.length)];
          // Do not pick a known different emoji when a hidden card is available.
          const hiddenFresh = hidden.filter((i) => !(state.seen as number[]).includes(i));
          if (hiddenFresh.length > 0 && cards[firstUnmatched]?.emoji !== cards[first].emoji) {
            pick = hiddenFresh[rndInt(rng, hiddenFresh.length)];
          }
        } else {
          pick = hidden[rndInt(rng, hidden.length)];
        }
      }
    } else if (smart && knownPair >= 0) {
      pick = knownPair;
    } else {
      const hidden = cards.map((c, i) => (!c.matchedBy && !open.includes(i) ? i : -1)).filter((i) => i >= 0);
      pick = hidden[rndInt(rng, hidden.length)];
    }
    return pick >= 0 ? { index: pick } : null;
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: MemoryState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const cells: GameViewCell[] = state.cards.map((card, i) => {
      const open = card.matchedBy !== null || state.revealed.includes(i);
      const ownerIdx = card.matchedBy ? state.players.findIndex((p) => p.id === card.matchedBy) : -1;
      return {
        label: open ? card.emoji : '❔',
        tone: ownerIdx === 0 ? 'p0' : ownerIdx === 1 ? 'p1' : open ? 'accent' : 'hidden',
        action: myTurn && !open ? { index: i } : undefined,
        disabled: !myTurn || open,
      };
    });
    return {
      headline: state.finished ? 'All pairs found!' : `${current?.name ?? ''}'s turn`,
      prompt: state.finished ? 'Tap Rematch to play again.' : 'Flip two cards to find a pair.',
      scores: scoreRows(state, (p) => `${state.scores[p.id] ?? 0} pairs`),
      board: { cols: 4, cells },
    };
  },
};

// ---------- 4. Jigsaw Duel ----------

interface JigsawState extends BaseState {
  boards: Record<string, number[]>;
  selected: { playerId: string; index: number } | null;
}

const JIGSAW_TARGET = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function scrambleBoard(rng: Rng): number[] {
  let arr = [...JIGSAW_TARGET];
  for (let tries = 0; tries < 20; tries++) {
    arr = shuffle(JIGSAW_TARGET, rng);
    if (arr.some((v, i) => v !== i + 1)) return arr;
  }
  return [2, 1, 3, 4, 5, 6, 7, 8, 9];
}

const jigsawDuel: GameEngine = {
  family: 'tile-swap',
  createInitialState(players, options): JigsawState {
    const boards: Record<string, number[]> = {};
    players.forEach((p) => {
      boards[p.id] = scrambleBoard(options.rng);
    });
    return { players, turn: 0, finished: false, winnerIds: [], boards, selected: null };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: JigsawState, playerId, action) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const index = Number(action.index);
    const board = state.boards[playerId];
    if (!board || !Number.isInteger(index) || index < 0 || index > 8) return { state, error: 'Bad tile.' };
    if (!state.selected) {
      return { state: { ...state, selected: { playerId, index } } };
    }
    if (state.selected.index === index) {
      return { state: { ...state, selected: null } };
    }
    const next = [...board];
    const a = state.selected.index;
    [next[a], next[index]] = [next[index], next[a]];
    const solved = next.every((v, i) => v === JIGSAW_TARGET[i]);
    return {
      state: {
        ...state,
        boards: { ...state.boards, [playerId]: next },
        selected: null,
        finished: solved,
        winnerIds: solved ? [playerId] : [],
        turn: solved ? state.turn : nextPlayer(state.players, state.turn),
      },
    };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const board: number[] = state.boards[playerId];
    if (!board) return null;
    if (rng() > ACCURACY[difficulty] && difficulty === 'easy') {
      const bad = board.map((v, i) => (v !== i + 1 ? i : -1)).filter((i) => i >= 0);
      return bad.length >= 2 ? { index: bad[rndInt(rng, bad.length)] } : null;
    }
    if (state.selected && state.selected.playerId === playerId) {
      const from = state.selected.index;
      const wantIndex = board[from] - 1;
      if (wantIndex >= 0 && wantIndex !== from && board[wantIndex] !== wantIndex + 1) return { index: wantIndex };
      const misplaced = board.map((v, i) => (v !== i + 1 && i !== from ? i : -1)).filter((i) => i >= 0);
      return misplaced.length ? { index: misplaced[0] } : { index: from };
    }
    const misplaced = board.map((v, i) => (v !== i + 1 ? i : -1)).filter((i) => i >= 0);
    if (misplaced.length === 0) return null;
    // Prefer a tile that is not already in the slot that needs its value.
    const good = misplaced.filter((i) => board[board[i] - 1] !== board[i]);
    const options = good.length ? good : misplaced;
    return { index: options[rndInt(rng, options.length)] };
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: JigsawState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const boardPlayerId = myTurn ? viewerId : (current?.id ?? viewerId);
    const board = state.boards[boardPlayerId] ?? JIGSAW_TARGET;
    const cells: GameViewCell[] = board.map((value, i) => ({
      label: value === 9 ? '' : String(value),
      tone: state.selected?.playerId === boardPlayerId && state.selected.index === i
        ? 'accent'
        : value === i + 1
          ? 'p0'
          : 'muted',
      action: myTurn ? { index: i } : undefined,
      disabled: !myTurn,
    }));
    return {
      headline: state.finished ? `${state.players.find((p) => p.id === state.winnerIds[0])?.name ?? 'Player'} solved the puzzle!` : `${current?.name ?? ''}'s turn`,
      prompt: state.finished
        ? 'Tap Rematch to play again.'
        : state.selected
          ? 'Tap a second tile to swap.'
          : 'Tap two tiles to swap them. Match 1 to 8; the empty tile is 9th.',
      scores: scoreRows(state, (p) => {
        const b = state.boards[p.id] ?? [];
        const fixed = b.filter((v, i) => v === i + 1).length;
        return `${fixed}/9 tiles in place`;
      }),
      board: { cols: 3, cells },
    };
  },
};

// ---------- 6. Triple / Number Puzzle (merge tiles) ----------

interface MergeState extends BaseState {
  board: number[];
  scores: Record<string, number>;
}

function slideLine(line: number[]): { line: number[]; gained: number; moved: boolean } {
  const vals = line.filter((v) => v !== 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < vals.length; i++) {
    if (vals[i] === vals[i + 1]) {
      const merged = vals[i] * 2;
      out.push(merged);
      gained += merged;
      i++;
    } else {
      out.push(vals[i]);
    }
  }
  while (out.length < line.length) out.push(0);
  const moved = out.some((v, i) => v !== line[i]);
  return { line: out, gained, moved };
}

function mergeMove(board: number[], dir: 'left' | 'right' | 'up' | 'down'): { board: number[]; gained: number; moved: boolean } {
  const next = [...board];
  let gained = 0;
  let moved = false;
  for (let i = 0; i < 4; i++) {
    const idxs = dir === 'left' || dir === 'right'
      ? [i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 3]
      : [i, i + 4, i + 8, i + 12];
    const ordered = dir === 'left' || dir === 'up' ? idxs : [...idxs].reverse();
    const res = slideLine(ordered.map((k) => next[k]));
    if (res.moved) moved = true;
    gained += res.gained;
    const placed = dir === 'left' || dir === 'up' ? res.line : [...res.line].reverse();
    ordered.forEach((k, pos) => {
      next[k] = placed[pos];
    });
  }
  return { board: next, gained, moved };
}

function addRandomTile(board: number[], rng: Rng): number[] {
  const empty = board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  if (empty.length === 0) return board;
  const next = [...board];
  next[empty[rndInt(rng, empty.length)]] = rng() < 0.85 ? 2 : 4;
  return next;
}

function mergeHasMove(board: number[]): boolean {
  if (board.some((v) => v === 0)) return true;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const v = board[i * 4 + j];
      if (j < 3 && board[i * 4 + j + 1] === v) return true;
      if (i < 3 && board[(i + 1) * 4 + j] === v) return true;
    }
  }
  return false;
}

const DIRS = ['left', 'right', 'up', 'down'] as const;

const numberMerge: GameEngine = {
  family: 'tile-merge',
  createInitialState(players, options): MergeState {
    let board = Array(16).fill(0);
    board = addRandomTile(addRandomTile(board, options.rng), options.rng);
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      board,
      scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: MergeState, playerId, action, rng) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const dir = action.dir as 'left' | 'right' | 'up' | 'down';
    if (!DIRS.includes(dir)) return { state, error: 'Bad direction.' };
    const res = mergeMove(state.board, dir);
    if (!res.moved) return { state, error: 'Tiles cannot move that way.' };
    const board = addRandomTile(res.board, rng);
    const scores = { ...state.scores, [playerId]: (state.scores[playerId] ?? 0) + res.gained };
    const finished = !mergeHasMove(board);
    let winnerIds: string[] = [];
    if (finished) {
      const best = Math.max(...state.players.map((p) => scores[p.id] ?? 0));
      const leaders = state.players.filter((p) => (scores[p.id] ?? 0) === best);
      winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
    }
    return {
      state: { ...state, board, scores, finished, winnerIds, turn: finished ? state.turn : nextPlayer(state.players, state.turn) },
    };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const legal = DIRS.filter((d) => mergeMove(state.board, d).moved).map((d) => ({ dir: d }));
    const scored = legal.map((a) => {
      const res = mergeMove(state.board, a.dir as 'left' | 'right' | 'up' | 'down');
      const empties = res.board.filter((v) => v === 0).length;
      return { a, value: res.gained + empties * 3 };
    });
    const maxVal = Math.max(...scored.map((s) => s.value));
    const best = scored.filter((s) => s.value === maxVal).map((s) => s.a);
    return pickSmart(difficulty, rng, legal, best);
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: MergeState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const cells: GameViewCell[] = state.board.map((v) => ({
      label: v === 0 ? '' : String(v),
      tone: v >= 128 ? 'p1' : v >= 32 ? 'accent' : v === 0 ? 'hidden' : 'muted',
    }));
    return {
      headline: state.finished ? 'Board full — match over' : `${current?.name ?? ''}'s turn`,
      prompt: state.finished ? 'Highest score wins. Tap Rematch to play again.' : 'Choose a direction to slide and merge equal tiles.',
      scores: scoreRows(state, (p) => `${state.scores[p.id] ?? 0} pts`),
      board: { cols: 4, cells },
      buttons: DIRS.map((d) => ({
        label: d === 'left' ? '← Left' : d === 'right' ? 'Right →' : d === 'up' ? '↑ Up' : '↓ Down',
        action: { dir: d },
        disabled: !myTurn || !mergeMove(state.board, d).moved,
      })),
    };
  },
};

// ---------- 7. Farkle / Dice Challenge ----------

interface FarkleState extends BaseState {
  scores: Record<string, number>;
  turnTotal: number;
  dice: number[];
  message: string;
  difficulty: BotDifficulty;
}

export function farkleRollScore(dice: number[]): number {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  dice.forEach((d) => { if (d >= 1 && d <= 6) counts[d]++; });
  let score = 0;
  for (let face = 1; face <= 6; face++) {
    let rest = counts[face];
    if (rest >= 3) {
      score += face === 1 ? 1000 : face * 100;
      rest -= 3;
    }
    if (face === 1) score += rest * 100;
    if (face === 5) score += rest * 50;
  }
  return score;
}

const FARKLE_TARGET = 2000;
const FARKLE_BANK_AT: Record<BotDifficulty, number> = { easy: 250, medium: 400, hard: 550, expert: 700 };

const farkleDice: GameEngine = {
  family: 'dice-push-luck',
  createInitialState(players, options): FarkleState {
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      scores: Object.fromEntries(players.map((p) => [p.id, 0])),
      turnTotal: 0,
      dice: [],
      message: 'Roll the dice to start your turn.',
      difficulty: options.difficulty,
    };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: FarkleState, playerId, action, rng) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    if (action.type === 'roll') {
      const dice = [1, 2, 3, 4, 5].map(() => rndInt(rng, 6) + 1);
      const gained = farkleRollScore(dice);
      if (gained === 0) {
        return {
          state: {
            ...state,
            dice,
            turnTotal: 0,
            turn: nextPlayer(state.players, state.turn),
            message: 'Bust! No scoring dice. Turn total lost.',
          },
        };
      }
      return {
        state: { ...state, dice, turnTotal: state.turnTotal + gained, message: `Roll scored ${gained}. Bank it or roll again.` },
      };
    }
    if (action.type === 'bank') {
      if (state.turnTotal <= 0) return { state, error: 'Roll before you bank.' };
      const scores = { ...state.scores, [playerId]: (state.scores[playerId] ?? 0) + state.turnTotal };
      const reached = scores[playerId] >= FARKLE_TARGET;
      return {
        state: {
          ...state,
          scores,
          turnTotal: 0,
          dice: [],
          finished: reached,
          winnerIds: reached ? [playerId] : [],
          turn: reached ? state.turn : nextPlayer(state.players, state.turn),
          message: reached ? `${current.name} reached ${FARKLE_TARGET}!` : `Banked ${state.turnTotal} points.`,
        },
      };
    }
    return { state, error: 'Unknown action.' };
  },
  botAction(state: any) {
    if (state.dice.length === 0) return { type: 'roll' };
    return state.turnTotal >= FARKLE_BANK_AT[(state.difficulty as BotDifficulty) ?? 'medium']
      ? { type: 'bank' }
      : { type: 'roll' };
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: FarkleState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const diceCells: GameViewCell[] = [0, 1, 2, 3, 4].map((i) => ({
      label: state.dice[i] ? String(state.dice[i]) : '🎲',
      tone: state.dice[i] ? 'accent' : 'hidden',
    }));
    const gained = state.dice.length ? farkleRollScore(state.dice) : 0;
    return {
      headline: state.finished
        ? `${state.players.find((p) => p.id === state.winnerIds[0])?.name ?? 'Player'} wins!`
        : `${current?.name ?? ''}'s turn`,
      prompt: state.message,
      scores: scoreRows(state, (p) => `${state.scores[p.id] ?? 0} pts`),
      board: { cols: 5, cells: diceCells },
      info: state.dice.length && gained > 0
        ? `Scoring dice: +${gained} · Turn total: ${state.turnTotal} / ${FARKLE_TARGET}`
        : `Turn total: ${state.turnTotal} / ${FARKLE_TARGET}`,
      buttons: [
        {
          label: state.dice.length > 0 ? 'Roll Again' : 'Roll Dice',
          action: { type: 'roll' },
          disabled: !myTurn || state.turnTotal >= FARKLE_TARGET,
        },
        { label: `Bank ${state.turnTotal}`, action: { type: 'bank' }, kind: 'secondary', disabled: !myTurn || state.turnTotal <= 0 },
      ],
    };
  },
};

// ---------- 8 & 9. Dice board races: Oops and Snakes Duel ----------

interface BoardRaceConfig {
  id: string;
  length: number;
  jumps: Record<number, number>;
  sixBonus: boolean;
}

interface RaceState extends BaseState {
  positions: Record<string, number>;
  lastRoll: number;
  message: string;
}

function makeBoardRaceEngine(config: BoardRaceConfig): GameEngine {
  return {
    family: 'dice-board-race',
    createInitialState(players): RaceState {
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        positions: Object.fromEntries(players.map((p) => [p.id, 0])),
        lastRoll: 0,
        message: 'Roll the dice to move.',
      };
    },
    getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
    applyAction(state: RaceState, playerId, action, rng) {
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      if (action.type !== 'roll') return { state, error: 'Unknown action.' };
      const roll = rndInt(rng, 6) + 1;
      let pos = Math.min(config.length, (state.positions[playerId] ?? 0) + roll);
      const jumped = config.jumps[pos];
      let note = `${current.name} rolled ${roll}.`;
      if (jumped !== undefined) {
        pos = jumped;
        note += pos > pos - roll ? ` Climb to ${pos}!` : ` Oops! Slide to ${pos}.`;
      }
      const positions = { ...state.positions, [playerId]: pos };
      const finished = pos >= config.length;
      const bonus = config.sixBonus && roll === 6 && !finished;
      return {
        state: {
          ...state,
          positions,
          lastRoll: roll,
          finished,
          winnerIds: finished ? [playerId] : [],
          turn: finished || bonus ? state.turn : nextPlayer(state.players, state.turn),
          message: finished ? `${current.name} reached the finish!` : bonus ? `${note} Rolled a 6 — roll again!` : note,
        },
      };
    },
    botAction() { return { type: 'roll' }; },
    isFinished(state: any) { return state.finished; },
    getWinners(state: any) { return state.winnerIds; },
    getView(state: RaceState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      return {
        headline: state.finished
          ? `${state.players.find((p) => p.id === state.winnerIds[0])?.name ?? 'Player'} wins!`
          : `${current?.name ?? ''}'s turn`,
        prompt: state.message,
        scores: scoreRows(state, (p) => `Square ${state.positions[p.id] ?? 0} / ${config.length}`),
        info: state.lastRoll ? `Last roll: ${state.lastRoll}${state.lastRoll === 6 && config.sixBonus ? ' (extra turn)' : ''}` : 'Tap Roll Dice.',
        board: {
          cols: 6,
          cells: Array.from({ length: config.length }, (_, i) => {
            const markers = state.players
              .filter((p) => (state.positions[p.id] ?? 0) === i)
              .map((p) => (p.id === 'p0' ? '🔴' : p.id === 'p1' ? '🟢' : '🟡'))
              .join('');
            let tone = 'hidden';
            if (config.jumps[i] !== undefined) tone = config.jumps[i]! > i ? 'win' : 'p1';
            if (markers) tone = 'accent';
            return { label: markers || (i + 1).toString(), tone: tone as any, disabled: true };
          }),
        },
        buttons: [{ label: state.lastRoll ? `Rolled ${'⚀⚁⚂⚃⚄⚅'[state.lastRoll - 1]}` : 'Roll Dice 🎲', action: { type: 'roll' }, disabled: !myTurn }],
      };
    },
  };
}

const oopsRace = makeBoardRaceEngine({
  id: 'oops-board-race',
  length: 24,
  jumps: { 6: 2, 11: 5, 17: 10, 21: 15, 4: 8, 13: 18 },
  sixBonus: false,
});

const snakesDuel = makeBoardRaceEngine({
  id: 'snakes-duel',
  length: 30,
  jumps: { 14: 6, 20: 11, 26: 18, 3: 9, 10: 17, 22: 27 },
  sixBonus: true,
});

// ---------- 11. Paint Fight ----------

interface PaintState extends BaseState {
  cells: (string | null)[];
}

function teamKey(state: PaintState, playerId: string): number {
  const idx = state.players.findIndex((p) => p.id === playerId);
  const p = state.players[idx];
  return p?.team ?? idx;
}

function paintLegal(state: PaintState, playerId: string): number[] {
  const team = teamKey(state, playerId);
  const own: string[] = [];
  state.players.forEach((p, idx) => {
    if ((p.team ?? idx) === team) own.push(p.id);
  });
  const empties = state.cells.map((c, i) => (c === null ? i : -1)).filter((i) => i >= 0);
  if (empties.length === 0) return [];
  const hasOwn = state.cells.some((c) => c !== null && own.includes(c));
  if (!hasOwn) return empties;
  return empties.filter((i) => {
    const r = Math.floor(i / 5);
    const c = i % 5;
    const neighbours = [
      r > 0 ? i - 5 : -1,
      r < 4 ? i + 5 : -1,
      c > 0 ? i - 1 : -1,
      c < 4 ? i + 1 : -1,
    ];
    return neighbours.some((n) => n >= 0 && state.cells[n] !== null && own.includes(state.cells[n] as string));
  });
}

const paintFight: GameEngine = {
  family: 'territory',
  createInitialState(players): PaintState {
    return { players, turn: 0, finished: false, winnerIds: [], cells: Array(25).fill(null) };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: PaintState, playerId, action) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const index = Number(action.index);
    if (!paintLegal(state, playerId).includes(index)) return { state, error: 'Pick an empty square next to your paint.' };
    const cells = [...state.cells];
    cells[index] = playerId;
    const finished = cells.every((c) => c !== null);
    let winnerIds: string[] = [];
    if (finished) {
      const counts = new Map<number, number>();
      state.players.forEach((p, idx) => {
        const key = p.team ?? idx;
        counts.set(key, 0);
      });
      cells.forEach((c) => {
        if (c) {
          const key = teamKey(state, c);
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      });
      const best = Math.max(...counts.values());
      const winningTeams = [...counts.entries()].filter(([, v]) => v === best).map(([k]) => k);
      if (winningTeams.length === 1) {
        winnerIds = state.players.filter((p, idx) => (p.team ?? idx) === winningTeams[0]).map((p) => p.id);
      }
    }
    // Skip players who have no legal square left.
    let turn = state.turn;
    if (!finished) {
      turn = nextPlayer(state.players, state.turn);
      for (let i = 0; i < state.players.length; i++) {
        if (state.players[turn].id === playerId) turn = nextPlayer(state.players, state.turn);
        if (paintLegal({ ...state, cells }, state.players[turn].id).length > 0) break;
        turn = nextPlayer(state.players, turn);
      }
    }
    return { state: { ...state, cells, finished, winnerIds, turn }, error: undefined };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const legal = paintLegal(state, playerId).map((index) => ({ index }));
    if (legal.length === 0) return null;
    const scored = legal.map((a) => {
      const r = Math.floor(a.index / 5);
      const c = a.index % 5;
      const neighbours = [r > 0 ? a.index - 5 : -1, r < 4 ? a.index + 5 : -1, c > 0 ? a.index - 1 : -1, c < 4 ? a.index + 1 : -1]
        .filter((n) => n >= 0 && state.cells[n] !== null);
      const mine = teamKey(state, playerId);
      let value = 0;
      neighbours.forEach((n) => {
        const owner = state.cells[n] as string;
        const k = teamKey(state, owner);
        value += k === mine ? -1 : 4;
      });
      return { a, value };
    });
    const maxVal = Math.max(...scored.map((s) => s.value));
    const best = scored.filter((s) => s.value === maxVal).map((s) => s.a);
    return pickSmart(difficulty, rng, legal, best);
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: PaintState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const legal = myTurn ? paintLegal(state, viewerId) : [];
    const cells: GameViewCell[] = state.cells.map((owner, i) => {
      const idx = owner ? state.players.findIndex((p) => p.id === owner) : -1;
      return {
        label: owner ? '●' : '',
        tone: idx >= 0 && idx < 4 ? (`p${idx}` as 'p0') : 'hidden',
        action: legal.includes(i) ? { index: i } : undefined,
        disabled: !legal.includes(i),
      };
    });
    const counts = new Map<number, number>();
    state.cells.forEach((c) => {
      if (c) counts.set(teamKey(state, c), (counts.get(teamKey(state, c)) ?? 0) + 1);
    });
    return {
      headline: state.finished ? 'Board full!' : `${current?.name ?? ''}'s turn`,
      prompt: state.finished ? 'Most painted squares wins. Tap Rematch to play again.' : 'Tap an empty square next to your paint.',
      scores: scoreRows(state, (p) => `${counts.get(teamKey(state, p.id)) ?? 0} squares`),
      board: { cols: 5, cells },
    };
  },
};

// ---------- 12 & 13. Reaction games: Whack-a-Mole and Reflex Race ----------

interface ReactionState extends BaseState {
  target: number;
  holes: number;
  turnsByPlayer: Record<string, number>;
  maxTurns: number;
  hits: Record<string, number>;
  misses: Record<string, number>;
  totalMs: Record<string, number>;
  answered: number;
  message: string;
}

function makeReactionEngine(config: { family: string; holes: number; maxTurns: number; mode: 'whack' | 'reflex' | 'odd' }): GameEngine {
  const botTime = (difficulty: BotDifficulty, rng: Rng): number => {
    const [lo, hi] = BOT_MIN_MS[difficulty];
    return Math.round(lo + rng() * (hi - lo));
  };
  return {
    family: config.family,
    createInitialState(players, options): ReactionState {
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        target: rndInt(options.rng, config.holes),
        holes: config.holes,
        turnsByPlayer: Object.fromEntries(players.map((p) => [p.id, 0])),
        maxTurns: config.maxTurns,
        hits: Object.fromEntries(players.map((p) => [p.id, 0])),
        misses: Object.fromEntries(players.map((p) => [p.id, 0])),
        totalMs: Object.fromEntries(players.map((p) => [p.id, 0])),
        answered: 0,
        message:
          config.mode === 'whack'
            ? 'Tap the mole hole!'
            : config.mode === 'odd'
              ? 'Tap the odd one out!'
              : 'Tap the lit cell as fast as you can!',
      };
    },
    getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
    applyAction(state: ReactionState, playerId, action, rng) {
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      const index = Number(action.index);
      if (!Number.isInteger(index) || index < 0 || index >= state.holes) return { state, error: 'Bad cell.' };
      const rawMs = Number(action.reactionMs);
      const ms = Number.isFinite(rawMs) ? Math.max(120, Math.min(60000, Math.round(rawMs))) : 60000;
      const correct = index === state.target;
      const hits = { ...state.hits };
      const misses = { ...state.misses };
      const totalMs = { ...state.totalMs };
      let message = '';
      if (config.mode === 'whack') {
        if (correct) { hits[playerId]++; message = 'Hit! +1'; }
        else { misses[playerId]++; message = 'Miss!'; }
      } else if (correct) {
        totalMs[playerId] += ms;
        message = `${ms} ms`;
      } else {
        totalMs[playerId] += 800;
        message = 'Wrong cell! +800 ms penalty';
      }
      const turnsByPlayer = { ...state.turnsByPlayer, [playerId]: (state.turnsByPlayer[playerId] ?? 0) + 1 };
      const allDone = state.players.every((p) => (turnsByPlayer[p.id] ?? 0) >= state.maxTurns);
      let winnerIds: string[] = [];
      if (allDone) {
        if (config.mode === 'whack') {
          const best = Math.max(...state.players.map((p) => hits[p.id] ?? 0));
          const leaders = state.players.filter((p) => (hits[p.id] ?? 0) === best);
          if (leaders.length === 1) winnerIds = [leaders[0].id];
          else {
            const bestMiss = Math.min(...leaders.map((p) => misses[p.id] ?? 0));
            const clean = leaders.filter((p) => (misses[p.id] ?? 0) === bestMiss);
            winnerIds = clean.length === 1 ? [clean[0].id] : [];
          }
        } else {
          const best = Math.min(...state.players.map((p) => totalMs[p.id] ?? 0));
          const leaders = state.players.filter((p) => (totalMs[p.id] ?? 0) === best);
          winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
        }
      }
      let target = state.target;
      if (!allDone) {
        const choices = Array.from({ length: config.holes }, (_, i) => i).filter((i) => i !== state.target);
        target = choices[rndInt(rng, choices.length)];
      }
      return {
        state: {
          ...state,
          hits,
          misses,
          totalMs,
          turnsByPlayer,
          answered: state.answered + 1,
          finished: allDone,
          winnerIds,
          target,
          turn: allDone ? state.turn : nextPlayer(state.players, state.turn),
          message: allDone ? 'Challenge complete!' : message,
        },
      };
    },
    botAction(state: any, playerId, difficulty, rng) {
      const target = state.target as number;
      const correct = rng() < ACCURACY[difficulty];
      let index = target;
      if (!correct) {
        const wrong = Array.from({ length: state.holes }, (_, i) => i).filter((i) => i !== target);
        index = wrong[rndInt(rng, wrong.length)];
      }
      return { index, reactionMs: correct ? botTime(difficulty, rng) : botTime(difficulty, rng) + 150 };
    },
    isFinished(state: any) { return state.finished; },
    getWinners(state: any) { return state.winnerIds; },
    getView(state: ReactionState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      const cells: GameViewCell[] = Array.from({ length: state.holes }, (_, i) => {
        const isTarget = i === state.target;
        const label =
          config.mode === 'whack'
            ? isTarget ? '🐹' : ''
            : config.mode === 'odd'
              ? isTarget ? '🌙' : '☀️'
              : isTarget ? '⚡' : '';
        return {
          label,
          tone: isTarget ? 'accent' : config.mode === 'odd' ? 'muted' : 'hidden',
          action: myTurn ? { index: i, reactionMs: 0 } : undefined,
          disabled: !myTurn,
        };
      });
      const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
      return {
        headline: state.finished
          ? winnerName ? `${winnerName} wins!` : 'Draw!'
          : `${current?.name ?? ''}'s turn`,
        prompt: state.finished
          ? 'Tap Rematch to play again.'
          : config.mode === 'whack'
            ? state.message
            : config.mode === 'odd'
              ? 'Tap the odd one out as fast as you can!'
              : 'Tap the lit cell as fast as you can!',
        scores: scoreRows(state, (p) =>
          config.mode === 'whack'
            ? `${state.hits[p.id] ?? 0} hits · ${state.misses[p.id] ?? 0} miss`
            : `${state.totalMs[p.id] ?? 0} ms`,
        ),
        board: { cols: 3, cells },
        info: `${state.turnsByPlayer[state.players[state.turn]?.id] ?? 0}/${state.maxTurns} turns taken`,
      };
    },
  };
}

const whackAMole = makeReactionEngine({ family: 'reaction-whack', holes: 9, maxTurns: 5, mode: 'whack' });
const reflexRace = makeReactionEngine({ family: 'reaction-reflex', holes: 6, maxTurns: 4, mode: 'reflex' });
const spinnerMini = makeReactionEngine({ family: 'reaction-odd-one-out', holes: 4, maxTurns: 3, mode: 'reflex' });

// ---------- 28, 29, 30, 31, 33. Quiz games ----------

interface Question {
  prompt: string;
  sub?: string;
  options: string[];
  answer: string;
}

interface QuizState extends BaseState {
  scores: Record<string, number>;
  target: number;
  question: Question;
  message: string;
}

function makeOptions(answer: string, pool: string[], rng: Rng): string[] {
  const wrong = shuffle(pool.filter((x) => x !== answer), rng).slice(0, 3);
  return shuffle([answer, ...wrong], rng);
}

function mathQuestion(rng: Rng, difficulty: BotDifficulty): Question {
  const level = { easy: 0, medium: 1, hard: 2, expert: 3 }[difficulty];
  let a: number;
  let b: number;
  let op: string;
  let answer: number;
  if (level === 0) {
    a = rndInt(rng, 15) + 1; b = rndInt(rng, 10) + 1;
    op = rng() < 0.5 ? '+' : '−';
    answer = op === '+' ? a + b : a - b;
  } else if (level === 1) {
    a = rndInt(rng, 12) + 2; b = rndInt(rng, 9) + 2;
    op = rng() < 0.5 ? '×' : '+';
    answer = op === '×' ? a * b : a + b;
  } else if (level === 2) {
    a = rndInt(rng, 9) + 3; b = rndInt(rng, 8) + 2;
    op = rng() < 0.5 ? '×' : '÷';
    if (op === '÷') { answer = b; a = b * (rndInt(rng, 8) + 2); } else answer = a * b;
  } else {
    a = rndInt(rng, 12) + 5; b = rndInt(rng, 9) + 3; const c = rndInt(rng, 9) + 1;
    answer = a * b + c;
    op = '× +';
  }
  const prompt = op === '× +' ? `${a} × ${b} + ${(answer - a * b)} = ?` : `${a} ${op} ${b} = ?`;
  const pool: string[] = [];
  for (const delta of [-3, -2, -1, 1, 2, 3, 10]) {
    const v = answer + delta;
    if (v >= 0 && !pool.includes(String(v))) pool.push(String(v));
  }
  return { prompt, options: shuffle([String(answer), ...pool.slice(0, 3)], rng), answer: String(answer) };
}

const ANIMALS: { emoji: string; clue: string; answer: string }[] = [
  { emoji: '🦁', clue: 'I am the roaring king of the jungle.', answer: 'Lion' },
  { emoji: '🐘', clue: 'I am huge and grey with a long trunk.', answer: 'Elephant' },
  { emoji: '🐬', clue: 'I swim, jump out of the water and love the sea.', answer: 'Dolphin' },
  { emoji: '🦉', clue: 'I hunt at night and turn my head almost all the way around.', answer: 'Owl' },
  { emoji: '🐧', clue: 'I cannot fly, but I swim and live where it is icy.', answer: 'Penguin' },
  { emoji: '🦒', clue: 'I have a very long neck to reach the tallest leaves.', answer: 'Giraffe' },
  { emoji: '🐝', clue: 'I live in a hive and make sweet honey.', answer: 'Bee' },
  { emoji: '🐢', clue: 'I carry my home on my back and walk slowly.', answer: 'Turtle' },
  { emoji: '🦘', clue: 'I hop on strong back legs with a baby in my pouch.', answer: 'Kangaroo' },
  { emoji: '🐼', clue: 'I am black and white and eat bamboo.', answer: 'Panda' },
  { emoji: '🦋', clue: 'I start as a caterpillar and fly with colourful wings.', answer: 'Butterfly' },
  { emoji: '🐒', clue: 'I swing from tree to tree and love bananas.', answer: 'Monkey' },
];

const PERSONS: { emoji: string; clue: string; answer: string }[] = [
  { emoji: '👨‍🍳', clue: 'I cook tasty food in a kitchen for everyone to enjoy.', answer: 'Chef' },
  { emoji: '🧑‍🏫', clue: 'I teach lessons and help students learn every day.', answer: 'Teacher' },
  { emoji: '👩‍⚕️', clue: 'I check patients and give medicine to help them feel better.', answer: 'Doctor' },
  { emoji: '👨‍🚀', clue: 'I wear a special suit and travel into space.', answer: 'Astronaut' },
  { emoji: '👩‍🎨', clue: 'I paint pictures and make art with colours.', answer: 'Artist' },
  { emoji: '🧑‍🚒', clue: 'I rush to fires and rescue people in danger.', answer: 'Firefighter' },
  { emoji: '👩‍✈️', clue: 'I fly planes in the sky across the world.', answer: 'Pilot' },
  { emoji: '🎤', clue: 'I sing songs on a stage for an audience.', answer: 'Singer' },
  { emoji: '💑', clue: 'The loving partner in this app who keeps Anup smiling.', answer: 'Arya' },
  { emoji: '🧑', clue: 'The person who cares for Arya and built this app for her.', answer: 'Anup' },
];

const CHARADES: { emoji: string; clue: string; answer: string }[] = [
  { emoji: '🪥', clue: 'You move your hand near your mouth, back and forth, every morning.', answer: 'Brushing teeth' },
  { emoji: '🕺', clue: 'You play music and move your body to the beat.', answer: 'Dancing' },
  { emoji: '🏊', clue: 'You move your arms and legs through water.', answer: 'Swimming' },
  { emoji: '🍳', clue: 'You break eggs and flip them in a hot pan.', answer: 'Cooking' },
  { emoji: '📞', clue: 'You hold a small device to your ear and talk.', answer: 'Talking on the phone' },
  { emoji: '🚗', clue: 'You sit behind a wheel and steer down the road.', answer: 'Driving a car' },
  { emoji: '🧹', clue: 'You sweep dust off the floor.', answer: 'Sweeping' },
  { emoji: '📷', clue: 'You hold a box up and say "cheese!".', answer: 'Taking a photo' },
  { emoji: '🎂', clue: 'You blow air at small candles on a cake.', answer: 'Blowing candles' },
  { emoji: '💤', clue: 'You close your eyes and pretend to rest loudly.', answer: 'Snoring' },
];

const PICTURES: { emoji: string; clue: string; answer: string }[] = [
  { emoji: '🍕', clue: 'A round Italian dish with cheese and toppings.', answer: 'Pizza' },
  { emoji: '🌂', clue: 'You open it in the rain to stay dry.', answer: 'Umbrella' },
  { emoji: '🎈', clue: 'A balloon floating on a string at a party.', answer: 'Balloon' },
  { emoji: '🌈', clue: 'Colours in the sky after rain.', answer: 'Rainbow' },
  { emoji: '🕰️', clue: 'It tells you the time on the wall.', answer: 'Clock' },
  { emoji: '🎸', clue: 'A musical instrument with six strings.', answer: 'Guitar' },
  { emoji: '🚲', clue: 'Two wheels, pedals and handlebars.', answer: 'Bicycle' },
  { emoji: '☕', clue: 'A hot drink in a cup, often in the morning.', answer: 'Coffee' },
  { emoji: '🌻', clue: 'A tall yellow flower that faces the sun.', answer: 'Sunflower' },
  { emoji: '🎁', clue: 'A wrapped box you open on a special day.', answer: 'Gift' },
];

function makeQuizEngine(config: {
  family: string;
  target: number;
  makeQuestion: (rng: Rng, difficulty: BotDifficulty) => Question;
}): GameEngine {
  return {
    family: config.family,
    createInitialState(players, options): QuizState {
      return {
        players,
        turn: 0,
        finished: false,
        winnerIds: [],
        scores: Object.fromEntries(players.map((p) => [p.id, 0])),
        target: config.target,
        question: config.makeQuestion(options.rng, options.difficulty),
        message: 'Pick the correct answer.',
      };
    },
    getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
    applyAction(state: QuizState, playerId, action, rng) {
      const difficultyForBot = config.target === 5 ? 'medium' : 'medium';
      if (state.finished) return { state, error: 'Match is over.' };
      const current = state.players[state.turn];
      if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
      const value = typeof action.value === 'string' ? action.value : '';
      if (!state.question.options.includes(value)) return { state, error: 'Bad answer.' };
      const correct = value === state.question.answer;
      const scores = { ...state.scores };
      if (correct) scores[playerId] = (scores[playerId] ?? 0) + 1;
      const finished = correct && scores[playerId] >= state.target;
      return {
        state: {
          ...state,
          scores,
          finished,
          winnerIds: finished ? [playerId] : [],
          turn: finished ? state.turn : nextPlayer(state.players, state.turn),
          question: finished ? state.question : config.makeQuestion(rng, difficultyForBot),
          message: finished
            ? `${current.name} wins!`
            : correct
              ? 'Correct! +1 point'
              : `Wrong. The answer was ${state.question.answer}.`,
        },
      };
    },
    botAction(state: any, playerId, difficulty, rng) {
      const answer = state.question.answer as string;
      const wrong = (state.question.options as string[]).filter((o) => o !== answer);
      if (rng() < ACCURACY[difficulty]) return { type: 'answer', value: answer };
      return { type: 'answer', value: wrong[rndInt(rng, wrong.length)] };
    },
    isFinished(state: any) { return state.finished; },
    getWinners(state: any) { return state.winnerIds; },
    getView(state: QuizState, viewerId): GameView {
      const current = state.players[state.turn];
      const myTurn = !state.finished && current?.id === viewerId;
      const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
      return {
        headline: state.finished ? `${winnerName ?? 'Player'} wins!` : `${current?.name ?? ''}'s turn`,
        prompt: state.finished ? 'Tap Rematch to play again.' : state.message,
        scores: scoreRows(state, (p) => `${state.scores[p.id] ?? 0} / ${state.target}`),
        info: state.finished
          ? undefined
          : `${state.question.sub ? `${state.question.sub}  ` : ''}${state.question.prompt}`,
        board: state.finished
          ? undefined
          : {
              cols: 2,
              cells: state.question.options.map((option) => ({
                label: option,
                tone: 'muted',
                disabled: true,
              })),
            },
        choices: state.finished
          ? undefined
          : state.question.options.map((option) => ({
              label: option,
              action: { type: 'answer', value: option },
              disabled: !myTurn,
            })),
      };
    },
  };
}

const mathChallenge = makeQuizEngine({
  family: 'quiz-math',
  target: 5,
  makeQuestion: (rng, difficulty) => mathQuestion(rng, difficulty),
});

function makeCatalogueQuiz(config: {
  family: string;
  target: number;
  items: { emoji: string; clue: string; answer: string }[];
}): GameEngine {
  const answers = config.items.map((i) => i.answer);
  return makeQuizEngine({
    family: config.family,
    target: config.target,
    makeQuestion: (rng) => {
      const item = config.items[rndInt(rng, config.items.length)];
      return {
        prompt: item.clue,
        sub: item.emoji,
        options: makeOptions(item.answer, answers, rng),
        answer: item.answer,
      };
    },
  });
}

const guessTheAnimal = makeCatalogueQuiz({ family: 'quiz-animal', target: 4, items: ANIMALS });
const guessThePerson = makeCatalogueQuiz({ family: 'quiz-person', target: 4, items: PERSONS });
const charades = makeCatalogueQuiz({ family: 'quiz-charades', target: 4, items: CHARADES });
const wordPictureGuessing = makeCatalogueQuiz({ family: 'quiz-picture', target: 4, items: PICTURES });

// ---------- 32. Pizza Memory ----------

interface PizzaState extends BaseState {
  scores: Record<string, number>;
  target: number;
  sequence: string[];
  phase: 'show' | 'input';
  input: string[];
  message: string;
}

const TOPPINGS = ['🍕', '🍄', '🫒', '🌶️', '🧀', '🍍'];

const pizzaMemory: GameEngine = {
  family: 'sequence-memory',
  createInitialState(players, options): PizzaState {
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      scores: Object.fromEntries(players.map((p) => [p.id, 0])),
      target: 4,
      sequence: [0, 1, 2].map(() => TOPPINGS[rndInt(options.rng, TOPPINGS.length)]),
      phase: 'show',
      input: [],
      message: 'Watch the topping order, then tap Ready.',
    };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: PizzaState, playerId, action, rng) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    if (action.type === 'ready') {
      if (state.phase !== 'show') return { state, error: 'Already repeating.' };
      return { state: { ...state, phase: 'input', input: [], message: 'Tap the toppings in the same order.' } };
    }
    if (action.type === 'pick') {
      if (state.phase !== 'input') return { state, error: 'Tap Ready first.' };
      const topping = String(action.topping ?? '');
      if (!TOPPINGS.includes(topping)) return { state, error: 'Unknown topping.' };
      const input = [...state.input, topping];
      if (input.length < state.sequence.length) {
        return { state: { ...state, input, message: `${input.length}/${state.sequence.length} toppings` } };
      }
      const correct = input.every((t, i) => t === state.sequence[i]);
      const scores = { ...state.scores };
      if (correct) scores[playerId] = (scores[playerId] ?? 0) + 1;
      const finished = correct && scores[playerId] >= state.target;
      const nextLen = Math.min(7, state.sequence.length + 1);
      const sequence = Array.from({ length: nextLen }, () => TOPPINGS[rndInt(rng, TOPPINGS.length)]);
      return {
        state: {
          ...state,
          scores,
          input: [],
          phase: 'show',
          sequence: finished ? state.sequence : sequence,
          finished,
          winnerIds: finished ? [playerId] : [],
          turn: finished ? state.turn : nextPlayer(state.players, state.turn),
          message: finished ? `${current.name} wins!` : correct ? 'Correct sequence! +1' : 'Wrong order.',
        },
      };
    }
    return { state, error: 'Unknown action.' };
  },
  botAction(state: any, playerId, difficulty, rng) {
    if (state.phase === 'show') return { type: 'ready' };
    const expected = state.sequence[state.input.length] as string;
    if (rng() < ACCURACY[difficulty]) return { type: 'pick', topping: expected };
    const wrong = TOPPINGS.filter((t) => t !== expected);
    return { type: 'pick', topping: wrong[rndInt(rng, wrong.length)] };
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: PizzaState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
    if (state.phase === 'show' && !state.finished) {
      return {
        headline: `${current?.name ?? ''}'s turn`,
        prompt: state.message,
        scores: scoreRows(state, (p) => `${state.scores[p.id] ?? 0} / ${state.target}`),
        info: `Remember: ${state.sequence.join('  ')}`,
        buttons: [{ label: 'I Remember — Tap Ready', action: { type: 'ready' }, disabled: !myTurn }],
      };
    }
    return {
      headline: state.finished ? `${winnerName ?? 'Player'} wins!` : `${current?.name ?? ''}'s turn`,
      prompt: state.finished ? 'Tap Rematch to play again.' : state.message,
      scores: scoreRows(state, (p) => `${state.scores[p.id] ?? 0} / ${state.target}`),
      info: state.finished ? undefined : `Repeating ${state.input.length + 1} of ${state.sequence.length}`,
      board: {
        cols: 3,
        cells: TOPPINGS.map((t) => ({
          label: t,
          tone: 'accent' as const,
          action: myTurn && state.phase === 'input' ? { type: 'pick', topping: t } : undefined,
          disabled: !myTurn || state.phase !== 'input',
        })),
      },
    };
  },
};

// ---------- 34. Ludo (three modes) ----------

interface LudoState extends BaseState {
  tokens: Record<string, number[]>;
  startByPlayer: Record<string, number>;
  teamByPlayer: Record<string, number>;
  dice: number | null;
  teamMode: boolean;
  message: string;
}

const LUDO_STARTS = [0, 13, 26, 39];
const LUDO_SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47];
const LUDO_HOME = 56; // 0..50 main track, 51..55 home column, 56 home

function ludoLegalTokens(state: LudoState, playerId: string): number[] {
  if (state.dice === null) return [];
  const tokens = state.tokens[playerId] ?? [];
  const dice = state.dice;
  return tokens.map((p, i) => (ludoCanMove(state, playerId, p, dice) ? i : -1)).filter((i) => i >= 0);
}

function ludoCanMove(state: LudoState, playerId: string, p: number, dice: number): boolean {
  if (p === LUDO_HOME) return false;
  if (p < 0) return dice === 6;
  return p + dice <= LUDO_HOME;
}

const ludo: GameEngine = {
  family: 'ludo-race',
  createInitialState(players, options): LudoState {
    const tokenMap: Record<string, number[]> = {};
    const startByPlayer: Record<string, number> = {};
    const teamByPlayer: Record<string, number> = {};
    players.forEach((p, idx) => {
      tokenMap[p.id] = [-1, -1, -1, -1];
      startByPlayer[p.id] = LUDO_STARTS[idx % 4];
      teamByPlayer[p.id] =
        p.team ?? (options.modeId === 'ludo_team' ? (idx < 2 ? 0 : 1) : idx);
    });
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      tokens: tokenMap,
      startByPlayer,
      teamByPlayer,
      dice: null,
      teamMode: options.modeId === 'ludo_team',
      message: 'Roll a 6 to bring a token out of the yard.',
    };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: LudoState, playerId, action, rng) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    if (action.type === 'roll') {
      if (state.dice !== null) return { state, error: 'Move a token first.' };
      const dice = rndInt(rng, 6) + 1;
      const afterRoll = { ...state, dice };
      const legal = ludoLegalTokens(afterRoll, playerId);
      if (legal.length === 0) {
        return {
          state: {
            ...state,
            dice: null,
            turn: nextPlayer(state.players, state.turn),
            message: `${current.name} rolled ${dice} — no legal move.`,
          },
        };
      }
      return {
        state: { ...state, dice, message: `${current.name} rolled ${dice}. Pick a token to move.` },
      };
    }
    if (action.type === 'move') {
      if (state.dice === null) return { state, error: 'Roll the dice first.' };
      const tokenIdx = Number(action.token);
      const legal = ludoLegalTokens(state, playerId);
      if (!Number.isInteger(tokenIdx) || !legal.includes(tokenIdx)) return { state, error: 'That token cannot move.' };
      const dice = state.dice;
      const tokens: Record<string, number[]> = {};
      Object.keys(state.tokens).forEach((k) => { tokens[k] = [...state.tokens[k]]; });
      const from = tokens[playerId][tokenIdx];
      const to = from < 0 ? 0 : from + dice;
      tokens[playerId][tokenIdx] = to;
      let extra = dice === 6;
      let note = `${current.name} moved token ${tokenIdx + 1}.`;
      // Capture opponents on unsafe main-track squares (teammates are safe).
      if (to <= 50) {
        const abs = (state.startByPlayer[playerId] + to) % 52;
        if (!LUDO_SAFE_SQUARES.includes(abs)) {
          for (const other of state.players) {
            if (other.id === playerId) continue;
            if (state.teamMode && state.teamByPlayer[other.id] === state.teamByPlayer[playerId]) continue;
            tokens[other.id] = tokens[other.id].map((p) => {
              if (p < 0 || p > 50) return p;
              const oAbs = (state.startByPlayer[other.id] + p) % 52;
              if (oAbs === abs) {
                extra = true;
                note += ` ${other.name}'s token goes back to the yard!`;
                return -1;
              }
              return p;
            });
          }
        }
      }
      if (to === LUDO_HOME) {
        extra = true;
        note += ` Token ${tokenIdx + 1} reached home!`;
      }
      // Win check: all 4 home (solo) or all 8 home for both teammates (team mode).
      let winners: string[] = [];
      if (tokens[playerId].every((p) => p === LUDO_HOME)) {
        if (state.teamMode) {
          const team = state.teamByPlayer[playerId];
          const mates = state.players.filter((p) => state.teamByPlayer[p.id] === team);
          if (mates.every((m) => tokens[m.id].every((p) => p === LUDO_HOME))) {
            winners = mates.map((m) => m.id);
          }
        } else {
          winners = [playerId];
        }
      }
      const finished = winners.length > 0;
      return {
        state: {
          ...state,
          tokens,
          finished,
          winnerIds: winners,
          dice: finished || extra ? null : null,
          turn: finished || extra ? state.turn : nextPlayer(state.players, state.turn),
          message: finished ? `${current.name} wins the Ludo match!` : extra ? `${note} Roll again!` : note,
        },
      };
    }
    return { state, error: 'Unknown action.' };
  },
  botAction(state: any, playerId, difficulty, rng) {
    if (state.dice === null) return { type: 'roll' };
    const legal: number[] = ludoLegalTokens(state, playerId);
    if (legal.length === 0) return null;
    const tokens: number[] = state.tokens[playerId];
    const scored = legal.map((idx) => {
      const from = tokens[idx];
      const to = from < 0 ? 0 : from + state.dice;
      let value = to;
      if (from < 0) value = 15;
      if (to === LUDO_HOME) value = 1000;
      if (to <= 50) {
        const abs = (state.startByPlayer[playerId] + to) % 52;
        if (!LUDO_SAFE_SQUARES.includes(abs)) {
          for (const other of state.players) {
            if (other.id === playerId) continue;
            if (state.teamMode && state.teamByPlayer[other.id] === state.teamByPlayer[playerId]) continue;
            const hit = (state.tokens[other.id] as number[]).some((p) => p >= 0 && p <= 50 && (state.startByPlayer[other.id] + p) % 52 === abs);
            if (hit) value += 200;
          }
        }
      }
      return { idx, value };
    });
    const maxVal = Math.max(...scored.map((s) => s.value));
    const best = scored.filter((s) => s.value === maxVal).map((s) => ({ type: 'move', token: s.idx }));
    const all = legal.map((idx) => ({ type: 'move', token: idx }));
    return pickSmart(difficulty, rng, all, best);
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: LudoState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const legal = myTurn ? ludoLegalTokens(state, viewerId) : [];
    const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
    // Real 15x15 Ludo board: 52-square ring, 4 yards, 4 home columns, center home.
    const labels: Record<string, string> = {};
    const addToken = (r: number, c: number, marker: string) => {
      const key = `${r}-${c}`;
      labels[key] = (labels[key] ?? '') + marker;
    };
    const markers = ['🔴', '🟢', '🟡', '🔵'];
    const yardOrigin = [[0, 0], [0, 9], [9, 9], [9, 0]];
    const yardOffsets = [[1, 1], [1, 2], [2, 1], [2, 2]];
    state.players.forEach((p, pIdx) => {
      const tokens = state.tokens[p.id] ?? [];
      tokens.forEach((pos, t) => {
        const marker = markers[pIdx % 4];
        if (pos < 0) {
          addToken(yardOrigin[pIdx][0] + yardOffsets[t][0], yardOrigin[pIdx][1] + yardOffsets[t][1], marker);
        } else if (pos === LUDO_HOME) {
          addToken(7, 7, marker);
        } else if (pos <= 50) {
          const abs = (state.startByPlayer[p.id] + pos) % 52;
          const [r, c] = LUDO_RING[abs];
          addToken(r, c, marker);
        } else {
          const [r, c] = LUDO_HOME_COLS[pIdx % 4][pos - 51];
          addToken(r, c, marker);
        }
      });
    });
    const cells: GameViewCell[] = [];
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        let tone: GameViewCell['tone'] = 'hidden';
        let ringIdx = -1;
        for (let i = 0; i < 52; i++) {
          if (LUDO_RING[i][0] === r && LUDO_RING[i][1] === c) { ringIdx = i; break; }
        }
        if (r <= 5 && c <= 5) tone = 'p0';
        else if (r <= 5 && c >= 9) tone = 'p1';
        else if (r >= 9 && c >= 9) tone = 'p2';
        else if (r >= 9 && c <= 5) tone = 'p3';
        else if (ringIdx >= 0) tone = LUDO_SAFE_SQUARES.includes(ringIdx) ? 'accent' : 'muted';
        else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) tone = r === 7 && c === 7 ? 'win' : 'hidden';
        else {
          // Home columns are tinted to match their player.
          if (r === 7 && c >= 1 && c <= 5) tone = 'p0';
          else if (c === 7 && r >= 1 && r <= 5) tone = 'p1';
          else if (r === 7 && c >= 9 && c <= 13) tone = 'p2';
          else if (c === 7 && r >= 9 && r <= 13) tone = 'p3';
        }
        cells.push({ label: labels[`${r}-${c}`] ?? '', tone, disabled: true });
      }
    }
    const moveChoices = legal.map((t) => {
      const from = (state.tokens[viewerId] ?? [])[t];
      const to = from < 0 ? 0 : from + (state.dice ?? 0);
      const target = from < 0 ? 'Start' : to === LUDO_HOME ? 'Home' : `Step ${to + 1}`;
      return {
        label: `Move token ${t + 1} → ${target}`,
        action: { type: 'move', token: t },
        disabled: false,
      };
    });
    return {
      headline: state.finished
        ? `${state.winnerIds.map((id) => state.players.find((p) => p.id === id)?.name ?? id).join(' + ')} win${state.winnerIds.length > 1 ? '' : 's'}!`
        : `${current?.name ?? winnerName ?? ''}${state.dice !== null ? ` rolled ${'⚀⚁⚂⚃⚄⚅'[state.dice - 1]}` : "'s turn"}`,
      prompt: state.message,
      scores: scoreRows(state, (p) => `${(state.tokens[p.id] ?? []).filter((v) => v === LUDO_HOME).length}/4 home`),
      board: { cols: 15, cells },
      choices: myTurn && state.dice !== null ? moveChoices : undefined,
      info: state.dice !== null ? `Rolled ${'⚀⚁⚂⚃⚄⚅'[state.dice - 1]} · 🔴 You · 🟢 next seat · 🟡 seat 3 · 🔵 seat 4` : '🔴 You · 🟢 next seat · 🟡 seat 3 · 🔵 seat 4',
      buttons: [{ label: state.dice !== null ? `Rolled ${'⚀⚁⚂⚃⚄⚅'[state.dice - 1]}` : 'Roll Dice 🎲', action: { type: 'roll' }, disabled: !myTurn || state.dice !== null }],
    };
  },
};

const LUDO_RING: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13],
  [6, 14], [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1],
  [8, 0], [7, 0], [6, 0],
];

const LUDO_HOME_COLS: [number, number][][] = [
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
];

// ---------- 15. 5 Fruits ----------

interface FruitsState extends BaseState {
  tray: string[];
  scores: Record<string, number>;
  picksByPlayer: Record<string, number>;
  collected: Record<string, string[]>;
  maxPicks: number;
  message: string;
}

const FRUITS: { emoji: string; value: number; name: string }[] = [
  { emoji: '🍒', value: 5, name: 'Cherry' },
  { emoji: '🍌', value: 10, name: 'Banana' },
  { emoji: '🍇', value: 15, name: 'Grapes' },
  { emoji: '🍓', value: 20, name: 'Strawberry' },
  { emoji: '🥭', value: 25, name: 'Mango' },
];

const fiveFruits: GameEngine = {
  family: 'fruit-tray',
  createInitialState(players, options): FruitsState {
    const tray = Array.from({ length: 9 }, () => FRUITS[rndInt(options.rng, FRUITS.length)].emoji);
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      tray,
      scores: Object.fromEntries(players.map((p) => [p.id, 0])),
      picksByPlayer: Object.fromEntries(players.map((p) => [p.id, 0])),
      collected: Object.fromEntries(players.map((p) => [p.id, []])),
      maxPicks: 6,
      message: 'Pick a fruit. Same fruit combos add bonus points.',
    };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: FruitsState, playerId, action, rng) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const index = Number(action.index);
    if (!Number.isInteger(index) || index < 0 || index >= state.tray.length) return { state, error: 'Bad tile.' };
    const fruit = FRUITS.find((f) => f.emoji === state.tray[index]);
    if (!fruit) return { state, error: 'Bad fruit.' };
    const mine = state.collected[playerId] ?? [];
    const combo = mine.filter((e) => e === fruit.emoji).length + 1;
    const points = fruit.value * combo;
    const collected = { ...state.collected, [playerId]: [...mine, fruit.emoji] };
    const scores = { ...state.scores, [playerId]: (state.scores[playerId] ?? 0) + points };
    const picksByPlayer = { ...state.picksByPlayer, [playerId]: (state.picksByPlayer[playerId] ?? 0) + 1 };
    const tray = [...state.tray];
    tray[index] = FRUITS[rndInt(rng, FRUITS.length)].emoji;
    const finished = state.players.every((p) => (picksByPlayer[p.id] ?? 0) >= state.maxPicks);
    let winnerIds: string[] = [];
    if (finished) {
      const best = Math.max(...state.players.map((p) => scores[p.id] ?? 0));
      const leaders = state.players.filter((p) => (scores[p.id] ?? 0) === best);
      winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
    }
    return {
      state: {
        ...state,
        tray,
        scores,
        picksByPlayer,
        collected,
        finished,
        winnerIds,
        turn: finished ? state.turn : nextPlayer(state.players, state.turn),
        message: `${current.name} picked ${fruit.name} for ${points} points${combo > 1 ? ` (x${combo} combo)` : ''}.`,
      },
    };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const legal = state.tray.map((_: string, index: number) => ({ index }));
    const best = legal.filter(({ index }: { index: number }) => {
      const fruit = FRUITS.find((f) => f.emoji === state.tray[index]);
      if (!fruit) return false;
      const mine: string[] = state.collected[playerId] ?? [];
      const mult = mine.filter((e) => e === fruit.emoji).length + 1;
      const maxVal = Math.max(...FRUITS.map((f) => f.value * (mine.filter((e) => e === f.emoji).length + 1)));
      return fruit.value * mult === maxVal;
    });
    return pickSmart(difficulty, rng, legal, best.length ? best : legal);
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: FruitsState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const cells: GameViewCell[] = state.tray.map((emoji, i) => ({
      label: emoji,
      tone: myTurn ? 'accent' : 'muted',
      action: myTurn ? { index: i } : undefined,
      disabled: !myTurn,
    }));
    return {
      headline: state.finished ? 'All picks used!' : `${current?.name ?? ''}'s turn`,
      prompt: state.message,
      scores: scoreRows(state, (p) => `${state.scores[p.id] ?? 0} pts · ${state.picksByPlayer[p.id] ?? 0}/${state.maxPicks}`),
      board: { cols: 3, cells },
      info: state.finished ? 'Highest score wins. Tap Rematch to play again.' : '🍒5  🍌10  🍇15  🍓20  🥭25',
    };
  },
};

// ---------- 14. Sword Duel ----------

interface SwordState extends BaseState {
  hp: Record<string, number>;
  picks: Record<string, 'strike' | 'feint' | 'guard' | null>;
  lastPick: Record<string, 'strike' | 'feint' | 'guard' | null>;
  message: string;
}

const SWORD_MOVES = ['strike', 'feint', 'guard'] as const;
type SwordMove = (typeof SWORD_MOVES)[number];
const SWORD_BEATS: Record<SwordMove, SwordMove> = { strike: 'feint', feint: 'guard', guard: 'strike' };
const SWORD_LABEL: Record<SwordMove, string> = { strike: '⚔️ Strike', feint: '🌀 Feint', guard: '🛡️ Guard' };

const swordDuel: GameEngine = {
  family: 'duel-choice',
  createInitialState(players): SwordState {
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      hp: Object.fromEntries(players.map((p) => [p.id, 3])),
      picks: Object.fromEntries(players.map((p) => [p.id, null])),
      lastPick: Object.fromEntries(players.map((p) => [p.id, null])),
      message: 'Choose Strike, Feint or Guard. Strike beats Feint, Feint beats Guard, Guard beats Strike.',
    };
  },
  getCurrentPlayerId(state: any) {
    if (state.finished) return null;
    const pending = state.players.find((p: PlayerSeat) => state.picks[p.id] === null);
    return pending?.id ?? null;
  },
  applyAction(state: SwordState, playerId, action) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const move = action.move as SwordMove;
    if (!SWORD_MOVES.includes(move)) return { state, error: 'Bad move.' };
    if (state.picks[playerId] !== null) return { state, error: 'You already chose this round.' };
    const picks = { ...state.picks, [playerId]: move };
    const nextIdx = nextPlayer(state.players, state.turn);
    const pending = state.players.find((p) => picks[p.id] === null);
    if (pending) {
      return {
        state: {
          ...state,
          picks,
          turn: nextIdx,
          message: `${current.name} is ready. Waiting for ${pending.name}…`,
        },
      };
    }
    // Both (or all) players chose: resolve using the first two seats for a duel.
    const [a, b] = state.players;
    const ma = picks[a.id] as SwordMove;
    const mb = picks[b.id] as SwordMove;
    const hp = { ...state.hp };
    let message: string;
    if (ma === mb) {
      message = 'Clash! Same move, no damage. Choose again.';
    } else if (SWORD_BEATS[ma] === mb) {
      hp[b.id] = Math.max(0, hp[b.id] - 1);
      message = `${a.name}'s ${ma} beats ${b.name}'s ${mb}.`;
    } else {
      hp[a.id] = Math.max(0, hp[a.id] - 1);
      message = `${b.name}'s ${mb} beats ${a.name}'s ${ma}.`;
    }
    const loser = hp[a.id] <= 0 ? a.id : hp[b.id] <= 0 ? b.id : null;
    return {
      state: {
        ...state,
        hp,
        lastPick: { ...picks },
        picks: Object.fromEntries(state.players.map((p) => [p.id, null])),
        turn: 0,
        finished: loser !== null,
        winnerIds: loser ? [loser === a.id ? b.id : a.id] : [],
        message: loser ? `${loser === a.id ? b.name : a.name} wins the duel!` : message,
      },
    };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const foes: PlayerSeat[] = state.players.filter((p: PlayerSeat) => p.id !== playerId);
    const lastFoe = foes.length ? (state.lastPick[foes[0].id] as SwordMove | null) : null;
    const counter: SwordMove | null = lastFoe
      ? ((SWORD_MOVES.find((m) => SWORD_BEATS[m] === lastFoe) ?? null) as SwordMove | null)
      : null;
    const smart = rng() < ACCURACY[difficulty as BotDifficulty];
    const myLast = state.lastPick[playerId] as SwordMove | null;
    // Avoid mirroring into an endless clash after a tied round.
    const clashed = Boolean(myLast && lastFoe && myLast === lastFoe);
    if (smart && counter && !clashed) return { type: 'pick', move: counter };
    return { type: 'pick', move: SWORD_MOVES[rndInt(rng, SWORD_MOVES.length)] };
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: SwordState, viewerId): GameView {
    const current = state.players[state.turn];
    const pending = state.players.find((p) => state.picks[p.id] === null);
    const myTurn = !state.finished && pending?.id === viewerId && state.picks[viewerId] === null;
    const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
    return {
      headline: state.finished ? `${winnerName ?? 'Player'} wins the duel!` : current && state.picks[viewerId] === null ? `${current.name}'s turn` : 'Waiting…',
      prompt: state.message,
      scores: scoreRows(state, (p) => `${state.hp[p.id] ?? 0} HP`),
      board: {
        cols: 2,
        cells: state.players.map((p) => ({
          label: `${state.hp[p.id] ?? 0} HP`,
          tone: 'accent',
          disabled: true,
        })),
      },
      choices: state.finished
        ? undefined
        : SWORD_MOVES.map((move) => ({
            label: SWORD_LABEL[move],
            action: { type: 'pick', move },
            disabled: !myTurn,
          })),
    };
  },
};

// ---------- 10. Spinner War ----------

interface SpinnerWarState extends BaseState {
  energy: Record<string, number>;
  message: string;
}

const spinnerWar: GameEngine = {
  family: 'spin-duel',
  createInitialState(players): SpinnerWarState {
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      energy: Object.fromEntries(players.map((p) => [p.id, 10])),
      message: 'Pick a spin power. It damages the rival top and costs 1 energy.',
    };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: SpinnerWarState, playerId, action) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const power = Number(action.power);
    const foe = state.players.find((p) => p.id !== playerId);
    if (!foe) return { state, error: 'No rival.' };
    if (!Number.isInteger(power) || power < 1 || power > 4) return { state, error: 'Pick power 1 to 4.' };
    if ((state.energy[playerId] ?? 0) < 1) return { state, error: 'No spin energy left.' };
    const energy = { ...state.energy, [playerId]: (state.energy[playerId] ?? 0) - 1, [foe.id]: Math.max(0, (state.energy[foe.id] ?? 0) - power) };
    const finished = (energy[foe.id] ?? 0) <= 0;
    return {
      state: {
        ...state,
        energy,
        finished,
        winnerIds: finished ? [playerId] : [],
        turn: finished ? state.turn : nextPlayer(state.players, state.turn),
        message: finished
          ? `${current.name}'s top knocked out ${foe.name}'s spinner!`
          : `${current.name} spun at power ${power}. ${foe.name} has ${energy[foe.id]} energy left.`,
      },
    };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const foe = state.players.find((p: PlayerSeat) => p.id !== playerId);
    const foeEnergy = foe ? (state.energy[foe.id] as number) : 0;
    const legal = [1, 2, 3, 4].map((power) => ({ type: 'spin', power }));
    const best = legal.filter(({ power }) => power === Math.min(4, Math.max(1, foeEnergy)));
    return pickSmart(difficulty, rng, legal, best.length ? best : legal);
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: SpinnerWarState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
    return {
      headline: state.finished ? `${winnerName ?? 'Player'} wins the spinner battle!` : `${current?.name ?? ''}'s turn`,
      prompt: state.message,
      scores: scoreRows(state, (p) => `${state.energy[p.id] ?? 0} energy`),
      board: {
        cols: 2,
        cells: state.players.map((p) => ({
          label: `${state.energy[p.id] ?? 0} ⚡`,
          tone: 'accent',
          disabled: true,
        })),
      },
      buttons: [1, 2, 3, 4].map((power) => ({
        label: `Spin ⚡${power}`,
        action: { type: 'spin', power },
        kind: power === 1 ? 'secondary' : 'primary',
        disabled: !myTurn,
      })),
    };
  },
};

// ---------- engine map for implemented games ----------

export const GAME_ENGINES: Record<string, GameEngine> = {
  'tic-tac-toe': ticTacToe,
  'memory-match': memoryMatch,
  'jigsaw-duel': jigsawDuel,
  'triple-number-puzzle': numberMerge,
  'farkle-dice': farkleDice,
  'oops-board-race': oopsRace,
  'snakes-duel': snakesDuel,
  'paint-fight': paintFight,
  'whack-a-mole': whackAMole,
  'reflex-race': reflexRace,
  'math-challenge': mathChallenge,
  'charades': charades,
  'guess-the-animal': guessTheAnimal,
  'guess-the-person': guessThePerson,
  'pizza-memory': pizzaMemory,
  'word-picture-guessing': wordPictureGuessing,
  'ludo': ludo,
  'five-fruits': fiveFruits,
  'sword-duel': swordDuel,
  'spinner-war': spinnerWar,
  'spinner-mini': spinnerMini,
  ...EXTRA_ENGINES,
  ...REMAINING_ENGINES,
};

export function getGameEngine(gameId: string): GameEngine | undefined {
  return GAME_ENGINES[gameId];
}
