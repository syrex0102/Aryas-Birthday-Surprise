import React, { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type { GalleryItem } from '@/modules/private-vault/types';
import PhotoTile from './PhotoTile';

const GAP = 12;

type Props = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

function aspectOf(item: GalleryItem) {
  return item.aspect > 0 ? item.aspect : 1.3;
}

type MasonryTileProps = {
  item: GalleryItem;
  index: number;
  width: number;
  height: number;
  liked: boolean;
  onOpen: (index: number) => void;
  onToggleLike: (id: number) => void;
};

const MasonryTile = React.memo(function MasonryTile({
  item,
  index,
  width,
  height,
  liked,
  onOpen,
  onToggleLike,
}: MasonryTileProps) {
  const handleOpen = React.useCallback(() => onOpen(index), [onOpen, index]);
  const handleToggleLike = React.useCallback(() => onToggleLike(item.id), [onToggleLike, item.id]);

  return (
    <PhotoTile
      item={item}
      width={width}
      height={height}
      radius={22}
      compact
      containPortraits={false}
      priority={index < 4 ? 'high' : index < 8 ? 'normal' : 'low'}
      transition={Platform.OS === 'android' ? 0 : 220}
      liked={liked}
      onOpen={handleOpen}
      onToggleLike={handleToggleLike}
    />
  );
});

/** Two staggered columns; each photo keeps its natural proportions. */
export default function Masonry({ items, width, isLiked, onToggleLike, onOpen }: Props) {
  const columnWidth = (width - GAP) / 2;

  const columns = useMemo(() => {
    const result: { item: GalleryItem; index: number; height: number }[][] = [[], []];
    const heights = [0, 0];
    items.forEach((item, index) => {
      const ratio = Math.min(Math.max(aspectOf(item), 0.78), 2.05);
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
            <MasonryTile
              key={item.id}
              item={item}
              index={index}
              width={columnWidth}
              height={height}
              liked={isLiked(item.id)}
              onOpen={onOpen}
              onToggleLike={onToggleLike}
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
    marginTop: 24,
  },
});
