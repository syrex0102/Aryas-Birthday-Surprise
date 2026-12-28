/**
 * Pure domain model, deterministic bouquet geometry solver, adaptive effect budgeting,
 * validation, and E2EE gift serialization for the Animated Flower Studio.
 */
import type { PairRole } from '../sync/privateSpaceModel.ts';
import type { DecryptedSharedFeatureRecord } from '../../context/PrivateSpaceContext.tsx';
import type { AnimationPerformanceTier } from '../../modules/adaptive-performance/src/controller.ts';
import {
  FLOWER_SPECIES_CATALOG,
  FLOWER_THEME_CATALOG,
  RIBBON_CATALOG,
  STEM_FOLIAGE_PALETTES,
  getFlowerSpecies,
  getFlowerColorVariant,
  getFlowerTheme,
  getRibbonDefinition,
  type AnimationSpeedId,
  type BouquetArrangementId,
  type BouquetSizeId,
  type FlowerSpeciesId,
  type FlowerThemeId,
  type GiftMessageTypographyId,
  type RibbonColorId,
  type RibbonFinishId,
  type StemFoliageStyleId,
} from './flowerCatalog.ts';

export const FLOWER_BOUQUET_SCHEMA_VERSION = 1;
export const MAX_BOUQUET_STEMS = 18;
export const MAX_MESSAGE_CHARS = 360;
export const MAX_RECIPIENT_CHARS = 48;
export const MAX_SENDER_CHARS = 48;
export const MAX_DATE_CHARS = 40;
export const MAX_TAG_CHARS = 28;
export const FLOWER_SHARED_RECORD_TYPE = 'memory_moment' as const;
export const FLOWER_SHARED_ID_PREFIX = 'fl-';

export interface FlowerSelectionItem {
  speciesId: FlowerSpeciesId;
  colorId: string;
  quantity: number;
  clusterMode?: boolean;
}

export interface RibbonConfig {
  colorId: RibbonColorId;
  finish: RibbonFinishId;
  showBow: boolean;
  showGiftTag: boolean;
  giftTagText?: string;
}

export interface EffectsConfig {
  sakuraPetalFall: boolean;
  sparkles: boolean;
  ambientGlow: boolean;
  vignetteFrame: boolean;
  lowEffectsMode: boolean;
  ambientLoopAfterReveal: boolean;
}

export interface GiftMessageConfig {
  recipientName: string;
  message: string;
  senderName: string;
  dateLabel: string;
  placement: 'above' | 'below';
  typography: GiftMessageTypographyId;
}

export interface BouquetConfig {
  v: 1;
  flowers: FlowerSelectionItem[];
  size: BouquetSizeId;
  arrangement: BouquetArrangementId;
  stemStyle: StemFoliageStyleId;
  themeId: FlowerThemeId;
  ribbon: RibbonConfig;
  effects: EffectsConfig;
  speed: AnimationSpeedId;
  message: GiftMessageConfig;
}

export type GiftDeliveryStatus = 'draft' | 'sending' | 'sent' | 'failed';

export interface FlowerGiftRecord {
  id: string;
  bouquet: BouquetConfig;
  senderRole: PairRole;
  recipientRole: PairRole;
  createdAtIso: string;
  updatedAtIso: string;
  rev: number;
  deliveryStatus: GiftDeliveryStatus;
  lastError?: string | null;
  savedInGalleryAtIso?: string | null;
  deletedAtIso?: string | null;
}

export interface ResolvedBloomNode {
  key: string;
  speciesId: FlowerSpeciesId;
  colorId: string;
  clusterMode: boolean;
  stemIndex: number;
  headX: number;
  headY: number;
  baseX: number;
  baseY: number;
  controlX: number;
  controlY: number;
  scale: number;
  tiltDeg: number;
  zOrder: number;
  leafLeftYRatio: number;
  leafRightYRatio: number;
  stemDelayMs: number;
  leafDelayMs: number;
  budDelayMs: number;
  bloomDelayMs: number;
}

