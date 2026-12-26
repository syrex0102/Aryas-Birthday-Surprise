import type {
  BrushStyle,
  CanvasPresetId,
  PaintDocumentData,
  PaintPoint,
  PaintShapeItem,
  PaintStickerItem,
  PaintStrokeItem,
  PaintTextItem,
  StudioGuideSettings,
  StudioLayer,
  StudioTemplateId,
  StudioTimelapseEvent,
  SymmetryMode,
} from './studioTypes';

export const MIN_CANVAS_PX = 256;
export const MAX_CANVAS_PX = 2048;

export const DEFAULT_GUIDE_SETTINGS: StudioGuideSettings = {
  symmetry: 'none',
  gridEnabled: false,
  gridKind: 'dots',
  gridSize: 28,
  gridOpacity: 0.25,
  snapToGrid: false,
  lineSnap: false,
  shapeSnap: false,
  rulerEnabled: false,
  rulerAngleDeg: 0,
  rulerPositionYRatio: 0.5,
};

export function makeStudioId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function clampCanvasDimension(px: number, fallback = 1024): number {
  if (!Number.isFinite(px)) return fallback;
  return Math.max(MIN_CANVAS_PX, Math.min(MAX_CANVAS_PX, Math.round(px)));
}

export function normalizeLegacyBrush(style?: BrushStyle): BrushStyle {
  if (style === 'pen') return 'fineliner';
  if (style === 'brush') return 'ink';
  if (style === 'spray') return 'airbrush';
  return style ?? 'ink';
}

export function createEmptyLayer(name = 'Layer 1', id?: string): StudioLayer {
  return {
    id: id ?? makeStudioId('layer'),
    name,
    visible: true,
    locked: false,
    opacity: 1,
    strokes: [],
    shapes: [],
    stickers: [],
    textItems: [],
  };
}

/**
 * Losslessly normalizes v1 `{ strokes, shapes, stickers }` documents and v2 multi-layer
 * documents into a single canonical structure without discarding any user strokes.
 */
export function normalizePaintDocument(raw?: PaintDocumentData | null): PaintDocumentData {
  // Preserve legacy 900x1120 aspect for older artwork without explicit dimensions,
  // while defaulting fresh Diary canvases to wide 1280x720 landscape.
  const hasLegacyContent = Boolean(
    raw &&
      !raw.canvasWidth &&
      !raw.canvasHeight &&
      ((Array.isArray(raw.strokes) && raw.strokes.length > 0) ||
        (Array.isArray(raw.layers) && raw.layers.length > 0)),
  );
  const defaultW = hasLegacyContent ? 900 : 1280;
  const defaultH = hasLegacyContent ? 1120 : 720;
  const canvasWidth = clampCanvasDimension(raw?.canvasWidth ?? defaultW, defaultW);
  const canvasHeight = clampCanvasDimension(raw?.canvasHeight ?? defaultH, defaultH);
  const canvasBg = raw?.transparentBg ? 'transparent' : raw?.canvasBg || '#120521';
  const legacyStrokes: PaintStrokeItem[] = (raw?.strokes ?? []).map((s, idx) => ({
    id: (s as PaintStrokeItem).id || `mig-st-${idx}`,
    kind: 'stroke',
    style: normalizeLegacyBrush(s.style),
    d: typeof s.d === 'string' ? s.d : '',
    points: (s as PaintStrokeItem).points,
    color: s.color || '#FF5AA8',
    gradient: (s as PaintStrokeItem).gradient,
    width: typeof s.width === 'number' && Number.isFinite(s.width) ? s.width : 4,
    opacity: typeof s.opacity === 'number' && Number.isFinite(s.opacity) ? s.opacity : 1,
    sprayDots: s.sprayDots,
  }));
  const legacyShapes: PaintShapeItem[] = Array.isArray(raw?.shapes) ? raw!.shapes : [];
  const legacyStickers: PaintStickerItem[] = Array.isArray(raw?.stickers) ? raw!.stickers : [];
  const legacyTexts: PaintTextItem[] = Array.isArray(raw?.textItems) ? raw!.textItems : [];

  let layers: StudioLayer[];
  if (Array.isArray(raw?.layers) && raw!.layers.length > 0) {
    layers = raw!.layers.map((lay, i) => ({
      id: lay.id || `layer-${i + 1}`,
      name: lay.name?.trim() || `Layer ${i + 1}`,
      visible: lay.visible !== false,
      locked: Boolean(lay.locked),
      opacity: typeof lay.opacity === 'number' ? Math.min(1, Math.max(0.05, lay.opacity)) : 1,
      strokes: Array.isArray(lay.strokes)
        ? lay.strokes.map((s, si) => ({
            ...s,
            id: s.id || `st-${i}-${si}`,
            kind: 'stroke',
            style: normalizeLegacyBrush(s.style),
          }))
        : [],
      shapes: Array.isArray(lay.shapes) ? lay.shapes : [],
      stickers: Array.isArray(lay.stickers) ? lay.stickers : [],
      textItems: Array.isArray(lay.textItems) ? lay.textItems : [],
    }));
  } else {
    layers = [
      {
        id: 'layer-base',
        name: 'Layer 1',
        visible: true,
        locked: false,
        opacity: 1,
        strokes: legacyStrokes,
        shapes: legacyShapes,
        stickers: legacyStickers,
        textItems: legacyTexts,
      },
    ];
  }

  const activeLayerId =
    raw?.activeLayerId && layers.some((l) => l.id === raw.activeLayerId)
      ? raw.activeLayerId
      : layers[layers.length - 1].id;

  const guides: StudioGuideSettings = {
    ...DEFAULT_GUIDE_SETTINGS,
    ...(raw?.guides ?? {}),
    gridEnabled: raw?.guides?.gridEnabled ?? Boolean(raw?.showGrid),
  };

  return flattenDocView({
    version: 2,
    canvasBg,
    transparentBg: Boolean(raw?.transparentBg || canvasBg === 'transparent'),
    bgGradient: raw?.bgGradient,
    showGrid: guides.gridEnabled,
    canvasWidth,
    canvasHeight,
    presetId: raw?.presetId ?? ('portrait' as CanvasPresetId),
    layers,
    activeLayerId,
    guides,
    referenceImage: raw?.referenceImage ?? null,
    timelapse: Array.isArray(raw?.timelapse) ? raw!.timelapse : [],
    versions: Array.isArray(raw?.versions) ? raw!.versions : [],
    strokes: [],
    shapes: [],
    stickers: [],
    textItems: [],
  });
}

