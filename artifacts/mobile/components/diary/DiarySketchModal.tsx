import React, { useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';

interface DiarySketchModalProps {
  visible: boolean;
  onClose: () => void;
  onSaveSketch: (sketchFileUri: string) => void;
}

interface SketchStroke {
  d: string;
  color: string;
  width: number;
}

interface SketchSticker {
  id: string;
  glyph: string;
  x: number;
  y: number;
}

const PEN_COLORS = [
  '#F5D28A',
  '#FF8CCB',
  '#5EEAD4',
  '#FFFFFF',
  '#60A5FA',
  '#A78BFA',
  '#4ADE80',
  '#FB7185',
] as const;

const BRUSH_SIZES = [2, 4, 8] as const;
const STICKERS = ['♥', '★', '✦', '❀', '☾'] as const;
const CANVAS_BG = '#120521';

export function DiarySketchModal({ visible, onClose, onSaveSketch }: DiarySketchModalProps) {
  const [strokes, setStrokes] = useState<SketchStroke[]>([]);
  const [redoStack, setRedoStack] = useState<SketchStroke[]>([]);
  const [stickers, setStickers] = useState<SketchSticker[]>([]);
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0]);
  const [brushSize, setBrushSize] = useState<number>(4);
  const [eraserMode, setEraserMode] = useState(false);

  const activeColorRef = useRef<string>(PEN_COLORS[0]);
  const activeWidthRef = useRef<number>(4);
  activeColorRef.current = eraserMode ? CANVAS_BG : penColor;
  activeWidthRef.current = eraserMode ? Math.max(12, brushSize * 3) : brushSize;

  const currentStrokeRef = useRef<string>('');
  const [liveStroke, setLiveStroke] = useState<string>('');

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const start = `M${locationX.toFixed(1)},${locationY.toFixed(1)}`;
        currentStrokeRef.current = start;
        setLiveStroke(start);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const next = `${currentStrokeRef.current} L${locationX.toFixed(1)},${locationY.toFixed(1)}`;
        currentStrokeRef.current = next;
        setLiveStroke(next);
      },
      onPanResponderRelease: () => {
        if (currentStrokeRef.current) {
          const finished = currentStrokeRef.current;
          setStrokes((prev) => [
            ...prev,
            { d: finished, color: activeColorRef.current, width: activeWidthRef.current },
          ]);
          setRedoStack([]);
        }
        currentStrokeRef.current = '';
        setLiveStroke('');
      },
    }),
  ).current;

  const handleUndo = () => {
    setStrokes((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, last]);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setStrokes((s) => [...s, next]);
      return prev.slice(0, -1);
    });
  };

  const handleAddSticker = (glyph: string) => {
    const idx = stickers.length;
    setStickers((prev) => [
      ...prev,
      {
        id: `stk-${Date.now()}-${idx}`,
        glyph,
        x: 44 + ((idx * 46) % 220),
        y: 52 + ((idx * 34) % 160),
      },
    ]);
  };

  const handleSave = async () => {
    if (strokes.length === 0 && stickers.length === 0) return;
    const dir = `${FileSystem.documentDirectory ?? ''}diary-sketches/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const uri = `${dir}sketch-${Date.now()}.json`;
    await FileSystem.writeAsStringAsync(uri, JSON.stringify({ strokes, stickers }));
    onSaveSketch(uri);
    setStrokes([]);
    setRedoStack([]);
    setStickers([]);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Handwriting & Sketch Note</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFEBF6" />
            </TouchableOpacity>
          </View>

          <View style={styles.colorRow}>
            {PEN_COLORS.map((c) => (
              <TouchableOpacity
                key={c}
                onPress={() => {
                  setEraserMode(false);
                  setPenColor(c);
                }}
                style={[
                  styles.swatch,
                  { backgroundColor: c },
                  !eraserMode && penColor === c && styles.swatchActive,
                ]}
              />
            ))}
          </View>

          <View style={styles.toolsRow}>
            {BRUSH_SIZES.map((sz) => (
              <TouchableOpacity
                key={sz}
                onPress={() => setBrushSize(sz)}
                style={[styles.toolChip, brushSize === sz && styles.toolChipActive]}
              >
                <Text style={styles.toolTxt}>{sz}px</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              onPress={() => setEraserMode((e) => !e)}
              style={[styles.toolChip, eraserMode && styles.toolChipActive]}
            >
              <Text style={styles.toolTxt}>{eraserMode ? 'Eraser ON' : 'Eraser'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleUndo} style={styles.toolChip}>
              <Text style={styles.toolTxt}>Undo</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleRedo} style={styles.toolChip}>
              <Text style={styles.toolTxt}>Redo</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setStrokes([]);
                setRedoStack([]);
                setStickers([]);
              }}
              style={styles.toolChip}
            >
              <Text style={styles.toolTxt}>Clear</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.toolsRow}>
            <Text style={styles.stickerLabel}>Stickers:</Text>
            {STICKERS.map((glyph) => (
              <TouchableOpacity
                key={glyph}
                onPress={() => handleAddSticker(glyph)}
                style={styles.stickerChip}
              >
                <Text style={styles.stickerTxt}>{glyph}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.canvas} {...panResponder.panHandlers}>
            <Svg style={StyleSheet.absoluteFill}>
              {strokes.map((s, idx) => (
                <Path
                  key={idx}
                  d={s.d}
                  stroke={s.color}
                  strokeWidth={s.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ))}
              {stickers.map((stk) => (
                <SvgText
                  key={stk.id}
                  x={stk.x}
                  y={stk.y}
                  fill="#F5D28A"
                  fontSize={28}
                  fontWeight="700"
                >
                  {stk.glyph}
                </SvgText>
              ))}
              {liveStroke ? (
                <Path
                  d={liveStroke}
                  stroke={eraserMode ? CANVAS_BG : penColor}
                  strokeWidth={eraserMode ? Math.max(12, brushSize * 3) : brushSize}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ) : null}
            </Svg>
          </View>

          <TouchableOpacity
            disabled={strokes.length === 0 && stickers.length === 0}
            onPress={() => void handleSave()}
            style={[styles.saveBtn, strokes.length === 0 && stickers.length === 0 && { opacity: 0.45 }]}
          >
            <Text style={styles.saveTxt}>Attach Handwriting Note</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 2, 16, 0.85)',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: {
    backgroundColor: '#19072C',
    borderRadius: 22,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: '#FFF8F0',
    fontSize: 17,
    fontWeight: '700',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toolsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchActive: {
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.12 }],
  },
  toolChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  toolChipActive: {
    borderColor: '#F5D28A',
    backgroundColor: 'rgba(245, 210, 138, 0.2)',
  },
  toolTxt: {
    color: '#FFF8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  stickerLabel: {
    color: '#D8CAE6',
    fontSize: 11,
    fontWeight: '700',
  },
  stickerChip: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(245,210,138,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerTxt: {
    color: '#F5D28A',
    fontSize: 16,
  },
  canvas: {
    height: 260,
    borderRadius: 16,
    backgroundColor: CANVAS_BG,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.22)',
    overflow: 'hidden',
  },
  saveBtn: {
    backgroundColor: '#F5D28A',
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveTxt: {
    color: '#19072C',
    fontSize: 14,
    fontWeight: '800',
  },
});