export interface BouquetScenePlan {
  nodes: ResolvedBloomNode[];
  bindingPoint: { x: number; y: number };
  stemTipY: number;
  ribbonScale: number;
  totalRevealDurationMs: number;
}

const VALID_SPECIES = new Set<string>(FLOWER_SPECIES_CATALOG.map((f) => f.id));
const VALID_THEMES = new Set<string>(FLOWER_THEME_CATALOG.map((t) => t.id));
const VALID_RIBBONS = new Set<string>(RIBBON_CATALOG.map((r) => r.id));
const VALID_STEMS = new Set<string>(STEM_FOLIAGE_PALETTES.map((s) => s.id));

export function clampGraphemeString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  // Strip C0 control chars except newline/tab, keeping emojis and astral Unicode intact
  const cleaned = raw.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '');
  const codePoints = Array.from(cleaned);
  return codePoints.slice(0, maxLen).join('');
}

export function countGraphemeChars(raw: string): number {
  return Array.from(raw).length;
}

export function createDefaultBouquetConfig(): BouquetConfig {
  const defaultTheme = getFlowerTheme('cherry-blossom-garden');
  return {
    v: 1,
    flowers: [
      { speciesId: 'chafa', colorId: 'white-gold', quantity: 2, clusterMode: true },
      { speciesId: 'rose', colorId: 'pink', quantity: 2, clusterMode: false },
      { speciesId: 'sakura', colorId: 'pink', quantity: 2, clusterMode: true },
      { speciesId: 'peony', colorId: 'blush', quantity: 1, clusterMode: false },
    ],
    size: 'medium',
    arrangement: 'balanced',
    stemStyle: 'classic-green',
    themeId: defaultTheme.id,
    ribbon: {
      colorId: 'champagne-gold',
      finish: 'satin',
      showBow: true,
      showGiftTag: true,
      giftTagText: 'For You',
    },
    effects: {
      sakuraPetalFall: defaultTheme.defaultSakuraPetalFall,
      sparkles: true,
      ambientGlow: true,
      vignetteFrame: true,
      lowEffectsMode: false,
      ambientLoopAfterReveal: false,
    },
    speed: 'normal',
    message: {
      recipientName: 'Arya',
      message: 'Every petal opens softly just for you — may spring always follow your smile.',
      senderName: 'Always yours',
      dateLabel: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      placement: 'below',
      typography: 'editorial-serif',
    },
  };
}

export function sanitizeFlowerSelections(raw: unknown): FlowerSelectionItem[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, FlowerSelectionItem>();
  let totalCount = 0;

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<FlowerSelectionItem>;
    if (!obj.speciesId || !VALID_SPECIES.has(obj.speciesId)) continue;
    const species = getFlowerSpecies(obj.speciesId);
    const variant = getFlowerColorVariant(species.id, typeof obj.colorId === 'string' ? obj.colorId : '');
    const qtyRaw = typeof obj.quantity === 'number' && Number.isFinite(obj.quantity) ? Math.floor(obj.quantity) : 1;
    if (qtyRaw <= 0) continue;

    const remaining = MAX_BOUQUET_STEMS - totalCount;
    if (remaining <= 0) break;
    const qty = Math.min(qtyRaw, remaining);
    totalCount += qty;

    const mapKey = `${species.id}:${variant.id}`;
    const existing = merged.get(mapKey);
    if (existing) {
      existing.quantity = Math.min(existing.quantity + qty, MAX_BOUQUET_STEMS);
      if (typeof obj.clusterMode === 'boolean') existing.clusterMode = obj.clusterMode;
    } else {
      merged.set(mapKey, {
        speciesId: species.id,
        colorId: variant.id,
        quantity: qty,
        clusterMode:
          typeof obj.clusterMode === 'boolean' ? obj.clusterMode : species.defaultClusterMode,
      });
    }
  }
  return Array.from(merged.values());
}

