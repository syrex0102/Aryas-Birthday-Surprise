/**
 * Pure deterministic engine for "Pull the Rope" (Tug-of-War!).
 *  - Pure tap-speed battle (no power cards!)
 *  - First to win 3 rounds (pulls) wins the match!
 *  - 3 fair Bot difficulty levels: NOOB, PRO, HARD (same pull strength rules as humans)
 */

export type RopeMode = 'local' | 'bot';
export type RopeDifficulty = 'noob' | 'pro' | 'hard';
export type RopePlayerIdx = 0 | 1;

export const ROPE_WIN_THRESHOLD = 100;
export const ROPE_BASE_TAP = 3.6;
export const ROPE_WINS_TO_MATCH = 3;

export const ROPE_DIFFICULTIES: ReadonlyArray<{
  id: RopeDifficulty;
  label: string;
  tapMs: number;
  tapPower: number;
  /** Variance range (ms) simulating realistic human rhythm */
  jitterMs: number;
  accent: string;
  description: string;
}> = [
  { id: 'noob', label: 'NOOB', tapMs: 520, tapPower: ROPE_BASE_TAP, jitterMs: 110, accent: '#4ADE80', description: 'Relaxed pace (~1.9 taps/s)' },
  { id: 'pro', label: 'PRO', tapMs: 340, tapPower: ROPE_BASE_TAP, jitterMs: 65, accent: '#38BDF8', description: 'Balanced challenger (~2.9 taps/s)' },
  { id: 'hard', label: 'HARD', tapMs: 225, tapPower: ROPE_BASE_TAP, jitterMs: 35, accent: '#F59E0B', description: 'Fast sprinter (~4.4 taps/s)' },
];

export interface RopePlayerState {
  name: string;
  roundsWon: number;
}

export interface RopeGameState {
  mode: RopeMode;
  difficulty: RopeDifficulty;
  winsRequired: 1 | 3;
  round: number;
  /** -100 (Player 1 / Right wins) .. 0 (center) .. +100 (Player 0 / Left wins) */
  ropePos: number;
  players: [RopePlayerState, RopePlayerState];
  phase: 'playing' | 'round_over' | 'gameover';
  roundWinner: RopePlayerIdx | null;
  matchWinner: RopePlayerIdx | null;
}

export function createInitialRopeState(
  mode: RopeMode,
  difficulty: RopeDifficulty = 'pro',
  winsRequired: 1 | 3 = ROPE_WINS_TO_MATCH,
): RopeGameState {
  return {
    mode,
    difficulty,
    winsRequired,
    round: 1,
    ropePos: 0,
    players: [
      { name: 'Anup', roundsWon: 0 },
      {
        name: mode === 'bot' ? `${difficulty.toUpperCase()} BOT` : 'Arya',
        roundsWon: 0,
      },
    ],
    phase: 'playing',
    roundWinner: null,
    matchWinner: null,
  };
}

export function startNextRopeRound(prev: RopeGameState): RopeGameState {
  return {
    ...prev,
    round: prev.round + 1,
    ropePos: 0,
    phase: 'playing',
    roundWinner: null,
  };
}

function finalizePull(state: RopeGameState, nextRopePos: number): RopeGameState {
  const clamped = Math.max(-ROPE_WIN_THRESHOLD, Math.min(ROPE_WIN_THRESHOLD, nextRopePos));
  if (Math.abs(clamped) < ROPE_WIN_THRESHOLD) {
    return { ...state, ropePos: clamped };
  }
  const winner: RopePlayerIdx = clamped >= ROPE_WIN_THRESHOLD ? 0 : 1;
  const players: [RopePlayerState, RopePlayerState] = [
    { ...state.players[0] },
    { ...state.players[1] },
  ];
  players[winner].roundsWon += 1;
  const matchDone = players[winner].roundsWon >= state.winsRequired;
  return {
    ...state,
    ropePos: clamped,
    players,
    phase: matchDone ? 'gameover' : 'round_over',
    roundWinner: winner,
    matchWinner: matchDone ? winner : null,
  };
}

export function applyRopeTap(
  state: RopeGameState,
  player: RopePlayerIdx,
  strength = ROPE_BASE_TAP,
): RopeGameState {
  if (state.phase !== 'playing') return state;
  const dir = player === 0 ? 1 : -1;
  return finalizePull(state, state.ropePos + dir * strength);
}
