import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle as SvgCircle,
  Defs,
  G,
  Line as SvgLine,
  Path,
  Pattern,
  Rect,
  Text as SvgText,
} from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type BrushStyle = 'pen' | 'brush' | 'highlighter' | 'neon' | 'spray' | 'eraser';
export type DrawShapeKind = 'line' | 'circle' | 'rect' | 'heart';
export type PaintToolMode = BrushStyle | DrawShapeKind | 'sticker';

export interface PaintPoint {
  x: number;
  y: number;
}

export interface PaintStrokeItem {
  id: string;
  kind: 'stroke';
  style: BrushStyle;
  d: string;
  color: string;
  width: number;
  opacity: number;
  sprayDots?: Array<{ cx: number; cy: number; r: number }>;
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
  width: number;
  opacity: number;
  filled?: boolean;
}

export interface PaintStickerItem {
  id: string;
  glyph: string;
  x: number;
  y: number;
  size?: number;
}

export type PaintLayerAction = PaintStrokeItem | PaintShapeItem;

export interface PaintDocumentData {
  version?: number;
  canvasBg?: string;
  showGrid?: boolean;
  canvasWidth?: number;
  canvasHeight?: number;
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
}

export const PAINT_COLORS = [
  '#F5D28A', // Gold
  '#FF4FA3', // Hot Rose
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
  { id: 'midnight', label: 'Plum', bg: '#120521', gridColor: 'rgba(245,210,138,0.12)' },
  { id: 'obsidian', label: 'Black', bg: '#07070C', gridColor: 'rgba(255,255,255,0.10)' },
  { id: 'slate', label: 'Night', bg: '#0F172A', gridColor: 'rgba(148,163,184,0.14)' },
  { id: 'ivory', label: 'Ivory', bg: '#FFFDF7', gridColor: 'rgba(120,80,40,0.12)' },
  { id: 'blush', label: 'Blush', bg: '#FFF1F7', gridColor: 'rgba(190,24,93,0.10)' },
  { id: 'sky', label: 'Mist', bg: '#EFF6FF', gridColor: 'rgba(37,99,235,0.10)' },
];

const BRUSH_SIZES = [2, 5, 10, 18, 28] as const;
const OPACITY_STEPS = [
  { label: '100%', value: 1 },
  { label: '70%', value: 0.7 },
  { label: '35%', value: 0.35 },
] as const;
const STICKERS = ['♥', '★', '✦', '❀', '☾', '✨', '🌹', '🦋', '♫', '∞'] as const;

const BRUSH_MODES: ReadonlyArray<{ id: PaintToolMode; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { id: 'brush', label: 'Brush', icon: 'brush-outline' },
  { id: 'pen', label: 'Pen', icon: 'pencil-outline' },
  { id: 'highlighter', label: 'Glow Pen', icon: 'color-wand-outline' },
  { id: 'neon', label: 'Neon', icon: 'flash-outline' },
  { id: 'spray', label: 'Spray', icon: 'sparkles-outline' },
  { id: 'line', label: 'Line', icon: 'remove-outline' },
  { id: 'circle', label: 'Circle', icon: 'ellipse-outline' },
  { id: 'rect', label: 'Box', icon: 'square-outline' },
  { id: 'heart', label: 'Heart', icon: 'heart-outline' },
  { id: 'sticker', label: 'Stamp', icon: 'happy-outline' },
  { id: 'eraser', label: 'Eraser', icon: 'backspace-outline' },
];

/** Convert raw pointer points to a smooth quadratic Bezier SVG path. */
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

