import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import type { BucketCategory, BucketItem, BucketStatus } from '@/services/features/twoPersonStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const CATEGORIES: BucketCategory[] = ['Dates', 'Travel', 'Home', 'Milestones', 'Creative'];

function BucketListContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { bucketItems, upsertBucketItem, deleteBucketItem } = useTwoPersonFeatures();

  const [statusTab, setStatusTab] = useState<BucketStatus>('active');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BucketItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<BucketCategory>('Dates');
  const [targetDate, setTargetDate] = useState('');

  const visible = useMemo(
    () =>
      bucketItems
        .filter((b) => b.status === statusTab)
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    [bucketItems, statusTab],
  );

  const openModal = (item?: BucketItem) => {
    setEditing(item ?? null);
    setTitle(item?.title ?? '');
    setDescription(item?.description ?? '');
    setCategory(item?.category ?? 'Dates');
    setTargetDate(item?.targetDate ?? '');
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert('Goal Title', 'Enter something you want to do together.');
      return;
    }
    await upsertBucketItem({
      id: editing?.id,
      title,
      description,
      category,
      targetDate: targetDate.trim() || null,
    });
    setModalOpen(false);
  };

  return (
    <LinearGradient colors={['#120421', '#22093B', '#090211']} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={styles.iconBtn}
          >
            <Ionicons name="chevron-back" size={21} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>OUR SHARED GOALS · {bucketItems.filter((b) => b.status === 'completed').length} DONE</Text>
            <Text style={styles.title}>Bucket List</Text>
          </View>
          <TouchableOpacity onPress={() => openModal()} style={styles.addBtn}>
            <Ionicons name="add" size={18} color="#1E092C" />
            <Text style={styles.addBtnTxt}>Goal</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.tabRail}>
          {(['active', 'completed', 'archived'] as BucketStatus[]).map((st) => {
            const count = bucketItems.filter((b) => b.status === st).length;
            const active = statusTab === st;
            return (
              <TouchableOpacity
                key={st}
                onPress={() => setStatusTab(st)}
                style={[styles.tabPill, active && styles.tabPillActive]}
              >
                <Text style={[styles.tabTxt, active && styles.tabTxtActive]}>
                  {st[0].toUpperCase() + st.slice(1)} ({count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {visible.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="checkmark-done-circle-outline" size={30} color="#F5D28A" />
            <Text style={styles.emptyTitle}>Nothing in {statusTab} yet</Text>
            <Text style={styles.emptySub}>
              Add places to see, recipes to try, or cozy dates to plan together.
            </Text>
            {statusTab === 'active' && (
              <TouchableOpacity onPress={() => openModal()} style={styles.emptyCta}>
                <Text style={styles.emptyCtaTxt}>Add First Dream</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {visible.map((item) => (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.catBadge}>{item.category.toUpperCase()}</Text>
                  {item.targetDate ? <Text style={styles.dateTxt}>Target {item.targetDate}</Text> : null}
                </View>
                <Text style={styles.cardTitle}>{item.title}</Text>
                {item.description ? <Text style={styles.cardSub}>{item.description}</Text> : null}
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    onPress={() =>
                      void upsertBucketItem({
                        id: item.id,
                        title: item.title,
                        description: item.description,
                        category: item.category,
                        status: item.status === 'completed' ? 'active' : 'completed',
                      })
                    }
                    style={[styles.smallBtn, item.status !== 'completed' && styles.completeBtn]}
                  >
                    <Text style={styles.smallBtnTxt}>
                      {item.status === 'completed' ? 'Reopen' : 'Complete ✓'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => openModal(item)} style={styles.smallBtn}>
                    <Text style={styles.smallBtnTxt}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() =>
                      void upsertBucketItem({
                        id: item.id,
                        title: item.title,
                        description: item.description,
                        category: item.category,
                        status: item.status === 'archived' ? 'active' : 'archived',
                      })
                    }
                    style={styles.smallBtn}
                  >
                    <Text style={styles.smallBtnTxt}>{item.status === 'archived' ? 'Restore' : 'Archive'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert('Delete Goal?', item.title, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => void deleteBucketItem(item.id) },
                      ])
                    }
                    style={styles.delBtn}
                  >
                    <Ionicons name="trash-outline" size={14} color="#FCA5A5" />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editing ? 'Edit Goal' : 'New Bucket Goal'}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Goal title (e.g. Stargazing Trip)"
              placeholderTextColor="rgba(255,255,255,0.42)"
              style={styles.input}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Optional details…"
              placeholderTextColor="rgba(255,255,255,0.42)"
              style={styles.input}
            />
            <TextInput
              value={targetDate}
              onChangeText={setTargetDate}
              placeholder="Optional target YYYY-MM-DD"
              placeholderTextColor="rgba(255,255,255,0.42)"
              style={styles.input}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {CATEGORIES.map((c) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => setCategory(c)}
                  style={[styles.catChip, category === c && styles.tabPillActive]}
                >
                  <Text style={styles.smallBtnTxt}>{c}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity onPress={() => setModalOpen(false)} style={[styles.modalGhostBtn, { flex: 1 }]}>
                <Text style={styles.modalGhostTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleSave()} style={[styles.modalPrimaryBtn, { flex: 1 }]}>
                <Text style={styles.modalPrimaryTxt}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

export default function BucketListScreen() {
  return (
    <PrivateContentGate sectionLabel="Our Bucket List">
      <BucketListContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(245,210,138,0.28)', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: '#FFF7ED', fontSize: 26, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#F5D28A', flexDirection: 'row', alignItems: 'center', gap: 4 },
  addBtnTxt: { color: '#1E092C', fontSize: 12.5, fontWeight: '900' },
  tabRail: { flexDirection: 'row', gap: 8 },
  tabPill: { flex: 1, height: 34, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  tabPillActive: { backgroundColor: 'rgba(245,210,138,0.24)', borderColor: '#F5D28A' },
  tabTxt: { color: '#D4B6CA', fontSize: 11.5, fontWeight: '700' },
  tabTxtActive: { color: '#FFF7ED', fontWeight: '800' },
  emptyBox: { padding: 28, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', gap: 8 },
  emptyTitle: { color: '#FFF7ED', fontSize: 17, fontWeight: '800', fontFamily: SERIF },
  emptySub: { color: '#C9A4BC', fontSize: 12.5, textAlign: 'center' },
  emptyCta: { marginTop: 4, height: 38, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#FF2D95', alignItems: 'center', justifyContent: 'center' },
  emptyCtaTxt: { color: '#FFF', fontSize: 12.5, fontWeight: '800' },
  card: { padding: 14, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(245,210,138,0.22)', gap: 6 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between' },
  catBadge: { color: '#5EEAD4', fontSize: 9.5, fontWeight: '900', letterSpacing: 0.8 },
  dateTxt: { color: '#F5D28A', fontSize: 11 },
  cardTitle: { color: '#FFF7FB', fontSize: 16, fontWeight: '800', fontFamily: SERIF },
  cardSub: { color: '#E2CBE0', fontSize: 12.5 },
  actionRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  smallBtn: { flex: 1, height: 34, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  completeBtn: { backgroundColor: '#059669' },
  smallBtnTxt: { color: '#FFF', fontSize: 11.5, fontWeight: '700' },
  delBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.18)', alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 22, padding: 18, backgroundColor: '#1B072B', borderWidth: 1, borderColor: '#F5D28A', gap: 10 },
  modalTitle: { color: '#FFF7ED', fontSize: 18, fontWeight: '800', fontFamily: SERIF },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', color: '#FFFFFF', fontSize: 13 },
  catChip: { paddingHorizontal: 12, height: 32, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  modalPrimaryBtn: { height: 42, borderRadius: 12, backgroundColor: '#FF2D95', alignItems: 'center', justifyContent: 'center' },
  modalPrimaryTxt: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  modalGhostBtn: { height: 42, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  modalGhostTxt: { color: '#F3D4E7', fontSize: 13, fontWeight: '700' },
});
