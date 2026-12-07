export type AppDisguiseId =
  | 'default'
  | 'simtool'
  | 'calculator'
  | 'notes'
  | 'calendar'
  | 'weather'
  | 'clock';

export interface AppDisguisePreset {
  readonly id: AppDisguiseId;
  readonly appName: string;
  readonly subtitle: string;
  readonly aliasSuffix: string;
  readonly mipmapName: string;
  readonly stringKey?: string;
  readonly defaultEnabled: boolean;
  readonly accentColor: string;
  readonly surfaceColor: string;
}

export const APP_DISGUISE_PRESETS: readonly AppDisguisePreset[] = [
  {
    id: 'default',
    appName: "Arya's Birthday 💕",
    subtitle: 'Original birthday app icon & name',
    aliasSuffix: '.MainActivityDefault',
    mipmapName: 'ic_launcher',
    defaultEnabled: true,
    accentColor: '#FF4FA3',
    surfaceColor: '#2B0835',
  },
  {
    id: 'simtool',
    appName: 'SimTool',
    subtitle: 'SIM Toolkit card icon · changes app name to SimTool',
    aliasSuffix: '.MainActivitySimTool',
    mipmapName: 'ic_disguise_simtool',
    stringKey: 'app_disguise_simtool',
    defaultEnabled: false,
    accentColor: '#F59E0B',
    surfaceColor: '#0F766E',
  },
  {
    id: 'calculator',
    appName: 'Calculator',
    subtitle: 'Clean everyday calculator utility look',
    aliasSuffix: '.MainActivityCalculator',
    mipmapName: 'ic_disguise_calculator',
    stringKey: 'app_disguise_calculator',
    defaultEnabled: false,
    accentColor: '#FF9F0A',
    surfaceColor: '#1E2430',
  },
  {
    id: 'notes',
    appName: 'Notes',
    subtitle: 'Simple warm yellow notepad shortcut',
    aliasSuffix: '.MainActivityNotes',
    mipmapName: 'ic_disguise_notes',
    stringKey: 'app_disguise_notes',
    defaultEnabled: false,
    accentColor: '#F59E0B',
    surfaceColor: '#FFF8E7',
  },
  {
    id: 'calendar',
    appName: 'Calendar',
    subtitle: 'Minimalist daily calendar icon',
    aliasSuffix: '.MainActivityCalendar',
    mipmapName: 'ic_disguise_calendar',
    stringKey: 'app_disguise_calendar',
    defaultEnabled: false,
    accentColor: '#EF4444',
    surfaceColor: '#F8FAFC',
  },
  {
    id: 'weather',
    appName: 'Weather',
    subtitle: 'Crisp blue sun & cloud forecast icon',
    aliasSuffix: '.MainActivityWeather',
    mipmapName: 'ic_disguise_weather',
    stringKey: 'app_disguise_weather',
    defaultEnabled: false,
    accentColor: '#FACC15',
    surfaceColor: '#2563EB',
  },
  {
    id: 'clock',
    appName: 'Clock',
    subtitle: 'Midnight navy analog clock dial',
    aliasSuffix: '.MainActivityClock',
    mipmapName: 'ic_disguise_clock',
    stringKey: 'app_disguise_clock',
    defaultEnabled: false,
    accentColor: '#F43F5E',
    surfaceColor: '#1E1B4B',
  },
] as const;

const PRESET_MAP: Record<AppDisguiseId, AppDisguisePreset> = Object.fromEntries(
  APP_DISGUISE_PRESETS.map((preset) => [preset.id, preset]),
) as Record<AppDisguiseId, AppDisguisePreset>;

export function isValidAppDisguiseId(value: unknown): value is AppDisguiseId {
  return typeof value === 'string' && value in PRESET_MAP;
}

export function getAppDisguisePreset(id: AppDisguiseId): AppDisguisePreset {
  return PRESET_MAP[id];
}
