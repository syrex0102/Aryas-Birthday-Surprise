import {
  isValidLetterThemeId,
  type LetterThemeId,
} from './letterExperienceModel';

export { isValidLetterThemeId, type LetterThemeId };

export interface LetterThemePalette {
  id: LetterThemeId;
  label: string;
  swatchColor: string;
  gradientColors: [string, string, string];
  borderColor: string;
  sheenColor: string;
  hairlineColor: string;
  accentColor: string;
  titleColor: string;
  bodyColor: string;
  mutedColor: string;
  actionBg: string;
  actionBorder: string;
  scrollIndicatorStyle: 'white' | 'black';
  progressTrackColor: string;
  progressFillColor: string;
}

export const LETTER_THEMES: LetterThemePalette[] = [
  {
    id: 'plum',
    label: 'Royal Plum',
    swatchColor: '#3A1152',
    gradientColors: ['#250734', '#14031F', '#0B0112'],
    borderColor: 'rgba(245, 210, 138, 0.36)',
    sheenColor: 'rgba(245, 210, 138, 0.65)',
    hairlineColor: 'rgba(245, 210, 138, 0.24)',
    accentColor: '#F5D28A',
    titleColor: '#FFF6FA',
    bodyColor: '#FCEEF5',
    mutedColor: '#D6B7CE',
    actionBg: 'rgba(255, 255, 255, 0.08)',
    actionBorder: 'rgba(245, 210, 138, 0.32)',
    scrollIndicatorStyle: 'white',
    progressTrackColor: 'rgba(255, 255, 255, 0.14)',
    progressFillColor: '#F5D28A',
  },
  {
    id: 'parchment',
    label: 'Warm Paper',
    swatchColor: '#F2E0C0',
    gradientColors: ['#FBF3E2', '#F3E5CA', '#E9D6B5'],
    borderColor: 'rgba(140, 74, 39, 0.32)',
    sheenColor: 'rgba(176, 108, 60, 0.5)',
    hairlineColor: 'rgba(140, 74, 39, 0.2)',
    accentColor: '#8C4A27',
    titleColor: '#1D0F07',
    bodyColor: '#2C1B12',
    mutedColor: '#6D4B36',
    actionBg: 'rgba(140, 74, 39, 0.10)',
    actionBorder: 'rgba(140, 74, 39, 0.30)',
    scrollIndicatorStyle: 'black',
    progressTrackColor: 'rgba(140, 74, 39, 0.15)',
    progressFillColor: '#9E4C24',
  },
  {
    id: 'rose',
    label: 'Soft Rose',
    swatchColor: '#5C183D',
    gradientColors: ['#360B23', '#220616', '#13030C'],
    borderColor: 'rgba(255, 181, 213, 0.36)',
    sheenColor: 'rgba(255, 181, 213, 0.65)',
    hairlineColor: 'rgba(255, 181, 213, 0.22)',
    accentColor: '#FFB5D5',
    titleColor: '#FFF7FB',
    bodyColor: '#FCEBF3',
    mutedColor: '#E2A9C5',
    actionBg: 'rgba(255, 181, 213, 0.12)',
    actionBorder: 'rgba(255, 181, 213, 0.34)',
    scrollIndicatorStyle: 'white',
    progressTrackColor: 'rgba(255, 255, 255, 0.14)',
    progressFillColor: '#FF7EB6',
  },
  {
    id: 'midnight',
    label: 'Midnight Blue',
    swatchColor: '#182A5E',
    gradientColors: ['#0F193A', '#080E24', '#040714'],
    borderColor: 'rgba(154, 197, 255, 0.36)',
    sheenColor: 'rgba(154, 197, 255, 0.62)',
    hairlineColor: 'rgba(154, 197, 255, 0.22)',
    accentColor: '#9AC5FF',
    titleColor: '#FFFFFF',
    bodyColor: '#EAF1FF',
    mutedColor: '#9BB2D9',
    actionBg: 'rgba(154, 197, 255, 0.12)',
    actionBorder: 'rgba(154, 197, 255, 0.34)',
    scrollIndicatorStyle: 'white',
    progressTrackColor: 'rgba(255, 255, 255, 0.14)',
    progressFillColor: '#8FBFFF',
  },
  {
    id: 'ivory',
    label: 'High Contrast',
    swatchColor: '#F5EFE8',
    gradientColors: ['#FAF8F5', '#F1ECE5', '#E8E1D7'],
    borderColor: 'rgba(125, 53, 88, 0.28)',
    sheenColor: 'rgba(125, 53, 88, 0.42)',
    hairlineColor: 'rgba(125, 53, 88, 0.18)',
    accentColor: '#7D3558',
    titleColor: '#150C12',
    bodyColor: '#241A21',
    mutedColor: '#5D4655',
    actionBg: 'rgba(125, 53, 88, 0.10)',
    actionBorder: 'rgba(125, 53, 88, 0.26)',
    scrollIndicatorStyle: 'black',
    progressTrackColor: 'rgba(125, 53, 88, 0.14)',
    progressFillColor: '#8E295E',
  },
];

export function getLetterThemePalette(themeId?: LetterThemeId | null): LetterThemePalette {
  if (themeId) {
    const found = LETTER_THEMES.find((theme) => theme.id === themeId);
    if (found) return found;
  }
  return LETTER_THEMES[0];
}
