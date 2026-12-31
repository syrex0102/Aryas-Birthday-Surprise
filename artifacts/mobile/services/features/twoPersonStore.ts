/**
 * Unified, privacy-respecting two-person store for Journey Timeline, Our Bucket List,
 * Memory Scrapbook, Surprise Box, and Interactive Gallery Memories.
 *
 * All items persist locally via AsyncStorage AND sync through PrivateSpaceContext's
 * existing Signal-encrypted `private_shared_records` table (strictly scoped to the
 * two paired participants). Diary entries remain private-by-default; private entries
 * are NEVER surfaced in shared views unless `visibility === 'shared'`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ChatAttachmentMeta, LocalDiaryEntry, PairRole } from '../sync/privateSpaceModel.ts';
import type { DecryptedSharedFeatureRecord } from '../../context/PrivateSpaceContext.tsx';

export type JourneyEventKind = 'milestone' | 'diary' | 'scrapbook' | 'bucket' | 'memory';
export type BucketCategory = 'Dates' | 'Travel' | 'Home' | 'Milestones' | 'Creative';
export type BucketStatus = 'active' | 'completed' | 'archived';
export type ScrapbookLayout = 'editorial' | 'grid' | 'polaroid' | 'collage';
export type SurpriseStatus = 'draft' | 'scheduled' | 'ready' | 'opened' | 'withdrawn';
export type WaxSealColorId = 'crimson' | 'gold' | 'plum' | 'rose' | 'midnight';

export interface JourneyMilestone {
  id: string;
  title: string;
  caption: string;
  dateYmd: string;
  kind: 'milestone';
  photoId?: number | null;
  authorRole: PairRole;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface TimelineEntryView {
  id: string;
  sourceId: string;
  kind: JourneyEventKind;
  title: string;
  subtitle: string;
  dateYmd: string;
  photoId?: number | null;
  authorLabel?: string;
}

export interface BucketItem {
  id: string;
  title: string;
  description: string;
  category: BucketCategory;
  targetDate?: string | null;
  status: BucketStatus;
  createdBy: PairRole;
  completedAt?: string | null;
  completedBy?: PairRole | null;
  linkedPhotoId?: number | null;
  linkedMilestoneId?: string | null;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScrapbookPage {
  id: string;
  title: string;
  caption: string;
  notes?: string;
  dateYmd: string;
  coverPhotoId: number | null;
  photoIds: number[];
  mediaAttachments?: ChatAttachmentMeta[];
  sketchJson?: string | null;
  layout: ScrapbookLayout;
  stickers: string[];
  visibility?: 'shared' | 'private';
  orderIndex?: number;
  linkedDiaryId?: string | null;
  linkedMilestoneId?: string | null;
  authorRole: PairRole;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConstellationStarItem {
  id: string;
  title: string;
  note: string;
  dateYmd: string;
  xPct: number;
  yPct: number;
  brightness: 'soft' | 'bright' | 'north';
  tint: string;
  visibility: 'shared' | 'private';
  photoId?: number | null;
  mediaAttachment?: ChatAttachmentMeta | null;
  linkedMemory?: {
    kind: 'photo' | 'letter' | 'shayari' | 'voice' | 'video' | 'cinema';
    id: string;
    label: string;
    photoId?: number | null;
  } | null;
  connectedToIds: string[];
  authorRole: PairRole;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface GalleryMemoryMeta {
  photoId: number;
  captionNote: string;
  dateYmd: string;
  tags: string[];
  sharedWithPartner: boolean;
  linkedMilestoneId?: string | null;
  rev: number;
  updatedAt: string;
}

export type SurpriseWrapStyleId =
  | 'rose-velvet'
  | 'pastel-blush'
  | 'starlight-gold'
  | 'lavender-dream'
  | 'midnight-plum';

export interface SurpriseBoxItem {
  id: string;
  title: string;
  description?: string;
  secretBody?: string;
  mediaPhotoId?: number | null;
  mediaAttachment?: ChatAttachmentMeta | null;
  mediaKind?: 'photo' | 'video' | 'audio' | null;
  linkedMemory?: {
    kind: 'photo' | 'letter' | 'shayari' | 'voice' | 'video' | 'cinema';
    id: string;
    label: string;
    photoId?: number | null;
  } | null;
  recipientName?: string | null;
  senderName?: string | null;
  wrapStyle?: SurpriseWrapStyleId;
  fromRole: PairRole;
  toRole: PairRole;
  unlockAtIso: string | null;
  openedAtIso: string | null;
  withdrawnAtIso: string | null;
  timeLocked?: boolean;
  isDraft?: boolean;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface MysteryEnvelopeItem {
  id: string;
  title: string;
  secretBody?: string;
  mediaPhotoId?: number | null;
  mediaAttachment?: ChatAttachmentMeta | null;
  mediaKind?: 'photo' | 'video' | null;
  waxColor?: WaxSealColorId;
  recipientName?: string | null;
  senderName?: string | null;
  fromRole: PairRole;
  toRole: PairRole;
  unlockAtIso: string | null;
  openedAtIso: string | null;
  withdrawnAtIso: string | null;
  timeLocked?: boolean;
  isDraft?: boolean;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface TwoPersonLocalState {
  milestones: JourneyMilestone[];
  bucketItems: BucketItem[];
  scrapbooks: ScrapbookPage[];
  constellationStars: ConstellationStarItem[];
  galleryMemories: Record<number, GalleryMemoryMeta>;
  surprises: SurpriseBoxItem[];
  mysteryEnvelopes: MysteryEnvelopeItem[];
  openedSurpriseIds: string[];
}

export const TWO_PERSON_STORAGE_KEY = 'arya_two_person_features_v1';

export function createEmptyTwoPersonState(): TwoPersonLocalState {
  return {
    milestones: [],
    bucketItems: [],
    scrapbooks: [],
    constellationStars: [],
    galleryMemories: {},
    surprises: [],
    mysteryEnvelopes: [],
    openedSurpriseIds: [],
  };
}

export function sanitizeTwoPersonState(raw: unknown): TwoPersonLocalState {
  const empty = createEmptyTwoPersonState();
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as Partial<TwoPersonLocalState>;
  const galleryMemories: Record<number, GalleryMemoryMeta> = {};
  if (r.galleryMemories && typeof r.galleryMemories === 'object') {
    for (const [k, v] of Object.entries(r.galleryMemories)) {
      const pid = Number(k);
      if (Number.isFinite(pid) && v && typeof v === 'object') {
        galleryMemories[pid] = {
          photoId: pid,
          captionNote: typeof v.captionNote === 'string' ? v.captionNote : '',
          dateYmd: typeof v.dateYmd === 'string' ? v.dateYmd : '',
          tags: Array.isArray(v.tags) ? v.tags.filter((t): t is string => typeof t === 'string') : [],
          sharedWithPartner: Boolean(v.sharedWithPartner),
          linkedMilestoneId: typeof v.linkedMilestoneId === 'string' ? v.linkedMilestoneId : null,
          rev: typeof v.rev === 'number' ? v.rev : 1,
          updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : new Date().toISOString(),
        };
      }
    }
  }
  return {
    milestones: Array.isArray(r.milestones)
      ? r.milestones.filter((m): m is JourneyMilestone => Boolean(m && typeof m.id === 'string' && typeof m.title === 'string'))
      : [],
    bucketItems: Array.isArray(r.bucketItems)
      ? r.bucketItems.filter((b): b is BucketItem => Boolean(b && typeof b.id === 'string' && typeof b.title === 'string'))
      : [],
    scrapbooks: Array.isArray(r.scrapbooks)
      ? r.scrapbooks.filter((s): s is ScrapbookPage => Boolean(s && typeof s.id === 'string' && Array.isArray(s.photoIds)))
      : [],
    constellationStars: Array.isArray(r.constellationStars)
      ? r.constellationStars.filter((c): c is ConstellationStarItem => Boolean(c && typeof c.id === 'string' && typeof c.title === 'string'))
      : [],
    galleryMemories,
    surprises: Array.isArray(r.surprises)
      ? r.surprises.filter((s): s is SurpriseBoxItem => Boolean(s && typeof s.id === 'string' && typeof s.title === 'string'))
      : [],
    mysteryEnvelopes: Array.isArray(r.mysteryEnvelopes)
      ? r.mysteryEnvelopes.filter((e): e is MysteryEnvelopeItem => Boolean(e && typeof e.id === 'string' && typeof e.title === 'string'))
      : [],
    openedSurpriseIds: Array.isArray(r.openedSurpriseIds)
      ? Array.from(new Set(r.openedSurpriseIds.filter((id): id is string => typeof id === 'string')))
      : [],
  };
}

export async function loadTwoPersonState(): Promise<TwoPersonLocalState> {
  try {
    const raw = await AsyncStorage.getItem(TWO_PERSON_STORAGE_KEY);
    if (!raw) return createEmptyTwoPersonState();
    return sanitizeTwoPersonState(JSON.parse(raw));
  } catch {
    return createEmptyTwoPersonState();
  }
}

export async function saveTwoPersonState(state: TwoPersonLocalState): Promise<void> {
  await AsyncStorage.setItem(TWO_PERSON_STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
}

/** Merge local state with decrypted E2EE shared records using highest rev / updatedAt. */
export function mergeByRev<T extends { id: string; rev: number; updatedAt: string }>(
  local: T[],
  remote: T[],
  deletedIds: Set<string>,
): T[] {
  const map = new Map<string, T>();
  for (const item of local) {
    if (!deletedIds.has(item.id)) map.set(item.id, item);
  }
  for (const rem of remote) {
    if (deletedIds.has(rem.id)) {
      map.delete(rem.id);
      continue;
    }
    const existing = map.get(rem.id);
    if (
      !existing ||
      rem.rev > existing.rev ||
      (rem.rev === existing.rev && Date.parse(rem.updatedAt) > Date.parse(existing.updatedAt))
    ) {
      map.set(rem.id, rem);
    }
  }
  return Array.from(map.values());
}

