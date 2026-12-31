/**
 * Pure domain models, deterministic state transitions, and privacy/time guards
 * for V2 Expansion Features:
 * - A. Message in a Bottle
 * - H. Future Time Capsule (trusted server-time unlock + offline policy)
 * - K. Memory Map (privacy-first coordinate pins without continuous tracking)
 * - L. Mood Lights (coalesced virtual room ambient lighting state)
 * - M. Relationship Museum (lightweight curated hall assembly from real existing items)
 */
import type { ChatAttachmentMeta, PairRole } from '../sync/privateSpaceModel.ts';

export type LinkedMemoryKind =
  | 'photo'
  | 'letter'
  | 'shayari'
  | 'voice'
  | 'video'
  | 'cinema';

export interface LinkedMemoryRef {
  kind: LinkedMemoryKind;
  id: string;
  label: string;
  photoId?: number | null;
}

/* -------------------------------------------------------------------------- */
/* A. Message in a Bottle                                                     */
/* -------------------------------------------------------------------------- */

export type BottleStatus =
  | 'draft'
  | 'scheduled'
  | 'sent'
  | 'delivered'
  | 'available'
  | 'opened';

export type BottleThemeId = 'ocean-drift' | 'starlit-shore' | 'rose-tide' | 'moon-cove';

