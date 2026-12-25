import React, { useCallback } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import {
  RealPaintStudioModal,
  type PaintDocumentData,
} from '@/components/common/RealPaintStudio';

interface DiarySketchModalProps {
  visible: boolean;
  onClose: () => void;
  onSaveSketch: (sketchFileUri: string) => void;
}

export function DiarySketchModal({ visible, onClose, onSaveSketch }: DiarySketchModalProps) {
  const handleSave = useCallback(
    async (data: PaintDocumentData) => {
      const dir = `${FileSystem.documentDirectory ?? ''}diary-sketches/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const uri = `${dir}sketch-${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(uri, JSON.stringify(data));
      onSaveSketch(uri);
    },
    [onSaveSketch],
  );

  if (!visible) return null;

  return (
    <RealPaintStudioModal
      visible={visible}
      title="Paint & Sketch Note"
      saveLabel="Attach Artwork to Page"
      onClose={onClose}
      onSave={handleSave}
    />
  );
}
