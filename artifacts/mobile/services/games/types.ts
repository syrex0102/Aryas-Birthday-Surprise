// Shared types for the Arya Games platform. Pure data so engines are testable in Node.

export type GameCategory =
  | 'board'
  | 'sports'
  | 'racing'
  | 'action'
  | 'brain'
  | 'quick'
  | 'party'
  | 'word';

export type GameModeId =
  | 'duo'
  | 'duo_bot'
  | 'duo_bots2'
  | 'team_bots'
  | 'ludo_dual'
  | 'ludo_royale'
  | 'ludo_team'
  | 'carrom_classic'
  | 'carrom_freestyle'
  | 'carrom_practice';

export interface GameModeInfo {
  id: GameModeId;
  label: string;
  description: string;
  maxPlayers: number;
  botSlots: number;
  teams: boolean;
}

export interface HowToPlay {
  objective: string;
  rules: string[];
  controls: string;
  scoring: string;
  turnOrder: string;
  legalActions: string;
  winning: string;
  special: string;
  steps: string[];
}

export interface GameDefinition {
  id: string;
  number: number;
  name: string;
  category: GameCategory;
  emoji: string;
  tagline: string;
  colors: [string, string];
  modes: GameModeId[];
  howToPlay: HowToPlay;
  /** True when a real engine is wired in services/games/engines.ts. */
  implemented: boolean;
}

export type BotDifficulty = 'easy' | 'medium' | 'hard' | 'expert';

export type Rng = () => number;

export interface PlayerSeat {
  id: string;
  name: string;
  isBot: boolean;
  team?: number;
}

export interface EngineOptions {
  difficulty: BotDifficulty;
  rng: Rng;
  modeId?: GameModeId;
  teams?: Record<string, number>;
}

export type EngineAction = Record<string, unknown>;

export interface GameViewScore {
  label: string;
  value: string;
  active?: boolean;
  winner?: boolean;
}

export interface GameViewCell {
  label: string;
  sub?: string;
  tone?: 'p0' | 'p1' | 'p2' | 'p3' | 'hidden' | 'win' | 'muted' | 'accent';
  action?: EngineAction;
  disabled?: boolean;
}

export interface GameViewChoice {
  label: string;
  sub?: string;
  action: EngineAction;
  disabled?: boolean;
}

export interface GameViewButton {
  label: string;
  action: EngineAction;
  kind?: 'primary' | 'secondary';
  disabled?: boolean;
}

export interface GameView {
  headline: string;
  prompt: string;
  scores: GameViewScore[];
  board?: { cols: number; cells: GameViewCell[] };
  choices?: GameViewChoice[];
  buttons?: GameViewButton[];
  info?: string;
}

export interface GameEngine {
  family: string;
  createInitialState(
    players: PlayerSeat[],
    options: EngineOptions,
  ): unknown;
  getCurrentPlayerId(state: unknown): string | null;
  applyAction(
    state: unknown,
    playerId: string,
    action: EngineAction,
    rng: Rng,
  ): { state: unknown; error?: string };
  botAction(
    state: unknown,
    playerId: string,
    difficulty: BotDifficulty,
    rng: Rng,
  ): EngineAction | null;
  isFinished(state: unknown): boolean;
  getWinners(state: unknown): string[];
  getView(state: unknown, viewerId: string): GameView;
}

export const GAME_MODE_INFO: Record<GameModeId, GameModeInfo> = {
  duo: {
    id: 'duo',
    label: 'Anup vs Arya',
    description: 'Two human players.',
    maxPlayers: 2,
    botSlots: 0,
    teams: false,
  },
  duo_bot: {
    id: 'duo_bot',
    label: 'Anup vs Arya vs Bot',
    description: 'Two humans and one bot.',
    maxPlayers: 3,
    botSlots: 1,
    teams: false,
  },
  duo_bots2: {
    id: 'duo_bots2',
    label: 'Anup vs Arya vs Bot 1 vs Bot 2',
    description: 'Two humans and two bots.',
    maxPlayers: 4,
    botSlots: 2,
    teams: false,
  },
  team_bots: {
    id: 'team_bots',
    label: 'Anup + Arya vs Bot 1 + Bot 2',
    description: 'Two human teammates against two bots.',
    maxPlayers: 4,
    botSlots: 2,
    teams: true,
  },
  ludo_dual: {
    id: 'ludo_dual',
    label: 'Dual — Anup vs Arya',
    description: 'Two human players.',
    maxPlayers: 2,
    botSlots: 0,
    teams: false,
  },
  ludo_royale: {
    id: 'ludo_royale',
    label: 'Battle Royale',
    description: 'Anup vs Arya vs Bot 1 vs Bot 2.',
    maxPlayers: 4,
    botSlots: 2,
    teams: false,
  },
  ludo_team: {
    id: 'ludo_team',
    label: 'Team Battle',
    description: 'Anup + Arya vs Bot 1 + Bot 2.',
    maxPlayers: 4,
    botSlots: 2,
    teams: true,
  },
  carrom_classic: {
    id: 'carrom_classic',
    label: 'Classic Carrom',
    description: 'Two players. White and black coins with the Queen.',
    maxPlayers: 2,
    botSlots: 1,
    teams: false,
  },
  carrom_freestyle: {
    id: 'carrom_freestyle',
    label: 'Freestyle / Point Carrom',
    description: 'Two players. Any coin gives a point.',
    maxPlayers: 2,
    botSlots: 1,
    teams: false,
  },
  carrom_practice: {
    id: 'carrom_practice',
    label: 'Practice Mode',
    description: 'Solo practice with free shots.',
    maxPlayers: 1,
    botSlots: 0,
    teams: false,
  },
};