/** Synchronizes top-level convenience arrays with visible layers so legacy thumbnails stay accurate. */
export function flattenDocView(doc: PaintDocumentData): PaintDocumentData {
  const layers = doc.layers ?? [];
  const strokes: PaintStrokeItem[] = [];
  const shapes: PaintShapeItem[] = [];
  const stickers: PaintStickerItem[] = [];
  const textItems: PaintTextItem[] = [];
  for (const lay of layers) {
    if (!lay.visible) continue;
    const layerOp = typeof lay.opacity === 'number' ? lay.opacity : 1;
    for (const s of lay.strokes) {
      strokes.push({ ...s, opacity: Math.min(1, (s.opacity ?? 1) * layerOp) });
    }
    for (const sh of lay.shapes) {
      shapes.push({ ...sh, opacity: Math.min(1, (sh.opacity ?? 1) * layerOp) });
    }
    for (const stk of lay.stickers) {
      stickers.push(stk);
    }
    for (const txt of lay.textItems ?? []) {
      textItems.push(txt);
    }
  }
  return {
    ...doc,
    version: 2,
    showGrid: doc.guides?.gridEnabled ?? doc.showGrid,
    strokes,
    shapes,
    stickers,
    textItems,
  };
}

// =========================================================================
// LAYER ENGINE
// =========================================================================

export function addStudioLayer(doc: PaintDocumentData, name?: string): PaintDocumentData {
  const layers = [...(doc.layers ?? [])];
  const created = createEmptyLayer(name?.trim() || `Layer ${layers.length + 1}`);
  const activeIdx = layers.findIndex((l) => l.id === doc.activeLayerId);
  const insertIdx = activeIdx >= 0 ? activeIdx + 1 : layers.length;
  layers.splice(insertIdx, 0, created);
  return flattenDocView({ ...doc, layers, activeLayerId: created.id });
}

export function duplicateStudioLayer(doc: PaintDocumentData, layerId: string): PaintDocumentData {
  const layers = [...(doc.layers ?? [])];
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) return doc;
  const src = layers[idx];
  const copy: StudioLayer = {
    ...src,
    id: makeStudioId('layer'),
    name: `${src.name} Copy`,
    strokes: src.strokes.map((s) => ({ ...s, id: makeStudioId('st') })),
    shapes: src.shapes.map((sh) => ({ ...sh, id: makeStudioId('sh') })),
    stickers: src.stickers.map((stk) => ({ ...stk, id: makeStudioId('stk') })),
    textItems: (src.textItems ?? []).map((t) => ({ ...t, id: makeStudioId('txt') })),
  };
  layers.splice(idx + 1, 0, copy);
  return flattenDocView({ ...doc, layers, activeLayerId: copy.id });
}

export function deleteStudioLayer(doc: PaintDocumentData, layerId: string): PaintDocumentData {
  const layers = doc.layers ?? [];
  if (layers.length <= 1) return doc;
  const next = layers.filter((l) => l.id !== layerId);
  const activeLayerId =
    doc.activeLayerId === layerId ? next[Math.max(0, next.length - 1)].id : doc.activeLayerId;
  return flattenDocView({ ...doc, layers: next, activeLayerId });
}

export function renameStudioLayer(doc: PaintDocumentData, layerId: string, name: string): PaintDocumentData {
  const trimmed = name.trim().slice(0, 32);
  if (!trimmed) return doc;
  const layers = (doc.layers ?? []).map((l) => (l.id === layerId ? { ...l, name: trimmed } : l));
  return { ...doc, layers };
}

export function reorderStudioLayer(
  doc: PaintDocumentData,
  fromIdx: number,
  toIdx: number,
): PaintDocumentData {
  const layers = [...(doc.layers ?? [])];
  if (fromIdx < 0 || fromIdx >= layers.length || toIdx < 0 || toIdx >= layers.length || fromIdx === toIdx) {
    return doc;
  }
  const [moved] = layers.splice(fromIdx, 1);
  layers.splice(toIdx, 0, moved);
  return flattenDocView({ ...doc, layers });
}

export function updateStudioLayerFlags(
  doc: PaintDocumentData,
  layerId: string,
  patch: Partial<Pick<StudioLayer, 'visible' | 'locked' | 'opacity'>>,
): PaintDocumentData {
  const layers = (doc.layers ?? []).map((l) => {
    if (l.id !== layerId) return l;
    const opacity =
      typeof patch.opacity === 'number'
        ? Math.min(1, Math.max(0.05, Math.round(patch.opacity * 100) / 100))
        : l.opacity;
    return { ...l, ...patch, opacity };
  });
  return flattenDocView({ ...doc, layers });
}

export function mergeStudioLayerDown(doc: PaintDocumentData, layerId: string): PaintDocumentData {
  const layers = [...(doc.layers ?? [])];
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx <= 0) return doc;
  const top = layers[idx];
  const bottom = layers[idx - 1];
  const merged: StudioLayer = {
    ...bottom,
    strokes: [
      ...bottom.strokes,
      ...top.strokes.map((s) => ({ ...s, opacity: Math.min(1, (s.opacity ?? 1) * top.opacity) })),
    ],
    shapes: [
      ...bottom.shapes,
      ...top.shapes.map((sh) => ({ ...sh, opacity: Math.min(1, (sh.opacity ?? 1) * top.opacity) })),
    ],
    stickers: [...bottom.stickers, ...top.stickers],
    textItems: [...(bottom.textItems ?? []), ...(top.textItems ?? [])],
  };
  layers.splice(idx - 1, 2, merged);
  return flattenDocView({ ...doc, layers, activeLayerId: merged.id });
}

