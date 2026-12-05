import React, { useMemo } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AppIcon from '@/components/AppIcon';
import type { GalleryItem } from '@/modules/private-vault/types';
import { Photo, SERIF, selectionFeedback } from './shared';

type Props = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

const TILTS = [-3, 2.5, -1.5, 3, -2.5, 1.5];

type PolaroidPrintProps = {
  item: GalleryItem;
  index: number;
  cardWidth: number;
  photoHeight: number;
  liked: boolean;
  onOpen: (index: number) => void;
  onToggleLike: (id: number) => void;
};

const PolaroidPrint = React.memo(function PolaroidPrint({
  item,
  index,
  cardWidth,
  photoHeight,
  liked,
  onOpen,
  onToggleLike,
}: PolaroidPrintProps) {
  const handleOpen = React.useCallback(() => {
    selectionFeedback();
    onOpen(index);
  }, [onOpen, index]);

  const handleToggleLike = React.useCallback(() => {
    selectionFeedback();
    onToggleLike(item.id);
  }, [onToggleLike, item.id]);

  return (
    <View
      style={[styles.print, { width: cardWidth, transform: [{ rotate: `${TILTS[index % TILTS.length]}deg` }] }]}
    >
      <View style={styles.tape} />
      <Pressable
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title}`}
      >
        <View style={[styles.photo, { height: photoHeight }]}>
          <Photo item={item} priority={index < 2 ? 'high' : 'low'} transition={Platform.OS === 'android' ? 0 : 220} />
        </View>
      </Pressable>
      <View style={styles.footer}>
        <View style={styles.footerCopy}>
          <Text style={styles.caption} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.sub}>No. {String(index + 1).padStart(2, '0')}</Text>
        </View>
        <Pressable
          onPress={handleToggleLike}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityState={{ selected: liked }}
          accessibilityLabel={liked ? `Unlike ${item.title}` : `Like ${item.title}`}
        >
          <AppIcon name={liked ? 'heart-filled' : 'heart'} size={22} color={liked ? '#E0306F' : '#8A5A72'} />
        </Pressable>
      </View>
    </View>
  );
});

/** Cream-framed prints with washi tape, swiped sideways like a pile on a table. */
export default function Polaroids({ items, width, isLiked, onToggleLike, onOpen }: Props) {
  const cardWidth = Math.round(Math.min(width * 0.72, 300));
  const photoHeight = Math.round(cardWidth * 1.15);
  const likedKey = useMemo(
    () => items.map((item) => (isLiked(item.id) ? '1' : '0')).join(''),
    [isLiked, items],
  );

  return (
    <FlatList
      data={items}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyExtractor={(item) => String(item.id)}
      getItemLayout={(_, index) => ({
        length: cardWidth + 18,
        offset: (cardWidth + 18) * index,
        index,
      })}
      renderItem={({ item, index }) => (
        <PolaroidPrint
          item={item}
          index={index}
          cardWidth={cardWidth}
          photoHeight={photoHeight}
          liked={isLiked(item.id)}
          onOpen={onOpen}
          onToggleLike={onToggleLike}
        />
      )}
      extraData={likedKey}
      initialNumToRender={2}
      maxToRenderPerBatch={2}
      windowSize={3}
      removeClippedSubviews={Platform.OS === 'android'}
      snapToInterval={cardWidth + 18}
      decelerationRate="fast"
      contentContainerStyle={styles.content}
      accessibilityLabel="Polaroid prints"
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 18,
    paddingVertical: 22,
    gap: 18,
  },
  print: {
    backgroundColor: '#FFF6EE',
    padding: 10,
    paddingBottom: 12,
    borderRadius: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 10,
  },
  tape: {
    position: 'absolute',
    top: -10,
    alignSelf: 'center',
    width: 80,
    height: 22,
    backgroundColor: 'rgba(255, 168, 205, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    transform: [{ rotate: '-2deg' }],
    zIndex: 2,
  },
  photo: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: 3,
    backgroundColor: '#2A1536',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingHorizontal: 4,
  },
  footerCopy: {
    flex: 1,
    gap: 1,
    paddingRight: 8,
  },
  caption: {
    color: '#3E1530',
    fontSize: 18,
    fontStyle: 'italic',
    fontFamily: SERIF,
  },
  sub: {
    color: '#9B7089',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
});