function buildHeartPath(x1: number, y1: number, x2: number, y2: number): string {
  const minX = Math.min(x1, x2);
  const minY = Math.min(y1, y2);
  const w = Math.max(12, Math.abs(x2 - x1));
  const h = Math.max(12, Math.abs(y2 - y1));
  const cx = minX + w * 0.5;
  const topY = minY + h * 0.3;
  return [
    `M${cx.toFixed(1)},${(minY + h).toFixed(1)}`,
    `C${minX.toFixed(1)},${(minY + h * 0.68).toFixed(1)} ${minX.toFixed(1)},${minY.toFixed(1)} ${cx.toFixed(1)},${topY.toFixed(1)}`,
    `C${(minX + w).toFixed(1)},${minY.toFixed(1)} ${(minX + w).toFixed(1)},${(minY + h * 0.68).toFixed(1)} ${cx.toFixed(1)},${(minY + h).toFixed(1)} Z`,
  ].join(' ');
}

function renderShapeNode(shape: PaintShapeItem, key: string) {
  const strokeOpacity = shape.opacity ?? 1;
  const width = shape.width ?? 4;
  if (shape.shape === 'line') {
    return (
      <SvgLine
        key={key}
        x1={shape.x1}
        y1={shape.y1}
        x2={shape.x2}
        y2={shape.y2}
        stroke={shape.color}
        strokeWidth={width}
        strokeOpacity={strokeOpacity}
        strokeLinecap="round"
      />
    );
  }
  if (shape.shape === 'circle') {
    const cx = (shape.x1 + shape.x2) * 0.5;
    const cy = (shape.y1 + shape.y2) * 0.5;
    const r = Math.max(4, Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) * 0.5);
    return (
      <SvgCircle
        key={key}
        cx={cx}
        cy={cy}
        r={r}
        stroke={shape.color}
        strokeWidth={width}
        strokeOpacity={strokeOpacity}
        fill={shape.filled ? shape.color : 'none'}
        fillOpacity={shape.filled ? Math.min(0.35, strokeOpacity * 0.5) : 0}
      />
    );
  }
  if (shape.shape === 'rect') {
    const rx = Math.min(shape.x1, shape.x2);
    const ry = Math.min(shape.y1, shape.y2);
    const rw = Math.max(6, Math.abs(shape.x2 - shape.x1));
    const rh = Math.max(6, Math.abs(shape.y2 - shape.y1));
    return (
      <Rect
        key={key}
        x={rx}
        y={ry}
        width={rw}
        height={rh}
        rx={8}
        stroke={shape.color}
        strokeWidth={width}
        strokeOpacity={strokeOpacity}
        fill={shape.filled ? shape.color : 'none'}
        fillOpacity={shape.filled ? Math.min(0.35, strokeOpacity * 0.5) : 0}
      />
    );
  }
  return (
    <Path
      key={key}
      d={buildHeartPath(shape.x1, shape.y1, shape.x2, shape.y2)}
      stroke={shape.color}
      strokeWidth={width}
      strokeOpacity={strokeOpacity}
      strokeLinejoin="round"
      fill={shape.filled ? shape.color : 'none'}
      fillOpacity={shape.filled ? Math.min(0.45, strokeOpacity * 0.6) : 0}
    />
  );
}

/**
 * Shared SVG renderer for both Paint Studio & saved artwork previews (Diary + Gallery).
 * Handles legacy `{ d, color, width }` strokes seamlessly alongside rich Neon/Spray/Shapes!
 */
