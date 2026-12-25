/**
 * App-wide Reduced Motion accessibility hook (Low Priority #11).
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => {
        if (active) setReduced(Boolean(val));
      })
      .catch(() => undefined);

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (val) => {
      if (active) setReduced(Boolean(val));
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return reduced;
}
