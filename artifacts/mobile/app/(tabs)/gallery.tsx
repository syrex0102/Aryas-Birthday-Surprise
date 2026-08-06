import React, { useState } from 'react';
import {
  Dimensions,
  FlatList,
  Image,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

const { width, height } = Dimensions.get('window');
const GRID_COLS = 2;
const IMG_SIZE = (width - 48) / GRID_COLS;

interface GalleryItem {
  id: number;
  source: any;
  caption: string;
  emoji: string;
}

const galleryItems: GalleryItem[] = [
  {
    id: 1,
    source: require('../../assets/images/photo1.jpg'),
    caption: "My beautiful Arya in a stunning saree 🌹",
    emoji: "💜"
  },
  {
    id: 2,
    source: require('../../assets/images/photo2.jpg'),
    caption: "That smile that melts my heart every time 😍",
    emoji: "💕"
  },
  {
    id: 3,
    source: require('../../assets/images/photo3.jpg'),
    caption: "Gorgeous as always, my love 🌸",
    emoji: "✨"
  },
  {
    id: 4,
    source: require('../../assets/images/photo4.jpg'),
    caption: "Arya in the garden — the most beautiful flower 🌿",
    emoji: "💚"
  },
  {
    id: 5,
    source: require('../../assets/images/photo5.jpg'),
    caption: "Traditional and stunning — my queen 👑",
    emoji: "🧡"
  },
  {
    id: 6,
    source: require('../../assets/images/banner.png'),
    caption: "Our love story is the most beautiful story ever 💫",
    emoji: "🌟"
  },
  {
    id: 7,
    source: require('../../assets/images/roses.png'),
    caption: "Roses for my rose — Happy Birthday Arya! 🌹",
    emoji: "🌹"
  },
  {
    id: 8,
    source: require('../../assets/images/photo6.png'),
    caption: "Us, forever — Anup & Arya 🖤",
    emoji: "🖤"
  },
];

function GalleryThumbnail({ item, onPress }: { item: GalleryItem; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={styles.thumbContainer}
      onPress={onPress}
      activeOpacity={0.9}
    >
      <Image source={item.source} style={styles.thumbImage} resizeMode="cover" />
      <LinearGradient
        colors={['transparent', 'rgba(13,0,24,0.75)']}
        style={styles.thumbOverlay}
      >
        <Text style={styles.thumbEmoji}>{item.emoji}</Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

function PhotoModal({ item, items, onClose }: { item: GalleryItem; items: GalleryItem[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [currentIndex, setCurrentIndex] = useState(items.findIndex(i => i.id === item.id));
  const current = items[currentIndex];

  const goNext = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setCurrentIndex(prev => (prev + 1) % items.length);
  };

  const goPrev = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setCurrentIndex(prev => (prev - 1 + items.length) % items.length);
  };

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <StatusBar barStyle="light-content" />
      <View style={styles.fullModalBg}>
        {/* Close */}
        <TouchableOpacity
          style={[styles.closeFullBtn, { top: insets.top + 16 }]}
          onPress={onClose}
        >
          <Feather name="x" size={22} color="#fff" />
        </TouchableOpacity>

        {/* Counter */}
        <View style={[styles.counter, { top: insets.top + 16 }]}>
          <Text style={styles.counterText}>{currentIndex + 1} / {items.length}</Text>
        </View>

        {/* Image */}
        <Image
          source={current.source}
          style={styles.fullImage}
          resizeMode="contain"
        />

        {/* Caption */}
        <LinearGradient
          colors={['transparent', 'rgba(13,0,24,0.95)']}
          style={[styles.captionBox, { paddingBottom: insets.bottom + 20 }]}
        >
          <Text style={styles.captionEmoji}>{current.emoji}</Text>
          <Text style={styles.captionText}>{current.caption}</Text>
        </LinearGradient>

        {/* Nav arrows */}
        <TouchableOpacity style={[styles.navBtn, styles.navLeft]} onPress={goPrev}>
          <Feather name="chevron-left" size={28} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={[styles.navBtn, styles.navRight]} onPress={goNext}>
          <Feather name="chevron-right" size={28} color="#fff" />
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

export default function GalleryScreen() {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<GalleryItem | null>(null);

  const handlePress = (item: GalleryItem) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setSelected(item);
  };

  return (
    <View style={styles.root}>
      <FlatList
        data={galleryItems}
        numColumns={GRID_COLS}
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => (
          <GalleryThumbnail item={item} onPress={() => handlePress(item)} />
        )}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10,
            paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.headerEmoji}>🖼️</Text>
            <Text style={styles.headerTitle}>Our Gallery</Text>
            <Text style={styles.headerSub}>Beautiful moments, forever memories</Text>
          </View>
        }
        showsVerticalScrollIndicator={false}
      />

      {selected && (
        <PhotoModal item={selected} items={galleryItems} onClose={() => setSelected(null)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
  listContent: {
    paddingHorizontal: 16,
  },
  columnWrapper: {
    gap: 12,
    marginBottom: 12,
  },
  header: {
    alignItems: 'center',
    paddingVertical: 20,
    marginBottom: 4,
  },
  headerEmoji: {
    fontSize: 40,
    marginBottom: 6,
  },
  headerTitle: {
    color: '#FFD700',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headerSub: {
    color: '#CC88AA',
    fontSize: 13,
    marginTop: 4,
  },
  thumbContainer: {
    width: IMG_SIZE,
    height: IMG_SIZE * 1.25,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,20,147,0.3)',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 50,
    alignItems: 'flex-end',
    padding: 8,
    justifyContent: 'flex-end',
  },
  thumbEmoji: {
    fontSize: 22,
  },
  fullModalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.97)',
    justifyContent: 'center',
  },
  closeFullBtn: {
    position: 'absolute',
    left: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: {
    position: 'absolute',
    right: 20,
    zIndex: 10,
  },
  counterText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  fullImage: {
    width: width,
    height: height * 0.7,
    alignSelf: 'center',
  },
  captionBox: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingTop: 40,
    paddingHorizontal: 24,
  },
  captionEmoji: {
    fontSize: 30,
    marginBottom: 8,
  },
  captionText: {
    color: '#FFE8F0',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 24,
  },
  navBtn: {
    position: 'absolute',
    top: '45%',
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLeft: {
    left: 12,
  },
  navRight: {
    right: 12,
  },
});
