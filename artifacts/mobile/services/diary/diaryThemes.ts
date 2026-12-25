/**
 * Stage 10A: Diary Theme Customization Engine.
 * Built-in light/dark/pastel/minimal/premium themes, paper styles, font sizing,
 * custom theme creation, and global or per-entry overrides persisted locally.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type DiaryPaperStyle = 'plain' | 'lined' | 'dotted' | 'grid';
export type DiaryFontScale = 'compact' | 'normal' | 'large';
export type DiaryHeadingStyle = 'serif' | 'editorial' | 'clean';
export type DiaryBorderStyle = 'subtle' | 'gold' | 'rose' | 'none';

export interface DiaryThemeDef {
  id: string;
  name: string;
  category: 'dark' | 'light' | 'pastel' | 'minimal' | 'premium' | 'custom';
  backgroundColors: [string, string];
  cardSurface: string;
  textColor: string;
  accentColor: string;
  paperStyle: DiaryPaperStyle;
  fontScale: DiaryFontScale;
  headingStyle?: DiaryHeadingStyle;
  borderStyle?: DiaryBorderStyle;
}

export interface DiaryThemePreferences {
  globalThemeId: string;
  perEntryThemeIds: Record<string, string>;
  customThemes: DiaryThemeDef[];
}

export const DIARY_THEMES_STORAGE_KEY = 'arya_diary_themes_v1';

export const BUILT_IN_DIARY_THEMES: DiaryThemeDef[] = [
  {
    id: 'midnight_plum',
    name: 'Midnight Plum',
    category: 'dark',
    backgroundColors: ['#130420', '#090211'],
    cardSurface: 'rgba(255,255,255,0.06)',
    textColor: '#FFF8ED',
    accentColor: '#F5D28A',
    paperStyle: 'plain',
    fontScale: 'normal',
    headingStyle: 'serif',
    borderStyle: 'gold',
  },
  {
    id: 'romantic_pink',
    name: 'Romantic Pink',
    category: 'dark',
    backgroundColors: ['#310B23', '#150311'],
    cardSurface: 'rgba(255, 90, 168, 0.11)',
    textColor: '#FFF1F7',
    accentColor: '#FF66B2',
    paperStyle: 'lined',
    fontScale: 'normal',
    headingStyle: 'editorial',
    borderStyle: 'rose',
  },
  {
    id: 'lavender_dreams',
    name: 'Lavender Dreams',
    category: 'pastel',
    backgroundColors: ['#EFE3FF', '#DDD0F8'],
    cardSurface: 'rgba(88, 28, 135, 0.08)',
    textColor: '#2E1065',
    accentColor: '#7E22CE',
    paperStyle: 'dotted',
    fontScale: 'normal',
    headingStyle: 'serif',
    borderStyle: 'subtle',
  },
  {
    id: 'warm_parchment',
    name: 'Warm Paper',
    category: 'light',
    backgroundColors: ['#FAF3E0', '#EFE3C8'],
    cardSurface: 'rgba(92,64,34,0.08)',
    textColor: '#2E1F11',
    accentColor: '#9A6B2F',
    paperStyle: 'lined',
    fontScale: 'normal',
    headingStyle: 'serif',
    borderStyle: 'gold',
  },
  {
    id: 'minimal_ivory',
    name: 'Minimal Ivory',
    category: 'light',
    backgroundColors: ['#FFFDF8', '#F4EFE6'],
    cardSurface: 'rgba(30, 41, 59, 0.05)',
    textColor: '#1E293B',
    accentColor: '#B45309',
    paperStyle: 'plain',
    fontScale: 'normal',
    headingStyle: 'clean',
    borderStyle: 'subtle',
  },
  {
    id: 'classic_journal',
    name: 'Classic Journal',
    category: 'premium',
    backgroundColors: ['#23160E', '#110A06'],
    cardSurface: 'rgba(234, 179, 8, 0.09)',
    textColor: '#FBF5EA',
    accentColor: '#F5C451',
    paperStyle: 'lined',
    fontScale: 'large',
    headingStyle: 'serif',
    borderStyle: 'gold',
  },
  {
    id: 'blush_pastel',
    name: 'Soft Pastel',
    category: 'pastel',
    backgroundColors: ['#FCE7F3', '#F5D0FE'],
    cardSurface: 'rgba(131,24,67,0.08)',
    textColor: '#4A1032',
    accentColor: '#BE185D',
    paperStyle: 'dotted',
    fontScale: 'normal',
    headingStyle: 'editorial',
    borderStyle: 'rose',
  },
  {
    id: 'obsidian_minimal',
    name: 'Obsidian Grid',
    category: 'minimal',
    backgroundColors: ['#0F172A', '#020617'],
    cardSurface: 'rgba(255,255,255,0.05)',
    textColor: '#F1F5F9',
    accentColor: '#38BDF8',
    paperStyle: 'grid',
    fontScale: 'compact',
    headingStyle: 'clean',
    borderStyle: 'subtle',
  },
  {
    id: 'velvet_gold',
    name: 'Velvet Gold',
    category: 'premium',
    backgroundColors: ['#241126', '#0D0611'],
    cardSurface: 'rgba(244,201,122,0.08)',
    textColor: '#FFF7E6',
    accentColor: '#F4C97A',
    paperStyle: 'lined',
    fontScale: 'large',
    headingStyle: 'serif',
    borderStyle: 'gold',
  },
];

export function createDefaultDiaryThemePrefs(): DiaryThemePreferences {
  return {
    globalThemeId: BUILT_IN_DIARY_THEMES[0].id,
    perEntryThemeIds: {},
    customThemes: [],
  };
}

export function getAllDiaryThemes(prefs: DiaryThemePreferences): DiaryThemeDef[] {
  return [...BUILT_IN_DIARY_THEMES, ...prefs.customThemes];
}

export function resolveDiaryTheme(
  prefs: DiaryThemePreferences,
  entryId?: string | null,
): DiaryThemeDef {
  const all = getAllDiaryThemes(prefs);
  const overrideId = entryId ? prefs.perEntryThemeIds[entryId] : undefined;
  if (overrideId) {
    const found = all.find((t) => t.id === overrideId);
    if (found) return found;
  }
  return all.find((t) => t.id === prefs.globalThemeId) ?? BUILT_IN_DIARY_THEMES[0];
}

export function sanitizeDiaryThemePrefs(raw: unknown): DiaryThemePreferences {
  const def = createDefaultDiaryThemePrefs();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<DiaryThemePreferences>;
  const customThemes = Array.isArray(r.customThemes)
    ? r.customThemes.filter(
        (t): t is DiaryThemeDef =>
          Boolean(t) &&
          typeof t === 'object' &&
          typeof t.id === 'string' &&
          typeof t.name === 'string' &&
          Array.isArray(t.backgroundColors) &&
          t.backgroundColors.length === 2,
      )
    : [];
  const allIds = new Set([...BUILT_IN_DIARY_THEMES, ...customThemes].map((t) => t.id));
  const perEntryThemeIds: Record<string, string> = {};
  if (r.perEntryThemeIds && typeof r.perEntryThemeIds === 'object') {
    for (const [entryId, themeId] of Object.entries(r.perEntryThemeIds)) {
      if (typeof themeId === 'string' && allIds.has(themeId)) {
        perEntryThemeIds[entryId] = themeId;
      }
    }
  }
  return {
    globalThemeId:
      typeof r.globalThemeId === 'string' && allIds.has(r.globalThemeId)
        ? r.globalThemeId
        : def.globalThemeId,
    perEntryThemeIds,
    customThemes,
  };
}

export async function loadDiaryThemePrefs(): Promise<DiaryThemePreferences> {
  try {
    const raw = await AsyncStorage.getItem(DIARY_THEMES_STORAGE_KEY);
    if (!raw) return createDefaultDiaryThemePrefs();
    return sanitizeDiaryThemePrefs(JSON.parse(raw));
  } catch {
    return createDefaultDiaryThemePrefs();
  }
}

export async function saveDiaryThemePrefs(prefs: DiaryThemePreferences): Promise<void> {
  await AsyncStorage.setItem(DIARY_THEMES_STORAGE_KEY, JSON.stringify(prefs)).catch(() => undefined);
}
