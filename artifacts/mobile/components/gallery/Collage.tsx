import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import type { GalleryItem } from '@/modules/private-vault/types';
import PhotoTile from './PhotoTile';

const GAP = 12;
const FRAME_INSET = 5;

type LayoutProps = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

type FramedTileProps = {
  item: GalleryItem;
  openIndex: number;
  width: number;
  height: number;
  featured?: boolean;
  tapeSide?: 'left' | 'right' | 'center' | 'none';
  tilt?: string;
  compact?: boolean;
  liked: boolean;
  onOpen: (index: number) => void;
  onToggleLike: (id: number) => void;
};

const ScrapbookMat = React.memo(function ScrapbookMat({
  item,
  openIndex,
  width,
  height,
  featured = false,
  tapeSide = 'none',
  tilt = '0deg',
  compact = false,
  liked,
  onOpen,
  onToggleLike,
}: FramedTileProps) {
  const handleOpen = React.useCallback(() => onOpen(openIndex), [onOpen, openIndex]);
  const handleToggleLike = React.useCallback(() => onToggleLike(item.id), [onToggleLike, item.id]);
  const innerHeight = Math.max(96, height - FRAME_INSET * 2);

  return (
    <View
      style={[
        styles.frame,
        featured && styles.frameFeatured,
        {
          width,
          transform: [{ rotate: tilt }],
        },
      ]}
    >
      {tapeSide !== 'none' && (
        <View
          pointerEvents="none"
          style={[
            styles.washiTape,
            tapeSide === 'left' && styles.tapeLeft,
            tapeSide === 'right' && styles.tapeRight,
            tapeSide === 'center' && styles.tapeCenter,
          ]}
        />
      )}
      <PhotoTile
        item={item}
        width={width - FRAME_INSET * 2}
        height={innerHeight}
        radius={featured ? 20 : 14}
        compact={compact}
        showCaption={featured}
        containPortraits={false}
        priority={openIndex < 4 ? 'high' : openIndex < 9 ? 'normal' : 'low'}
        transition={Platform.OS === 'android' ? 0 : 220}
        liked={liked}
        onOpen={handleOpen}
        onToggleLike={handleToggleLike}
      />
      {featured && (
        <View pointerEvents="none" style={styles.featuredTag}>
          <Text style={styles.featuredTagStar}>✦</Text>
          <Text style={styles.featuredTagText}>FEATURED MOMENT</Text>
        </View>
      )}
    </View>
  );
});

type CollageBlock =
  | { kind: 'trio-split'; entries: { item: GalleryItem; openIndex: number }[]; reverse: boolean }
  | { kind: 'panorama'; entry: { item: GalleryItem; openIndex: number }; tilt: string }
  | { kind: 'strip-three'; entries: { item: GalleryItem; openIndex: number }[] }
  | { kind: 'duo-stagger'; entries: { item: GalleryItem; openIndex: number }[]; reverse: boolean };

/**
 * Museum-grade luxury scrapbook collage: full-bleed edge-to-edge portrait framing
 * (zero black sidebars), warm archival ivory borders, and frosted blush-gold tape.
 */
