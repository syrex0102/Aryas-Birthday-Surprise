// Video-call Beauty Mode filter model. Pure data so Node can test it.
// These looks are stylistic inspirations only. No official ZEISS or Leica
// partnership, certification, logos or proprietary optics are claimed.

export interface VideoFilterDef {
  id: string;
  name: string;
  family: 'camera' | 'zeiss-inspired' | 'leica-inspired' | 'beauty';
  tagline: string;
  /** Colour tint layered over the live local preview. */
  tintColor: string;
  /** Max tint opacity at full filter strength. */
  tintOpacity: number;
  /** Soft highlight wash for glow / skin tone looks. */
  glowColor: string;
  glowOpacity: number;
  /** Extra darkening layer for contrast looks. */
  contrastOpacity: number;
  /** True for monochrome-inspired looks. */
  mono: boolean;
  /** Optional soft blur strength for beauty-style looks. 0..1 */
  blurIntensity?: number;
}

export const VIDEO_FILTERS: VideoFilterDef[] = [
  {
    id: 'original',
    name: 'Original Camera',
    family: 'camera',
    tagline: 'No filter',
    tintColor: '#FFFFFF',
    tintOpacity: 0,
    glowColor: '#FFFFFF',
    glowOpacity: 0,
    contrastOpacity: 0,
    mono: false,
  },
  {
    id: 'zeiss-natural',
    name: 'ZEISS Natural Portrait-inspired',
    family: 'zeiss-inspired',
    tagline: 'True-to-life skin tones',
    tintColor: '#F4E6D4',
    tintOpacity: 0.16,
    glowColor: '#FFF6EA',
    glowOpacity: 0.08,
    contrastOpacity: 0.02,
    mono: false,
  },
  {
    id: 'zeiss-cinematic',
    name: 'ZEISS Cinematic-inspired',
    family: 'zeiss-inspired',
    tagline: 'Deep contrast, muted palette',
    tintColor: '#3B4A6B',
    tintOpacity: 0.28,
    glowColor: '#DCE6FF',
    glowOpacity: 0.05,
    contrastOpacity: 0.16,
    mono: false,
  },
  {
    id: 'zeiss-soft-contrast',
    name: 'ZEISS Soft Contrast-inspired',
    family: 'zeiss-inspired',
    tagline: 'Gentle highlights',
    tintColor: '#E8DFD6',
    tintOpacity: 0.20,
    glowColor: '#FFFFFF',
    glowOpacity: 0.10,
    contrastOpacity: 0,
    mono: false,
  },
  {
    id: 'zeiss-portrait-glow',
    name: 'ZEISS Portrait Glow-inspired',
    family: 'zeiss-inspired',
    tagline: 'Warm portrait light',
    tintColor: '#FFE0C2',
    tintOpacity: 0.24,
    glowColor: '#FFF1DE',
    glowOpacity: 0.16,
    contrastOpacity: 0,
    mono: false,
    blurIntensity: 0.12,
  },
  {
    id: 'leica-natural',
    name: 'Leica Natural-inspired',
    family: 'leica-inspired',
    tagline: 'Balanced warm colour',
    tintColor: '#F2D9C2',
    tintOpacity: 0.18,
    glowColor: '#FFF4E6',
    glowOpacity: 0.06,
    contrastOpacity: 0.04,
    mono: false,
  },
  {
    id: 'leica-classic',
    name: 'Leica Classic-inspired',
    family: 'leica-inspired',
    tagline: 'Rich contrast, soft shadows',
    tintColor: '#6B4B38',
    tintOpacity: 0.22,
    glowColor: '#F5E6D3',
    glowOpacity: 0.06,
    contrastOpacity: 0.12,
    mono: false,
  },
  {
    id: 'leica-warm',
    name: 'Leica Warm Tone-inspired',
    family: 'leica-inspired',
    tagline: 'Golden warm cast',
    tintColor: '#E8A45C',
    tintOpacity: 0.24,
    glowColor: '#FFE2B8',
    glowOpacity: 0.10,
    contrastOpacity: 0.03,
    mono: false,
  },
  {
    id: 'leica-mono',
    name: 'Leica Monochrome-inspired',
    family: 'leica-inspired',
    tagline: 'Classic black and white mood',
    tintColor: '#8A8A8A',
    tintOpacity: 0.34,
    glowColor: '#FFFFFF',
    glowOpacity: 0.04,
    contrastOpacity: 0.18,
    mono: true,
  },
  {
    id: 'soft-romantic',
    name: 'Soft Romantic',
    family: 'beauty',
    tagline: 'Blush glow for date nights',
    tintColor: '#FF9EC4',
    tintOpacity: 0.22,
    glowColor: '#FFE4EF',
    glowOpacity: 0.18,
    contrastOpacity: 0,
    mono: false,
    blurIntensity: 0.18,
  },
  {
    id: 'warm-sunset',
    name: 'Warm Sunset',
    family: 'beauty',
    tagline: 'Orange hour light',
    tintColor: '#FF8A4C',
    tintOpacity: 0.26,
    glowColor: '#FFD7A8',
    glowOpacity: 0.14,
    contrastOpacity: 0.03,
    mono: false,
  },
  {
    id: 'cool-cinema',
    name: 'Cool Cinema',
    family: 'beauty',
    tagline: 'Blue film night look',
    tintColor: '#3F6FA8',
    tintOpacity: 0.28,
    glowColor: '#CFE4FF',
    glowOpacity: 0.06,
    contrastOpacity: 0.10,
    mono: false,
  },
  {
    id: 'natural-skin',
    name: 'Natural Skin',
    family: 'beauty',
    tagline: 'Light touch, real skin',
    tintColor: '#FFD9C2',
    tintOpacity: 0.14,
    glowColor: '#FFF2E8',
    glowOpacity: 0.08,
    contrastOpacity: 0,
    mono: false,
    blurIntensity: 0.10,
  },
  {
    id: 'gentle-beauty',
    name: 'Gentle Beauty',
    family: 'beauty',
    tagline: 'Soft light, no heavy smoothing',
    tintColor: '#FFC7DD',
    tintOpacity: 0.20,
    glowColor: '#FFF0F6',
    glowOpacity: 0.20,
    contrastOpacity: 0,
    mono: false,
    blurIntensity: 0.22,
  },
];

