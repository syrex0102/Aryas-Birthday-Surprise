/**
 * Carrom Pool Equipment Catalog & Persistent Free-Upgrade Store.
 * All upgrades are 100% FREE (no coins required!) so players can freely upgrade
 * Strikers, unlock Powers, Pucks, Trails & Pockets as they like.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type EquipmentRarity = 'standard' | 'rare' | 'epic' | 'legendary';
export type EquipmentTab = 'strikers' | 'powers' | 'pucks' | 'trails' | 'pockets' | 'arenas';

export interface ArenaDef {
  id: 'classic' | 'royal' | 'walnut' | 'midnight';
  name: string;
  subtitle: string;
  rarity: EquipmentRarity;
  colors: [string, string];
  border: string;
}

export const CARROM_ARENAS: ReadonlyArray<ArenaDef> = [
  {
    id: 'classic',
    name: 'Wood Classic',
    subtitle: 'Traditional tournament teak',
    rarity: 'standard',
    colors: ['#731D11', '#380A05'],
    border: '#D97706',
  },
  {
    id: 'royal',
    name: 'Royal Walnut',
    subtitle: 'Deep sapphire & brass trim',
    rarity: 'rare',
    colors: ['#1E3A5F', '#0B1629'],
    border: '#60A5FA',
  },
  {
    id: 'walnut',
    name: 'Golden Maple',
    subtitle: 'Emerald club baize frame',
    rarity: 'epic',
    colors: ['#14532D', '#052E16'],
    border: '#34D399',
  },
  {
    id: 'midnight',
    name: 'Midnight Plum',
    subtitle: 'Project Arya rosewood edition',
    rarity: 'legendary',
    colors: ['#3B0764', '#10021E'],
    border: '#F472B6',
  },
];

export interface StrikerDef {
  id: string;
  name: string;
  rarity: EquipmentRarity;
  baseForce: number; // 1..15 segments
  baseAim: number;   // 1..15 segments
  baseTime: number;  // 1..15 segments
  maxLevel: number;
  powerGainPerUpgrade: number; // Collection Power gained per free upgrade
  primary: string;
  secondary: string;
  accent: string;
  ring: string;
}

export interface PowerDef {
  id: string;
  name: string;
  requiredPower: number;
  forceBonus: number;
  aimBonus: number;
  timeBonus: number;
  primary: string;
  secondary: string;
  glow: string;
}

export interface PuckDef {
  id: string;
  name: string;
  rarity: EquipmentRarity;
  whiteFill: [string, string, string];
  whiteRing: string;
  blackFill: [string, string, string];
  blackRing: string;
  previewFill: [string, string, string];
  previewStripe?: string;
}

export interface TrailDef {
  id: string;
  name: string;
  rarity: EquipmentRarity;
  colors: [string, string, string];
  particleColor: string;
  style: 'none' | 'glow' | 'flame' | 'stars' | 'electric' | 'stripes' | 'smoke' | 'confetti';
}

export interface PocketEffectDef {
  id: string;
  name: string;
  rarity: EquipmentRarity;
  outerColor: string;
  innerColor: string;
  ringColor: string;
  style: 'none' | 'fire' | 'jade' | 'mystic' | 'plasma' | 'spectral';
}

export const RARITY_META: Record<
  EquipmentRarity,
  { label: string; cardBg: [string, string]; border: string; glow?: string }
> = {
  standard: {
    label: 'STANDARD',
    cardBg: ['#8C5028', '#5E3217'],
    border: '#B87B4B',
  },
  rare: {
    label: 'RARE',
    cardBg: ['#DF7B2A', '#B24B12'],
    border: '#FDBA74',
  },
  epic: {
    label: 'EPIC',
    cardBg: ['#C2185B', '#7B1FA2'],
    border: '#F472B6',
    glow: '#FF4081',
  },
  legendary: {
    label: 'LEGENDARY',
    cardBg: ['#1E88E5', '#0D47A1'],
    border: '#67E8F9',
    glow: '#38BDF8',
  },
};

export const CARROM_STRIKERS: ReadonlyArray<StrikerDef> = [
  {
    id: 'spirit',
    name: 'Spirit',
    rarity: 'legendary',
    baseForce: 8,
    baseAim: 8,
    baseTime: 8,
    maxLevel: 10,
    powerGainPerUpgrade: 50,
    primary: '#34D399',
    secondary: '#064E3B',
    accent: '#A7F3D0',
    ring: '#10B981',
  },
  {
    id: 'crimson',
    name: 'Crimson',
    rarity: 'legendary',
    baseForce: 7,
    baseAim: 7,
    baseTime: 7,
    maxLevel: 10,
    powerGainPerUpgrade: 50,
    primary: '#F87171',
    secondary: '#450A0A',
    accent: '#FECACA',
    ring: '#EF4444',
  },
  {
    id: 'star',
    name: 'S.T.A.R.',
    rarity: 'standard',
    baseForce: 4,
    baseAim: 4,
    baseTime: 4,
    maxLevel: 10,
    powerGainPerUpgrade: 10,
    primary: '#22D3EE',
    secondary: '#0E7490',
    accent: '#E0F2FE',
    ring: '#06B6D4',
  },
  {
    id: 'pashmina',
    name: 'Pashmina',
    rarity: 'standard',
    baseForce: 5,
    baseAim: 4,
    baseTime: 4,
    maxLevel: 10,
    powerGainPerUpgrade: 10,
    primary: '#F59E0B',
    secondary: '#1D4ED8',
    accent: '#EC4899',
    ring: '#FACC15',
  },
  {
    id: 'sunshine',
    name: 'Sunshine',
    rarity: 'standard',
    baseForce: 4,
    baseAim: 4,
    baseTime: 3,
    maxLevel: 10,
    powerGainPerUpgrade: 10,
    primary: '#FFFBEB',
    secondary: '#D97706',
    accent: '#F59E0B',
    ring: '#FDE68A',
  },
  {
    id: 'blaze',
    name: 'Blaze',
    rarity: 'standard',
    baseForce: 3,
    baseAim: 3,
    baseTime: 3,
    maxLevel: 10,
    powerGainPerUpgrade: 10,
    primary: '#FFFFFF',
    secondary: '#EA580C',
    accent: '#FB923C',
    ring: '#FDBA74',
  },
  {
    id: 'darkness',
    name: 'Darkness',
    rarity: 'epic',
    baseForce: 7,
    baseAim: 6,
    baseTime: 6,
    maxLevel: 10,
    powerGainPerUpgrade: 25,
    primary: '#18181B',
    secondary: '#991B1B',
    accent: '#EF4444',
    ring: '#DC2626',
  },
  {
    id: 'arjun',
    name: 'Arjun',
    rarity: 'rare',
    baseForce: 4,
    baseAim: 5,
    baseTime: 4,
    maxLevel: 10,
    powerGainPerUpgrade: 15,
    primary: '#FFFFFF',
    secondary: '#B91C1C',
    accent: '#DC2626',
    ring: '#E5E7EB',
  },
  {
    id: 'sapphire',
    name: 'Sapphire',
    rarity: 'rare',
    baseForce: 5,
    baseAim: 6,
    baseTime: 5,
    maxLevel: 10,
    powerGainPerUpgrade: 15,
    primary: '#3B82F6',
    secondary: '#1E3A8A',
    accent: '#FFFFFF',
    ring: '#93C5FD',
  },
  {
    id: 'liz',
    name: 'Liz',
    rarity: 'rare',
    baseForce: 5,
    baseAim: 6,
    baseTime: 5,
    maxLevel: 10,
    powerGainPerUpgrade: 15,
    primary: '#FFFFFF',
    secondary: '#14532D',
    accent: '#16A34A',
    ring: '#86EFAC',
  },
  {
    id: 'helm',
    name: 'The Helm',
    rarity: 'rare',
    baseForce: 5,
    baseAim: 6,
    baseTime: 5,
    maxLevel: 10,
    powerGainPerUpgrade: 15,
    primary: '#2563EB',
    secondary: '#B45309',
    accent: '#FDE68A',
    ring: '#60A5FA',
  },
  {
    id: 'musafir',
    name: 'Musafir',
    rarity: 'rare',
    baseForce: 6,
    baseAim: 6,
    baseTime: 5,
    maxLevel: 10,
    powerGainPerUpgrade: 15,
    primary: '#1E3A5F',
    secondary: '#0F172A',
    accent: '#E2E8F0',
    ring: '#94A3B8',
  },
  {
    id: 'cane',
    name: 'Cane',
    rarity: 'rare',
    baseForce: 5,
    baseAim: 5,
    baseTime: 5,
    maxLevel: 10,
    powerGainPerUpgrade: 15,
    primary: '#ECFDF5',
    secondary: '#047857',
    accent: '#34D399',
    ring: '#A7F3D0',
  },
  {
    id: 'fortune',
    name: 'Fortune',
    rarity: 'rare',
    baseForce: 6,
    baseAim: 5,
    baseTime: 6,
    maxLevel: 10,
    powerGainPerUpgrade: 15,
    primary: '#6D28D9',
    secondary: '#B45309',
    accent: '#FDE047',
    ring: '#FACC15',
  },
  {
    id: 'ruby',
    name: 'Ruby',
    rarity: 'standard',
    baseForce: 4,
    baseAim: 4,
    baseTime: 4,
    maxLevel: 10,
    powerGainPerUpgrade: 10,
    primary: '#E11D48',
    secondary: '#881337',
    accent: '#FFE4E6',
    ring: '#FDA4AF',
  },
];

export const CARROM_POWERS: ReadonlyArray<PowerDef> = [
  { id: 'amethyst', name: 'Amethyst', requiredPower: 0, forceBonus: 0, aimBonus: 0, timeBonus: 1, primary: '#C084FC', secondary: '#7E22CE', glow: '#A855F7' },
  { id: 'spirit_pwr', name: 'Spirit', requiredPower: 0, forceBonus: 1, aimBonus: 1, timeBonus: 0, primary: '#A3E635', secondary: '#16A34A', glow: '#4ADE80' },
  { id: 'solaris', name: 'Solaris', requiredPower: 0, forceBonus: 1, aimBonus: 1, timeBonus: 1, primary: '#38BDF8', secondary: '#FACC15', glow: '#0EA5E9' },
  { id: 'gaia', name: 'Gaia', requiredPower: 50, forceBonus: 2, aimBonus: 1, timeBonus: 1, primary: '#EC4899', secondary: '#22C55E', glow: '#4ADE80' },
  { id: 'crystal', name: 'Crystal', requiredPower: 100, forceBonus: 2, aimBonus: 2, timeBonus: 1, primary: '#38BDF8', secondary: '#0369A1', glow: '#7DD3FC' },
  { id: 'target', name: 'Target', requiredPower: 160, forceBonus: 2, aimBonus: 2, timeBonus: 2, primary: '#FACC15', secondary: '#B45309', glow: '#FDE047' },
  { id: 'gem', name: 'Gem', requiredPower: 220, forceBonus: 3, aimBonus: 2, timeBonus: 2, primary: '#818CF8', secondary: '#4C1D95', glow: '#A78BFA' },
  { id: 'cosmos', name: 'Cosmos', requiredPower: 300, forceBonus: 3, aimBonus: 3, timeBonus: 2, primary: '#22D3EE', secondary: '#0E7490', glow: '#67E8F9' },
  { id: 'twilight', name: 'Twilight', requiredPower: 400, forceBonus: 3, aimBonus: 3, timeBonus: 3, primary: '#E879F9', secondary: '#6B21A8', glow: '#F472B6' },
];

export const CARROM_PUCKS: ReadonlyArray<PuckDef> = [
  {
    id: 'vervain',
    name: 'Vervain',
    rarity: 'standard',
    whiteFill: ['#C4B5FD', '#7C3AED', '#4C1D95'],
    whiteRing: '#A78BFA',
    blackFill: ['#64748B', '#1E293B', '#090D16'],
    blackRing: '#94A3B8',
    previewFill: ['#C4B5FD', '#7C3AED', '#4C1D95'],
  },
  {
    id: 'white',
    name: 'White',
    rarity: 'standard',
    whiteFill: ['#FFFFFF', '#F5E7CE', '#CBB084'],
    whiteRing: '#B08952',
    blackFill: ['#52525B', '#18181B', '#09090B'],
    blackRing: '#71717A',
    previewFill: ['#FFFFFF', '#F5E7CE', '#CBB084'],
  },
  {
    id: 'black',
    name: 'Black',
    rarity: 'standard',
    whiteFill: ['#FFFDF5', '#F3E3C6', '#C8AC7E'],
    whiteRing: '#A67E47',
    blackFill: ['#52525B', '#18181B', '#050507'],
    blackRing: '#52525B',
    previewFill: ['#52525B', '#1F2937', '#050507'],
  },
  {
    id: 'swathe',
    name: 'Swathe',
    rarity: 'rare',
    whiteFill: ['#BBF7D0', '#22C55E', '#14532D'],
    whiteRing: '#15803D',
    blackFill: ['#334155', '#0F172A', '#020617'],
    blackRing: '#22C55E',
    previewFill: ['#BBF7D0', '#22C55E', '#14532D'],
    previewStripe: '#052E16',
  },
  {
    id: 'iris',
    name: 'Iris',
    rarity: 'standard',
    whiteFill: ['#FDE68A', '#F59E0B', '#B45309'],
    whiteRing: '#FCD34D',
    blackFill: ['#52525B', '#1E1B18', '#09090B'],
    blackRing: '#D97706',
    previewFill: ['#FDE68A', '#F59E0B', '#B45309'],
  },
  {
    id: 'aqua',
    name: 'Aqua',
    rarity: 'epic',
    whiteFill: ['#BAE6FD', '#0EA5E9', '#0369A1'],
    whiteRing: '#7DD3FC',
    blackFill: ['#334155', '#0F172A', '#020617'],
    blackRing: '#38BDF8',
    previewFill: ['#BAE6FD', '#0EA5E9', '#0369A1'],
  },
  {
    id: 'enchant',
    name: 'Enchant',
    rarity: 'rare',
    whiteFill: ['#FDE047', '#F59E0B', '#B45309'],
    whiteRing: '#DC2626',
    blackFill: ['#451A03', '#1C1917', '#09090B'],
    blackRing: '#FACC15',
    previewFill: ['#FEF08A', '#EAB308', '#A16207'],
    previewStripe: '#B91C1C',
  },
  {
    id: 'stardust',
    name: 'Stardust',
    rarity: 'epic',
    whiteFill: ['#E2E8F0', '#CBD5E1', '#64748B'],
    whiteRing: '#2563EB',
    blackFill: ['#334155', '#1E293B', '#020617'],
    blackRing: '#60A5FA',
    previewFill: ['#F1F5F9', '#CBD5E1', '#94A3B8'],
    previewStripe: '#2563EB',
  },
  {
    id: 'oscar',
    name: 'Oscar',
    rarity: 'standard',
    whiteFill: ['#D9F99D', '#84CC16', '#3F6212'],
    whiteRing: '#4D7C0F',
    blackFill: ['#3F3F46', '#18181B', '#09090B'],
    blackRing: '#84CC16',
    previewFill: ['#D9F99D', '#84CC16', '#3F6212'],
    previewStripe: '#3F6212',
  },
];

export const CARROM_TRAILS: ReadonlyArray<TrailDef> = [
  { id: 'none', name: 'No Trail', rarity: 'standard', colors: ['transparent', 'transparent', 'transparent'], particleColor: 'transparent', style: 'none' },
  { id: 'verdant', name: 'Verdant', rarity: 'standard', colors: ['#86EFAC', '#22C55E', '#15803D'], particleColor: '#D9F99D', style: 'glow' },
  { id: 'burst', name: 'Burst', rarity: 'standard', colors: ['#FDE047', '#F97316', '#EA580C'], particleColor: '#FEF08A', style: 'flame' },
  { id: 'wanderlust', name: 'Wanderlust', rarity: 'rare', colors: ['#D6A276', '#92400E', '#451A03'], particleColor: '#FDE68A', style: 'stripes' },
  { id: 'death', name: 'Death', rarity: 'rare', colors: ['#EF4444', '#7F1D1D', '#09090B'], particleColor: '#F87171', style: 'smoke' },
  { id: 'flame', name: 'Flame', rarity: 'rare', colors: ['#FEF08A', '#F97316', '#DC2626'], particleColor: '#FDE047', style: 'flame' },
  { id: 'pennon', name: 'Pennon', rarity: 'rare', colors: ['#FFFFFF', '#22C55E', '#2563EB'], particleColor: '#BAE6FD', style: 'stripes' },
  { id: 'haunted', name: 'Haunted', rarity: 'rare', colors: ['#99F6E4', '#0D9488', '#0F172A'], particleColor: '#5EEAD4', style: 'smoke' },
  { id: 'hellfire', name: 'Hellfire', rarity: 'rare', colors: ['#FCA5A5', '#991B1B', '#18181B'], particleColor: '#FACC15', style: 'flame' },
  { id: 'moonlit', name: 'Moonlit', rarity: 'rare', colors: ['#E9D5FF', '#9333EA', '#3B0764'], particleColor: '#FFFFFF', style: 'stars' },
  { id: 'glitterfall', name: 'Glitterfall', rarity: 'rare', colors: ['#60A5FA', '#1D4ED8', '#172554'], particleColor: '#FACC15', style: 'stars' },
  { id: 'locomotive', name: 'Locomotive', rarity: 'rare', colors: ['#FFFFFF', '#D97706', '#991B1B'], particleColor: '#FDE68A', style: 'confetti' },
  { id: 'sonic', name: 'Sonic', rarity: 'rare', colors: ['#67E8F9', '#0284C7', '#0C4A6E'], particleColor: '#FFFFFF', style: 'electric' },
  { id: 'goldfire', name: 'Goldfire', rarity: 'rare', colors: ['#FEF08A', '#EAB308', '#92400E'], particleColor: '#FFFFFF', style: 'flame' },
  { id: 'sparkle', name: 'Sparkle', rarity: 'rare', colors: ['#FBCFE8', '#EC4899', '#831843'], particleColor: '#FFFBEB', style: 'stars' },
];

export const CARROM_POCKETS: ReadonlyArray<PocketEffectDef> = [
  { id: 'none', name: 'No Pocket Effect', rarity: 'standard', outerColor: '#000000', innerColor: '#000000', ringColor: 'transparent', style: 'none' },
  { id: 'firestarter', name: 'Firestarter', rarity: 'standard', outerColor: '#DC2626', innerColor: '#FEF08A', ringColor: '#F97316', style: 'fire' },
  { id: 'jade', name: 'Jade Echo', rarity: 'rare', outerColor: '#15803D', innerColor: '#4ADE80', ringColor: '#22C55E', style: 'jade' },
  { id: 'mystic', name: 'Mystic', rarity: 'epic', outerColor: '#7E22CE', innerColor: '#FEF08A', ringColor: '#C084FC', style: 'mystic' },
  { id: 'plasma', name: 'Plasma', rarity: 'epic', outerColor: '#2563EB', innerColor: '#F472B6', ringColor: '#38BDF8', style: 'plasma' },
  { id: 'spectral', name: 'Spectral', rarity: 'legendary', outerColor: '#0E7490', innerColor: '#A5F3FC', ringColor: '#67E8F9', style: 'spectral' },
];

export interface CarromEquipmentState {
  equippedStrikerId: string;
  equippedPowerId: string;
  equippedPuckId: string;
  equippedTrailId: string;
  equippedPocketId: string;
  equippedArenaId?: 'classic' | 'royal' | 'walnut' | 'midnight';
  /** Striker ID -> current level (1..maxLevel) — ALWAYS free to upgrade! */
  strikerLevels: Record<string, number>;
  /** Total accumulated Collection Power from free upgrades */
  collectionPower: number;
  /** Unlocked bonus powers (in addition to threshold unlocks) */
  unlockedPowerIds: string[];
  /** Bonus free claims counter */
  dailyRewardsClaimed: number;
}

