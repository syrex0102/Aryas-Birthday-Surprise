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
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { CoupleAvatarSeal } from '@/components/privacy/CoupleAvatarSeal';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

function formatCountdownShort(iso?: string | null): string {
  if (!iso) return '';
  const diff = Date.parse(iso) - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 'Ready now';
  const totalMin = Math.floor(diff / 60_000);
  const days = Math.floor(totalMin / 1440);
  const hrs = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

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
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const [tab, setTab] = useState<HubTab>('mood');

  // Mood form
  const [moodNote, setMoodNote] = useState('');
  const [selectedMoodChoice, setSelectedMoodChoice] = useState<(typeof MOODS)[number]>(MOODS[1]);
  const [moodExpiryHours, setMoodExpiryHours] = useState<number>(8);
  const [worldToast, setWorldToast] = useState<string | null>(null);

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
  const [capsuleTitle, setCapsuleTitle] = useState('');
  const [capsuleText, setCapsuleText] = useState('');
  const [capsulePreset, setCapsulePreset] = useState<'6h' | '12h' | '24h' | '3d' | '1w' | 'custom'>('24h');
  const [customOffsetDays, setCustomOffsetDays] = useState(2);
  const [customHour, setCustomHour] = useState(20);
  const [customMinute, setCustomMinute] = useState(0);

  const showToast = (msg: string) => {
    setWorldToast(msg);
    setTimeout(() => setWorldToast((cur) => (cur === msg ? null : cur)), 2400);
  };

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
        .filter(
          (r) =>
            (r.recordType === 'milestone' || r.recordType === 'memory_moment') &&
            r.data?.kind !== 'gallery_drawing',
        )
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
    triggerGentleHaptic('success');
    setMoodNote('');
    showToast(`Shared "${label}" for ${moodExpiryHours}h ✓`);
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
    triggerGentleHaptic('success');
    setOpenTitle('');
    setOpenBody('');
    setOpenDaysLock('0');
    showToast('Open When note sealed ✓');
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
    triggerGentleHaptic('success');
    setMomentTitle('');
    setMomentDate('');
    setMomentNote('');
    showToast('Moment saved ✓');
  };

  const computeCapsuleUnlockIso = () => {
    const presetHours: Record<Exclude<typeof capsulePreset, 'custom'>, number> = {
      '6h': 6,
      '12h': 12,
      '24h': 24,
      '3d': 72,
      '1w': 168,
    };
    if (capsulePreset !== 'custom') {
      return new Date(Date.now() + presetHours[capsulePreset] * 3600 * 1000).toISOString();
    }
    const target = new Date();
    target.setDate(target.getDate() + Math.max(0, customOffsetDays));
    target.setHours(customHour, customMinute, 0, 0);
    if (target.getTime() <= Date.now() + 60_000) {
      target.setDate(target.getDate() + 1);
    }
    return target.toISOString();
  };

  const handleCreateCapsule = async () => {
    const text = capsuleText.trim();
    if (!text) {
      Alert.alert('Capsule Message Needed', 'Write a message to seal inside your future time capsule.');
      return;
    }
    const unlockAt = computeCapsuleUnlockIso();
    await onUpsertShared(
      'time_capsule',
      `tc-${Date.now()}`,
      {
        title: capsuleTitle.trim() || 'Private Time Capsule',
        text,
        authorName: myRole ? resolveOwner(myRole) : 'Partner',
      },
      unlockAt,
    );
    triggerGentleHaptic('success');
    setCapsuleTitle('');
    setCapsuleText('');
    showToast('Time Capsule sealed ✓');
  };

  const myMoodRecord = moodsByRole.find((m) => m.ownerRole === myRole) ?? null;
  const partnerRole: PairRole = myRole === 'primary' ? 'paired' : 'primary';
  const partnerMoodRecord = moodsByRole.find((m) => m.ownerRole === partnerRole) ?? null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
        <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderSubtle }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>Our Little World</Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                End-to-end encrypted shared moods, moments, letters & capsules
              </Text>
            </View>
            <TouchableOpacity
              onPress={onOpenCinema}
              style={[styles.cinemaBtn, { backgroundColor: theme.accentGradient[0] }]}
            >
              <Ionicons name="film-outline" size={16} color={theme.textOnAccent} />
              <Text style={[styles.cinemaBtnText, { color: theme.textOnAccent }]}>Cinema</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle, borderWidth: 1 }]}
            >
              <Ionicons name="close" size={20} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          <PillSegmentedTabs
            value={tab}
            onChange={setTab}
            palette={pillPalette}
            height={42}
            accessibilityLabel="Our Little World tabs"
            style={{ marginBottom: 10 }}
            items={[
              { id: 'mood', label: 'Moods' },
              { id: 'open_when', label: 'Open When' },
              { id: 'moments', label: 'Moments' },
              { id: 'schedule', label: 'Capsules' },
            ]}
          />

          {worldToast ? (
            <View style={[styles.toastBanner, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
              <Text style={[styles.toastTxt, { color: theme.accentChipText }]}>{worldToast}</Text>
            </View>
          ) : null}

          <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {tab === 'mood' ? (
              <View style={styles.sectionGap}>
                {/* Partner vs Partner Live Mood Stage */}
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Partner Mood Stage</Text>
                    {myMoodRecord ? (
                      <TouchableOpacity
                        onPress={() => void onDeleteShared('mood_status', myMoodRecord.id)}
                        style={[styles.smallChip, { backgroundColor: theme.dangerTint }]}
                      >
                        <Text style={[styles.smallChipText, { color: theme.dangerText }]}>Clear Mine</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {[
                      { label: myRole ? resolveOwner(myRole) : 'You', roleTag: 'YOU', rec: myMoodRecord },
                      { label: resolveOwner(partnerRole), roleTag: 'PARTNER', rec: partnerMoodRecord },
                    ].map((slot) => (
                      <View
                        key={slot.roleTag}
                        style={[
                          styles.moodStageBox,
                          {
                            backgroundColor: theme.surfaceInput,
                            borderColor: slot.rec ? theme.accentBorder : theme.borderSubtle,
                          },
                        ]}
                      >
                        <CoupleAvatarSeal size={36} accentHex={theme.accentPrimary} animate={Boolean(slot.rec)} />
                        <Text style={[styles.moodStageName, { color: theme.textPrimary }]} numberOfLines={1}>
                          {slot.label}
                        </Text>
                        {slot.rec ? (
                          <>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <Text style={{ fontSize: 18 }}>{String(slot.rec.data?.emoji ?? '✨')}</Text>
                              <Text style={[styles.itemTitle, { color: theme.accentChipText }]}>
                                {String(slot.rec.data?.label ?? '')}
                              </Text>
                            </View>
                            {slot.rec.data?.note ? (
                              <Text style={[styles.moodNoteBubble, { color: theme.textSecondary }]} numberOfLines={2}>
                                &quot;{String(slot.rec.data.note)}&quot;
                              </Text>
                            ) : null}
                            {typeof slot.rec.data?.expiresAt === 'string' && (
                              <Text style={[styles.expiryTag, { color: theme.textMuted }]}>
                                Expires in {formatCountdownShort(slot.rec.data.expiresAt)}
                              </Text>
                            )}
                          </>
                        ) : (
                          <Text style={[styles.muted, { color: theme.textMuted, textAlign: 'center' }]}>
                            {slot.roleTag === 'YOU' ? 'Tap Share Mood below' : 'Quiet right now ♡'}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Share Your Current Mood (Auto-Expires)</Text>
                  <TextInput
                    value={moodNote}
                    onChangeText={setMoodNote}
                    placeholder="Add a warm note for Arya (e.g. Thinking of your smile)…"
                    placeholderTextColor={theme.placeholderText}
                    maxLength={120}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.surfaceInput,
                        borderColor: theme.surfaceInputBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                  <View style={styles.chipWrap}>
                    {[4, 8, 24].map((hr) => {
                      const active = moodExpiryHours === hr;
                      return (
                        <TouchableOpacity
                          key={hr}
                          onPress={() => setMoodExpiryHours(hr)}
                          style={[
                            styles.smallChip,
                            {
                              backgroundColor: active ? theme.accentSoftBg : theme.surfaceInput,
                              borderWidth: 1,
                              borderColor: active ? theme.accentPrimary : theme.borderSubtle,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.smallChipText,
                              { color: active ? theme.accentChipText : theme.textSecondary },
                            ]}
                          >
                            Expires {hr}h
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <View style={styles.moodGrid}>
                    {MOODS.map((m) => {
                      const active = selectedMoodChoice.id === m.id;
                      return (
                        <TouchableOpacity
                          key={m.id}
                          onPress={() => setSelectedMoodChoice(m)}
                          style={[
                            styles.moodBtn,
                            {
                              backgroundColor: active ? theme.accentSoftBg : theme.surfaceInput,
                              borderColor: active ? theme.accentPrimary : theme.borderSubtle,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 20 }}>{m.emoji}</Text>
                          <Text style={[styles.moodLbl, { color: active ? theme.accentChipText : theme.textSecondary }]}>
                            {m.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TouchableOpacity
                    onPress={() => void handleSetMood(selectedMoodChoice.id, selectedMoodChoice.label, selectedMoodChoice.emoji)}
                    style={[styles.primaryBtn, { backgroundColor: theme.accentGradient[0] }]}
                  >
                    <Text style={[styles.primaryBtnTxt, { color: theme.textOnAccent }]}>
                      Share {selectedMoodChoice.emoji} {selectedMoodChoice.label} Mood ({moodExpiryHours}h)
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {tab === 'open_when' ? (
              <View style={styles.sectionGap}>
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Create Encrypted &quot;Open When&quot; Note</Text>
                  <TextInput
                    value={openTitle}
                    onChangeText={setOpenTitle}
                    placeholder="Open when… (e.g. you miss me at night)"
                    placeholderTextColor={theme.placeholderText}
                    style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                  />
                  <TextInput
                    value={openBody}
                    onChangeText={setOpenBody}
                    placeholder="Write your heartfelt note…"
                    placeholderTextColor={theme.placeholderText}
                    multiline
                    style={[
                      styles.input,
                      {
                        minHeight: 80,
                        textAlignVertical: 'top',
                        backgroundColor: theme.surfaceInput,
                        borderColor: theme.surfaceInputBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                  <View style={styles.rowBetween}>
                    <Text style={[styles.muted, { color: theme.textMuted }]}>Time-lock days (0 = ready anytime):</Text>
                    <TextInput
                      value={openDaysLock}
                      onChangeText={setOpenDaysLock}
                      keyboardType="number-pad"
                      style={[
                        styles.input,
                        {
                          width: 70,
                          textAlign: 'center',
                          paddingVertical: 6,
                          backgroundColor: theme.surfaceInput,
                          borderColor: theme.surfaceInputBorder,
                          color: theme.textPrimary,
                        },
                      ]}
                    />
                  </View>
                  <TouchableOpacity
                    onPress={() => void handleCreateOpenWhen()}
                    style={[styles.primaryBtn, { backgroundColor: theme.accentGradient[0] }]}
                  >
                    <Text style={[styles.primaryBtnTxt, { color: theme.textOnAccent }]}>Seal & Send Open When Note</Text>
                  </TouchableOpacity>
                </View>

                {openWhenList.map((item) => {
                  const locked = item.timeLocked;
                  const revealed = openedNoteId === item.id;
                  return (
                    <View key={item.id} style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                          {locked
                            ? 'Time-Locked Open When Note'
                            : String(item.data?.title ?? 'Open When Note')}
                        </Text>
                        {item.ownerRole === myRole ? (
                          <TouchableOpacity onPress={() => void onDeleteShared('open_when', item.id)}>
                            <Ionicons name="trash-outline" size={16} color={theme.dangerText} />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      <Text style={[styles.muted, { color: theme.textMuted }]}>
                        From {resolveOwner(item.ownerRole)}
                        {item.unlockAt
                          ? ` · Unlocks ${new Date(item.unlockAt).toLocaleDateString()}`
                          : ''}
                      </Text>
                      {locked ? (
                        <Text style={[styles.lockedNote, { color: theme.goldAccent }]}>
                          Sealed on server until {item.unlockAt ? new Date(item.unlockAt).toLocaleString() : 'target date'}.
                        </Text>
                      ) : revealed ? (
                        <Text style={[styles.itemBody, { color: theme.textPrimary }]}>{String(item.data?.body ?? '')}</Text>
                      ) : (
                        <TouchableOpacity
                          onPress={() => setOpenedNoteId(item.id)}
                          style={[styles.secondaryBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                        >
                          <Text style={[styles.secondaryBtnTxt, { color: theme.accentChipText }]}>Open Letter Now</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : null}

            {tab === 'moments' ? (
              <View style={styles.sectionGap}>
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Hide Milestones Overview</Text>
                      <Text style={[styles.muted, { color: theme.textMuted }]}>Only shows dates you explicitly save manually.</Text>
                    </View>
                    <Switch
                      value={momentsHidden}
                      onValueChange={onSetMomentsHidden}
                      trackColor={{ false: theme.borderSubtle, true: theme.accentPrimary }}
                    />
                  </View>
                </View>

                {!momentsHidden ? (
                  <>
                    <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                      <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Add Confirmed Milestone Date</Text>
                      <TextInput
                        value={momentTitle}
                        onChangeText={setMomentTitle}
                        placeholder="Title (e.g. First Coffee Date)"
                        placeholderTextColor={theme.placeholderText}
                        style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                      />
                      <TextInput
                        value={momentDate}
                        onChangeText={setMomentDate}
                        placeholder="Explicit Date (YYYY-MM-DD)"
                        placeholderTextColor={theme.placeholderText}
                        style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                      />
                      <TextInput
                        value={momentNote}
                        onChangeText={setMomentNote}
                        placeholder="Memory caption (optional)"
                        placeholderTextColor={theme.placeholderText}
                        style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                      />
                      <TouchableOpacity
                        onPress={() => void handleCreateMoment()}
                        style={[styles.primaryBtn, { backgroundColor: theme.accentGradient[0] }]}
                      >
                        <Text style={[styles.primaryBtnTxt, { color: theme.textOnAccent }]}>Save Shared Moment</Text>
                      </TouchableOpacity>
                    </View>

                    {milestoneList.map((m) => (
                      <View key={m.id} style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                        <View style={styles.rowBetween}>
                          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{String(m.data?.title ?? 'Shared Moment')}</Text>
                          {m.ownerRole === myRole ? (
                            <TouchableOpacity onPress={() => void onDeleteShared(m.recordType as 'milestone', m.id)}>
                              <Ionicons name="trash-outline" size={16} color={theme.dangerText} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                        <Text style={[styles.dateTag, { color: theme.accentPrimary }]}>{String(m.data?.dateYmd ?? m.createdAt.slice(0, 10))}</Text>
                        {m.data?.note ? <Text style={[styles.itemBody, { color: theme.textSecondary }]}>{String(m.data.note)}</Text> : null}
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
                <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Send Future Time-Capsule Message</Text>
                  <TextInput
                    value={capsuleTitle}
                    onChangeText={setCapsuleTitle}
                    placeholder="Capsule title (optional, e.g. Read on Our Anniversary)"
                    placeholderTextColor={theme.placeholderText}
                    maxLength={60}
                    style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                  />
                  <TextInput
                    value={capsuleText}
                    onChangeText={setCapsuleText}
                    placeholder="Write something to unlock in the future…"
                    placeholderTextColor={theme.placeholderText}
                    multiline
                    maxLength={500}
                    style={[
                      styles.input,
                      {
                        minHeight: 78,
                        textAlignVertical: 'top',
                        backgroundColor: theme.surfaceInput,
                        borderColor: theme.surfaceInputBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                  <View style={styles.rowBetween}>
                    <Text style={[styles.muted, { color: theme.textMuted }]}>Unlock Schedule</Text>
                    <Text style={[styles.muted, { color: theme.textMuted }]}>{capsuleText.length}/500</Text>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipWrap}>
                    {(['6h', '12h', '24h', '3d', '1w', 'custom'] as const).map((preset) => {
                      const active = capsulePreset === preset;
                      const lbl =
                        preset === '3d'
                          ? '3 Days'
                          : preset === '1w'
                            ? '1 Week'
                            : preset === 'custom'
                              ? 'Custom Date'
                              : preset;
                      return (
                        <TouchableOpacity
                          key={preset}
                          onPress={() => setCapsulePreset(preset)}
                          style={[
                            styles.smallChip,
                            {
                              backgroundColor: active ? theme.accentSoftBg : theme.surfaceInput,
                              borderWidth: 1,
                              borderColor: active ? theme.accentPrimary : theme.borderSubtle,
                            },
                          ]}
                        >
                          <Text style={[styles.smallChipText, { color: active ? theme.accentChipText : theme.textSecondary }]}>
                            {lbl}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {capsulePreset === 'custom' && (
                    <View style={[styles.customStepperBox, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.muted, { color: theme.textSecondary }]}>+{customOffsetDays} day(s) ahead</Text>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <TouchableOpacity onPress={() => setCustomOffsetDays((d) => Math.max(0, d - 1))} style={[styles.smallChip, { backgroundColor: theme.surfaceCard }]}>
                            <Text style={[styles.smallChipText, { color: theme.textPrimary }]}>-1d</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => setCustomOffsetDays((d) => Math.min(365, d + 1))} style={[styles.smallChip, { backgroundColor: theme.surfaceCard }]}>
                            <Text style={[styles.smallChipText, { color: theme.textPrimary }]}>+1d</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.muted, { color: theme.textSecondary }]}>
                          Time: {String(customHour).padStart(2, '0')}:{String(customMinute).padStart(2, '0')}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <TouchableOpacity onPress={() => setCustomHour((h) => (h + 23) % 24)} style={[styles.smallChip, { backgroundColor: theme.surfaceCard }]}>
                            <Text style={[styles.smallChipText, { color: theme.textPrimary }]}>-1h</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => setCustomHour((h) => (h + 1) % 24)} style={[styles.smallChip, { backgroundColor: theme.surfaceCard }]}>
                            <Text style={[styles.smallChipText, { color: theme.textPrimary }]}>+1h</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => setCustomMinute((m) => (m + 15) % 60)} style={[styles.smallChip, { backgroundColor: theme.surfaceCard }]}>
                            <Text style={[styles.smallChipText, { color: theme.textPrimary }]}>+15m</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  )}

                  <TouchableOpacity
                    onPress={() => void handleCreateCapsule()}
                    style={[styles.primaryBtn, { backgroundColor: theme.accentGradient[0] }]}
                  >
                    <Text style={[styles.primaryBtnTxt, { color: theme.textOnAccent }]}>Seal Time Capsule</Text>
                  </TouchableOpacity>
                </View>

                {reminderList.map((r) => (
                  <View key={r.id} style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                        {String(r.data?.title || (
                          r.recordType === 'messenger_reminder'
                            ? 'Saved Message Reminder'
                            : r.recordType === 'scheduled_message'
                              ? 'Scheduled Message'
                              : 'Future Time Capsule'
                        ))}
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          void onDeleteShared(
                            r.recordType as 'time_capsule' | 'messenger_reminder' | 'scheduled_message',
                            r.id,
                          )
                        }
                      >
                        <Ionicons name="checkmark-done-outline" size={18} color={theme.accentPrimary} />
                      </TouchableOpacity>
                    </View>
                    <Text style={[styles.muted, { color: theme.textMuted }]}>
                      {r.unlockAt ? `${r.timeLocked ? `Unlocks in ${formatCountdownShort(r.unlockAt)} · ` : ''}${new Date(r.unlockAt).toLocaleString()}` : 'Active reminder'}
                    </Text>
                    {r.timeLocked ? (
                      <Text style={[styles.lockedNote, { color: theme.goldAccent }]}>Locked on backend until target timestamp.</Text>
                    ) : (
                      <Text style={[styles.itemBody, { color: theme.textPrimary }]}>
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
  moodStageBox: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
    gap: 5,
  },
  moodStageName: {
    fontSize: 13,
    fontWeight: '800',
  },
  moodNoteBubble: {
    fontSize: 11.5,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  expiryTag: {
    fontSize: 10,
    fontWeight: '700',
  },
  toastBanner: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    alignItems: 'center',
  },
  toastTxt: {
    fontSize: 12,
    fontWeight: '800',
  },
  customStepperBox: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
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
