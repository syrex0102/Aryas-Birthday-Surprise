import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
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
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import EnvelopeOpening from '@/components/EnvelopeOpening';
import { EncryptedMediaViewer } from '@/components/features/EncryptedMediaViewer';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';
import type { ChatAttachmentMeta } from '@/services/sync/privateSpaceModel';
import {
  resolveSurpriseStatus,
  type MysteryEnvelopeItem,
  type WaxSealColorId,
} from '@/services/features/twoPersonStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const WAX_COLORS: ReadonlyArray<{ id: WaxSealColorId; label: string; hex: string; border: string }> = [
  { id: 'crimson', label: 'Crimson Wax', hex: '#9D174D', border: '#F472B6' },
  { id: 'gold', label: 'Champagne Gold', hex: '#B45309', border: '#F5D28A' },
  { id: 'plum', label: 'Royal Plum', hex: '#6D28D9', border: '#C084FC' },
  { id: 'rose', label: 'Blush Rose', hex: '#BE185D', border: '#F9A8D4' },
  { id: 'midnight', label: 'Midnight Seal', hex: '#312E81', border: '#93C5FD' },
];

function getWaxDef(id?: WaxSealColorId) {
  return WAX_COLORS.find((c) => c.id === id) ?? WAX_COLORS[0];
}

function MysteryEnvelopeContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { galleryItems } = usePrivateContent();
  const privateSpace = useOptionalPrivateSpace();
  const {
    myRole,
    mysteryEnvelopes,
    getTrustedNowMs,
    upsertMysteryEnvelope,
    openMysteryEnvelope,
    withdrawMysteryEnvelope,
  } = useTwoPersonFeatures();

  const [tab, setTab] = useState<'inbox' | 'sent'>('inbox');
  const [composeOpen, setComposeOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openingEnv, setOpeningEnv] = useState<MysteryEnvelopeItem | null>(null);
  const [viewingEnv, setViewingEnv] = useState<MysteryEnvelopeItem | null>(null);

  const [title, setTitle] = useState('');
  const [secretBody, setSecretBody] = useState('');
  const [waxColor, setWaxColor] = useState<WaxSealColorId>('crimson');
  const [schedPreset, setSchedPreset] = useState<'now' | 'tonight' | 'tomorrow' | 'custom'>('tomorrow');
  const [daysOffset, setDaysOffset] = useState(2);
  const [pickedPhotoId, setPickedPhotoId] = useState<number | null>(null);
  const [pickedLocalMedia, setPickedLocalMedia] = useState<{
    uri: string;
    fileName: string;
    mimeType: string;
    kind: 'photo' | 'video';
  } | null>(null);
  const [existingAttachment, setExistingAttachment] = useState<ChatAttachmentMeta | null>(null);
  const [existingAttachmentKind, setExistingAttachmentKind] = useState<'photo' | 'video' | null>(null);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const trustedNowMs = getTrustedNowMs();

  const visibleEnvelopes = useMemo(
    () =>
      mysteryEnvelopes
        .filter((e) => (tab === 'inbox' ? e.toRole === myRole && !e.isDraft : e.fromRole === myRole))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    [myRole, mysteryEnvelopes, tab],
  );

  const unlockAtIso = useMemo(() => {
    if (schedPreset === 'now') return null;
    const d = new Date(trustedNowMs);
    if (schedPreset === 'tonight') {
      d.setHours(21, 0, 0, 0);
      if (d.getTime() <= trustedNowMs + 60_000) d.setDate(d.getDate() + 1);
      return d.toISOString();
    }
    if (schedPreset === 'tomorrow') {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d.toISOString();
    }
    d.setDate(d.getDate() + Math.max(1, daysOffset));
    d.setHours(20, 0, 0, 0);
    return d.toISOString();
  }, [daysOffset, schedPreset, trustedNowMs]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setSecretBody('');
    setWaxColor('crimson');
    setSchedPreset('tomorrow');
    setPickedPhotoId(null);
    setPickedLocalMedia(null);
    setExistingAttachment(null);
    setExistingAttachmentKind(null);
    setErrMsg(null);
  };

  const openEditor = (existing?: MysteryEnvelopeItem) => {
    resetForm();
    if (existing) {
      setEditingId(existing.id);
      setTitle(existing.title);
      setSecretBody(existing.secretBody ?? '');
      setWaxColor(existing.waxColor ?? 'crimson');
      setPickedPhotoId(existing.mediaPhotoId ?? null);
      setExistingAttachment(existing.mediaAttachment ?? null);
      setExistingAttachmentKind(existing.mediaKind ?? null);
    }
    setComposeOpen(true);
  };

  const handlePickMedia = async () => {
    setErrMsg(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrMsg('Allow media permission to tuck a private photo or video inside.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.9,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      const isVideo = a.type === 'video' || (a.mimeType ?? '').startsWith('video/');
      const limit = isVideo ? 45 * 1024 * 1024 : 20 * 1024 * 1024;
      if ((a.fileSize ?? 0) > limit) {
        setErrMsg(isVideo ? 'Video must be under 45 MB.' : 'Photo must be under 20 MB.');
        return;
      }
      setPickedLocalMedia({
        uri: a.uri,
        fileName: a.fileName ?? `envelope-${Date.now()}.${isVideo ? 'mp4' : 'jpg'}`,
        mimeType: a.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg'),
        kind: isVideo ? 'video' : 'photo',
      });
      setExistingAttachment(null);
      setExistingAttachmentKind(null);
    } catch {
      setErrMsg('Could not select media.');
    }
  };

  const handleSubmit = async (asDraft: boolean) => {
    if (!title.trim()) {
      setErrMsg('Give the sealed envelope a cover title.');
      return;
    }
    if (!asDraft && !secretBody.trim() && !pickedPhotoId && !pickedLocalMedia && !existingAttachment) {
      setErrMsg('Write your sealed letter inside the envelope.');
      return;
    }
    setBusy(true);
    setErrMsg(null);
    try {
      let mediaAttachment = existingAttachment;
      let mediaKind = existingAttachmentKind;
      if (pickedLocalMedia) {
        if (!privateSpace?.uploadEncryptedAttachmentFile) {
          throw new Error('Unlock your private vault before attaching private media.');
        }
        mediaAttachment = await privateSpace.uploadEncryptedAttachmentFile({
          localUri: pickedLocalMedia.uri,
          fileName: pickedLocalMedia.fileName,
          mimeType: pickedLocalMedia.mimeType,
          isImage: pickedLocalMedia.kind === 'photo',
        });
        mediaKind = pickedLocalMedia.kind;
      }
      const synced = await upsertMysteryEnvelope({
        id: editingId ?? undefined,
        title: title.trim(),
        secretBody: secretBody.trim(),
        waxColor,
        mediaPhotoId: pickedPhotoId,
        mediaAttachment,
        mediaKind,
        unlockAtIso,
        isDraft: asDraft,
      });
      triggerGentleHaptic('success');
      resetForm();
      setComposeOpen(false);
      setTab('sent');
      setToastMsg(
        asDraft
          ? 'Draft envelope saved ✓'
          : synced
            ? 'Wax-sealed & synced ✓'
            : 'Saved offline — connect to send',
      );
      setTimeout(() => setToastMsg(null), 2800);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Unable to seal envelope.');
    } finally {
      setBusy(false);
    }
  };

  const handleTapEnvelope = async (item: MysteryEnvelopeItem) => {
    const status = resolveSurpriseStatus(item, myRole, trustedNowMs);
    if (status === 'scheduled') {
      const unlockLabel = item.unlockAtIso
        ? new Date(item.unlockAtIso).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'the scheduled date';
      Alert.alert(
        'Envelope Sealed Until Opening Date',
        `Server time lock protects this envelope until ${unlockLabel}.`,
      );
      return;
    }
    if (status === 'ready') {
      triggerGentleHaptic('success');
      await openMysteryEnvelope(item);
      setOpeningEnv(item);
      return;
    }
    setViewingEnv(item);
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#180528', '#29093C', '#090212'];

  return (
    <LinearGradient colors={bg} style={styles.root}>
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
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="chevron-back" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>WAX-SEALED FUTURE LETTERS</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Mystery Envelope</Text>
          </View>
          <TouchableOpacity
            onPress={() => openEditor()}
            style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}
          >
            <Ionicons name="mail-outline" size={16} color={theme.textOnAccent} />
            <Text style={[styles.addBtnTxt, { color: theme.textOnAccent }]}>Seal</Text>
          </TouchableOpacity>
        </View>

        <PillSegmentedTabs
          value={tab}
          onChange={setTab}
          palette={pillPalette}
          height={42}
          accessibilityLabel="Mystery envelope views"
          items={[
            { id: 'inbox', label: 'Sealed For You' },
            { id: 'sent', label: 'Sent & Drafts' },
          ]}
        />

        {toastMsg ? (
          <View style={[styles.toastBanner, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={[styles.toastTxt, { color: theme.accentChipText }]}>{toastMsg}</Text>
          </View>
        ) : null}

        {visibleEnvelopes.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Ionicons name="mail-unread-outline" size={38} color={theme.goldAccent} />
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              {tab === 'inbox' ? 'No Sealed Envelopes Yet' : 'Write a Future Mystery Letter'}
            </Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Seal a private message or memory behind an authentic server-enforced opening date and wax seal.
            </Text>
            <TouchableOpacity
              onPress={() => openEditor()}
              style={[styles.emptyCta, { backgroundColor: theme.accentGradient[0] }]}
            >
              <Text style={[styles.emptyCtaTxt, { color: theme.textOnAccent }]}>Seal New Envelope</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {visibleEnvelopes.map((item) => {
              const status = resolveSurpriseStatus(item, myRole, trustedNowMs);
              const wax = getWaxDef(item.waxColor);
              const isLocked = status === 'scheduled';
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => (tab === 'inbox' ? void handleTapEnvelope(item) : item.isDraft ? openEditor(item) : setViewingEnv(item))}
                  activeOpacity={0.86}
                  style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: wax.border }]}
                >
                  <View style={styles.cardRow}>
                    <View style={[styles.waxCrest, { backgroundColor: wax.hex, borderColor: wax.border }]}>
                      <Ionicons name={isLocked ? 'lock-closed' : 'heart'} size={18} color="#FDE68A" />
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text style={[styles.badgeTxt, { color: wax.border }]}>{status.toUpperCase()}</Text>
                        <Text style={[styles.dateTxt, { color: theme.textMuted }]}>
                          {item.unlockAtIso
                            ? `Opens ${new Date(item.unlockAtIso).toLocaleDateString()}`
                            : 'Open anytime'}
                        </Text>
                      </View>
                      <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                      <Text style={[styles.cardSub, { color: theme.textSecondary }]} numberOfLines={2}>
                        {isLocked && tab === 'inbox'
                          ? 'Wax seal locked by server time until its opening date.'
                          : item.isDraft
                            ? 'Saved Draft — tap to continue editing'
                            : item.secretBody || 'Encrypted mystery letter'}
                      </Text>
                    </View>
                  </View>

                  {tab === 'sent' && !item.openedAtIso && (
                    <View style={styles.actionRow}>
                      <TouchableOpacity onPress={() => openEditor(item)}>
                        <Text style={[styles.actionTxt, { color: theme.accentChipText }]}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() =>
                          Alert.alert('Cancel Envelope?', item.title, [
                            { text: 'Keep', style: 'cancel' },
                            { text: 'Delete', style: 'destructive', onPress: () => void withdrawMysteryEnvelope(item.id) },
                          ])
                        }
                      >
                        <Text style={[styles.actionTxt, { color: theme.dangerText }]}>
                          {item.isDraft ? 'Discard Draft' : 'Cancel Delivery'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Lightweight Wax-Seal Envelope Opening Animation */}
      <Modal
        visible={Boolean(openingEnv)}
        transparent={false}
        animationType="fade"
        onRequestClose={() => {
          if (openingEnv) {
            const cur = openingEnv;
            setOpeningEnv(null);
            setViewingEnv(cur);
          }
        }}
      >
        <View style={{ flex: 1, backgroundColor: '#12031E' }}>
          {openingEnv && (
            <EnvelopeOpening
              title={openingEnv.title}
              letterNum={1}
              isSurprise
              onDone={() => {
                const cur = openingEnv;
                setOpeningEnv(null);
                setViewingEnv(cur);
              }}
            />
          )}
          <TouchableOpacity
            onPress={() => {
              if (openingEnv) {
                const cur = openingEnv;
                setOpeningEnv(null);
                setViewingEnv(cur);
              }
            }}
            style={[styles.skipBtn, { top: Math.max(insets.top, 16) + 8 }]}
          >
            <Text style={styles.skipTxt}>Read Now →</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* Revealed Envelope Modal */}
      <Modal visible={Boolean(viewingEnv)} transparent animationType="fade" onRequestClose={() => setViewingEnv(null)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surfaceModalSheet, borderColor: getWaxDef(viewingEnv?.waxColor).border }]}>
            <View style={[styles.waxCrest, { backgroundColor: getWaxDef(viewingEnv?.waxColor).hex, borderColor: '#F5D28A' }]}>
              <Ionicons name="mail-open" size={20} color="#FDE68A" />
            </View>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>{viewingEnv?.title}</Text>
            <Text style={[styles.revealBody, { color: theme.textSecondary }]}>
              {viewingEnv?.timeLocked
                ? 'This envelope is locked by server time until its opening date.'
                : viewingEnv?.secretBody || 'Opened with love.'}
            </Text>
            {!viewingEnv?.timeLocked && viewingEnv?.mediaAttachment ? (
              <EncryptedMediaViewer attachment={viewingEnv.mediaAttachment} kind={viewingEnv.mediaKind} height={180} />
            ) : null}
            {viewingEnv?.mediaPhotoId && !viewingEnv.timeLocked ? (
              (() => {
                const mem = galleryItems.find((g) => g.id === viewingEnv.mediaPhotoId);
                return mem ? (
                  <PrivateVaultImage assetId={mem.assetId} style={{ width: '100%', height: 150, borderRadius: 14 }} />
                ) : null;
              })()
            ) : null}
            <TouchableOpacity
              onPress={() => setViewingEnv(null)}
              style={[styles.modalPrimaryBtn, { backgroundColor: theme.accentGradient[0] }]}
            >
              <Text style={[styles.modalPrimaryTxt, { color: theme.textOnAccent }]}>Close Letter</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Composer Modal */}
      <Modal visible={composeOpen} transparent animationType="slide" onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop, justifyContent: 'flex-end', padding: 0 }]}
        >
          <View style={[styles.composeSheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <View style={styles.header}>
              <Text style={[styles.modalTitle, { flex: 1, textAlign: 'left', color: theme.textPrimary }]}>
                {editingId ? 'Edit Sealed Envelope' : 'Seal a Mystery Envelope'}
              </Text>
              <TouchableOpacity onPress={() => setComposeOpen(false)} style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                <Ionicons name="close" size={19} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {errMsg ? (
                <View style={[styles.errBox, { backgroundColor: theme.dangerTint }]}>
                  <Text style={{ color: theme.dangerText, fontSize: 12, fontWeight: '700' }}>{errMsg}</Text>
                </View>
              ) : null}

              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Envelope cover title (e.g. Open on our anniversary)"
                placeholderTextColor={theme.placeholderText}
                maxLength={65}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />

              <TextInput
                value={secretBody}
                onChangeText={setSecretBody}
                placeholder="Write your secret letter inside…"
                placeholderTextColor={theme.placeholderText}
                multiline
                maxLength={800}
                style={[
                  styles.input,
                  {
                    height: 112,
                    paddingTop: 10,
                    textAlignVertical: 'top',
                    backgroundColor: theme.surfaceInput,
                    borderColor: theme.surfaceInputBorder,
                    color: theme.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Wax Seal Shade</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {WAX_COLORS.map((w) => {
                  const active = waxColor === w.id;
                  return (
                    <TouchableOpacity
                      key={w.id}
                      onPress={() => setWaxColor(w.id)}
                      style={[
                        styles.chip,
                        { backgroundColor: active ? `${w.hex}33` : theme.surfaceInput, borderColor: active ? w.border : theme.borderSubtle },
                      ]}
                    >
                      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: w.hex, borderWidth: 1, borderColor: w.border }} />
                      <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>{w.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Opening Date</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(
                  [
                    { id: 'now', label: 'Anytime' },
                    { id: 'tonight', label: 'Tonight 9 PM' },
                    { id: 'tomorrow', label: 'Tomorrow 9 AM' },
                    { id: 'custom', label: `+${daysOffset} Days` },
                  ] as const
                ).map((opt) => {
                  const active = schedPreset === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => setSchedPreset(opt.id)}
                      style={[styles.chip, { backgroundColor: active ? theme.accentSoftBg : theme.surfaceInput, borderColor: active ? theme.accentPrimary : theme.borderSubtle }]}
                    >
                      <Text style={{ color: active ? theme.accentChipText : theme.textSecondary, fontSize: 12, fontWeight: '700' }}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {schedPreset === 'custom' && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <TouchableOpacity onPress={() => setDaysOffset((d) => Math.max(1, d - 1))} style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}>
                    <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>-1 Day</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setDaysOffset((d) => Math.min(365, d + 1))} style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}>
                    <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>+1 Day</Text>
                  </TouchableOpacity>
                  <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '700' }}>
                    {unlockAtIso ? new Date(unlockAtIso).toLocaleDateString() : ''}
                  </Text>
                </View>
              )}

              <TouchableOpacity
                disabled={busy}
                onPress={() => void handlePickMedia()}
                style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle, alignSelf: 'flex-start' }]}
              >
                <Ionicons name="lock-closed" size={14} color={theme.accentPrimary} />
                <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                  {pickedLocalMedia
                    ? `Selected: ${pickedLocalMedia.fileName}`
                    : existingAttachment
                      ? 'Encrypted attachment included'
                      : 'Attach Private Photo or Video'}
                </Text>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => void handleSubmit(true)}
                  style={[styles.modalGhostBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}
                >
                  <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Save Draft</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => void handleSubmit(false)}
                  style={[styles.modalPrimaryBtn, { flex: 1.4, backgroundColor: theme.accentGradient[0], opacity: busy ? 0.65 : 1 }]}
                >
                  <Text style={[styles.modalPrimaryTxt, { color: theme.textOnAccent }]}>
                    {busy ? 'Sealing…' : editingId ? 'Update & Seal' : 'Seal Envelope'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </LinearGradient>
  );
}

