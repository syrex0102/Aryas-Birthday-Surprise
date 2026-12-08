import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import {
  createEmptyLetterExperienceState,
  recordRecentlyOpenedInState,
  resetReadingProgressInState,
  setLetterThemeInState,
  updateReadingProgressInState,
  type LetterExperienceState,
  type LetterReadingProgress,
  type RecentlyOpenedLetter,
} from '@/services/letters/letterExperienceModel';
import type { LetterThemeId } from '@/services/letters/letterThemes';
import {
  loadLetterExperienceState,
  saveLetterExperienceState,
} from '@/services/letters/LetterExperienceStorage';

interface LettersExperienceContextValue {
  isLoaded: boolean;
  recentlyOpened: RecentlyOpenedLetter[];
  themesByLetterId: Record<string, LetterThemeId>;
  readingProgress: Record<string, LetterReadingProgress>;
  getLetterTheme: (letterId: number) => LetterThemeId;
  getLetterProgress: (letterId: number) => LetterReadingProgress | undefined;
  setLetterTheme: (letterId: number, themeId: LetterThemeId) => void;
  recordLetterOpened: (letterId: number) => void;
  saveReadingProgress: (letterId: number, offset: number, ratio: number, flush?: boolean) => void;
  resetReadingProgress: (letterId: number) => void;
}

const LettersExperienceContext = createContext<LettersExperienceContextValue | undefined>(undefined);

export function LettersExperienceProvider({ children }: { children: React.ReactNode }) {
  const { unlocked } = usePrivateAccess();
  const [state, setState] = useState<LetterExperienceState>(createEmptyLetterExperienceState);
  const [isLoaded, setIsLoaded] = useState(false);

  const stateRef = useRef<LetterExperienceState>(state);
  stateRef.current = state;
  const unlockedRef = useRef(unlocked);
  unlockedRef.current = unlocked;
  const loadedRef = useRef(isLoaded);
  loadedRef.current = isLoaded;
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPersist = useCallback((snapshot?: LetterExperienceState) => {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (!unlockedRef.current || !loadedRef.current) return;
    const target = snapshot ?? stateRef.current;
    void saveLetterExperienceState(target).catch((error) => {
      console.warn('Could not save encrypted letter reading preferences:', error);
    });
  }, []);

  const schedulePersist = useCallback((snapshot: LetterExperienceState) => {
    if (!unlockedRef.current || !loadedRef.current) return;
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = setTimeout(() => {
      flushTimerRef.current = null;
      void saveLetterExperienceState(snapshot).catch((error) => {
        console.warn('Could not persist letter reading progress:', error);
      });
    }, 450);
  }, []);

  useEffect(() => {
    let active = true;
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    setState(createEmptyLetterExperienceState());
    setIsLoaded(false);

    if (!unlocked) {
      return () => {
        active = false;
      };
    }

    void loadLetterExperienceState()
      .then((loaded) => {
        if (!active) return;
        stateRef.current = loaded;
        setState(loaded);
        setIsLoaded(true);
      })
      .catch((error) => {
        if (active) {
          console.warn('Could not load letter experience state:', error);
          setIsLoaded(true);
        }
      });

    return () => {
      active = false;
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  }, [unlocked]);

  const applyUpdate = useCallback(
    (updater: (prev: LetterExperienceState) => LetterExperienceState, flushImmediately: boolean) => {
      if (!unlockedRef.current || !loadedRef.current) return;
      const next = updater(stateRef.current);
      if (next === stateRef.current) return;
      stateRef.current = next;
      setState(next);
      if (flushImmediately) {
        flushPersist(next);
      } else {
        schedulePersist(next);
      }
    },
    [flushPersist, schedulePersist],
  );

  const getLetterTheme = useCallback(
    (letterId: number): LetterThemeId => state.themesByLetterId[String(letterId)] ?? 'plum',
    [state.themesByLetterId],
  );

  const getLetterProgress = useCallback(
    (letterId: number): LetterReadingProgress | undefined => state.readingProgress[String(letterId)],
    [state.readingProgress],
  );

  const setLetterTheme = useCallback(
    (letterId: number, themeId: LetterThemeId) => {
      applyUpdate((prev) => setLetterThemeInState(prev, letterId, themeId), true);
    },
    [applyUpdate],
  );

  const recordLetterOpened = useCallback(
    (letterId: number) => {
      applyUpdate((prev) => recordRecentlyOpenedInState(prev, letterId), true);
    },
    [applyUpdate],
  );

  const saveReadingProgress = useCallback(
    (letterId: number, offset: number, ratio: number, flush = false) => {
      applyUpdate(
        (prev) => updateReadingProgressInState(prev, letterId, offset, ratio),
        flush,
      );
    },
    [applyUpdate],
  );

  const resetReadingProgress = useCallback(
    (letterId: number) => {
      applyUpdate((prev) => resetReadingProgressInState(prev, letterId), true);
    },
    [applyUpdate],
  );

  const value = useMemo<LettersExperienceContextValue>(
    () => ({
      isLoaded,
      recentlyOpened: state.recentlyOpened,
      themesByLetterId: state.themesByLetterId,
      readingProgress: state.readingProgress,
      getLetterTheme,
      getLetterProgress,
      setLetterTheme,
      recordLetterOpened,
      saveReadingProgress,
      resetReadingProgress,
    }),
    [
      getLetterProgress,
      getLetterTheme,
      isLoaded,
      recordLetterOpened,
      resetReadingProgress,
      saveReadingProgress,
      setLetterTheme,
      state.readingProgress,
      state.recentlyOpened,
      state.themesByLetterId,
    ],
  );

  return (
    <LettersExperienceContext.Provider value={value}>
      {children}
    </LettersExperienceContext.Provider>
  );
}

export function useLettersExperience(): LettersExperienceContextValue {
  const ctx = useContext(LettersExperienceContext);
  if (!ctx) {
    throw new Error('useLettersExperience must be used inside LettersExperienceProvider');
  }
  return ctx;
}
