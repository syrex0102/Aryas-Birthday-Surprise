import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import type Svg from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { ensureAppSubdirectory } from '@/services/storage/safeFilePaths';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';
import {
  CANVAS_BACKGROUNDS,
  PAINT_COLORS,
  STUDIO_BRUSH_DEFINITIONS,
  type BrushStyle,
  type CanvasPresetId,
  type CustomColorPalette,
  type CustomStickerCollection,
  type CustomStickerItem,
  type DrawShapeKind,
  type PaintDocumentData,
  type PaintPoint,
  type PaintShapeItem,
  type PaintStickerItem,
  type PaintStrokeItem,
  type PaintTextItem,
  type StudioBrushSettings,
  type StudioGradientSpec,
  type StudioGuideSettings,
  type StudioReferenceImage,
  type StudioTemplateId,
  type StudioToolMode,
} from '@/components/gallery/studio/studioTypes';
import {
  addStudioLayer,
  applyGridSnapPoint,
  applyRulerConstraintPoint,
  buildSmoothPath,
  buildTimelapseReplayDoc,
  computeBrushStrokeWidth,
  createDocumentFromTemplate,
  decimateLivePreviewPoints,
  deleteStudioLayer,
  duplicateStudioLayer,
  expandSymmetryPointLists,
  exportDocumentToSvgMarkup,
  flattenDocView,
  generateStippleDotsForPoints,
  hitTestLayerObject,
  makeStudioId,
  mergeStudioLayerDown,
  normalizeLegacyBrush,
  normalizePaintDocument,
  renameStudioLayer,
  reorderStudioLayer,
  sampleCanvasColorAtPoint,
  screenPointToCanvasPoint,
  smoothPointerPoints,
  transformSelectedObject,
  trySnapFreehandToShape,
  updateStudioLayerFlags,
  type SelectedStudioObject,
} from '@/components/gallery/studio/studioEngine';
import {
  LiveStrokeOverlayHost,
  PaintCanvasSvg,
  type LiveStrokeOverlayHandle,
} from '@/components/gallery/studio/PaintCanvasSvg';
import {
  StudioBrushModal,
  StudioColorModal,
  StudioExtrasModal,
  StudioGuidesAndCanvasModal,
} from '@/components/gallery/studio/StudioSubPanels';
import { StudioLayersModal } from '@/components/gallery/studio/StudioSubPanels';
import {
  buildCustomStickerPathsFromLayer,
  clearStudioRecoveryDraft,
  loadCustomStickerCollections,
  loadStudioPalettes,
  saveCustomStickerCollections,
  saveStudioPalettes,
  saveStudioRecoveryDraft,
} from '@/services/gallery/galleryDrawingsStore';

export { CANVAS_BACKGROUNDS, PAINT_COLORS, buildSmoothPath };
export type { BrushStyle, DrawShapeKind, PaintDocumentData, PaintPoint, PaintShapeItem, PaintStickerItem, PaintStrokeItem };
export type PaintToolMode = StudioToolMode;

const STICKERS = ['♥', '★', '✦', '❀', '☾', '✨', '🌹', '🦋', '♫', '∞'] as const;

const TOOL_ITEMS: ReadonlyArray<{ id: StudioToolMode; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { id: 'ink', label: 'Ink', icon: 'brush-outline' },
  { id: 'pencil', label: 'Pencil', icon: 'pencil-outline' },
  { id: 'fineliner', label: 'Fine', icon: 'create-outline' },
  { id: 'marker', label: 'Marker', icon: 'color-wand-outline' },
  { id: 'watercolor', label: 'Water', icon: 'rainy-outline' },
  { id: 'oil', label: 'Oil', icon: 'color-palette-outline' },
  { id: 'charcoal', label: 'Grain', icon: 'contrast-outline' },
  { id: 'highlighter', label: 'Glow', icon: 'sunny-outline' },
  { id: 'airbrush', label: 'Spray', icon: 'water-outline' },
  { id: 'neon', label: 'Neon', icon: 'flash-outline' },
  { id: 'textured', label: 'Bristle', icon: 'layers-outline' },
  { id: 'eraser', label: 'Eraser', icon: 'backspace-outline' },
  { id: 'fill', label: 'Fill', icon: 'color-fill-outline' },
  { id: 'eyedropper', label: 'Dropper', icon: 'eyedrop-outline' },
  { id: 'select', label: 'Select', icon: 'move-outline' },
  { id: 'hand', label: 'Pan', icon: 'hand-left-outline' },
  { id: 'line', label: 'Line', icon: 'remove-outline' },
  { id: 'circle', label: 'Circle', icon: 'ellipse-outline' },
  { id: 'rect', label: 'Box', icon: 'square-outline' },
  { id: 'heart', label: 'Heart', icon: 'heart-outline' },
  { id: 'star', label: 'Star', icon: 'star-outline' },
  { id: 'arrow', label: 'Arrow', icon: 'arrow-forward-outline' },
  { id: 'text', label: 'Text', icon: 'text-outline' },
  { id: 'sticker', label: 'Sticker', icon: 'happy-outline' },
];

export function PaintCanvasRenderer({
  data,
  showGridOverride,
  patternIdSuffix = 'view',
}: {
  data: PaintDocumentData;
  showGridOverride?: boolean;
  patternIdSuffix?: string;
}) {
  const patched = useMemo(() => {
    if (showGridOverride === undefined) return data;
    return {
      ...data,
      showGrid: showGridOverride,
      guides: { ...(data.guides ?? {}), gridEnabled: showGridOverride },
    };
  }, [data, showGridOverride]);

  return <PaintCanvasSvg data={patched} showGuides={Boolean(patched.showGrid)} patternIdSuffix={patternIdSuffix} />;
}

interface RealPaintStudioProps {
  visible: boolean;
  title?: string;
  saveLabel?: string;
  initialData?: PaintDocumentData | null;
  drawingId?: string;
  onClose: () => void;
  onSave: (data: PaintDocumentData, editedTitle?: string) => void | Promise<void>;
  onShareWithPartner?: (data: PaintDocumentData, editedTitle?: string) => void | Promise<void>;
}

