export interface SanctuaryAppPrefs {
  reduceMotion: boolean;
  highContrastBorders: boolean;
  largeTouchTargets: boolean;
  hapticsEnabled: boolean;
  hasSeenFirstUseGuide: boolean;
}

export const DEFAULT_SANCTUARY_PREFS: SanctuaryAppPrefs = {
  reduceMotion: false,
  highContrastBorders: false,
  largeTouchTargets: false,
  hapticsEnabled: true,
  hasSeenFirstUseGuide: false,
};