export const DEFAULT_FILTER_ID = 'original';

export interface VideoFilterPrefs {
  filterId: string;
  /** 0..1 filter strength. */
  filterIntensity: number;
  /** 0..1 beauty soft-light strength. */
  beautyIntensity: number;
  /** Reduces tint on warm looks to keep skin tones natural. */
  skinToneProtect: boolean;
}

export const DEFAULT_VIDEO_FILTER_PREFS: VideoFilterPrefs = {
  filterId: DEFAULT_FILTER_ID,
  filterIntensity: 0.7,
  beautyIntensity: 0.4,
  skinToneProtect: true,
};

export function clamp01(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function getVideoFilter(id: string): VideoFilterDef {
  return VIDEO_FILTERS.find((f) => f.id === id) ?? VIDEO_FILTERS[0];
}

export function normalizeVideoFilterPrefs(raw: unknown): VideoFilterPrefs {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const validId = VIDEO_FILTERS.some((f) => f.id === rec.filterId)
    ? (rec.filterId as string)
    : DEFAULT_FILTER_ID;
  return {
    filterId: validId,
    filterIntensity:
      rec.filterIntensity === undefined ? DEFAULT_VIDEO_FILTER_PREFS.filterIntensity : clamp01(rec.filterIntensity),
    beautyIntensity:
      rec.beautyIntensity === undefined ? DEFAULT_VIDEO_FILTER_PREFS.beautyIntensity : clamp01(rec.beautyIntensity),
    skinToneProtect: rec.skinToneProtect !== false,
  };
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

/** Decide if a phone should use the light filter stack (fewer layers, lower opacity). */
export function isLowPowerDevice(info: DeviceClassInfo): boolean {
  if (info.isLowRamDevice) return true;
  if (typeof info.totalMemoryBytes === 'number' && info.totalMemoryBytes > 0 && info.totalMemoryBytes < 3.5 * 1024 ** 3) {
    return true;
  }
  if (typeof info.processorCount === 'number' && info.processorCount > 0 && info.processorCount <= 4) {
    // 4 cores or fewer: use the light stack only when RAM is also modest.
    return typeof info.totalMemoryBytes === 'number' && info.totalMemoryBytes < 6 * 1024 ** 3;
  }
  return false;
}

/**
 * Build the live preview layers for the selected filter. Layers are drawn over
 * the live local camera view and update as soon as a control changes.
 * On low-power phones the stack is reduced to one tint layer with lower opacity.
 */
export function computePreviewLayers(prefs: VideoFilterPrefs, lowPower: boolean): PreviewLayer[] {
  const filter = getVideoFilter(prefs.filterId);
  if (filter.id === 'original') return [];
  const strength = clamp01(prefs.filterIntensity);
  if (strength <= 0) return [];
  const skinFactor = prefs.skinToneProtect ? 0.8 : 1;
  const liteFactor = lowPower ? 0.65 : 1;
  const layers: PreviewLayer[] = [];
  const tintOpacity = Math.min(0.6, filter.tintOpacity * strength * skinFactor * liteFactor);
  if (!filter.mono && tintOpacity > 0) {
    layers.push({ color: filter.tintColor, opacity: tintOpacity });
  }
  if (filter.mono) {
    // Grey tint plus light/dark contrast layers give a monochrome-like mood.
    layers.push({ color: filter.tintColor, opacity: Math.min(0.55, tintOpacity) });
    if (!lowPower) layers.push({ color: '#FFFFFF', opacity: Math.min(0.25, 0.18 * strength) });
  }
  if (!lowPower) {
    const contrast = Math.min(0.3, filter.contrastOpacity * strength);
    if (contrast > 0) layers.push({ color: '#12060C', opacity: contrast });
    const glow = Math.min(0.3, filter.glowOpacity * strength * liteFactor);
    if (glow > 0) layers.push({ color: filter.glowColor, opacity: glow });
    const beauty = clamp01(prefs.beautyIntensity);
    if (beauty > 0.02) {
      // Soft light wash for beauty mode; kept gentle on purpose (no heavy smoothing).
      layers.push({ color: filter.glowColor, opacity: Math.min(0.22, beauty * 0.22) });
    }
  } else if (clamp01(prefs.beautyIntensity) > 0.02) {
    layers.push({ color: filter.glowColor, opacity: Math.min(0.14, clamp01(prefs.beautyIntensity) * 0.16) });
  }
  return layers;
}

export function describeFilterIntensity(value: number): string {
  return `${Math.round(clamp01(value) * 100)}%`;
}
