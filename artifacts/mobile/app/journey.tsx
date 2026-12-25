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
import { type JourneyEventKind, type TimelineEntryView } from '@/services/features/twoPersonStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const FILTERS: Array<{ id: 'all' | JourneyEventKind; label: string }> = [
  { id: 'all', label: 'Everything' },
  { id: 'milestone', label: 'Milestones' },
  { id: 'diary', label: 'Shared Diary' },
  { id: 'scrapbook', label: 'Scrapbook' },
  { id: 'bucket', label: 'Bucket Wins' },
  { id: 'memory', label: 'Memories' },
];

const KIND_BADGES: Record<JourneyEventKind, { label: string; color: string }> = {
  milestone: { label: 'MILESTONE', color: '#F5D28A' },
  diary: { label: 'SHARED DIARY', color: '#F472B6' },
  scrapbook: { label: 'SCRAPBOOK', color: '#C084FC' },
  bucket: { label: 'BUCKET GOAL', color: '#34D399' },
  memory: { label: 'GALLERY NOTE', color: '#38BDF8' },
};

function JourneyContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { loaded, milestones, getTimeline, addOrUpdateMilestone, deleteMilestone } =
    useTwoPersonFeatures();

  const [filter, setFilter] = useState<'all' | JourneyEventKind>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [dateYmd, setDateYmd] = useState(() => new Date().toISOString().slice(0, 10));

  const timeline = useMemo(() => getTimeline(filter), [filter, getTimeline]);

  const openCreate = () => {
    setEditingId(null);
    setTitle('');
    setCaption('');
    setDateYmd(new Date().toISOString().slice(0, 10));
    setModalOpen(true);
  };

  const openEdit = (item: TimelineEntryView) => {
    if (item.kind !== 'milestone') return;
    const raw = milestones.find((m) => m.id === item.sourceId);
    setEditingId(item.sourceId);
    setTitle(raw?.title ?? item.title);
    setCaption(raw?.caption ?? item.subtitle);
    setDateYmd(raw?.dateYmd ?? item.dateYmd);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert('Milestone Title', 'Please add a short title for this milestone.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd.trim())) {
      Alert.alert('Date Format', 'Use YYYY-MM-DD (for example 2026-12-25).');
      return;
    }
    await addOrUpdateMilestone({
      id: editingId ?? undefined,
      title,
      caption,
      dateYmd: dateYmd.trim(),
    });
    setModalOpen(false);
  };

  const handleTapEntry = (entry: TimelineEntryView) => {
    switch (entry.kind) {
      case 'diary':
        router.push('/(tabs)/diary' as never);
        return;
      case 'scrapbook':
        router.push('/scrapbook' as never);
        return;
      case 'bucket':
        router.push('/bucket-list' as never);
        return;
      case 'memory':
        router.push('/(tabs)/gallery' as never);
        return;
      case 'milestone':
        openEdit(entry);
        return;
    }
  };

  return (
    <LinearGradient colors={['#120420', '#23083A', '#090212']} style={styles.root}>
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
            <Text style={styles.eyebrow}>OUR SHARED CHAPTERS</Text>
            <Text style={styles.title}>Journey Timeline</Text>
          </View>
          <TouchableOpacity onPress={openCreate} style={styles.addBtn}>
            <Ionicons name="add" size={18} color="#1E092C" />
            <Text style={styles.addBtnTxt}>Milestone</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.privacyBanner}>
          Private Diary pages stay strictly private unless explicitly marked Shared.
        </Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRail}>
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setFilter(f.id)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterTxt, active && styles.filterTxtActive]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {!loaded ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptySub}>Loading your shared chapters…</Text>
          </View>
        ) : timeline.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="trail-sign-outline" size={30} color="#F5D28A" />
            <Text style={styles.emptyTitle}>No Timeline Moments Yet</Text>
            <Text style={styles.emptySub}>
              Add your first anniversary, date night, or special milestone together.
            </Text>
            <TouchableOpacity onPress={openCreate} style={styles.emptyCta}>
              <Text style={styles.emptyCtaTxt}>Add First Milestone</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {timeline.map((entry) => {
              const badge = KIND_BADGES[entry.kind];
              return (
                <TouchableOpacity
                  key={entry.id}
                  onPress={() => handleTapEntry(entry)}
                  activeOpacity={0.85}
                  style={styles.card}
                >
                  <View style={styles.cardTop}>
                    <View style={[styles.kindPill, { borderColor: `${badge.color}55` }]}>
                      <Text style={[styles.kindTxt, { color: badge.color }]}>{badge.label}</Text>
                    </View>
                    <Text style={styles.dateTxt}>{entry.dateYmd}</Text>
                  </View>
                  <Text style={styles.cardTitle}>{entry.title}</Text>
                  {entry.subtitle ? (
                    <Text numberOfLines={3} style={styles.cardSub}>{entry.subtitle}</Text>
                  ) : null}
                  <View style={styles.cardFooter}>
                    <Text style={styles.authorTxt}>
                      {entry.authorLabel ? `Recorded by ${entry.authorLabel}` : 'Tap to open'}
                    </Text>
                    {entry.kind === 'milestone' ? (
                      <TouchableOpacity
                        onPress={() =>
                          Alert.alert('Remove Milestone?', entry.title, [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'Delete', style: 'destructive', onPress: () => void deleteMilestone(entry.sourceId) },
                          ])
                        }
                      >
                        <Text style={styles.deleteTxt}>Remove</Text>
                      </TouchableOpacity>
                    ) : (
                      <Text style={styles.openLinkTxt}>Open →</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editingId ? 'Edit Milestone' : 'New Milestone'}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Milestone title (e.g. First Monsoon Walk)"
              placeholderTextColor="rgba(255,255,255,0.42)"
              style={styles.input}
            />
            <TextInput
              value={dateYmd}
              onChangeText={setDateYmd}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="rgba(255,255,255,0.42)"
              style={styles.input}
              maxLength={10}
            />
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="Why this moment mattered…"
              placeholderTextColor="rgba(255,255,255,0.42)"
              multiline
              style={[styles.input, { height: 84, paddingTop: 10, textAlignVertical: 'top' }]}
            />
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

export default function JourneyScreen() {
  return (
    <PrivateContentGate sectionLabel="Our Journey Timeline">
      <JourneyContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  title: { color: '#FFF7ED', fontSize: 26, fontWeight: '900', fontFamily: SERIF },
  addBtn: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F5D28A',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addBtnTxt: { color: '#1E092C', fontSize: 12.5, fontWeight: '900' },
  privacyBanner: { color: '#D8B4FE', fontSize: 11.5 },
  filterRail: { gap: 8 },
  filterPill: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: { backgroundColor: 'rgba(245,210,138,0.22)', borderColor: '#F5D28A' },
  filterTxt: { color: '#D4B6CA', fontSize: 12, fontWeight: '700' },
  filterTxtActive: { color: '#FFF7ED', fontWeight: '800' },
  emptyBox: {
    padding: 28,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { color: '#FFF7ED', fontSize: 17, fontWeight: '800', fontFamily: SERIF },
  emptySub: { color: '#C9A4BC', fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
  emptyCta: {
    marginTop: 4,
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: '#FF2D95',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaTxt: { color: '#FFF', fontSize: 12.5, fontWeight: '800' },
  card: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.22)',
    gap: 6,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kindPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    backgroundColor: 'rgba(13,0,24,0.55)',
  },
  kindTxt: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7 },
  dateTxt: { color: '#F5D28A', fontSize: 11.5, fontWeight: '800' },
  cardTitle: { color: '#FFF7FB', fontSize: 16, fontWeight: '800', fontFamily: SERIF },
  cardSub: { color: '#E2CBE0', fontSize: 12.5, lineHeight: 18 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  authorTxt: { color: '#BFA0B4', fontSize: 11 },
  deleteTxt: { color: '#FCA5A5', fontSize: 11.5, fontWeight: '700' },
  openLinkTxt: { color: '#FDE68A', fontSize: 11.5, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 22,
    padding: 18,
    backgroundColor: '#1B072B',
    borderWidth: 1,
    borderColor: '#F5D28A',
    gap: 10,
  },
  modalTitle: { color: '#FFF7ED', fontSize: 18, fontWeight: '800', fontFamily: SERIF },
  input: {
    width: '100%',
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    color: '#FFFFFF',
    fontSize: 13,
  },
  modalPrimaryBtn: { height: 42, borderRadius: 12, backgroundColor: '#FF2D95', alignItems: 'center', justifyContent: 'center' },
  modalPrimaryTxt: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  modalGhostBtn: { height: 42, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  modalGhostTxt: { color: '#F3D4E7', fontSize: 13, fontWeight: '700' },
});