export function PaintCanvasRenderer({
  data,
  showGridOverride,
  patternIdSuffix = 'view',
}: {
  data: PaintDocumentData;
  showGridOverride?: boolean;
  patternIdSuffix?: string;
}) {
  const bg = data.canvasBg || '#120521';
  const showGrid = showGridOverride ?? Boolean(data.showGrid);
  const viewW = data.canvasWidth && data.canvasWidth > 40 ? data.canvasWidth : undefined;
  const viewH = data.canvasHeight && data.canvasHeight > 40 ? data.canvasHeight : undefined;
  const gridColor =
    CANVAS_BACKGROUNDS.find((c) => c.bg.toLowerCase() === bg.toLowerCase())?.gridColor ??
    'rgba(245,210,138,0.12)';
  const patId = `paint-grid-${patternIdSuffix}`;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]}>
      <Svg
        style={StyleSheet.absoluteFill}
        viewBox={viewW && viewH ? `0 0 ${viewW} ${viewH}` : undefined}
        preserveAspectRatio="xMidYMid meet"
      >
        {showGrid && (
          <Defs>
            <Pattern id={patId} width={22} height={22} patternUnits="userSpaceOnUse">
              <SvgCircle cx={11} cy={11} r={1.2} fill={gridColor} />
            </Pattern>
          </Defs>
        )}
        {showGrid && <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${patId})`} />}

        {(data.shapes ?? []).map((sh, i) => renderShapeNode(sh, sh.id || `sh-${i}`))}

        {(data.strokes ?? []).map((s, idx) => {
          const width = typeof s.width === 'number' && Number.isFinite(s.width) ? s.width : 4;
          const opacity = typeof s.opacity === 'number' ? s.opacity : 1;
          const style: BrushStyle = s.style ?? 'brush';

          if (style === 'spray' && Array.isArray(s.sprayDots) && s.sprayDots.length > 0) {
            return (
              <G key={`sp-${idx}`} opacity={opacity}>
                {s.sprayDots.map((pt, di) => (
                  <SvgCircle key={di} cx={pt.cx} cy={pt.cy} r={pt.r} fill={s.color} />
                ))}
              </G>
            );
          }

          if (style === 'neon') {
            return (
              <G key={`ne-${idx}`}>
                <Path
                  d={s.d}
                  stroke={s.color}
                  strokeWidth={width * 2.5}
                  strokeOpacity={0.28 * opacity}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <Path
                  d={s.d}
                  stroke={s.color}
                  strokeWidth={width * 1.4}
                  strokeOpacity={0.62 * opacity}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <Path
                  d={s.d}
                  stroke="#FFFFFF"
                  strokeWidth={Math.max(1.5, width * 0.6)}
                  strokeOpacity={0.95 * opacity}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </G>
            );
          }

          const effectiveOpacity = style === 'highlighter' ? Math.min(0.45, opacity * 0.55) : opacity;
          const effectiveWidth = style === 'highlighter' ? width * 2.2 : style === 'pen' ? Math.max(1.5, width * 0.75) : width;

          return (
            <Path
              key={`st-${idx}`}
              d={s.d}
              stroke={s.color}
              strokeWidth={effectiveWidth}
              strokeOpacity={effectiveOpacity}
              strokeLinecap={style === 'highlighter' ? 'butt' : 'round'}
              strokeLinejoin="round"
              fill="none"
            />
          );
        })}

        {(data.stickers ?? []).map((stk) => (
          <SvgText
            key={stk.id}
            x={stk.x}
            y={stk.y}
            fill="#F5D28A"
            fontSize={stk.size ?? 30}
            fontWeight="700"
            textAnchor="middle"
          >
            {stk.glyph}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}

interface RealPaintStudioProps {
  visible: boolean;
  title?: string;
  saveLabel?: string;
  initialData?: PaintDocumentData | null;
  onClose: () => void;
  onSave: (data: PaintDocumentData) => void | Promise<void>;
}

type HistoryAction =
  | { type: 'stroke'; item: PaintStrokeItem }
  | { type: 'shape'; item: PaintShapeItem }
  | { type: 'sticker'; item: PaintStickerItem };

export function RealPaintStudioModal({
  visible,
  title = 'Paint Studio',
  saveLabel = 'Save Artwork',
  initialData,
  onClose,
  onSave,
}: RealPaintStudioProps) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();

  const [strokes, setStrokes] = useState<PaintStrokeItem[]>(() =>
    (initialData?.strokes ?? []).map((s, i) => ({
      id: (s as PaintStrokeItem).id || `init-st-${i}`,
      kind: 'stroke',
      style: s.style ?? 'brush',
      d: s.d,
      color: s.color,
      width: s.width ?? 4,
      opacity: s.opacity ?? 1,
      sprayDots: s.sprayDots,
    })),
  );
  const [shapes, setShapes] = useState<PaintShapeItem[]>(() => initialData?.shapes ?? []);
  const [stickers, setStickers] = useState<PaintStickerItem[]>(() => initialData?.stickers ?? []);
  const [history, setHistory] = useState<HistoryAction[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryAction[]>([]);

  const [tool, setTool] = useState<PaintToolMode>('brush');
  const [penColor, setPenColor] = useState<string>(PAINT_COLORS[1]);
  const [brushSize, setBrushSize] = useState<number>(5);
  const [opacity, setOpacity] = useState<number>(1);
  const [shapeFilled, setShapeFilled] = useState(false);
  const [activeSticker, setActiveSticker] = useState<string>(STICKERS[0]);
  const [canvasBg, setCanvasBg] = useState<string>(initialData?.canvasBg ?? CANVAS_BACKGROUNDS[0].bg);
  const [showGrid, setShowGrid] = useState<boolean>(Boolean(initialData?.showGrid));
  const [saving, setSaving] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 320, height: 340 });

  // Live preview state during drag
  const livePointsRef = useRef<PaintPoint[]>([]);
  const liveSprayRef = useRef<Array<{ cx: number; cy: number; r: number }>>([]);
  const liveShapeStartRef = useRef<PaintPoint | null>(null);
  const [livePath, setLivePath] = useState('');
  const [liveSprayDots, setLiveSprayDots] = useState<Array<{ cx: number; cy: number; r: number }>>([]);
  const [liveShapePreview, setLiveShapePreview] = useState<PaintShapeItem | null>(null);

  const toolConfigRef = useRef({
    tool,
    penColor,
    brushSize,
    opacity,
    shapeFilled,
    canvasBg,
    activeSticker,
  });
  toolConfigRef.current = {
    tool,
    penColor,
    brushSize,
    opacity,
    shapeFilled,
    canvasBg,
    activeSticker,
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const { locationX: x, locationY: y } = evt.nativeEvent;
          const cfg = toolConfigRef.current;

          if (cfg.tool === 'sticker') {
            const stk: PaintStickerItem = {
              id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              glyph: cfg.activeSticker,
              x,
              y: y + 10,
              size: Math.max(24, cfg.brushSize * 2 + 18),
            };
            setStickers((prev) => [...prev, stk]);
            setHistory((h) => [...h, { type: 'sticker', item: stk }]);
            setRedoStack([]);
            if (Platform.OS !== 'web') {
              void Haptics.selectionAsync().catch(() => undefined);
            }
            return;
          }

          if (cfg.tool === 'line' || cfg.tool === 'circle' || cfg.tool === 'rect' || cfg.tool === 'heart') {
            liveShapeStartRef.current = { x, y };
            setLiveShapePreview({
              id: 'preview',
              kind: 'shape',
              shape: cfg.tool,
              x1: x,
              y1: y,
              x2: x,
              y2: y,
              color: cfg.penColor,
              width: cfg.brushSize,
              opacity: cfg.opacity,
              filled: cfg.shapeFilled,
            });
            return;
          }

          if (cfg.tool === 'spray') {
            const spread = Math.max(12, cfg.brushSize * 2.2);
            const burst = Array.from({ length: 10 }, (_, idx) => {
              const ang = ((x * 17 + y * 31 + idx * 71) % 360) * (Math.PI / 180);
              const rad = (((idx * 29 + x) % 100) / 100) * spread;
              return {
                cx: x + Math.cos(ang) * rad,
                cy: y + Math.sin(ang) * rad,
                r: Math.max(1, (cfg.brushSize / 10) * 1.6),
              };
            });
            liveSprayRef.current = burst;
            setLiveSprayDots(burst);
            return;
          }

          livePointsRef.current = [{ x, y }];
          setLivePath(buildSmoothPath(livePointsRef.current));
        },
        onPanResponderMove: (evt) => {
          const { locationX: x, locationY: y } = evt.nativeEvent;
          const cfg = toolConfigRef.current;
          if (cfg.tool === 'sticker') return;

          if (
            (cfg.tool === 'line' || cfg.tool === 'circle' || cfg.tool === 'rect' || cfg.tool === 'heart') &&
            liveShapeStartRef.current
          ) {
            const start = liveShapeStartRef.current;
            setLiveShapePreview({
              id: 'preview',
              kind: 'shape',
              shape: cfg.tool,
              x1: start.x,
              y1: start.y,
              x2: x,
              y2: y,
              color: cfg.penColor,
              width: cfg.brushSize,
              opacity: cfg.opacity,
              filled: cfg.shapeFilled,
            });
            return;
          }

          if (cfg.tool === 'spray') {
            const spread = Math.max(14, cfg.brushSize * 2.4);
            const baseSeed = Math.round(x * 13 + y * 29 + liveSprayRef.current.length * 7);
            const burst = Array.from({ length: 8 }, (_, idx) => {
              const ang = ((baseSeed + idx * 97) % 360) * (Math.PI / 180);
              const rad = (((baseSeed + idx * 53) % 100) / 100) * spread;
              return {
                cx: x + Math.cos(ang) * rad,
                cy: y + Math.sin(ang) * rad,
                r: Math.max(1, (cfg.brushSize / 10) * 1.7),
              };
            });
            const nextDots = [...liveSprayRef.current, ...burst];
            liveSprayRef.current = nextDots;
            setLiveSprayDots(nextDots);
            return;
          }

          const pts = livePointsRef.current;
          const prev = pts[pts.length - 1];
          if (prev && Math.hypot(x - prev.x, y - prev.y) < 1.5) return;
          pts.push({ x, y });
          setLivePath(buildSmoothPath(pts));
        },
        onPanResponderRelease: () => {
          const cfg = toolConfigRef.current;
          if (cfg.tool === 'sticker') return;

          if (
            (cfg.tool === 'line' || cfg.tool === 'circle' || cfg.tool === 'rect' || cfg.tool === 'heart') &&
            liveShapeStartRef.current &&
            liveShapePreview
          ) {
            const finished: PaintShapeItem = {
              ...liveShapePreview,
              id: `sh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            };
            liveShapeStartRef.current = null;
            setLiveShapePreview(null);
            if (Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) >= 4) {
              setShapes((prev) => [...prev, finished]);
              setHistory((h) => [...h, { type: 'shape', item: finished }]);
              setRedoStack([]);
            }
            return;
          }

          if (cfg.tool === 'spray') {
            const dots = liveSprayRef.current;
            liveSprayRef.current = [];
            setLiveSprayDots([]);
            if (dots.length > 0) {
              const item: PaintStrokeItem = {
                id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                kind: 'stroke',
                style: 'spray',
                d: '',
                color: cfg.penColor,
                width: cfg.brushSize,
                opacity: cfg.opacity,
                sprayDots: dots,
              };
              setStrokes((prev) => [...prev, item]);
              setHistory((h) => [...h, { type: 'stroke', item }]);
              setRedoStack([]);
            }
            return;
          }

          const pts = livePointsRef.current;
          livePointsRef.current = [];
          setLivePath('');
          if (pts.length > 0) {
            const d = buildSmoothPath(pts);
            const isEraser = cfg.tool === 'eraser';
            const style: BrushStyle =
              cfg.tool === 'pen' ||
              cfg.tool === 'brush' ||
              cfg.tool === 'highlighter' ||
              cfg.tool === 'neon' ||
              cfg.tool === 'eraser'
                ? cfg.tool
                : 'brush';
            const item: PaintStrokeItem = {
              id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'stroke',
              style,
              d,
              color: isEraser ? cfg.canvasBg : cfg.penColor,
              width: isEraser ? Math.max(14, cfg.brushSize * 2.4) : cfg.brushSize,
              opacity: isEraser ? 1 : cfg.opacity,
            };
            setStrokes((prev) => [...prev, item]);
            setHistory((h) => [...h, { type: 'stroke', item }]);
            setRedoStack([]);
          }
        },
      }),
    [liveShapePreview],
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, last]);
      if (last.type === 'stroke') setStrokes((s) => s.filter((x) => x.id !== last.item.id));
      if (last.type === 'shape') setShapes((s) => s.filter((x) => x.id !== last.item.id));
      if (last.type === 'sticker') setStickers((s) => s.filter((x) => x.id !== last.item.id));
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setHistory((h) => [...h, next]);
      if (next.type === 'stroke') setStrokes((s) => [...s, next.item]);
      if (next.type === 'shape') setShapes((s) => [...s, next.item]);
      if (next.type === 'sticker') setStickers((s) => [...s, next.item]);
      return prev.slice(0, -1);
    });
  }, []);

  const handleClear = useCallback(() => {
    setStrokes([]);
    setShapes([]);
    setStickers([]);
    setHistory([]);
    setRedoStack([]);
  }, []);

  const handleSavePress = async () => {
    if (strokes.length === 0 && shapes.length === 0 && stickers.length === 0) return;
    setSaving(true);
    try {
      await onSave({
        version: 2,
        canvasBg,
        showGrid,
        canvasWidth: canvasSize.width,
        canvasHeight: canvasSize.height,
        strokes,
        shapes,
        stickers,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const hasContent = strokes.length > 0 || shapes.length > 0 || stickers.length > 0;
  const previewData: PaintDocumentData = useMemo(
    () => ({
      version: 2,
      canvasBg,
      showGrid,
      strokes: [
        ...strokes,
        ...(livePath
          ? [
              {
                id: 'live',
                kind: 'stroke' as const,
                style:
                  tool === 'eraser' ||
                  tool === 'pen' ||
                  tool === 'highlighter' ||
                  tool === 'neon' ||
                  tool === 'brush'
                    ? tool
                    : ('brush' as const),
                d: livePath,
                color: tool === 'eraser' ? canvasBg : penColor,
                width: tool === 'eraser' ? Math.max(14, brushSize * 2.4) : brushSize,
                opacity: tool === 'eraser' ? 1 : opacity,
              },
            ]
          : []),
        ...(liveSprayDots.length > 0
          ? [
              {
                id: 'live-spray',
                kind: 'stroke' as const,
                style: 'spray' as const,
                d: '',
                color: penColor,
                width: brushSize,
                opacity,
                sprayDots: liveSprayDots,
              },
            ]
          : []),
      ],
      shapes: liveShapePreview ? [...shapes, liveShapePreview] : shapes,
      stickers,
    }),
    [brushSize, canvasBg, livePath, liveShapePreview, liveSprayDots, opacity, penColor, shapes, showGrid, stickers, strokes, tool],
  );

  const canvasHeight = Math.max(240, Math.min(390, Math.round(winH * 0.42)));
  const isShapeTool = tool === 'line' || tool === 'circle' || tool === 'rect' || tool === 'heart';

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <LinearGradient
          colors={['#17062B', '#110420', '#0A0214']}
          style={[
            styles.sheet,
            {
              width: Math.min(winW - 16, 480),
              paddingBottom: Math.max(insets.bottom, 12) + 8,
            },
          ]}
        >
          {/* Header with Undo / Redo / Grid / Clear / Close */}
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={handleUndo}
                disabled={history.length === 0}
                style={[styles.iconBtn, history.length === 0 && styles.disabledBtn]}
                accessibilityLabel="Undo"
              >
                <Ionicons name="arrow-undo" size={16} color="#FDE68A" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleRedo}
                disabled={redoStack.length === 0}
                style={[styles.iconBtn, redoStack.length === 0 && styles.disabledBtn]}
                accessibilityLabel="Redo"
              >
                <Ionicons name="arrow-redo" size={16} color="#FDE68A" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowGrid((g) => !g)}
                style={[styles.iconBtn, showGrid && styles.iconBtnActive]}
                accessibilityLabel="Toggle dot grid"
              >
                <Ionicons name="grid-outline" size={15} color={showGrid ? '#1E092C' : '#F3CBDF'} />
              </TouchableOpacity>
              <TouchableOpacity onPress={handleClear} style={styles.iconBtn} accessibilityLabel="Clear canvas">
                <Ionicons name="trash-outline" size={15} color="#FCA5A5" />
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close paint studio">
                <Ionicons name="close" size={18} color="#FFEBF6" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Tools Row (Brushes + Shapes + Stamps + Eraser) */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollRow}>
            {BRUSH_MODES.map((m) => {
              const active = tool === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => setTool(m.id)}
                  style={[styles.toolChip, active && styles.toolChipActive]}
                >
                  <Ionicons name={m.icon} size={13.5} color={active ? '#1E092C' : '#F3CBDF'} />
                  <Text style={[styles.toolTxt, active && styles.toolTxtActive]}>{m.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Color Palette */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollRow}>
            {PAINT_COLORS.map((c) => {
              const selected = penColor === c && tool !== 'eraser' && tool !== 'sticker';
              return (
                <TouchableOpacity
                  key={c}
                  onPress={() => {
                    if (tool === 'eraser') setTool('brush');
                    setPenColor(c);
                  }}
                  style={[
                    styles.swatch,
                    { backgroundColor: c },
                    c === '#111827' && { borderColor: 'rgba(255,255,255,0.4)' },
                    selected && styles.swatchActive,
                  ]}
                />
              );
            })}
          </ScrollView>

          {/* Contextual Controls: Brush sizes + Opacity OR Paper BG / Fill / Stickers */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollRow}>
            {BRUSH_SIZES.map((sz) => {
              const active = brushSize === sz;
              return (
                <TouchableOpacity
                  key={sz}
                  onPress={() => setBrushSize(sz)}
                  style={[styles.sizeChip, active && styles.sizeChipActive]}
                >
                  <View
                    style={{
                      width: Math.max(4, Math.min(18, sz * 0.65)),
                      height: Math.max(4, Math.min(18, sz * 0.65)),
                      borderRadius: 10,
                      backgroundColor: tool === 'eraser' ? '#FCA5A5' : penColor,
                    }}
                  />
                  <Text style={styles.miniTxt}>{sz}</Text>
                </TouchableOpacity>
              );
            })}
            <View style={styles.dividerV} />
            {OPACITY_STEPS.map((op) => (
              <TouchableOpacity
                key={op.label}
                onPress={() => setOpacity(op.value)}
                style={[styles.miniChip, opacity === op.value && styles.miniChipActive]}
              >
                <Text style={styles.miniTxt}>{op.label}</Text>
              </TouchableOpacity>
            ))}
            {isShapeTool && tool !== 'line' ? (
              <TouchableOpacity
                onPress={() => setShapeFilled((f) => !f)}
                style={[styles.miniChip, shapeFilled && styles.miniChipActive]}
              >
                <Text style={styles.miniTxt}>{shapeFilled ? 'Filled' : 'Outline'}</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>

          {/* Paper Background Swatches + Stamp Picker */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollRow}>
            <Text style={styles.barLabel}>Paper:</Text>
            {CANVAS_BACKGROUNDS.map((paper) => (
              <TouchableOpacity
                key={paper.id}
                onPress={() => setCanvasBg(paper.bg)}
                style={[styles.paperChip, canvasBg === paper.bg && styles.paperChipActive]}
              >
                <View style={[styles.paperDot, { backgroundColor: paper.bg }]} />
                <Text style={styles.miniTxt}>{paper.label}</Text>
              </TouchableOpacity>
            ))}
            <View style={styles.dividerV} />
            <Text style={styles.barLabel}>Stamp:</Text>
            {STICKERS.map((glyph) => {
              const active = tool === 'sticker' && activeSticker === glyph;
              return (
                <TouchableOpacity
                  key={glyph}
                  onPress={() => {
                    setTool('sticker');
                    setActiveSticker(glyph);
                  }}
                  style={[styles.stickerChip, active && styles.stickerChipActive]}
                >
                  <Text style={styles.stickerTxt}>{glyph}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Live Paint Canvas */}
          <View
            style={[styles.canvasFrame, { height: canvasHeight }]}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              if (width > 40 && height > 40) {
                setCanvasSize({ width: Math.round(width), height: Math.round(height) });
              }
            }}
            {...panResponder.panHandlers}
          >
            <PaintCanvasRenderer data={previewData} patternIdSuffix="studio" />
            {!hasContent && !livePath && liveSprayDots.length === 0 && !liveShapePreview ? (
              <View pointerEvents="none" style={styles.canvasHint}>
                <Text style={styles.canvasHintTxt}>
                  {tool === 'sticker'
                    ? `Tap anywhere on the canvas to place "${activeSticker}"`
                    : 'Draw freely with Brush, Neon, Spray, Shapes & Paper colors'}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Save Button */}
          <TouchableOpacity
            disabled={!hasContent || saving}
            onPress={() => void handleSavePress()}
            style={[styles.saveBtn, (!hasContent || saving) && { opacity: 0.45 }]}
          >
            <LinearGradient
              colors={['#F472B6', '#C92A82']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.saveGrad}
            >
              <Ionicons name="color-palette" size={17} color="#FFFFFF" />
              <Text style={styles.saveTxt}>{saving ? 'Saving…' : saveLabel}</Text>
            </LinearGradient>
          </TouchableOpacity>
        </LinearGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 1, 14, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  sheet: {
    borderRadius: 24,
    padding: 14,
    gap: 9,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.34)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    color: '#FFF7FB',
    fontSize: 18,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActive: {
    backgroundColor: '#F5D28A',
    borderColor: '#FEF3C7',
  },
  disabledBtn: { opacity: 0.35 },
  scrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 1,
    paddingRight: 8,
  },
  toolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  toolChipActive: {
    backgroundColor: '#F5D28A',
    borderColor: '#FEF3C7',
  },
  toolTxt: {
    color: '#F3CBDF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  toolTxtActive: {
    color: '#1E092C',
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  swatchActive: {
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.16 }],
  },
  sizeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    height: 28,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  sizeChipActive: {
    borderColor: '#F472B6',
    backgroundColor: 'rgba(244,114,182,0.2)',
  },
  miniChip: {
    paddingHorizontal: 9,
    height: 28,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniChipActive: {
    borderColor: '#F5D28A',
    backgroundColor: 'rgba(245,210,138,0.22)',
  },
  miniTxt: {
    color: '#FFF4FA',
    fontSize: 11,
    fontWeight: '700',
  },
  dividerV: {
    width: 1,
    height: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  barLabel: {
    color: '#D8B8D0',
    fontSize: 11,
    fontWeight: '700',
  },
  paperChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    height: 28,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  paperChipActive: {
    borderColor: '#F5D28A',
    backgroundColor: 'rgba(245,210,138,0.2)',
  },
  paperDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  stickerChip: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(245,210,138,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  stickerChipActive: {
    borderColor: '#F5D28A',
    backgroundColor: 'rgba(245,210,138,0.34)',
  },
  stickerTxt: {
    color: '#F5D28A',
    fontSize: 15,
  },
  canvasFrame: {
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 210, 138, 0.34)',
  },
  canvasHint: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  canvasHintTxt: {
    color: 'rgba(255,240,248,0.42)',
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  saveBtn: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  saveGrad: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  saveTxt: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});

export default RealPaintStudioModal;
