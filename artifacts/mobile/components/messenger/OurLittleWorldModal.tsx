import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { DecryptedSharedFeatureRecord } from '@/context/PrivateSpaceContext';
import type { LocalChatMessage, PairRole } from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const MOODS = [
  { id: 'happy', label: 'Happy', emoji: '🌸' },
  { id: 'missing', label: 'Missing You', emoji: '💗' },
  { id: 'cozy', label: 'Cozy', emoji: '🕯️' },
  { id: 'busy', label: 'Focused', emoji: '✨' },
  { id: 'tired', label: 'Sleepy', emoji: '🌙' },
  { id: 'grateful', label: 'Grateful', emoji: '🫶' },
] as const;

type HubTab = 'mood' | 'open_when' | 'moments' | 'schedule';

interface OurLittleWorldModalProps {
  visible: boolean;
  onClose: () => void;
  myRole: PairRole | null;
  myDisplayName: string | null;
  pairIdentity: { primaryPermanentName: string; pairedPermanentName: string | null };
  sharedRecords: DecryptedSharedFeatureRecord[];
  chatMessages: LocalChatMessage[];
  momentsHidden: boolean;
  onSetMomentsHidden: (hidden: boolean) => void;
  onUpsertShared: (
    recordType:
      | 'milestone'
      | 'open_when'
      | 'mood_status'
      | 'scheduled_message'
      | 'memory_moment'
      | 'time_capsule'
      | 'messenger_reminder',
    id: string,
    payload: Record<string, unknown>,
    unlockAt?: string | null,
  ) => Promise<void>;
  onDeleteShared: (
    recordType:
      | 'milestone'
      | 'open_when'
      | 'mood_status'
      | 'scheduled_message'
      | 'memory_moment'
      | 'time_capsule'
      | 'messenger_reminder',
    id: string,
  ) => Promise<void>;
  onOpenCinema: () => void;
  onLoadMessageAttachment: (messageId: string) => Promise<string | null>;
}

