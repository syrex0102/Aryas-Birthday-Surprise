import React, { useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather, FontAwesome } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { loveLetters, LoveLetter } from '@/data/loveLetters';
import { useLikes } from '@/context/LikesContext';
import EnvelopeOpening from '@/components/EnvelopeOpening';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 56) / 2;

function LetterCard({ letter, onPress }: { letter: LoveLetter; onPress: () => void }) {
  const { isLiked, toggleLike } = useLikes();
  const liked = isLiked('letter', letter.id);
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <LinearGradient
        colors={['rgba(255,20,147,0.18)', 'rgba(60,0,80,0.6)']}
        style={styles.cardGradient}
      >
        <View style={styles.cardTopRow}>
          <Text style={styles.cardNum}>#{letter.id}</Text>
          <TouchableOpacity
            onPress={() => { if (Platform.OS !== 'web') Haptics.selectionAsync(); toggleLike('letter', letter.id); }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <FontAwesome name={liked ? 'heart' : 'heart-o'} size={14} color={liked ? '#FF1493' : '#6B3060'} />
          </TouchableOpacity>
        </View>
        <Text style={styles.cardEmoji}>💌</Text>
        <Text style={styles.cardTitle} numberOfLines={2}>{letter.title}</Text>
        <Text style={styles.cardPreview} numberOfLines={2}>
          {letter.content.split('\n')[2] || letter.content.slice(0, 60) + '...'}
        </Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

function LetterModal({
  letter,
  isSurprise = false,
  onClose,
}: {
  letter: LoveLetter;
  isSurprise?: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { isLiked, toggleLike } = useLikes();
  const liked = isLiked('letter', letter.id);
  const [phase, setPhase] = useState<'opening' | 'reading'>('opening');

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      {phase === 'opening' ? (
        /* ── Envelope animation phase ─────────────────────────── */
        <View style={styles.animOverlay}>
          <EnvelopeOpening
            title={letter.title}
            letterNum={letter.id}
            isSurprise={isSurprise}
            onDone={() => {
              if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setPhase('reading');
            }}
          />
        </View>
      ) : (
        /* ── Letter content phase ─────────────────────────────── */
        <View style={styles.modalOverlay}>
          <LinearGradient
            colors={['#1A0030', '#0D0018']}
            style={[styles.modalContainer, { paddingBottom: insets.bottom + 20 }]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <Text style={styles.modalNum}>Letter #{letter.id}</Text>
                <Text style={styles.modalTitle}>{letter.title}</Text>
              </View>
              <TouchableOpacity
                onPress={() => { if (Platform.OS !== 'web') Haptics.selectionAsync(); toggleLike('letter', letter.id); }}
                style={[styles.closeBtn, { marginRight: 8, backgroundColor: liked ? 'rgba(255,20,147,0.25)' : 'rgba(255,20,147,0.1)' }]}
              >
                <FontAwesome name={liked ? 'heart' : 'heart-o'} size={20} color={liked ? '#FF1493' : '#6B3060'} />
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Feather name="x" size={22} color="#FF1493" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              <Text style={styles.modalEmoji}>💌</Text>
              {letter.content.split('\n').map((line, i) => (
                <Text
                  key={i}
                  style={line.trim() === '' ? styles.modalSpacer : styles.modalContent}
                >
                  {line}
                </Text>
              ))}
              <View style={styles.modalFooter}>
                <Text style={styles.modalFooterText}>🌹 With all my love 🌹</Text>
              </View>
            </ScrollView>
          </LinearGradient>
        </View>
      )}
    </Modal>
  );
}

export default function LettersScreen() {
  const insets = useSafeAreaInsets();
  const { letterId, surprise } = useLocalSearchParams<{
    letterId?: string | string[];
    surprise?: string | string[];
  }>();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<{ letter: LoveLetter; isSurprise: boolean } | null>(null);

  const filteredLetters = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return loveLetters;
    return loveLetters.filter((letter) =>
      `${letter.title} ${letter.content}`.toLowerCase().includes(query)
    );
  }, [search]);

  useEffect(() => {
    const rawId = Array.isArray(letterId) ? letterId[0] : letterId;
    if (!rawId) return;
    const requested = loveLetters.find((letter) => letter.id === Number(rawId));
    const rawSurprise = Array.isArray(surprise) ? surprise[0] : surprise;
    if (requested) setSelected({ letter: requested, isSurprise: rawSurprise === '1' });
  }, [letterId, surprise]);

  const handlePress = (letter: LoveLetter, isSurprise = false) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setSelected({ letter, isSurprise });
  };

  const openRandomLetter = () => {
    const pool = filteredLetters.length > 0 ? filteredLetters : loveLetters;
    handlePress(pool[Math.floor(Math.random() * pool.length)], true);
  };

  return (
    <View style={styles.root}>
      <FlatList
        style={styles.list}
        data={filteredLetters}
        keyExtractor={(letter) => letter.id.toString()}
        numColumns={2}
        columnWrapperStyle={styles.letterRow}
        renderItem={({ item: letter }) => (
          <LetterCard
            letter={letter}
            onPress={() => handlePress(letter)}
          />
        )}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 10,
            paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.headerEmoji}>💌</Text>
            <Text style={styles.headerTitle}>{loveLetters.length} Love Letters</Text>
            <Text style={styles.headerSub}>Every word written just for you, Arya</Text>
            <View style={styles.searchBox}>
              <Feather name="search" size={17} color="#FF8CCB" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search by title or text"
                placeholderTextColor="#A86491"
                style={styles.searchInput}
                returnKeyType="search"
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={10}>
                  <Feather name="x-circle" size={17} color="#FF8CCB" />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity style={styles.surpriseButton} onPress={openRandomLetter} activeOpacity={0.85}>
              <Text style={styles.surpriseButtonText}>✨ Surprise Me With a Letter</Text>
            </TouchableOpacity>
            <Text style={styles.resultCount}>
              {filteredLetters.length} {filteredLetters.length === 1 ? 'letter' : 'letters'} found
            </Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>💌</Text>
            <Text style={styles.emptyTitle}>No letter found</Text>
            <Text style={styles.emptyText}>Try another word or let the app surprise you.</Text>
          </View>
        }
      />

      {selected && (
        <LetterModal
          letter={selected.letter}
          isSurprise={selected.isSurprise}
          onClose={() => setSelected(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
  list: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  header: {
    alignItems: 'center',
    paddingVertical: 20,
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
    textAlign: 'center',
  },
  searchBox: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,20,147,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.28)',
  },
  searchInput: {
    flex: 1,
    color: '#FFE8F0',
    fontSize: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  surpriseButton: {
    marginTop: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 22,
    backgroundColor: '#FF1493',
    shadowColor: '#FF1493',
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  surpriseButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  resultCount: {
    color: '#A86491',
    fontSize: 11,
    marginTop: 10,
  },
  letterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  card: {
    width: CARD_WIDTH,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.25)',
    backgroundColor: '#2A0140',
    marginBottom: 12,
    elevation: 0,
    shadowOpacity: 0,
  },
  cardGradient: {
    flex: 1,
    padding: 14,
    minHeight: 150,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardNum: {
    color: '#FF1493',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  cardEmoji: {
    fontSize: 28,
    marginBottom: 6,
  },
  cardTitle: {
    color: '#FFD700',
    fontWeight: '700',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 6,
  },
  cardPreview: {
    color: '#CC88AA',
    fontSize: 11,
    lineHeight: 16,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 46,
    paddingHorizontal: 24,
  },
  emptyEmoji: {
    fontSize: 46,
    marginBottom: 10,
  },
  emptyTitle: {
    color: '#FFD700',
    fontSize: 18,
    fontWeight: '800',
  },
  emptyText: {
    color: '#CC88AA',
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  animOverlay: {
    flex: 1,
    backgroundColor: 'rgba(5,0,18,0.96)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    paddingTop: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,20,147,0.15)',
  },
  modalHeaderLeft: {
    flex: 1,
  },
  modalNum: {
    color: '#FF1493',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  modalTitle: {
    color: '#FFD700',
    fontSize: 20,
    fontWeight: '800',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,20,147,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    paddingHorizontal: 24,
  },
  modalEmoji: {
    fontSize: 44,
    textAlign: 'center',
    marginTop: 20,
    marginBottom: 16,
  },
  modalContent: {
    color: '#FFE0EE',
    fontSize: 15,
    lineHeight: 26,
  },
  modalSpacer: {
    height: 10,
  },
  modalFooter: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  modalFooterText: {
    color: '#FF69B4',
    fontSize: 16,
    fontWeight: '600',
  },
});
