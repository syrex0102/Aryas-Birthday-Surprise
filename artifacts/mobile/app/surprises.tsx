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
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import { resolveSurpriseStatus, type SurpriseBoxItem } from '@/services/features/twoPersonStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function SurpriseBoxContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { galleryItems } = usePrivateContent();
  const { myRole, surprises, createSurprise, openSurprise, withdrawSurprise } =
    useTwoPersonFeatures();

  const [tab, setTab] = useState<'inbox' | 'sent'>('inbox');
  const [composeOpen, setComposeOpen] = useState(false);
  const [viewing, setViewing] = useState<SurpriseBoxItem | null>(null);
  const [title, setTitle] = useState('');
  const [secretBody, setSecretBody] = useState('');
  const [unlockDelayHours, setUnlockDelayHours] = useState<0 | 6 | 24>(0);
  const [pickedPhotoId, setPickedPhotoId] = useState<number | null>(null);

  const visibleList = useMemo(() => {
    return surprises
      .filter((s) => (tab === 'inbox' ? s.toRole === myRole : s.fromRole === myRole))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [myRole, surprises, tab]);

  const handleCreate = async () => {
    if (!title.trim() || !secretBody.trim()) {
      Alert.alert('Add Surprise', 'Write both a cover title and your secret message.');
      return;
    }
    const unlockAtIso =
      unlockDelayHours > 0
        ? new Date(Date.now() + unlockDelayHours * 3600_000).toISOString()
        : null;
    await createSurprise({
      title,
      secretBody,
      mediaPhotoId: pickedPhotoId,
      unlockAtIso,
    });
    setTitle('');
    setSecretBody('');
    setPickedPhotoId(null);
    setComposeOpen(false);
    setTab('sent');
  };

  const handleOpenTap = async (item: SurpriseBoxItem) => {
    const status = resolveSurpriseStatus(item, myRole, Date.now());
    if (status === 'scheduled') {
      const unlockStr = item.unlockAtIso
        ? new Date(item.unlockAtIso).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'scheduled time';
      Alert.alert(
        'Sealed Until Unlock Time',
        `This surprise is server-locked until ${unlockStr}. Secret contents stay hidden until unlocked.`,
      );
      return;
    }
    if (status === 'ready') {
      await openSurprise(item);
    }
    setViewing(item);
  };

  return (
    <LinearGradient colors={['#1B062B', '#2E0938', '#090211']} style={styles.root}>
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
            <Text style={styles.eyebrow}>SERVER-LOCKED PRIVATE SURPRISES</Text>
            <Text style={styles.title}>Surprise Box</Text>
          </View>
          <TouchableOpacity onPress={() => setComposeOpen(true)} style={styles.addBtn}>
            <Ionicons name="gift-outline" size={16} color="#1E092C" />
            <Text style={styles.addBtnTxt}>Send</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.tabRail}>
          <TouchableOpacity
            onPress={() => setTab('inbox')}
            style={[styles.tabPill, tab === 'inbox' && styles.tabPillActive]}
          >
            <Text style={[styles.tabTxt, tab === 'inbox' && styles.tabTxtActive]}>For You</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setTab('sent')}
            style={[styles.tabPill, tab === 'sent' && styles.tabPillActive]}
          >
            <Text style={[styles.tabTxt, tab === 'sent' && styles.tabTxtActive]}>Sent By You</Text>
          </TouchableOpacity>
        </View>

        {visibleList.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="gift-outline" size={32} color="#F5D28A" />
            <Text style={styles.emptyTitle}>
              {tab === 'inbox' ? 'Your Surprise Box is Waiting' : 'No Sent Surprises Yet'}
            </Text>
            <Text style={styles.emptySub}>
              Send an encrypted surprise note or memory scheduled for an exact moment.
            </Text>
            <TouchableOpacity onPress={() => setComposeOpen(true)} style={styles.emptyCta}>
              <Text style={styles.emptyCtaTxt}>Wrap a Surprise</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {visibleList.map((item) => {
              const status = resolveSurpriseStatus(item, myRole, Date.now());
              const isLocked = status === 'scheduled';
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => (tab === 'inbox' ? void handleOpenTap(item) : setViewing(item))}
                  activeOpacity={0.85}
                  style={styles.card}
                >
                  <View style={styles.cardTop}>
                    <View style={[styles.statusBadge, status === 'ready' && styles.statusBadgeReady]}>
                      <Text style={styles.statusTxt}>{status.toUpperCase()}</Text>
                    </View>
                    {item.unlockAtIso ? (
                      <Text style={styles.unlockTxt}>
                        Unlocks {new Date(item.unlockAtIso).toLocaleDateString()}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardSub}>
                    {isLocked && tab === 'inbox'
                      ? 'Sealed securely — contents stay hidden until the unlock time.'
                      : item.openedAtIso
                        ? 'Opened · Tap to revisit'
                        : tab === 'inbox'
                          ? 'Ready! Tap to unwrap this surprise'
                          : item.secretBody || 'Encrypted surprise wrapped'}
                  </Text>
                  {tab === 'sent' && !item.openedAtIso && (
                    <TouchableOpacity
                      onPress={() =>
                        Alert.alert('Withdraw Surprise?', item.title, [
                          { text: 'Keep', style: 'cancel' },
                          { text: 'Withdraw', style: 'destructive', onPress: () => void withdrawSurprise(item.id) },
                        ])
                      }
                      style={{ alignSelf: 'flex-end' }}
                    >
                      <Text style={styles.withdrawTxt}>Withdraw Before Open</Text>
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Open Surprise Modal (only displays secret if NOT timeLocked) */}
      <Modal visible={Boolean(viewing)} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Ionicons name="sparkles" size={32} color="#F5D28A" />
            <Text style={styles.modalTitle}>{viewing?.title}</Text>
            <Text style={styles.revealBody}>
              {viewing?.timeLocked
                ? 'Sealed securely on server until unlock date.'
                : viewing?.secretBody || 'Unwrapped!'}
            </Text>
            {viewing?.mediaPhotoId && !viewing.timeLocked ? (
              <Text style={styles.unlockTxt}>
                Attached photo memory: {galleryItems.find((g) => g.id === viewing.mediaPhotoId)?.title ?? `#${viewing.mediaPhotoId}`}
              </Text>
            ) : null}
            <TouchableOpacity onPress={() => setViewing(null)} style={styles.modalPrimaryBtn}>
              <Text style={styles.modalPrimaryTxt}>Keep Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Create Surprise Modal */}
      <Modal visible={composeOpen} transparent animationType="fade" onRequestClose={() => setComposeOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Wrap a New Surprise</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Visible cover label (no spoilers!)"
              placeholderTextColor="rgba(255,255,255,0.42)"
              style={styles.input}
            />
            <TextInput
              value={secretBody}
              onChangeText={setSecretBody}
              placeholder="Hidden note (encrypted & locked until unlock time)…"
              placeholderTextColor="rgba(255,255,255,0.42)"
              multiline
              style={[styles.input, { height: 92, paddingTop: 10, textAlignVertical: 'top' }]}
            />
            <View style={{ flexDirection: 'row', gap: 6, width: '100%' }}>
              {([0, 6, 24] as const).map((hrs) => (
                <TouchableOpacity
                  key={hrs}
                  onPress={() => setUnlockDelayHours(hrs)}
                  style={[styles.tabPill, unlockDelayHours === hrs && styles.tabPillActive]}
                >
                  <Text style={styles.tabTxt}>{hrs === 0 ? 'Unlock Now' : `Lock ${hrs}h`}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity onPress={() => setComposeOpen(false)} style={[styles.modalGhostBtn, { flex: 1 }]}>
                <Text style={styles.modalGhostTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleCreate()} style={[styles.modalPrimaryBtn, { flex: 1 }]}>
                <Text style={styles.modalPrimaryTxt}>Seal & Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

export default function SurpriseBoxScreen() {
  return (
    <PrivateContentGate sectionLabel="Surprise Box">
      <SurpriseBoxContent />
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
  eyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: '#FFF7ED', fontSize: 26, fontWeight: '900', fontFamily: SERIF },
  addBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#F5D28A',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  addBtnTxt: { color: '#1E092C', fontSize: 12.5, fontWeight: '900' },
  tabRail: { flexDirection: 'row', gap: 8 },
  tabPill: {
    flex: 1,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPillActive: { backgroundColor: 'rgba(245,210,138,0.22)', borderColor: '#F5D28A' },
  tabTxt: { color: '#D4B6CA', fontSize: 12, fontWeight: '700' },
  tabTxtActive: { color: '#FFF7ED', fontWeight: '800' },
  emptyBox: { padding: 28, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', gap: 8 },
  emptyTitle: { color: '#FFF7ED', fontSize: 17, fontWeight: '800', fontFamily: SERIF },
  emptySub: { color: '#C9A4BC', fontSize: 12.5, textAlign: 'center' },
  emptyCta: { marginTop: 4, height: 38, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#FF2D95', alignItems: 'center', justifyContent: 'center' },
  emptyCtaTxt: { color: '#FFF', fontSize: 12.5, fontWeight: '800' },
  card: {
    padding: 15,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.25)',
    gap: 6,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.12)' },
  statusBadgeReady: { backgroundColor: '#FF2D95' },
  statusTxt: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7 },
  unlockTxt: { color: '#F5D28A', fontSize: 11 },
  cardTitle: { color: '#FFF7FB', fontSize: 16.5, fontWeight: '800', fontFamily: SERIF },
  cardSub: { color: '#E2CBE0', fontSize: 12.5, lineHeight: 18 },
  withdrawTxt: { color: '#FCA5A5', fontSize: 11.5, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 22, padding: 18, backgroundColor: '#1B072B', borderWidth: 1, borderColor: '#F5D28A', gap: 10, alignItems: 'center' },
  modalTitle: { color: '#FFF7ED', fontSize: 18, fontWeight: '800', fontFamily: SERIF, textAlign: 'center' },
  revealBody: { color: '#FCE7F3', fontSize: 14.5, lineHeight: 22, textAlign: 'center', width: '100%' },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', color: '#FFFFFF', fontSize: 13 },
  modalPrimaryBtn: { width: '100%', height: 42, borderRadius: 12, backgroundColor: '#FF2D95', alignItems: 'center', justifyContent: 'center' },
  modalPrimaryTxt: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  modalGhostBtn: { height: 42, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  modalGhostTxt: { color: '#F3D4E7', fontSize: 13, fontWeight: '700' },
});
