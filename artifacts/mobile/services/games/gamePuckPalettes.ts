/**
 * Single source of truth for multiplayer Puck / Piece Color Presets across Carrom,
 * Air Hockey, Chess, and all P1 vs P2 tabletop / arcade games.
 *
 * Pure TypeScript (zero React Native imports) so it is directly testable under Node.
 */

export type TunedPuckPaletteId =
  | 'emerald-obsidian'
  | 'classic-ivory-ebony'
  | 'sapphire-amber'
  | 'teal-plum'
  | 'rose-slate'
  | 'jade-pearl';

export const DEFAULT_MATCH_PALETTE_ID: TunedPuckPaletteId = 'emerald-obsidian';

export interface TunedCoinColorSpec {
  primary: string;
  rim: string;
  highlight: string;
  innerRing: string;
  centerFill: string;
  isLightSurface: boolean;
  /** Contrasting hairline border for HUD chips (especially light Ivory/Pearl pucks). */
  hudBorder: string;
}

export interface TunedPuckPaletteDef {
  id: TunedPuckPaletteId;
  label: string;
  note: string;
  hudRule: 'solid' | 'dark-hairline-ivory' | 'colorblind-safe' | 'jewel' | 'cool-rose';
  p1: TunedCoinColorSpec;
  p2: TunedCoinColorSpec;
}

export interface QueenColorSpec {
  primary: string;
  rim: string;
  highlight: string;
  innerGoldRing: string;
  outerGoldRing: string;
  centerFill: string;
}

export interface ResolvedMatchPalette {
  paletteId: TunedPuckPaletteId;
  preset: TunedPuckPaletteDef;
  swapped: boolean;
  /** Authoritative color owned by Seat 0 / P1 (both HUD badge and board pieces). */
  p1Color: TunedCoinColorSpec;
  /** Authoritative color owned by Seat 1 / P2 (both HUD badge and board pieces). */
  p2Color: TunedCoinColorSpec;
  queen: QueenColorSpec;
  /** Chess preserves classic silhouettes; only Ivory & Ebony uses natural light/dark without ring tinting. */
  chessUsesTraditionalPieces: boolean;
}

function makeCoinSpec(
  primary: string,
  rim: string,
  highlight: string,
  opts: { isLightSurface: boolean; innerRing?: string; centerFill?: string; hudBorder?: string },
): TunedCoinColorSpec {
  return {
    primary,
    rim,
    highlight,
    innerRing: opts.innerRing ?? highlight,
    centerFill: opts.centerFill ?? (opts.isLightSurface ? '#FAF7F2' : rim),
    isLightSurface: opts.isLightSurface,
    hudBorder: opts.hudBorder ?? (opts.isLightSurface ? '#475569' : highlight),
  };
}

export const TUNED_PUCK_PALETTES: ReadonlyArray<TunedPuckPaletteDef> = [
  {
    id: 'emerald-obsidian',
    label: 'Emerald & Obsidian',
    note: 'Default · Crisp forest jade vs. deep obsidian',
    hudRule: 'solid',
    p1: makeCoinSpec('#189A59', '#0D5E35', '#5BE09B', {
      isLightSurface: false,
      innerRing: '#5BE09B',
      centerFill: '#147A46',
      hudBorder: '#5BE09B',
    }),
    p2: makeCoinSpec('#24272E', '#0D0F13', '#646B78', {
      isLightSurface: false,
      innerRing: '#646B78',
      centerFill: '#181A1F',
      hudBorder: '#94A3B8',
    }),
  },
  {
    id: 'classic-ivory-ebony',
    label: 'Ivory & Ebony',
    note: 'Traditional cream ivory vs. dark ebony',
    hudRule: 'dark-hairline-ivory',
    p1: makeCoinSpec('#F4EFE6', '#B5A68E', '#FFFFFF', {
      isLightSurface: true,
      innerRing: '#B5A68E',
      centerFill: '#ECE4D6',
      hudBorder: '#334155',
    }),
    p2: makeCoinSpec('#1F2229', '#0A0B0E', '#565C68', {
      isLightSurface: false,
      innerRing: '#565C68',
      centerFill: '#15181E',
      hudBorder: '#9CA3AF',
    }),
  },
  {
    id: 'sapphire-amber',
    label: 'Sapphire & Amber',
    note: 'High color-blind separation (blue vs. amber)',
    hudRule: 'colorblind-safe',
    p1: makeCoinSpec('#2168D8', '#133E87', '#72A7FF', {
      isLightSurface: false,
      innerRing: '#72A7FF',
      centerFill: '#1A52AD',
      hudBorder: '#93C5FD',
    }),
    p2: makeCoinSpec('#D97706', '#8C4704', '#FCD34D', {
      isLightSurface: false,
      innerRing: '#FCD34D',
      centerFill: '#B45309',
      hudBorder: '#FDE68A',
    }),
  },
  {
    id: 'teal-plum',
    label: 'Teal & Plum',
    note: 'Distinct cool jewel tones',
    hudRule: 'jewel',
    p1: makeCoinSpec('#0E9AA7', '#075C66', '#63E0EC', {
      isLightSurface: false,
      innerRing: '#63E0EC',
      centerFill: '#0B7B86',
      hudBorder: '#67E8F9',
    }),
    p2: makeCoinSpec('#6D28D9', '#411487', '#A78BFA', {
      isLightSurface: false,
      innerRing: '#A78BFA',
      centerFill: '#5B21B6',
      hudBorder: '#C4B5FD',
    }),
  },
  {
    id: 'rose-slate',
    label: 'Blush & Charcoal',
    note: 'Cool magenta rose vs. deep charcoal slate',
    hudRule: 'cool-rose',
    p1: makeCoinSpec('#DB4B87', '#8F2251', '#FF9CC5', {
      isLightSurface: false,
      innerRing: '#FF9CC5',
      centerFill: '#B8326A',
      hudBorder: '#FBCFE8',
    }),
    p2: makeCoinSpec('#334155', '#18212F', '#94A3B8', {
      isLightSurface: false,
      innerRing: '#94A3B8',
      centerFill: '#1E293B',
      hudBorder: '#CBD5E1',
    }),
  },
  {
    id: 'jade-pearl',
    label: 'Pearl & Jade',
    note: 'Crisp cool pearl vs. rich tournament jade',
    hudRule: 'dark-hairline-ivory',
    p1: makeCoinSpec('#EEF2F6', '#94A3B8', '#FFFFFF', {
      isLightSurface: true,
      innerRing: '#94A3B8',
      centerFill: '#E2E8F0',
      hudBorder: '#334155',
    }),
    p2: makeCoinSpec('#15803D', '#0C4D24', '#6EE7B7', {
      isLightSurface: false,
      innerRing: '#6EE7B7',
      centerFill: '#166534',
      hudBorder: '#86EFAC',
    }),
  },
];