// =========================================================================
// BRUSH ENGINE, SMOOTHING, SNAP, SYMMETRY & COLOR MATH
// =========================================================================

export function smoothPointerPoints(points: PaintPoint[], smoothing = 0.5): PaintPoint[] {
  if (points.length < 3 || smoothing <= 0.05) return points;
  const weight = Math.min(0.45, Math.max(0.05, smoothing * 0.45));
  const out: PaintPoint[] = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    out.push({
      x: cur.x * (1 - weight) + ((prev.x + next.x) * 0.5) * weight,
      y: cur.y * (1 - weight) + ((prev.y + next.y) * 0.5) * weight,
      force: cur.force,
      t: cur.t,
    });
  }
  out.push(points[points.length - 1]);
  return out;
}

export function buildSmoothPath(points: PaintPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M${p.x.toFixed(1)},${p.y.toFixed(1)} L${(p.x + 0.2).toFixed(1)},${(p.y + 0.2).toFixed(1)}`;
  }
  let d = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const cur = points[i];
    const next = points[i + 1];
    const midX = ((cur.x + next.x) * 0.5).toFixed(1);
    const midY = ((cur.y + next.y) * 0.5).toFixed(1);
    d += ` Q${cur.x.toFixed(1)},${cur.y.toFixed(1)} ${midX},${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L${last.x.toFixed(1)},${last.y.toFixed(1)}`;
  return d;
}

export function applyGridSnapPoint(
  pt: PaintPoint,
  enabled: boolean,
  gridSize: number,
): PaintPoint {
  if (!enabled || gridSize < 4) return pt;
  return {
    ...pt,
    x: Math.round(pt.x / gridSize) * gridSize,
    y: Math.round(pt.y / gridSize) * gridSize,
  };
}

export function applyRulerConstraintPoint(
  pt: PaintPoint,
  canvasW: number,
  canvasH: number,
  rulerAngleDeg: number,
  rulerYRatio: number,
): PaintPoint {
  const cx = canvasW * 0.5;
  const cy = canvasH * rulerYRatio;
  const rad = (rulerAngleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const proj = (pt.x - cx) * ux + (pt.y - cy) * uy;
  return {
    ...pt,
    x: cx + proj * ux,
    y: cy + proj * uy,
  };
}

/**
 * Computes pressure-sensitive stroke width modulation combining genuine hardware
 * `force` (where Android touch sensors report it) with pointer velocity fallback.
 */
export function computeBrushStrokeWidth(
  baseWidth: number,
  points: PaintPoint[],
  pressureSensitive: boolean,
): number {
  if (!pressureSensitive || points.length < 2) return baseWidth;
  let forceSum = 0;
  let forceCount = 0;
  for (const p of points) {
    if (typeof p.force === 'number' && p.force > 0 && p.force <= 1.2) {
      forceSum += p.force;
      forceCount += 1;
    }
  }
  if (forceCount > 0) {
    const avgForce = forceSum / forceCount;
    return Math.round(baseWidth * Math.min(1.65, Math.max(0.55, 0.55 + avgForce * 0.9)) * 10) / 10;
  }
  let dist = 0;
  for (let i = 1; i < points.length; i += 1) {
    dist += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  const avgSeg = dist / Math.max(1, points.length - 1);
  const factor = Math.min(1.25, Math.max(0.7, 1.15 - avgSeg * 0.015));
  return Math.round(baseWidth * factor * 10) / 10;
}

/**
 * Generates lush continuous airbrush/charcoal/textured stipple dots by interpolating
 * evenly along every path segment so fast pointer swipes never leave sparse gaps.
 */
export function generateStippleDotsForPoints(
  points: PaintPoint[],
  brush: BrushStyle,
  width: number,
  textureIntensity = 0.6,
  maxDots = 2200,
): Array<{ cx: number; cy: number; r: number }> {
  if (points.length === 0) return [];
  const dots: Array<{ cx: number; cy: number; r: number }> = [];
  const spread = brush === 'airbrush' ? Math.max(8, width * 1.55) : Math.max(6, width * 0.95);
  const segStep = Math.max(3.5, width * 0.34);
  const perSample = brush === 'airbrush' ? 5 : brush === 'charcoal' ? 4 : 3;

  // Build distance-interpolated samples along the polyline
  const samples: PaintPoint[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const dist = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const steps = Math.max(1, Math.min(48, Math.ceil(dist / segStep)));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      samples.push({
        x: prev.x + (cur.x - prev.x) * t,
        y: prev.y + (cur.y - prev.y) * t,
      });
    }
  }

  // Subsample evenly if stroke is ultra-long or preview cap is requested so rendering stays 60fps
  const maxSamples = Math.min(360, Math.max(24, Math.ceil(maxDots / perSample)));
  const stride = samples.length > maxSamples ? samples.length / maxSamples : 1;
  let sampleIdx = 0;
  for (let pos = 0; pos < samples.length; pos += stride) {
    const pt = samples[Math.floor(pos)];
    for (let k = 0; k < perSample; k += 1) {
      const seedA =
        Math.sin((sampleIdx + 1) * 12.9898 + (k + 1) * 78.233 + pt.x * 0.13 + pt.y * 0.09) * 43758.5453;
      const seedB =
        Math.sin((sampleIdx + 3) * 39.346 + (k + 7) * 11.135 + pt.x * 0.05 + pt.y * 0.17) * 24634.6345;
      const fracA = seedA - Math.floor(seedA);
      const fracB = seedB - Math.floor(seedB);
      const angle = fracA * Math.PI * 2;
      // Soft radial bell distribution (pow > 0.5 clusters softly toward stroke core)
      const radialFalloff = Math.pow(fracB, 0.78);
      const dist = radialFalloff * spread * (0.45 + textureIntensity * 0.65);
      const coreFactor = 1 - Math.min(0.75, radialFalloff * 0.75);
      const radius =
        brush === 'airbrush'
          ? 0.9 + coreFactor * Math.max(1.6, width * 0.16)
          : 0.7 + coreFactor * Math.max(1.3, width * 0.15);
      dots.push({
        cx: Number((pt.x + Math.cos(angle) * dist).toFixed(1)),
        cy: Number((pt.y + Math.sin(angle) * dist).toFixed(1)),
        r: Number(radius.toFixed(1)),
      });
    }
    sampleIdx += 1;
  }
  return dots.slice(0, maxDots);
}

/**
 * Uniformly decimates live freehand points to a bounded preview budget while always
 * keeping the start and latest tip point intact so live drawing never lags on long strokes.
 */
export function decimateLivePreviewPoints(points: PaintPoint[], maxPoints = 180): PaintPoint[] {
  if (points.length <= maxPoints || maxPoints < 3) return points;
  const out: PaintPoint[] = [points[0]];
  const innerCount = maxPoints - 2;
  const span = points.length - 2;
  for (let i = 1; i <= innerCount; i += 1) {
    const idx = Math.min(points.length - 2, Math.max(1, Math.round((i / (innerCount + 1)) * span)));
    out.push(points[idx]);
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Generates mirrored point sequences for Horizontal / Vertical / Quad symmetry mode.
 */
export function expandSymmetryPointLists(
  points: PaintPoint[],
  canvasW: number,
  canvasH: number,
  symmetry: SymmetryMode,
): PaintPoint[][] {
  if (symmetry === 'none' || points.length === 0) return [points];
  const out: PaintPoint[][] = [points];
  if (symmetry === 'horizontal' || symmetry === 'quad') {
    out.push(points.map((p) => ({ ...p, x: canvasW - p.x })));
  }
  if (symmetry === 'vertical' || symmetry === 'quad') {
    out.push(points.map((p) => ({ ...p, y: canvasH - p.y })));
  }
  if (symmetry === 'quad') {
    out.push(points.map((p) => ({ ...p, x: canvasW - p.x, y: canvasH - p.y })));
  }
  return out;
}

/**
 * Auto-recognizes freehand line, circle, or rectangle gestures when Shape Snap is ON.
 */
export function trySnapFreehandToShape(
  points: PaintPoint[],
  color: string,
  width: number,
  opacity: number,
): PaintShapeItem | null {
  if (points.length < 5) return null;
  const start = points[0];
  const end = points[points.length - 1];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let totalLen = 0;

  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) totalLen += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
  }

  const direct = Math.hypot(end.x - start.x, end.y - start.y);
  const w = maxX - minX;
  const h = maxY - minY;
  if (totalLen < 24) return null;

  // Nearly straight line
  if (direct >= 24 && totalLen / direct <= 1.12) {
    return {
      id: makeStudioId('sh'),
      kind: 'shape',
      shape: 'line',
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      color,
      width,
      opacity,
    };
  }

  // Closed loop check (start near end) -> circle vs rect
  if (direct <= Math.max(26, Math.max(w, h) * 0.35) && w > 24 && h > 24) {
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const targetR = (w + h) * 0.25;
    let maxDev = 0;
    for (const p of points) {
      const r = Math.hypot(p.x - cx, p.y - cy);
      maxDev += Math.abs(r - targetR);
    }
    const avgDevRatio = maxDev / points.length / Math.max(10, targetR);
    if (avgDevRatio < 0.2 && Math.abs(w - h) <= Math.max(w, h) * 0.35) {
      return {
        id: makeStudioId('sh'),
        kind: 'shape',
        shape: 'circle',
        x1: minX,
        y1: minY,
        x2: maxX,
        y2: maxY,
        color,
        width,
        opacity,
      };
    }
  }
  return null;
}

// =========================================================================
// COLOR CONVERSION & EYEDROPPER
// =========================================================================

export function isValidHexColor(hex: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(hex.trim());
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return { r: 255, g: 90, b: 168 };
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`.toUpperCase();
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h: Math.round(h), s, v: max };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(1, Math.max(0, s));
  const val = Math.min(1, Math.max(0, v));
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hue < 60) [rp, gp, bp] = [c, x, 0];
  else if (hue < 120) [rp, gp, bp] = [x, c, 0];
  else if (hue < 180) [rp, gp, bp] = [0, c, x];
  else if (hue < 240) [rp, gp, bp] = [0, x, c];
  else if (hue < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const { r, g, b } = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

/** Eyedropper picks the topmost visible stroke, shape, text, or canvas background at `(x, y)`. */
export function sampleCanvasColorAtPoint(doc: PaintDocumentData, x: number, y: number): string {
  const layers = doc.layers ?? [];
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    const lay = layers[i];
    if (!lay.visible) continue;
    for (let sIdx = lay.strokes.length - 1; sIdx >= 0; sIdx -= 1) {
      const st = lay.strokes[sIdx];
      if (st.style === 'eraser') continue;
      if (st.points && st.points.some((p) => Math.hypot(p.x - x, p.y - y) <= Math.max(18, st.width * 1.4))) {
        return st.color;
      }
    }
    for (let shIdx = lay.shapes.length - 1; shIdx >= 0; shIdx -= 1) {
      const sh = lay.shapes[shIdx];
      const minX = Math.min(sh.x1, sh.x2) - 12;
      const maxX = Math.max(sh.x1, sh.x2) + 12;
      const minY = Math.min(sh.y1, sh.y2) - 12;
      const maxY = Math.max(sh.y1, sh.y2) + 12;
      if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
        return sh.color;
      }
    }
    for (let tIdx = (lay.textItems ?? []).length - 1; tIdx >= 0; tIdx -= 1) {
      const txt = lay.textItems![tIdx];
      if (Math.hypot(txt.x - x, txt.y - y) <= Math.max(24, txt.fontSize)) {
        return txt.color;
      }
    }
  }
  return doc.canvasBg && doc.canvasBg !== 'transparent' ? doc.canvasBg : '#FFFFFF';
}

