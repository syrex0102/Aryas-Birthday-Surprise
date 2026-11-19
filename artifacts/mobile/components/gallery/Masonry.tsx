import React, { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { GalleryItem } from '@/data/gallery';
import PhotoTile from './PhotoTile';

const GAP = 10;

type Props = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

function aspectOf(item: GalleryItem) {
  const source = Image.resolveAssetSource(item.source);
  return source && source.width && source.height ? source.height / source.width : 1.3;
}

/** Two staggered columns; each photo keeps its natural proportions. */
export default function Masonry({ items, width, isLiked, onToggleLike, onOpen }: Props) {
  const columnWidth = (width - GAP) / 2;

  const columns = useMemo(() => {
    const result: { item: GalleryItem; index: number; height: number }[][] = [[], []];
    const heights = [0, 0];
    items.forEach((item, index) => {
      const ratio = Math.min(Math.max(aspectOf(item), 1), 1.75);
      const height = Math.round(columnWidth * ratio);
      const target = heights[0] <= heights[1] ? 0 : 1;
      result[target].push({ item, index, height });
      heights[target] += height + GAP;
    });
    return result;
  }, [items, columnWidth]);

  return (
    <View style={styles.row}>
      {columns.map((column, columnIndex) => (
        <View key={columnIndex} style={[styles.column, columnIndex === 1 && styles.offsetColumn]}>
          {column.map(({ item, index, height }) => (
            <PhotoTile
              key={item.id}
              item={item}
              width={columnWidth}
              height={height}
              compact
              liked={isLiked(item.id)}
              onOpen={() => onOpen(index)}
              onToggleLike={() => onToggleLike(item.id)}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: GAP,
    alignItems: 'flex-start',
  },
  column: {
    gap: GAP,
  },
  offsetColumn: {
    marginTop: 28,
  },
});