const STORAGE_KEY = 'arya_carrom_equipment_v2';

export function createDefaultEquipmentState(): CarromEquipmentState {
  const levels: Record<string, number> = {};
  for (const s of CARROM_STRIKERS) levels[s.id] = 1;
  return {
    equippedStrikerId: 'sunshine',
    equippedPowerId: 'solaris',
    equippedPuckId: 'white',
    equippedTrailId: 'none',
    equippedPocketId: 'none',
    equippedArenaId: 'classic',
    strikerLevels: levels,
    collectionPower: 10,
    unlockedPowerIds: ['amethyst', 'spirit_pwr', 'solaris'],
    dailyRewardsClaimed: 0,
  };
}

export function getStrikerStats(
  striker: StrikerDef,
  level: number,
  power?: PowerDef | null,
): { force: number; aim: number; time: number; powerForceBonus: number; powerAimBonus: number; powerTimeBonus: number } {
  const lvGain = Math.max(0, level - 1);
  // Every upgrade level raises stats cleanly so players always feel slight Force & Aim gains
  const baseF = Math.min(15, striker.baseForce + Math.ceil(lvGain * 0.85));
  const baseA = Math.min(15, striker.baseAim + Math.ceil(lvGain * 0.85));
  const baseT = Math.min(15, striker.baseTime + Math.ceil(lvGain * 0.75));
  const pf = power ? power.forceBonus : 0;
  const pa = power ? power.aimBonus : 0;
  const pt = power ? power.timeBonus : 0;
  return {
    force: Math.min(15, baseF + pf),
    aim: Math.min(15, baseA + pa),
    time: Math.min(15, baseT + pt),
    powerForceBonus: pf,
    powerAimBonus: pa,
    powerTimeBonus: pt,
  };
}