export function sanitizeBouquetConfig(raw: unknown): BouquetConfig {
  const def = createDefaultBouquetConfig();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<BouquetConfig>;

  const flowers = sanitizeFlowerSelections(r.flowers);
  const size: BouquetSizeId =
    r.size === 'small' || r.size === 'medium' || r.size === 'large' ? r.size : def.size;
  const arrangement: BouquetArrangementId =
    r.arrangement === 'balanced' ||
    r.arrangement === 'rounded' ||
    r.arrangement === 'tall' ||
    r.arrangement === 'wild-garden' ||
    r.arrangement === 'compact'
      ? r.arrangement
      : def.arrangement;
  const stemStyle: StemFoliageStyleId =
    r.stemStyle && VALID_STEMS.has(r.stemStyle) ? r.stemStyle : def.stemStyle;
  const themeId: FlowerThemeId =
    r.themeId && VALID_THEMES.has(r.themeId) ? r.themeId : def.themeId;

  const ribbonIn = r.ribbon && typeof r.ribbon === 'object' ? r.ribbon : ({} as Partial<RibbonConfig>);
  const ribbonColor: RibbonColorId =
    ribbonIn.colorId && VALID_RIBBONS.has(ribbonIn.colorId)
      ? ribbonIn.colorId
      : getRibbonDefinition(def.ribbon.colorId).id;
  const ribbonFinish: RibbonFinishId =
    ribbonIn.finish === 'satin' || ribbonIn.finish === 'velvet' || ribbonIn.finish === 'shimmer'
      ? ribbonIn.finish
      : def.ribbon.finish;

  const effIn = r.effects && typeof r.effects === 'object' ? r.effects : ({} as Partial<EffectsConfig>);
  const msgIn = r.message && typeof r.message === 'object' ? r.message : ({} as Partial<GiftMessageConfig>);

  const speed: AnimationSpeedId =
    r.speed === 'slow' || r.speed === 'normal' || r.speed === 'breeze' ? r.speed : def.speed;

  return {
    v: 1,
    flowers,
    size,
    arrangement,
    stemStyle,
    themeId,
    ribbon: {
      colorId: ribbonColor,
      finish: ribbonFinish,
      showBow: typeof ribbonIn.showBow === 'boolean' ? ribbonIn.showBow : true,
      showGiftTag: typeof ribbonIn.showGiftTag === 'boolean' ? ribbonIn.showGiftTag : true,
      giftTagText: clampGraphemeString(ribbonIn.giftTagText ?? def.ribbon.giftTagText, MAX_TAG_CHARS),
    },
    effects: {
      sakuraPetalFall:
        typeof effIn.sakuraPetalFall === 'boolean'
          ? effIn.sakuraPetalFall
          : getFlowerTheme(themeId).defaultSakuraPetalFall,
      sparkles: typeof effIn.sparkles === 'boolean' ? effIn.sparkles : def.effects.sparkles,
      ambientGlow: typeof effIn.ambientGlow === 'boolean' ? effIn.ambientGlow : def.effects.ambientGlow,
      vignetteFrame:
        typeof effIn.vignetteFrame === 'boolean' ? effIn.vignetteFrame : def.effects.vignetteFrame,
      lowEffectsMode:
        typeof effIn.lowEffectsMode === 'boolean' ? effIn.lowEffectsMode : false,
      ambientLoopAfterReveal:
        typeof effIn.ambientLoopAfterReveal === 'boolean' ? effIn.ambientLoopAfterReveal : false,
    },
    speed,
    message: {
      recipientName: clampGraphemeString(msgIn.recipientName ?? '', MAX_RECIPIENT_CHARS),
      message: clampGraphemeString(msgIn.message ?? def.message.message, MAX_MESSAGE_CHARS),
      senderName: clampGraphemeString(msgIn.senderName ?? '', MAX_SENDER_CHARS),
      dateLabel: clampGraphemeString(msgIn.dateLabel ?? '', MAX_DATE_CHARS),
      placement: msgIn.placement === 'above' ? 'above' : 'below',
      typography:
        msgIn.typography === 'editorial-serif' ||
        msgIn.typography === 'soft-sans' ||
        msgIn.typography === 'poetic-italic'
          ? msgIn.typography
          : 'editorial-serif',
    },
  };
}

