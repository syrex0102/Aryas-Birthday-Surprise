/**
 * Unified Couple Avatar data model shared across:
 *   - Together Mode hub
 *   - Avatar Studio customizer
 *   - Cooperative Interactive Love Story
 *   - Shared Mini-World environments
 */

export type AvatarSlot = 'anup' | 'arya';

export type AvatarHairStyle =
  | 'quiff'
  | 'messy'
  | 'classic'
  | 'sidepart'
  | 'wavy_long'
  | 'bun_jasmine'
  | 'ponytail'
  | 'bob_soft';

export type AvatarOutfitStyle =
  | 'saree'
  | 'kurta'
  | 'hoodie'
  | 'jacket'
  | 'sweater'
  | 'dress'
  | 'shirt'
  | 'anarkali';

export type AvatarAccessory =
  | 'none'
  | 'glasses'
  | 'bindi_jhumka'
  | 'jasmine_hair'
  | 'watch'
  | 'necklace'
  | 'headphones'
  | 'rose_pin';

export type AvatarShoeStyle = 'sneakers' | 'loafers' | 'flats' | 'boots' | 'heels';

export type AvatarExpression =
  | 'smile'
  | 'happy'
  | 'love'
  | 'shy'
  | 'wink'
  | 'calm'
  | 'excited'
  | 'sleepy';

export type AvatarPose = 'relaxed' | 'wave' | 'heart' | 'sit' | 'walk' | 'hug';

export interface CoupleAvatarConfig {
  slot: AvatarSlot;
  displayName: string;
  genderPresentation: 'male' | 'female';
  skinTone: string;
  hairStyle: AvatarHairStyle;
  hairColor: string;
  eyeColor: string;
  eyeShape: 'round' | 'almond' | 'smiling';
  blushIntensity: number; // 0..1
  outfitStyle: AvatarOutfitStyle;
  outfitPrimaryColor: string;
  outfitAccentColor: string;
  bottomColor: string;
  accessory: AvatarAccessory;
  shoeStyle: AvatarShoeStyle;
  shoeColor: string;
  expression: AvatarExpression;
  pose: AvatarPose;
}

export const SKIN_TONES: ReadonlyArray<{ id: string; label: string; hex: string }> = [
  { id: 'porcelain', label: 'Porcelain', hex: '#F9E1D0' },
  { id: 'ivory', label: 'Warm Ivory', hex: '#F0C9AC' },
  { id: 'wheatish', label: 'Wheatish', hex: '#DEAA83' },
  { id: 'honey', label: 'Honey', hex: '#C98E63' },
  { id: 'caramel', label: 'Caramel', hex: '#AD6F48' },
  { id: 'espresso', label: 'Deep Bronze', hex: '#7D4B30' },
] as const;

export const HAIR_COLORS: ReadonlyArray<{ id: string; label: string; hex: string }> = [
  { id: 'obsidian', label: 'Jet Black', hex: '#1B1620' },
  { id: 'espresso', label: 'Dark Espresso', hex: '#2F1F1B' },
  { id: 'chestnut', label: 'Chestnut', hex: '#543124' },
  { id: 'auburn', label: 'Auburn Rose', hex: '#73302D' },
  { id: 'honey_brown', label: 'Warm Brown', hex: '#7F5233' },
  { id: 'midnight_plum', label: 'Plum Tint', hex: '#3B1E44' },
  { id: 'ash_slate', label: 'Ash Slate', hex: '#4B4E5C' },
  { id: 'rose_gold', label: 'Rose Highlight', hex: '#A45B6E' },
] as const;

export const EYE_COLORS: ReadonlyArray<{ id: string; hex: string }> = [
  { id: 'dark_brown', hex: '#2B1B17' },
  { id: 'amber', hex: '#6E3F1D' },
  { id: 'hazel', hex: '#5A502D' },
  { id: 'midnight', hex: '#24293D' },
  { id: 'violet', hex: '#4A2B66' },
] as const;

export const OUTFIT_COLORS: ReadonlyArray<{ id: string; label: string; primary: string; accent: string }> = [
  { id: 'royal_violet', label: 'Royal Violet', primary: '#6D28D9', accent: '#F5D28A' },
  { id: 'crimson_silk', label: 'Crimson Silk', primary: '#BE123C', accent: '#FDE68A' },
  { id: 'rose_velvet', label: 'Rose Velvet', primary: '#D92D8A', accent: '#FFE4EC' },
  { id: 'midnight_navy', label: 'Midnight Navy', primary: '#1E3A8A', accent: '#CBD5E1' },
  { id: 'emerald', label: 'Emerald', primary: '#047857', accent: '#FDE68A' },
  { id: 'blush_peach', label: 'Blush Peach', primary: '#E88DA9', accent: '#FFF5E1' },
  { id: 'ivory_gold', label: 'Ivory Gold', primary: '#F5E6D3', accent: '#D97706' },
  { id: 'obsidian', label: 'Obsidian', primary: '#1F2330', accent: '#F472B6' },
] as const;

export const SHOE_COLORS: ReadonlyArray<string> = [
  '#1C1917',
  '#F5F5F4',
  '#7C2D12',
  '#BE185D',
  '#D97706',
  '#334155',
];

export const HAIR_STYLES: ReadonlyArray<{ id: AvatarHairStyle; label: string }> = [
  { id: 'quiff', label: 'Quiff' },
  { id: 'messy', label: 'Textured' },
  { id: 'classic', label: 'Classic' },
  { id: 'sidepart', label: 'Side Part' },
  { id: 'wavy_long', label: 'Wavy Long' },
  { id: 'bun_jasmine', label: 'Bun' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'bob_soft', label: 'Soft Bob' },
];