export async function loadCarromEquipment(): Promise<CarromEquipmentState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultEquipmentState();
    const parsed = JSON.parse(raw) as Partial<CarromEquipmentState>;
    const def = createDefaultEquipmentState();
    return {
      ...def,
      ...parsed,
      strikerLevels: { ...def.strikerLevels, ...(parsed.strikerLevels ?? {}) },
      unlockedPowerIds: Array.isArray(parsed.unlockedPowerIds) ? parsed.unlockedPowerIds : def.unlockedPowerIds,
    };
  } catch {
    return createDefaultEquipmentState();
  }
}

export async function saveCarromEquipment(state: CarromEquipmentState): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Non-fatal
  }
}

/**
 * Single source of truth for puck visual appearance across inventory cards,
 * profile/HUD badges, lobbies, private rooms, and active gameplay boards.
 * Ensures a selected green puck (e.g. Oscar or Swathe) never falls back to white.
 */
export interface ResolvedPuckAppearance {
  puck: PuckDef;
  whiteBase: string;
  whiteBorder: string;
  whiteRidge: string;
  whiteCenter: string;
  blackBase: string;
  blackBorder: string;
  blackRidge: string;
  blackCenter: string;
  stripeColor?: string;
}

export function resolvePuckDef(puckId?: string | null): PuckDef {
  if (!puckId) return CARROM_PUCKS[1]; // classic white/black
  return CARROM_PUCKS.find((p) => p.id === puckId) ?? CARROM_PUCKS[1];
}

