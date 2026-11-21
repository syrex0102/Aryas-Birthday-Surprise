import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AppIcon from '@/components/AppIcon';
import type { GalleryItem } from '@/data/gallery';
import { Photo, SERIF, selectionFeedback } from './shared';

type Props = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

const TILTS = [-3, 2.5, -1.5, 3, -2.5, 1.5];

/** Cream-framed prints with washi tape, swiped sideways like a pile on a table. */
export default function Polaroids({ items, width, isLiked, onToggleLike, onOpen }: Props) {
  const cardWidth = Math.round(Math.min(width * 0.72, 300));
  const photoHeight = Math.round(cardWidth * 1.15);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      removeClippedSubviews={Platform.OS === 'android'}
      snapToInterval={cardWidth + 18}
      decelerationRate="fast"
      contentContainerStyle={styles.content}
      accessibilityLabel="Polaroid prints"
    >
      {items.map((item, index) => {
        const liked = isLiked(item.id);
        return (
          <View
            key={item.id}
            style={[styles.print, { width: cardWidth, transform: [{ rotate: `${TILTS[index % TILTS.length]}deg` }] }]}
          >
            <View style={styles.tape} />
            <Pressable
              onPress={() => {
                selectionFeedback();
                onOpen(index);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.title}`}
            >
              <View style={[styles.photo, { height: photoHeight }]}>
                <Photo item={item} />
              </View>
            </Pressable>
            <View style={styles.footer}>
              <View style={styles.footerCopy}>
                <Text style={styles.caption} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.sub}>No. {String(index + 1).padStart(2, '0')}</Text>
              </View>
              <Pressable
                onPress={() => {
                  selectionFeedback();
                  onToggleLike(item.id);
                }}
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
      })}
    </ScrollView>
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
