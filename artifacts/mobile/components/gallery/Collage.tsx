import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { GalleryItem } from '@/data/gallery';
import PhotoTile from './PhotoTile';

const GAP = 10;

type LayoutProps = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

/** An even photo wall where every memory gets the same amount of space. */
export default function Collage({ items, width, isLiked, onToggleLike, onOpen }: LayoutProps) {
  const tileWidth = (width - GAP) / 2;
  const tileHeight = Math.round(tileWidth * 1.32);

  return (
    <View style={styles.grid}>
      {items.map((item, index) => (
        <PhotoTile
          key={item.id}
          item={item}
          width={tileWidth}
          height={tileHeight}
          compact
          liked={isLiked(item.id)}
          onOpen={() => onOpen(index)}
          onToggleLike={() => onToggleLike(item.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
});