// =========================================================================
// SELECTION & OBJECT TRANSFORM
// =========================================================================

export interface SelectedStudioObject {
  layerId: string;
  kind: 'shape' | 'sticker' | 'text' | 'stroke';
  id: string;
}

export function hitTestLayerObject(
  doc: PaintDocumentData,
  layerId: string,
  x: number,
  y: number,
): SelectedStudioObject | null {
  const lay = (doc.layers ?? []).find((l) => l.id === layerId);
  if (!lay || lay.locked || !lay.visible) return null;

  for (let i = (lay.textItems ?? []).length - 1; i >= 0; i -= 1) {
    const t = lay.textItems![i];
    if (Math.hypot(t.x - x, t.y - y) <= Math.max(38, t.fontSize * 1.4)) {
      return { layerId, kind: 'text', id: t.id };
    }
  }
  for (let i = lay.stickers.length - 1; i >= 0; i -= 1) {
    const stk = lay.stickers[i];
    if (Math.hypot(stk.x - x, stk.y - y) <= Math.max(28, (stk.size ?? 32) * 0.7)) {
      return { layerId, kind: 'sticker', id: stk.id };
    }
  }
  for (let i = lay.shapes.length - 1; i >= 0; i -= 1) {
    const sh = lay.shapes[i];
    const minX = Math.min(sh.x1, sh.x2) - 16;
    const maxX = Math.max(sh.x1, sh.x2) + 16;
    const minY = Math.min(sh.y1, sh.y2) - 16;
    const maxY = Math.max(sh.y1, sh.y2) + 16;
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
      return { layerId, kind: 'shape', id: sh.id };
    }
  }
  for (let i = lay.strokes.length - 1; i >= 0; i -= 1) {
    const st = lay.strokes[i];
    if (st.points?.some((p) => Math.hypot(p.x - x, p.y - y) <= Math.max(22, st.width * 1.5))) {
      return { layerId, kind: 'stroke', id: st.id };
    }
  }
  return null;
}