export function getTotalStemCount(config: BouquetConfig): number {
  return config.flowers.reduce((sum, item) => sum + Math.max(0, Math.floor(item.quantity)), 0);
}

export function getSpeedTimeScale(speed: AnimationSpeedId): number {
  switch (speed) {
    case 'slow':
      return 1.35;
    case 'breeze':
      return 0.72;
    case 'normal':
    default:
      return 1.0;
  }
}

/**
 * Deterministic particle budget respecting Android device tier, reduced motion, and low-effects toggle.
 */
export function resolveSakuraParticleBudget(params: {
  enabled: boolean;
  tier: AnimationPerformanceTier;
  reducedMotion: boolean;
  lowEffectsMode: boolean;
}): {
  active: boolean;
  petalCount: number;
  sparkleCount: number;
  speedMultiplier: number;
} {
  if (params.reducedMotion) {
    return {
      active: false,
      petalCount: 0,
      sparkleCount: params.enabled ? 4 : 0,
      speedMultiplier: 0.45,
    };
  }
  if (!params.enabled) {
    return {
      active: false,
      petalCount: 0,
      sparkleCount: params.lowEffectsMode ? 4 : 10,
      speedMultiplier: 1,
    };
  }
  if (params.lowEffectsMode || params.tier === 'low') {
    return {
      active: true,
      petalCount: 7,
      sparkleCount: 4,
      speedMultiplier: 0.78,
    };
  }
  if (params.tier === 'medium') {
    return {
      active: true,
      petalCount: 14,
      sparkleCount: 9,
      speedMultiplier: 0.92,
    };
  }
  return {
    active: true,
    petalCount: 22,
    sparkleCount: 14,
    speedMultiplier: 1,
  };
}

/**
 * Computes non-overlapping, organic floral bouquet coordinates inside a normalized
 * stage coordinate system (default 320x360 viewport space).
 */
