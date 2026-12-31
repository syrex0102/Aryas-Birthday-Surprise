import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Rect } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import type { PaintDocumentData } from '@/components/common/RealPaintStudio';
import { pickSafCinemaDestinationFolder } from '@/services/transfer/aryaMediaBridge';
import { BoundedIdempotencySet } from '@/services/sync/universalSyncEngine';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const CANVAS_DRAFT_KEY = 'arya_shared_canvas_draft_v1';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

interface CanvasStroke {
  id: string;
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
  authorId: string;
}

const BRUSH_COLORS = [
  '#FF6BB5',
  '#F5D28A',
  '#C084FC',
  '#7DD3FC',
  '#34D399',
  '#FFFFFF',
  '#FDA4AF',
] as const;
const BRUSH_WIDTHS = [3, 6, 11, 18] as const;
const CANVAS_BG = '#120420';
const SYNC_INTERVAL_MS = 95;
const MAX_POINTS_PER_STROKE = 180;

function pointsToSvgPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) {
    const p = pts[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.5).toFixed(1)} ${(p.y + 0.5).toFixed(1)}`;
  }
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) {
    d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
  }
  return d;
}

function SharedCanvasContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: winW } = useWindowDimensions();
  const theme = useSanctuaryTheme();
  const privateSpace = useOptionalPrivateSpace();
  const { upsertScrapbook } = useTwoPersonFeatures();

  const myId = privateSpace?.identity?.deviceId ?? 'local';
  const canvasW = Math.max(280, Math.min(winW - 32, 430));
  const canvasH = Math.round(canvasW * 1.05);

  const [strokes, setStrokes] = useState<CanvasStroke[]>([]);
  const [redoStack, setRedoStack] = useState<CanvasStroke[]>([]);
  const [brushColor, setBrushColor] = useState<string>(BRUSH_COLORS[0]);
  const [brushWidth, setBrushWidth] = useState<number>(6);
  const [eraserOn, setEraserOn] = useState(false);
  const [partnerDrawing, setPartnerDrawing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const seenRemoteEventIdsRef = useRef(new BoundedIdempotencySet(400));

  const activeStrokeIdRef = useRef<string | null>(null);
  const activeColorRef = useRef<string>(brushColor);
  const activeWidthRef = useRef<number>(brushWidth);
  activeColorRef.current = eraserOn ? CANVAS_BG : brushColor;
  activeWidthRef.current = eraserOn ? Math.max(16, brushWidth * 2) : brushWidth;

  const lastFlushAtRef = useRef(0);
  const partnerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  useEffect(() => {
    void AsyncStorage.getItem(CANVAS_DRAFT_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as CanvasStroke[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setStrokes((cur) => (cur.length === 0 ? parsed.slice(-150) : cur));
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void AsyncStorage.setItem(CANVAS_DRAFT_KEY, JSON.stringify(strokes.slice(-150))).catch(() => undefined);
    }, 350);
    return () => clearTimeout(timer);
  }, [strokes]);

  // Subscribe cleanly to partner throttled E2EE strokes & state clears/undos
  useEffect(() => {
    if (!privateSpace?.registerCanvasStrokeListener) return;
    return privateSpace.registerCanvasStrokeListener((payload) => {
      const opKey =
        typeof payload.eventId === 'string'
          ? payload.eventId
          : `${String(payload.type)}:${String(payload.strokeId ?? '')}:${Boolean(payload.final)}`;
      if (payload.final && !seenRemoteEventIdsRef.current.mark(opKey)) {
        return;
      }
      if (payload.type === 'clear') {
        setStrokes([]);
        setRedoStack([]);
        return;
      }
      if (payload.type === 'undo' && typeof payload.strokeId === 'string') {
        setStrokes((prev) => prev.filter((s) => s.id !== payload.strokeId));
        return;
      }
      if (
        payload.type === 'stroke' &&
        typeof payload.strokeId === 'string' &&
        typeof payload.color === 'string' &&
        typeof payload.width === 'number' &&
        Array.isArray(payload.points)
      ) {
        const incomingPts = (payload.points as Array<{ x: number; y: number }>)
          .slice(0, MAX_POINTS_PER_STROKE)
          .map((p) => ({
            x: Math.max(0, Math.min(1, Number(p.x) || 0)) * canvasW,
            y: Math.max(0, Math.min(1, Number(p.y) || 0)) * canvasH,
          }));
        const nextStroke: CanvasStroke = {
          id: payload.strokeId,
          color: payload.color,
          width: payload.width,
          points: incomingPts,
          authorId: typeof payload.senderDeviceId === 'string' ? payload.senderDeviceId : 'partner',
        };
        setStrokes((prev) => {
          const exists = prev.some((s) => s.id === nextStroke.id);
          return exists
            ? prev.map((s) => (s.id === nextStroke.id ? nextStroke : s))
            : [...prev.slice(-149), nextStroke];
        });
        setPartnerDrawing(true);
        if (partnerTimerRef.current) clearTimeout(partnerTimerRef.current);
        partnerTimerRef.current = setTimeout(() => setPartnerDrawing(false), 1200);
      }
    });
  }, [canvasH, canvasW, privateSpace]);

  useEffect(() => {
    return () => {
      if (partnerTimerRef.current) clearTimeout(partnerTimerRef.current);
    };
  }, []);

  const broadcastNormalizedStroke = (stroke: CanvasStroke, force: boolean) => {
    const now = Date.now();
    if (!force && now - lastFlushAtRef.current < SYNC_INTERVAL_MS) return;
    lastFlushAtRef.current = now;
    if (!privateSpace?.broadcastCanvasStroke) return;
    void privateSpace
      .broadcastCanvasStroke({
        type: 'stroke',
        strokeId: stroke.id,
        color: stroke.color,
        width: stroke.width,
        points: stroke.points.slice(-MAX_POINTS_PER_STROKE).map((p) => ({
          x: Number((p.x / canvasW).toFixed(4)),
          y: Number((p.y / canvasH).toFixed(4)),
        })),
      })
      .catch(() => undefined);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (ev) => {
          const { locationX, locationY } = ev.nativeEvent;
          const id = `${myId.slice(0, 6)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          activeStrokeIdRef.current = id;
          const fresh: CanvasStroke = {
            id,
            color: activeColorRef.current,
            width: activeWidthRef.current,
            points: [{ x: locationX, y: locationY }],
            authorId: myId,
          };
          setStrokes((prev) => [...prev.slice(-149), fresh]);
        },
        onPanResponderMove: (ev) => {
          const sid = activeStrokeIdRef.current;
          if (!sid) return;
          const { locationX, locationY } = ev.nativeEvent;
          const clampedX = Math.max(0, Math.min(canvasW, locationX));
          const clampedY = Math.max(0, Math.min(canvasH, locationY));
          setStrokes((prev) => {
            const idx = prev.findIndex((s) => s.id === sid);
            if (idx < 0) return prev;
            const cur = prev[idx];
            if (cur.points.length >= MAX_POINTS_PER_STROKE) return prev;
            const last = cur.points[cur.points.length - 1];
            if (last && Math.hypot(clampedX - last.x, clampedY - last.y) < 2.2) return prev;
            const updated: CanvasStroke = {
              ...cur,
              points: [...cur.points, { x: clampedX, y: clampedY }],
            };
            broadcastNormalizedStroke(updated, false);
            const next = [...prev];
            next[idx] = updated;
            return next;
          });
        },
        onPanResponderRelease: () => {
          const sid = activeStrokeIdRef.current;
          activeStrokeIdRef.current = null;
          if (!sid) return;
          const found = strokesRef.current.find((s) => s.id === sid);
          if (found) broadcastNormalizedStroke(found, true);
        },
        onPanResponderTerminate: () => {
          activeStrokeIdRef.current = null;
        },
      }),
    [canvasH, canvasW, myId],
  );

  const handleUndo = () => {
    const mine = [...strokes].reverse().find((s) => s.authorId === myId);
    const target = mine ?? strokes[strokes.length - 1];
    if (!target) return;
    setStrokes((prev) => prev.filter((s) => s.id !== target.id));
    setRedoStack((prev) => [...prev.slice(-24), target]);
    void privateSpace?.broadcastCanvasStroke?.({ type: 'undo', strokeId: target.id }).catch(() => undefined);
  };

  const handleRedo = () => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setStrokes((prev) => [...prev.slice(-149), last]);
    if (privateSpace?.broadcastCanvasStroke) {
      void privateSpace.broadcastCanvasStroke({
        type: 'stroke',
        strokeId: last.id,
        color: last.color,
        width: last.width,
        final: true,
        points: last.points.map((p) => ({
          x: Math.round((p.x / canvasW) * 1000) / 1000,
          y: Math.round((p.y / canvasH) * 1000) / 1000,
        })),
      }).catch(() => undefined);
    }
  };

  const handleExportSvgCopy = async () => {
    if (strokes.length === 0) {
      Alert.alert('Blank Canvas', 'Draw a stroke first before exporting.');
      return;
    }
    try {
      const pickedDir = await pickSafCinemaDestinationFolder();
      if (!pickedDir.granted || !pickedDir.treeUri) return;
      const paths = strokes
        .map(
          (s) =>
            `<path d="${pointsToSvgPath(s.points)}" stroke="${s.color}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round" fill="none" />`,
        )
        .join('\n  ');
      const svgXml = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">\n  <rect width="100%" height="100%" fill="${CANVAS_BG}" />\n  ${paths}\n</svg>`;
      const saf = FileSystem.StorageAccessFramework;
      const createdUri = await saf.createFileAsync(
        pickedDir.treeUri,
        `together-canvas-${Date.now()}.svg`,
        'image/svg+xml',
      );
      await FileSystem.writeAsStringAsync(createdUri, svgXml);
      setToast('Exported artwork to selected phone folder ✓');
      setTimeout(() => setToast(null), 2600);
    } catch {
      Alert.alert('Export Info', 'Folder export requires an Android build with Storage Access enabled.');
    }
  };

  const handleClear = () => {
    Alert.alert('Clear Shared Canvas?', 'Clears the canvas on both partner screens.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear All',
        style: 'destructive',
        onPress: () => {
          setStrokes([]);
          setRedoStack([]);
          void AsyncStorage.removeItem(CANVAS_DRAFT_KEY).catch(() => undefined);
          void privateSpace?.broadcastCanvasStroke?.({ type: 'clear' }).catch(() => undefined);
        },
      },
    ]);
  };

  const handleSaveDrawing = async () => {
    if (strokes.length === 0) {
      Alert.alert('Blank Canvas', 'Draw something sweet together before saving!');
      return;
    }
    setSaving(true);
    try {
      const layerId = `layer-${Date.now()}`;
      const mappedStrokes = strokes.map((s) => ({
        id: s.id,
        kind: 'stroke' as const,
        style: 'pen' as const,
        d: pointsToSvgPath(s.points),
        points: s.points,
        color: s.color,
        width: s.width,
        opacity: 1,
      }));
      const docData: PaintDocumentData = {
        version: 2,
        canvasBg: CANVAS_BG,
        presetId: 'square',
        canvasWidth: canvasW,
        canvasHeight: canvasH,
        showGrid: false,
        activeLayerId: layerId,
        strokes: mappedStrokes,
        stickers: [],
        layers: [
          {
            id: layerId,
            name: 'Together',
            visible: true,
            locked: false,
            opacity: 1,
            strokes: mappedStrokes,
            shapes: [],
            stickers: [],
            textItems: [],
          },
        ],
      };
      const synced = await upsertScrapbook({
        title: 'Shared Canvas Creation',
        caption: `Drawn together on ${new Date().toLocaleDateString()}`,
        dateYmd: new Date().toISOString().slice(0, 10),
        layout: 'collage',
        visibility: 'shared',
        photoIds: [],
        stickers: ['🎨', '♡'],
        sketchJson: JSON.stringify(docData),
      });
      triggerGentleHaptic('success');
      setToast(synced ? 'Saved & synced cleanly to Our Scrapbook ✓' : 'Saved to Scrapbook offline ✓');
      setTimeout(() => setToast(null), 2800);
    } finally {
      setSaving(false);
    }
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#140525', '#270A3E', '#090212'];

  return (
    <LinearGradient colors={bg} style={styles.root}>
      <ScrollView
        scrollEnabled={!activeStrokeIdRef.current}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="chevron-back" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.accentPrimary }]}>LIVE COLLABORATIVE DOODLE</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Shared Canvas</Text>
          </View>
          <TouchableOpacity
            disabled={saving}
            onPress={() => void handleSaveDrawing()}
            style={[styles.saveBtn, { backgroundColor: theme.accentGradient[0], opacity: saving ? 0.65 : 1 }]}
          >
            <Ionicons name="bookmark-outline" size={16} color={theme.textOnAccent} />
            <Text style={{ color: theme.textOnAccent, fontSize: 12.5, fontWeight: '900' }}>Save</Text>
          </TouchableOpacity>
        </View>

        {partnerDrawing ? (
          <View style={[styles.banner, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '800' }}>
              Partner is drawing live…
            </Text>
          </View>
        ) : toast ? (
          <View style={[styles.banner, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '800' }}>{toast}</Text>
          </View>
        ) : null}

        {/* Touch-locked SVG Canvas Stage */}
        <View
          {...panResponder.panHandlers}
          style={[styles.canvasBox, { width: canvasW, height: canvasH, borderColor: theme.borderStrong }]}
        >
          <Svg width={canvasW} height={canvasH}>
            <Rect x={0} y={0} width={canvasW} height={canvasH} fill={CANVAS_BG} rx={18} />
            {strokes.map((s) => (
              <Path
                key={s.id}
                d={pointsToSvgPath(s.points)}
                stroke={s.color}
                strokeWidth={s.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
          </Svg>
        </View>

        {/* Brushes & Controls */}
        <View style={[styles.toolPanel, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            {BRUSH_COLORS.map((hex) => {
              const active = !eraserOn && brushColor === hex;
              return (
                <TouchableOpacity
                  key={hex}
                  onPress={() => {
                    setEraserOn(false);
                    setBrushColor(hex);
                  }}
                  style={[
                    styles.swatch,
                    { backgroundColor: hex, borderColor: active ? '#F5D28A' : 'transparent', borderWidth: active ? 2.5 : 0 },
                  ]}
                />
              );
            })}
            <TouchableOpacity
              onPress={() => setEraserOn((v) => !v)}
              style={[styles.chip, { backgroundColor: eraserOn ? theme.accentSoftBg : theme.surfaceInput, borderColor: eraserOn ? theme.accentPrimary : theme.borderSubtle }]}
            >
              <Ionicons name="bandage-outline" size={14} color={theme.textPrimary} />
              <Text style={{ color: theme.textPrimary, fontSize: 11.5, fontWeight: '800' }}>Eraser</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {BRUSH_WIDTHS.map((w) => (
                <TouchableOpacity
                  key={w}
                  onPress={() => setBrushWidth(w)}
                  style={[styles.sizeBtn, { backgroundColor: brushWidth === w ? theme.accentSoftBg : theme.surfaceInput, borderColor: brushWidth === w ? theme.accentPrimary : theme.borderSubtle }]}
                >
                  <View style={{ width: Math.min(18, w + 4), height: Math.min(18, w + 4), borderRadius: 9, backgroundColor: theme.textPrimary }} />
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              <TouchableOpacity onPress={handleUndo} style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}>
                <Ionicons name="arrow-undo" size={14} color={theme.textPrimary} />
                <Text style={{ color: theme.textPrimary, fontSize: 11, fontWeight: '800' }}>Undo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={redoStack.length === 0}
                onPress={handleRedo}
                style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle, opacity: redoStack.length === 0 ? 0.45 : 1 }]}
              >
                <Ionicons name="arrow-redo" size={14} color={theme.textPrimary} />
                <Text style={{ color: theme.textPrimary, fontSize: 11, fontWeight: '800' }}>Redo</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleExportSvgCopy()} style={[styles.chip, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
                <Ionicons name="download-outline" size={14} color={theme.accentPrimary} />
                <Text style={{ color: theme.accentChipText, fontSize: 11, fontWeight: '800' }}>Export</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleClear} style={[styles.chip, { backgroundColor: theme.dangerTint, borderColor: 'transparent' }]}>
                <Ionicons name="trash-outline" size={14} color={theme.dangerText} />
                <Text style={{ color: theme.dangerText, fontSize: 11, fontWeight: '800' }}>Clear</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

export default function SharedCanvasScreen() {
  return (
    <PrivateContentGate sectionLabel="Shared Canvas">
      <SharedCanvasContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 25, fontWeight: '900', fontFamily: SERIF },
  saveBtn: { height: 38, paddingHorizontal: 14, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  banner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  canvasBox: { alignSelf: 'center', borderRadius: 18, borderWidth: 1.5, overflow: 'hidden', backgroundColor: CANVAS_BG },
  toolPanel: { padding: 14, borderRadius: 20, borderWidth: 1 },
  swatch: { width: 26, height: 26, borderRadius: 13 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 32, borderRadius: 10, borderWidth: 1 },
  sizeBtn: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