export function RealPaintStudioModal({
  visible,
  title = 'Diary Paint Studio',
  saveLabel = 'Save Artwork',
  initialData,
  drawingId,
  onClose,
  onSave,
  onShareWithPartner,
}: RealPaintStudioProps) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { runWithExternalActivity } = usePrivateAccess();
  const theme = useSanctuaryTheme();
  const svgRef = useRef<Svg | null>(null);

  const [studioTitle, setStudioTitle] = useState(title);
  const [advancedDrawerOpen, setAdvancedDrawerOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const [doc, setDoc] = useState<PaintDocumentData>(() => normalizePaintDocument(initialData));
  const [undoStack, setUndoStack] = useState<PaintDocumentData[]>([]);
  const [redoStack, setRedoStack] = useState<PaintDocumentData[]>([]);

  const [tool, setTool] = useState<StudioToolMode>('ink');
  const [activeBrush, setActiveBrush] = useState<BrushStyle>('ink');
  const [lastDrawBrush, setLastDrawBrush] = useState<BrushStyle>('ink');
  const [color, setColor] = useState<string>('#FF5AA8');
  const [recentColors, setRecentColors] = useState<string[]>(['#FF5AA8', '#F5D28A', '#38BDF8']);
  const [favoriteColors, setFavoriteColors] = useState<string[]>(['#FF5AA8', '#F5D28A']);
  const [palettes, setPalettes] = useState<CustomColorPalette[]>([]);
  const [stickerCollections, setStickerCollections] = useState<CustomStickerCollection[]>([]);
  const [strokeGradient, setStrokeGradient] = useState<StudioGradientSpec>({
    enabled: false,
    startColor: '#FF5AA8',
    endColor: '#38BDF8',
    angleDeg: 45,
  });
  const [brushSettings, setBrushSettings] = useState<StudioBrushSettings>({
    size: 6,
    opacity: 1,
    smoothing: 0.65,
    spacing: 1,
    textureIntensity: 0.3,
    pressureSensitive: true,
  });

  const [activeSticker, setActiveSticker] = useState<string>('♥');
  const [shapeFilled, setShapeFilled] = useState(false);

  // Canvas viewport transform (zoom/pan/rotation without modifying artwork!)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [canvasRotDeg, setCanvasRotDeg] = useState(0);

  // Sub-modals
  const [layersOpen, setLayersOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [brushModalOpen, setBrushModalOpen] = useState(false);
  const [guidesOpen, setGuidesOpen] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);

  // Inline text prompt modal
  const [textPromptPt, setTextPromptPt] = useState<PaintPoint | null>(null);
  const [textDraft, setTextDraft] = useState('');

  // Selection state
  const [selectedObj, setSelectedObj] = useState<SelectedStudioObject | null>(null);

  // Timelapse replay state
  const [timelapseOpen, setTimelapseOpen] = useState(false);
  const [timelapsePlaying, setTimelapsePlaying] = useState(false);
  const [timelapseSpeed, setTimelapseSpeed] = useState<1 | 2 | 4>(2);
  const [timelapseIdx, setTimelapseIdx] = useState(0);

  // Live eraser preview only (non-eraser live strokes/shapes/cursor live inside LiveStrokeOverlayHost!)
  const [eraserLiveStroke, setEraserLiveStroke] = useState<PaintStrokeItem | null>(null);
  const liveOverlayRef = useRef<LiveStrokeOverlayHandle | null>(null);
  const stageViewRef = useRef<ViewInstance | null>(null);
  const stageCenterRef = useRef<{ x: number; y: number } | null>(null);
  const dirtyRef = useRef(false);
  const selectStartDocRef = useRef<PaintDocumentData | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportTransparentFlag, setExportTransparentFlag] = useState(false);

  // Switch Android screen to true horizontal landscape while Paint Studio is open
  // and cleanly restore portrait without restarting the Activity (handled by configChanges).
  useEffect(() => {
    if (!visible) return;
    void AaruAudioSystem.setScreenOrientation('landscape');
    return () => {
      void AaruAudioSystem.setScreenOrientation('portrait');
    };
  }, [visible]);

  const leftDockW = 60;
  const rightDrawerW = advancedDrawerOpen ? Math.min(238, Math.max(196, Math.round(winW * 0.28))) : 0;
  const topBarH = 44;
  const bottomStripH = 44;

  const canvasBox = useMemo(() => {
    const aspect = (doc.canvasWidth ?? 1280) / Math.max(1, doc.canvasHeight ?? 720);
    const maxW = Math.max(220, winW - Math.max(insets.left, 10) - Math.max(insets.right, 10) - leftDockW - rightDrawerW - 22);
    const maxH = Math.max(180, winH - Math.max(insets.top, 6) - Math.max(insets.bottom, 6) - topBarH - bottomStripH - 22);
    let w = maxW;
    let h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    return { width: Math.round(w), height: Math.round(h) };
  }, [doc.canvasHeight, doc.canvasWidth, insets.bottom, insets.left, insets.right, insets.top, leftDockW, rightDrawerW, winH, winW]);

  const canvasBoxRef = useRef(canvasBox);
  canvasBoxRef.current = canvasBox;

  const measureStageCenter = useCallback(() => {
    stageViewRef.current?.measureInWindow((wx, wy, w, h) => {
      if (Number.isFinite(wx) && Number.isFinite(wy) && w > 0 && h > 0) {
        stageCenterRef.current = { x: wx + w * 0.5, y: wy + h * 0.5 };
      }
    });
  }, []);

  const toCanvasCoords = useCallback(
    (pageX: number, pageY: number, fallbackLocX?: number, fallbackLocY?: number): PaintPoint => {
      const cw = docRef.current.canvasWidth ?? 1280;
      const ch = docRef.current.canvasHeight ?? 720;
      const box = canvasBoxRef.current;
      const center = stageCenterRef.current;
      const g = gestureRef.current;
      if (center) {
        return screenPointToCanvasPoint({
          pageX,
          pageY,
          stageCenterX: center.x,
          stageCenterY: center.y,
          boxWidth: box.width,
          boxHeight: box.height,
          canvasWidth: cw,
          canvasHeight: ch,
          panX: g.panStart.x,
          panY: g.panStart.y,
          zoom: g.zoomStart,
          rotationDeg: g.rotDeg,
        });
      }
      const lx = fallbackLocX ?? 0;
      const ly = fallbackLocY ?? 0;
      const sx = cw / Math.max(1, box.width);
      const sy = ch / Math.max(1, box.height);
      return {
        x: Math.max(0, Math.min(cw, lx * sx)),
        y: Math.max(0, Math.min(ch, ly * sy)),
      };
    },
    [],
  );

  // Hydrate studio palettes, custom stickers, and reset undo when modal opens
  useEffect(() => {
    if (!visible) return;
    dirtyRef.current = false;
    selectStartDocRef.current = null;
    setStudioTitle(title);
    setDoc(normalizePaintDocument(initialData));
    setUndoStack([]);
    setRedoStack([]);
    setSelectedObj(null);
    setEraserLiveStroke(null);
    liveOverlayRef.current?.clear();
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setCanvasRotDeg(0);
    setAdvancedDrawerOpen(false);
    void loadStudioPalettes().then(setPalettes);
    void loadCustomStickerCollections().then(setStickerCollections);
  }, [initialData, title, visible]);

  // Crash-safe debounced draft autosave (only when dirty and NOT mid-stroke!)
  useEffect(() => {
    if (!visible || !dirtyRef.current) return;
    const timer = setTimeout(() => {
      if (touchActiveRef.current || !dirtyRef.current) return;
      void saveStudioRecoveryDraft({
        drawingId,
        title,
        savedAtIso: new Date().toISOString(),
        data: doc,
      });
    }, 3500);
    return () => clearTimeout(timer);
  }, [doc, drawingId, title, visible]);

  // Timelapse replay interval
  useEffect(() => {
    const total = (doc.timelapse ?? []).length;
    if (!timelapseOpen || !timelapsePlaying || total === 0) return;
    const timer = setInterval(() => {
      setTimelapseIdx((prev) => {
        if (prev >= total) {
          setTimelapsePlaying(false);
          return total;
        }
        return prev + 1;
      });
    }, Math.round(280 / timelapseSpeed));
    return () => clearInterval(timer);
  }, [doc.timelapse, timelapseOpen, timelapsePlaying, timelapseSpeed]);

  const docRef = useRef(doc);
  docRef.current = doc;

  const commitDocMutation = useCallback((nextDoc: PaintDocumentData, overrideUndoSnapshot?: PaintDocumentData) => {
    dirtyRef.current = true;
    setUndoStack((u) => [...u.slice(-27), overrideUndoSnapshot ?? docRef.current]);
    setRedoStack([]);
    setDoc(flattenDocView(nextDoc));
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const restored = prev[prev.length - 1];
      setRedoStack((r) => [docRef.current, ...r.slice(0, 34)]);
      setDoc(restored);
      setSelectedObj(null);
      triggerGentleHaptic('light');
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const [nextDoc, ...rest] = prev;
      setUndoStack((u) => [...u.slice(-34), docRef.current]);
      setDoc(nextDoc);
      triggerGentleHaptic('light');
      return rest;
    });
  }, []);

  const pushColorChoice = useCallback((hex: string) => {
    setColor(hex);
    setRecentColors((prev) => [hex, ...prev.filter((c) => c !== hex)].slice(0, 12));
  }, []);

  const activeLayer = useMemo(
    () => (doc.layers ?? []).find((l) => l.id === doc.activeLayerId) ?? doc.layers?.[0],
    [doc.activeLayerId, doc.layers],
  );

  // Gesture refs for 60/120fps responsive canvas input
  const gestureRef = useRef<{
    tool: StudioToolMode;
    brush: BrushStyle;
    color: string;
    gradient: StudioGradientSpec;
    brushSettings: StudioBrushSettings;
    shapeFilled: boolean;
    activeSticker: string;
    guides: StudioGuideSettings;
    selectedObj: SelectedStudioObject | null;
    panStart: { x: number; y: number };
    zoomStart: number;
    rotDeg: number;
  }>({
    tool,
    brush: activeBrush,
    color,
    gradient: strokeGradient,
    brushSettings,
    shapeFilled,
    activeSticker,
    guides: {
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
      ...(doc.guides ?? {}),
    },
    selectedObj,
    panStart: pan,
    zoomStart: zoom,
    rotDeg: canvasRotDeg,
  });
  gestureRef.current = {
    tool,
    brush: activeBrush,
    color,
    gradient: strokeGradient,
    brushSettings,
    shapeFilled,
    activeSticker,
    guides: {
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
      ...(doc.guides ?? {}),
    },
    selectedObj,
    panStart: pan,
    zoomStart: zoom,
    rotDeg: canvasRotDeg,
  };

  const rawPointsRef = useRef<PaintPoint[]>([]);
  const shapeOriginRef = useRef<PaintPoint | null>(null);
  const liveShapeRef = useRef<PaintShapeItem | null>(null);
  const dragPrevRef = useRef<PaintPoint | null>(null);
  const pendingSelectDragRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const touchModeRef = useRef<'idle' | 'draw' | 'pan' | 'pinch' | 'select-drag'>('idle');
  const touchActiveRef = useRef<boolean>(false);
  const pinchStartDistRef = useRef<number>(0);
  const pinchStartMidRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pinchStartPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pinchStartZoomRef = useRef<number>(1);
  const drawRafRef = useRef<number | null>(null);

  const cancelPendingDrawRaf = useCallback(() => {
    if (drawRafRef.current !== null) {
      cancelAnimationFrame(drawRafRef.current);
      drawRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      touchActiveRef.current = false;
      if (drawRafRef.current !== null) {
        cancelAnimationFrame(drawRafRef.current);
        drawRafRef.current = null;
      }
    };
  }, []);

  const isBrushTool = (m: StudioToolMode): m is BrushStyle =>
    STUDIO_BRUSH_DEFINITIONS.some((d) => d.id === m) || m === 'pen' || m === 'brush' || m === 'spray';

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !timelapseOpen,
        onMoveShouldSetPanResponder: () => !timelapseOpen,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt, gs) => {
          measureStageCenter();
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            touchModeRef.current = 'pinch';
            touchActiveRef.current = false;
            cancelPendingDrawRaf();
            pinchStartDistRef.current = Math.hypot(
              touches[0].pageX - touches[1].pageX,
              touches[0].pageY - touches[1].pageY,
            );
            pinchStartMidRef.current = {
              x: (touches[0].pageX + touches[1].pageX) * 0.5,
              y: (touches[0].pageY + touches[1].pageY) * 0.5,
            };
            pinchStartPanRef.current = { ...gestureRef.current.panStart };
            pinchStartZoomRef.current = gestureRef.current.zoomStart;
            rawPointsRef.current = [];
            setEraserLiveStroke(null);
            liveOverlayRef.current?.clear();
            return;
          }

          const g = gestureRef.current;
          if (g.tool === 'hand') {
            touchModeRef.current = 'pan';
            dragPrevRef.current = { x: gs.dx, y: gs.dy };
            return;
          }

          const ptRaw = toCanvasCoords(
            evt.nativeEvent.pageX,
            evt.nativeEvent.pageY,
            evt.nativeEvent.locationX,
            evt.nativeEvent.locationY,
          );
          const cw = docRef.current.canvasWidth ?? 1280;
          const ch = docRef.current.canvasHeight ?? 720;

          if (g.tool === 'fill') {
            commitDocMutation({ ...docRef.current, canvasBg: g.color, transparentBg: false });
            triggerGentleHaptic('light');
            touchModeRef.current = 'idle';
            return;
          }

          if (g.tool === 'eyedropper') {
            const sampled = sampleCanvasColorAtPoint(docRef.current, ptRaw.x, ptRaw.y);
            pushColorChoice(sampled);
            setTool(lastDrawBrush);
            triggerGentleHaptic('success');
            touchModeRef.current = 'idle';
            return;
          }

          if (g.tool === 'text') {
            setTextPromptPt(ptRaw);
            setTextDraft('');
            touchModeRef.current = 'idle';
            return;
          }

          const curLay = (docRef.current.layers ?? []).find((l) => l.id === docRef.current.activeLayerId);
          if (!curLay || curLay.locked || !curLay.visible) {
            Alert.alert('Layer Locked or Hidden', 'Select an unlocked visible layer to draw.');
            touchModeRef.current = 'idle';
            return;
          }

          if (g.tool === 'select') {
            const hit = hitTestLayerObject(docRef.current, curLay.id, ptRaw.x, ptRaw.y);
            setSelectedObj(hit);
            dragPrevRef.current = ptRaw;
            selectStartDocRef.current = hit ? docRef.current : null;
            touchModeRef.current = hit ? 'select-drag' : 'idle';
            return;
          }

          if (g.tool === 'sticker') {
            const item: PaintStickerItem = {
              id: makeStudioId('stk'),
              glyph: g.activeSticker,
              x: ptRaw.x,
              y: ptRaw.y,
              size: Math.max(26, g.brushSettings.size * 3.5),
              color: g.color,
            };
            const nextLayers = (docRef.current.layers ?? []).map((l) =>
              l.id === curLay.id ? { ...l, stickers: [...l.stickers, item] } : l,
            );
            const ev = {
              id: makeStudioId('ev'),
              atMs: Date.now(),
              layerId: curLay.id,
              layerName: curLay.name,
              op: 'sticker' as const,
              payload: item,
            };
            commitDocMutation({
              ...docRef.current,
              layers: nextLayers,
              timelapse: [...(docRef.current.timelapse ?? []), ev],
            });
            triggerGentleHaptic('light');
            touchModeRef.current = 'idle';
            return;
          }

          touchModeRef.current = 'draw';
          let pt = applyGridSnapPoint(ptRaw, g.guides.snapToGrid, g.guides.gridSize);
          if (g.guides.rulerEnabled) {
            pt = applyRulerConstraintPoint(pt, cw, ch, g.guides.rulerAngleDeg, g.guides.rulerPositionYRatio);
          }
          pt.force = typeof evt.nativeEvent.force === 'number' ? evt.nativeEvent.force : undefined;

          if (g.tool === 'line' || g.tool === 'circle' || g.tool === 'rect' || g.tool === 'heart' || g.tool === 'star' || g.tool === 'arrow') {
            cancelPendingDrawRaf();
            touchActiveRef.current = true;
            shapeOriginRef.current = pt;
            const initShape: PaintShapeItem = {
              id: 'live',
              kind: 'shape',
              shape: g.tool,
              x1: pt.x,
              y1: pt.y,
              x2: pt.x,
              y2: pt.y,
              color: g.color,
              width: g.brushSettings.size,
              opacity: g.brushSettings.opacity,
              filled: g.shapeFilled,
            };
            liveShapeRef.current = initShape;
            liveOverlayRef.current?.update({
              liveShape: initShape,
              cursor: { x: pt.x, y: pt.y, radius: Math.max(4, g.brushSettings.size * 0.6), color: g.color },
            });
            return;
          }

          cancelPendingDrawRaf();
          touchActiveRef.current = true;
          rawPointsRef.current = [pt];
          const bStyle: BrushStyle = isBrushTool(g.tool) ? normalizeLegacyBrush(g.tool) : g.brush;
          const baseStroke: PaintStrokeItem = {
            id: 'live',
            kind: 'stroke',
            style: bStyle,
            d: buildSmoothPath([pt]),
            points: [pt],
            color: g.color,
            gradient: g.gradient.enabled ? g.gradient : undefined,
            width: g.brushSettings.size,
            opacity: g.brushSettings.opacity,
            sprayDots:
              bStyle === 'airbrush' || bStyle === 'charcoal'
                ? generateStippleDotsForPoints([pt], bStyle, g.brushSettings.size, g.brushSettings.textureIntensity, 240)
                : undefined,
          };
          if (bStyle === 'eraser') {
            setEraserLiveStroke(baseStroke);
            liveOverlayRef.current?.update({
              cursor: { x: pt.x, y: pt.y, radius: Math.max(6, g.brushSettings.size * 0.6), color: '#FFFFFF', isEraser: true },
            });
          } else {
            liveOverlayRef.current?.update({
              liveStroke: baseStroke,
              cursor: { x: pt.x, y: pt.y, radius: Math.max(4, g.brushSettings.size * 0.6), color: g.color },
            });
          }
        },

        onPanResponderMove: (evt, gs) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            const dist = Math.hypot(
              touches[0].pageX - touches[1].pageX,
              touches[0].pageY - touches[1].pageY,
            );
            const midX = (touches[0].pageX + touches[1].pageX) * 0.5;
            const midY = (touches[0].pageY + touches[1].pageY) * 0.5;
            if (touchModeRef.current !== 'pinch') {
              touchModeRef.current = 'pinch';
              touchActiveRef.current = false;
              cancelPendingDrawRaf();
              pinchStartDistRef.current = dist;
              pinchStartMidRef.current = { x: midX, y: midY };
              pinchStartPanRef.current = { ...gestureRef.current.panStart };
              pinchStartZoomRef.current = gestureRef.current.zoomStart;
              rawPointsRef.current = [];
              shapeOriginRef.current = null;
              liveShapeRef.current = null;
              setEraserLiveStroke(null);
              liveOverlayRef.current?.clear();
            } else if (pinchStartDistRef.current > 10) {
              const factor = dist / pinchStartDistRef.current;
              const nextZoom = Math.min(3.5, Math.max(0.55, Number((pinchStartZoomRef.current * factor).toFixed(2))));
              setZoom(nextZoom);
              setPan({
                x: Math.round(pinchStartPanRef.current.x + (midX - pinchStartMidRef.current.x)),
                y: Math.round(pinchStartPanRef.current.y + (midY - pinchStartMidRef.current.y)),
              });
            }
            return;
          }

          const g = gestureRef.current;
          if (touchModeRef.current === 'pan') {
            setPan({
              x: Math.round(g.panStart.x + gs.dx * 0.72),
              y: Math.round(g.panStart.y + gs.dy * 0.72),
            });
            return;
          }

          const ptRaw = toCanvasCoords(
            evt.nativeEvent.pageX,
            evt.nativeEvent.pageY,
            evt.nativeEvent.locationX,
            evt.nativeEvent.locationY,
          );
          const cw = docRef.current.canvasWidth ?? 1280;
          const ch = docRef.current.canvasHeight ?? 720;

          if (touchModeRef.current === 'select-drag' && g.selectedObj && dragPrevRef.current) {
            const dx = ptRaw.x - dragPrevRef.current.x;
            const dy = ptRaw.y - dragPrevRef.current.y;
            dragPrevRef.current = ptRaw;
            pendingSelectDragRef.current = {
              dx: pendingSelectDragRef.current.dx + dx,
              dy: pendingSelectDragRef.current.dy + dy,
            };
            if (drawRafRef.current === null) {
              drawRafRef.current = requestAnimationFrame(() => {
                drawRafRef.current = null;
                const delta = pendingSelectDragRef.current;
                pendingSelectDragRef.current = { dx: 0, dy: 0 };
                const sel = gestureRef.current.selectedObj;
                if (!sel || (delta.dx === 0 && delta.dy === 0)) return;
                setDoc((prev) => transformSelectedObject(prev, sel, delta));
              });
            }
            return;
          }

          if (touchModeRef.current !== 'draw') return;

          let pt = applyGridSnapPoint(ptRaw, g.guides.snapToGrid, g.guides.gridSize);
          if (g.guides.rulerEnabled) {
            pt = applyRulerConstraintPoint(pt, cw, ch, g.guides.rulerAngleDeg, g.guides.rulerPositionYRatio);
          }
          pt.force = typeof evt.nativeEvent.force === 'number' ? evt.nativeEvent.force : undefined;

          if (shapeOriginRef.current && (g.tool === 'line' || g.tool === 'circle' || g.tool === 'rect' || g.tool === 'heart' || g.tool === 'star' || g.tool === 'arrow')) {
            const nextShape: PaintShapeItem = {
              id: 'live',
              kind: 'shape',
              shape: g.tool,
              x1: shapeOriginRef.current.x,
              y1: shapeOriginRef.current.y,
              x2: pt.x,
              y2: pt.y,
              color: g.color,
              width: g.brushSettings.size,
              opacity: g.brushSettings.opacity,
              filled: g.shapeFilled,
            };
            liveShapeRef.current = nextShape;
            if (drawRafRef.current === null) {
              drawRafRef.current = requestAnimationFrame(() => {
                drawRafRef.current = null;
                if (!touchActiveRef.current || !liveShapeRef.current) return;
                const curS = liveShapeRef.current;
                liveOverlayRef.current?.update({
                  liveShape: curS,
                  cursor: { x: curS.x2, y: curS.y2, radius: Math.max(4, curS.width * 0.6), color: curS.color },
                });
              });
            }
            return;
          }

          const pts = rawPointsRef.current;
          const lastPt = pts[pts.length - 1];
          const minStep = Math.max(1.8, g.brushSettings.spacing * 1.45);
          if (lastPt && Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) < minStep) return;
          pts.push(pt);

          if (drawRafRef.current === null) {
            drawRafRef.current = requestAnimationFrame(() => {
              drawRafRef.current = null;
              if (!touchActiveRef.current) return;
              const activePts = rawPointsRef.current;
              if (activePts.length === 0) return;
              const gg = gestureRef.current;
              const cwCur = docRef.current.canvasWidth ?? 1280;
              const chCur = docRef.current.canvasHeight ?? 720;
              const previewPts = decimateLivePreviewPoints(activePts, 175);
              const smoothed = smoothPointerPoints(previewPts, gg.brushSettings.smoothing);
              const bStyle: BrushStyle = isBrushTool(gg.tool) ? normalizeLegacyBrush(gg.tool) : gg.brush;
              const width = computeBrushStrokeWidth(gg.brushSettings.size, smoothed, gg.brushSettings.pressureSensitive);
              const symLists = expandSymmetryPointLists(smoothed, cwCur, chCur, gg.guides.symmetry);
              const liveDotCap = Math.max(110, Math.floor(380 / Math.max(1, symLists.length)));
              const tip = smoothed[smoothed.length - 1];
              const makeStrokeObj = (list: PaintPoint[], id: string): PaintStrokeItem => ({
                id,
                kind: 'stroke',
                style: bStyle,
                d: buildSmoothPath(list),
                points: list,
                color: gg.color,
                gradient: gg.gradient.enabled ? gg.gradient : undefined,
                width,
                opacity: gg.brushSettings.opacity,
                sprayDots:
                  bStyle === 'airbrush' || bStyle === 'charcoal'
                    ? generateStippleDotsForPoints(list, bStyle, width, gg.brushSettings.textureIntensity, liveDotCap)
                    : undefined,
              });
              if (bStyle === 'eraser') {
                setEraserLiveStroke(makeStrokeObj(symLists[0], 'live'));
                liveOverlayRef.current?.update({
                  cursor: { x: tip.x, y: tip.y, radius: Math.max(6, width * 0.6), color: '#FFFFFF', isEraser: true },
                });
              } else {
                liveOverlayRef.current?.update({
                  liveStroke: makeStrokeObj(symLists[0], 'live'),
                  liveSymmetryStrokes: symLists.slice(1).map((sl, si) => makeStrokeObj(sl, `sym-${si}`)),
                  cursor: { x: tip.x, y: tip.y, radius: Math.max(4, width * 0.55), color: gg.color },
                });
              }
            });
          }
        },

        onPanResponderRelease: () => {
          touchActiveRef.current = false;
          cancelPendingDrawRaf();
          const mode = touchModeRef.current;
          touchModeRef.current = 'idle';
          liveOverlayRef.current?.clear();
          setEraserLiveStroke(null);
          if (mode === 'pinch' || mode === 'pan') return;
          const g = gestureRef.current;
          const curLay = (docRef.current.layers ?? []).find((l) => l.id === docRef.current.activeLayerId);
          if (!curLay) return;

          if (mode === 'select-drag') {
            const delta = pendingSelectDragRef.current;
            pendingSelectDragRef.current = { dx: 0, dy: 0 };
            const preDragDoc = selectStartDocRef.current;
            selectStartDocRef.current = null;
            if (g.selectedObj && (delta.dx !== 0 || delta.dy !== 0)) {
              const adjusted = transformSelectedObject(docRef.current, g.selectedObj, delta);
              commitDocMutation(adjusted, preDragDoc ?? undefined);
            } else if (preDragDoc && preDragDoc !== docRef.current) {
              commitDocMutation(docRef.current, preDragDoc);
            }
            return;
          }

          const cw = docRef.current.canvasWidth ?? 1280;
          const ch = docRef.current.canvasHeight ?? 720;

          if (shapeOriginRef.current && (g.tool === 'line' || g.tool === 'circle' || g.tool === 'rect' || g.tool === 'heart' || g.tool === 'star' || g.tool === 'arrow')) {
            shapeOriginRef.current = null;
            const prevShape = liveShapeRef.current;
            liveShapeRef.current = null;
            if (prevShape) {
              const finalShape: PaintShapeItem = { ...prevShape, id: makeStudioId('sh') };
              const nextLayers = (docRef.current.layers ?? []).map((l) =>
                l.id === curLay.id ? { ...l, shapes: [...l.shapes, finalShape] } : l,
              );
              const ev = {
                id: makeStudioId('ev'),
                atMs: Date.now(),
                layerId: curLay.id,
                layerName: curLay.name,
                op: 'shape' as const,
                payload: finalShape,
              };
              commitDocMutation({
                ...docRef.current,
                layers: nextLayers,
                timelapse: [...(docRef.current.timelapse ?? []), ev],
              });
            }
            return;
          }

          const rawPts = rawPointsRef.current;
          rawPointsRef.current = [];
          if (rawPts.length === 0) return;

          const smoothed = smoothPointerPoints(rawPts, g.brushSettings.smoothing);
          const bStyle: BrushStyle = isBrushTool(g.tool) ? normalizeLegacyBrush(g.tool) : g.brush;
          const width = computeBrushStrokeWidth(g.brushSettings.size, smoothed, g.brushSettings.pressureSensitive);

          // Optional Auto Shape Recognition (Straight line / Circle) when Shape Snap is enabled
          if (g.guides.shapeSnap && bStyle !== 'eraser') {
            const snapped = trySnapFreehandToShape(smoothed, g.color, width, g.brushSettings.opacity);
            if (snapped) {
              const nextLayers = (docRef.current.layers ?? []).map((l) =>
                l.id === curLay.id ? { ...l, shapes: [...l.shapes, snapped] } : l,
              );
              const ev = {
                id: makeStudioId('ev'),
                atMs: Date.now(),
                layerId: curLay.id,
                layerName: curLay.name,
                op: 'shape' as const,
                payload: snapped,
              };
              commitDocMutation({
                ...docRef.current,
                layers: nextLayers,
                timelapse: [...(docRef.current.timelapse ?? []), ev],
              });
              return;
            }
          }

          const symLists = expandSymmetryPointLists(smoothed, cw, ch, g.guides.symmetry);
          const newStrokes: PaintStrokeItem[] = symLists.map((list) => ({
            id: makeStudioId('st'),
            kind: 'stroke',
            style: bStyle,
            d: buildSmoothPath(list),
            color: g.color,
            gradient: g.gradient.enabled ? g.gradient : undefined,
            width,
            opacity: g.brushSettings.opacity,
            smoothing: g.brushSettings.smoothing,
            textureIntensity: g.brushSettings.textureIntensity,
            sprayDots:
              bStyle === 'airbrush' || bStyle === 'charcoal'
                ? generateStippleDotsForPoints(list, bStyle, width, g.brushSettings.textureIntensity)
                : undefined,
          }));
          // Store lightweight stroke payloads in timelapse (no redundant points array!)
          const newEvents = newStrokes.map((st) => ({
            id: makeStudioId('ev'),
            atMs: Date.now(),
            layerId: curLay.id,
            layerName: curLay.name,
            op: 'stroke' as const,
            payload: st,
          }));
          const nextLayers = (docRef.current.layers ?? []).map((l) =>
            l.id === curLay.id ? { ...l, strokes: [...l.strokes, ...newStrokes] } : l,
          );
          commitDocMutation({
            ...docRef.current,
            layers: nextLayers,
            timelapse: [...(docRef.current.timelapse ?? []), ...newEvents].slice(-350),
          });
        },

        onPanResponderTerminate: () => {
          touchActiveRef.current = false;
          cancelPendingDrawRaf();
          pendingSelectDragRef.current = { dx: 0, dy: 0 };
          selectStartDocRef.current = null;
          touchModeRef.current = 'idle';
          rawPointsRef.current = [];
          shapeOriginRef.current = null;
          liveShapeRef.current = null;
          setEraserLiveStroke(null);
          liveOverlayRef.current?.clear();
        },
      }),
    [cancelPendingDrawRaf, commitDocMutation, lastDrawBrush, measureStageCenter, pushColorChoice, timelapseOpen, toCanvasCoords],
  );

  const handleSaveTextItem = () => {
    const trimmed = textDraft.trim();
    const pt = textPromptPt;
    setTextPromptPt(null);
    if (!trimmed || !pt || !activeLayer || activeLayer.locked) return;
    const item: PaintTextItem = {
      id: makeStudioId('txt'),
      text: trimmed.slice(0, 80),
      x: pt.x,
      y: pt.y,
      fontSize: Math.max(22, brushSettings.size * 3.8),
      color,
      fontFamily: 'serif',
      align: 'middle',
    };
    const nextLayers = (doc.layers ?? []).map((l) =>
      l.id === activeLayer.id ? { ...l, textItems: [...(l.textItems ?? []), item] } : l,
    );
    const ev = {
      id: makeStudioId('ev'),
      atMs: Date.now(),
      layerId: activeLayer.id,
      layerName: activeLayer.name,
      op: 'text' as const,
      payload: item,
    };
    commitDocMutation({ ...doc, layers: nextLayers, timelapse: [...(doc.timelapse ?? []), ev] });
    setTool(lastDrawBrush);
  };

  const handlePickReferencePhoto = async () => {
    const picked = await runWithExternalActivity('picker', async () => {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Photo Permission', 'Allow photo library access to attach a reference image.');
        return null;
      }
      return await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    });
    if (!picked || picked.canceled || !picked.assets?.[0]?.uri) return;
    commitDocMutation({
      ...doc,
      referenceImage: {
        uri: picked.assets[0].uri,
        mode: doc.referenceImage?.mode ?? 'overlay',
        visible: true,
        opacity: 0.45,
        x: 0,
        y: 0,
        scale: 1,
      },
    });
  };

  const handleExport = async (mode: 'png' | 'transparent-png' | 'svg') => {
    try {
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('Sharing is unavailable on this device.');
      }
      const cacheDir = await ensureAppSubdirectory('studio-exports', 'cache');

      if (mode === 'svg') {
        const svgMarkup = exportDocumentToSvgMarkup(doc);
        const outSvg = `${cacheDir}arya-art-${Date.now()}.svg`;
        await FileSystem.writeAsStringAsync(outSvg, svgMarkup);
        await runWithExternalActivity('share', () =>
          Sharing.shareAsync(outSvg, { mimeType: 'image/svg+xml', dialogTitle: 'Export SVG Artwork' }),
        );
        Alert.alert('Export Complete', 'SVG artwork shared cleanly.');
        return;
      }

      if (!svgRef.current) {
        Alert.alert('Export Unavailable', 'Canvas surface is still initializing. Please try again.');
        return;
      }

      const prevTransparent = doc.transparentBg;
      if (mode === 'transparent-png') {
        setExportTransparentFlag(true);
        await new Promise((r) => setTimeout(r, 80));
      }

      const base64Png = await new Promise<string>((resolve, reject) => {
        try {
          svgRef.current!.toDataURL(
            (b64) => {
              if (b64) resolve(b64);
              else reject(new Error('PNG rasterization returned empty buffer.'));
            },
            {
              width: doc.canvasWidth ?? 1280,
              height: doc.canvasHeight ?? 720,
            },
          );
        } catch (err) {
          reject(err);
        }
      });

      if (prevTransparent !== doc.transparentBg || mode === 'transparent-png') {
        setExportTransparentFlag(false);
      }

      const outPng = `${cacheDir}arya-art-${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(outPng, base64Png, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await runWithExternalActivity('share', () =>
        Sharing.shareAsync(outPng, { mimeType: 'image/png', dialogTitle: 'Export PNG Artwork' }),
      );
      Alert.alert('Export Complete', 'PNG artwork shared cleanly.');
    } catch (err) {
      setExportTransparentFlag(false);
      Alert.alert('Export Failed', err instanceof Error ? err.message : 'Unable to export artwork.');
    }
  };

  const isDirty = undoStack.length > 0 || studioTitle.trim() !== title.trim();

  const handleDone = async () => {
    setSaving(true);
    try {
      await onSave(flattenDocView(doc), studioTitle.trim() || title);
      dirtyRef.current = false;
      await clearStudioRecoveryDraft();
      triggerGentleHaptic('success');
      setSaveToast('Sketch saved ✓');
      await new Promise((r) => setTimeout(r, 320));
      setSaveToast(null);
      await AaruAudioSystem.setScreenOrientation('portrait');
      onClose();
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save artwork. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleExit = () => {
    if (!isDirty) {
      void AaruAudioSystem.setScreenOrientation('portrait');
      onClose();
      return;
    }
    Alert.alert('Unsaved Sketch Changes', 'Do you want to save your artwork before leaving Paint Studio?', [
      {
        text: 'Keep Editing',
        style: 'cancel',
      },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          void AaruAudioSystem.setScreenOrientation('portrait');
          onClose();
        },
      },
      {
        text: 'Save & Exit',
        onPress: () => void handleDone(),
      },
    ]);
  };

  const handleClearCanvas = () => {
    Alert.alert('Reset Canvas?', 'Clears all layers on the canvas (you can tap Undo if needed).', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear Canvas',
        style: 'destructive',
        onPress: () => {
          const clearedLayers = (doc.layers ?? []).map((l) => ({
            ...l,
            strokes: [],
            shapes: [],
            stickers: [],
            textItems: [],
          }));
          commitDocMutation({ ...doc, layers: clearedLayers, timelapse: [] });
          setSelectedObj(null);
          triggerGentleHaptic('medium');
        },
      },
    ]);
  };

  const handleDeleteSelectedObject = () => {
    if (!selectedObj) return;
    const nextLayers = (doc.layers ?? []).map((l) => {
      if (l.id !== selectedObj.layerId) return l;
      return {
        ...l,
        strokes: selectedObj.kind === 'stroke' ? l.strokes.filter((x) => x.id !== selectedObj.id) : l.strokes,
        shapes: selectedObj.kind === 'shape' ? l.shapes.filter((x) => x.id !== selectedObj.id) : l.shapes,
        stickers: selectedObj.kind === 'sticker' ? l.stickers.filter((x) => x.id !== selectedObj.id) : l.stickers,
        textItems:
          selectedObj.kind === 'text' ? (l.textItems ?? []).filter((x) => x.id !== selectedObj.id) : l.textItems,
      };
    });
    commitDocMutation({ ...doc, layers: nextLayers });
    setSelectedObj(null);
  };

  const displayDoc = useMemo(() => {
    if (!timelapseOpen) return doc;
    return buildTimelapseReplayDoc(doc, doc.timelapse ?? [], timelapseIdx);
  }, [doc, timelapseIdx, timelapseOpen]);

  const guidesMerged: StudioGuideSettings = {
    symmetry: 'none',
    gridEnabled: Boolean(doc.showGrid),
    gridKind: 'dots',
    gridSize: 28,
    gridOpacity: 0.25,
    snapToGrid: false,
    lineSnap: false,
    shapeSnap: false,
    rulerEnabled: false,
    rulerAngleDeg: 0,
    rulerPositionYRatio: 0.5,
    ...(doc.guides ?? {}),
  };

  return (
    <Modal visible={visible} animationType="fade" transparent={false} statusBarTranslucent onRequestClose={handleExit}>
      <LinearGradient
        colors={theme.isLight ? ['#FCE7F3', '#F5E8FF'] : ['#120420', '#090211']}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.root,
          {
            paddingTop: Math.max(insets.top, 6) + 2,
            paddingBottom: Math.max(insets.bottom, 6) + 2,
            paddingLeft: Math.max(insets.left, 10),
            paddingRight: Math.max(insets.right, 10),
          },
        ]}
      >
        {/* Sleek Horizontal Top Studio Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={handleExit}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderWidth: 1, borderColor: theme.borderSubtle }]}
            accessibilityLabel="Exit Paint Studio"
          >
            <Ionicons name="arrow-back" size={18} color={theme.textPrimary} />
          </TouchableOpacity>
          <TextInput
            value={studioTitle}
            onChangeText={setStudioTitle}
            placeholder="Sketch Title…"
            placeholderTextColor={theme.placeholderText}
            maxLength={48}
            multiline={false}
            style={[
              styles.titleEditInput,
              {
                backgroundColor: theme.surfaceInput,
                borderColor: theme.surfaceInputBorder,
                color: theme.textPrimary,
              },
            ]}
          />
          <Text style={[styles.topMeta, { color: theme.textMuted }]} numberOfLines={1}>
            {activeLayer?.name ?? 'Layer'} · {Math.round(zoom * 100)}%
          </Text>
          <TouchableOpacity
            onPress={handleUndo}
            disabled={undoStack.length === 0}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard }, undoStack.length === 0 && styles.disabled]}
            accessibilityLabel="Undo"
          >
            <Ionicons name="arrow-undo" size={16} color={theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleRedo}
            disabled={redoStack.length === 0}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard }, redoStack.length === 0 && styles.disabled]}
            accessibilityLabel="Redo"
          >
            <Ionicons name="arrow-redo" size={16} color={theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setBrushModalOpen(true)}
            style={[styles.badgeBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
            accessibilityLabel="Brush Size"
          >
            <Ionicons name="brush" size={14} color={theme.accentPrimary} />
            <Text style={[styles.badgeTxt, { color: theme.accentChipText }]}>{brushSettings.size}px</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setColorOpen(true)}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard }]}
            accessibilityLabel="Color Studio"
          >
            <View style={[styles.swatchCircle, { backgroundColor: color, borderColor: theme.textPrimary }]} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setLayersOpen(true)}
            style={[styles.badgeBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}
            accessibilityLabel="Layers"
          >
            <Ionicons name="layers-outline" size={14} color={theme.accentPrimary} />
            <Text style={[styles.badgeTxt, { color: theme.textPrimary }]}>{(doc.layers ?? []).length}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setAdvancedDrawerOpen((v) => !v)}
            style={[
              styles.iconBtn,
              { backgroundColor: advancedDrawerOpen ? theme.accentPrimary : theme.surfaceCard },
            ]}
            accessibilityLabel="Toggle Advanced Tools Panel"
          >
            <Ionicons name="options-outline" size={16} color={advancedDrawerOpen ? theme.textOnAccent : theme.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setExtrasOpen(true)}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard }]}
            accessibilityLabel="Templates Timelapse Stickers Export"
          >
            <Ionicons name="ellipsis-horizontal" size={16} color={theme.goldAccent} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void handleDone()}
            disabled={saving}
            style={[styles.saveBtn, { backgroundColor: theme.accentGradient[0] }]}
          >
            <Text style={[styles.saveTxt, { color: theme.textOnAccent }]}>
              {saving ? 'Saving…' : saveToast ?? saveLabel}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Reference Side-by-Side Banner when enabled */}
        {doc.referenceImage?.visible && doc.referenceImage.mode === 'side-by-side' && (
          <View style={[styles.refSideStrip, { backgroundColor: theme.surfaceCard }]}>
            <ExpoImage source={{ uri: doc.referenceImage.uri }} style={styles.refSideImg} contentFit="contain" />
            <Text style={[styles.refSideLabel, { color: theme.textSecondary }]}>Reference Image (Side-by-Side)</Text>
          </View>
        )}

        {/* MAIN HORIZONTAL WORKSPACE: Left Dock + Maximized Landscape Stage + Collapsible Right Inspector */}
        <View style={{ flex: 1, flexDirection: 'row', gap: 6, minHeight: 0, overflow: 'hidden' }}>
          {/* Left Compact Tool Dock */}
          <ScrollView
            style={{ width: leftDockW, flexGrow: 0 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.leftDockCol}
          >
            {TOOL_ITEMS.map((item) => {
              const active = tool === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => {
                    if (isBrushTool(item.id) && item.id !== 'eraser') {
                      setLastDrawBrush(item.id);
                      setActiveBrush(item.id);
                    }
                    setTool(item.id);
                  }}
                  style={[
                    styles.leftToolBtn,
                    { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                    active && { backgroundColor: theme.accentPrimary, borderColor: theme.accentBorder },
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={15}
                    color={active ? theme.textOnAccent : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.leftToolLbl,
                      { color: active ? theme.textOnAccent : theme.textMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Center Maximized Landscape Canvas Area */}
          <View
            ref={stageViewRef}
            onLayout={measureStageCenter}
            style={{ flex: 1, justifyContent: 'center', minWidth: 0, minHeight: 0 }}
          >
            <View style={styles.stageWrap} {...panResponder.panHandlers}>
              {(zoom !== 1 || pan.x !== 0 || pan.y !== 0 || canvasRotDeg !== 0) && (
                <TouchableOpacity
                  onPress={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                    setCanvasRotDeg(0);
                  }}
                  style={[styles.resetViewChip, { backgroundColor: theme.surfaceElevated, borderColor: theme.accentBorder }]}
                >
                  <Text style={[styles.resetViewTxt, { color: theme.accentPrimary }]}>
                    Reset View ({Math.round(zoom * 100)}%)
                  </Text>
                </TouchableOpacity>
              )}

              <View
                style={[
                  styles.canvasFrame,
                  {
                    width: canvasBox.width,
                    height: canvasBox.height,
                    borderColor: theme.borderStrong,
                    transform: [
                      { translateX: pan.x },
                      { translateY: pan.y },
                      { scale: zoom },
                      { rotate: `${canvasRotDeg}deg` },
                    ],
                  },
                ]}
              >
                <PaintCanvasSvg
                  data={displayDoc}
                  svgRef={svgRef}
                  liveStroke={eraserLiveStroke}
                  selectedObject={selectedObj}
                  showGuides={!timelapseOpen}
                  exportTransparent={exportTransparentFlag}
                  patternIdSuffix="studio-main"
                />
                <LiveStrokeOverlayHost
                  ref={liveOverlayRef}
                  canvasW={displayDoc.canvasWidth ?? 1280}
                  canvasH={displayDoc.canvasHeight ?? 720}
                  eraserColor={displayDoc.canvasBg || '#120521'}
                />

                {doc.referenceImage?.visible && doc.referenceImage.mode === 'overlay' && (
                  <ExpoImage
                    pointerEvents="none"
                    source={{ uri: doc.referenceImage.uri }}
                    style={[StyleSheet.absoluteFill, { opacity: doc.referenceImage.opacity }]}
                    contentFit="contain"
                  />
                )}
              </View>
            </View>
          </View>

          {/* Collapsible Right Advanced Panel (Hidden while drawing for max canvas!) */}
          {advancedDrawerOpen && (
            <ScrollView
              style={{ width: rightDrawerW, flexGrow: 0 }}
              contentContainerStyle={styles.rightInspectorCard}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.inspectorHeading}>Brush Studio</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                {STUDIO_BRUSH_DEFINITIONS.map((b) => (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => {
                      setActiveBrush(b.id);
                      if (b.id !== 'eraser') setLastDrawBrush(b.id);
                      setTool(b.id);
                    }}
                    style={[
                      styles.quickChip,
                      activeBrush === b.id && { backgroundColor: '#D62482' },
                    ]}
                  >
                    <Text style={styles.smallChipTxt}>{b.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inspectorHeading}>Paper & Canvas</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {CANVAS_BACKGROUNDS.map((bg) => (
                  <TouchableOpacity
                    key={bg.id}
                    onPress={() => commitDocMutation({ ...doc, canvasBg: bg.bg, transparentBg: false })}
                    style={[
                      styles.quickSwatchBtn,
                      { backgroundColor: bg.bg, width: 24, height: 24, borderRadius: 6 },
                      doc.canvasBg === bg.bg && styles.quickSwatchActive,
                    ]}
                  />
                ))}
              </View>

              <TouchableOpacity onPress={() => setGuidesOpen(true)} style={styles.inspectorActionBtn}>
                <Ionicons name="grid-outline" size={14} color="#38BDF8" />
                <Text style={styles.smallChipTxt}>Guides, Symmetry & Reference</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setLayersOpen(true)} style={styles.inspectorActionBtn}>
                <Ionicons name="layers-outline" size={14} color="#5EEAD4" />
                <Text style={styles.smallChipTxt}>Layers ({(doc.layers ?? []).length})</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setExtrasOpen(true)} style={styles.inspectorActionBtn}>
                <Ionicons name="share-outline" size={14} color="#F5D28A" />
                <Text style={styles.smallChipTxt}>Templates, Timelapse & Export</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>

        {/* Bottom Horizontal Toolbar (full width below middleRow so Left Rail never collides) */}
        <View style={styles.bottomHorizontalStrip}>
          {tool === 'sticker' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subStrip}>
              {STICKERS.map((g) => (
                <TouchableOpacity
                  key={g}
                  onPress={() => setActiveSticker(g)}
                  style={[
                    styles.stampBtn,
                    { backgroundColor: theme.surfaceCard },
                    activeSticker === g && { backgroundColor: theme.accentSoftBg, borderWidth: 1, borderColor: theme.accentPrimary },
                  ]}
                >
                  <Text style={styles.stampTxt}>{g}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subStrip}>
              {PAINT_COLORS.slice(0, 10).map((hex) => (
                <TouchableOpacity
                  key={hex}
                  onPress={() => pushColorChoice(hex)}
                  style={[
                    styles.quickSwatchBtn,
                    { backgroundColor: hex },
                    color === hex && { borderWidth: 2.5, borderColor: theme.textPrimary, transform: [{ scale: 1.12 }] },
                  ]}
                />
              ))}
              {[2, 5, 10, 18, 28].map((sz) => {
                const active = brushSettings.size === sz;
                return (
                  <TouchableOpacity
                    key={`sz-${sz}`}
                    onPress={() => setBrushSettings((b) => ({ ...b, size: sz }))}
                    style={[
                      styles.quickChip,
                      { backgroundColor: active ? theme.accentPrimary : theme.surfaceCard, borderColor: active ? theme.accentBorder : theme.borderSubtle },
                    ]}
                  >
                    <Text style={[styles.smallChipTxt, { color: active ? theme.textOnAccent : theme.textPrimary }]}>{sz}</Text>
                  </TouchableOpacity>
                );
              })}
              {[1, 0.65, 0.35].map((op) => {
                const active = Math.abs(brushSettings.opacity - op) < 0.05;
                return (
                  <TouchableOpacity
                    key={`op-${op}`}
                    onPress={() => setBrushSettings((b) => ({ ...b, opacity: op }))}
                    style={[
                      styles.quickChip,
                      { backgroundColor: active ? theme.accentSecondary : theme.surfaceCard, borderColor: theme.borderSubtle },
                    ]}
                  >
                    <Text style={[styles.smallChipTxt, { color: active ? theme.textOnAccent : theme.textPrimary }]}>
                      {Math.round(op * 100)}%
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {(tool === 'circle' || tool === 'rect' || tool === 'heart' || tool === 'star') && (
                <TouchableOpacity
                  onPress={() => setShapeFilled((v) => !v)}
                  style={[styles.quickChip, shapeFilled && { backgroundColor: theme.accentPrimary }]}
                >
                  <Text style={[styles.smallChipTxt, { color: shapeFilled ? theme.textOnAccent : theme.textPrimary }]}>
                    {shapeFilled ? 'Filled' : 'Outline'}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() =>
                  setDoc((prev) => {
                    const nextGrid = !(prev.guides?.gridEnabled ?? prev.showGrid);
                    return {
                      ...prev,
                      showGrid: nextGrid,
                      guides: { ...(prev.guides ?? {}), gridEnabled: nextGrid } as StudioGuideSettings,
                    };
                  })
                }
                onLongPress={() => setGuidesOpen(true)}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: (doc.guides?.gridEnabled ?? doc.showGrid) ? theme.accentSoftBg : theme.surfaceCard,
                    borderColor: (doc.guides?.gridEnabled ?? doc.showGrid) ? theme.accentBorder : theme.borderSubtle,
                  },
                ]}
                accessibilityLabel="Toggle Grid"
              >
                <Ionicons
                  name="grid-outline"
                  size={14}
                  color={(doc.guides?.gridEnabled ?? doc.showGrid) ? theme.accentPrimary : theme.textSecondary}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setCanvasRotDeg((r) => (r + 90) % 360)}
                style={[styles.quickChip, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
                accessibilityLabel="Rotate canvas 90 degrees"
              >
                <Ionicons name="refresh-outline" size={14} color={theme.goldAccent} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleClearCanvas}
                style={[styles.quickChip, { backgroundColor: theme.dangerTint, borderColor: theme.borderSubtle }]}
                accessibilityLabel="Clear or Reset canvas"
              >
                <Ionicons name="trash-outline" size={14} color={theme.dangerText} />
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>

        {/* Floating Selection Transform Controls when object selected */}
        {selectedObj && !timelapseOpen && (
          <View style={[styles.selectionBar, { backgroundColor: theme.surfaceElevated, borderColor: theme.accentBorder }]}>
            <Text style={[styles.selLabel, { color: theme.accentPrimary }]}>Transform:</Text>
            <TouchableOpacity
              onPress={() => commitDocMutation(transformSelectedObject(doc, selectedObj, { rotateDeltaDeg: -15 }))}
              style={[styles.selPill, { backgroundColor: theme.surfaceCard }]}
            >
              <Text style={[styles.selTxt, { color: theme.textPrimary }]}>↺ 15°</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => commitDocMutation(transformSelectedObject(doc, selectedObj, { rotateDeltaDeg: 15 }))}
              style={[styles.selPill, { backgroundColor: theme.surfaceCard }]}
            >
              <Text style={[styles.selTxt, { color: theme.textPrimary }]}>↻ 15°</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => commitDocMutation(transformSelectedObject(doc, selectedObj, { scaleFactor: 1.15 }))}
              style={[styles.selPill, { backgroundColor: theme.surfaceCard }]}
            >
              <Text style={[styles.selTxt, { color: theme.textPrimary }]}>+ Size</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => commitDocMutation(transformSelectedObject(doc, selectedObj, { scaleFactor: 0.87 }))}
              style={[styles.selPill, { backgroundColor: theme.surfaceCard }]}
            >
              <Text style={[styles.selTxt, { color: theme.textPrimary }]}>− Size</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => commitDocMutation(transformSelectedObject(doc, selectedObj, { flipH: true }))}
              style={[styles.selPill, { backgroundColor: theme.surfaceCard }]}
            >
              <Text style={[styles.selTxt, { color: theme.textPrimary }]}>Flip</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleDeleteSelectedObject}
              style={[styles.selPill, { backgroundColor: theme.dangerTint }]}
            >
              <Text style={[styles.selTxt, { color: theme.dangerText }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Interactive Timelapse Replay Bar */}
        {timelapseOpen && (
          <View style={styles.timelapseBar}>
            <TouchableOpacity
              onPress={() => {
                if (timelapseIdx >= (doc.timelapse?.length ?? 0)) setTimelapseIdx(0);
                setTimelapsePlaying((p) => !p);
              }}
              style={styles.accentChip}
            >
              <Ionicons name={timelapsePlaying ? 'pause' : 'play'} size={14} color="#FFF" />
              <Text style={styles.accentChipTxt}>{timelapsePlaying ? 'Pause' : 'Play'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setTimelapseIdx(0);
                setTimelapsePlaying(true);
              }}
              style={styles.smallChip}
            >
              <Text style={styles.smallChipTxt}>Restart</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setTimelapseSpeed((sp) => (sp === 1 ? 2 : sp === 2 ? 4 : 1))}
              style={styles.smallChip}
            >
              <Text style={styles.smallChipTxt}>{timelapseSpeed}x</Text>
            </TouchableOpacity>
            <Text style={styles.topMeta}>
              {timelapseIdx}/{(doc.timelapse ?? []).length}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setTimelapsePlaying(false);
                setTimelapseOpen(false);
              }}
              style={styles.smallChip}
            >
              <Text style={styles.smallChipTxt}>Done</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Sub-modals */}
        <StudioLayersModal
          visible={layersOpen}
          doc={doc}
          onClose={() => setLayersOpen(false)}
          onSelectLayer={(id) => setDoc((prev) => ({ ...prev, activeLayerId: id }))}
          onAddLayer={() => commitDocMutation(addStudioLayer(doc))}
          onDuplicateLayer={(id) => commitDocMutation(duplicateStudioLayer(doc, id))}
          onDeleteLayer={(id) => commitDocMutation(deleteStudioLayer(doc, id))}
          onRenameLayer={(id, name) => setDoc((prev) => renameStudioLayer(prev, id, name))}
          onReorderLayer={(from, to) => commitDocMutation(reorderStudioLayer(doc, from, to))}
          onUpdateLayerFlags={(id, patch) => setDoc((prev) => updateStudioLayerFlags(prev, id, patch))}
          onMergeDown={(id) => commitDocMutation(mergeStudioLayerDown(doc, id))}
        />

        <StudioColorModal
          visible={colorOpen}
          color={color}
          gradient={strokeGradient}
          recentColors={recentColors}
          favoriteColors={favoriteColors}
          palettes={palettes}
          onClose={() => setColorOpen(false)}
          onSelectColor={pushColorChoice}
          onChangeGradient={setStrokeGradient}
          onToggleFavoriteColor={(hex) =>
            setFavoriteColors((prev) => (prev.includes(hex) ? prev.filter((c) => c !== hex) : [hex, ...prev]))
          }
          onPickEyedropper={() => setTool('eyedropper')}
          onSavePalettes={(next) => {
            setPalettes(next);
            void saveStudioPalettes(next);
          }}
        />

        <StudioBrushModal
          visible={brushModalOpen}
          brush={activeBrush}
          settings={brushSettings}
          color={color}
          onClose={() => setBrushModalOpen(false)}
          onSelectBrush={(id) => {
            setActiveBrush(id);
            if (id !== 'eraser') setLastDrawBrush(id);
            setTool(id);
          }}
          onUpdateSettings={setBrushSettings}
        />

        <StudioGuidesAndCanvasModal
          visible={guidesOpen}
          doc={doc}
          guides={guidesMerged}
          reference={doc.referenceImage ?? null}
          onClose={() => setGuidesOpen(false)}
          onUpdateGuides={(nextGuides) =>
            setDoc((prev) => ({ ...prev, guides: nextGuides, showGrid: nextGuides.gridEnabled }))
          }
          onChangeBackground={(bg, transparent) =>
            commitDocMutation({ ...doc, canvasBg: bg, transparentBg: transparent })
          }
          onResizeCanvas={(w, h, presetId) =>
            commitDocMutation({ ...doc, canvasWidth: w, canvasHeight: h, presetId })
          }
          onPickReference={() => void handlePickReferencePhoto()}
          onUpdateReference={(nextRef) => setDoc((prev) => ({ ...prev, referenceImage: nextRef }))}
        />

        <StudioExtrasModal
          visible={extrasOpen}
          doc={doc}
          stickerCollections={stickerCollections}
          onClose={() => setExtrasOpen(false)}
          onApplyTemplate={(tpl) => {
            const tplDoc = createDocumentFromTemplate(tpl, doc.canvasWidth, doc.canvasHeight);
            commitDocMutation(tplDoc);
          }}
          onOpenTimelapse={() => {
            setTimelapseIdx(0);
            setTimelapseOpen(true);
            setTimelapsePlaying(true);
          }}
          onRestoreVersion={(verId) => {
            const found = (doc.versions ?? []).find((v) => v.id === verId);
            if (!found) return;
            commitDocMutation({
              ...doc,
              canvasBg: found.canvasBg,
              layers: found.layers,
            });
          }}
          onSaveStickerCollection={(next) => {
            setStickerCollections(next);
            void saveCustomStickerCollections(next);
          }}
          onStampCustomSticker={(item: CustomStickerItem) => {
            if (!activeLayer || activeLayer.locked) return;
            const stamped: PaintStickerItem = {
              id: makeStudioId('stk'),
              glyph: '✦',
              x: (doc.canvasWidth ?? 1280) * 0.5,
              y: (doc.canvasHeight ?? 720) * 0.5,
              size: 160,
              customSvgPaths: item.paths,
            };
            const nextLayers = (doc.layers ?? []).map((l) =>
              l.id === activeLayer.id ? { ...l, stickers: [...l.stickers, stamped] } : l,
            );
            commitDocMutation({ ...doc, layers: nextLayers });
          }}
          onConvertActiveLayerToSticker={() => {
            const paths = buildCustomStickerPathsFromLayer(activeLayer);
            if (paths.length === 0) {
              Alert.alert('Nothing on Layer', 'Draw vector strokes on the active layer first.');
              return;
            }
            const firstCol = stickerCollections[0] ?? { id: 'col-ours', name: 'Our Stickers', items: [] };
            const created: CustomStickerItem = {
              id: makeStudioId('cstk'),
              name: `${activeLayer?.name ?? 'Custom'} ${firstCol.items.length + 1}`,
              viewBoxSize: doc.canvasWidth ?? 1280,
              paths,
              createdAtIso: new Date().toISOString(),
            };
            const updatedCols = [
              { ...firstCol, items: [created, ...firstCol.items] },
              ...stickerCollections.slice(1),
            ];
            setStickerCollections(updatedCols);
            void saveCustomStickerCollections(updatedCols);
            Alert.alert('Custom Sticker Saved', `Saved "${created.name}" to ${firstCol.name}.`);
          }}
          onExportImage={(mode) => void handleExport(mode)}
          onShareWithPartner={() => {
            if (!onShareWithPartner) {
              Alert.alert('Pair Required', 'Open from Diary while unlocked & paired to send artwork to your partner.');
              return;
            }
            void Promise.resolve(onShareWithPartner(flattenDocView(doc), studioTitle.trim() || title)).then(() => {
              setExtrasOpen(false);
            });
          }}
        />

        {/* Inline Typography / Text Tool Modal */}
        <Modal visible={Boolean(textPromptPt)} transparent animationType="fade" onRequestClose={() => setTextPromptPt(null)}>
          <View style={styles.textBackdrop}>
            <View style={styles.textCard}>
              <Text style={styles.textTitle}>Add Canvas Text</Text>
              <TextInput
                value={textDraft}
                onChangeText={setTextDraft}
                placeholder="Type greeting or caption…"
                placeholderTextColor="#94A3B8"
                autoFocus
                style={styles.textInput}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity onPress={() => setTextPromptPt(null)} style={[styles.smallChip, { flex: 1, alignItems: 'center' }]}>
                  <Text style={styles.smallChipTxt}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleSaveTextItem} style={[styles.accentChip, { flex: 1, justifyContent: 'center' }]}>
                  <Text style={styles.accentChipTxt}>Place Text</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

export default RealPaintStudioModal;

const styles = StyleSheet.create({
  root: { flex: 1, gap: 6 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 42 },
  titleEditInput: {
    flex: 1,
    minWidth: 108,
    maxWidth: 210,
    height: 36,
    paddingHorizontal: 10,
    paddingVertical: 0,
    includeFontPadding: false,
    textAlignVertical: 'center',
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    color: '#FFF6FA',
    fontSize: 12.5,
    fontWeight: '800',
    borderWidth: 1,
    borderColor: 'rgba(255,160,212,0.25)',
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.35 },
  badgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(94,234,212,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(94,234,212,0.35)',
  },
  badgeTxt: { color: '#5EEAD4', fontSize: 11.5, fontWeight: '800' },
  topTitle: { color: '#FFF6FA', fontSize: 14, fontWeight: '800' },
  topMeta: { color: '#C9A4C0', fontSize: 10.5 },
  saveBtn: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#D62482',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveTxt: { color: '#FFF', fontSize: 12, fontWeight: '800' },
  leftDockCol: { gap: 5, paddingTop: 4, paddingBottom: 14 },
  leftToolBtn: {
    width: 56,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  leftToolLbl: { color: '#DFBBD2', fontSize: 9, fontWeight: '800' },
  bottomHorizontalStrip: { height: 40, justifyContent: 'center', flexShrink: 0 },
  quickSwatchBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  quickSwatchActive: { borderWidth: 2.5, borderColor: '#FFFFFF', transform: [{ scale: 1.12 }] },
  quickChip: {
    height: 28,
    paddingHorizontal: 9,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightInspectorCard: {
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,160,212,0.24)',
    gap: 8,
  },
  inspectorHeading: { color: '#F5D28A', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.8 },
  inspectorActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  refSideStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 10,
    padding: 4,
  },
  refSideImg: { width: 42, height: 42, borderRadius: 6 },
  refSideLabel: { color: '#E2E8F0', fontSize: 11.5, fontWeight: '700' },
  stageWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  resetViewChip: {
    position: 'absolute',
    top: 4,
    zIndex: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(13,0,24,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.45)',
  },
  resetViewTxt: { color: '#F5D28A', fontSize: 10.5, fontWeight: '800' },
  canvasFrame: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 160, 212, 0.34)',
  },
  selectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(20, 184, 166, 0.16)',
    borderWidth: 1,
    borderColor: '#5EEAD4',
  },
  selLabel: { color: '#5EEAD4', fontSize: 11, fontWeight: '800' },
  selPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.12)' },
  selTxt: { color: '#FFF', fontSize: 10.5, fontWeight: '700' },
  timelapseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    gap: 6,
  },
  swatchCircle: { width: 15, height: 15, borderRadius: 8, borderWidth: 1.5, borderColor: '#FFF' },
  subStrip: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 4 },
  stampBtn: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.08)' },
  stampBtnActive: { backgroundColor: 'rgba(255,90,168,0.3)', borderWidth: 1, borderColor: '#FF5AA8' },
  stampTxt: { fontSize: 17 },
  toolChipActive: { backgroundColor: '#D62482', borderColor: 'rgba(255,220,240,0.45)' },
  accentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: '#D62482',
  },
  accentChipTxt: { color: '#FFF', fontSize: 11.5, fontWeight: '800' },
  smallChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  smallChipTxt: { color: '#FFF4FA', fontSize: 11, fontWeight: '700' },
  textBackdrop: { flex: 1, backgroundColor: 'rgba(6,2,14,0.8)', justifyContent: 'center', padding: 20 },
  textCard: {
    backgroundColor: '#19072E',
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,90,168,0.35)',
  },
  textTitle: { color: '#FFF6FA', fontSize: 16, fontWeight: '800' },
  textInput: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: '#0C0318',
    color: '#FFF',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
});