export const OUTFIT_STYLES: ReadonlyArray<{ id: AvatarOutfitStyle; label: string }> = [
  { id: 'saree', label: 'Saree' },
  { id: 'kurta', label: 'Kurta' },
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'jacket', label: 'Jacket' },
  { id: 'sweater', label: 'Sweater' },
  { id: 'dress', label: 'Dress' },
  { id: 'shirt', label: 'Shirt' },
  { id: 'anarkali', label: 'Anarkali' },
];

export const ACCESSORY_OPTIONS: ReadonlyArray<{ id: AvatarAccessory; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'bindi_jhumka', label: 'Bindi & Jhumka' },
  { id: 'jasmine_hair', label: 'Jasmine' },
  { id: 'necklace', label: 'Pearl Chain' },
  { id: 'watch', label: 'Watch' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'rose_pin', label: 'Rose Pin' },
];

export const EXPRESSION_OPTIONS: ReadonlyArray<{ id: AvatarExpression; label: string; emoji: string }> = [
  { id: 'smile', label: 'Smile', emoji: '😊' },
  { id: 'happy', label: 'Joyful', emoji: '😄' },
  { id: 'love', label: 'In Love', emoji: '😍' },
  { id: 'shy', label: 'Shy', emoji: '☺️' },
  { id: 'wink', label: 'Wink', emoji: '😉' },
  { id: 'calm', label: 'Serene', emoji: '😌' },
  { id: 'excited', label: 'Excited', emoji: '🤩' },
  { id: 'sleepy', label: 'Cozy', emoji: '😴' },
];

export const POSE_OPTIONS: ReadonlyArray<{ id: AvatarPose; label: string }> = [
  { id: 'relaxed', label: 'Stand' },
  { id: 'wave', label: 'Wave' },
  { id: 'heart', label: 'Heart' },
  { id: 'sit', label: 'Sit' },
  { id: 'walk', label: 'Stroll' },
  { id: 'hug', label: 'Warm Hug' },
];

export function createDefaultAvatar(slot: AvatarSlot): CoupleAvatarConfig {
  if (slot === 'anup') {
    return {
      slot: 'anup',
      displayName: 'Anup',
      genderPresentation: 'male',
      skinTone: '#DEAA83',
      hairStyle: 'quiff',
      hairColor: '#1B1620',
      eyeColor: '#2B1B17',
      eyeShape: 'round',
      blushIntensity: 0.18,
      outfitStyle: 'jacket',
      outfitPrimaryColor: '#1F2330',
      outfitAccentColor: '#F5D28A',
      bottomColor: '#181A24',
      accessory: 'watch',
      shoeStyle: 'sneakers',
      shoeColor: '#F5F5F4',
      expression: 'smile',
      pose: 'relaxed',
    };
  }
  return {
    slot: 'arya',
    displayName: 'Arya',
    genderPresentation: 'female',
    skinTone: '#F0C9AC',
    hairStyle: 'bun_jasmine',
    hairColor: '#1B1620',
    eyeColor: '#2B1B17',
    eyeShape: 'almond',
    blushIntensity: 0.55,
    outfitStyle: 'saree',
    outfitPrimaryColor: '#6D28D9',
    outfitAccentColor: '#F5D28A',
    bottomColor: '#4C1D95',
    accessory: 'bindi_jhumka',
    shoeStyle: 'flats',
    shoeColor: '#D97706',
    expression: 'smile',
    pose: 'relaxed',
  };
}

export function sanitizeAvatarConfig(
  slot: AvatarSlot,
  raw: unknown,
): CoupleAvatarConfig {
  const base = createDefaultAvatar(slot);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, fb: string) => (typeof v === 'string' && v.trim() ? v.trim() : fb);
  const validHex = (v: unknown, fb: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fb;
  const inList = <T extends string>(v: unknown, list: readonly T[], fb: T): T =>
    typeof v === 'string' && list.includes(v as T) ? (v as T) : fb;

  return {
    slot,
    displayName: str(r.displayName, base.displayName).slice(0, 24),
    genderPresentation: r.genderPresentation === 'male' || r.genderPresentation === 'female' ? r.genderPresentation : base.genderPresentation,
    skinTone: validHex(r.skinTone, base.skinTone),
    hairStyle: inList(r.hairStyle, HAIR_STYLES.map((h) => h.id), base.hairStyle),
    hairColor: validHex(r.hairColor, base.hairColor),
    eyeColor: validHex(r.eyeColor, base.eyeColor),
    eyeShape: inList(r.eyeShape, ['round', 'almond', 'smiling'] as const, base.eyeShape),
    blushIntensity:
      typeof r.blushIntensity === 'number' && Number.isFinite(r.blushIntensity)
        ? Math.max(0, Math.min(1, r.blushIntensity))
        : base.blushIntensity,
    outfitStyle: inList(r.outfitStyle, OUTFIT_STYLES.map((o) => o.id), base.outfitStyle),
    outfitPrimaryColor: validHex(r.outfitPrimaryColor, base.outfitPrimaryColor),
    outfitAccentColor: validHex(r.outfitAccentColor, base.outfitAccentColor),
    bottomColor: validHex(r.bottomColor, base.bottomColor),
    accessory: inList(r.accessory, ACCESSORY_OPTIONS.map((a) => a.id), base.accessory),
    shoeStyle: inList(r.shoeStyle, ['sneakers', 'loafers', 'flats', 'boots', 'heels'] as const, base.shoeStyle),
    shoeColor: validHex(r.shoeColor, base.shoeColor),
    expression: inList(r.expression, EXPRESSION_OPTIONS.map((e) => e.id), base.expression),
    pose: inList(r.pose, POSE_OPTIONS.map((p) => p.id), base.pose),
  };
}
