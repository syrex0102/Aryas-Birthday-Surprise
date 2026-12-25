import React, { useCallback } from 'react';
import {
  RealPaintStudioModal,
  type PaintDocumentData,
} from '@/components/common/RealPaintStudio';
import { saveDiarySketch } from '@/services/diary/diarySketchesStore';

interface DiarySketchModalProps {
  visible: boolean;
  sketchId?: string;
  sketchTitle?: string;
  existingFileUri?: string;
  linkedEntryId?: string;
  initialData?: PaintDocumentData | null;
  onClose: () => void;
  onSaveSketch: (sketchFileUri: string, doc: PaintDocumentData, title?: string) => void;
  onShareWithPartner?: (doc: PaintDocumentData, title?: string) => Promise<void> | void;
}

export function DiarySketchModal({
  visible,
  sketchId,
  sketchTitle,
  existingFileUri,
  linkedEntryId,
  initialData,
  onClose,
  onSaveSketch,
  onShareWithPartner,
}: DiarySketchModalProps) {
  const handleSave = useCallback(
    async (data: PaintDocumentData, editedTitle?: string) => {
      const res = await saveDiarySketch({
        id: sketchId,
        title: editedTitle ?? sketchTitle,
        linkedEntryId,
        existingFileUri,
        data,
      });
      onSaveSketch(res.fileUri, res.saved.data, res.saved.title);
    },
    [existingFileUri, linkedEntryId, onSaveSketch, sketchId, sketchTitle],
  );

  if (!visible) return null;

  return (
    <RealPaintStudioModal
      visible={visible}
      title={sketchTitle || 'Diary Paint Studio'}
      saveLabel={existingFileUri || sketchId ? 'Update Sketch' : 'Save Sketch'}
      drawingId={sketchId}
      initialData={initialData ?? { version: 2, canvasWidth: 1280, canvasHeight: 720, canvasBg: '#150826', strokes: [], shapes: [], stickers: [] }}
      onClose={onClose}
      onSave={handleSave}
      onShareWithPartner={onShareWithPartner}
    />
  );
}
