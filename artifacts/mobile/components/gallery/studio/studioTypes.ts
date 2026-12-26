export type BrushStyle =
  | 'pencil'
  | 'fineliner'
  | 'ink'
  | 'watercolor'
  | 'oil'
  | 'charcoal'
  | 'marker'
  | 'highlighter'
  | 'airbrush'
  | 'neon'
  | 'textured'
  | 'eraser'
  // Legacy aliases retained so existing saved drawings remain 100% compatible
  | 'pen'
  | 'brush'
  | 'spray';

export type DrawShapeKind = 'line' | 'circle' | 'rect' | 'heart' | 'star' | 'arrow';
export type SymmetryMode = 'none' | 'horizontal' | 'vertical' | 'quad';
export type StudioToolMode =
  | BrushStyle
  | DrawShapeKind
  | 'fill'
  | 'sticker'
  | 'text'
  | 'select'
  | 'eyedropper'
  | 'hand';

export interface PaintPoint {
  x: number;
  y: number;
  force?: number;
  t?: number;
}

export interface StudioGradientSpec {
  enabled: boolean;
  startColor: string;
  endColor: string;
  angleDeg: number;
}

export interface PaintStrokeItem {
  id: string;
  kind: 'stroke';
  style: BrushStyle;
  d: string;
  points?: PaintPoint[];
  color: string;
  gradient?: StudioGradientSpec;
  width: number;
  opacity: number;
  smoothing?: number;
  spacing?: number;
  textureIntensity?: number;
  sprayDots?: Array<{ cx: number; cy: number; r: number }>;
  translateX?: number;
  translateY?: number;
  rotationDeg?: number;
  scale?: number;
  flipX?: boolean;
  flipY?: boolean;
}

export interface PaintShapeItem {
  id: string;
  kind: 'shape';
  shape: DrawShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  gradient?: StudioGradientSpec;
  width: number;
  opacity: number;
  filled?: boolean;
  rotationDeg?: number;
  scale?: number;
  flipX?: boolean;
  flipY?: boolean;
}

export interface PaintStickerItem {
  id: string;
  glyph: string;
  x: number;
  y: number;
  size?: number;
  color?: string;
  rotationDeg?: number;
  customSvgPaths?: Array<{ d: string; color: string; width: number; opacity?: number }>;
}

export interface PaintTextItem {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  fontFamily?: 'serif' | 'sans' | 'mono';
  align?: 'start' | 'middle' | 'end';
  rotationDeg?: number;
}

export interface StudioLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  strokes: PaintStrokeItem[];
  shapes: PaintShapeItem[];
  stickers: PaintStickerItem[];
  textItems?: PaintTextItem[];
}

export interface StudioBrushSettings {
  size: number;
  opacity: number;
  smoothing: number;
  spacing: number;
  textureIntensity: number;
  pressureSensitive: boolean;
}

export interface StudioGuideSettings {
  symmetry: SymmetryMode;
  gridEnabled: boolean;
  gridKind: 'dots' | 'grid' | 'lined';
  gridSize: number;
  gridOpacity: number;
  snapToGrid: boolean;
  lineSnap: boolean;
  shapeSnap: boolean;
  rulerEnabled: boolean;
  rulerAngleDeg: number;
  rulerPositionYRatio: number;
}

export interface StudioReferenceImage {
  uri: string;
  mode: 'overlay' | 'side-by-side';
  visible: boolean;
  opacity: number;
  x: number;
  y: number;
  scale: number;
}

export interface StudioVersionSnapshot {
  id: string;
  label: string;
  savedAtIso: string;
  layers: StudioLayer[];
  canvasBg: string;
}

export interface StudioTimelapseEvent {
  id: string;
  atMs: number;
  layerId: string;
  layerName: string;
  op: 'stroke' | 'shape' | 'sticker' | 'text';
  payload: PaintStrokeItem | PaintShapeItem | PaintStickerItem | PaintTextItem;
}

export type CanvasPresetId = 'square' | 'portrait' | 'landscape' | 'wallpaper' | 'card' | 'custom';

export interface CanvasPresetDef {
  id: CanvasPresetId;
  label: string;
  width: number;
  height: number;
}

export const CANVAS_PRESETS: readonly CanvasPresetDef[] = [
  { id: 'square', label: 'Square 1:1', width: 1024, height: 1024 },
  { id: 'portrait', label: 'Portrait 4:5', width: 1080, height: 1350 },
  { id: 'landscape', label: 'Landscape 5:4', width: 1350, height: 1080 },
  { id: 'wallpaper', label: 'Wallpaper 9:16', width: 1080, height: 1920 },
  { id: 'card', label: 'Card 3:4', width: 960, height: 1280 },
];

export interface CustomColorPalette {
  id: string;
  name: string;
  colors: string[];
}

export interface CustomStickerItem {
  id: string;
  name: string;
  viewBoxSize: number;
  paths: Array<{ d: string; color: string; width: number; opacity?: number }>;
  createdAtIso: string;
}

export interface CustomStickerCollection {
  id: string;
  name: string;
  items: CustomStickerItem[];
}

export type StudioTemplateId =
  | 'blank'
  | 'birthday-card'
  | 'greeting-card'
  | 'love-letter'
  | 'lined-notebook'
  | 'minimal-poster';

