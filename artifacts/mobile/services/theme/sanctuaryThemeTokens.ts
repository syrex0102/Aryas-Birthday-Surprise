import { useMemo } from 'react';
import { useAppThemeMode } from '@/context/ThemePreferenceContext';
import { useSanctuaryPrefs } from '@/services/privacy/SanctuaryVaultAndPrefs';
import type { PillTabPalette } from '@/components/ui/PillSegmentedTabs';
import {
  computeHexContrastRatio,
  pickReadableTextOnHex,
  resolveSanctuaryThemeTokens,
  type SanctuaryThemeMode,
  type SanctuaryThemeTokens,
} from './sanctuaryThemeModel';

export {
  computeHexContrastRatio,
  pickReadableTextOnHex,
  resolveSanctuaryThemeTokens,
  type SanctuaryThemeMode,
  type SanctuaryThemeTokens,
};

export function getSanctuaryPillPalette(theme: SanctuaryThemeTokens): PillTabPalette {
  return {
    gradient: theme.accentGradient,
    trackBg: theme.isLight ? 'rgba(131, 24, 67, 0.08)' : 'rgba(24, 6, 40, 0.82)',
    trackBorder: theme.borderSubtle,
    pillBorder: theme.isLight ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 224, 244, 0.48)',
    activeTextColor: theme.textOnAccent,
    inactiveTextColor: theme.textSecondary,
    badgeBg: theme.isLight ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 0, 0, 0.24)',
    badgeTextColor: theme.textOnAccent,
  };
}

export function useSanctuaryTheme(): SanctuaryThemeTokens {
  const { mode } = useAppThemeMode();
  const prefs = useSanctuaryPrefs();
  return useMemo(
    () => resolveSanctuaryThemeTokens(mode, prefs),
    [mode, prefs.accentColorId, prefs.backdropStyle, prefs.highContrastBorders, prefs.visualEffectsEnabled],
  );
}