export function buildBouquetScenePlan(
  config: BouquetConfig,
  viewport: { width?: number; height?: number } = {},
): BouquetScenePlan {
  const w = Math.max(220, viewport.width ?? 320);
  const h = Math.max(240, viewport.height ?? 350);
  const cx = w * 0.5;
  const bindingPoint = { x: cx, y: h * 0.74 };
  const stemTipY = h * 0.91;

  const flatStems: Array<{
    speciesId: FlowerSpeciesId;
    colorId: string;
    clusterMode: boolean;
  }> = [];
  for (const item of config.flowers) {
    for (let i = 0; i < item.quantity && flatStems.length < MAX_BOUQUET_STEMS; i++) {
      flatStems.push({
        speciesId: item.speciesId,
        colorId: item.colorId,
        clusterMode: Boolean(item.clusterMode),
      });
    }
  }

  const count = flatStems.length;
  const sizeScale = config.size === 'small' ? 0.84 : config.size === 'large' ? 1.08 : 0.96;
  const speedScale = getSpeedTimeScale(config.speed);

  if (count === 0) {
    return {
      nodes: [],
      bindingPoint,
      stemTipY,
      ribbonScale: sizeScale,
      totalRevealDurationMs: Math.round(900 * speedScale),
    };
  }

  // Spread radii adjusted by arrangement composition
  const spreadXFactor =
    config.arrangement === 'compact'
      ? 0.25
      : config.arrangement === 'tall'
        ? 0.26
        : config.arrangement === 'wild-garden'
          ? 0.39
          : config.arrangement === 'rounded'
            ? 0.35
            : 0.33;
  const spreadYFactor =
    config.arrangement === 'tall'
      ? 0.27
      : config.arrangement === 'compact'
        ? 0.14
        : config.arrangement === 'wild-garden'
          ? 0.22
          : 0.19;

  const crownCenterY =
    config.arrangement === 'tall'
      ? h * 0.34
      : config.arrangement === 'compact'
        ? h * 0.43
        : h * 0.39;

  // Golden-angle phyllotaxis with controlled botanical symmetry + arrangement modifiers
  const GOLDEN_ANGLE = 2.399963229728653;
  const nodes: ResolvedBloomNode[] = [];

  for (let i = 0; i < count; i++) {
    const stem = flatStems[i];
    const species = getFlowerSpecies(stem.speciesId);

    const t = count === 1 ? 0 : (i + 0.5) / count;
    const radialNorm = count === 1 ? 0 : Math.sqrt(t);
    const angle = i * GOLDEN_ANGLE + (i % 2 === 0 ? 0.12 : -0.12);

    let dx = Math.cos(angle) * radialNorm * (w * spreadXFactor) * sizeScale;
    let dy = Math.sin(angle) * radialNorm * (h * spreadYFactor) * sizeScale;

    if (config.arrangement === 'tall') {
      // Spire taper: tall varieties near crown apex
      dy -= (1 - Math.min(1, Math.abs(dx) / (w * 0.28))) * (h * 0.08);
    } else if (config.arrangement === 'wild-garden') {
      const jitter = ((i * 37) % 11) - 5;
      dx += jitter * 1.9;
      dy += (((i * 53) % 9) - 4) * 2.1;
    }

    // Gentle clamping inside stage margins so petals never clip outer viewBox edges
    const marginX = Math.max(38, w * 0.14);
    const headX = Math.min(w - marginX, Math.max(marginX, cx + dx));
    const headY = Math.min(bindingPoint.y - 46, Math.max(46, crownCenterY + dy));

    // Fan base tails gracefully below the ribbon knot
    const offsetFrac = (headX - cx) / (w * 0.4);
    const baseX = cx - offsetFrac * 18 * sizeScale;
    const baseY = stemTipY - Math.abs(offsetFrac) * 6;
    const controlX = (headX + bindingPoint.x) * 0.5 + (headX - cx) * 0.12;
    const controlY = (headY + bindingPoint.y) * 0.54;

    const scale =
      sizeScale *
      species.bloomScaleFactor *
      (count > 10 ? 0.84 : count > 6 ? 0.92 : 1.0) *
      (1 - radialNorm * 0.08);

    const tiltDeg = Math.max(-24, Math.min(24, ((headX - cx) / (w * 0.4)) * 19));

    const stemStepMs = Math.round(65 * speedScale);
    const stemDelayMs = i * stemStepMs;
    const leafDelayMs = stemDelayMs + Math.round(240 * speedScale);
    const budDelayMs = stemDelayMs + Math.round(420 * speedScale);
    const bloomDelayMs = stemDelayMs + Math.round(680 * speedScale);

    nodes.push({
      key: `${stem.speciesId}-${stem.colorId}-${i}`,
      speciesId: stem.speciesId,
      colorId: stem.colorId,
      clusterMode: stem.clusterMode,
      stemIndex: i,
      headX,
      headY,
      baseX,
      baseY,
      controlX,
      controlY,
      scale,
      tiltDeg,
      // Lower y blooms sit behind/above; foreground blooms overlap organically
      zOrder: Math.round(headY * 10) + (count - i),
      leafLeftYRatio: 0.34 + (i % 3) * 0.08,
      leafRightYRatio: 0.42 + ((i + 1) % 3) * 0.08,
      stemDelayMs,
      leafDelayMs,
      budDelayMs,
      bloomDelayMs,
    });
  }

  // Sort draw order by zOrder ascending so higher flowers render softly behind lower forward blooms
  nodes.sort((a, b) => a.zOrder - b.zOrder);

  const lastBloomDelay = nodes.reduce((m, n) => Math.max(m, n.bloomDelayMs), 0);
  const totalRevealDurationMs = lastBloomDelay + Math.round(1450 * speedScale);

  return {
    nodes,
    bindingPoint,
    stemTipY,
    ribbonScale: sizeScale,
    totalRevealDurationMs,
  };
}