export function resolvePuckAppearance(puckId?: string | null): ResolvedPuckAppearance {
  const puck = resolvePuckDef(puckId);
  if (puck.id === 'white') {
    return {
      puck,
      whiteBase: '#FBF3E2',
      whiteBorder: '#8B6235',
      whiteRidge: '#C8A574',
      whiteCenter: '#FFFDF7',
      blackBase: '#1F2329',
      blackBorder: '#090A0C',
      blackRidge: '#525866',
      blackCenter: '#3A404B',
    };
  }
  if (puck.id === 'black') {
    return {
      puck,
      whiteBase: '#1F2329',
      whiteBorder: '#090A0C',
      whiteRidge: '#71717A',
      whiteCenter: '#3A404B',
      blackBase: '#FBF3E2',
      blackBorder: '#8B6235',
      blackRidge: '#C8A574',
      blackCenter: '#FFFDF7',
    };
  }
  return {
    puck,
    whiteBase: puck.whiteFill[1],
    whiteBorder: puck.whiteFill[2],
    whiteRidge: puck.whiteRing,
    whiteCenter: puck.whiteFill[0],
    blackBase: puck.blackFill[1],
    blackBorder: puck.blackFill[2],
    blackRidge: puck.blackRing,
    blackCenter: puck.blackFill[0],
    stripeColor: puck.previewStripe,
  };
}

/**
 * Legacy helper kept for backward compatibility (Collection Power banner removed from UI).
 */
export function getNextPowerMilestone(current: number): { target: number; level: number } {
  const thresholds = [50, 100, 160, 220, 300, 400, 500, 650, 800, 1000];
  for (let i = 0; i < thresholds.length; i += 1) {
    if (current < thresholds[i]) {
      return { target: thresholds[i], level: i + 10 };
    }
  }
  const extra = Math.ceil((current + 1) / 200) * 200;
  return { target: extra, level: 20 + Math.floor(current / 200) };
}
