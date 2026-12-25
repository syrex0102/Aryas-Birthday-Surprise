/**
 * App-wide Reduced Motion accessibility hook combining Android/iOS OS setting
 * with the in-app Sanctuary Personalization preference.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useSanctuaryPrefs } from '@/services/privacy/SanctuaryVaultAndPrefs';

export function useReducedMotion(): boolean {
  const [osReduced, setOsReduced] = useState(false);
  const { reduceMotion: appReduced } = useSanctuaryPrefs();

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => {
        if (active) setOsReduced(Boolean(val));
      })
      .catch(() => undefined);

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (val) => {
      if (active) setOsReduced(Boolean(val));
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return osReduced || appReduced;
}
