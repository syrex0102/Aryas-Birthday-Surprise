/**
 * Single shared React hook bridging `twoPersonStore.ts` offline persistence with
 * `PrivateSpaceContext`'s E2EE `sharedRecords` sync layer.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import {
  buildJourneyTimeline,
  createEmptyTwoPersonState,
  extractSharedFeatureCollections,
  loadTwoPersonState,
  mergeByRev,
  saveTwoPersonState,
  type BucketCategory,
  type BucketItem,
  type ConstellationStarItem,
  type GalleryMemoryMeta,
  type JourneyEventKind,
  type JourneyMilestone,
  type MysteryEnvelopeItem,
  type ScrapbookLayout,
  type ScrapbookPage,
  type SurpriseBoxItem,
  type SurpriseWrapStyleId,
  type TwoPersonLocalState,
  type WaxSealColorId,
} from '@/services/features/twoPersonStore';
import { triggerCelebration } from '@/services/features/celebrationBus';
import type { ChatAttachmentMeta, PairRole } from '@/services/sync/privateSpaceModel';
import type { SharedRecordType } from '@/modules/private-vault/VaultSyncService';

export function useTwoPersonFeatures() {
  const privateSpace = useOptionalPrivateSpace();
  const [localState, setLocalState] = useState<TwoPersonLocalState>(createEmptyTwoPersonState);
  const [loaded, setLoaded] = useState(false);
  const stateRef = useRef(localState);
  stateRef.current = localState;

  const myRole: PairRole = privateSpace?.identity?.role === 'paired' ? 'paired' : 'primary';

  useEffect(() => {
    let active = true;
    void loadTwoPersonState().then((s) => {
      if (active) {
        setLocalState(s);
        setLoaded(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const updateLocal = useCallback((updater: (prev: TwoPersonLocalState) => TwoPersonLocalState) => {
    setLocalState((prev) => {
      const next = updater(prev);
      void saveTwoPersonState(next);
      return next;
    });
  }, []);

  const extracted = useMemo(
    () =>
      extractSharedFeatureCollections(
        privateSpace?.sharedRecords ?? [],
        localState.openedSurpriseIds,
      ),
    [localState.openedSurpriseIds, privateSpace?.sharedRecords],
  );

  const milestones = useMemo(
    () => mergeByRev(localState.milestones, extracted.milestones, extracted.deletedMilestoneIds),
    [extracted.deletedMilestoneIds, extracted.milestones, localState.milestones],
  );

  const bucketItems = useMemo(
    () => mergeByRev(localState.bucketItems, extracted.bucketItems, extracted.deletedBucketIds),
    [extracted.bucketItems, extracted.deletedBucketIds, localState.bucketItems],
  );

  const scrapbooks = useMemo(
    () => mergeByRev(localState.scrapbooks, extracted.scrapbooks, extracted.deletedScrapbookIds),
    [extracted.deletedScrapbookIds, extracted.scrapbooks, localState.scrapbooks],
  );

  const surprises = useMemo(
    () => mergeByRev(localState.surprises, extracted.surprises, extracted.deletedSurpriseIds),
    [extracted.deletedSurpriseIds, extracted.surprises, localState.surprises],
  );

  const mysteryEnvelopes = useMemo(
    () => mergeByRev(localState.mysteryEnvelopes, extracted.mysteryEnvelopes, extracted.deletedEnvelopeIds),
    [extracted.deletedEnvelopeIds, extracted.mysteryEnvelopes, localState.mysteryEnvelopes],
  );

  const constellationStars = useMemo(
    () => mergeByRev(localState.constellationStars, extracted.constellationStars, extracted.deletedStarIds),
    [extracted.constellationStars, extracted.deletedStarIds, localState.constellationStars],
  );

  const syncRecordWithCompatFallback = useCallback(
    async (
      primaryType: SharedRecordType,
      fallbackType: SharedRecordType,
      id: string,
      payload: Record<string, unknown>,
      unlockAt?: string | null,
    ): Promise<boolean> => {
      if (!privateSpace?.upsertSharedFeature) return false;
      try {
        await privateSpace.upsertSharedFeature(primaryType, id, payload, unlockAt ?? null);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (
          fallbackType !== primaryType &&
          (msg.includes('invalid') || msg.includes('unsupported') || msg.includes('record') || msg.includes('check'))
        ) {
          try {
            await privateSpace.upsertSharedFeature(fallbackType, id, payload, unlockAt ?? null);
            return true;
          } catch {
            return false;
          }
        }
        return false;
      }
    },
    [privateSpace],
  );

  const deleteRecordWithCompatFallback = useCallback(
    async (primaryType: SharedRecordType, fallbackType: SharedRecordType, id: string) => {
      if (!privateSpace?.deleteSharedFeature) return;
      await privateSpace.deleteSharedFeature(primaryType, id).catch(() => undefined);
      if (fallbackType !== primaryType) {
        await privateSpace.deleteSharedFeature(fallbackType, id).catch(() => undefined);
      }
    },
    [privateSpace],
  );

  const getTrustedNowMs = useCallback(
    () => privateSpace?.getTrustedNowMs?.() ?? Date.now(),
    [privateSpace],
  );

  const galleryMemories = useMemo<Record<number, GalleryMemoryMeta>>(
    () => ({ ...extracted.galleryMemories, ...localState.galleryMemories }),
    [extracted.galleryMemories, localState.galleryMemories],
  );

  const addOrUpdateMilestone = useCallback(
    async (input: { id?: string; title: string; caption: string; dateYmd: string; photoId?: number | null }) => {
      const now = new Date().toISOString();
      const existing = input.id ? milestones.find((m) => m.id === input.id) : undefined;
      const item: JourneyMilestone = {
        id: existing?.id ?? `jm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim(),
        caption: input.caption.trim(),
        dateYmd: input.dateYmd,
        kind: 'milestone',
        photoId: input.photoId ?? null,
        authorRole: existing?.authorRole ?? myRole,
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      updateLocal((prev) => ({
        ...prev,
        milestones: [item, ...prev.milestones.filter((m) => m.id !== item.id)],
      }));
      if (!existing) {
        triggerCelebration({
          id: `mile-${item.id}`,
          title: 'Milestone Saved',
          subtitle: item.title,
          accent: '#F5D28A',
        });
      }
      await privateSpace
        ?.upsertSharedFeature?.('milestone', item.id, item as unknown as Record<string, unknown>)
        .catch(() => undefined);
    },
    [milestones, myRole, privateSpace, updateLocal],
  );

  const deleteMilestone = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({ ...prev, milestones: prev.milestones.filter((m) => m.id !== id) }));
      await privateSpace?.deleteSharedFeature?.('milestone', id).catch(() => undefined);
    },
    [privateSpace, updateLocal],
  );

  const upsertBucketItem = useCallback(
    async (input: {
      id?: string;
      title: string;
      description: string;
      category: BucketCategory;
      targetDate?: string | null;
      status?: BucketItem['status'];
      linkedPhotoId?: number | null;
    }) => {
      const now = new Date().toISOString();
      const existing = input.id ? bucketItems.find((b) => b.id === input.id) : undefined;
      const nextStatus = input.status ?? existing?.status ?? 'active';
      const becameDone = existing?.status !== 'completed' && nextStatus === 'completed';
      const item: BucketItem = {
        id: existing?.id ?? `bl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category,
        targetDate: input.targetDate ?? existing?.targetDate ?? null,
        status: nextStatus,
        createdBy: existing?.createdBy ?? myRole,
        completedAt: nextStatus === 'completed' ? existing?.completedAt ?? now : null,
        completedBy: nextStatus === 'completed' ? existing?.completedBy ?? myRole : null,
        linkedPhotoId: input.linkedPhotoId ?? existing?.linkedPhotoId ?? null,
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      updateLocal((prev) => ({
        ...prev,
        bucketItems: [item, ...prev.bucketItems.filter((b) => b.id !== item.id)],
      }));
      if (becameDone) {
        triggerCelebration({
          id: `bucket-done-${item.id}`,
          title: 'Bucket Goal Complete!',
          subtitle: item.title,
          accent: '#34D399',
        });
      }
      await privateSpace
        ?.upsertSharedFeature?.('milestone', item.id, item as unknown as Record<string, unknown>)
        .catch(() => undefined);
    },
    [bucketItems, myRole, privateSpace, updateLocal],
  );

  const deleteBucketItem = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({ ...prev, bucketItems: prev.bucketItems.filter((b) => b.id !== id) }));
      await privateSpace?.deleteSharedFeature?.('milestone', id).catch(() => undefined);
    },
    [privateSpace, updateLocal],
  );

  const upsertScrapbook = useCallback(
    async (input: {
      id?: string;
      title: string;
      caption: string;
      dateYmd: string;
      photoIds: number[];
      coverPhotoId?: number | null;
      layout?: ScrapbookLayout;
      stickers?: string[];
      notes?: string;
      mediaAttachments?: ChatAttachmentMeta[];
      sketchJson?: string | null;
      visibility?: 'shared' | 'private';
      orderIndex?: number;
      linkedDiaryId?: string | null;
      linkedMilestoneId?: string | null;
    }) => {
      const now = new Date().toISOString();
      const existing = input.id ? scrapbooks.find((s) => s.id === input.id) : undefined;
      const nextVisibility = input.visibility ?? existing?.visibility ?? 'shared';
      const page: ScrapbookPage = {
        id: existing?.id ?? `sb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim() || 'Our Memory Page',
        caption: input.caption.trim(),
        notes: input.notes !== undefined ? input.notes : existing?.notes ?? '',
        dateYmd: input.dateYmd,
        photoIds: Array.from(new Set(input.photoIds)),
        coverPhotoId: input.coverPhotoId ?? input.photoIds[0] ?? null,
        mediaAttachments: input.mediaAttachments ?? existing?.mediaAttachments ?? [],
        sketchJson: input.sketchJson !== undefined ? input.sketchJson : existing?.sketchJson ?? null,
        layout: input.layout ?? existing?.layout ?? 'polaroid',
        stickers: input.stickers ?? existing?.stickers ?? ['✦', '♡'],
        visibility: nextVisibility,
        orderIndex: input.orderIndex ?? existing?.orderIndex ?? scrapbooks.length,
        linkedDiaryId: input.linkedDiaryId ?? existing?.linkedDiaryId ?? null,
        linkedMilestoneId: input.linkedMilestoneId ?? existing?.linkedMilestoneId ?? null,
        authorRole: existing?.authorRole ?? myRole,
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      updateLocal((prev) => ({
        ...prev,
        scrapbooks: [page, ...prev.scrapbooks.filter((s) => s.id !== page.id)],
      }));
      if (nextVisibility === 'private') {
        await deleteRecordWithCompatFallback('scrapbook_page', 'memory_moment', page.id);
        return true;
      }
      return syncRecordWithCompatFallback(
        'scrapbook_page',
        'memory_moment',
        page.id,
        page as unknown as Record<string, unknown>,
      );
    },
    [deleteRecordWithCompatFallback, myRole, scrapbooks, syncRecordWithCompatFallback, updateLocal],
  );

  const reorderScrapbooks = useCallback(
    async (orderedIds: string[]) => {
      const idxMap = new Map<string, number>();
      orderedIds.forEach((id, i) => idxMap.set(id, i));
      const now = new Date().toISOString();
      const updated: ScrapbookPage[] = scrapbooks.map((sb, fallbackIdx) => ({
        ...sb,
        orderIndex: idxMap.get(sb.id) ?? sb.orderIndex ?? fallbackIdx,
        rev: sb.rev + 1,
        updatedAt: now,
      }));
      updateLocal((prev) => ({ ...prev, scrapbooks: updated }));
      for (const sb of updated) {
        if (sb.visibility !== 'private') {
          await syncRecordWithCompatFallback(
            'scrapbook_page',
            'memory_moment',
            sb.id,
            sb as unknown as Record<string, unknown>,
          );
        }
      }
    },
    [scrapbooks, syncRecordWithCompatFallback, updateLocal],
  );

  const deleteScrapbook = useCallback(
    async (id: string) => {
      // Deleting a scrapbook page NEVER touches original Gallery media.
      updateLocal((prev) => ({ ...prev, scrapbooks: prev.scrapbooks.filter((s) => s.id !== id) }));
      await deleteRecordWithCompatFallback('scrapbook_page', 'memory_moment', id);
    },
    [deleteRecordWithCompatFallback, updateLocal],
  );

  const createSurprise = useCallback(
    async (input: {
      id?: string;
      title: string;
      description?: string;
      secretBody: string;
      mediaPhotoId?: number | null;
      mediaAttachment?: ChatAttachmentMeta | null;
      mediaKind?: 'photo' | 'video' | 'audio' | null;
      linkedMemory?: SurpriseBoxItem['linkedMemory'];
      recipientName?: string | null;
      senderName?: string | null;
      wrapStyle?: SurpriseWrapStyleId;
      unlockAtIso?: string | null;
      isDraft?: boolean;
    }): Promise<boolean> => {
      const now = new Date().toISOString();
      const existing = input.id ? surprises.find((s) => s.id === input.id) : undefined;
      const item: SurpriseBoxItem = {
        id: existing?.id ?? `sx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim() || 'A Surprise For You',
        description: input.description?.trim() || undefined,
        secretBody: input.secretBody.trim(),
        mediaPhotoId: input.mediaPhotoId ?? null,
        mediaAttachment: input.mediaAttachment ?? null,
        mediaKind: input.mediaKind ?? (input.mediaPhotoId ? 'photo' : null),
        linkedMemory: input.linkedMemory ?? existing?.linkedMemory ?? null,
        recipientName: input.recipientName ?? null,
        senderName: input.senderName ?? null,
        wrapStyle: input.wrapStyle ?? existing?.wrapStyle ?? 'rose-velvet',
        fromRole: existing?.fromRole ?? myRole,
        toRole: (existing?.fromRole ?? myRole) === 'primary' ? 'paired' : 'primary',
        unlockAtIso: input.unlockAtIso ?? null,
        openedAtIso: existing?.openedAtIso ?? null,
        withdrawnAtIso: null,
        isDraft: Boolean(input.isDraft),
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      updateLocal((prev) => ({
        ...prev,
        surprises: [item, ...prev.surprises.filter((s) => s.id !== item.id)],
      }));
      if (item.isDraft) {
        return true;
      }
      const synced = await syncRecordWithCompatFallback(
        'open_when',
        'open_when',
        item.id,
        item as unknown as Record<string, unknown>,
        input.unlockAtIso ?? null,
      );
      if (synced && !existing) {
        void privateSpace?.sendPartnerFeatureNotification?.(
          item.id,
          'surprise_unlocked',
          '/surprises',
        );
      }
      return synced;
    },
    [myRole, privateSpace, surprises, syncRecordWithCompatFallback, updateLocal],
  );

  const openSurprise = useCallback(
    async (item: SurpriseBoxItem) => {
      const now = new Date().toISOString();
      updateLocal((prev) => ({
        ...prev,
        openedSurpriseIds: Array.from(new Set([...prev.openedSurpriseIds, item.id])),
        surprises: prev.surprises.map((s) =>
          s.id === item.id ? { ...s, openedAtIso: s.openedAtIso ?? now } : s,
        ),
      }));
      triggerCelebration({
        id: `surprise-open-${item.id}`,
        title: 'Surprise Opened!',
        subtitle: item.title,
        accent: '#FF4B9E',
      });
    },
    [updateLocal],
  );

  const withdrawSurprise = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({ ...prev, surprises: prev.surprises.filter((s) => s.id !== id) }));
      await deleteRecordWithCompatFallback('open_when', 'open_when', id);
    },
    [deleteRecordWithCompatFallback, updateLocal],
  );

  const upsertMysteryEnvelope = useCallback(
    async (input: {
      id?: string;
      title: string;
      secretBody: string;
      waxColor?: WaxSealColorId;
      mediaPhotoId?: number | null;
      mediaAttachment?: ChatAttachmentMeta | null;
      mediaKind?: 'photo' | 'video' | null;
      recipientName?: string | null;
      senderName?: string | null;
      unlockAtIso?: string | null;
      isDraft?: boolean;
    }): Promise<boolean> => {
      const now = new Date().toISOString();
      const existing = input.id ? mysteryEnvelopes.find((e) => e.id === input.id) : undefined;
      const item: MysteryEnvelopeItem = {
        id: existing?.id ?? `env-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim() || 'A Sealed Mystery Envelope',
        secretBody: input.secretBody.trim(),
        waxColor: input.waxColor ?? existing?.waxColor ?? 'crimson',
        mediaPhotoId: input.mediaPhotoId ?? null,
        mediaAttachment: input.mediaAttachment ?? null,
        mediaKind: input.mediaKind ?? (input.mediaPhotoId ? 'photo' : null),
        recipientName: input.recipientName ?? null,
        senderName: input.senderName ?? null,
        fromRole: existing?.fromRole ?? myRole,
        toRole: (existing?.fromRole ?? myRole) === 'primary' ? 'paired' : 'primary',
        unlockAtIso: input.unlockAtIso ?? null,
        openedAtIso: existing?.openedAtIso ?? null,
        withdrawnAtIso: null,
        isDraft: Boolean(input.isDraft),
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      updateLocal((prev) => ({
        ...prev,
        mysteryEnvelopes: [item, ...prev.mysteryEnvelopes.filter((e) => e.id !== item.id)],
      }));
      if (item.isDraft) {
        return true;
      }
      // Uses `open_when` with `env-` prefix so server-side `unlock_at` & `timeLocked` enforce lock live today!
      const synced = await syncRecordWithCompatFallback(
        'open_when',
        'open_when',
        item.id,
        item as unknown as Record<string, unknown>,
        input.unlockAtIso ?? null,
      );
      if (synced && !existing) {
        void privateSpace?.sendPartnerFeatureNotification?.(
          item.id,
          'surprise_unlocked',
          '/mystery-envelope',
        );
      }
      return synced;
    },
    [myRole, mysteryEnvelopes, privateSpace, syncRecordWithCompatFallback, updateLocal],
  );

  const openMysteryEnvelope = useCallback(
    async (item: MysteryEnvelopeItem) => {
      const now = new Date().toISOString();
      updateLocal((prev) => ({
        ...prev,
        openedSurpriseIds: Array.from(new Set([...prev.openedSurpriseIds, item.id])),
        mysteryEnvelopes: prev.mysteryEnvelopes.map((e) =>
          e.id === item.id ? { ...e, openedAtIso: e.openedAtIso ?? now } : e,
        ),
      }));
      triggerCelebration({
        id: `env-open-${item.id}`,
        title: 'Envelope Unsealed',
        subtitle: item.title,
        accent: '#F5D28A',
      });
    },
    [updateLocal],
  );

  const withdrawMysteryEnvelope = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({
        ...prev,
        mysteryEnvelopes: prev.mysteryEnvelopes.filter((e) => e.id !== id),
      }));
      await deleteRecordWithCompatFallback('open_when', 'mystery_envelope', id);
    },
    [deleteRecordWithCompatFallback, updateLocal],
  );

  const upsertConstellationStar = useCallback(
    async (input: {
      id?: string;
      title: string;
      note: string;
      dateYmd: string;
      xPct: number;
      yPct: number;
      brightness?: ConstellationStarItem['brightness'];
      tint?: string;
      visibility?: 'shared' | 'private';
      photoId?: number | null;
      mediaAttachment?: ChatAttachmentMeta | null;
      linkedMemory?: ConstellationStarItem['linkedMemory'];
      connectedToIds?: string[];
    }): Promise<boolean> => {
      const now = new Date().toISOString();
      const existing = input.id ? constellationStars.find((s) => s.id === input.id) : undefined;
      const nextVis = input.visibility ?? existing?.visibility ?? 'shared';
      const star: ConstellationStarItem = {
        id: existing?.id ?? `cs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim(),
        note: input.note.trim(),
        dateYmd: input.dateYmd,
        xPct: Math.max(0.08, Math.min(0.92, input.xPct)),
        yPct: Math.max(0.1, Math.min(0.9, input.yPct)),
        brightness: input.brightness ?? existing?.brightness ?? 'bright',
        tint: input.tint ?? existing?.tint ?? '#F5D28A',
        visibility: nextVis,
        photoId: input.photoId ?? existing?.photoId ?? null,
        mediaAttachment: input.mediaAttachment !== undefined ? input.mediaAttachment : existing?.mediaAttachment ?? null,
        linkedMemory: input.linkedMemory !== undefined ? input.linkedMemory : existing?.linkedMemory ?? null,
        connectedToIds: input.connectedToIds ?? existing?.connectedToIds ?? [],
        authorRole: existing?.authorRole ?? myRole,
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      updateLocal((prev) => ({
        ...prev,
        constellationStars: [star, ...prev.constellationStars.filter((s) => s.id !== star.id)],
      }));
      if (nextVis === 'private') {
        await deleteRecordWithCompatFallback('constellation_star', 'milestone', star.id);
        return true;
      }
      return syncRecordWithCompatFallback(
        'constellation_star',
        'milestone',
        star.id,
        star as unknown as Record<string, unknown>,
      );
    },
    [constellationStars, deleteRecordWithCompatFallback, myRole, syncRecordWithCompatFallback, updateLocal],
  );

  const deleteConstellationStar = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({
        ...prev,
        constellationStars: prev.constellationStars
          .filter((s) => s.id !== id)
          .map((s) => ({ ...s, connectedToIds: s.connectedToIds.filter((c) => c !== id) })),
      }));
      await deleteRecordWithCompatFallback('constellation_star', 'milestone', id);
    },
    [deleteRecordWithCompatFallback, updateLocal],
  );

  const saveGalleryMemoryMeta = useCallback(
    async (input: {
      photoId: number;
      captionNote: string;
      dateYmd: string;
      tags: string[];
      sharedWithPartner: boolean;
      linkedMilestoneId?: string | null;
    }) => {
      const existing = galleryMemories[input.photoId];
      const meta: GalleryMemoryMeta = {
        ...input,
        rev: (existing?.rev ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      };
      updateLocal((prev) => ({
        ...prev,
        galleryMemories: { ...prev.galleryMemories, [input.photoId]: meta },
      }));
      if (meta.sharedWithPartner) {
        await privateSpace
          ?.upsertSharedFeature?.('memory_moment', `gm-${input.photoId}`, meta as unknown as Record<string, unknown>)
          .catch(() => undefined);
      } else {
        await privateSpace?.deleteSharedFeature?.('memory_moment', `gm-${input.photoId}`).catch(() => undefined);
      }
    },
    [galleryMemories, privateSpace, updateLocal],
  );

  const getTimeline = useCallback(
    (filter: 'all' | JourneyEventKind = 'all') =>
      buildJourneyTimeline({
        milestones,
        diaryEntries: privateSpace?.diaryEntries ?? [],
        scrapbooks,
        bucketItems,
        galleryMemories: Object.values(galleryMemories),
        filter,
      }),
    [bucketItems, galleryMemories, milestones, privateSpace?.diaryEntries, scrapbooks],
  );

  return {
    loaded,
    myRole,
    milestones,
    bucketItems,
    scrapbooks,
    constellationStars,
    surprises,
    mysteryEnvelopes,
    galleryMemories,
    getTrustedNowMs,
    getTimeline,
    addOrUpdateMilestone,
    deleteMilestone,
    upsertBucketItem,
    deleteBucketItem,
    upsertScrapbook,
    reorderScrapbooks,
    deleteScrapbook,
    upsertConstellationStar,
    deleteConstellationStar,
    createSurprise,
    openSurprise,
    withdrawSurprise,
    upsertMysteryEnvelope,
    openMysteryEnvelope,
    withdrawMysteryEnvelope,
    saveGalleryMemoryMeta,
  };
}
