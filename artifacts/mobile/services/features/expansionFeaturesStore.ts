/**
 * Offline-first encrypted persistence & E2EE sync store for V2 Expansion Features:
 * - A. Message in a Bottle (`bottle_message` with `open_when` compat fallback)
 * - H. Future Time Capsule (`capsule_entry` with `open_when` compat fallback)
 * - G. Synced Special Moments Calendar (`calendar_event` with `milestone` compat fallback)
 * - I. Our Playlist Studio (`playlist_studio` with `music_playlist` compat fallback)
 * - K. Memory Map (`memory_map_pin` with `milestone` compat fallback)
 * - L. Mood Lights (`mood_light_state` with `mood_status` compat fallback)
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  mergeSyncedCalendarEvents,
  sanitizeCalendarEvents,
  type DiaryCalendarEvent,
} from '@/services/diary/diaryCalendarModel';
import {
  mergeCustomSharedPlaylists,
  PLAYLIST_STUDIO_RECORD_TYPE,
  type CustomSharedPlaylist,
} from '@/services/audio/sharedMusicModel';
import {
  shouldAcceptMoodLightUpdate,
  type BottleMessageItem,
  type MemoryMapPin,
  type MoodLightState,
  type TimeCapsuleItem,
} from '@/services/features/expansionFeaturesModel';
import { mergeByRev } from '@/services/features/twoPersonStore';
import type { ChatAttachmentMeta, PairRole } from '@/services/sync/privateSpaceModel';
import type { RemoteSharedRecordRow } from '@/modules/private-vault/VaultSyncService';

const EXPANSION_STATE_KEY = 'arya_v2_expansion_features_v1';

export interface ExpansionLocalState {
  bottles: BottleMessageItem[];
  openedBottleIds: string[];
  capsules: TimeCapsuleItem[];
  openedCapsuleIds: string[];
  mapPins: MemoryMapPin[];
  playlists: CustomSharedPlaylist[];
  moodLight: MoodLightState | null;
  syncedCalendarEvents: DiaryCalendarEvent[];
  deletedIds: string[];
  updatedAt: string;
}

export function createEmptyExpansionState(): ExpansionLocalState {
  return {
    bottles: [],
    openedBottleIds: [],
    capsules: [],
    openedCapsuleIds: [],
    mapPins: [],
    playlists: [],
    moodLight: null,
    syncedCalendarEvents: [],
    deletedIds: [],
    updatedAt: new Date(0).toISOString(),
  };
}

export async function loadExpansionLocalState(): Promise<ExpansionLocalState> {
  try {
    const raw = await AsyncStorage.getItem(EXPANSION_STATE_KEY);
    if (!raw) return createEmptyExpansionState();
    const parsed = JSON.parse(raw) as Partial<ExpansionLocalState>;
    const base = createEmptyExpansionState();
    return {
      ...base,
      bottles: Array.isArray(parsed.bottles) ? parsed.bottles : [],
      openedBottleIds: Array.isArray(parsed.openedBottleIds) ? parsed.openedBottleIds : [],
      capsules: Array.isArray(parsed.capsules) ? parsed.capsules : [],
      openedCapsuleIds: Array.isArray(parsed.openedCapsuleIds) ? parsed.openedCapsuleIds : [],
      mapPins: Array.isArray(parsed.mapPins) ? parsed.mapPins : [],
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
      moodLight: parsed.moodLight && typeof parsed.moodLight === 'object' ? parsed.moodLight : null,
      syncedCalendarEvents: Array.isArray(parsed.syncedCalendarEvents)
        ? sanitizeCalendarEvents(parsed.syncedCalendarEvents)
        : [],
      deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : base.updatedAt,
    };
  } catch {
    return createEmptyExpansionState();
  }
}

export async function saveExpansionLocalState(next: ExpansionLocalState): Promise<void> {
  try {
    const trimmed: ExpansionLocalState = {
      ...next,
      deletedIds: next.deletedIds.slice(-300),
      updatedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(EXPANSION_STATE_KEY, JSON.stringify(trimmed));
  } catch {
    // Preserve UI stability under tight flash storage
  }
}

export interface DecryptedSharedRecordLike {
  id: string;
  recordType: string;
  ownerDeviceId: string;
  ownerRole: PairRole;
  unlockAt: string | null;
  timeLocked: boolean;
  deletedAt: string | null;
  updatedAt: string;
  data: Record<string, unknown> | null;
}

export function extractExpansionCollections(
  sharedRecords: DecryptedSharedRecordLike[],
  openedBottleIds: ReadonlyArray<string>,
  openedCapsuleIds: ReadonlyArray<string>,
) {
  const openedBottles = new Set(openedBottleIds);
  const openedCapsules = new Set(openedCapsuleIds);

  const bottles: BottleMessageItem[] = [];
  const deletedBottleIds = new Set<string>();
  const capsules: TimeCapsuleItem[] = [];
  const deletedCapsuleIds = new Set<string>();
  const mapPins: MemoryMapPin[] = [];
  const deletedMapPinIds = new Set<string>();
  const calendarEvents: DiaryCalendarEvent[] = [];
  const deletedCalendarIds = new Set<string>();
  let latestMoodLight: MoodLightState | null = null;

  for (const rec of sharedRecords) {
    const rt = rec.recordType;
    const d = (rec.data ?? {}) as Record<string, unknown>;

    // A. Message in a Bottle
    if (rt === 'bottle_message' || (rt === 'open_when' && rec.id.startsWith('bot-'))) {
      if (rec.deletedAt) {
        deletedBottleIds.add(rec.id);
      } else {
        bottles.push({
          id: rec.id,
          title: typeof d.title === 'string' && d.title.trim() ? d.title : 'Message in a Bottle',
          body: rec.timeLocked ? undefined : typeof d.body === 'string' ? d.body : undefined,
          bottleTheme:
            d.bottleTheme === 'starlit-shore' || d.bottleTheme === 'rose-tide' || d.bottleTheme === 'moon-cove'
              ? d.bottleTheme
              : 'ocean-drift',
          photoId: rec.timeLocked ? null : typeof d.photoId === 'number' ? d.photoId : null,
          mediaAttachment:
            rec.timeLocked || !d.mediaAttachment || typeof d.mediaAttachment !== 'object'
              ? null
              : (d.mediaAttachment as ChatAttachmentMeta),
          mediaKind:
            rec.timeLocked
              ? null
              : d.mediaKind === 'photo' || d.mediaKind === 'voice'
                ? d.mediaKind
                : null,
          linkedMemory:
            rec.timeLocked || !d.linkedMemory || typeof d.linkedMemory !== 'object'
              ? null
              : (d.linkedMemory as BottleMessageItem['linkedMemory']),
          fromRole: rec.ownerRole,
          toRole: rec.ownerRole === 'primary' ? 'paired' : 'primary',
          unlockAtIso: rec.unlockAt ?? (typeof d.unlockAtIso === 'string' ? d.unlockAtIso : null),
          sentAtIso: typeof d.sentAtIso === 'string' ? d.sentAtIso : rec.updatedAt,
          deliveredAtIso: typeof d.deliveredAtIso === 'string' ? d.deliveredAtIso : null,
          openedAtIso:
            openedBottles.has(rec.id) || typeof d.openedAtIso === 'string'
              ? typeof d.openedAtIso === 'string'
                ? d.openedAtIso
                : rec.updatedAt
              : null,
          timeLocked: rec.timeLocked,
          synced: true,
          rev: typeof d.rev === 'number' ? d.rev : 1,
          createdAt: typeof d.createdAt === 'string' ? d.createdAt : rec.updatedAt,
          updatedAt: rec.updatedAt,
        });
      }
      continue;
    }

    // H. Future Time Capsule
    if (rt === 'capsule_entry' || (rt === 'open_when' && rec.id.startsWith('cap-'))) {
      if (rec.deletedAt) {
        deletedCapsuleIds.add(rec.id);
      } else {
        capsules.push({
          id: rec.id,
          title: typeof d.title === 'string' && d.title.trim() ? d.title : 'Future Time Capsule',
          hint: typeof d.hint === 'string' ? d.hint : undefined,
          message: rec.timeLocked ? undefined : typeof d.message === 'string' ? d.message : undefined,
          photoId: rec.timeLocked ? null : typeof d.photoId === 'number' ? d.photoId : null,
          mediaAttachment:
            rec.timeLocked || !d.mediaAttachment || typeof d.mediaAttachment !== 'object'
              ? null
              : (d.mediaAttachment as ChatAttachmentMeta),
          mediaKind:
            rec.timeLocked
              ? null
              : d.mediaKind === 'photo' || d.mediaKind === 'voice' || d.mediaKind === 'video'
                ? d.mediaKind
                : null,
          fromRole: rec.ownerRole,
          toRole: rec.ownerRole === 'primary' ? 'paired' : 'primary',
          unlockAtIso:
            rec.unlockAt ??
            (typeof d.unlockAtIso === 'string' ? d.unlockAtIso : new Date(Date.now() + 86_400_000).toISOString()),
          createdTimezone: typeof d.createdTimezone === 'string' ? d.createdTimezone : 'UTC',
          openedAtIso:
            openedCapsules.has(rec.id) || typeof d.openedAtIso === 'string'
              ? typeof d.openedAtIso === 'string'
                ? d.openedAtIso
                : rec.updatedAt
              : null,
          timeLocked: rec.timeLocked,
          requiresOnlineUnlock: true,
          rev: typeof d.rev === 'number' ? d.rev : 1,
          createdAt: typeof d.createdAt === 'string' ? d.createdAt : rec.updatedAt,
          updatedAt: rec.updatedAt,
        });
      }
      continue;
    }

    // K. Memory Map
    if (rt === 'memory_map_pin' || (rt === 'milestone' && rec.id.startsWith('mp-'))) {
      if (rec.deletedAt) {
        deletedMapPinIds.add(rec.id);
      } else if (typeof d.title === 'string' && typeof d.latitude === 'number' && typeof d.longitude === 'number') {
        const pin = d as unknown as MemoryMapPin;
        if (pin.visibility !== 'private') {
          mapPins.push({ ...pin, id: rec.id });
        }
      }
      continue;
    }

    // G. Synced Special Moments Calendar
    if (rt === 'calendar_event' || (rt === 'milestone' && rec.id.startsWith('cal-'))) {
      if (rec.deletedAt) {
        deletedCalendarIds.add(rec.id);
      } else if (typeof d.title === 'string' && typeof d.dateYmd === 'string') {
        const ev = d as unknown as DiaryCalendarEvent;
        calendarEvents.push({ ...ev, id: rec.id });
      }
      continue;
    }

    // L. Mood Lights
    if (rt === 'mood_light_state' || (rt === 'mood_status' && rec.id.startsWith('ml-'))) {
      if (!rec.deletedAt && typeof d.primaryHex === 'string' && typeof d.seq === 'number') {
        const nextLight: MoodLightState = {
          id: rec.id,
          presetId: typeof d.presetId === 'string' ? d.presetId : 'romantic-violet',
          primaryHex: d.primaryHex,
          secondaryHex: typeof d.secondaryHex === 'string' ? d.secondaryHex : '#EC4899',
          brightness: typeof d.brightness === 'number' ? d.brightness : 0.85,
          ambientPulse: d.ambientPulse !== false,
          seq: d.seq,
          senderDeviceId: typeof d.senderDeviceId === 'string' ? d.senderDeviceId : rec.ownerDeviceId,
          updatedByRole: rec.ownerRole,
          updatedAtIso: typeof d.updatedAtIso === 'string' ? d.updatedAtIso : rec.updatedAt,
        };
        if (shouldAcceptMoodLightUpdate(latestMoodLight, nextLight)) {
          latestMoodLight = nextLight;
        }
      }
    }
  }

  return {
    bottles,
    deletedBottleIds,
    capsules,
    deletedCapsuleIds,
    mapPins,
    deletedMapPinIds,
    calendarEvents,
    deletedCalendarIds,
    latestMoodLight,
    playlistsFromRemote: (sharedRecords as unknown[]).length
      ? mergeCustomSharedPlaylists(
          [],
          sharedRecords.map((r) => ({
            id: r.id,
            recordType: r.recordType,
            ownerDeviceId: r.ownerDeviceId,
            ownerRole: r.ownerRole,
            deletedAt: r.deletedAt,
            updatedAt: r.updatedAt,
            data: r.data,
          })),
        )
      : [],
  };
}

export function mergeBottleLists(
  local: BottleMessageItem[],
  remote: BottleMessageItem[],
  deletedIds: Set<string>,
): BottleMessageItem[] {
  return mergeByRev(local, remote, deletedIds);
}

export function mergeCapsuleLists(
  local: TimeCapsuleItem[],
  remote: TimeCapsuleItem[],
  deletedIds: Set<string>,
): TimeCapsuleItem[] {
  return mergeByRev(local, remote, deletedIds);
}

export function mergeMapPinLists(
  local: MemoryMapPin[],
  remote: MemoryMapPin[],
  deletedIds: Set<string>,
): MemoryMapPin[] {
  return mergeByRev(local, remote, deletedIds);
}

export function mergeSyncedCalendarLists(
  local: DiaryCalendarEvent[],
  remote: DiaryCalendarEvent[],
  deletedIds: ReadonlySet<string>,
): DiaryCalendarEvent[] {
  return mergeSyncedCalendarEvents(local, remote, deletedIds);
}

export type _UnusedTypeGuard = RemoteSharedRecordRow | typeof PLAYLIST_STUDIO_RECORD_TYPE;
