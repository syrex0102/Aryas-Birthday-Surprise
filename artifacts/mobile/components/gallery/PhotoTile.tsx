import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView } from '@/components/Glass';
import type { GalleryItem } from '@/modules/private-vault/types';
import { HeartButton, Photo, SERIF, selectionFeedback } from './shared';

type PhotoTileProps = {
  item: GalleryItem;
  width: number | `${number}%`;
  height: number;
  liked: boolean;
  radius?: number;
  compact?: boolean;
  containPortraits?: boolean;
  priority?: 'low' | 'normal' | 'high';
  transition?: number;
  onOpen: () => void;
  onToggleLike: () => void;
};

/** A photo with a floating glass heart and a glass title plate. */
const PhotoTile = React.memo(function PhotoTile({
  item,
  width,
  height,
  liked,
  radius = 24,
  compact = false,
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
        <Photo item={item} containPortraits={containPortraits} priority={priority} transition={transition} />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10,2,20,0)', 'rgba(10,2,20,0)', 'rgba(10,2,20,0.55)']}
          locations={[0, 0.6, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Pressable>

      <View style={styles.heart} pointerEvents="box-none">
        <HeartButton size={compact ? 32 : 38} liked={liked} label={item.title} onPress={onToggleLike} />
      </View>

      <View pointerEvents="none" style={styles.plateWrap}>
        <GlassView radius={16} intensity={45} style={styles.plate}>
          <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={1}>
            {item.title}
          </Text>
        </GlassView>
      </View>
    </View>
  );
});

export default PhotoTile;

const styles = StyleSheet.create({
  tile: {
    overflow: 'hidden',
    backgroundColor: '#1A0B26',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  heart: {
    position: 'absolute',
    top: 8,
    right: 8,
  },
  plateWrap: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
  },
  plate: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  title: {
    color: '#FFF6FA',
    fontSize: 14,
    fontWeight: '700',
    fontFamily: SERIF,
  },
  titleCompact: {
    fontSize: 12,
  },
});