/** Extract synced two-person feature items from `PrivateSpaceContext.sharedRecords`. */
export function extractSharedFeatureCollections(
  sharedRecords: DecryptedSharedFeatureRecord[],
  openedSurpriseIds: string[],
): {
  milestones: JourneyMilestone[];
  deletedMilestoneIds: Set<string>;
  bucketItems: BucketItem[];
  deletedBucketIds: Set<string>;
  scrapbooks: ScrapbookPage[];
  deletedScrapbookIds: Set<string>;
  constellationStars: ConstellationStarItem[];
  deletedStarIds: Set<string>;
  surprises: SurpriseBoxItem[];
  deletedSurpriseIds: Set<string>;
  mysteryEnvelopes: MysteryEnvelopeItem[];
  deletedEnvelopeIds: Set<string>;
  galleryMemories: Record<number, GalleryMemoryMeta>;
} {
  const milestones: JourneyMilestone[] = [];
  const deletedMilestoneIds = new Set<string>();
  const bucketItems: BucketItem[] = [];
  const deletedBucketIds = new Set<string>();
  const scrapbooks: ScrapbookPage[] = [];
  const deletedScrapbookIds = new Set<string>();
  const constellationStars: ConstellationStarItem[] = [];
  const deletedStarIds = new Set<string>();
  const surprises: SurpriseBoxItem[] = [];
  const deletedSurpriseIds = new Set<string>();
  const mysteryEnvelopes: MysteryEnvelopeItem[] = [];
  const deletedEnvelopeIds = new Set<string>();
  const galleryMemories: Record<number, GalleryMemoryMeta> = {};
  const openedSet = new Set(openedSurpriseIds);

  const validWrapStyles: ReadonlySet<string> = new Set([
    'rose-velvet',
    'pastel-blush',
    'starlight-gold',
    'lavender-dream',
    'midnight-plum',
  ]);
  const validWaxColors: ReadonlySet<string> = new Set([
    'crimson',
    'gold',
    'plum',
    'rose',
    'midnight',
  ]);

  for (const rec of sharedRecords) {
    if (rec.recordType === 'milestone') {
      if (rec.id.startsWith('bl-')) {
        if (rec.deletedAt) deletedBucketIds.add(rec.id);
        else if (rec.data && typeof rec.data.title === 'string') {
          bucketItems.push(rec.data as unknown as BucketItem);
        }
      } else if (rec.id.startsWith('cs-')) {
        if (rec.deletedAt) deletedStarIds.add(rec.id);
        else if (rec.data && typeof rec.data.title === 'string') {
          const star = rec.data as unknown as ConstellationStarItem;
          if (star.visibility !== 'private') constellationStars.push(star);
        }
      } else if (rec.id.startsWith('jm-')) {
        if (rec.deletedAt) deletedMilestoneIds.add(rec.id);
        else if (rec.data && typeof rec.data.title === 'string') {
          milestones.push(rec.data as unknown as JourneyMilestone);
        }
      }
    } else if (rec.recordType === 'constellation_star') {
      if (rec.deletedAt) deletedStarIds.add(rec.id);
      else if (rec.data && typeof rec.data.title === 'string') {
        const star = rec.data as unknown as ConstellationStarItem;
        if (star.visibility !== 'private') constellationStars.push(star);
      }
    } else if (rec.recordType === 'memory_moment' || rec.recordType === 'scrapbook_page') {
      if (rec.id.startsWith('sb-') || rec.recordType === 'scrapbook_page') {
        if (rec.deletedAt) deletedScrapbookIds.add(rec.id);
        else if (rec.data && Array.isArray((rec.data as { photoIds?: unknown }).photoIds)) {
          const sb = rec.data as unknown as ScrapbookPage;
          if (sb.visibility !== 'private') scrapbooks.push(sb);
        }
      } else if (rec.id.startsWith('gm-') && !rec.deletedAt && rec.data) {
        const gm = rec.data as unknown as GalleryMemoryMeta;
        if (typeof gm.photoId === 'number' && gm.sharedWithPartner) {
          galleryMemories[gm.photoId] = gm;
        }
      }
    } else if (rec.recordType === 'open_when' || rec.recordType === 'mystery_envelope') {
      if (rec.id.startsWith('env-') || rec.recordType === 'mystery_envelope') {
        if (rec.deletedAt) {
          deletedEnvelopeIds.add(rec.id);
        } else {
          const d = (rec.data ?? {}) as Record<string, unknown>;
          const waxColor =
            typeof d.waxColor === 'string' && validWaxColors.has(d.waxColor)
              ? (d.waxColor as WaxSealColorId)
              : 'crimson';
          mysteryEnvelopes.push({
            id: rec.id,
            title: typeof d.title === 'string' && d.title.trim() ? d.title : 'A Sealed Envelope',
            secretBody: rec.timeLocked ? undefined : typeof d.secretBody === 'string' ? d.secretBody : undefined,
            mediaPhotoId: rec.timeLocked ? null : typeof d.mediaPhotoId === 'number' ? d.mediaPhotoId : null,
            mediaAttachment:
              rec.timeLocked || !d.mediaAttachment || typeof d.mediaAttachment !== 'object'
                ? null
                : (d.mediaAttachment as ChatAttachmentMeta),
            mediaKind:
              rec.timeLocked
                ? null
                : d.mediaKind === 'video' || d.mediaKind === 'photo'
                  ? d.mediaKind
                  : null,
            waxColor,
            recipientName: typeof d.recipientName === 'string' ? d.recipientName : null,
            senderName: typeof d.senderName === 'string' ? d.senderName : null,
            fromRole: rec.ownerRole,
            toRole: rec.ownerRole === 'primary' ? 'paired' : 'primary',
            unlockAtIso: rec.unlockAt ?? (typeof d.unlockAtIso === 'string' ? d.unlockAtIso : null),
            openedAtIso:
              openedSet.has(rec.id) || typeof d.openedAtIso === 'string'
                ? (typeof d.openedAtIso === 'string' ? d.openedAtIso : rec.updatedAt)
                : null,
            withdrawnAtIso: typeof d.withdrawnAtIso === 'string' ? d.withdrawnAtIso : null,
            timeLocked: rec.timeLocked,
            rev: typeof d.rev === 'number' ? d.rev : 1,
            createdAt: typeof d.createdAt === 'string' ? d.createdAt : rec.updatedAt,
            updatedAt: rec.updatedAt,
          });
        }
      } else if (rec.id.startsWith('sx-')) {
        if (rec.deletedAt) {
          deletedSurpriseIds.add(rec.id);
        } else {
          const d = (rec.data ?? {}) as Record<string, unknown>;
          const wrapStyle =
            typeof d.wrapStyle === 'string' && validWrapStyles.has(d.wrapStyle)
              ? (d.wrapStyle as SurpriseWrapStyleId)
              : 'rose-velvet';
          surprises.push({
            id: rec.id,
            title: typeof d.title === 'string' && d.title.trim() ? d.title : 'A Secret Surprise For You',
            description: rec.timeLocked ? undefined : typeof d.description === 'string' ? d.description : undefined,
            secretBody: rec.timeLocked ? undefined : typeof d.secretBody === 'string' ? d.secretBody : undefined,
            mediaPhotoId: rec.timeLocked ? null : typeof d.mediaPhotoId === 'number' ? d.mediaPhotoId : null,
            mediaAttachment:
              rec.timeLocked || !d.mediaAttachment || typeof d.mediaAttachment !== 'object'
                ? null
                : (d.mediaAttachment as ChatAttachmentMeta),
            mediaKind:
              rec.timeLocked
                ? null
                : d.mediaKind === 'video' || d.mediaKind === 'photo' || d.mediaKind === 'audio'
                  ? d.mediaKind
                  : null,
            linkedMemory:
              rec.timeLocked || !d.linkedMemory || typeof d.linkedMemory !== 'object'
                ? null
                : (d.linkedMemory as SurpriseBoxItem['linkedMemory']),
            recipientName: typeof d.recipientName === 'string' ? d.recipientName : null,
            senderName: typeof d.senderName === 'string' ? d.senderName : null,
            wrapStyle,
            fromRole: rec.ownerRole,
            toRole: rec.ownerRole === 'primary' ? 'paired' : 'primary',
            unlockAtIso: rec.unlockAt ?? (typeof d.unlockAtIso === 'string' ? d.unlockAtIso : null),
            openedAtIso:
              openedSet.has(rec.id) || typeof d.openedAtIso === 'string'
                ? (typeof d.openedAtIso === 'string' ? d.openedAtIso : rec.updatedAt)
                : null,
            withdrawnAtIso: typeof d.withdrawnAtIso === 'string' ? d.withdrawnAtIso : null,
            timeLocked: rec.timeLocked,
            rev: typeof d.rev === 'number' ? d.rev : 1,
            createdAt: typeof d.createdAt === 'string' ? d.createdAt : rec.updatedAt,
            updatedAt: rec.updatedAt,
          });
        }
      }
    }
  }

  return {
    milestones,
    deletedMilestoneIds,
    bucketItems,
    deletedBucketIds,
    scrapbooks,
    deletedScrapbookIds,
    constellationStars,
    deletedStarIds,
    surprises,
    deletedSurpriseIds,
    mysteryEnvelopes,
    deletedEnvelopeIds,
    galleryMemories,
  };
}