export function createFlowerGiftId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function toSharedFlowerRecordId(giftId: string): string {
  return giftId.startsWith(FLOWER_SHARED_ID_PREFIX)
    ? giftId
    : `${FLOWER_SHARED_ID_PREFIX}${giftId}`;
}

export function fromSharedFlowerRecordId(sharedId: string): string {
  return sharedId.startsWith(FLOWER_SHARED_ID_PREFIX)
    ? sharedId.slice(FLOWER_SHARED_ID_PREFIX.length)
    : sharedId;
}

export function serializeFlowerGiftRecord(gift: FlowerGiftRecord): Record<string, unknown> {
  return {
    kind: 'flower_bouquet_gift',
    v: FLOWER_BOUQUET_SCHEMA_VERSION,
    id: gift.id,
    bouquet: gift.bouquet,
    senderRole: gift.senderRole,
    recipientRole: gift.recipientRole,
    createdAtIso: gift.createdAtIso,
    updatedAtIso: gift.updatedAtIso,
    rev: gift.rev,
  };
}

export function parseSyncedFlowerGiftRecord(params: {
  id: string;
  ownerRole: PairRole;
  updatedAt: string;
  deletedAt: string | null;
  data: Record<string, unknown> | null;
}): FlowerGiftRecord | null {
  if (!params.id.startsWith(FLOWER_SHARED_ID_PREFIX)) return null;
  const giftId = fromSharedFlowerRecordId(params.id);
  if (params.deletedAt) {
    return {
      id: giftId,
      bouquet: createDefaultBouquetConfig(),
      senderRole: params.ownerRole,
      recipientRole: params.ownerRole === 'primary' ? 'paired' : 'primary',
      createdAtIso: params.updatedAt,
      updatedAtIso: params.updatedAt,
      rev: 1,
      deliveryStatus: 'sent',
      deletedAtIso: params.deletedAt,
    };
  }
  const d = params.data;
  if (!d || d.kind !== 'flower_bouquet_gift') return null;

  const bouquet = sanitizeBouquetConfig(d.bouquet);
  if (bouquet.flowers.length === 0) return null;

  const senderRole: PairRole =
    d.senderRole === 'primary' || d.senderRole === 'paired' ? d.senderRole : params.ownerRole;
  const recipientRole: PairRole = senderRole === 'primary' ? 'paired' : 'primary';

  return {
    id: giftId,
    bouquet,
    senderRole,
    recipientRole,
    createdAtIso: typeof d.createdAtIso === 'string' ? d.createdAtIso : params.updatedAt,
    updatedAtIso: typeof d.updatedAtIso === 'string' ? d.updatedAtIso : params.updatedAt,
    rev: typeof d.rev === 'number' && Number.isFinite(d.rev) ? d.rev : 1,
    deliveryStatus: 'sent',
    deletedAtIso: null,
  };
}

export function summarizeBouquetLabel(bouquet: BouquetConfig): string {
  const total = getTotalStemCount(bouquet);
  if (total === 0 || bouquet.flowers.length === 0) return 'Empty Bouquet';
  const top = bouquet.flowers.slice(0, 2).map((f) => getFlowerSpecies(f.speciesId).name.split(' ')[0]);
  const suffix = bouquet.flowers.length > 2 ? ` +${bouquet.flowers.length - 2}` : '';
  return `${total} Stems · ${top.join(' & ')}${suffix}`;
}

export type GalleryBouquetFilter = 'all' | 'created' | 'received';

