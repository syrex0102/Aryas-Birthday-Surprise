import {
  DEFAULT_SANCTUARY_PREFS,
  resolveAccentDef,
  resolveBackdropDef,
  type PersonalizationAccentId,
  type SanctuaryAppPrefs,
} from '../privacy/sanctuaryPrefsModel.ts';

export type SanctuaryThemeMode = 'dark' | 'light';

export interface SanctuaryThemeTokens {
  mode: SanctuaryThemeMode;
  isDark: boolean;
  isLight: boolean;
  accentId: PersonalizationAccentId;
  accentLabel: string;
  accentPrimary: string;
  accentSecondary: string;
  accentGradient: readonly [string, string];
  textOnAccent: string;
  accentSoftBg: string;
  accentBorder: string;
  accentChipText: string;

  bgPage: string;
  backdropColors: readonly [string, string, string, string];
  surfaceCard: string;
  surfaceCardGradient: readonly [string, string];
  surfaceCardStrongGradient: readonly [string, string, string];
  surfaceElevated: string;
  surfaceGlass: string;
  surfaceNav: string;
  surfaceNavBorder: string;
  surfaceModalBackdrop: string;
  surfaceModalSheet: string;
  surfaceInput: string;
  surfaceInputBorder: string;
  borderSubtle: string;
  borderStrong: string;
  divider: string;

  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  placeholderText: string;

  badgeBg: string;
  badgeBorder: string;
  badgeText: string;

  goldAccent: string;
  successTint: string;
  successText: string;
  dangerTint: string;
  dangerText: string;

  musicCardGradient: readonly [string, string, string];
  miniPlayerGradient: readonly [string, string];
  miniPlayerTint: string;
  bottomDockGradient: readonly [string, string];
  bottomNavInactiveText: string;
  bottomNavActiveText: string;
  bottomNavActivePillBg: string;
  bottomNavActivePillBorder: string;

  shadowSoft: string;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => `${c}${c}`).join('') : clean.slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function computeHexContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickReadableTextOnHex(backgroundHex: string): '#FFFFFF' | '#230D1B' {
  const whiteContrast = computeHexContrastRatio('#FFFFFF', backgroundHex);
  const inkContrast = computeHexContrastRatio('#230D1B', backgroundHex);
  return whiteContrast >= 4.5 || whiteContrast >= inkContrast ? '#FFFFFF' : '#230D1B';
}