export default function MysteryEnvelopeScreen() {
  return (
    <PrivateContentGate sectionLabel="Mystery Envelope">
      <MysteryEnvelopeContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 25, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 14, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  addBtnTxt: { fontSize: 12.5, fontWeight: '900' },
  toastBanner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  toastTxt: { fontSize: 12.5, fontWeight: '800' },
  emptyBox: { paddingHorizontal: 22, paddingVertical: 30, borderRadius: 24, borderWidth: 1, alignItems: 'center', gap: 12 },
  emptyTitle: { fontSize: 19, fontWeight: '800', fontFamily: SERIF, textAlign: 'center' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  emptyCta: { marginTop: 4, height: 42, paddingHorizontal: 22, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  emptyCtaTxt: { fontSize: 13.5, fontWeight: '800' },
  card: { borderRadius: 20, borderWidth: 1, padding: 15, gap: 10 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  waxCrest: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  badgeTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  dateTxt: { fontSize: 11.5, fontWeight: '700' },
  cardTitle: { fontSize: 16.5, fontWeight: '800', fontFamily: SERIF },
  cardSub: { fontSize: 12.5, lineHeight: 18 },
  actionRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 14 },
  actionTxt: { fontSize: 12, fontWeight: '700' },
  skipBtn: {
    position: 'absolute',
    right: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: '#F5D28A',
  },
  skipTxt: { color: '#F5D28A', fontSize: 12.5, fontWeight: '800' },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 24, padding: 20, borderWidth: 1.5, gap: 12, alignItems: 'center' },
  composeSheet: { width: '100%', maxHeight: '90%', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, borderTopWidth: 1.5, gap: 12 },
  errBox: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '800' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 12, borderWidth: 1 },
  modalTitle: { fontSize: 19, fontWeight: '800', fontFamily: SERIF, textAlign: 'center' },
  revealBody: { fontSize: 14.5, lineHeight: 22, textAlign: 'center', width: '100%' },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  modalPrimaryBtn: { width: '100%', height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  modalPrimaryTxt: { fontSize: 13.5, fontWeight: '800' },
  modalGhostBtn: { height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
