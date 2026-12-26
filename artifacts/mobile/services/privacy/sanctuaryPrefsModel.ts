export type PersonalizationAccentId = 'rose' | 'orchid' | 'gold' | 'aqua' | 'crimson' | 'sky';
export type PersonalizationBackdropId = 'plum' | 'aurora' | 'midnight' | 'crimson';
export type PersonalizationAvatarId =
  | 'couple-heart'
  | 'moon-star'
  | 'lotus'
  | 'vinyl'
  | 'royal-crown'
  | 'monogram'
  | 'embrace'
  | 'infinity'
  | 'custom-photo';

export interface PersonalizationAccentDef {
  id: PersonalizationAccentId;
  label: string;
  primary: string;
  secondary: string;
  /** Saturated darker stop safe for white text in Light & Pastel CTA fills. */
  lightPrimary: string;
  lightSecondary: string;
}

export interface PersonalizationBackdropDef {
  id: PersonalizationBackdropId;
  label: string;
  darkColors: readonly [string, string, string, string];
  lightColors: readonly [string, string, string, string];
}

export interface PersonalizationAvatarDef {
  id: PersonalizationAvatarId;
  label: string;
  subtitle: string;
  glyph: string;
  ringColors: readonly [string, string];
}

export const PERSONALIZATION_ACCENTS: readonly PersonalizationAccentDef[] = [
  {
    id: 'rose',
    label: 'Rose Pink',
    primary: '#FF5AA8',
    secondary: '#D62482',
    lightPrimary: '#DB2777',
    lightSecondary: '#9D174D',
  },
  {
    id: 'orchid',
    label: 'Orchid Violet',
    primary: '#C084FC',
    secondary: '#7E22CE',
    lightPrimary: '#9333EA',
    lightSecondary: '#6B21A8',
  },
  {
    id: 'gold',
    label: 'Warm Gold',
    primary: '#F5D28A',
    secondary: '#D97706',
    lightPrimary: '#B45309',
    lightSecondary: '#92400E',
  },
  {
    id: 'aqua',
    label: 'Emerald Mint',
    primary: '#2DD4BF',
    secondary: '#0F766E',
    lightPrimary: '#0F766E',
    lightSecondary: '#115E59',
  },
  {
    id: 'crimson',
    label: 'Velvet Crimson',
    primary: '#FB7185',
    secondary: '#BE123C',
    lightPrimary: '#E11D48',
    lightSecondary: '#9F1239',
  },
  {
    id: 'sky',
    label: 'Celestial Sky',
    primary: '#38BDF8',
    secondary: '#2563EB',
    lightPrimary: '#0369A1',
    lightSecondary: '#075985',
  },
];

export const PERSONALIZATION_BACKDROPS: readonly PersonalizationBackdropDef[] = [
  {
    id: 'plum',
    label: 'Royal Plum',
    darkColors: ['#1D0436', '#0D0018', '#160228', '#0D0018'],
    lightColors: ['#FCE7F3', '#F5E8FF', '#FDEBF5', '#F3E8FF'],
  },
  {
    id: 'aurora',
    label: 'Aurora Velvet',
    darkColors: ['#102A3A', '#090C1C', '#1F0C38', '#070812'],
    lightColors: ['#ECFEFF', '#EEF2FF', '#FCE7F3', '#F0FDFA'],
  },
  {
    id: 'midnight',
    label: 'Deep Obsidian',
    darkColors: ['#0F172A', '#060914', '#1E1B4B', '#03050C'],
    lightColors: ['#F8FAFC', '#EFF6FF', '#F1F5F9', '#E0F2FE'],
  },
  {
    id: 'crimson',
    label: 'Candlelit Rose',
    darkColors: ['#34071B', '#14020C', '#240529', '#0B010A'],
    lightColors: ['#FFF1F2', '#FFE4E6', '#FCE7F3', '#FFF5F7'],
  },
];

export const PERSONALIZATION_AVATARS: readonly PersonalizationAvatarDef[] = [
  { id: 'couple-heart', label: 'Heart Seal', subtitle: 'Wax double heart', glyph: '♥', ringColors: ['#FF5AA8', '#9333EA'] },
  { id: 'moon-star', label: 'Crescent', subtitle: 'Moon & star', glyph: '☾', ringColors: ['#F5D28A', '#D97706'] },
  { id: 'lotus', label: 'Bloom', subtitle: 'Petal crest', glyph: '❀', ringColors: ['#FB7185', '#DB2777'] },
  { id: 'vinyl', label: 'Melody', subtitle: 'Musical pulse', glyph: '♫', ringColors: ['#38BDF8', '#4F46E5'] },
  { id: 'royal-crown', label: 'Royal Crowns', subtitle: 'Paired crowns', glyph: '♛', ringColors: ['#FDE68A', '#B45309'] },
  { id: 'monogram', label: 'Monogram', subtitle: 'Couple initials', glyph: 'A&A', ringColors: ['#F472B6', '#C026D3'] },
  { id: 'embrace', label: 'Couple Seal', subtitle: 'Two silhouettes', glyph: '♡', ringColors: ['#FB7185', '#9333EA'] },
  { id: 'infinity', label: 'Infinity', subtitle: 'Interlocked ring', glyph: '∞', ringColors: ['#A78BFA', '#EC4899'] },
  { id: 'custom-photo', label: 'Custom Photo', subtitle: 'Your photo frame', glyph: '📷', ringColors: ['#2DD4BF', '#0D9488'] },
];

export function resolveAccentDef(id?: string): PersonalizationAccentDef {
  return PERSONALIZATION_ACCENTS.find((a) => a.id === id) ?? PERSONALIZATION_ACCENTS[0];
}

export function resolveBackdropDef(id?: string): PersonalizationBackdropDef {
  return PERSONALIZATION_BACKDROPS.find((b) => b.id === id) ?? PERSONALIZATION_BACKDROPS[0];
}

export function resolveAvatarDef(id?: string): PersonalizationAvatarDef {
  return PERSONALIZATION_AVATARS.find((a) => a.id === id) ?? PERSONALIZATION_AVATARS[0];
}

export interface SanctuaryAppPrefs {
  reduceMotion: boolean;
  highContrastBorders: boolean;
  largeTouchTargets: boolean;
  hapticsEnabled: boolean;
  hasSeenFirstUseGuide: boolean;
  avatarPresetId: PersonalizationAvatarId;
  avatarMonogram?: string;
  customAvatarPhotoUri?: string | null;
  customAvatarPhotoZoom?: number;
  customAvatarPhotoOffsetX?: number;
  customAvatarPhotoOffsetY?: number;
  accentColorId: PersonalizationAccentId;
  backdropStyle: PersonalizationBackdropId;
  visualEffectsEnabled: boolean;
  soundEffectsEnabled: boolean;
}

export const DEFAULT_SANCTUARY_PREFS: SanctuaryAppPrefs = {
  reduceMotion: false,
  highContrastBorders: false,
  largeTouchTargets: false,
  hapticsEnabled: true,
  hasSeenFirstUseGuide: false,
  avatarPresetId: 'couple-heart',
  avatarMonogram: 'A & A',
  customAvatarPhotoUri: null,
  customAvatarPhotoZoom: 1,
  customAvatarPhotoOffsetX: 0,
  customAvatarPhotoOffsetY: 0,
  accentColorId: 'rose',
  backdropStyle: 'plum',
  visualEffectsEnabled: true,
  soundEffectsEnabled: true,
};
