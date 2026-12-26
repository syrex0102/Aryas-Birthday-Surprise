// Clean, natural Beauty Mode model for video calls. Pure data so Node can test it.
// Replaces the previous multi-filter preset tint strip with a focused soft-skin
// enhancement pipeline designed to keep skin looking soft, balanced, and real.

export type BeautyPresetId = 'off' | 'natural' | 'soft-glow';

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
    tagline: 'Sharp-feature edge preservation & warm skin lighting',
  },
];

export const DEFAULT_FILTER_ID = 'natural-beauty';

export interface VideoFilterPrefs {
  /** Master toggle for video-call Beauty Mode (off by default). */
  enabled: boolean;
  /** Quick preset selector while still supporting manual slider tuning. */
  preset?: BeautyPresetId;
  /** 0..1 gentle skin softening via edge-preserving smoothing. */
  softness: number;
  /** 0..1 subtle warm skin radiance without color-casting the scene. */
  glow: number;
  /** 0..1 gentle low-light brightness lift for dim rooms. */
  brightness: number;
  /** Caps smoothing and glow so skin retains natural texture and never looks plastic. */
  naturalSkin: boolean;
}

export const DEFAULT_VIDEO_FILTER_PREFS: VideoFilterPrefs = {
  enabled: false,
  preset: 'off',
  softness: 0.45,
  glow: 0.3,
  brightness: 0.15,
  naturalSkin: true,
};

export interface BeautyShaderParams {
  enabled: boolean;
  edgeSharpness: number;
  skinMaskStrength: number;
  softness: number;
  glow: number;
  brightnessLift: number;
}

export interface BeautyOverlayPlan {
  /** Bypass all extra overlays / canvas pipelines when Beauty Mode is off. */
  bypassProcessing: boolean;
  /** Translucent tone/light layers rendered over video with pointerEvents="none". */
  layers: PreviewLayer[];
  /** Always 0: whole-frame BlurView smearing eyes/lips/hair is disabled. */
  blurIntensity: number;
  /** Subtle tint mode metadata kept for compatibility. */
  blurTint: 'light' | 'default';
  /** Lightweight CSS fallback curve (no blur) when WebGL is unavailable on Web. */
  cssFilterFallback: string;
  /** GPU bilateral skin-smoothing shader parameters. */
  shader: BeautyShaderParams;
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

export function applyBeautyPreset(
  preset: BeautyPresetId,
  current: VideoFilterPrefs = DEFAULT_VIDEO_FILTER_PREFS,
): VideoFilterPrefs {
  if (preset === 'off') {
    return {
      ...current,
      enabled: false,
      preset: 'off',
    };
  }
  if (preset === 'soft-glow') {
    return {
      enabled: true,
      preset: 'soft-glow',
      softness: 0.62,
      glow: 0.5,
      brightness: 0.28,
      naturalSkin: current.naturalSkin,
    };
  }
  return {
    enabled: true,
    preset: 'natural',
    softness: 0.44,
    glow: 0.3,
    brightness: 0.18,
    naturalSkin: true,
  };
}

export function normalizeVideoFilterPrefs(raw: unknown): VideoFilterPrefs {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  // Graceful migration from legacy v2 filter prefs (removed 14-filter strip).
  const hasNewShape =
    'enabled' in rec || 'softness' in rec || 'glow' in rec || 'brightness' in rec || 'naturalSkin' in rec;

  if (!hasNewShape && 'beautyIntensity' in rec) {
    const legacyBeauty = clamp01(rec.beautyIntensity);
    const enabled = legacyBeauty > 0.02;
    return {
      enabled,
      preset: enabled ? 'natural' : 'off',
      softness: enabled ? legacyBeauty : DEFAULT_VIDEO_FILTER_PREFS.softness,
      glow: enabled ? Math.min(0.6, legacyBeauty * 0.55) : DEFAULT_VIDEO_FILTER_PREFS.glow,
      brightness: DEFAULT_VIDEO_FILTER_PREFS.brightness,
      naturalSkin: rec.skinToneProtect !== false,
    };
  }

  const enabled = rec.enabled === true;
  const presetRaw = rec.preset;
  const preset: BeautyPresetId = !enabled
    ? 'off'
    : presetRaw === 'soft-glow'
      ? 'soft-glow'
      : 'natural';

  return {
    enabled,
    preset,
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
 * Compute sharp-feature-preserving Beauty Mode parameters for live video calls.
 * When Beauty Mode is off (default), processing is bypassed 100% (zero layers, zero shader,
 * zero blur) so raw camera hardware frames render directly at peak fps.
 * Whole-frame blur is ALWAYS 0 so eyes, eyebrows, eyelashes, lips, and hair stay sharp.
 */
export function computeBeautyOverlay(prefs: VideoFilterPrefs, lowPower: boolean): BeautyOverlayPlan {
  if (!prefs.enabled) {
    return {
      bypassProcessing: true,
      layers: [],
      blurIntensity: 0,
      blurTint: 'light',
      cssFilterFallback: 'none',
      shader: {
        enabled: false,
        edgeSharpness: 0.9,
        skinMaskStrength: 0.92,
        softness: 0,
        glow: 0,
        brightnessLift: 0,
      },
    };
  }

  const naturalCap = prefs.naturalSkin ? 0.68 : 1;
  const liteFactor = lowPower ? 0.68 : 1;

  const softness = clamp01(prefs.softness) * naturalCap * liteFactor;
  const glow = clamp01(prefs.glow) * naturalCap * liteFactor;
  const brightness = clamp01(prefs.brightness) * liteFactor;

  const layers: PreviewLayer[] = [];

  // Ultra-subtle highlight-safe warm peach/ivory radiance keeps skin looking balanced
  // across dark, medium, and fair tones without washing out details.
  if (glow > 0.02) {
    layers.push({
      color: '#FFE8DA',
      opacity: Math.round(Math.min(0.085, glow * 0.085) * 1000) / 1000,
    });
  }

  // Gentle low-light lift without blowing out bright regions.
  if (brightness > 0.02) {
    layers.push({
      color: '#FFF9F5',
      opacity: Math.round(Math.min(0.065, brightness * 0.065) * 1000) / 1000,
    });
  }

  const cssBrightness = (1 + brightness * 0.08).toFixed(3);
  const cssContrast = (1 - softness * 0.03 + brightness * 0.02).toFixed(3);
  const cssSaturate = (1 + glow * 0.05).toFixed(3);

  return {
    bypassProcessing: false,
    layers,
    blurIntensity: 0,
    blurTint: 'light',
    cssFilterFallback: `brightness(${cssBrightness}) contrast(${cssContrast}) saturate(${cssSaturate})`,
    shader: {
      enabled: true,
      edgeSharpness: prefs.naturalSkin ? 0.88 : 0.72,
      skinMaskStrength: prefs.naturalSkin ? 0.92 : 0.75,
      softness: Math.round(softness * 1000) / 1000,
      glow: Math.round(glow * 1000) / 1000,
      brightnessLift: Math.round(brightness * 1000) / 1000,
    },
  };
}

/** Convenience helper returning only the translucent layers. */
export function computePreviewLayers(prefs: VideoFilterPrefs, lowPower: boolean): PreviewLayer[] {
  return computeBeautyOverlay(prefs, lowPower).layers;
}

export function describeFilterIntensity(value: number): string {
  return `${Math.round(clamp01(value) * 100)}%`;
}
