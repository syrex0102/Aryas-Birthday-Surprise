export type AppDisguiseId =
  | 'default'
  | 'simtool'
  | 'calculator'
  | 'notes'
  | 'calendar'
  | 'weather'
  | 'clock'
  | 'files'
  | 'settings'
  | 'compass'
  | 'recorder'
  | 'scanner'
  | 'updater';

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
    subtitle: 'Looks like SIM Toolkit on your phone',
    aliasSuffix: '.MainActivitySimTool',
    mipmapName: 'ic_disguise_simtool',
    stringKey: 'app_disguise_simtool',
    defaultEnabled: false,
    accentColor: '#F59E0B',
    surfaceColor: '#0D9488',
  },
  {
    id: 'weather',
    appName: 'Weather',
    subtitle: 'Looks like Weather on your phone',
    aliasSuffix: '.MainActivityWeather',
    mipmapName: 'ic_disguise_weather',
    stringKey: 'app_disguise_weather',
    defaultEnabled: false,
    accentColor: '#FACC15',
    surfaceColor: '#2563EB',
  },
  {
    id: 'calculator',
    appName: 'Calculator',
    subtitle: 'Looks like Calculator on your phone',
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
    subtitle: 'Looks like Notes on your phone',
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
    subtitle: 'Looks like Calendar on your phone',
    aliasSuffix: '.MainActivityCalendar',
    mipmapName: 'ic_disguise_calendar',
    stringKey: 'app_disguise_calendar',
    defaultEnabled: false,
    accentColor: '#EF4444',
    surfaceColor: '#F8FAFC',
  },
  {
    id: 'clock',
    appName: 'Clock',
    subtitle: 'Looks like Clock on your phone',
    aliasSuffix: '.MainActivityClock',
    mipmapName: 'ic_disguise_clock',
    stringKey: 'app_disguise_clock',
    defaultEnabled: false,
    accentColor: '#F43F5E',
    surfaceColor: '#1E1B4B',
  },
  {
    id: 'files',
    appName: 'Files',
    subtitle: 'Looks like Files on your phone',
    aliasSuffix: '.MainActivityFiles',
    mipmapName: 'ic_disguise_files',
    stringKey: 'app_disguise_files',
    defaultEnabled: false,
    accentColor: '#FBBF24',
    surfaceColor: '#1E293B',
  },
  {
    id: 'settings',
    appName: 'Settings',
    subtitle: 'Looks like Settings on your phone',
    aliasSuffix: '.MainActivitySettings',
    mipmapName: 'ic_disguise_settings',
    stringKey: 'app_disguise_settings',
    defaultEnabled: false,
    accentColor: '#E2E8F0',
    surfaceColor: '#334155',
  },
  {
    id: 'compass',
    appName: 'Compass',
    subtitle: 'Looks like Compass on your phone',
    aliasSuffix: '.MainActivityCompass',
    mipmapName: 'ic_disguise_compass',
    stringKey: 'app_disguise_compass',
    defaultEnabled: false,
    accentColor: '#EF4444',
    surfaceColor: '#18181B',
  },
  {
    id: 'recorder',
    appName: 'Recorder',
    subtitle: 'Looks like Recorder on your phone',
    aliasSuffix: '.MainActivityRecorder',
    mipmapName: 'ic_disguise_recorder',
    stringKey: 'app_disguise_recorder',
    defaultEnabled: false,
    accentColor: '#EF4444',
    surfaceColor: '#0F172A',
  },
  {
    id: 'scanner',
    appName: 'Scanner',
    subtitle: 'Looks like Scanner on your phone',
    aliasSuffix: '.MainActivityScanner',
    mipmapName: 'ic_disguise_scanner',
    stringKey: 'app_disguise_scanner',
    defaultEnabled: false,
    accentColor: '#38BDF8',
    surfaceColor: '#1E3A8A',
  },
  {
    id: 'updater',
    appName: 'System Update',
    subtitle: 'Looks like System Update on your phone',
    aliasSuffix: '.MainActivityUpdater',
    mipmapName: 'ic_disguise_updater',
    stringKey: 'app_disguise_updater',
    defaultEnabled: false,
    accentColor: '#7DD3FC',
    surfaceColor: '#0369A1',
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
