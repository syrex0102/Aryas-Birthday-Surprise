import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { PrivateVault } from '@/modules/private-vault/src';
import {
  fetchReadingProgress,
  fetchReadingReceipts,
  isVaultSyncConfigured,
  markReadingProgress,
  recordReadingReceipts,
  type RemoteReadReceiptRow,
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
import {
  deriveReceiptStatus,
  listPendingReceipts,
  makeReceiptKey,
  mergeRemoteReceipts,
  recordItemOpened,
  recordItemRead,
  type ContentReadReceipt,
  type ReadingContentType,
  type ReadingReceiptStatus,
  type ReceiptViewerRole,
} from '@/services/letters/readingReceiptsModel';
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
  receiptsByKey: Record<string, ContentReadReceipt>;
  pendingReceiptCount: number;
  lastReceiptSyncAt: string | null;
  receiptSyncError: string | null;
  myReceiptRole: ReceiptViewerRole;
  getLetterTheme: (letterId: number) => LetterThemeId;
  getLetterProgress: (letterId: number) => LetterReadingProgress | undefined;
  getLetterReceiptStatus: (letterId: number, role?: ReceiptViewerRole) => ReadingReceiptStatus;
  getShayariReceiptStatus: (shayariId: number, role?: ReceiptViewerRole) => ReadingReceiptStatus;
  setLetterTheme: (letterId: number, themeId: LetterThemeId) => void;
  recordLetterOpened: (letterId: number) => void;
  recordLetterContentDisplayed: (letterId: number) => void;
  recordLetterReadCompleted: (letterId: number) => void;
  recordShayariContentDisplayed: (shayariId: number) => void;
  recordShayariReadCompleted: (shayariId: number) => void;
  refreshRemoteReadingProgress: () => Promise<void>;
  saveReadingProgress: (letterId: number, offset: number, ratio: number, flush?: boolean) => void;
  resetReadingProgress: (letterId: number) => void;
}

const LettersExperienceContext = createContext<LettersExperienceContextValue | undefined>(undefined);

function mapRemoteReceipts(rows: RemoteReadReceiptRow[]) {
  return rows.map((r) => ({
    contentType: r.content_type,
    contentItemId: Number(r.content_item_id),
    viewerRole: (r.viewer_role === 'primary' ? 'primary' : 'paired') as ReceiptViewerRole,
    viewerUserId: r.viewer_user_id ?? null,
    firstOpenedAt: r.first_opened_at,
    lastOpenedAt: r.last_opened_at,
    readAt: r.read_at ?? null,
    updatedAt: r.updated_at,
  }));
}

