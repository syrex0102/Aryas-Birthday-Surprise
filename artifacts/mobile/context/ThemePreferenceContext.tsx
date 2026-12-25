/**
 * App-wide Dark / Light theme preference context (Low Priority #12).
 * Defaults to 'dark' to preserve Project Arya's established obsidian/plum aesthetic.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type AppThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'arya_app_theme_mode_v1';

interface ThemePreferenceContextValue {
  mode: AppThemeMode;
  toggleMode: () => void;
  setMode: (mode: AppThemeMode) => void;
}

const ThemePreferenceContext = createContext<ThemePreferenceContextValue>({
  mode: 'dark',
  toggleMode: () => undefined,
  setMode: () => undefined,
});

export function ThemePreferenceProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<AppThemeMode>('dark');

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((val) => {
        if (val === 'light' || val === 'dark') setModeState(val);
      })
      .catch(() => undefined);
  }, []);

  const setMode = useCallback((next: AppThemeMode) => {
    setModeState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: AppThemeMode = prev === 'dark' ? 'light' : 'dark';
      void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
      return next;
    });
  }, []);

  return (
    <ThemePreferenceContext.Provider value={{ mode, toggleMode, setMode }}>
      {children}
    </ThemePreferenceContext.Provider>
  );
}

export function useAppThemeMode() {
  return useContext(ThemePreferenceContext);
}
