import React, { useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';

interface DiarySketchModalProps {
  visible: boolean;
  onClose: () => void;
  onSaveSketch: (sketchFileUri: string) => void;
}

const PEN_COLORS = ['#F5D28A', '#FF8CCB', '#5EEAD4', '#FFFFFF'] as const;

export function DiarySketchModal({ visible, onClose, onSaveSketch }: DiarySketchModalProps) {
  const [strokes, setStrokes] = useState<Array<{ d: string; color: string }>>([]);
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0]);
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
          setStrokes((prev) => [...prev, { d: finished, color: penColor }]);
        }
        currentStrokeRef.current = '';
        setLiveStroke('');
      },
    }),
  ).current;

  const handleSave = async () => {
    if (strokes.length === 0) return;
    const dir = `${FileSystem.documentDirectory ?? ''}diary-sketches/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const uri = `${dir}sketch-${Date.now()}.json`;
    await FileSystem.writeAsStringAsync(uri, JSON.stringify({ strokes }));
    onSaveSketch(uri);
    setStrokes([]);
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
                onPress={() => setPenColor(c)}
                style={[styles.swatch, { backgroundColor: c }, penColor === c && styles.swatchActive]}
              />
            ))}
            <TouchableOpacity onPress={() => setStrokes((p) => p.slice(0, -1))} style={styles.toolChip}>
              <Text style={styles.toolTxt}>Undo</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setStrokes([])} style={styles.toolChip}>
              <Text style={styles.toolTxt}>Clear</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.canvas} {...panResponder.panHandlers}>
            <Svg style={StyleSheet.absoluteFill}>
              {strokes.map((s, idx) => (
                <Path
                  key={idx}
                  d={s.d}
                  stroke={s.color}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ))}
              {liveStroke ? (
                <Path
                  d={liveStroke}
                  stroke={penColor}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              ) : null}
            </Svg>
          </View>

          <TouchableOpacity
            disabled={strokes.length === 0}
            onPress={() => void handleSave()}
            style={[styles.saveBtn, strokes.length === 0 && { opacity: 0.45 }]}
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
    gap: 12,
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
    gap: 10,
  },
  swatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  swatchActive: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.12 }],
  },
  toolChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  toolTxt: {
    color: '#F5D28A',
    fontSize: 12,
    fontWeight: '700',
  },
  canvas: {
    height: 260,
    backgroundColor: '#10031C',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.2)',
    overflow: 'hidden',
  },
  saveBtn: {
    backgroundColor: '#F5D28A',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveTxt: {
    color: '#1E092C',
    fontSize: 14,
    fontWeight: '800',
  },
});