export function LettersExperienceProvider({ children }: { children: React.ReactNode }) {
  const { unlocked, isPrimaryDevice } = usePrivateAccess();
  const myReceiptRole: ReceiptViewerRole = isPrimaryDevice ? 'primary' : 'paired';
  const myReceiptRoleRef = useRef<ReceiptViewerRole>(myReceiptRole);
  myReceiptRoleRef.current = myReceiptRole;
  const [state, setState] = useState<LetterExperienceState>(createEmptyLetterExperienceState);
  const [isLoaded, setIsLoaded] = useState(false);
  const [lastReceiptSyncAt, setLastReceiptSyncAt] = useState<string | null>(null);
  const [receiptSyncError, setReceiptSyncError] = useState<string | null>(null);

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
    (
      updater: (prev: LetterExperienceState) => LetterExperienceState,
      flushImmediately: boolean,
      skipUiCommit = false,
    ) => {
      if (!unlockedRef.current || !loadedRef.current) return;
      const next = updater(stateRef.current);
      if (next === stateRef.current) return;
      stateRef.current = next;
      if (!skipUiCommit || flushImmediately) {
        setState(next);
      }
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
        !flush,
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
      const roleForIdentity: ReceiptViewerRole = identity.role === 'primary' ? 'primary' : 'paired';

      // 1. Flush queued Opened/Read receipts (in batches of 150) to content_read_receipts
      const pendingReceipts = listPendingReceipts(stateRef.current.receipts);
      if (pendingReceipts.length > 0) {
        const batch = pendingReceipts.slice(0, 150);
        try {
          const recRes = await recordReadingReceipts(
            identity.vaultId,
            identity.deviceId,
            batch.map((r) => ({
              contentType: r.contentType,
              contentItemId: r.contentItemId,
              firstOpenedAt: r.firstOpenedAt,
              lastOpenedAt: r.lastOpenedAt,
              readAt: r.readAt,
            })),
          );
          const acked = new Set(
            batch.map((r) => makeReceiptKey(r.viewerRole, r.contentType, r.contentItemId)),
          );
          applyUpdate(
            (prev) => ({
              ...prev,
              receipts: mergeRemoteReceipts(prev.receipts, mapRemoteReceipts(recRes.receipts ?? []), acked),
            }),
            true,
          );
        } catch (receiptErr) {
          setReceiptSyncError(
            receiptErr instanceof Error ? receiptErr.message : 'Receipt sync waiting for backend update.',
          );
        }
      }

      // 2. Fetch full remote receipt ledger (own + partner when primary)
      try {
        const remoteReceipts = await fetchReadingReceipts(identity.vaultId, identity.deviceId);
        applyUpdate(
          (prev) => ({
            ...prev,
            receipts: mergeRemoteReceipts(prev.receipts, mapRemoteReceipts(remoteReceipts.receipts ?? [])),
          }),
          true,
        );
        setReceiptSyncError(null);
        setLastReceiptSyncAt(new Date().toISOString());
      } catch (fetchErr) {
        setReceiptSyncError(
          fetchErr instanceof Error ? fetchErr.message : 'Reading receipts pending backend sync.',
        );
      }

      // 3. Preserve legacy `private_reading_progress` sync cleanly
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
      if (!stateRef.current.receipts || Object.keys(stateRef.current.receipts).length === 0) {
        // Hydrate initial remote opens cleanly without marking unread opens as read
        void roleForIdentity;
      }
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

  const flushSingleReceipt = useCallback(
    (contentType: ReadingContentType, contentItemId: number) => {
      if (!isVaultSyncConfigured()) return;
      void (async () => {
        try {
          const identity = await PrivateVault.getDeviceIdentity();
          if (!identity || identity.role === 'pending') return;
          const roleForIdentity: ReceiptViewerRole = identity.role === 'primary' ? 'primary' : 'paired';
          const targetKey = makeReceiptKey(roleForIdentity, contentType, contentItemId);
          const rec = stateRef.current.receipts[targetKey] ??
            stateRef.current.receipts[makeReceiptKey(myReceiptRoleRef.current, contentType, contentItemId)];
          if (!rec) return;
          const res = await recordReadingReceipts(identity.vaultId, identity.deviceId, [
            {
              contentType,
              contentItemId,
              firstOpenedAt: rec.firstOpenedAt,
              lastOpenedAt: rec.lastOpenedAt,
              readAt: rec.readAt,
            },
          ]);
          const acked = new Set([makeReceiptKey(roleForIdentity, contentType, contentItemId)]);
          applyUpdate(
            (prev) => ({
              ...prev,
              receipts: mergeRemoteReceipts(prev.receipts, mapRemoteReceipts(res.receipts ?? []), acked),
            }),
            true,
          );
          setReceiptSyncError(null);
          setLastReceiptSyncAt(new Date().toISOString());
        } catch (err) {
          setReceiptSyncError(err instanceof Error ? err.message : 'Receipt queued offline');
        }
      })();
    },
    [applyUpdate],
  );

  const recordLetterContentDisplayed = useCallback(
    (letterId: number) => {
      if (!unlockedRef.current || !loadedRef.current) return;
      const nowIso = new Date().toISOString();
      applyUpdate((prev) => {
        const withOpenedId = recordOpenedLetterIdInState(prev, letterId);
        return {
          ...withOpenedId,
          receipts: recordItemOpened(withOpenedId.receipts, {
            contentType: 'letter',
            contentItemId: letterId,
            viewerRole: myReceiptRoleRef.current,
            nowIso,
          }),
        };
      }, true);
      flushSingleReceipt('letter', letterId);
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
    [applyUpdate, flushSingleReceipt],
  );

  const recordLetterReadCompleted = useCallback(
    (letterId: number) => {
      if (!unlockedRef.current || !loadedRef.current) return;
      const nowIso = new Date().toISOString();
      applyUpdate((prev) => {
        const withOpenedId = recordOpenedLetterIdInState(prev, letterId);
        return {
          ...withOpenedId,
          receipts: recordItemRead(withOpenedId.receipts, {
            contentType: 'letter',
            contentItemId: letterId,
            viewerRole: myReceiptRoleRef.current,
            nowIso,
          }),
        };
      }, true);
      flushSingleReceipt('letter', letterId);
    },
    [applyUpdate, flushSingleReceipt],
  );

  const recordShayariContentDisplayed = useCallback(
    (shayariId: number) => {
      if (!unlockedRef.current || !loadedRef.current) return;
      const nowIso = new Date().toISOString();
      applyUpdate((prev) => {
        const withOpenedId = recordOpenedShayariIdInState(prev, shayariId);
        return {
          ...withOpenedId,
          receipts: recordItemOpened(withOpenedId.receipts, {
            contentType: 'shayari',
            contentItemId: shayariId,
            viewerRole: myReceiptRoleRef.current,
            nowIso,
          }),
        };
      }, true);
      flushSingleReceipt('shayari', shayariId);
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
    [applyUpdate, flushSingleReceipt],
  );

  const recordShayariReadCompleted = useCallback(
    (shayariId: number) => {
      if (!unlockedRef.current || !loadedRef.current) return;
      const nowIso = new Date().toISOString();
      applyUpdate((prev) => {
        const withOpenedId = recordOpenedShayariIdInState(prev, shayariId);
        return {
          ...withOpenedId,
          receipts: recordItemRead(withOpenedId.receipts, {
            contentType: 'shayari',
            contentItemId: shayariId,
            viewerRole: myReceiptRoleRef.current,
            nowIso,
          }),
        };
      }, true);
      flushSingleReceipt('shayari', shayariId);
    },
    [applyUpdate, flushSingleReceipt],
  );

  const getLetterReceiptStatus = useCallback(
    (letterId: number, role: ReceiptViewerRole = myReceiptRole): ReadingReceiptStatus =>
      deriveReceiptStatus(state.receipts[makeReceiptKey(role, 'letter', letterId)]),
    [myReceiptRole, state.receipts],
  );

  const getShayariReceiptStatus = useCallback(
    (shayariId: number, role: ReceiptViewerRole = myReceiptRole): ReadingReceiptStatus =>
      deriveReceiptStatus(state.receipts[makeReceiptKey(role, 'shayari', shayariId)]),
    [myReceiptRole, state.receipts],
  );

  const pendingReceiptCount = useMemo(
    () => listPendingReceipts(state.receipts).length,
    [state.receipts],
  );

  const value = useMemo<LettersExperienceContextValue>(
    () => ({
      isLoaded,
      recentlyOpened: state.recentlyOpened,
      themesByLetterId: state.themesByLetterId,
      readingProgress: state.readingProgress,
      openedLetterIds: state.openedLetterIds,
      openedShayariIds: state.openedShayariIds,
      receiptsByKey: state.receipts,
      pendingReceiptCount,
      lastReceiptSyncAt,
      receiptSyncError,
      myReceiptRole,
      getLetterTheme,
      getLetterProgress,
      getLetterReceiptStatus,
      getShayariReceiptStatus,
      setLetterTheme,
      recordLetterOpened,
      recordLetterContentDisplayed,
      recordLetterReadCompleted,
      recordShayariContentDisplayed,
      recordShayariReadCompleted,
      refreshRemoteReadingProgress: syncProgressWithBackend,
      saveReadingProgress,
      resetReadingProgress,
    }),
    [
      getLetterProgress,
      getLetterReceiptStatus,
      getLetterTheme,
      getShayariReceiptStatus,
      isLoaded,
      lastReceiptSyncAt,
      myReceiptRole,
      pendingReceiptCount,
      receiptSyncError,
      recordLetterContentDisplayed,
      recordLetterOpened,
      recordLetterReadCompleted,
      recordShayariContentDisplayed,
      recordShayariReadCompleted,
      resetReadingProgress,
      saveReadingProgress,
      setLetterTheme,
      state.openedLetterIds,
      state.openedShayariIds,
      state.readingProgress,
      state.receipts,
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
