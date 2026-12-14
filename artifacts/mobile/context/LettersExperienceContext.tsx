import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { PrivateVault } from '@/modules/private-vault/src';
import {
  fetchReadingProgress,
  isVaultSyncConfigured,
  markReadingProgress,
} from '@/modules/private-vault/VaultSyncService';
import {
  createEmptyLetterExperienceState,
  mergeRemoteReadingProgressInState,
  recordOpenedLetterIdInState,
  recordOpenedShayariIdInState,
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
  openedLetterIds: number[];
  openedShayariIds: number[];
  getLetterTheme: (letterId: number) => LetterThemeId;
  getLetterProgress: (letterId: number) => LetterReadingProgress | undefined;
  setLetterTheme: (letterId: number, themeId: LetterThemeId) => void;
  recordLetterOpened: (letterId: number) => void;
  recordLetterContentDisplayed: (letterId: number) => void;
  recordShayariContentDisplayed: (shayariId: number) => void;
  refreshRemoteReadingProgress: () => Promise<void>;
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

  const syncProgressWithBackend = useCallback(async () => {
    if (!unlockedRef.current || !loadedRef.current || !isVaultSyncConfigured()) return;
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      if (!identity || identity.role === 'pending') return;

      const currentSnap = stateRef.current;
      if (currentSnap.pendingLetterSyncIds.length > 0) {
        const res = await markReadingProgress(
          identity.vaultId,
          identity.deviceId,
          'letter',
          currentSnap.pendingLetterSyncIds,
        );
        applyUpdate(
          (prev) => mergeRemoteReadingProgressInState(prev, res.itemIds, prev.openedShayariIds, true),
          true,
        );
      }
      if (stateRef.current.pendingShayariSyncIds.length > 0) {
        const res = await markReadingProgress(
          identity.vaultId,
          identity.deviceId,
          'shayari',
          stateRef.current.pendingShayariSyncIds,
        );
        applyUpdate(
          (prev) => mergeRemoteReadingProgressInState(prev, prev.openedLetterIds, res.itemIds, true),
          true,
        );
      }

      const remote = await fetchReadingProgress(identity.vaultId, identity.deviceId);
      applyUpdate(
        (prev) => mergeRemoteReadingProgressInState(prev, remote.letterIds, remote.shayariIds, true),
        true,
      );
    } catch {
      // Offline or device pending authorization; retry cleanly later
    }
  }, [applyUpdate]);

  useEffect(() => {
    if (!unlocked || !isLoaded) return;
    void syncProgressWithBackend();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncProgressWithBackend();
      }
    });
    return () => {
      sub.remove();
    };
  }, [isLoaded, syncProgressWithBackend, unlocked]);

  const recordLetterContentDisplayed = useCallback(
    (letterId: number) => {
      if (!unlockedRef.current || !loadedRef.current) return;
      if (stateRef.current.openedLetterIds.includes(letterId)) return;
      applyUpdate((prev) => recordOpenedLetterIdInState(prev, letterId), true);
      if (isVaultSyncConfigured()) {
        void (async () => {
          try {
            const identity = await PrivateVault.getDeviceIdentity();
            if (!identity || identity.role === 'pending') return;
            const res = await markReadingProgress(identity.vaultId, identity.deviceId, 'letter', [letterId]);
            applyUpdate(
              (prev) => mergeRemoteReadingProgressInState(prev, res.itemIds, prev.openedShayariIds, true),
              true,
            );
          } catch {
            // Kept in pendingLetterSyncIds for offline retry
          }
        })();
      }
    },
    [applyUpdate],
  );

  const recordShayariContentDisplayed = useCallback(
    (shayariId: number) => {
      if (!unlockedRef.current || !loadedRef.current) return;
      if (stateRef.current.openedShayariIds.includes(shayariId)) return;
      applyUpdate((prev) => recordOpenedShayariIdInState(prev, shayariId), true);
      if (isVaultSyncConfigured()) {
        void (async () => {
          try {
            const identity = await PrivateVault.getDeviceIdentity();
            if (!identity || identity.role === 'pending') return;
            const res = await markReadingProgress(identity.vaultId, identity.deviceId, 'shayari', [shayariId]);
            applyUpdate(
              (prev) => mergeRemoteReadingProgressInState(prev, prev.openedLetterIds, res.itemIds, true),
              true,
            );
          } catch {
            // Kept in pendingShayariSyncIds for offline retry
          }
        })();
      }
    },
    [applyUpdate],
  );

  const value = useMemo<LettersExperienceContextValue>(
    () => ({
      isLoaded,
      recentlyOpened: state.recentlyOpened,
      themesByLetterId: state.themesByLetterId,
      readingProgress: state.readingProgress,
      openedLetterIds: state.openedLetterIds,
      openedShayariIds: state.openedShayariIds,
      getLetterTheme,
      getLetterProgress,
      setLetterTheme,
      recordLetterOpened,
      recordLetterContentDisplayed,
      recordShayariContentDisplayed,
      refreshRemoteReadingProgress: syncProgressWithBackend,
      saveReadingProgress,
      resetReadingProgress,
    }),
    [
      getLetterProgress,
      getLetterTheme,
      isLoaded,
      recordLetterContentDisplayed,
      recordLetterOpened,
      recordShayariContentDisplayed,
      resetReadingProgress,
      saveReadingProgress,
      setLetterTheme,
      state.openedLetterIds,
      state.openedShayariIds,
      state.readingProgress,
      state.recentlyOpened,
      state.themesByLetterId,
      syncProgressWithBackend,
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
