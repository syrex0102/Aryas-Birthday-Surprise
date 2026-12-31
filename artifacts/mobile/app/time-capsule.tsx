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
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { EncryptedMediaViewer } from '@/components/features/EncryptedMediaViewer';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { useExpansionFeatures } from '@/hooks/useExpansionFeatures';
import {
  evaluateCapsuleUnlock,
  type TimeCapsuleItem,
} from '@/services/features/expansionFeaturesModel';
import type { ChatAttachmentMeta } from '@/services/sync/privateSpaceModel';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function formatCountdownMs(ms: number): string {
  if (ms <= 0) return 'Ready to unlock';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h remaining`;
  return `${hrs}h ${mins}m remaining`;
}

function TimeCapsuleContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { galleryItems } = usePrivateContent();
  const privateSpace = useOptionalPrivateSpace();
  const {
    loaded,
    myRole,
    isOnline,
    hasTrustedServerTime,
    getTrustedNowMs,
    capsules,
    upsertCapsule,
    markCapsuleOpened,
    deleteCapsule,
  } = useExpansionFeatures();

  const [tab, setTab] = useState<'inbox' | 'sent'>('inbox');
  const [composeOpen, setComposeOpen] = useState(false);
  const [viewing, setViewing] = useState<TimeCapsuleItem | null>(null);

  const [title, setTitle] = useState('');
  const [hint, setHint] = useState('');
  const [message, setMessage] = useState('');
  const [daysPreset, setDaysPreset] = useState(7);
  const [pickedPhotoId, setPickedPhotoId] = useState<number | null>(null);
  const [pickedMedia, setPickedMedia] = useState<{
    uri: string;
    fileName: string;
    mimeType: string;
    kind: 'photo' | 'video';
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const trustedNowMs = getTrustedNowMs();

  const visibleCapsules = useMemo(
    () =>
      capsules
        .filter((c) => (tab === 'inbox' ? c.toRole === myRole : c.fromRole === myRole))
        .sort((a, b) => Date.parse(a.unlockAtIso) - Date.parse(b.unlockAtIso)),
    [capsules, myRole, tab],
  );

  const handlePickMedia = async () => {
    setErrMsg(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrMsg('Allow media permission to attach a photo or short video.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.9,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const isVideo = asset.type === 'video' || (asset.mimeType ?? '').startsWith('video/');
    const limit = isVideo ? 45 * 1024 * 1024 : 20 * 1024 * 1024;
    if ((asset.fileSize ?? 0) > limit) {
      setErrMsg(isVideo ? 'Capsule videos are capped at 45 MB.' : 'Capsule photos are capped at 20 MB.');
      return;
    }
    setPickedMedia({
      uri: asset.uri,
      fileName: asset.fileName ?? `capsule-${Date.now()}.${isVideo ? 'mp4' : 'jpg'}`,
      mimeType: asset.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg'),
      kind: isVideo ? 'video' : 'photo',
    });
  };

  const handleSealCapsule = async () => {
    if (!title.trim()) {
      setErrMsg('Give this Future Time Capsule a title.');
      return;
    }
    if (!message.trim() && !pickedPhotoId && !pickedMedia) {
      setErrMsg('Write your future message or attach a memory.');
      return;
    }
    setBusy(true);
    setErrMsg(null);
    try {
      let mediaAttachment: ChatAttachmentMeta | null = null;
      let mediaKind: 'photo' | 'video' | null = null;
      if (pickedMedia) {
        if (!privateSpace?.uploadEncryptedAttachmentFile) {
          throw new Error('Unlock your Private Vault before attaching media.');
        }
        mediaAttachment = await privateSpace.uploadEncryptedAttachmentFile({
          localUri: pickedMedia.uri,
          fileName: pickedMedia.fileName,
          mimeType: pickedMedia.mimeType,
          isImage: pickedMedia.kind === 'photo',
        });
        mediaKind = pickedMedia.kind;
      }
      const unlockAtIso = new Date(trustedNowMs + Math.max(1, daysPreset) * 86_400_000).toISOString();
      await upsertCapsule({
        title: title.trim(),
        hint: hint.trim() || undefined,
        message: message.trim(),
        photoId: pickedPhotoId,
        mediaAttachment,
        mediaKind,
        unlockAtIso,
      });
      triggerGentleHaptic('success');
      setTitle('');
      setHint('');
      setMessage('');
      setPickedPhotoId(null);
      setPickedMedia(null);
      setComposeOpen(false);
      setTab('sent');
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Unable to seal time capsule.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenCapsule = async (cap: TimeCapsuleItem) => {
    const evalRes = evaluateCapsuleUnlock({
      capsule: cap,
      viewerRole: myRole,
      trustedNowMs,
      hasTrustedServerTime,
      isOnline,
    });
    if (!evalRes.unlocked) {
      const unlockDateStr = new Date(cap.unlockAtIso).toLocaleString([], {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const detail =
        evalRes.reason === 'offline_verification_required'
          ? `Connect to the internet so trusted server time can confirm ${unlockDateStr} has arrived. Local device clock changes cannot unlock sealed capsules.`
          : `Sealed until ${unlockDateStr} (${formatCountdownMs(evalRes.remainingMs)}). Locked content stays hidden.`;
      Alert.alert('Capsule Locked', detail);
      return;
    }
    if (cap.toRole === myRole) {
      await markCapsuleOpened(cap);
    }
    setViewing(cap);
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#120528', '#250A46', '#080114'];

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
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>SERVER-VERIFIED FUTURE LOCK</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Future Time Capsule</Text>
          </View>
          <TouchableOpacity
            onPress={() => setComposeOpen(true)}
            style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}
          >
            <Ionicons name="hourglass-outline" size={16} color={theme.textOnAccent} />
            <Text style={{ color: theme.textOnAccent, fontSize: 12.5, fontWeight: '900' }}>Seal</Text>
          </TouchableOpacity>
        </View>

        <PillSegmentedTabs
          value={tab}
          onChange={setTab}
          palette={pillPalette}
          height={42}
          accessibilityLabel="Time capsules view"
          items={[
            { id: 'inbox', label: 'For You' },
            { id: 'sent', label: 'Sealed By You' },
          ]}
        />

        {!isOnline ? (
          <View style={[styles.offlineCard, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Ionicons name="cloud-offline-outline" size={16} color={theme.accentPrimary} />
            <Text style={{ color: theme.accentChipText, fontSize: 12, flex: 1 }}>
              Offline mode: locked partner capsules require trusted server time verification before unlocking.
            </Text>
          </View>
        ) : null}

        {!loaded ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={{ color: theme.textSecondary }}>Checking sealed vaults…</Text>
          </View>
        ) : visibleCapsules.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Ionicons name="hourglass-outline" size={30} color={theme.goldAccent} />
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>No Time Capsules Here</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
              Seal a message or photo today to unlock weeks, months, or a whole year later.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {visibleCapsules.map((cap) => {
              const evalRes = evaluateCapsuleUnlock({
                capsule: cap,
                viewerRole: myRole,
                trustedNowMs,
                hasTrustedServerTime,
                isOnline,
              });
              return (
                <TouchableOpacity
                  key={cap.id}
                  onPress={() => void handleOpenCapsule(cap)}
                  style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]} numberOfLines={1}>
                      {cap.title}
                    </Text>
                    <View
                      style={[
                        styles.badge,
                        { backgroundColor: evalRes.unlocked ? 'rgba(52,211,153,0.18)' : 'rgba(245,210,138,0.16)' },
                      ]}
                    >
                      <Text style={{ color: evalRes.unlocked ? '#34D399' : '#F5D28A', fontSize: 11, fontWeight: '900' }}>
                        {evalRes.reason === 'opened' ? 'OPENED' : evalRes.unlocked ? 'READY' : 'LOCKED'}
                      </Text>
                    </View>
                  </View>
                  {cap.hint ? (
                    <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>{cap.hint}</Text>
                  ) : null}
                  <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                    Unlocks: {new Date(cap.unlockAtIso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                    {formatCountdownMs(evalRes.remainingMs)} ({cap.createdTimezone})
                  </Text>
                  {cap.fromRole === myRole ? (
                    <TouchableOpacity
                      onPress={() =>
                        Alert.alert('Delete Time Capsule?', cap.title, [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Delete', style: 'destructive', onPress: () => void deleteCapsule(cap.id) },
                        ])
                      }
                      style={{ alignSelf: 'flex-end' }}
                    >
                      <Text style={{ color: theme.dangerText, fontSize: 12, fontWeight: '700' }}>Withdraw</Text>
                    </TouchableOpacity>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Reveal Modal */}
      <Modal visible={Boolean(viewing)} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={[styles.backdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>TIME CAPSULE UNSEALED</Text>
            <Text style={[styles.title, { color: theme.textPrimary, fontSize: 20 }]}>{viewing?.title}</Text>
            {viewing?.message ? (
              <Text style={{ color: theme.textPrimary, fontSize: 15, lineHeight: 22 }}>{viewing.message}</Text>
            ) : null}
            {viewing?.mediaAttachment ? (
              <EncryptedMediaViewer
                attachment={viewing.mediaAttachment}
                kind={viewing.mediaKind === 'video' ? 'video' : 'photo'}
                height={200}
              />
            ) : null}
            {viewing?.photoId ? (
              (() => {
                const mem = galleryItems.find((g) => g.id === viewing.photoId);
                return mem ? (
                  <PrivateVaultImage assetId={mem.assetId} style={{ width: '100%', height: 170, borderRadius: 12 }} />
                ) : null;
              })()
            ) : null}
            <TouchableOpacity onPress={() => setViewing(null)} style={[styles.ctaBtn, { backgroundColor: theme.accentGradient[0], width: '100%' }]}>
              <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Compose Capsule Modal */}
      <Modal visible={composeOpen} transparent animationType="slide" onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.sheetBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
              <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>Seal a Future Capsule</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Visible label (safe while locked)"
                placeholderTextColor={theme.placeholderText}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <TextInput
                value={hint}
                onChangeText={setHint}
                placeholder="Optional teaser clue (safe for notification preview)"
                placeholderTextColor={theme.placeholderText}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[1, 7, 30, 90, 365].map((d) => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setDaysPreset(d)}
                    style={[
                      styles.chip,
                      { backgroundColor: daysPreset === d ? theme.accentSoftBg : theme.surfaceInput, borderColor: daysPreset === d ? theme.accentPrimary : theme.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: daysPreset === d ? theme.accentChipText : theme.textPrimary, fontSize: 12, fontWeight: '800' }}>
                      {d === 1 ? '1 Day' : d === 7 ? '1 Week' : d === 30 ? '1 Month' : d === 90 ? '3 Months' : '1 Year'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                value={message}
                onChangeText={setMessage}
                placeholder="Secret message sealed inside until unlock date…"
                placeholderTextColor={theme.placeholderText}
                multiline
                style={[styles.input, { height: 96, paddingTop: 10, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <TouchableOpacity
                onPress={() => void handlePickMedia()}
                style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle, alignSelf: 'flex-start' }]}
              >
                <Ionicons name="lock-closed" size={14} color={theme.accentPrimary} />
                <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                  {pickedMedia ? `${pickedMedia.kind}: ${pickedMedia.fileName}` : 'Attach Private Photo / Video'}
                </Text>
              </TouchableOpacity>
              {errMsg ? <Text style={{ color: theme.dangerText, fontSize: 12 }}>{errMsg}</Text> : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setComposeOpen(false)} style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}>
                  <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={busy} onPress={() => void handleSealCapsule()} style={[styles.ctaBtn, { flex: 1.5, backgroundColor: theme.accentGradient[0] }]}>
                  <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>{busy ? 'Sealing…' : 'Lock Capsule'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </LinearGradient>
  );
}

export default function TimeCapsuleScreen() {
  return (
    <PrivateContentGate sectionLabel="Future Time Capsule">
      <TimeCapsuleContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 22, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 5 },
  offlineCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 12, borderWidth: 1 },
  card: { padding: 15, borderRadius: 18, borderWidth: 1, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800', fontFamily: SERIF },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  emptyBox: { padding: 24, borderRadius: 20, borderWidth: 1, alignItems: 'center', gap: 10 },
  ctaBtn: { height: 42, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 380, borderRadius: 22, padding: 20, borderWidth: 1.5, gap: 12 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, borderTopWidth: 1.5, maxHeight: '88%' },
  input: { height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, height: 32, borderRadius: 10, borderWidth: 1 },
});
