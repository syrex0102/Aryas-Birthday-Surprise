import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { GalleryItem } from '@/data/gallery';
import PhotoTile from './PhotoTile';

const GAP = 12;
const FRAME_INSET = 6;
const CARD_HEIGHTS = [1.06, 0.9, 1.18, 0.96];
const ROTATIONS = ['0.55deg', '-0.8deg', '0.75deg', '-0.45deg'];

type LayoutProps = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

type FramedTileProps = {
  item: GalleryItem;
  index: number;
  width: number;
  height: number;
  featured?: boolean;
  liked: boolean;
  onOpen: () => void;
  onToggleLike: () => void;
};

const FramedTile = React.memo(function FramedTile({
  item,
  index,
  width,
  height,
  featured = false,
  liked,
  onOpen,
  onToggleLike,
}: FramedTileProps) {
  return (
    <View
      style={[
        styles.frame,
        { width, transform: [{ rotate: featured ? '-0.65deg' : ROTATIONS[index % ROTATIONS.length] }] },
      ]}
    >
      <PhotoTile
        item={item}
        width={width - FRAME_INSET * 2}
        height={height}
        radius={featured ? 21 : 17}
        compact
        containPortraits
        liked={liked}
        onOpen={onOpen}
        onToggleLike={onToggleLike}
      />
      {featured && (
        <View pointerEvents="none" style={styles.featuredTag}>
          <Text style={styles.featuredTagText}>FEATURED MOMENT</Text>
        </View>
      )}
    </View>
  );
});

/** A scrapbook-style hero frame followed by an intentionally irregular photo board. */
export default function Collage({ items, width, isLiked, onToggleLike, onOpen }: LayoutProps) {
  const tileWidth = (width - GAP) / 2;
  const featuredItem = items[0];
  const snapshots = items.slice(1);

  return (
    <View style={styles.layout}>
      {featuredItem && (
        <FramedTile
          item={featuredItem}
          index={0}
          width={width}
          height={Math.round(width * 0.58)}
          featured
          liked={isLiked(featuredItem.id)}
          onOpen={() => onOpen(0)}
          onToggleLike={() => onToggleLike(featuredItem.id)}
        />
      )}

      <View style={styles.grid}>
        {snapshots.map((item, index) => (
          <FramedTile
            key={item.id}
            item={item}
            index={index}
            width={tileWidth}
            height={Math.round(tileWidth * CARD_HEIGHTS[index % CARD_HEIGHTS.length])}
            liked={isLiked(item.id)}
            onOpen={() => onOpen(index + 1)}
            onToggleLike={() => onToggleLike(item.id)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layout: {
    gap: 15,
  },
  frame: {
    padding: FRAME_INSET,
    borderRadius: 24,
    backgroundColor: '#FFF3E6',
    borderWidth: 1,
    borderColor: 'rgba(255, 226, 237, 0.9)',
    shadowColor: '#0D0615',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 5,
  },
  featuredTag: {
    position: 'absolute',
    top: 14,
    left: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(41, 13, 45, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 241, 230, 0.55)',
  },
  featuredTagText: {
    color: '#FFF3E6',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: GAP,
  },
});