export function resolveSanctuaryThemeTokens(
  mode: SanctuaryThemeMode,
  prefs: Pick<
    SanctuaryAppPrefs,
    'accentColorId' | 'backdropStyle' | 'highContrastBorders' | 'visualEffectsEnabled'
  > = DEFAULT_SANCTUARY_PREFS,
): SanctuaryThemeTokens {
  const isLight = mode === 'light';
  const accent = resolveAccentDef(prefs.accentColorId);
  const backdrop = resolveBackdropDef(prefs.backdropStyle);
  const backdropColors = isLight ? backdrop.lightColors : backdrop.darkColors;
  const highBorder = Boolean(prefs.highContrastBorders);

  const ctaStart = isLight ? accent.lightPrimary : accent.secondary;
  const ctaEnd = isLight ? accent.lightSecondary : accent.secondary;
  const textOnAccent = pickReadableTextOnHex(ctaStart);

  if (isLight) {
    return {
      mode,
      isDark: false,
      isLight: true,
      accentId: accent.id,
      accentLabel: accent.label,
      accentPrimary: accent.lightPrimary,
      accentSecondary: accent.lightSecondary,
      accentGradient: [ctaStart, ctaEnd],
      textOnAccent,
      accentSoftBg: `${accent.lightPrimary}18`,
      accentBorder: `${accent.lightPrimary}52`,
      accentChipText: accent.lightSecondary,

      bgPage: backdropColors[0],
      backdropColors,
      surfaceCard: 'rgba(255, 251, 253, 0.92)',
      surfaceCardGradient: ['rgba(255, 253, 254, 0.96)', 'rgba(253, 240, 247, 0.92)'],
      surfaceCardStrongGradient: ['rgba(255, 253, 254, 0.98)', 'rgba(252, 236, 246, 0.95)', 'rgba(246, 235, 255, 0.94)'],
      surfaceElevated: '#FFFFFF',
      surfaceGlass: 'rgba(255, 248, 252, 0.88)',
      surfaceNav: 'rgba(255, 247, 251, 0.96)',
      surfaceNavBorder: highBorder ? `${accent.lightPrimary}66` : 'rgba(157, 23, 77, 0.16)',
      surfaceModalBackdrop: 'rgba(42, 18, 48, 0.45)',
      surfaceModalSheet: '#FFF7FB',
      surfaceInput: 'rgba(131, 24, 67, 0.055)',
      surfaceInputBorder: highBorder ? `${accent.lightPrimary}88` : 'rgba(157, 23, 77, 0.22)',
      borderSubtle: highBorder ? `${accent.lightPrimary}5C` : 'rgba(157, 23, 77, 0.16)',
      borderStrong: `${accent.lightPrimary}6B`,
      divider: 'rgba(157, 23, 77, 0.16)',

      textPrimary: '#2A1230',
      textSecondary: '#5B3863',
      textMuted: '#6F4A78',
      placeholderText: '#8E6B96',

      badgeBg: `${accent.lightPrimary}18`,
      badgeBorder: `${accent.lightPrimary}38`,
      badgeText: accent.lightSecondary,

      goldAccent: '#92400E',
      successTint: 'rgba(16, 185, 129, 0.14)',
      successText: '#065F46',
      dangerTint: 'rgba(225, 29, 72, 0.12)',
      dangerText: '#9F1239',

      musicCardGradient: ['rgba(255, 252, 254, 0.97)', 'rgba(252, 238, 246, 0.95)', 'rgba(244, 234, 255, 0.94)'],
      miniPlayerGradient: ['rgba(255, 252, 254, 0.98)', 'rgba(252, 238, 247, 0.96)'],
      miniPlayerTint: 'rgba(255, 248, 252, 0.95)',
      bottomDockGradient: ['rgba(255, 251, 253, 0.97)', 'rgba(250, 238, 246, 0.97)'],
      bottomNavInactiveText: '#6B4675',
      bottomNavActiveText: '#FFFFFF',
      bottomNavActivePillBg: accent.lightPrimary,
      bottomNavActivePillBorder: accent.lightSecondary,

      shadowSoft: 'rgba(91, 56, 99, 0.14)',
    };
  }

  return {
    mode,
    isDark: true,
    isLight: false,
    accentId: accent.id,
    accentLabel: accent.label,
    accentPrimary: accent.primary,
    accentSecondary: accent.secondary,
    accentGradient: [ctaStart, ctaEnd],
    textOnAccent,
    accentSoftBg: `${accent.primary}28`,
    accentBorder: `${accent.primary}68`,
    accentChipText: accent.primary,

    bgPage: backdropColors[1],
    backdropColors,
    surfaceCard: 'rgba(255, 255, 255, 0.055)',
    surfaceCardGradient: ['rgba(255, 255, 255, 0.075)', 'rgba(255, 255, 255, 0.03)'],
    surfaceCardStrongGradient: ['rgba(92, 22, 92, 0.72)', 'rgba(40, 10, 56, 0.88)', 'rgba(18, 4, 28, 0.95)'],
    surfaceElevated: '#1A072C',
    surfaceGlass: 'rgba(28, 8, 42, 0.86)',
    surfaceNav: 'rgba(20, 4, 34, 0.94)',
    surfaceNavBorder: highBorder ? `${accent.primary}88` : 'rgba(244, 148, 202, 0.26)',
    surfaceModalBackdrop: 'rgba(6, 2, 14, 0.86)',
    surfaceModalSheet: '#140522',
    surfaceInput: '#0E031B',
    surfaceInputBorder: highBorder ? `${accent.primary}88` : 'rgba(244, 114, 182, 0.28)',
    borderSubtle: highBorder ? `${accent.primary}66` : 'rgba(255, 196, 228, 0.18)',
    borderStrong: `${accent.primary}7A`,
    divider: 'rgba(255, 196, 228, 0.18)',

    textPrimary: '#FFF8FB',
    textSecondary: '#E7C8DC',
    textMuted: '#C79EC4',
    placeholderText: '#9F789B',

    badgeBg: `${accent.primary}29`,
    badgeBorder: `${accent.primary}52`,
    badgeText: '#FFD6EB',

    goldAccent: '#F5D28A',
    successTint: 'rgba(52, 211, 153, 0.16)',
    successText: '#6EE7B7',
    dangerTint: 'rgba(248, 113, 113, 0.16)',
    dangerText: '#FCA5A5',

    musicCardGradient: ['rgba(116, 24, 96, 0.72)', 'rgba(48, 10, 62, 0.88)', 'rgba(20, 4, 32, 0.95)'],
    miniPlayerGradient: ['rgba(68, 16, 74, 0.92)', 'rgba(22, 4, 34, 0.97)'],
    miniPlayerTint: 'rgba(34, 8, 48, 0.94)',
    bottomDockGradient: ['rgba(30, 6, 48, 0.96)', 'rgba(14, 2, 24, 0.97)'],
    bottomNavInactiveText: '#DEC6EA',
    bottomNavActiveText: '#FFFFFF',
    bottomNavActivePillBg: `${accent.primary}4D`,
    bottomNavActivePillBorder: `${accent.primary}7A`,

    shadowSoft: 'rgba(0, 0, 0, 0.45)',
  };
}