export function OurLittleWorldModal({
  visible,
  onClose,
  myRole,
  myDisplayName,
  pairIdentity,
  sharedRecords,
  momentsHidden,
  onSetMomentsHidden,
  onUpsertShared,
  onDeleteShared,
  onOpenCinema,
}: OurLittleWorldModalProps) {
  const [tab, setTab] = useState<HubTab>('mood');

  // Mood form
  const [moodNote, setMoodNote] = useState('');
  const [moodExpiryHours, setMoodExpiryHours] = useState<number>(8);

  // Open When form
  const [openTitle, setOpenTitle] = useState('');
  const [openBody, setOpenBody] = useState('');
  const [openDaysLock, setOpenDaysLock] = useState('0');
  const [openedNoteId, setOpenedNoteId] = useState<string | null>(null);

  // Milestones & Memories form
  const [momentTitle, setMomentTitle] = useState('');
  const [momentDate, setMomentDate] = useState('');
  const [momentNote, setMomentNote] = useState('');

  // Scheduled / Capsule form
  const [capsuleText, setCapsuleText] = useState('');
  const [capsuleHours, setCapsuleHours] = useState('24');

  const activeRecords = useMemo(
    () => sharedRecords.filter((r) => !r.deletedAt),
    [sharedRecords],
  );

  const moodsByRole = useMemo(() => {
    const now = Date.now();
    const list = activeRecords
      .filter((r) => r.recordType === 'mood_status' && r.data)
      .filter((r) => {
        const exp = typeof r.data?.expiresAt === 'string' ? Date.parse(r.data.expiresAt) : 0;
        return !exp || exp > now;
      })
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return list;
  }, [activeRecords]);

  const openWhenList = useMemo(
    () =>
      activeRecords
        .filter((r) => r.recordType === 'open_when')
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [activeRecords],
  );

  const milestoneList = useMemo(
    () =>
      activeRecords
        .filter((r) => r.recordType === 'milestone' || r.recordType === 'memory_moment')
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [activeRecords],
  );

  const reminderList = useMemo(
    () =>
      activeRecords
        .filter(
          (r) =>
            r.recordType === 'messenger_reminder' ||
            r.recordType === 'scheduled_message' ||
            r.recordType === 'time_capsule',
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [activeRecords],
  );

  const resolveOwner = (role: PairRole) => {
    if (role === 'primary') return 'Anup';
    return pairIdentity.pairedPermanentName || myDisplayName || 'Arya';
  };

  const handleSetMood = async (moodId: string, label: string, emoji: string) => {
    if (!myRole) return;
    const expiresAt = new Date(Date.now() + moodExpiryHours * 3600 * 1000).toISOString();
    await onUpsertShared('mood_status', `mood-${myRole}`, {
      moodId,
      label,
      emoji,
      note: moodNote.trim(),
      expiresAt,
      authorName: resolveOwner(myRole),
    });
    setMoodNote('');
  };

  const handleCreateOpenWhen = async () => {
    const title = openTitle.trim();
    const body = openBody.trim();
    if (!title || !body) {
      Alert.alert('Open When Note', 'Add both a prompt ("Open when...") and a message.');
      return;
    }
    const days = Math.max(0, Math.min(3650, Number.parseInt(openDaysLock, 10) || 0));
    const unlockAt =
      days > 0 ? new Date(Date.now() + days * 24 * 3600 * 1000).toISOString() : null;
    await onUpsertShared(
      'open_when',
      `ow-${Date.now()}`,
      {
        title,
        body,
        authorName: myRole ? resolveOwner(myRole) : 'Partner',
      },
      unlockAt,
    );
    setOpenTitle('');
    setOpenBody('');
    setOpenDaysLock('0');
  };

  const handleCreateMoment = async () => {
    const title = momentTitle.trim();
    const dateStr = momentDate.trim();
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      Alert.alert('Our Moments', 'Enter a milestone title and an explicit date (YYYY-MM-DD).');
      return;
    }
    await onUpsertShared('milestone', `ms-${Date.now()}`, {
      title,
      dateYmd: dateStr,
      note: momentNote.trim(),
      authorName: myRole ? resolveOwner(myRole) : 'Partner',
    });
    setMomentTitle('');
    setMomentDate('');
    setMomentNote('');
  };

  const handleCreateCapsule = async () => {
    const text = capsuleText.trim();
    if (!text) return;
    const hrs = Math.max(1, Math.min(24 * 365, Number.parseInt(capsuleHours, 10) || 24));
    const unlockAt = new Date(Date.now() + hrs * 3600 * 1000).toISOString();
    await onUpsertShared(
      'time_capsule',
      `tc-${Date.now()}`,
      {
        text,
        authorName: myRole ? resolveOwner(myRole) : 'Partner',
      },
      unlockAt,
    );
    setCapsuleText('');
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Our Little World</Text>
              <Text style={styles.subtitle}>
                End-to-end encrypted shared moods, moments, letters & capsules
              </Text>
            </View>
            <TouchableOpacity onPress={onOpenCinema} style={styles.cinemaBtn}>
              <Ionicons name="film-outline" size={16} color="#FFFFFF" />
              <Text style={styles.cinemaBtnText}>Cinema</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFEBF6" />
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabRow}
          >
            {(
              [
                ['mood', 'Mood & Status'],
                ['open_when', 'Open When'],
                ['moments', 'Our Moments'],
                ['schedule', 'Capsules & Reminders'],
              ] as const
            ).map(([key, label]) => (
              <TouchableOpacity
                key={key}
                onPress={() => setTab(key)}
                style={[styles.tabPill, tab === key && styles.tabPillActive]}
              >
                <Text style={[styles.tabTxt, tab === key && styles.tabTxtActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {tab === 'mood' ? (
              <View style={styles.sectionGap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Current Live Moods</Text>
                  {moodsByRole.length === 0 ? (
                    <Text style={styles.muted}>No active moods set right now.</Text>
                  ) : (
                    moodsByRole.map((m) => (
                      <View key={m.id} style={styles.itemRow}>
                        <Text style={{ fontSize: 22 }}>{String(m.data?.emoji ?? '✨')}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>
                            {resolveOwner(m.ownerRole)} · {String(m.data?.label ?? '')}
                          </Text>
                          {m.data?.note ? (
                            <Text style={styles.itemBody}>{String(m.data.note)}</Text>
                          ) : null}
                        </View>
                        {m.ownerRole === myRole ? (
                          <TouchableOpacity onPress={() => void onDeleteShared('mood_status', m.id)}>
                            <Ionicons name="close-circle-outline" size={18} color="#B88EB4" />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ))
                  )}
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Share Your Current Mood (Auto-Expires)</Text>
                  <TextInput
                    value={moodNote}
                    onChangeText={setMoodNote}
                    placeholder="Optional short status note…"
                    placeholderTextColor="#9F789B"
                    maxLength={120}
                    style={styles.input}
                  />
                  <View style={styles.chipWrap}>
                    {[4, 8, 24].map((hr) => (
                      <TouchableOpacity
                        key={hr}
                        onPress={() => setMoodExpiryHours(hr)}
                        style={[styles.smallChip, moodExpiryHours === hr && styles.smallChipActive]}
                      >
                        <Text style={styles.smallChipText}>Expires {hr}h</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.moodGrid}>
                    {MOODS.map((m) => (
                      <TouchableOpacity
                        key={m.id}
                        onPress={() => void handleSetMood(m.id, m.label, m.emoji)}
                        style={styles.moodBtn}
                      >
                        <Text style={{ fontSize: 20 }}>{m.emoji}</Text>
                        <Text style={styles.moodLbl}>{m.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
            ) : null}

            {tab === 'open_when' ? (
              <View style={styles.sectionGap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Create Encrypted &quot;Open When&quot; Note</Text>
                  <TextInput
                    value={openTitle}
                    onChangeText={setOpenTitle}
                    placeholder="Open when… (e.g. you miss me at night)"
                    placeholderTextColor="#9F789B"
                    style={styles.input}
                  />
                  <TextInput
                    value={openBody}
                    onChangeText={setOpenBody}
                    placeholder="Write your heartfelt note…"
                    placeholderTextColor="#9F789B"
                    multiline
                    style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
                  />
                  <View style={styles.rowBetween}>
                    <Text style={styles.muted}>Time-lock days (0 = ready anytime):</Text>
                    <TextInput
                      value={openDaysLock}
                      onChangeText={setOpenDaysLock}
                      keyboardType="number-pad"
                      style={[styles.input, { width: 70, textAlign: 'center', paddingVertical: 6 }]}
                    />
                  </View>
                  <TouchableOpacity onPress={() => void handleCreateOpenWhen()} style={styles.primaryBtn}>
                    <Text style={styles.primaryBtnTxt}>Seal & Send Open When Note</Text>
                  </TouchableOpacity>
                </View>

                {openWhenList.map((item) => {
                  const locked = item.timeLocked;
                  const revealed = openedNoteId === item.id;
                  return (
                    <View key={item.id} style={styles.card}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.cardTitle}>
                          {locked
                            ? 'Time-Locked Open When Note'
                            : String(item.data?.title ?? 'Open When Note')}
                        </Text>
                        {item.ownerRole === myRole ? (
                          <TouchableOpacity onPress={() => void onDeleteShared('open_when', item.id)}>
                            <Ionicons name="trash-outline" size={16} color="#FCA5A5" />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      <Text style={styles.muted}>
                        From {resolveOwner(item.ownerRole)}
                        {item.unlockAt
                          ? ` · Unlocks ${new Date(item.unlockAt).toLocaleDateString()}`
                          : ''}
                      </Text>
                      {locked ? (
                        <Text style={styles.lockedNote}>
                          Sealed on server until {item.unlockAt ? new Date(item.unlockAt).toLocaleString() : 'target date'}.
                        </Text>
                      ) : revealed ? (
                        <Text style={styles.itemBody}>{String(item.data?.body ?? '')}</Text>
                      ) : (
                        <TouchableOpacity
                          onPress={() => setOpenedNoteId(item.id)}
                          style={styles.secondaryBtn}
                        >
                          <Text style={styles.secondaryBtnTxt}>Open Letter Now</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : null}

            {tab === 'moments' ? (
              <View style={styles.sectionGap}>
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>Hide Milestones Overview</Text>
                      <Text style={styles.muted}>Only shows dates you explicitly save manually.</Text>
                    </View>
                    <Switch
                      value={momentsHidden}
                      onValueChange={onSetMomentsHidden}
                      trackColor={{ false: '#3D2650', true: '#D92D8A' }}
                    />
                  </View>
                </View>

                {!momentsHidden ? (
                  <>
                    <View style={styles.card}>
                      <Text style={styles.cardTitle}>Add Confirmed Milestone Date</Text>
                      <TextInput
                        value={momentTitle}
                        onChangeText={setMomentTitle}
                        placeholder="Title (e.g. First Coffee Date)"
                        placeholderTextColor="#9F789B"
                        style={styles.input}
                      />
                      <TextInput
                        value={momentDate}
                        onChangeText={setMomentDate}
                        placeholder="Explicit Date (YYYY-MM-DD)"
                        placeholderTextColor="#9F789B"
                        style={styles.input}
                      />
                      <TextInput
                        value={momentNote}
                        onChangeText={setMomentNote}
                        placeholder="Memory caption (optional)"
                        placeholderTextColor="#9F789B"
                        style={styles.input}
                      />
                      <TouchableOpacity
                        onPress={() => void handleCreateMoment()}
                        style={styles.primaryBtn}
                      >
                        <Text style={styles.primaryBtnTxt}>Save Shared Moment</Text>
                      </TouchableOpacity>
                    </View>

                    {milestoneList.map((m) => (
                      <View key={m.id} style={styles.card}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.cardTitle}>{String(m.data?.title ?? 'Shared Moment')}</Text>
                          {m.ownerRole === myRole ? (
                            <TouchableOpacity onPress={() => void onDeleteShared(m.recordType as 'milestone', m.id)}>
                              <Ionicons name="trash-outline" size={16} color="#FCA5A5" />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                        <Text style={styles.dateTag}>{String(m.data?.dateYmd ?? m.createdAt.slice(0, 10))}</Text>
                        {m.data?.note ? <Text style={styles.itemBody}>{String(m.data.note)}</Text> : null}
                        {typeof m.data?.photoUri === 'string' && m.data.photoUri ? (
                          <Image source={{ uri: m.data.photoUri }} style={styles.momentPhoto} contentFit="cover" />
                        ) : null}
                      </View>
                    ))}
                  </>
                ) : null}
              </View>
            ) : null}

            {tab === 'schedule' ? (
              <View style={styles.sectionGap}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Send Future Time-Capsule Message</Text>
                  <TextInput
                    value={capsuleText}
                    onChangeText={setCapsuleText}
                    placeholder="Write something to unlock in the future…"
                    placeholderTextColor="#9F789B"
                    multiline
                    style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                  />
                  <View style={styles.rowBetween}>
                    <Text style={styles.muted}>Unlock after hours:</Text>
                    <TextInput
                      value={capsuleHours}
                      onChangeText={setCapsuleHours}
                      keyboardType="number-pad"
                      style={[styles.input, { width: 70, textAlign: 'center', paddingVertical: 6 }]}
                    />
                  </View>
                  <TouchableOpacity onPress={() => void handleCreateCapsule()} style={styles.primaryBtn}>
                    <Text style={styles.primaryBtnTxt}>Seal Time Capsule</Text>
                  </TouchableOpacity>
                </View>

                {reminderList.map((r) => (
                  <View key={r.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>
                        {r.recordType === 'messenger_reminder'
                          ? 'Saved Message Reminder'
                          : r.recordType === 'scheduled_message'
                            ? 'Scheduled Message'
                            : 'Future Time Capsule'}
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          void onDeleteShared(
                            r.recordType as 'time_capsule' | 'messenger_reminder' | 'scheduled_message',
                            r.id,
                          )
                        }
                      >
                        <Ionicons name="checkmark-done-outline" size={18} color="#5EEAD4" />
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.muted}>
                      {r.unlockAt ? `Target: ${new Date(r.unlockAt).toLocaleString()}` : 'Active reminder'}
                    </Text>
                    {r.timeLocked ? (
                      <Text style={styles.lockedNote}>Locked on backend until target timestamp.</Text>
                    ) : (
                      <Text style={styles.itemBody}>
                        {String(r.data?.text ?? r.data?.excerpt ?? 'Encrypted item')}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 14, 0.88)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '90%',
    backgroundColor: '#12041F',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 20,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.22)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  title: {
    fontFamily: SERIF,
    color: '#FFF8FB',
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subtitle: {
    color: 'rgba(255, 236, 246, 0.68)',
    fontSize: 11.5,
  },
  cinemaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#D92D8A',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  cinemaBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    gap: 8,
    paddingBottom: 12,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255,196,226,0.16)',
  },
  tabPillActive: {
    backgroundColor: 'rgba(255, 100, 170, 0.26)',
    borderColor: 'rgba(255, 190, 224, 0.6)',
  },
  tabTxt: {
    color: '#BA96B7',
    fontSize: 12.5,
    fontWeight: '700',
  },
  tabTxtActive: {
    color: '#FFFFFF',
  },
  scrollBody: {
    paddingBottom: 32,
  },
  sectionGap: {
    gap: 12,
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 20,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.18)',
  },
  cardTitle: {
    color: '#FFF4FA',
    fontSize: 14.5,
    fontWeight: '800',
  },
  muted: {
    color: '#B88EB4',
    fontSize: 12,
  },
  input: {
    backgroundColor: '#0E031B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.25)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#FFFFFF',
    fontSize: 13.5,
  },
  chipWrap: {
    flexDirection: 'row',
    gap: 8,
  },
  smallChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  smallChipActive: {
    backgroundColor: 'rgba(94, 234, 212, 0.22)',
  },
  smallChipText: {
    color: '#E5CBE3',
    fontSize: 11.5,
    fontWeight: '600',
  },
  moodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  moodBtn: {
    width: '31%',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  moodLbl: {
    color: '#F5D6EA',
    fontSize: 11.5,
    fontWeight: '600',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  itemTitle: {
    color: '#FFE5F4',
    fontSize: 13,
    fontWeight: '700',
  },
  itemBody: {
    color: '#FDECF6',
    fontSize: 13.5,
    lineHeight: 19,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  primaryBtn: {
    backgroundColor: '#D92D8A',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnTxt: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  secondaryBtn: {
    backgroundColor: 'rgba(94, 234, 212, 0.16)',
    borderRadius: 12,
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.35)',
  },
  secondaryBtnTxt: {
    color: '#5EEAD4',
    fontSize: 13,
    fontWeight: '700',
  },
  lockedNote: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '600',
  },
  dateTag: {
    color: '#FF9CD0',
    fontSize: 12,
    fontWeight: '700',
  },
  momentPhoto: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    marginTop: 4,
  },
});