export function sanitizeFlowerGiftRecord(raw: unknown): FlowerGiftRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<FlowerGiftRecord>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  const bouquet = sanitizeBouquetConfig(r.bouquet);
  const senderRole: PairRole =
    r.senderRole === 'primary' || r.senderRole === 'paired' ? r.senderRole : 'primary';
  const recipientRole: PairRole = senderRole === 'primary' ? 'paired' : 'primary';
  const deliveryStatus: GiftDeliveryStatus =
    r.deliveryStatus === 'draft' ||
    r.deliveryStatus === 'sending' ||
    r.deliveryStatus === 'sent' ||
    r.deliveryStatus === 'failed'
      ? r.deliveryStatus
      : 'draft';

  return {
    id: r.id,
    bouquet,
    senderRole,
    recipientRole,
    createdAtIso: typeof r.createdAtIso === 'string' ? r.createdAtIso : new Date().toISOString(),
    updatedAtIso: typeof r.updatedAtIso === 'string' ? r.updatedAtIso : new Date().toISOString(),
    rev: typeof r.rev === 'number' && Number.isFinite(r.rev) ? r.rev : 1,
    deliveryStatus,
    lastError: typeof r.lastError === 'string' ? r.lastError : null,
    savedInGalleryAtIso:
      typeof r.savedInGalleryAtIso === 'string' ? r.savedInGalleryAtIso : null,
    deletedAtIso: typeof r.deletedAtIso === 'string' ? r.deletedAtIso : null,
  };
}

export function mergeFlowerGiftLists(
  localList: FlowerGiftRecord[],
  syncedList: FlowerGiftRecord[],
): FlowerGiftRecord[] {
  const byId = new Map<string, FlowerGiftRecord>();
  const deletedIds = new Set<string>();

  for (const item of syncedList) {
    if (item.deletedAtIso) {
      deletedIds.add(item.id);
      continue;
    }
    const existing = byId.get(item.id);
    if (
      !existing ||
      item.rev > existing.rev ||
      Date.parse(item.updatedAtIso) > Date.parse(existing.updatedAtIso)
    ) {
      byId.set(item.id, item);
    }
  }

  for (const loc of localList) {
    if (deletedIds.has(loc.id) || loc.deletedAtIso) {
      deletedIds.add(loc.id);
      byId.delete(loc.id);
      continue;
    }
    const rem = byId.get(loc.id);
    if (!rem) {
      byId.set(loc.id, loc);
      continue;
    }
    const pickLocal =
      loc.rev > rem.rev ||
      (loc.rev === rem.rev && Date.parse(loc.updatedAtIso) > Date.parse(rem.updatedAtIso));
    if (pickLocal) {
      byId.set(loc.id, {
        ...loc,
        deliveryStatus: rem.deliveryStatus === 'sent' ? 'sent' : loc.deliveryStatus,
      });
    } else {
      byId.set(loc.id, {
        ...rem,
        savedInGalleryAtIso: rem.savedInGalleryAtIso ?? loc.savedInGalleryAtIso ?? null,
      });
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso),
  );
}

export function extractSyncedFlowerGifts(
  sharedRecords: DecryptedSharedFeatureRecord[],
): FlowerGiftRecord[] {
  const out: FlowerGiftRecord[] = [];
  for (const rec of sharedRecords) {
    if (
      rec.recordType !== FLOWER_SHARED_RECORD_TYPE ||
      !rec.id.startsWith(FLOWER_SHARED_ID_PREFIX)
    ) {
      continue;
    }
    const parsed = parseSyncedFlowerGiftRecord({
      id: rec.id,
      ownerRole: rec.ownerRole,
      updatedAt: rec.updatedAt,
      deletedAt: rec.deletedAt,
      data: rec.data,
    });
    if (parsed) out.push(parsed);
  }
  return out;
}

export function filterGalleryFlowerGifts(
  gifts: FlowerGiftRecord[],
  viewerRole: PairRole,
  kind: GalleryBouquetFilter,
): FlowerGiftRecord[] {
  const savedOnly = gifts.filter((g) => !g.deletedAtIso && Boolean(g.savedInGalleryAtIso));
  if (kind === 'created') {
    return savedOnly.filter((g) => g.senderRole === viewerRole);
  }
  if (kind === 'received') {
    return savedOnly.filter((g) => g.senderRole !== viewerRole);
  }
  return savedOnly;
}