export function transformSelectedObject(
  doc: PaintDocumentData,
  sel: SelectedStudioObject,
  op: {
    dx?: number;
    dy?: number;
    rotateDeltaDeg?: number;
    scaleFactor?: number;
    flipH?: boolean;
    flipV?: boolean;
  },
): PaintDocumentData {
  const dx = op.dx ?? 0;
  const dy = op.dy ?? 0;
  const rot = op.rotateDeltaDeg ?? 0;
  const sf = op.scaleFactor ?? 1;

  const layers = (doc.layers ?? []).map((lay) => {
    if (lay.id !== sel.layerId) return lay;
    if (sel.kind === 'sticker') {
      return {
        ...lay,
        stickers: lay.stickers.map((s) =>
          s.id === sel.id
            ? {
                ...s,
                x: s.x + dx,
                y: s.y + dy,
                size: Math.min(180, Math.max(14, Math.round((s.size ?? 32) * sf))),
                rotationDeg: ((s.rotationDeg ?? 0) + rot) % 360,
              }
            : s,
        ),
      };
    }
    if (sel.kind === 'text') {
      return {
        ...lay,
        textItems: (lay.textItems ?? []).map((t) =>
          t.id === sel.id
            ? {
                ...t,
                x: t.x + dx,
                y: t.y + dy,
                fontSize: Math.min(96, Math.max(12, Math.round(t.fontSize * sf))),
                rotationDeg: ((t.rotationDeg ?? 0) + rot) % 360,
              }
            : t,
        ),
      };
    }
    if (sel.kind === 'shape') {
      return {
        ...lay,
        shapes: lay.shapes.map((sh) => {
          if (sh.id !== sel.id) return sh;
          const cx = (sh.x1 + sh.x2) * 0.5 + dx;
          const cy = (sh.y1 + sh.y2) * 0.5 + dy;
          let hw = ((sh.x2 - sh.x1) * 0.5) * sf;
          let hh = ((sh.y2 - sh.y1) * 0.5) * sf;
          if (op.flipH) hw = -hw;
          if (op.flipV) hh = -hh;
          return {
            ...sh,
            x1: cx - hw,
            y1: cy - hh,
            x2: cx + hw,
            y2: cy + hh,
            rotationDeg: ((sh.rotationDeg ?? 0) + rot) % 360,
          };
        }),
      };
    }
    return {
      ...lay,
      strokes: lay.strokes.map((st) =>
        st.id === sel.id
          ? {
              ...st,
              translateX: (st.translateX ?? 0) + dx,
              translateY: (st.translateY ?? 0) + dy,
              scale: Math.min(4, Math.max(0.25, (st.scale ?? 1) * sf)),
              rotationDeg: ((st.rotationDeg ?? 0) + rot) % 360,
              flipX: op.flipH ? !st.flipX : st.flipX,
              flipY: op.flipV ? !st.flipY : st.flipY,
            }
          : st,
      ),
    };
  });
  return flattenDocView({ ...doc, layers });
}

// =========================================================================
// EDITABLE TEMPLATES LIBRARY & TIMELAPSE
// =========================================================================