export default function Collage({ items, width, isLiked, onToggleLike, onOpen }: LayoutProps) {
  const featuredItem = items[0];

  const blocks = useMemo<CollageBlock[]>(() => {
    const rest = items.slice(1).map((item, idx) => ({ item, openIndex: idx + 1 }));
    const result: CollageBlock[] = [];
    let cursor = 0;
    let step = 0;

    while (cursor < rest.length) {
      const remaining = rest.length - cursor;
      const pattern = step % 4;

      if (pattern === 0 && remaining >= 3) {
        result.push({
          kind: 'trio-split',
          entries: rest.slice(cursor, cursor + 3),
          reverse: Math.floor(step / 4) % 2 === 1,
        });
        cursor += 3;
      } else if (pattern === 1 && remaining >= 1) {
        result.push({
          kind: 'panorama',
          entry: rest[cursor],
          tilt: step % 2 === 1 ? '0.5deg' : '-0.5deg',
        });
        cursor += 1;
      } else if (pattern === 2 && remaining >= 3) {
        result.push({
          kind: 'strip-three',
          entries: rest.slice(cursor, cursor + 3),
        });
        cursor += 3;
      } else if (remaining >= 2) {
        result.push({
          kind: 'duo-stagger',
          entries: rest.slice(cursor, cursor + 2),
          reverse: step % 2 === 1,
        });
        cursor += 2;
      } else {
        result.push({
          kind: 'panorama',
          entry: rest[cursor],
          tilt: '-0.4deg',
        });
        cursor += 1;
      }
      step += 1;
    }

    return result;
  }, [items]);

  // Portrait-friendly hero ratio so tall photos fill edge-to-edge without black bars or harsh cropping.
  const featuredHeight = Math.round(Math.min(width * 1.12, 460));
  const splitMainWidth = Math.round((width - GAP) * 0.56);
  const splitSideWidth = width - GAP - splitMainWidth;
  const splitMainHeight = Math.round(splitMainWidth * 1.44);
  const splitSideEachHeight = Math.round((splitMainHeight - GAP) / 2);

  const miniWidth = Math.floor((width - GAP * 2) / 3);
  const miniHeight = Math.round(miniWidth * 1.28);

  const duoWideWidth = Math.round((width - GAP) * 0.56);
  const duoNarrowWidth = width - GAP - duoWideWidth;

  return (
    <View style={styles.layout}>
      {featuredItem && (
        <ScrapbookMat
          item={featuredItem}
          openIndex={0}
          width={width}
          height={featuredHeight}
          featured
          tapeSide="right"
          tilt="-0.35deg"
          liked={isLiked(featuredItem.id)}
          onOpen={onOpen}
          onToggleLike={onToggleLike}
        />
      )}

      {blocks.map((block, blockIdx) => {
        if (block.kind === 'trio-split') {
          const [primary, sideTop, sideBottom] = block.entries;
          const mainCard = (
            <ScrapbookMat
              key={primary.item.id}
              item={primary.item}
              openIndex={primary.openIndex}
              width={splitMainWidth}
              height={splitMainHeight}
              tapeSide={block.reverse ? 'right' : 'left'}
              tilt={block.reverse ? '0.65deg' : '-0.65deg'}
              liked={isLiked(primary.item.id)}
              onOpen={onOpen}
              onToggleLike={onToggleLike}
            />
          );
          const sideStack = (
            <View key={`stack-${blockIdx}`} style={[styles.sideStack, { width: splitSideWidth }]}>
              <ScrapbookMat
                item={sideTop.item}
                openIndex={sideTop.openIndex}
                width={splitSideWidth}
                height={splitSideEachHeight}
                tapeSide="none"
                tilt={block.reverse ? '-0.85deg' : '0.85deg'}
                compact
                liked={isLiked(sideTop.item.id)}
                onOpen={onOpen}
                onToggleLike={onToggleLike}
              />
              <ScrapbookMat
                item={sideBottom.item}
                openIndex={sideBottom.openIndex}
                width={splitSideWidth}
                height={splitSideEachHeight}
                tapeSide="none"
                tilt={block.reverse ? '0.65deg' : '-0.65deg'}
                compact
                liked={isLiked(sideBottom.item.id)}
                onOpen={onOpen}
                onToggleLike={onToggleLike}
              />
            </View>
          );
          return (
            <View key={`block-${blockIdx}`} style={styles.splitRow}>
              {block.reverse ? (
                <>
                  {sideStack}
                  {mainCard}
                </>
              ) : (
                <>
                  {mainCard}
                  {sideStack}
                </>
              )}
            </View>
          );
        }

        if (block.kind === 'panorama') {
          return (
            <ScrapbookMat
              key={`block-${blockIdx}-${block.entry.item.id}`}
              item={block.entry.item}
              openIndex={block.entry.openIndex}
              width={width}
              height={Math.round(width * 0.78)}
              tapeSide="center"
              tilt={block.tilt}
              liked={isLiked(block.entry.item.id)}
              onOpen={onOpen}
              onToggleLike={onToggleLike}
            />
          );
        }

        if (block.kind === 'strip-three') {
          const tilts = ['-1.4deg', '0.4deg', '1.4deg'];
          return (
            <View key={`block-${blockIdx}`} style={styles.stripRow}>
              {block.entries.map((entry, idx) => (
                <ScrapbookMat
                  key={entry.item.id}
                  item={entry.item}
                  openIndex={entry.openIndex}
                  width={miniWidth}
                  height={miniHeight}
                  tapeSide={idx === 1 ? 'center' : 'none'}
                  tilt={tilts[idx]}
                  compact
                  liked={isLiked(entry.item.id)}
                  onOpen={onOpen}
                  onToggleLike={onToggleLike}
                />
              ))}
            </View>
          );
        }

        const [first, second] = block.entries;
        const leftWidth = block.reverse ? duoNarrowWidth : duoWideWidth;
        const rightWidth = block.reverse ? duoWideWidth : duoNarrowWidth;
        return (
          <View key={`block-${blockIdx}`} style={styles.duoRow}>
            <ScrapbookMat
              item={first.item}
              openIndex={first.openIndex}
              width={leftWidth}
              height={Math.round(leftWidth * 1.24)}
              tapeSide="left"
              tilt="-0.85deg"
              compact={leftWidth < 170}
              liked={isLiked(first.item.id)}
              onOpen={onOpen}
              onToggleLike={onToggleLike}
            />
            <View style={{ marginTop: 18 }}>
              <ScrapbookMat
                item={second.item}
                openIndex={second.openIndex}
                width={rightWidth}
                height={Math.round(rightWidth * 1.24)}
                tapeSide="right"
                tilt="0.95deg"
                compact={rightWidth < 170}
                liked={isLiked(second.item.id)}
                onOpen={onOpen}
                onToggleLike={onToggleLike}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  layout: {
    gap: 18,
    paddingTop: 6,
  },
  frame: {
    padding: FRAME_INSET,
    borderRadius: 19,
    backgroundColor: '#FBF2E8',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.55)',
    shadowColor: '#0A0114',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.34,
    shadowRadius: 14,
    elevation: Platform.OS === 'android' ? 4 : 6,
  },
  frameFeatured: {
    borderRadius: 25,
    borderColor: 'rgba(245, 210, 138, 0.72)',
  },
  washiTape: {
    position: 'absolute',
    top: -8,
    width: 58,
    height: 17,
    borderRadius: 3,
    backgroundColor: 'rgba(245, 198, 214, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 244, 232, 0.75)',
    zIndex: 5,
  },
  tapeLeft: {
    left: 16,
    transform: [{ rotate: '-6deg' }],
  },
  tapeRight: {
    right: 18,
    transform: [{ rotate: '7deg' }],
  },
  tapeCenter: {
    alignSelf: 'center',
    transform: [{ rotate: '-1.5deg' }],
  },
  featuredTag: {
    position: 'absolute',
    top: 15,
    left: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5.5,
    borderRadius: 99,
    backgroundColor: 'rgba(18, 4, 30, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.55)',
  },
  featuredTagStar: {
    color: '#F5D28A',
    fontSize: 8.5,
  },
  featuredTagText: {
    color: '#FFF5EB',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  splitRow: {
    flexDirection: 'row',
    gap: GAP,
    alignItems: 'flex-start',
  },
  sideStack: {
    gap: GAP,
  },
  stripRow: {
    flexDirection: 'row',
    gap: GAP,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  duoRow: {
    flexDirection: 'row',
    gap: GAP,
    alignItems: 'flex-start',
  },
});
