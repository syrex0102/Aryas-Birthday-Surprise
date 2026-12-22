// Clean, natural Beauty Mode model for video calls. Pure data so Node can test it.
// Replaces the previous multi-filter preset tint strip with a focused soft-skin
// enhancement pipeline designed to keep skin looking soft, balanced, and real.

export interface VideoFilterDef {
  id: string;
  name: string;
  tagline: string;
}

/** Single natural Beauty Mode descriptor kept for lightweight UI/metadata access. */
export const VIDEO_FILTERS: VideoFilterDef[] = [
  {
    id: 'natural-beauty',
    name: 'Natural Beauty',
    tagline: 'Soft skin diffusion & balanced warm light',
  },
];

export const DEFAULT_FILTER_ID = 'natural-beauty';

export interface VideoFilterPrefs {
  /** Master toggle for video-call Beauty Mode (off by default). */
  enabled: boolean;
  /** 0..1 gentle skin softening via subtle soft-focus diffusion. */
  softness: number;
  /** 0..1 subtle warm skin radiance without color-casting the scene. */
  glow: number;
  /** 0..1 gentle low-light brightness lift for dim rooms. */
  brightness: number;
  /** Caps softening and glow so skin retains natural texture and never looks plastic. */
  naturalSkin: boolean;
}

export const DEFAULT_VIDEO_FILTER_PREFS: VideoFilterPrefs = {
  enabled: false,
  softness: 0.45,
  glow: 0.3,
  brightness: 0.15,
  naturalSkin: true,
};

export interface BeautyOverlayPlan {
  /** Translucent tone/light layers rendered over RTCView with pointerEvents="none". */
  layers: PreviewLayer[];
  /** BlurView intensity (0 disables mounting BlurView entirely). */
  blurIntensity: number;
  /** Subtle tint mode for BlurView. */
  blurTint: 'light' | 'default';
}

export interface PreviewLayer {
  color: string;
  opacity: number;
}

export interface DeviceClassInfo {
  totalMemoryBytes?: number;
  isLowRamDevice?: boolean;
  processorCount?: number;
}

export function clamp01(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function getVideoFilter(_id?: string): VideoFilterDef {
  return VIDEO_FILTERS[0];
}

export function normalizeVideoFilterPrefs(raw: unknown): VideoFilterPrefs {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  // Graceful migration from legacy v2 filter prefs (removed 14-filter strip).
  const hasNewShape =
    'enabled' in rec || 'softness' in rec || 'glow' in rec || 'brightness' in rec || 'naturalSkin' in rec;

  if (!hasNewShape && 'beautyIntensity' in rec) {
    const legacyBeauty = clamp01(rec.beautyIntensity);
    return {
      enabled: legacyBeauty > 0.02,
      softness: legacyBeauty > 0.02 ? legacyBeauty : DEFAULT_VIDEO_FILTER_PREFS.softness,
      glow: legacyBeauty > 0.02 ? Math.min(0.6, legacyBeauty * 0.55) : DEFAULT_VIDEO_FILTER_PREFS.glow,
      brightness: DEFAULT_VIDEO_FILTER_PREFS.brightness,
      naturalSkin: rec.skinToneProtect !== false,
    };
  }

  return {
    enabled: rec.enabled === true,
    softness: rec.softness === undefined ? DEFAULT_VIDEO_FILTER_PREFS.softness : clamp01(rec.softness),
    glow: rec.glow === undefined ? DEFAULT_VIDEO_FILTER_PREFS.glow : clamp01(rec.glow),
    brightness: rec.brightness === undefined ? DEFAULT_VIDEO_FILTER_PREFS.brightness : clamp01(rec.brightness),
    naturalSkin: rec.naturalSkin !== false,
  };
}

/** Decide if a phone should use the lighter overlay stack to keep calls smooth. */
export function isLowPowerDevice(info: DeviceClassInfo): boolean {
  if (info.isLowRamDevice) return true;
  if (typeof info.totalMemoryBytes === 'number' && info.totalMemoryBytes > 0 && info.totalMemoryBytes < 3.5 * 1024 ** 3) {
    return true;
  }
  if (typeof info.processorCount === 'number' && info.processorCount > 0 && info.processorCount <= 4) {
    return typeof info.totalMemoryBytes === 'number' && info.totalMemoryBytes < 6 * 1024 ** 3;
  }
  return false;
}

/**
 * Compute subtle, realistic soft-skin overlay parameters for live video calls.
 * When Beauty Mode is off (default), zero layers and zero blur are mounted so the
 * raw camera feed renders at full clarity and performance.
 */
export function computeBeautyOverlay(prefs: VideoFilterPrefs, lowPower: boolean): BeautyOverlayPlan {
  if (!prefs.enabled) {
    return { layers: [], blurIntensity: 0, blurTint: 'light' };
  }

  const naturalCap = prefs.naturalSkin ? 0.65 : 1;
  const liteFactor = lowPower ? 0.65 : 1;

  const softness = clamp01(prefs.softness) * naturalCap * liteFactor;
  const glow = clamp01(prefs.glow) * naturalCap * liteFactor;
  const brightness = clamp01(prefs.brightness) * liteFactor;

  const layers: PreviewLayer[] = [];

  // Ultra-subtle warm peach/ivory radiance keeps skin looking healthy & natural
  // without producing an artificial colored tint over the frame.
  if (glow > 0.02) {
    layers.push({
      color: '#FFE8DA',
      opacity: Math.round(Math.min(0.11, glow * 0.11) * 1000) / 1000,
    });
  }

  // Gentle low-light lift to softly brighten dim indoor video calls.
  if (brightness > 0.02) {
    layers.push({
      color: '#FFF9F5',
      opacity: Math.round(Math.min(0.09, brightness * 0.09) * 1000) / 1000,
    });
  }

  // Controlled soft-diffusion blur (kept low so eyes/hair stay sharp and skin stays real).
  const maxBlur = prefs.naturalSkin ? 7 : 12;
  const rawBlur = softness * (lowPower ? maxBlur * 0.7 : maxBlur);
  const blurIntensity = rawBlur >= 0.8 ? Math.round(Math.min(maxBlur, rawBlur)) : 0;

  return {
    layers,
    blurIntensity,
    blurTint: 'light',
  };
}

/** Convenience helper returning only the translucent layers. */
export function computePreviewLayers(prefs: VideoFilterPrefs, lowPower: boolean): PreviewLayer[] {
  return computeBeautyOverlay(prefs, lowPower).layers;
}

export function describeFilterIntensity(value: number): string {
  return `${Math.round(clamp01(value) * 100)}%`;
}