export function createDocumentFromTemplate(
  templateId: StudioTemplateId,
  canvasWidth = 900,
  canvasHeight = 1120,
): PaintDocumentData {
  const w = clampCanvasDimension(canvasWidth, 900);
  const h = clampCanvasDimension(canvasHeight, 1120);

  if (templateId === 'blank') {
    return normalizePaintDocument({
      canvasBg: '#120521',
      canvasWidth: w,
      canvasHeight: h,
      strokes: [],
      stickers: [],
    });
  }

  if (templateId === 'birthday-card') {
    return normalizePaintDocument({
      canvasBg: '#1E0836',
      bgGradient: { enabled: true, startColor: '#2A0845', endColor: '#120420', angleDeg: 135 },
      canvasWidth: w,
      canvasHeight: h,
      layers: [
        {
          id: 'tpl-bg',
          name: 'Card Frame',
          visible: true,
          locked: false,
          opacity: 1,
          strokes: [],
          shapes: [
            {
              id: makeStudioId('sh'),
              kind: 'shape',
              shape: 'rect',
              x1: w * 0.08,
              y1: h * 0.08,
              x2: w * 0.92,
              y2: h * 0.92,
              color: '#F5D28A',
              width: 4,
              opacity: 0.85,
              filled: false,
            },
            {
              id: makeStudioId('sh'),
              kind: 'shape',
              shape: 'heart',
              x1: w * 0.34,
              y1: h * 0.25,
              x2: w * 0.66,
              y2: h * 0.48,
              color: '#FF5AA8',
              width: 5,
              opacity: 0.95,
              filled: true,
            },
          ],
          stickers: [
            { id: makeStudioId('stk'), glyph: '✨', x: w * 0.2, y: h * 0.22, size: 42 },
            { id: makeStudioId('stk'), glyph: '✨', x: w * 0.8, y: h * 0.22, size: 42 },
          ],
          textItems: [
            {
              id: makeStudioId('txt'),
              text: 'Happy Birthday, Arya',
              x: w * 0.5,
              y: h * 0.62,
              fontSize: Math.round(w * 0.062),
              color: '#F5D28A',
              fontFamily: 'serif',
              align: 'middle',
            },
          ],
        },
        createEmptyLayer('Your Artwork', 'tpl-art'),
      ],
      strokes: [],
      stickers: [],
    });
  }

  if (templateId === 'greeting-card') {
    return normalizePaintDocument({
      canvasBg: '#FFF1F7',
      canvasWidth: w,
      canvasHeight: h,
      layers: [
        {
          id: 'tpl-card',
          name: 'Floral Frame',
          visible: true,
          locked: false,
          opacity: 1,
          strokes: [],
          shapes: [
            {
              id: makeStudioId('sh'),
              kind: 'shape',
              shape: 'rect',
              x1: w * 0.07,
              y1: h * 0.07,
              x2: w * 0.93,
              y2: h * 0.93,
              color: '#DB2777',
              width: 3,
              opacity: 0.6,
            },
          ],
          stickers: [
            { id: makeStudioId('stk'), glyph: '❀', x: w * 0.16, y: h * 0.16, size: 44 },
            { id: makeStudioId('stk'), glyph: '❀', x: w * 0.84, y: h * 0.84, size: 44 },
          ],
          textItems: [
            {
              id: makeStudioId('txt'),
              text: 'Thinking of You',
              x: w * 0.5,
              y: h * 0.5,
              fontSize: Math.round(w * 0.056),
              color: '#9D174D',
              fontFamily: 'serif',
              align: 'middle',
            },
          ],
        },
        createEmptyLayer('Paint Layer', 'tpl-art'),
      ],
      strokes: [],
      stickers: [],
    });
  }

  if (templateId === 'love-letter' || templateId === 'lined-notebook') {
    const isLetter = templateId === 'love-letter';
    const ruleLines: PaintShapeItem[] = [];
    const step = Math.round(h / 15);
    for (let y = step * 3; y < h - step * 2; y += step) {
      ruleLines.push({
        id: makeStudioId('sh'),
        kind: 'shape',
        shape: 'line',
        x1: w * 0.1,
        y1: y,
        x2: w * 0.9,
        y2: y,
        color: isLetter ? '#D97706' : '#38BDF8',
        width: 2,
        opacity: 0.25,
      });
    }
    return normalizePaintDocument({
      canvasBg: isLetter ? '#FFFDF7' : '#F8FAFC',
      canvasWidth: w,
      canvasHeight: h,
      layers: [
        {
          id: 'tpl-paper',
          name: isLetter ? 'Stationery Lines' : 'Ruled Paper',
          visible: true,
          locked: false,
          opacity: 1,
          strokes: [],
          shapes: ruleLines,
          stickers: isLetter
            ? [{ id: makeStudioId('stk'), glyph: '♥', x: w * 0.84, y: h * 0.14, size: 36 }]
            : [],
          textItems: [
            {
              id: makeStudioId('txt'),
              text: isLetter ? 'My Dearest,' : 'Daily Sketch & Notes',
              x: w * 0.12,
              y: h * 0.15,
              fontSize: Math.round(w * 0.048),
              color: isLetter ? '#92400E' : '#0F172A',
              fontFamily: isLetter ? 'serif' : 'sans',
              align: 'start',
            },
          ],
        },
        createEmptyLayer('Handwriting & Sketch', 'tpl-art'),
      ],
      strokes: [],
      stickers: [],
    });
  }

  // Minimal Poster
  return normalizePaintDocument({
    canvasBg: '#0F172A',
    canvasWidth: w,
    canvasHeight: h,
    layers: [
      {
        id: 'tpl-poster',
        name: 'Poster Frame',
        visible: true,
        locked: false,
        opacity: 1,
        strokes: [],
        shapes: [
          {
            id: makeStudioId('sh'),
            kind: 'shape',
            shape: 'circle',
            x1: w * 0.22,
            y1: h * 0.24,
            x2: w * 0.78,
            y2: h * 0.7,
            color: '#38BDF8',
            width: 5,
            opacity: 0.75,
            filled: true,
          },
        ],
        stickers: [],
        textItems: [
          {
            id: makeStudioId('txt'),
            text: 'PROJECT ARYA',
            x: w * 0.5,
            y: h * 0.82,
            fontSize: Math.round(w * 0.055),
            color: '#F8FAFC',
            fontFamily: 'sans',
            align: 'middle',
          },
        ],
      },
      createEmptyLayer('Poster Art', 'tpl-art'),
    ],
    strokes: [],
    stickers: [],
  });
}

/**
 * Reconstructs a read-only timelapse replay frame up to `eventCount` actions without
 * touching the live document's layer array.
 */
