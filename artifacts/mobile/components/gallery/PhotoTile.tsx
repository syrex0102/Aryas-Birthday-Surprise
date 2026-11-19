import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { GalleryItem } from '@/data/gallery';
import { HeartButton, Photo, SERIF, selectionFeedback } from './shared';

type Props = {
  item: GalleryItem;
  width: number | `${number}%`;
  height: number;
  liked: boolean;
  compact?: boolean;
  radius?: number;
  onOpen: () => void;
  onToggleLike: () => void;
};

export default function PhotoTile({
  item,
  width,
  height,
  liked,
  compact,
  radius = 16,
  onOpen,
  onToggleLike,
}: Props) {
  return (
    <View style={[styles.tile, { width, height, borderRadius: radius }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title}`}
        style={styles.photo}
        onPress={() => {
          selectionFeedback();
          onOpen();
        }}
      >
        <Photo item={item} />
      </Pressable>
      <View style={styles.footer}>
        <View style={styles.copy}>
          {!compact && (
            <Text style={styles.category}>{item.category.toUpperCase()}</Text>
          )}
          <Text style={[styles.title, compact && { fontSize: 13 }]}>
            {item.title}
          </Text>
        </View>
        <HeartButton
          size={compact ? 28 : 36}
          liked={liked}
          label={item.title}
          onPress={onToggleLike}
        />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  tile: {
    overflow: 'hidden',
    backgroundColor: '#241a27',
    borderColor: '#473946',
    borderWidth: 1,
  },
  photo: { flex: 1, minHeight: 0 },
  footer: { flexDirection: 'row', alignItems: 'center', padding: 8, gap: 4 },
  copy: { flex: 1, gap: 3 },
  title: { color: '#fff6f0', fontSize: 18, fontFamily: SERIF },
  category: {
    color: '#d8bc84',
    fontSize: 9,
    letterSpacing: 1.4,
    fontWeight: '700',
  },
});