export function normalizePuckPaletteId(id?: string | null): TunedPuckPaletteId {
  if (!id) return DEFAULT_MATCH_PALETTE_ID;
  const found = TUNED_PUCK_PALETTES.find((p) => p.id === id);
  return found ? found.id : DEFAULT_MATCH_PALETTE_ID;
}

export function resolveQueenAppearance(paletteId: TunedPuckPaletteId): QueenColorSpec {
  // Automatically shift the Queen's outer rim to brighter #FFE169 near warm/pinkish presets
  const shiftBright = paletteId === 'rose-slate' || paletteId === 'sapphire-amber';
  return {
    primary: '#C81E3A',
    rim: '#7F1224',
    highlight: '#FB7185',
    innerGoldRing: '#F5C542',
    outerGoldRing: shiftBright ? '#FFE169' : '#F5C542',
    centerFill: '#FFFBEB',
  };
}

/**
 * Resolves identical P1 & P2 coin colors + Queen ring for both devices
 * from `{ paletteId, swapped }`, completely independent of perspective flipping.
 */
export function resolveMatchPaletteState(
  paletteId?: string | null,
  swapped = false,
): ResolvedMatchPalette {
  const normalizedId = normalizePuckPaletteId(paletteId);
  const preset =
    TUNED_PUCK_PALETTES.find((p) => p.id === normalizedId) ?? TUNED_PUCK_PALETTES[0];
  const isSwapped = Boolean(swapped);
  return {
    paletteId: preset.id,
    preset,
    swapped: isSwapped,
    p1Color: isSwapped ? preset.p2 : preset.p1,
    p2Color: isSwapped ? preset.p1 : preset.p2,
    queen: resolveQueenAppearance(preset.id),
    chessUsesTraditionalPieces: preset.id === 'classic-ivory-ebony' && !isSwapped,
  };
}

export function parseMatchPalettePayload(raw: unknown): {
  paletteId: TunedPuckPaletteId;
  swapped: boolean;
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawId =
    typeof obj.paletteId === 'string'
      ? obj.paletteId
      : typeof obj.matchPaletteId === 'string'
        ? obj.matchPaletteId
        : null;
  if (!rawId) return null;
  return {
    paletteId: normalizePuckPaletteId(rawId),
    swapped: obj.swapped === true,
  };
}

/**
 * Returns a readable stroke/text/fill accent when rendering a player coin color
 * on either dark game arenas (chess/rope/airhockey/ttt) or cream boards (dots).
 */
export function getReadablePaletteAccent(
  spec: TunedCoinColorSpec,
  surface: 'dark' | 'light' = 'dark',
): string {
  if (surface === 'light') {
    // Ivory/Pearl would blend into pale cream boards — use their richer rim tone instead.
    return spec.isLightSurface ? spec.rim : spec.primary;
  }
  // Obsidian/Ebony/Charcoal dark bases need their bright specular highlight on dark backgrounds.
  const hex = spec.primary.replace('#', '');
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum < 0.25) return spec.highlight;
  }
  return spec.primary;
}
