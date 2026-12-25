import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { loadSanctuaryPrefs } from '@/services/privacy/SanctuaryVaultAndPrefs';

export type GentleHapticStyle = 'selection' | 'light' | 'medium' | 'success';

let cachedHapticsEnabled = true;

void loadSanctuaryPrefs()
  .then((prefs) => {
    cachedHapticsEnabled = prefs.hapticsEnabled;
  })
  .catch(() => undefined);

export function setCachedHapticsEnabled(enabled: boolean): void {
  cachedHapticsEnabled = enabled;
}

export function triggerGentleHaptic(style: GentleHapticStyle = 'selection'): void {
  if (Platform.OS === 'web' || !cachedHapticsEnabled) return;
  try {
    if (style === 'selection') {
      void Haptics.selectionAsync().catch(() => undefined);
    } else if (style === 'success') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } else if (style === 'medium') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    } else {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
  } catch {
    // Haptics must never break interactions on older devices
  }
}