/**
 * Resolve exact Surprise Box / Mystery Envelope state using server/trusted time where supplied.
 * Locked items NEVER expose protected contents or media to the recipient.
 */
export function resolveSurpriseStatus(
  item: Pick<SurpriseBoxItem, 'withdrawnAtIso' | 'isDraft' | 'openedAtIso' | 'timeLocked' | 'unlockAtIso' | 'toRole'>,
  viewerRole: PairRole,
  trustedNowMs: number,
): SurpriseStatus {
  if (item.withdrawnAtIso) return 'withdrawn';
  if (item.isDraft) return 'draft';
  if (item.openedAtIso) return 'opened';
  if (item.timeLocked) return 'scheduled';
  if (item.unlockAtIso && viewerRole === item.toRole) {
    const unlockMs = Date.parse(item.unlockAtIso);
    if (Number.isFinite(unlockMs) && trustedNowMs < unlockMs) {
      return 'scheduled';
    }
  }
  return 'ready';
}

/**
 * Build chronological Journey Timeline combining user milestones, ONLY explicitly
 * shared Diary entries (preserving private-by-default rules!), scrapbooks,
 * completed bucket items, and shared gallery memory notes.
 */
export function buildJourneyTimeline(params: {
  milestones: JourneyMilestone[];
  diaryEntries: LocalDiaryEntry[];
  scrapbooks?: ScrapbookPage[];
  bucketItems: BucketItem[];
  galleryMemories: GalleryMemoryMeta[];
  filter?: 'all' | JourneyEventKind;
}): TimelineEntryView[] {
  const out: TimelineEntryView[] = [];

  for (const m of params.milestones) {
    out.push({
      id: `tl-m-${m.id}`,
      sourceId: m.id,
      kind: 'milestone',
      title: m.title,
      subtitle: m.caption,
      dateYmd: m.dateYmd,
      photoId: m.photoId,
      authorLabel: m.authorRole === 'primary' ? 'Anup' : 'Arya',
    });
  }

  // PRIVACY INVARIANT: Private diary pages MUST NEVER surface on the shared timeline!
  for (const d of params.diaryEntries) {
    if (d.visibility !== 'shared' || d.deletedAt) continue;
    out.push({
      id: `tl-d-${d.id}`,
      sourceId: d.id,
      kind: 'diary',
      title: d.title || 'Shared Journal Page',
      subtitle: d.body.slice(0, 120),
      dateYmd: d.entryDate,
      authorLabel: d.authorRole === 'primary' ? 'Anup' : 'Arya',
    });
  }

  for (const b of params.bucketItems) {
    if (b.status !== 'completed') continue;
    const completedYmd = (b.completedAt ?? b.updatedAt).slice(0, 10);
    out.push({
      id: `tl-b-${b.id}`,
      sourceId: b.id,
      kind: 'bucket',
      title: `Completed: ${b.title}`,
      subtitle: b.description || `${b.category} goal achieved together`,
      dateYmd: completedYmd,
      photoId: b.linkedPhotoId ?? null,
      authorLabel: b.completedBy === 'paired' ? 'Arya' : 'Anup',
    });
  }

  for (const sb of params.scrapbooks ?? []) {
    if (sb.visibility !== 'shared') continue;
    out.push({
      id: `tl-sb-${sb.id}`,
      sourceId: sb.id,
      kind: 'scrapbook',
      title: sb.title || 'Scrapbook Page',
      subtitle: sb.caption || sb.notes || `${sb.photoIds.length} treasured memory photo(s)`,
      dateYmd: sb.dateYmd,
      photoId: sb.coverPhotoId ?? sb.photoIds[0] ?? null,
      authorLabel: sb.authorRole === 'primary' ? 'Anup' : 'Arya',
    });
  }

  for (const gm of params.galleryMemories) {
    if (!gm.sharedWithPartner || !gm.captionNote.trim()) continue;
    out.push({
      id: `tl-g-${gm.photoId}`,
      sourceId: String(gm.photoId),
      kind: 'memory',
      title: `Captured Memory`,
      subtitle: gm.captionNote,
      dateYmd: gm.dateYmd || gm.updatedAt.slice(0, 10),
      photoId: gm.photoId,
    });
  }

  const filtered = params.filter && params.filter !== 'all'
    ? out.filter((item) => item.kind === params.filter)
    : out;

  return filtered.sort((a, b) => {
    if (a.dateYmd !== b.dateYmd) return a.dateYmd > b.dateYmd ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Remove deleted gallery photo IDs cleanly when deleting media, WITHOUT modifying
 * any Gallery storage when a Scrapbook page itself is deleted.
 */
export function removePhotoFromScrapbooks(
  scrapbooks: ScrapbookPage[],
  photoId: number,
): ScrapbookPage[] {
  return scrapbooks.map((sb) => ({
    ...sb,
    photoIds: sb.photoIds.filter((id) => id !== photoId),
    coverPhotoId: sb.coverPhotoId === photoId ? null : sb.coverPhotoId,
  }));
}
