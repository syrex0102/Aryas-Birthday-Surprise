import React, { useMemo, useState } from 'react';
import {
  PanResponder,
  Modal,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import type { GalleryItem } from '@/data/gallery';
import { GlassIconButton, HeartButton, SERIF } from './shared';

type Props = {
  items: GalleryItem[];
  initialIndex: number;
  isLiked: (id: number) => boolean;
  onToggleLike: (id: number) => void;
  onClose: () => void;
};

export default function Viewer({ items, initialIndex, isLiked, onToggleLike, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [activeIndex, goTo] = useState(initialIndex);
  const activeItem = items[activeIndex];
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, {dx, dy}) => Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy),
    onPanResponderRelease: (_, {dx}) => {
      if (Math.abs(dx) >= 40) goTo(index => Math.max(0, Math.min(items.length - 1, index + (dx < 0 ? 1 : -1))));
    },
  }), [items.length]);

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.root, {paddingTop:insets.top+8,paddingBottom:Math.max(insets.bottom,8)}]}>
        <StatusBar barStyle="light-content" />
        <View style={styles.stage} {...swipe.panHandlers}>
          <Image
            source={activeItem.source}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            accessibilityLabel={activeItem.title}
          />
        </View>

        <View style={styles.topBar} pointerEvents="box-none">
          <GlassIconButton label="Close photo viewer" onPress={onClose}>
            <AppIcon name="x" size={20} color="#FFF1F7" />
          </GlassIconButton>
          <GlassView radius={18} intensity={50} style={styles.counter}>
            <Text style={styles.counterText}>
              {String(activeIndex + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
            </Text>
          </GlassView>
          <HeartButton
            size={44}
            liked={isLiked(activeItem.id)}
            label={activeItem.title}
            onPress={() => onToggleLike(activeItem.id)}
          />
        </View>

        <View style={styles.bottom} pointerEvents="box-none">
          <GlassView radius={26} intensity={55} floating style={styles.card}>
            <Text style={styles.kicker}>{activeItem.category.toUpperCase()}</Text>
            <Text style={styles.title}>{activeItem.title}</Text>
            <Text style={styles.caption}>{activeItem.caption}</Text>
            <View style={styles.nav}>
              <GlassIconButton
                label="Previous photo"
                onPress={() => goTo(activeIndex - 1)}
                disabled={activeIndex === 0}
                size={42}
              >
                <Text style={styles.arrow}>‹</Text>
              </GlassIconButton>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${((activeIndex + 1) / items.length) * 100}%` }]} />
              </View>
              <GlassIconButton
                label="Next photo"
                onPress={() => goTo(activeIndex + 1)}
                disabled={activeIndex === items.length - 1}
                size={42}
              >
                <Text style={styles.arrow}>›</Text>
              </GlassIconButton>
            </View>
          </GlassView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0616',
  },
  stage: {
    flex: 1,
    minHeight: 0,
    touchAction: 'pan-y',
  },
  topBar: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counter: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  counterText: {
    color: '#FFF1F7',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  bottom: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignItems: 'center',
  },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
    padding: 16,
    gap: 4,
  },
  kicker: {
    color: '#FFB8D3',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    fontFamily: SERIF,
  },
  caption: {
    color: 'rgba(255,240,247,0.86)',
    fontSize: 13,
    lineHeight: 19,
  },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
  },
  track: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: '#FF8AB8',
  },
  arrow: {
    color: '#FFF1F7',
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '600',
    includeFontPadding: false,
  },
});