export function buildTimelapseReplayDoc(
  masterDoc: PaintDocumentData,
  events: ReadonlyArray<StudioTimelapseEvent>,
  eventCount: number,
): PaintDocumentData {
  const limit = Math.min(events.length, Math.max(0, Math.floor(eventCount)));
  const layerMap = new Map<string, StudioLayer>();
  const baseLayer: StudioLayer = createEmptyLayer('Replay Layer', 'replay-base');
  layerMap.set('replay-base', baseLayer);

  for (let i = 0; i < limit; i += 1) {
    const ev = events[i];
    let lay = layerMap.get(ev.layerId);
    if (!lay) {
      lay = createEmptyLayer(ev.layerName || 'Layer', ev.layerId);
      layerMap.set(ev.layerId, lay);
    }
    if (ev.op === 'stroke') lay.strokes.push(ev.payload as PaintStrokeItem);
    else if (ev.op === 'shape') lay.shapes.push(ev.payload as PaintShapeItem);
    else if (ev.op === 'sticker') lay.stickers.push(ev.payload as PaintStickerItem);
    else if (ev.op === 'text') lay.textItems = [...(lay.textItems ?? []), ev.payload as PaintTextItem];
  }

  return flattenDocView({
    ...masterDoc,
    layers: Array.from(layerMap.values()),
    showGrid: false,
  });
}

/**
 * Inverts pan, zoom, and rotation transforms from window coordinates (pageX/pageY)
 * back into exact canvas coordinate space [0..canvasWidth, 0..canvasHeight].
 */
