import React, { useState } from 'react';
import {
  Dimensions,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather, FontAwesome } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { shayariList, Shayari } from '@/data/shayari';
import { useLikes } from '@/context/LikesContext';

const { width } = Dimensions.get('window');

const CATEGORY_COLORS: Record<string, [string, string]> = {
  Mohabbat: ['rgba(255,20,147,0.25)', 'rgba(255,20,147,0.08)'],
  Ishq: ['rgba(220,20,60,0.25)', 'rgba(220,20,60,0.08)'],
  Husn: ['rgba(255,165,0,0.25)', 'rgba(255,165,0,0.08)'],
  Pyaar: ['rgba(255,105,180,0.25)', 'rgba(255,105,180,0.08)'],
  Yaad: ['rgba(147,112,219,0.25)', 'rgba(147,112,219,0.08)'],
  Ehsaas: ['rgba(64,224,208,0.2)', 'rgba(64,224,208,0.05)'],
  Intezaar: ['rgba(100,149,237,0.25)', 'rgba(100,149,237,0.08)'],
  Wafa: ['rgba(50,205,50,0.2)', 'rgba(50,205,50,0.05)'],
  Jashn: ['rgba(255,215,0,0.25)', 'rgba(255,215,0,0.08)'],
  Dua: ['rgba(255,182,193,0.25)', 'rgba(255,182,193,0.08)'],
  Khwaab: ['rgba(186,85,211,0.25)', 'rgba(186,85,211,0.08)'],
  default: ['rgba(255,20,147,0.15)', 'rgba(255,20,147,0.05)'],
};

function ShayariCard({ item, onPress }: { item: Shayari; onPress: () => void }) {
  const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;
  const { isLiked, toggleLike } = useLikes();
  const liked = isLiked('shayari', item.id);
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={styles.card}>
      <LinearGradient colors={colors} style={styles.cardInner}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardNum}>#{item.id}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryText}>{item.category}</Text>
            </View>
            <TouchableOpacity
              onPress={() => { if (Platform.OS !== 'web') Haptics.selectionAsync(); toggleLike('shayari', item.id); }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <FontAwesome name={liked ? 'heart' : 'heart-o'} size={15} color={liked ? '#FF1493' : '#6B3060'} />
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.cardTitle}>{item.title}</Text>
        <Text style={styles.cardLine} numberOfLines={1}>{item.lines[0]}</Text>
        <Text style={styles.cardLine} numberOfLines={1}>{item.lines[1]}</Text>
        <Text style={styles.tapHint}>Tap to read full shayari →</Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

function ShayariModal({ item, onClose }: { item: Shayari; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { isLiked, toggleLike } = useLikes();
  const liked = isLiked('shayari', item.id);
  const colors = CATEGORY_COLORS[item.category] || CATEGORY_COLORS.default;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <LinearGradient
          colors={['#1A0030', '#0D0018']}
          style={[styles.modalContainer, { paddingBottom: insets.bottom + 30 }]}
        >
          <View style={styles.modalHeader}>
            <View style={[styles.categoryBadgeLarge, { backgroundColor: colors[0] }]}>
              <Text style={styles.categoryTextLarge}>{item.category}</Text>
            </View>
            <TouchableOpacity
              onPress={() => { if (Platform.OS !== 'web') Haptics.selectionAsync(); toggleLike('shayari', item.id); }}
              style={[styles.closeBtn, { marginRight: 8, backgroundColor: liked ? 'rgba(255,20,147,0.25)' : 'rgba(255,20,147,0.1)' }]}
            >
              <FontAwesome name={liked ? 'heart' : 'heart-o'} size={20} color={liked ? '#FF1493' : '#6B3060'} />
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Feather name="x" size={22} color="#FF1493" />
            </TouchableOpacity>
          </View>

          <Text style={styles.modalNum}>Shayari #{item.id}</Text>
          <Text style={styles.modalTitle}>{item.title}</Text>

          <LinearGradient colors={colors} style={styles.shayariBox}>
            <Text style={styles.quoteTop}>"</Text>
            {item.lines.map((line, i) => (
              <Text key={i} style={styles.shayariLine}>{line}</Text>
            ))}
            <Text style={styles.quoteBottom}>"</Text>
          </LinearGradient>

          <Text style={styles.modalSignature}>— Tere Liye, Hamesha 💕</Text>
        </LinearGradient>
      </View>
    </Modal>
  );
}

export default function ShayariScreen() {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<Shayari | null>(null);

  const handlePress = (item: Shayari) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setSelected(item);
  };

  return (
    <View style={styles.root}>
      <FlatList
        data={shayariList}
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => (
          <ShayariCard item={item} onPress={() => handlePress(item)} />
        )}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10,
            paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.headerEmoji}>📜</Text>
            <Text style={styles.headerTitle}>100 Shayaris</Text>
            <Text style={styles.headerSub}>Words from the heart, just for you</Text>
          </View>
        }
      />

      {selected && (
        <ShayariModal item={selected} onClose={() => setSelected(null)} />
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
    gap: 12,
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
  card: {
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.2)',
  },
  cardInner: {
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardNum: {
    color: '#FF1493',
    fontWeight: '700',
    fontSize: 12,
  },
  categoryBadge: {
    backgroundColor: 'rgba(255,215,0,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.3)',
  },
  categoryText: {
    color: '#FFD700',
    fontSize: 11,
    fontWeight: '600',
  },
  cardTitle: {
    color: '#FFE8F0',
    fontWeight: '700',
    fontSize: 16,
    marginBottom: 8,
  },
  cardLine: {
    color: '#CC88AA',
    fontSize: 13,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  tapHint: {
    color: '#FF1493',
    fontSize: 11,
    marginTop: 8,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContainer: {
    borderRadius: 28,
    padding: 24,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  categoryBadgeLarge: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 20,
  },
  categoryTextLarge: {
    color: '#FFD700',
    fontWeight: '700',
    fontSize: 13,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,20,147,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalNum: {
    color: '#FF1493',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  modalTitle: {
    color: '#FFD700',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 20,
  },
  shayariBox: {
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.2)',
  },
  quoteTop: {
    color: '#FF1493',
    fontSize: 36,
    fontWeight: '900',
    lineHeight: 32,
    marginBottom: 8,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  shayariLine: {
    color: '#FFE0EE',
    fontSize: 15,
    lineHeight: 28,
    fontStyle: 'italic',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  quoteBottom: {
    color: '#FF1493',
    fontSize: 36,
    fontWeight: '900',
    textAlign: 'right',
    lineHeight: 32,
    marginTop: 8,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  modalSignature: {
    color: '#FF69B4',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 20,
  },
});