export interface PaintDocumentData {
  version?: number;
  canvasBg?: string;
  transparentBg?: boolean;
  bgGradient?: StudioGradientSpec;
  showGrid?: boolean;
  canvasWidth?: number;
  canvasHeight?: number;
  presetId?: CanvasPresetId;
  layers?: StudioLayer[];
  activeLayerId?: string;
  guides?: Partial<StudioGuideSettings>;
  referenceImage?: StudioReferenceImage | null;
  timelapse?: StudioTimelapseEvent[];
  versions?: StudioVersionSnapshot[];
  /** Legacy / flattened fields maintained cleanly so Diary & gallery previews always stay compatible */
  strokes: Array<
    | PaintStrokeItem
    | {
        d: string;
        color: string;
        width?: number;
        opacity?: number;
        style?: BrushStyle;
        sprayDots?: Array<{ cx: number; cy: number; r: number }>;
      }
  >;
  shapes?: PaintShapeItem[];
  stickers: PaintStickerItem[];
  textItems?: PaintTextItem[];
}

export const PAINT_COLORS = [
  '#FF5AA8', // Rose Pink
  '#F5D28A', // Warm Gold
  '#FB7185', // Coral Pink
  '#F97316', // Sunset Orange
  '#FACC15', // Sun Yellow
  '#4ADE80', // Emerald Mint
  '#2DD4BF', // Teal Aqua
  '#38BDF8', // Sky Blue
  '#60A5FA', // Indigo Blue
  '#A78BFA', // Soft Violet
  '#E879F9', // Neon Orchid
  '#FFFFFF', // Pure White
  '#94A3B8', // Cool Silver
  '#111827', // Ink Black
] as const;

export const CANVAS_BACKGROUNDS: ReadonlyArray<{ id: string; label: string; bg: string; gridColor: string }> = [
  { id: 'midnight', label: 'Plum', bg: '#120521', gridColor: 'rgba(245,210,138,0.14)' },
  { id: 'obsidian', label: 'Black', bg: '#07070C', gridColor: 'rgba(255,255,255,0.12)' },
  { id: 'slate', label: 'Night', bg: '#0F172A', gridColor: 'rgba(148,163,184,0.16)' },
  { id: 'ivory', label: 'Ivory', bg: '#FFFDF7', gridColor: 'rgba(120,80,40,0.14)' },
  { id: 'blush', label: 'Blush', bg: '#FFF1F7', gridColor: 'rgba(190,24,93,0.12)' },
  { id: 'sky', label: 'Mist', bg: '#EFF6FF', gridColor: 'rgba(37,99,235,0.12)' },
  { id: 'transparent', label: 'Clear', bg: 'transparent', gridColor: 'rgba(255,255,255,0.16)' },
];

export const STUDIO_BRUSH_DEFINITIONS: ReadonlyArray<{
  id: BrushStyle;
  label: string;
  desc: string;
  defaultSize: number;
  defaultOpacity: number;
  defaultSmoothing: number;
  defaultTexture: number;
}> = [
  { id: 'pencil', label: 'Pencil', desc: 'Crisp textured graphite', defaultSize: 3, defaultOpacity: 0.9, defaultSmoothing: 0.4, defaultTexture: 0.5 },
  { id: 'fineliner', label: 'Fine Liner', desc: 'Precise crisp ink line', defaultSize: 2.5, defaultOpacity: 1, defaultSmoothing: 0.55, defaultTexture: 0 },
  { id: 'ink', label: 'Ink Pen', desc: 'Smooth calligraphy flow', defaultSize: 6, defaultOpacity: 1, defaultSmoothing: 0.7, defaultTexture: 0.1 },
  { id: 'watercolor', label: 'Watercolour', desc: 'Soft washed layered bleed', defaultSize: 18, defaultOpacity: 0.42, defaultSmoothing: 0.75, defaultTexture: 0.35 },
  { id: 'oil', label: 'Oil Paint', desc: 'Rich impasto layered stroke', defaultSize: 16, defaultOpacity: 0.94, defaultSmoothing: 0.5, defaultTexture: 0.65 },
  { id: 'charcoal', label: 'Charcoal', desc: 'Dry granular charcoal grain', defaultSize: 12, defaultOpacity: 0.85, defaultSmoothing: 0.35, defaultTexture: 0.85 },
  { id: 'marker', label: 'Marker', desc: 'Broad chisel coverage', defaultSize: 14, defaultOpacity: 0.82, defaultSmoothing: 0.6, defaultTexture: 0.1 },
  { id: 'highlighter', label: 'Highlighter', desc: 'Translucent glowing tint', defaultSize: 20, defaultOpacity: 0.38, defaultSmoothing: 0.65, defaultTexture: 0 },
  { id: 'airbrush', label: 'Airbrush', desc: 'Soft mist particle spray', defaultSize: 18, defaultOpacity: 0.72, defaultSmoothing: 0.5, defaultTexture: 0.75 },
  { id: 'neon', label: 'Neon Glow', desc: 'Vibrant multi-halo tube', defaultSize: 8, defaultOpacity: 1, defaultSmoothing: 0.6, defaultTexture: 0 },
  { id: 'textured', label: 'Textured', desc: 'Bristle hatch strokes', defaultSize: 14, defaultOpacity: 0.88, defaultSmoothing: 0.5, defaultTexture: 0.9 },
  { id: 'eraser', label: 'Eraser', desc: 'Cleanly erases artwork', defaultSize: 18, defaultOpacity: 1, defaultSmoothing: 0.45, defaultTexture: 0 },
];
