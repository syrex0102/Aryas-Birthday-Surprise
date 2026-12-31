/**
 * Pure models and math for Couple Photo Studio:
 * layouts, color filters, crop/rotation transforms, couple frames,
 * backgrounds, templates, and non-destructive export naming.
 */

export type CollageLayoutId =
  | 'single'
  | 'duo-side'
  | 'duo-stack'
  | 'trio-editorial'
  | 'quad-memories';

export type PhotoFilterId =
  | 'original'
  | 'rose-bloom'
  | 'golden-hour'
  | 'champagne'
  | 'lavender-dusk'
  | 'classic-mono';

export type FrameStyleId =
  | 'minimal'
  | 'polaroid'
  | 'gold-foil'
  | 'violet-glass'
  | 'film-strip';

export type BackgroundThemeId =
  | 'midnight'
  | 'blush'
  | 'ivory'
  | 'rose-noir'
  | 'lavender';

export type CropAspectId = 'original' | '1:1' | '4:5' | '16:9';

export interface StudioPhotoSlot {
  uri: string;
  sourceLabel?: string;
  rotationDeg: 0 | 90 | 180 | 270;
  cropAspect: CropAspectId;
  zoom: number;
}

export interface CollageLayoutDef {
  id: CollageLayoutId;
  label: string;
  slotCount: number;
  subtitle: string;
}

export interface PhotoFilterDef {
  id: PhotoFilterId;
  label: string;
  overlayColor: string;
  overlayOpacity: number;
  /** 4x5 row-major Android ColorMatrix float values applied non-destructively on export. */
  colorMatrix: readonly number[];
}

export interface FrameStyleDef {
  id: FrameStyleId;
  label: string;
  borderColor: string;
  borderWidth: number;
  innerRadius: number;
}

export interface BackgroundThemeDef {
  id: BackgroundThemeId;
  label: string;
  hex: string;
  inkHex: string;
}

export interface CoupleTemplateDef {
  id: string;
  label: string;
  layoutId: CollageLayoutId;
  filterId: PhotoFilterId;
  frameId: FrameStyleId;
  backgroundId: BackgroundThemeId;
  captionHint: string;
}

export interface SlotRect {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const COLLAGE_LAYOUTS: ReadonlyArray<CollageLayoutDef> = [
  { id: 'single', label: 'Solo Portrait', slotCount: 1, subtitle: 'Full showcase frame' },
  { id: 'duo-side', label: 'Side by Side', slotCount: 2, subtitle: 'Two paired halves' },
  { id: 'duo-stack', label: 'Two Chapters', slotCount: 2, subtitle: 'Top & bottom stack' },
  { id: 'trio-editorial', label: 'Trio Story', slotCount: 3, subtitle: 'Hero + two accents' },
  { id: 'quad-memories', label: 'Quad Quilt', slotCount: 4, subtitle: 'Four favorite snapshots' },
];

export const PHOTO_FILTERS: ReadonlyArray<PhotoFilterDef> = [
  {
    id: 'original',
    label: 'Natural',
    overlayColor: 'transparent',
    overlayOpacity: 0,
    colorMatrix: [
      1, 0, 0, 0, 0,
      0, 1, 0, 0, 0,
      0, 0, 1, 0, 0,
      0, 0, 0, 1, 0,
    ],
  },
  {
    id: 'rose-bloom',
    label: 'Rose Bloom',
    overlayColor: '#F472B6',
    overlayOpacity: 0.14,
    colorMatrix: [
      1.08, 0.04, 0, 0, 10,
      0, 0.96, 0.02, 0, 4,
      0.04, 0, 1.02, 0, 6,
      0, 0, 0, 1, 0,
    ],
  },
  {
    id: 'golden-hour',
    label: 'Golden Hour',
    overlayColor: '#F59E0B',
    overlayOpacity: 0.15,
    colorMatrix: [
      1.12, 0.06, 0, 0, 12,
      0.04, 1.03, 0, 0, 6,
      0, 0, 0.88, 0, -4,
      0, 0, 0, 1, 0,
    ],
  },
  {
    id: 'champagne',
    label: 'Champagne',
    overlayColor: '#FDE68A',
    overlayOpacity: 0.12,
    colorMatrix: [
      1.06, 0.05, 0.02, 0, 12,
      0.03, 1.04, 0.02, 0, 10,
      0, 0.02, 0.95, 0, 4,
      0, 0, 0, 1, 0,
    ],
  },
  {
    id: 'lavender-dusk',
    label: 'Lavender Dusk',
    overlayColor: '#A855F7',
    overlayOpacity: 0.16,
    colorMatrix: [
      0.98, 0, 0.08, 0, 6,
      0, 0.94, 0.06, 0, 2,
      0.06, 0.04, 1.12, 0, 12,
      0, 0, 0, 1, 0,
    ],
  },
  {
    id: 'classic-mono',
    label: 'Noir Kiss',
    overlayColor: '#1E1B4B',
    overlayOpacity: 0.08,
    colorMatrix: [
      0.32, 0.59, 0.11, 0, 4,
      0.32, 0.59, 0.11, 0, 4,
      0.32, 0.59, 0.11, 0, 8,
      0, 0, 0, 1, 0,
    ],
  },
];

export const FRAME_STYLES: ReadonlyArray<FrameStyleDef> = [
  { id: 'minimal', label: 'Clean Edge', borderColor: '#FFFFFF24', borderWidth: 1, innerRadius: 12 },
  { id: 'polaroid', label: 'Polaroid', borderColor: '#FFFDF7', borderWidth: 8, innerRadius: 6 },
  { id: 'gold-foil', label: 'Gold Foil', borderColor: '#F5D28A', borderWidth: 4, innerRadius: 12 },
  { id: 'violet-glass', label: 'Royal Violet', borderColor: '#C084FC', borderWidth: 3, innerRadius: 16 },
  { id: 'film-strip', label: 'Cinema Strip', borderColor: '#18181B', borderWidth: 7, innerRadius: 4 },
];

export const STUDIO_BACKGROUNDS: ReadonlyArray<BackgroundThemeDef> = [
  { id: 'midnight', label: 'Midnight Velvet', hex: '#140524', inkHex: '#F9F5FF' },
  { id: 'blush', label: 'Rose Silk', hex: '#38102B', inkHex: '#FFF1F7' },
  { id: 'ivory', label: 'Warm Cream', hex: '#FAF3E8', inkHex: '#2C1824' },
  { id: 'rose-noir', label: 'Rose Noir', hex: '#1E0819', inkHex: '#FCE7F3' },
  { id: 'lavender', label: 'Soft Lilac', hex: '#281147', inkHex: '#F3E8FF' },
];

export const COUPLE_TEMPLATES: ReadonlyArray<CoupleTemplateDef> = [
  {
    id: 'tpl-date-polaroid',
    label: 'Date Night Polaroid',
    layoutId: 'single',
    filterId: 'champagne',
    frameId: 'polaroid',
    backgroundId: 'ivory',
    captionHint: 'Our favorite frame together',
  },
  {
    id: 'tpl-two-halves',
    label: 'Our Two Halves',
    layoutId: 'duo-side',
    filterId: 'rose-bloom',
    frameId: 'gold-foil',
    backgroundId: 'midnight',
    captionHint: 'Side by side, always',
  },
  {
    id: 'tpl-trio-story',
    label: 'Romantic Story',
    layoutId: 'trio-editorial',
    filterId: 'lavender-dusk',
    frameId: 'violet-glass',
    backgroundId: 'lavender',
    captionHint: 'Three beats of one evening',
  },
  {
    id: 'tpl-four-seasons',
    label: 'Four Chapters',
    layoutId: 'quad-memories',
    filterId: 'golden-hour',
    frameId: 'film-strip',
    backgroundId: 'rose-noir',
    captionHint: 'Collected snapshots',
  },
];

export function nextRotationQuarterTurn(deg: 0 | 90 | 180 | 270): 0 | 90 | 180 | 270 {
  if (deg === 0) return 90;
  if (deg === 90) return 180;
  if (deg === 180) return 270;
  return 0;
}

export function clampStudioZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(1, Math.min(2.4, Math.round(zoom * 100) / 100));
}