export interface BottleMessageItem {
  id: string;
  title: string;
  body?: string;
  bottleTheme: BottleThemeId;
  photoId?: number | null;
  mediaAttachment?: ChatAttachmentMeta | null;
  mediaKind?: 'photo' | 'voice' | null;
  linkedMemory?: LinkedMemoryRef | null;
  fromRole: PairRole;
  toRole: PairRole;
  unlockAtIso?: string | null;
  sentAtIso?: string | null;
  deliveredAtIso?: string | null;
  openedAtIso?: string | null;
  isDraft?: boolean;
  timeLocked?: boolean;
  synced?: boolean;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export function resolveBottleStatus(
  item: Pick<
    BottleMessageItem,
    'isDraft' | 'openedAtIso' | 'deliveredAtIso' | 'sentAtIso' | 'unlockAtIso' | 'toRole' | 'timeLocked' | 'synced'
  >,
  viewerRole: PairRole,
  trustedNowMs: number,
): BottleStatus {
  if (item.isDraft) return 'draft';
  if (item.openedAtIso) return 'opened';
  if (item.timeLocked) return 'scheduled';
  if (item.unlockAtIso) {
    const unlockMs = Date.parse(item.unlockAtIso);
    if (Number.isFinite(unlockMs) && trustedNowMs < unlockMs) {
      return 'scheduled';
    }
  }
  if (viewerRole === item.toRole) {
    return 'available';
  }
  if (item.deliveredAtIso) return 'delivered';
  return item.synced !== false || item.sentAtIso ? 'sent' : 'sent';
}

export function applyBottleDeliveryAck(
  item: BottleMessageItem,
  deliveredAtIso: string,
): BottleMessageItem {
  if (item.deliveredAtIso) return item;
  return {
    ...item,
    deliveredAtIso,
    updatedAt: deliveredAtIso > item.updatedAt ? deliveredAtIso : item.updatedAt,
  };
}

export function applyBottleOpenOnce(
  item: BottleMessageItem,
  nowIso: string,
): BottleMessageItem {
  if (item.openedAtIso) return item;
  return {
    ...item,
    openedAtIso: nowIso,
    deliveredAtIso: item.deliveredAtIso ?? nowIso,
    rev: item.rev + 1,
    updatedAt: nowIso,
  };
}

/* -------------------------------------------------------------------------- */
/* H. Future Time Capsule                                                     */
/* -------------------------------------------------------------------------- */

export interface TimeCapsuleItem {
  id: string;
  title: string;
  hint?: string;
  message?: string;
  photoId?: number | null;
  mediaAttachment?: ChatAttachmentMeta | null;
  mediaKind?: 'photo' | 'voice' | 'video' | null;
  fromRole: PairRole;
  toRole: PairRole;
  /** Canonical UTC ISO-8601 unlock timestamp. */
  unlockAtIso: string;
  createdTimezone: string;
  openedAtIso?: string | null;
  timeLocked?: boolean;
  requiresOnlineUnlock?: boolean;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface CapsuleUnlockEvaluation {
  unlocked: boolean;
  reason: 'ready' | 'opened' | 'server_locked' | 'offline_verification_required' | 'before_unlock_time';
  remainingMs: number;
}

/**
 * Prevents unlocking future time capsules by changing local phone clock settings:
 * 1. If the server redacted payload (`timeLocked === true`), it NEVER unlocks locally.
 * 2. If offline AND `hasTrustedServerTime === false` on a future capsule, refuse early unlock
 *    so spoofing device clock while airplane-mode is active cannot leak locked capsules.
 */
export function evaluateCapsuleUnlock(params: {
  capsule: Pick<TimeCapsuleItem, 'unlockAtIso' | 'timeLocked' | 'openedAtIso' | 'fromRole'>;
  viewerRole: PairRole;
  trustedNowMs: number;
  hasTrustedServerTime: boolean;
  isOnline: boolean;
}): CapsuleUnlockEvaluation {
  const { capsule, viewerRole, trustedNowMs, hasTrustedServerTime, isOnline } = params;
  if (capsule.fromRole === viewerRole) {
    // Author already knows what they wrote and can inspect status/hint anytime.
    const unlockMs = Date.parse(capsule.unlockAtIso);
    const rem = Number.isFinite(unlockMs) ? Math.max(0, unlockMs - trustedNowMs) : 0;
    return { unlocked: rem === 0, reason: rem === 0 ? 'ready' : 'before_unlock_time', remainingMs: rem };
  }
  if (capsule.timeLocked) {
    const unlockMs = Date.parse(capsule.unlockAtIso);
    return {
      unlocked: false,
      reason: 'server_locked',
      remainingMs: Number.isFinite(unlockMs) ? Math.max(0, unlockMs - trustedNowMs) : 60_000,
    };
  }
  const unlockMs = Date.parse(capsule.unlockAtIso);
  if (!Number.isFinite(unlockMs)) {
    return { unlocked: false, reason: 'before_unlock_time', remainingMs: 0 };
  }
  if (!isOnline && !hasTrustedServerTime) {
    return {
      unlocked: false,
      reason: 'offline_verification_required',
      remainingMs: Math.max(0, unlockMs - Date.now()),
    };
  }
  const remainingMs = Math.max(0, unlockMs - trustedNowMs);
  if (remainingMs > 0) {
    return { unlocked: false, reason: 'before_unlock_time', remainingMs };
  }
  return { unlocked: true, reason: capsule.openedAtIso ? 'opened' : 'ready', remainingMs: 0 };
}

/* -------------------------------------------------------------------------- */
/* K. Memory Map                                                              */
/* -------------------------------------------------------------------------- */

export interface MemoryMapPin {
  id: string;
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
  authorRole: PairRole;
  rev: number;
  createdAt: string;
  updatedAt: string;
}

export interface MapRegionBounds {
  id: 'world' | 'india';
  label: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export const MAP_REGIONS: ReadonlyArray<MapRegionBounds> = [
  { id: 'world', label: 'World View', minLat: -60, maxLat: 75, minLng: -170, maxLng: 175 },
  { id: 'india', label: 'India View', minLat: 6, maxLat: 37, minLng: 67, maxLng: 98 },
];

export const PLACE_QUICK_PRESETS: ReadonlyArray<{ label: string; lat: number; lng: number }> = [
  { label: 'Our Cozy Cafe', lat: 19.076, lng: 72.8777 },
  { label: 'Marine Promenade', lat: 18.9438, lng: 72.8231 },
  { label: 'Hilltop Overlook', lat: 18.5204, lng: 73.8567 },
  { label: 'Rainy Botanical Park', lat: 12.9716, lng: 77.5946 },
];

export function isValidMapCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function projectMapPinToCanvas(
  lat: number,
  lng: number,
  bounds: MapRegionBounds,
  width: number,
  height: number,
  padding = 24,
): { x: number; y: number } {
  const usableW = Math.max(20, width - padding * 2);
  const usableH = Math.max(20, height - padding * 2);
  const normX = (lng - bounds.minLng) / Math.max(0.001, bounds.maxLng - bounds.minLng);
  const normY = 1 - (lat - bounds.minLat) / Math.max(0.001, bounds.maxLat - bounds.minLat);
  return {
    x: Math.round((padding + Math.max(0, Math.min(1, normX)) * usableW) * 10) / 10,
    y: Math.round((padding + Math.max(0, Math.min(1, normY)) * usableH) * 10) / 10,
  };
}

/* -------------------------------------------------------------------------- */
/* L. Mood Lights                                                             */
/* -------------------------------------------------------------------------- */

export interface MoodLightPreset {
  id: string;
  label: string;
  primaryHex: string;
  secondaryHex: string;
  defaultBrightness: number;
  pulseSpeedMs: number;
}

export interface MoodLightState {
  id: string;
  presetId: string;
  primaryHex: string;
  secondaryHex: string;
  brightness: number;
  ambientPulse: boolean;
  seq: number;
  senderDeviceId?: string;
  updatedByRole: PairRole;
  updatedAtIso: string;
}

export const MOOD_LIGHT_PRESETS: ReadonlyArray<MoodLightPreset> = [
  { id: 'romantic-violet', label: 'Royal Violet', primaryHex: '#8B5CF6', secondaryHex: '#EC4899', defaultBrightness: 0.85, pulseSpeedMs: 3600 },
  { id: 'candlelight', label: 'Warm Candle', primaryHex: '#F59E0B', secondaryHex: '#F43F5E', defaultBrightness: 0.72, pulseSpeedMs: 4200 },
  { id: 'blossom-pink', label: 'Blush Sakura', primaryHex: '#F472B6', secondaryHex: '#C084FC', defaultBrightness: 0.9, pulseSpeedMs: 3400 },
  { id: 'midnight-aurora', label: 'Aurora Calm', primaryHex: '#38BDF8', secondaryHex: '#818CF8', defaultBrightness: 0.78, pulseSpeedMs: 4600 },
  { id: 'ember-rose', label: 'Crimson Silk', primaryHex: '#E11D48', secondaryHex: '#A855F7', defaultBrightness: 0.82, pulseSpeedMs: 3800 },
  { id: 'soft-pearl', label: 'Moonlight', primaryHex: '#DDD6FE', secondaryHex: '#93C5FD', defaultBrightness: 0.65, pulseSpeedMs: 5000 },
];

export function clampBrightness(val: number): number {
  if (!Number.isFinite(val)) return 0.75;
  return Math.max(0.15, Math.min(1.0, Math.round(val * 100) / 100));
}

export function shouldAcceptMoodLightUpdate(
  current: MoodLightState | null,
  incoming: MoodLightState,
): boolean {
  if (!current) return true;
  if (incoming.seq !== current.seq) return incoming.seq > current.seq;
  return incoming.updatedAtIso >= current.updatedAtIso;
}

/* -------------------------------------------------------------------------- */
/* M. Relationship Museum                                                     */
/* -------------------------------------------------------------------------- */

export type MuseumHallId =
  | 'letters'
  | 'shayari'
  | 'gallery'
  | 'voices-melody'
  | 'constellation-chapters';

export interface MuseumExhibitRef {
  id: string;
  hallId: MuseumHallId;
  title: string;
  subtitle: string;
  dateLabel?: string;
  photoId?: number | null;
  assetId?: string | null;
  route: string;
  accentColor: string;
}

export interface MuseumHallDef {
  id: MuseumHallId;
  title: string;
  wingLabel: string;
  description: string;
  accentHex: string;
  route: string;
  exhibits: MuseumExhibitRef[];
}

export function isLowMemoryMuseumFallbackRecommended(tier: 'low' | 'medium' | 'high'): boolean {
  return tier === 'low';
}

export function buildRelationshipMuseumHalls(params: {
  lettersCount: number;
  lettersReadCount: number;
  shayariCount: number;
  shayariReadCount: number;
  galleryPhotos: ReadonlyArray<{ id: number; assetId: string; title: string; date?: string }>;
  milestones: ReadonlyArray<{ id: string; title: string; caption: string; dateYmd: string; photoId?: number | null }>;
  scrapbooks: ReadonlyArray<{ id: string; title: string; dateYmd: string; photoIds: number[] }>;
  stars: ReadonlyArray<{ id: string; title: string; note: string; dateYmd: string; tint: string }>;
  tracksCount: number;
  savedBouquetsCount: number;
  voiceCount: number;
}): MuseumHallDef[] {
  return [
    {
      id: 'letters',
      title: 'Hall of Love Letters',
      wingLabel: 'WING I · WRITTEN DEVOTION',
      description: `${params.lettersCount} preserved love letters (${params.lettersReadCount} read). Original wording guarded safely.`,
      accentHex: '#F472B6',
      route: '/(tabs)/letters',
      exhibits: [
        {
          id: 'ex-letters-collection',
          hallId: 'letters',
          title: 'Complete Love Letter Archive',
          subtitle: `${params.lettersCount} timeless letters in their exact original words`,
          route: '/(tabs)/letters',
          accentColor: '#F472B6',
        },
        {
          id: 'ex-flower-bouquets',
          hallId: 'letters',
          title: 'Pressed Bouquet Salon',
          subtitle: `${params.savedBouquetsCount} saved animated flower bouquet gift(s)`,
          route: '/flower-studio',
          accentColor: '#FBBF24',
        },
      ],
    },
    {
      id: 'shayari',
      title: 'Shayari Pavilion',
      wingLabel: 'WING II · POETRY & VERSE',
      description: `${params.shayariCount} romantic couplets (${params.shayariReadCount} read).`,
      accentHex: '#C084FC',
      route: '/(tabs)/shayari',
      exhibits: [
        {
          id: 'ex-shayari-archive',
          hallId: 'shayari',
          title: 'Curated Shayari Alcove',
          subtitle: `${params.shayariCount} couplets & midnight whispers`,
          route: '/(tabs)/shayari',
          accentColor: '#C084FC',
        },
      ],
    },
    {
      id: 'gallery',
      title: 'Portrait & Scrapbook Rotunda',
      wingLabel: 'WING III · VISUAL MEMORIES',
      description: `${params.galleryPhotos.length} gallery photographs & ${params.scrapbooks.length} scrapbook spreads referenced without duplicating files.`,
      accentHex: '#38BDF8',
      route: '/(tabs)/gallery',
      exhibits: [
        ...params.galleryPhotos.slice(0, 4).map((p) => ({
          id: `ex-photo-${p.id}`,
          hallId: 'gallery' as const,
          title: p.title,
          subtitle: p.date ?? 'Gallery Archive Portrait',
          photoId: p.id,
          assetId: p.assetId,
          route: '/(tabs)/gallery',
          accentColor: '#38BDF8',
        })),
        ...params.scrapbooks.slice(0, 3).map((sb) => ({
          id: `ex-sb-${sb.id}`,
          hallId: 'gallery' as const,
          title: sb.title,
          subtitle: `Scrapbook · ${sb.photoIds.length} photo(s)`,
          dateLabel: sb.dateYmd,
          route: '/scrapbook',
          accentColor: '#7DD3FC',
        })),
      ],
    },
    {
      id: 'voices-melody',
      title: 'Melody & Voice Sanctuary',
      wingLabel: 'WING IV · SOUND & SONG',
      description: `${params.tracksCount} Aaru's Melody tracks & ${params.voiceCount} encrypted voice keepsake(s).`,
      accentHex: '#34D399',
      route: '/(tabs)/melody',
      exhibits: [
        {
          id: 'ex-melody-hall',
          hallId: 'voices-melody',
          title: "Aaru's Melody Jukebox",
          subtitle: `${params.tracksCount} songs & custom shared playlists`,
          route: '/(tabs)/melody',
          accentColor: '#34D399',
        },
        {
          id: 'ex-voice-hall',
          hallId: 'voices-melody',
          title: 'Private Voice Vault',
          subtitle: `${params.voiceCount} saved voice recording(s)`,
          route: '/keepsakes',
          accentColor: '#6EE7B7',
        },
      ],
    },
    {
      id: 'constellation-chapters',
      title: 'Constellation & Time Atrium',
      wingLabel: 'WING V · STARS & MILESTONES',
      description: `${params.stars.length} night-sky stars & ${params.milestones.length} recorded relationship chapters.`,
      accentHex: '#F5D28A',
      route: '/constellation',
      exhibits: [
        ...params.stars.slice(0, 3).map((s) => ({
          id: `ex-star-${s.id}`,
          hallId: 'constellation-chapters' as const,
          title: s.title,
          subtitle: s.note || 'Memory Star',
          dateLabel: s.dateYmd,
          route: '/constellation',
          accentColor: s.tint || '#F5D28A',
        })),
        ...params.milestones.slice(0, 3).map((m) => ({
          id: `ex-mile-${m.id}`,
          hallId: 'constellation-chapters' as const,
          title: m.title,
          subtitle: m.caption || 'Relationship Chapter',
          dateLabel: m.dateYmd,
          photoId: m.photoId ?? null,
          route: '/journey',
          accentColor: '#FBBF24',
        })),
      ],
    },
  ];
}
