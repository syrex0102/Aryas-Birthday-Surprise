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
  type GalleryMemoryMeta,
  type JourneyEventKind,
  type JourneyMilestone,
  type ScrapbookLayout,
  type ScrapbookPage,
  type SurpriseBoxItem,
  type SurpriseWrapStyleId,
  type TwoPersonLocalState,
} from '@/services/features/twoPersonStore';
import { triggerCelebration } from '@/services/features/celebrationBus';
import type { PairRole } from '@/services/sync/privateSpaceModel';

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
      linkedDiaryId?: string | null;
      linkedMilestoneId?: string | null;
    }) => {
      const now = new Date().toISOString();
      const existing = input.id ? scrapbooks.find((s) => s.id === input.id) : undefined;
      const page: ScrapbookPage = {
        id: existing?.id ?? `sb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim() || 'Our Memory Page',
        caption: input.caption.trim(),
        dateYmd: input.dateYmd,
        photoIds: Array.from(new Set(input.photoIds)),
        coverPhotoId: input.coverPhotoId ?? input.photoIds[0] ?? null,
        layout: input.layout ?? existing?.layout ?? 'polaroid',
        stickers: input.stickers ?? existing?.stickers ?? ['✦', '♡'],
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
      await privateSpace
        ?.upsertSharedFeature?.('memory_moment', page.id, page as unknown as Record<string, unknown>)
        .catch(() => undefined);
    },
    [myRole, privateSpace, scrapbooks, updateLocal],
  );

  const deleteScrapbook = useCallback(
    async (id: string) => {
      // Deleting a scrapbook page NEVER touches original Gallery media.
      updateLocal((prev) => ({ ...prev, scrapbooks: prev.scrapbooks.filter((s) => s.id !== id) }));
      await privateSpace?.deleteSharedFeature?.('memory_moment', id).catch(() => undefined);
    },
    [privateSpace, updateLocal],
  );

  const createSurprise = useCallback(
    async (input: {
      title: string;
      secretBody: string;
      mediaPhotoId?: number | null;
      wrapStyle?: SurpriseWrapStyleId;
      unlockAtIso?: string | null;
    }) => {
      const now = new Date().toISOString();
      const item: SurpriseBoxItem = {
        id: `sx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim() || 'A Surprise For You',
        secretBody: input.secretBody.trim(),
        mediaPhotoId: input.mediaPhotoId ?? null,
        wrapStyle: input.wrapStyle ?? 'rose-velvet',
        fromRole: myRole,
        toRole: myRole === 'primary' ? 'paired' : 'primary',
        unlockAtIso: input.unlockAtIso ?? null,
        openedAtIso: null,
        withdrawnAtIso: null,
        rev: 1,
        createdAt: now,
        updatedAt: now,
      };
      updateLocal((prev) => ({ ...prev, surprises: [item, ...prev.surprises] }));
      await privateSpace
        ?.upsertSharedFeature?.(
          'open_when',
          item.id,
          item as unknown as Record<string, unknown>,
          input.unlockAtIso ?? null,
        )
        .catch(() => undefined);
    },
    [myRole, privateSpace, updateLocal],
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
      await privateSpace?.deleteSharedFeature?.('open_when', id).catch(() => undefined);
    },
    [privateSpace, updateLocal],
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
    surprises,
    galleryMemories,
    getTimeline,
    addOrUpdateMilestone,
    deleteMilestone,
    upsertBucketItem,
    deleteBucketItem,
    upsertScrapbook,
    deleteScrapbook,
    createSurprise,
    openSurprise,
    withdrawSurprise,
    saveGalleryMemoryMeta,
  };
}
