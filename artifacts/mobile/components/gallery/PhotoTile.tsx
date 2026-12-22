import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { GalleryItem } from '@/modules/private-vault/types';
import { HeartButton, Photo, SERIF, selectionFeedback } from './shared';

type PhotoTileProps = {
  item: GalleryItem;
  width: number | `${number}%`;
  height: number;
  liked: boolean;
  radius?: number;
  compact?: boolean;
  showCaption?: boolean;
  containPortraits?: boolean;
  priority?: 'low' | 'normal' | 'high';
  transition?: number;
  onOpen: () => void;
  onToggleLike: () => void;
};

/** Editorial gallery frame with silky velvet scrim, warm serif title, and floating heart. */
const PhotoTile = React.memo(function PhotoTile({
  item,
  width,
  height,
  liked,
  radius = 22,
  compact = false,
  showCaption = false,
  containPortraits = false,
  priority = 'normal',
  transition,
  onOpen,
  onToggleLike,
}: PhotoTileProps) {
  return (
    <View style={[styles.tile, { width, height, borderRadius: radius }]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          selectionFeedback();
          onOpen();
        }}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title}`}
      >
        <Photo
          item={item}
          containPortraits={containPortraits}
          priority={priority}
          transition={transition}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[
            'rgba(12, 2, 22, 0.24)',
            'rgba(12, 2, 22, 0)',
            'rgba(12, 2, 22, 0.42)',
            'rgba(10, 1, 18, 0.90)',
          ]}
          locations={[0, 0.34, 0.68, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Pressable>

      <View style={styles.heart} pointerEvents="box-none">
        <HeartButton
          size={compact ? 30 : 36}
          liked={liked}
          label={item.title}
          onPress={onToggleLike}
        />
      </View>

      <View
        pointerEvents="none"
        style={[styles.captionWrap, compact ? styles.captionWrapCompact : styles.captionWrapFull]}
      >
        {!compact && (
          <View style={styles.categoryRow}>
            <Text style={styles.categoryStar}>✦</Text>
            <Text style={styles.categoryLabel}>{item.category.toUpperCase()}</Text>
          </View>
        )}
        <Text
          style={[styles.title, compact && styles.titleCompact]}
          numberOfLines={compact ? 1 : 2}
        >
          {item.title}
        </Text>
        {showCaption && (
          <Text style={styles.caption} numberOfLines={2}>
            {item.caption}
          </Text>
        )}
      </View>
    </View>
  );
});

export default PhotoTile;

const styles = StyleSheet.create({
  tile: {
    overflow: 'hidden',
    backgroundColor: '#1B0726',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.22)',
  },
  heart: {
    position: 'absolute',
    top: 9,
    right: 9,
  },
  captionWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 2,
  },
  captionWrapFull: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 10,
  },
  captionWrapCompact: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    paddingTop: 8,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 1,
  },
  categoryStar: {
    color: '#F5D28A',
    fontSize: 7.5,
  },
  categoryLabel: {
    color: '#F5D28A',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  title: {
    color: '#FFF8F2',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    fontFamily: SERIF,
    textShadowColor: 'rgba(8, 0, 18, 0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  titleCompact: {
    fontSize: 12.5,
    lineHeight: 16,
  },
  caption: {
    color: 'rgba(255, 236, 245, 0.84)',
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 2,
  },
});
