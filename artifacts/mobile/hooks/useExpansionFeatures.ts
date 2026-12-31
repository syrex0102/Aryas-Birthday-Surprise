/**
 * React hook unifying offline storage + E2EE paired synchronization
 * for V2 Expansion Features (Bottles, Time Capsules, Calendar Sync,
 * Playlist Studio, Memory Map, Mood Lights).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { loadCalendarEvents, saveCalendarEvents } from '@/services/diary/diaryCalendarEvents';
import {
  removeCalendarEventFromList,
  upsertCalendarEventInList,
  type CalendarRepeatRule,
  type DiaryCalendarCategory,
  type DiaryCalendarEvent,
} from '@/services/diary/diaryCalendarModel';
import { scheduleCalendarEventReminder } from '@/services/diary/diaryReminder';
import {
  createOrUpdateCustomPlaylist,
  mergeCustomSharedPlaylists,
  PLAYLIST_STUDIO_RECORD_TYPE,
  type CustomSharedPlaylist,
  type LocalAudioTrackRef,
} from '@/services/audio/sharedMusicModel';
import {
  applyBottleDeliveryAck,
  applyBottleOpenOnce,
  clampBrightness,
  shouldAcceptMoodLightUpdate,
  type BottleMessageItem,
  type BottleThemeId,
  type LinkedMemoryRef,
  type MemoryMapPin,
  type MoodLightState,
  type TimeCapsuleItem,
} from '@/services/features/expansionFeaturesModel';
import {
  createEmptyExpansionState,
  extractExpansionCollections,
  loadExpansionLocalState,
  mergeBottleLists,
  mergeCapsuleLists,
  mergeMapPinLists,
  mergeSyncedCalendarLists,
  saveExpansionLocalState,
  type ExpansionLocalState,
} from '@/services/features/expansionFeaturesStore';
import { triggerCelebration } from '@/services/features/celebrationBus';
import { createCoalescedDispatcher } from '@/services/sync/universalSyncEngine';
import type { ChatAttachmentMeta, PairRole } from '@/services/sync/privateSpaceModel';
import type { SharedRecordType } from '@/modules/private-vault/VaultSyncService';

export function useExpansionFeatures() {
  const privateSpace = useOptionalPrivateSpace();
  const [localState, setLocalState] = useState<ExpansionLocalState>(createEmptyExpansionState);
  const [diaryCalendarLocal, setDiaryCalendarLocal] = useState<DiaryCalendarEvent[]>([]);
  const [loaded, setLoaded] = useState(false);

  const myRole: PairRole = privateSpace?.identity?.role === 'paired' ? 'paired' : 'primary';
  const myDeviceId = privateSpace?.identity?.deviceId ?? null;
  const isOnline = (privateSpace?.connectionState ?? 'syncing') !== 'offline';
  const hasTrustedServerTime = Boolean(privateSpace?.pairIdentity && isOnline);

  useEffect(() => {
    let active = true;
    void Promise.all([loadExpansionLocalState(), loadCalendarEvents()]).then(([exp, cal]) => {
      if (!active) return;
      setLocalState(exp);
      setDiaryCalendarLocal(cal);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const updateLocal = useCallback((updater: (prev: ExpansionLocalState) => ExpansionLocalState) => {
    setLocalState((prev) => {
      const next = updater(prev);
      void saveExpansionLocalState(next);
      return next;
    });
  }, []);

  const syncRecord = useCallback(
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
      } catch {
        if (fallbackType !== primaryType) {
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

  const deleteRecord = useCallback(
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

  const extracted = useMemo(
    () =>
      extractExpansionCollections(
        privateSpace?.sharedRecords ?? [],
        localState.openedBottleIds,
        localState.openedCapsuleIds,
      ),
    [localState.openedBottleIds, localState.openedCapsuleIds, privateSpace?.sharedRecords],
  );

  const deletedSet = useMemo(() => new Set(localState.deletedIds), [localState.deletedIds]);

  const bottles = useMemo(() => {
    const del = new Set([...deletedSet, ...extracted.deletedBottleIds]);
    return mergeBottleLists(localState.bottles, extracted.bottles, del);
  }, [deletedSet, extracted.bottles, extracted.deletedBottleIds, localState.bottles]);

  const capsules = useMemo(() => {
    const del = new Set([...deletedSet, ...extracted.deletedCapsuleIds]);
    return mergeCapsuleLists(localState.capsules, extracted.capsules, del);
  }, [deletedSet, extracted.capsules, extracted.deletedCapsuleIds, localState.capsules]);

  const mapPins = useMemo(() => {
    const del = new Set([...deletedSet, ...extracted.deletedMapPinIds]);
    return mergeMapPinLists(localState.mapPins, extracted.mapPins, del);
  }, [deletedSet, extracted.deletedMapPinIds, extracted.mapPins, localState.mapPins]);

  const calendarEvents = useMemo(() => {
    const del = new Set([...deletedSet, ...extracted.deletedCalendarIds]);
    const combinedLocal = mergeSyncedCalendarLists(diaryCalendarLocal, localState.syncedCalendarEvents, del);
    return mergeSyncedCalendarLists(combinedLocal, extracted.calendarEvents, del);
  }, [deletedSet, diaryCalendarLocal, extracted.calendarEvents, extracted.deletedCalendarIds, localState.syncedCalendarEvents]);

  const customPlaylists = useMemo(
    () => mergeCustomSharedPlaylists(localState.playlists, privateSpace?.sharedRecords ?? []),
    [localState.playlists, privateSpace?.sharedRecords],
  );

  const moodLight = useMemo(() => {
    if (!extracted.latestMoodLight) return localState.moodLight;
    if (!localState.moodLight) return extracted.latestMoodLight;
    return shouldAcceptMoodLightUpdate(localState.moodLight, extracted.latestMoodLight)
      ? extracted.latestMoodLight
      : localState.moodLight;
  }, [extracted.latestMoodLight, localState.moodLight]);

  /* ---------------- A. Message in a Bottle ---------------- */
  const upsertBottle = useCallback(
    async (input: {
      id?: string;
      title: string;
      body: string;
      bottleTheme: BottleThemeId;
      photoId?: number | null;
      mediaAttachment?: ChatAttachmentMeta | null;
      mediaKind?: 'photo' | 'voice' | null;
      linkedMemory?: LinkedMemoryRef | null;
      unlockAtIso?: string | null;
      isDraft?: boolean;
    }): Promise<{ ok: boolean; synced: boolean; item: BottleMessageItem }> => {
      const nowIso = new Date().toISOString();
      const existing = input.id ? bottles.find((b) => b.id === input.id) : undefined;
      const item: BottleMessageItem = {
        id: existing?.id ?? `bot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim() || 'Message in a Bottle',
        body: input.body.trim(),
        bottleTheme: input.bottleTheme,
        photoId: input.photoId ?? null,
        mediaAttachment: input.mediaAttachment ?? null,
        mediaKind: input.mediaKind ?? (input.photoId ? 'photo' : null),
        linkedMemory: input.linkedMemory ?? null,
        fromRole: existing?.fromRole ?? myRole,
        toRole: (existing?.fromRole ?? myRole) === 'primary' ? 'paired' : 'primary',
        unlockAtIso: input.unlockAtIso ?? null,
        sentAtIso: input.isDraft ? null : existing?.sentAtIso ?? nowIso,
        deliveredAtIso: existing?.deliveredAtIso ?? null,
        openedAtIso: existing?.openedAtIso ?? null,
        isDraft: Boolean(input.isDraft),
        synced: false,
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };
      updateLocal((prev) => ({
        ...prev,
        bottles: [item, ...prev.bottles.filter((b) => b.id !== item.id)],
      }));
      if (item.isDraft) {
        return { ok: true, synced: false, item };
      }
      const synced = await syncRecord(
        'bottle_message',
        'open_when',
        item.id,
        item as unknown as Record<string, unknown>,
        input.unlockAtIso ?? null,
      );
      if (synced) {
        const confirmed = { ...item, synced: true };
        updateLocal((prev) => ({
          ...prev,
          bottles: [confirmed, ...prev.bottles.filter((b) => b.id !== item.id)],
        }));
        if (!existing) {
          void privateSpace?.sendPartnerFeatureNotification?.(item.id, 'surprise_unlocked', '/message-bottle');
        }
        return { ok: true, synced: true, item: confirmed };
      }
      return { ok: true, synced: false, item };
    },
    [bottles, myRole, privateSpace, syncRecord, updateLocal],
  );

  const openBottle = useCallback(
    async (bottle: BottleMessageItem) => {
      if (bottle.openedAtIso) return;
      const nowIso = new Date(getTrustedNowMs()).toISOString();
      const updated = applyBottleOpenOnce(applyBottleDeliveryAck(bottle, nowIso), nowIso);
      updateLocal((prev) => ({
        ...prev,
        openedBottleIds: Array.from(new Set([...prev.openedBottleIds, bottle.id])),
        bottles: [updated, ...prev.bottles.filter((b) => b.id !== bottle.id)],
      }));
      triggerCelebration({
        id: `bottle-open-${bottle.id}`,
        title: 'Bottle Uncorked',
        subtitle: bottle.title,
        accent: '#7DD3FC',
      });
      await syncRecord(
        'bottle_message',
        'open_when',
        updated.id,
        updated as unknown as Record<string, unknown>,
        updated.unlockAtIso ?? null,
      );
    },
    [getTrustedNowMs, syncRecord, updateLocal],
  );

  const deleteBottle = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({
        ...prev,
        bottles: prev.bottles.filter((b) => b.id !== id),
        deletedIds: Array.from(new Set([...prev.deletedIds, id])),
      }));
      await deleteRecord('bottle_message', 'open_when', id);
    },
    [deleteRecord, updateLocal],
  );

  /* ---------------- H. Future Time Capsule ---------------- */
  const upsertCapsule = useCallback(
    async (input: {
      id?: string;
      title: string;
      hint?: string;
      message: string;
      photoId?: number | null;
      mediaAttachment?: ChatAttachmentMeta | null;
      mediaKind?: 'photo' | 'voice' | 'video' | null;
      unlockAtIso: string;
    }): Promise<boolean> => {
      const nowIso = new Date().toISOString();
      const existing = input.id ? capsules.find((c) => c.id === input.id) : undefined;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const item: TimeCapsuleItem = {
        id: existing?.id ?? `cap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim() || 'Future Time Capsule',
        hint: input.hint?.trim() || undefined,
        message: input.message.trim(),
        photoId: input.photoId ?? null,
        mediaAttachment: input.mediaAttachment ?? null,
        mediaKind: input.mediaKind ?? (input.photoId ? 'photo' : null),
        fromRole: existing?.fromRole ?? myRole,
        toRole: (existing?.fromRole ?? myRole) === 'primary' ? 'paired' : 'primary',
        unlockAtIso: input.unlockAtIso,
        createdTimezone: existing?.createdTimezone ?? tz,
        openedAtIso: existing?.openedAtIso ?? null,
        requiresOnlineUnlock: true,
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };
      updateLocal((prev) => ({
        ...prev,
        capsules: [item, ...prev.capsules.filter((c) => c.id !== item.id)],
      }));
      return syncRecord(
        'capsule_entry',
        'open_when',
        item.id,
        item as unknown as Record<string, unknown>,
        item.unlockAtIso,
      );
    },
    [capsules, myRole, syncRecord, updateLocal],
  );

  const markCapsuleOpened = useCallback(
    async (cap: TimeCapsuleItem) => {
      if (cap.openedAtIso) return;
      const nowIso = new Date(getTrustedNowMs()).toISOString();
      const next: TimeCapsuleItem = {
        ...cap,
        openedAtIso: nowIso,
        rev: cap.rev + 1,
        updatedAt: nowIso,
      };
      updateLocal((prev) => ({
        ...prev,
        openedCapsuleIds: Array.from(new Set([...prev.openedCapsuleIds, cap.id])),
        capsules: [next, ...prev.capsules.filter((c) => c.id !== cap.id)],
      }));
      await syncRecord('capsule_entry', 'open_when', next.id, next as unknown as Record<string, unknown>, next.unlockAtIso);
    },
    [getTrustedNowMs, syncRecord, updateLocal],
  );

  const deleteCapsule = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({
        ...prev,
        capsules: prev.capsules.filter((c) => c.id !== id),
        deletedIds: Array.from(new Set([...prev.deletedIds, id])),
      }));
      await deleteRecord('capsule_entry', 'open_when', id);
    },
    [deleteRecord, updateLocal],
  );

  /* ---------------- G. Special Moments Calendar ---------------- */
  const upsertSpecialCalendarEvent = useCallback(
    async (input: {
      id?: string;
      dateYmd: string;
      title: string;
      description?: string;
      timeLabel?: string;
      category: DiaryCalendarCategory;
      repeatRule?: CalendarRepeatRule;
      linkedPhotoId?: number | null;
      linkedMemoryLabel?: string | null;
      reminderEnabled?: boolean;
    }): Promise<boolean> => {
      const targetId = input.id ?? `cal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const { events: updatedList, saved } = upsertCalendarEventInList(calendarEvents, {
        ...input,
        id: targetId,
        authorRole: myRole,
      });
      const notificationId = await scheduleCalendarEventReminder(saved).catch(() => saved.notificationId ?? null);
      const finalized = updatedList.map((e) => (e.id === saved.id ? { ...e, notificationId } : e));
      const finalSaved = finalized.find((e) => e.id === saved.id) ?? saved;
      setDiaryCalendarLocal(finalized);
      void saveCalendarEvents(finalized);
      updateLocal((prev) => ({ ...prev, syncedCalendarEvents: finalized }));
      return syncRecord('calendar_event', 'milestone', finalSaved.id, finalSaved as unknown as Record<string, unknown>);
    },
    [calendarEvents, myRole, syncRecord, updateLocal],
  );

  const deleteSpecialCalendarEvent = useCallback(
    async (id: string) => {
      const { events: next } = removeCalendarEventFromList(calendarEvents, id);
      setDiaryCalendarLocal(next);
      void saveCalendarEvents(next);
      updateLocal((prev) => ({
        ...prev,
        syncedCalendarEvents: next,
        deletedIds: Array.from(new Set([...prev.deletedIds, id])),
      }));
      await deleteRecord('calendar_event', 'milestone', id);
    },
    [calendarEvents, deleteRecord, updateLocal],
  );

  /* ---------------- I. Custom Shared Playlists ---------------- */
  const saveCustomPlaylist = useCallback(
    async (input: {
      id?: string;
      name: string;
      trackIds: string[];
      localRefs?: LocalAudioTrackRef[];
    }): Promise<{ ok: boolean; saved: CustomSharedPlaylist }> => {
      const { playlists, saved } = createOrUpdateCustomPlaylist(customPlaylists, {
        ...input,
        authorRole: myRole,
      });
      updateLocal((prev) => ({ ...prev, playlists }));
      const ok = await syncRecord(
        PLAYLIST_STUDIO_RECORD_TYPE,
        'music_playlist',
        saved.id,
        saved as unknown as Record<string, unknown>,
      );
      return { ok, saved };
    },
    [customPlaylists, myRole, syncRecord, updateLocal],
  );

  const deleteCustomPlaylist = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({
        ...prev,
        playlists: prev.playlists.filter((p) => p.id !== id),
        deletedIds: Array.from(new Set([...prev.deletedIds, id])),
      }));
      await deleteRecord(PLAYLIST_STUDIO_RECORD_TYPE, 'music_playlist', id);
    },
    [deleteRecord, updateLocal],
  );

  /* ---------------- K. Memory Map ---------------- */
  const upsertMapPin = useCallback(
    async (input: {
      id?: string;
      title: string;
      placeLabel: string;
      dateYmd: string;
      note: string;
      latitude: number;
      longitude: number;
      tint: string;
      photoId?: number | null;
      linkedMemory?: LinkedMemoryRef | null;
      visibility: 'shared' | 'private';
    }): Promise<boolean> => {
      const nowIso = new Date().toISOString();
      const existing = input.id ? mapPins.find((p) => p.id === input.id) : undefined;
      const pin: MemoryMapPin = {
        id: existing?.id ?? `mp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim(),
        placeLabel: input.placeLabel.trim() || 'Special Place',
        dateYmd: input.dateYmd,
        note: input.note.trim(),
        latitude: input.latitude,
        longitude: input.longitude,
        tint: input.tint,
        photoId: input.photoId ?? null,
        linkedMemory: input.linkedMemory ?? null,
        visibility: input.visibility,
        authorRole: existing?.authorRole ?? myRole,
        rev: (existing?.rev ?? 0) + 1,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };
      updateLocal((prev) => ({
        ...prev,
        mapPins: [pin, ...prev.mapPins.filter((p) => p.id !== pin.id)],
      }));
      if (pin.visibility === 'private') {
        await deleteRecord('memory_map_pin', 'milestone', pin.id);
        return true;
      }
      return syncRecord('memory_map_pin', 'milestone', pin.id, pin as unknown as Record<string, unknown>);
    },
    [deleteRecord, mapPins, myRole, syncRecord, updateLocal],
  );

  const deleteMapPin = useCallback(
    async (id: string) => {
      updateLocal((prev) => ({
        ...prev,
        mapPins: prev.mapPins.filter((p) => p.id !== id),
        deletedIds: Array.from(new Set([...prev.deletedIds, id])),
      }));
      await deleteRecord('memory_map_pin', 'milestone', id);
    },
    [deleteRecord, updateLocal],
  );

  /* ---------------- L. Mood Lights (Coalesced) ---------------- */
  const syncLightDispatcherRef = useRef<ReturnType<typeof createCoalescedDispatcher<MoodLightState>> | null>(null);
  if (!syncLightDispatcherRef.current) {
    syncLightDispatcherRef.current = createCoalescedDispatcher<MoodLightState>(320, async (nextLight) => {
      await syncRecord(
        'mood_light_state',
        'mood_status',
        nextLight.id,
        nextLight as unknown as Record<string, unknown>,
      );
    });
  }

  useEffect(() => {
    const dispatcher = syncLightDispatcherRef.current;
    return () => {
      dispatcher?.cancel();
    };
  }, []);

  const setMoodLightOptimistic = useCallback(
    (input: {
      presetId: string;
      primaryHex: string;
      secondaryHex: string;
      brightness: number;
      ambientPulse: boolean;
    }) => {
      const next: MoodLightState = {
        id: 'ml-shared-room',
        presetId: input.presetId,
        primaryHex: input.primaryHex,
        secondaryHex: input.secondaryHex,
        brightness: clampBrightness(input.brightness),
        ambientPulse: input.ambientPulse,
        seq: (moodLight?.seq ?? 0) + 1,
        senderDeviceId: myDeviceId ?? undefined,
        updatedByRole: myRole,
        updatedAtIso: new Date().toISOString(),
      };
      updateLocal((prev) => ({ ...prev, moodLight: next }));
      syncLightDispatcherRef.current?.push(next);
    },
    [moodLight?.seq, myDeviceId, myRole, updateLocal],
  );

  return {
    loaded,
    myRole,
    myDeviceId,
    isOnline,
    hasTrustedServerTime,
    getTrustedNowMs,
    bottles,
    capsules,
    mapPins,
    calendarEvents,
    customPlaylists,
    moodLight,
    upsertBottle,
    openBottle,
    deleteBottle,
    upsertCapsule,
    markCapsuleOpened,
    deleteCapsule,
    upsertSpecialCalendarEvent,
    deleteSpecialCalendarEvent,
    saveCustomPlaylist,
    deleteCustomPlaylist,
    upsertMapPin,
    deleteMapPin,
    setMoodLightOptimistic,
  };
}