export function computeCollageSlotRects(
  layoutId: CollageLayoutId,
  canvasWidth: number,
  canvasHeight: number,
  padding = 16,
  gap = 10,
): SlotRect[] {
  const innerW = Math.max(40, canvasWidth - padding * 2);
  const innerH = Math.max(40, canvasHeight - padding * 2);

  if (layoutId === 'single') {
    return [{ index: 0, x: padding, y: padding, width: innerW, height: innerH }];
  }
  if (layoutId === 'duo-side') {
    const colW = (innerW - gap) / 2;
    return [
      { index: 0, x: padding, y: padding, width: colW, height: innerH },
      { index: 1, x: padding + colW + gap, y: padding, width: colW, height: innerH },
    ];
  }
  if (layoutId === 'duo-stack') {
    const rowH = (innerH - gap) / 2;
    return [
      { index: 0, x: padding, y: padding, width: innerW, height: rowH },
      { index: 1, x: padding, y: padding + rowH + gap, width: innerW, height: rowH },
    ];
  }
  if (layoutId === 'trio-editorial') {
    const topH = Math.round((innerH - gap) * 0.56);
    const botH = innerH - gap - topH;
    const halfW = (innerW - gap) / 2;
    return [
      { index: 0, x: padding, y: padding, width: innerW, height: topH },
      { index: 1, x: padding, y: padding + topH + gap, width: halfW, height: botH },
      { index: 2, x: padding + halfW + gap, y: padding + topH + gap, width: halfW, height: botH },
    ];
  }
  // quad-memories
  const cellW = (innerW - gap) / 2;
  const cellH = (innerH - gap) / 2;
  return [
    { index: 0, x: padding, y: padding, width: cellW, height: cellH },
    { index: 1, x: padding + cellW + gap, y: padding, width: cellW, height: cellH },
    { index: 2, x: padding, y: padding + cellH + gap, width: cellW, height: cellH },
    { index: 3, x: padding + cellW + gap, y: padding + cellH + gap, width: cellW, height: cellH },
  ];
}

/**
 * Generates a unique non-destructive export filename so source photos are NEVER overwritten.
 */
export function buildStudioExportFileName(templateOrLabel: string, nowMs = Date.now()): string {
  const safeSlug = templateOrLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'arya-studio';
  const d = new Date(nowMs);
  const stamp = [
    d.getUTCFullYear(),
    String(d.getUTCMonth() + 1).padStart(2, '0'),
    String(d.getUTCDate()).padStart(2, '0'),
    '-',
    String(d.getUTCHours()).padStart(2, '0'),
    String(d.getUTCMinutes()).padStart(2, '0'),
    String(d.getUTCSeconds()).padStart(2, '0'),
  ].join('');
  return `${safeSlug}-${stamp}.jpg`;
}