export function screenPointToCanvasPoint(input: {
  pageX: number;
  pageY: number;
  stageCenterX: number;
  stageCenterY: number;
  boxWidth: number;
  boxHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  panX: number;
  panY: number;
  zoom: number;
  rotationDeg: number;
}): PaintPoint {
  const safeZoom = Math.max(0.1, Number.isFinite(input.zoom) ? input.zoom : 1);
  const dx = input.pageX - input.stageCenterX - input.panX;
  const dy = input.pageY - input.stageCenterY - input.panY;
  const rad = -((input.rotationDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const unrotX = (dx * cos - dy * sin) / safeZoom;
  const unrotY = (dx * sin + dy * cos) / safeZoom;
  const localX = unrotX + input.boxWidth * 0.5;
  const localY = unrotY + input.boxHeight * 0.5;
  const sx = input.canvasWidth / Math.max(1, input.boxWidth);
  const sy = input.canvasHeight / Math.max(1, input.boxHeight);
  return {
    x: Math.max(0, Math.min(input.canvasWidth, localX * sx)),
    y: Math.max(0, Math.min(input.canvasHeight, localY * sy)),
  };
}

function escapeXmlAttr(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Serializes a complete multi-layer studio document (backdrop, shapes, strokes,
 * airbrush/charcoal stipple dots, neon halos, stickers, and typography) into valid SVG XML.
 */
export function exportDocumentToSvgMarkup(docInput: PaintDocumentData): string {
  const doc = normalizePaintDocument(docInput);
  const cw = doc.canvasWidth ?? 1280;
  const ch = doc.canvasHeight ?? 720;
  const isTransparent = Boolean(doc.transparentBg || doc.canvasBg === 'transparent');
  const bg = doc.canvasBg || '#120521';

  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cw} ${ch}" width="${cw}" height="${ch}">`,
  ];

  if (!isTransparent) {
    if (doc.bgGradient?.enabled) {
      parts.push(
        `<defs><linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${escapeXmlAttr(doc.bgGradient.startColor)}"/><stop offset="1" stop-color="${escapeXmlAttr(doc.bgGradient.endColor)}"/></linearGradient></defs>`,
        `<rect width="${cw}" height="${ch}" fill="url(#bgGrad)"/>`,
      );
    } else {
      parts.push(`<rect width="${cw}" height="${ch}" fill="${escapeXmlAttr(bg)}"/>`);
    }
  }

  for (const lay of doc.layers ?? []) {
    if (!lay.visible) continue;
    const op = typeof lay.opacity === 'number' ? Math.max(0.05, Math.min(1, lay.opacity)) : 1;
    parts.push(`<g opacity="${op.toFixed(2)}">`);

    for (const sh of lay.shapes) {
      const fill = sh.filled ? escapeXmlAttr(sh.color) : 'none';
      const fillOp = sh.filled ? Math.min(0.5, (sh.opacity ?? 1) * 0.65).toFixed(2) : '0';
      const stroke = escapeXmlAttr(sh.color);
      const sw = sh.width ?? 4;
      const sop = (sh.opacity ?? 1).toFixed(2);
      if (sh.shape === 'line' || sh.shape === 'arrow') {
        parts.push(
          `<line x1="${sh.x1}" y1="${sh.y1}" x2="${sh.x2}" y2="${sh.y2}" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${sop}" stroke-linecap="round"/>`,
        );
        if (sh.shape === 'arrow') {
          const ang = Math.atan2(sh.y2 - sh.y1, sh.x2 - sh.x1);
          const len = Math.max(12, sw * 2.8);
          const ax = sh.x2 - len * Math.cos(ang - Math.PI / 6);
          const ay = sh.y2 - len * Math.sin(ang - Math.PI / 6);
          const bx = sh.x2 - len * Math.cos(ang + Math.PI / 6);
          const by = sh.y2 - len * Math.sin(ang + Math.PI / 6);
          parts.push(
            `<path d="M${ax.toFixed(1)},${ay.toFixed(1)} L${sh.x2.toFixed(1)},${sh.y2.toFixed(1)} L${bx.toFixed(1)},${by.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${sop}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
          );
        }
      } else if (sh.shape === 'circle') {
        const cx = (sh.x1 + sh.x2) * 0.5;
        const cy = (sh.y1 + sh.y2) * 0.5;
        const r = Math.max(4, Math.hypot(sh.x2 - sh.x1, sh.y2 - sh.y1) * 0.5);
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${sop}" fill="${fill}" fill-opacity="${fillOp}"/>`,
        );
      } else if (sh.shape === 'rect') {
        const x = Math.min(sh.x1, sh.x2);
        const y = Math.min(sh.y1, sh.y2);
        const w = Math.max(6, Math.abs(sh.x2 - sh.x1));
        const h = Math.max(6, Math.abs(sh.y2 - sh.y1));
        parts.push(
          `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${sop}" fill="${fill}" fill-opacity="${fillOp}"/>`,
        );
      } else if (sh.shape === 'star') {
        const cx = (sh.x1 + sh.x2) * 0.5;
        const cy = (sh.y1 + sh.y2) * 0.5;
        const outer = Math.max(10, Math.min(Math.abs(sh.x2 - sh.x1), Math.abs(sh.y2 - sh.y1)) * 0.5);
        const inner = outer * 0.42;
        const pts: string[] = [];
        for (let i = 0; i < 10; i += 1) {
          const r = i % 2 === 0 ? outer : inner;
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
        }
        parts.push(
          `<path d="M${pts.join(' L')} Z" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${sop}" stroke-linejoin="round" fill="${fill}" fill-opacity="${fillOp}"/>`,
        );
      } else {
        const minX = Math.min(sh.x1, sh.x2);
        const minY = Math.min(sh.y1, sh.y2);
        const w = Math.max(12, Math.abs(sh.x2 - sh.x1));
        const h = Math.max(12, Math.abs(sh.y2 - sh.y1));
        const cx = minX + w * 0.5;
        const topY = minY + h * 0.3;
        const d = `M${cx.toFixed(1)},${(minY + h).toFixed(1)} C${minX.toFixed(1)},${(minY + h * 0.68).toFixed(1)} ${minX.toFixed(1)},${minY.toFixed(1)} ${cx.toFixed(1)},${topY.toFixed(1)} C${(minX + w).toFixed(1)},${minY.toFixed(1)} ${(minX + w).toFixed(1)},${(minY + h * 0.68).toFixed(1)} ${cx.toFixed(1)},${(minY + h).toFixed(1)} Z`;
        parts.push(
          `<path d="${d}" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${sop}" stroke-linejoin="round" fill="${fill}" fill-opacity="${fillOp}"/>`,
        );
      }
    }

    for (const st of lay.strokes) {
      const style = normalizeLegacyBrush(st.style);
      const col = style === 'eraser' ? (isTransparent ? '#000000' : bg) : st.color;
      const safeCol = escapeXmlAttr(col);
      const safeD = escapeXmlAttr(st.d);
      const w = typeof st.width === 'number' && Number.isFinite(st.width) ? st.width : 4;
      const sop = (typeof st.opacity === 'number' ? st.opacity : 1).toFixed(2);
      if ((style === 'airbrush' || style === 'spray') && Array.isArray(st.sprayDots) && st.sprayDots.length > 0) {
        parts.push(`<g opacity="${sop}">`);
        for (const pt of st.sprayDots) {
          parts.push(`<circle cx="${pt.cx}" cy="${pt.cy}" r="${pt.r}" fill="${safeCol}"/>`);
        }
        parts.push('</g>');
      } else if (style === 'neon') {
        parts.push(
          `<path d="${safeD}" stroke="${safeCol}" stroke-width="${w * 2.8}" stroke-opacity="${(0.22 * Number(sop)).toFixed(2)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
          `<path d="${safeD}" stroke="${safeCol}" stroke-width="${w * 1.55}" stroke-opacity="${(0.68 * Number(sop)).toFixed(2)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
          `<path d="${safeD}" stroke="#FFF9FD" stroke-width="${Math.max(1.6, w * 0.54)}" stroke-opacity="${(0.98 * Number(sop)).toFixed(2)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
        );
      } else if (style === 'charcoal') {
        parts.push(
          `<path d="${safeD}" stroke="${safeCol}" stroke-width="${Math.max(1.5, w * 0.72)}" stroke-opacity="${(0.78 * Number(sop)).toFixed(2)}" stroke-dasharray="2 1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
        );
        if (Array.isArray(st.sprayDots)) {
          for (const pt of st.sprayDots) {
            parts.push(`<circle cx="${pt.cx}" cy="${pt.cy}" r="${pt.r}" fill="${safeCol}" fill-opacity="${(0.48 * Number(sop)).toFixed(2)}"/>`);
          }
        }
      } else {
        parts.push(
          `<path d="${safeD}" stroke="${safeCol}" stroke-width="${w}" stroke-opacity="${sop}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
        );
      }
    }

    for (const stk of lay.stickers) {
      if (Array.isArray(stk.customSvgPaths) && stk.customSvgPaths.length > 0) {
        const sc = ((stk.size ?? 44) / 480).toFixed(3);
        parts.push(`<g transform="translate(${stk.x - 40} ${stk.y - 40}) scale(${sc})">`);
        for (const p of stk.customSvgPaths) {
          parts.push(
            `<path d="${escapeXmlAttr(p.d)}" stroke="${escapeXmlAttr(p.color)}" stroke-width="${p.width}" stroke-opacity="${p.opacity ?? 1}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
          );
        }
        parts.push('</g>');
      } else {
        parts.push(
          `<text x="${stk.x}" y="${stk.y}" fill="${escapeXmlAttr(stk.color ?? '#F5D28A')}" font-size="${stk.size ?? 38}" font-weight="700" text-anchor="middle">${escapeXmlAttr(stk.glyph)}</text>`,
        );
      }
    }

    for (const txt of lay.textItems ?? []) {
      parts.push(
        `<text x="${txt.x}" y="${txt.y}" fill="${escapeXmlAttr(txt.color)}" font-size="${txt.fontSize}" font-weight="700" text-anchor="${txt.align ?? 'middle'}">${escapeXmlAttr(txt.text)}</text>`,
      );
    }

    parts.push('</g>');
  }

  parts.push('</svg>');
  return parts.join('\n');
}
