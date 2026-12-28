/**
 * Unified hook managing Flower Studio drafts, private two-person sending/receiving
 * through PrivateSpaceContext (E2EE shared records), offline retries, and persistent
 * Gallery keepsake storage (created + received gifts).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import type { PairRole } from '@/services/sync/privateSpaceModel';
import {
  FLOWER_SHARED_RECORD_TYPE,
  createDefaultBouquetConfig,
  createFlowerGiftId,
  getTotalStemCount,
  sanitizeBouquetConfig,
  serializeFlowerGiftRecord,
  summarizeBouquetLabel,
  toSharedFlowerRecordId,
  type BouquetConfig,
  type FlowerGiftRecord,
} from '@/services/flowers/flowerBouquetModel';
import {
  extractSyncedFlowerGifts,
  loadFlowerDraft,
  loadLocalFlowerGifts,
  mergeFlowerGiftLists,
  saveFlowerDraft,
  saveLocalFlowerGifts,
} from '@/services/flowers/flowerBouquetStore';

export function useFlowerGifts() {
  const privateSpace = useOptionalPrivateSpace();
  const [draft, setDraft] = useState<BouquetConfig>(createDefaultBouquetConfig);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [localGifts, setLocalGifts] = useState<FlowerGiftRecord[]>([]);
  const [giftsLoaded, setGiftsLoaded] = useState(false);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const myRole: PairRole = privateSpace?.identity?.role === 'paired' ? 'paired' : 'primary';
  const partnerRole: PairRole = myRole === 'primary' ? 'paired' : 'primary';
  const syncConfigured = Boolean(privateSpace?.identity);

  useEffect(() => {
    let active = true;
    void Promise.all([loadFlowerDraft(), loadLocalFlowerGifts()]).then(([d, list]) => {
      if (!active) return;
      setDraft(d.bouquet);
      setLocalGifts(list);
      setDraftLoaded(true);
      setGiftsLoaded(true);
    });
    return () => {
      active = false;
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    };
  }, []);

  const updateDraft = useCallback((updater: BouquetConfig | ((prev: BouquetConfig) => BouquetConfig)) => {
    setDraft((prev) => {
      const next = sanitizeBouquetConfig(typeof updater === 'function' ? updater(prev) : updater);
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      draftTimerRef.current = setTimeout(() => {
        void saveFlowerDraft(next);
      }, 160);
      return next;
    });
  }, []);

  const resetDraft = useCallback(() => {
    const fresh = createDefaultBouquetConfig();
    setDraft(fresh);
    void saveFlowerDraft(fresh);
  }, []);

  const syncedGifts = useMemo(
    () => extractSyncedFlowerGifts(privateSpace?.sharedRecords ?? []),
    [privateSpace?.sharedRecords],
  );

  const allGifts = useMemo(
    () => mergeFlowerGiftLists(localGifts, syncedGifts),
    [localGifts, syncedGifts],
  );

  const receivedGifts = useMemo(
    () => allGifts.filter((g) => g.senderRole !== myRole && !g.deletedAtIso),
    [allGifts, myRole],
  );

  const sentGifts = useMemo(
    () => allGifts.filter((g) => g.senderRole === myRole && !g.deletedAtIso),
    [allGifts, myRole],
  );

  const gallerySavedGifts = useMemo(
    () => allGifts.filter((g) => !g.deletedAtIso && Boolean(g.savedInGalleryAtIso)),
    [allGifts],
  );

  const commitLocalGifts = useCallback(
    (updater: (prev: FlowerGiftRecord[]) => FlowerGiftRecord[]) => {
      setLocalGifts((prev) => {
        const next = updater(prev);
        void saveLocalFlowerGifts(next);
        return next;
      });
    },
    [],
  );

  const sendBouquetGift = useCallback(
    async (
      bouquetInput: BouquetConfig,
      options?: { existingGiftId?: string; alsoSaveToGallery?: boolean; announceInChat?: boolean },
    ): Promise<{ ok: boolean; gift: FlowerGiftRecord; error?: string }> => {
      const bouquet = sanitizeBouquetConfig(bouquetInput);
      const id = options?.existingGiftId ?? createFlowerGiftId();
      const nowIso = new Date().toISOString();

      if (getTotalStemCount(bouquet) === 0) {
        const invalidGift: FlowerGiftRecord = {
          id,
          bouquet,
          senderRole: myRole,
          recipientRole: partnerRole,
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
          rev: 1,
          deliveryStatus: 'failed',
          lastError: 'Add at least one flower stem before sending.',
        };
        return { ok: false, gift: invalidGift, error: invalidGift.lastError ?? undefined };
      }

      const prev = allGifts.find((g) => g.id === id);
      const nextRev = (prev?.rev ?? 0) + 1;
      const sendingGift: FlowerGiftRecord = {
        id,
        bouquet,
        senderRole: myRole,
        recipientRole: partnerRole,
        createdAtIso: prev?.createdAtIso ?? nowIso,
        updatedAtIso: nowIso,
        rev: nextRev,
        deliveryStatus: 'sending',
        lastError: null,
        savedInGalleryAtIso:
          prev?.savedInGalleryAtIso ?? (options?.alsoSaveToGallery ? nowIso : null),
        deletedAtIso: null,
      };

      commitLocalGifts((cur) => [sendingGift, ...cur.filter((g) => g.id !== id)]);

      if (!privateSpace || !syncConfigured) {
        const offlineError =
          'Private partner sync is offline right now. Your bouquet is saved locally and ready to retry.';
        const failedGift: FlowerGiftRecord = {
          ...sendingGift,
          deliveryStatus: 'failed',
          lastError: offlineError,
        };
        commitLocalGifts((cur) => [failedGift, ...cur.filter((g) => g.id !== id)]);
        return { ok: false, gift: failedGift, error: offlineError };
      }

      try {
        const syncedPayload = serializeFlowerGiftRecord({
          ...sendingGift,
          deliveryStatus: 'sent',
        });
        await privateSpace.upsertSharedFeature(
          FLOWER_SHARED_RECORD_TYPE,
          toSharedFlowerRecordId(id),
          syncedPayload,
        );

        const confirmedGift: FlowerGiftRecord = {
          ...sendingGift,
          deliveryStatus: 'sent',
          lastError: null,
          updatedAtIso: new Date().toISOString(),
        };
        commitLocalGifts((cur) => [confirmedGift, ...cur.filter((g) => g.id !== id)]);

        // Optionally leave a warm postcard inside the existing private chat (never blocks delivery)
        if (options?.announceInChat) {
          const summary = summarizeBouquetLabel(bouquet);
          void privateSpace
            .sendChatMessage(
              `Sent a blooming Flower Bouquet (${summary}) — open Flower Studio from Letters or tap below.`,
              null,
              {
                messageKind: 'postcard',
                postcard: {
                  templateId: `flower-gift:${id}`,
                  title: bouquet.message.recipientName
                    ? `Blooming Bouquet for ${bouquet.message.recipientName}`
                    : 'A Blooming Flower Bouquet for You',
                  body:
                    bouquet.message.message.trim() ||
                    `${summary} crafted in Flower Studio.`,
                },
              },
            )
            .catch(() => undefined);
        }

        return { ok: true, gift: confirmedGift };
      } catch (err) {
        const msg =
          err instanceof Error && err.message.trim()
            ? err.message
            : 'Delivery paused on network — tap Retry to send again.';
        const failedGift: FlowerGiftRecord = {
          ...sendingGift,
          deliveryStatus: 'failed',
          lastError: msg,
        };
        commitLocalGifts((cur) => [failedGift, ...cur.filter((g) => g.id !== id)]);
        return { ok: false, gift: failedGift, error: msg };
      }
    },
    [allGifts, commitLocalGifts, myRole, partnerRole, privateSpace, syncConfigured],
  );

  const saveBouquetToGallery = useCallback(
    async (input: {
      gift?: FlowerGiftRecord;
      bouquet?: BouquetConfig;
    }): Promise<FlowerGiftRecord | null> => {
      const nowIso = new Date().toISOString();
      if (input.gift) {
        const updated: FlowerGiftRecord = {
          ...input.gift,
          savedInGalleryAtIso: input.gift.savedInGalleryAtIso ?? nowIso,
          updatedAtIso: nowIso,
          deletedAtIso: null,
        };
        commitLocalGifts((cur) => [updated, ...cur.filter((g) => g.id !== updated.id)]);
        return updated;
      }
      if (!input.bouquet) return null;
      const clean = sanitizeBouquetConfig(input.bouquet);
      if (getTotalStemCount(clean) === 0) return null;

      const created: FlowerGiftRecord = {
        id: createFlowerGiftId(),
        bouquet: clean,
        senderRole: myRole,
        recipientRole: partnerRole,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        rev: 1,
        deliveryStatus: 'draft',
        savedInGalleryAtIso: nowIso,
        deletedAtIso: null,
      };
      commitLocalGifts((cur) => [created, ...cur]);
      return created;
    },
    [commitLocalGifts, myRole, partnerRole],
  );

  const deleteSavedBouquet = useCallback(
    async (giftId: string, options?: { removeSharedRemote?: boolean }) => {
      const nowIso = new Date().toISOString();
      commitLocalGifts((cur) =>
        cur.map((g) =>
          g.id === giftId
            ? {
                ...g,
                savedInGalleryAtIso: null,
                deletedAtIso: options?.removeSharedRemote ? nowIso : g.deletedAtIso,
                updatedAtIso: nowIso,
              }
            : g,
        ),
      );
      if (options?.removeSharedRemote && privateSpace) {
        await privateSpace
          .deleteSharedFeature(FLOWER_SHARED_RECORD_TYPE, toSharedFlowerRecordId(giftId))
          .catch(() => undefined);
      }
    },
    [commitLocalGifts, privateSpace],
  );

  return {
    myRole,
    syncConfigured,
    draft,
    draftLoaded,
    giftsLoaded,
    updateDraft,
    resetDraft,
    allGifts,
    receivedGifts,
    sentGifts,
    gallerySavedGifts,
    sendBouquetGift,
    saveBouquetToGallery,
    deleteSavedBouquet,
  };
}
