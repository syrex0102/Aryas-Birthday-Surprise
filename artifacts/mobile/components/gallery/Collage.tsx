import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { GalleryItem } from '@/data/gallery';
import PhotoTile from './PhotoTile';

const GAP = 10;
const PATTERN = [3, 2, 1];

type LayoutProps = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

type Chunk = { kind: 'bento' | 'pair' | 'wide'; start: number; items: GalleryItem[] };

function buildChunks(items: GalleryItem[]): Chunk[] {
  const chunks: Chunk[] = [];
  let cursor = 0;
  let step = 0;
  while (cursor < items.length) {
    const wanted = PATTERN[step % PATTERN.length];
    const slice = items.slice(cursor, cursor + wanted);
    const kind = slice.length >= 3 ? 'bento' : slice.length === 2 ? 'pair' : 'wide';
    chunks.push({ kind, start: cursor, items: slice });
    cursor += slice.length;
    step += 1;
  }
  return chunks;
}

/** Editorial mosaic: a feature tile with two companions, a pair, then a wide frame. */
export default function Collage({ items, width, isLiked, onToggleLike, onOpen }: LayoutProps) {
  const chunks = useMemo(() => buildChunks(items), [items]);
  const half = (width - GAP) / 2;

  const tile = (item: GalleryItem, index: number, w: number | `${number}%`, h: number, compact = false) => (
    <PhotoTile
      key={item.id}
      item={item}
      width={w}
      height={h}
      compact={compact}
      liked={isLiked(item.id)}
      onOpen={() => onOpen(index)}
      onToggleLike={() => onToggleLike(item.id)}
    />
  );

  return (
    <View style={styles.stack}>
      {chunks.map((chunk) => {
        if (chunk.kind === 'bento') {
          const bigWidth = Math.round((width - GAP) * 0.62);
          const smallWidth = width - GAP - bigWidth;
          const bigHeight = Math.round(width * 1.02);
          const smallHeight = (bigHeight - GAP) / 2;
          return (
            <View key={`bento-${chunk.start}`} style={styles.row}>
              {tile(chunk.items[0], chunk.start, bigWidth, bigHeight)}
              <View style={styles.column}>
                {tile(chunk.items[1], chunk.start + 1, smallWidth, smallHeight, true)}
                {tile(chunk.items[2], chunk.start + 2, smallWidth, smallHeight, true)}
              </View>
            </View>
          );
        }
        if (chunk.kind === 'pair') {
          return (
            <View key={`pair-${chunk.start}`} style={styles.row}>
              {chunk.items.map((item, offset) => tile(item, chunk.start + offset, half, Math.round(half * 1.32), true))}
            </View>
          );
        }
        return (
          <View key={`wide-${chunk.start}`}>
            {tile(chunk.items[0], chunk.start, width, Math.round(width * Math.min(Math.max(chunk.items[0].aspect, 0.78), 1.3)))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: GAP,
  },
  row: {
    flexDirection: 'row',
    gap: GAP,
  },
  column: {
    gap: GAP,
  },
});
