import React, { useMemo } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AppIcon from '@/components/AppIcon';
import type { GalleryItem } from '@/modules/private-vault/types';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { Photo, SERIF, selectionFeedback } from './shared';

type Props = {
  items: GalleryItem[];
  width: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onOpen: (index: number) => void;
};

const TILTS = [-2.2, 1.8, -1.2, 2.2, -1.8, 1.2];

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
      style={[
        styles.print,
        { width: cardWidth, transform: [{ rotate: `${TILTS[index % TILTS.length]}deg` }] },
      ]}
    >
      <View style={styles.tape} />
      <Pressable
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.title}`}
      >
        <View style={[styles.photo, { height: photoHeight }]}>
          <Photo
            item={item}
            containPortraits={false}
            priority={index < 2 ? 'high' : 'low'}
            transition={Platform.OS === 'android' ? 0 : 220}
          />
        </View>
      </Pressable>
      <View style={styles.footer}>
        <View style={styles.footerCopy}>
          <View style={styles.metaRow}>
            <Text style={styles.sub}>NO. {String(index + 1).padStart(2, '0')}</Text>
            <Text style={styles.dot}>✦</Text>
            <Text style={styles.cat}>{item.category.toUpperCase()}</Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.caption} numberOfLines={2}>
            {item.caption}
          </Text>
        </View>
        <Pressable
          onPress={handleToggleLike}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityState={{ selected: liked }}
          accessibilityLabel={liked ? `Unlike ${item.title}` : `Like ${item.title}`}
          style={[styles.heartBtn, liked && styles.heartBtnActive]}
        >
          <AppIcon
            name={liked ? 'heart-filled' : 'heart'}
            size={18}
            color={liked ? '#D92662' : '#7A4A62'}
          />
        </Pressable>
      </View>
    </View>
  );
});

/** Heirloom cotton-paper prints with frosted tape, swiped sideways like keepsakes on velvet. */
export default function Polaroids({ items, width, isLiked, onToggleLike, onOpen }: Props) {
  const theme = useSanctuaryTheme();
  const cardWidth = Math.round(Math.min(width * 0.78, 320));
  const photoHeight = Math.round(cardWidth * 1.12);
  const likedKey = useMemo(
    () => items.map((item) => (isLiked(item.id) ? '1' : '0')).join(''),
    [isLiked, items],
  );

  return (
    <View style={styles.wrapper}>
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
      <View
        style={[
          styles.hintPill,
          theme.isLight && {
            backgroundColor: theme.badgeBg,
            borderColor: theme.badgeBorder,
          },
        ]}
      >
        <Text
          style={[
            styles.hintText,
            theme.isLight && { color: theme.goldAccent },
          ]}
        >
          ✦  SWIPE TO EXPLORE  ·  {items.length} KEEPSAKE PRINTS  ✦
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 16,
    gap: 18,
  },
  print: {
    backgroundColor: '#FAF3EA',
    padding: 10,
    paddingBottom: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(222, 184, 128, 0.55)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.42,
    shadowRadius: 18,
    elevation: 10,
  },
  tape: {
    position: 'absolute',
    top: -10,
    alignSelf: 'center',
    width: 78,
    height: 20,
    borderRadius: 3,
    backgroundColor: 'rgba(245, 196, 214, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 248, 238, 0.8)',
    transform: [{ rotate: '-1.5deg' }],
    zIndex: 2,
  },
  photo: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: 6,
    backgroundColor: '#210B2E',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingHorizontal: 4,
    gap: 10,
  },
  footerCopy: {
    flex: 1,
    gap: 3,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  sub: {
    color: '#A1743D',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.4,
    fontVariant: ['tabular-nums'],
  },
  dot: {
    color: '#C9985A',
    fontSize: 7,
  },
  cat: {
    color: '#9B6F84',
    fontSize: 8.5,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  title: {
    color: '#311026',
    fontSize: 19,
    lineHeight: 24,
    fontStyle: 'italic',
    fontWeight: '700',
    fontFamily: SERIF,
  },
  caption: {
    color: '#6B485B',
    fontSize: 11.5,
    lineHeight: 16,
  },
  heartBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(130, 50, 88, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(130, 50, 88, 0.22)',
    marginTop: 4,
  },
  heartBtnActive: {
    backgroundColor: 'rgba(217, 38, 98, 0.12)',
    borderColor: 'rgba(217, 38, 98, 0.36)',
  },
  hintPill: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.045)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.18)',
  },
  hintText: {
    color: 'rgba(245, 210, 138, 0.82)',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
});
