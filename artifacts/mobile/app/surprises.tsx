import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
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
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { CoupleAvatarSeal } from '@/components/privacy/CoupleAvatarSeal';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';
import {
  resolveSurpriseStatus,
  type SurpriseBoxItem,
  type SurpriseWrapStyleId,
} from '@/services/features/twoPersonStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const USE_NATIVE = Platform.OS !== 'web';

interface WrapStyleDef {
  id: SurpriseWrapStyleId;
  label: string;
  ribbon: readonly [string, string];
  tint: string;
  accent: string;
}

const WRAP_STYLES: readonly WrapStyleDef[] = [
  { id: 'rose-velvet', label: 'Rose Velvet', ribbon: ['#EC4899', '#9D174D'], tint: 'rgba(236,72,153,0.16)', accent: '#FF6BB5' },
  { id: 'pastel-blush', label: 'Pastel Blush', ribbon: ['#F9A8D4', '#DB2777'], tint: 'rgba(249,168,212,0.20)', accent: '#F472B6' },
  { id: 'starlight-gold', label: 'Starlight Gold', ribbon: ['#F5D28A', '#D97706'], tint: 'rgba(245,210,138,0.18)', accent: '#F5D28A' },
  { id: 'lavender-dream', label: 'Lavender Dream', ribbon: ['#C084FC', '#7E22CE'], tint: 'rgba(192,132,252,0.18)', accent: '#C084FC' },
  { id: 'midnight-plum', label: 'Midnight Plum', ribbon: ['#7C3AED', '#4C1D95'], tint: 'rgba(124,58,237,0.18)', accent: '#A78BFA' },
];

const QUICK_IDEA_PROMPTS = [
  { label: 'Miss Me Note', title: 'Open when you miss me ♡', prompt: 'Whenever the distance feels heavy, remember I am right here thinking of you…' },
  { label: 'Midnight Love', title: 'For tonight at midnight ✨', prompt: 'You are my favorite last thought every single night.' },
  { label: 'Date Clue', title: 'Our Next Date Clue', prompt: 'Dress cozy and meet me ready for our next little adventure…' },
] as const;

function resolveWrapStyle(id?: SurpriseWrapStyleId): WrapStyleDef {
  return WRAP_STYLES.find((w) => w.id === id) ?? WRAP_STYLES[0];
}

function formatUnlockCountdown(iso?: string | null): string {
  if (!iso) return 'Ready anytime';
  const diff = Date.parse(iso) - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 'Ready to unwrap!';
  const minsTotal = Math.floor(diff / 60_000);
  const days = Math.floor(minsTotal / 1440);
  const hrs = Math.floor((minsTotal % 1440) / 60);
  const mins = minsTotal % 60;
  if (days > 0) return `Unlocks in ${days}d ${hrs}h`;
  if (hrs > 0) return `Unlocks in ${hrs}h ${mins}m`;
  return `Unlocks in ${Math.max(1, mins)}m`;
}

function SurpriseBoxContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { galleryItems } = usePrivateContent();
  const { myRole, surprises, createSurprise, openSurprise, withdrawSurprise } =
    useTwoPersonFeatures();

  const [tab, setTab] = useState<'inbox' | 'sent'>('inbox');
  const [composeOpen, setComposeOpen] = useState(false);
  const [viewing, setViewing] = useState<SurpriseBoxItem | null>(null);

  const [title, setTitle] = useState('');
  const [secretBody, setSecretBody] = useState('');
  const [wrapStyle, setWrapStyle] = useState<SurpriseWrapStyleId>('rose-velvet');
  const [scheduleMode, setScheduleMode] = useState<'now' | '6h' | '24h' | 'custom'>('now');
  const [customDays, setCustomDays] = useState(1);
  const [customHour, setCustomHour] = useState(20);
  const [customMinute, setCustomMinute] = useState(0);
  const [pickedPhotoId, setPickedPhotoId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const emptyPulse = useRef(new Animated.Value(0)).current;
  const revealScale = useRef(new Animated.Value(0.85)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(emptyPulse, { toValue: 1, duration: 2000, useNativeDriver: USE_NATIVE }),
        Animated.timing(emptyPulse, { toValue: 0, duration: 2000, useNativeDriver: USE_NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [emptyPulse]);

  useEffect(() => {
    if (!viewing) return;
    revealScale.setValue(0.84);
    Animated.spring(revealScale, { toValue: 1, friction: 6, tension: 80, useNativeDriver: USE_NATIVE }).start();
  }, [revealScale, viewing]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2600);
  };

  const visibleList = useMemo(() => {
    return surprises
      .filter((s) => (tab === 'inbox' ? s.toRole === myRole : s.fromRole === myRole))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [myRole, surprises, tab]);

  const resolvedScheduleIso = useMemo(() => {
    if (scheduleMode === 'now') return null;
    if (scheduleMode === '6h') return new Date(Date.now() + 6 * 3600_000).toISOString();
    if (scheduleMode === '24h') return new Date(Date.now() + 24 * 3600_000).toISOString();
    const target = new Date();
    target.setDate(target.getDate() + Math.max(0, customDays));
    target.setHours(customHour, customMinute, 0, 0);
    if (target.getTime() <= Date.now() + 60_000) {
      target.setDate(target.getDate() + 1);
    }
    return target.toISOString();
  }, [customDays, customHour, customMinute, scheduleMode]);

  const handleOpenComposeWithIdea = (idea?: (typeof QUICK_IDEA_PROMPTS)[number]) => {
    setFormError(null);
    if (idea) {
      setTitle(idea.title);
      setSecretBody(idea.prompt);
    }
    setComposeOpen(true);
  };

  const handleCreate = async () => {
    if (!title.trim()) {
      setFormError('Add a visible gift label (without spoiling the secret!).');
      return;
    }
    if (!secretBody.trim()) {
      setFormError('Write your hidden surprise note inside the box.');
      return;
    }
    setFormError(null);
    await createSurprise({
      title: title.trim(),
      secretBody: secretBody.trim(),
      mediaPhotoId: pickedPhotoId,
      wrapStyle,
      unlockAtIso: resolvedScheduleIso,
    });
    triggerGentleHaptic('success');
    setTitle('');
    setSecretBody('');
    setPickedPhotoId(null);
    setScheduleMode('now');
    setComposeOpen(false);
    setTab('sent');
    showToast('Surprise wrapped & sealed ✓');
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
      triggerGentleHaptic('success');
      await openSurprise(item);
    }
    setViewing(item);
  };

  const floatY = emptyPulse.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
  const selectedWrap = resolveWrapStyle(wrapStyle);
  const bgGradient: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#1B062B', '#2E0938', '#090211'];

  return (
    <LinearGradient colors={bgGradient} style={styles.root}>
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
            <Text style={[styles.eyebrow, { color: theme.accentPrimary }]}>SERVER-LOCKED PRIVATE SURPRISES</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Surprise Box</Text>
          </View>
          <TouchableOpacity
            onPress={() => handleOpenComposeWithIdea()}
            style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}
          >
            <Ionicons name="gift-outline" size={16} color={theme.textOnAccent} />
            <Text style={[styles.addBtnTxt, { color: theme.textOnAccent }]}>Send</Text>
          </TouchableOpacity>
        </View>

        <PillSegmentedTabs
          value={tab}
          onChange={setTab}
          palette={pillPalette}
          height={42}
          accessibilityLabel="Surprise box views"
          items={[
            { id: 'inbox', label: 'For You' },
            { id: 'sent', label: 'Sent By You' },
          ]}
        />

        {toastMsg ? (
          <View style={[styles.toastBanner, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={[styles.toastTxt, { color: theme.accentChipText }]}>{toastMsg}</Text>
          </View>
        ) : null}

        {visibleList.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Animated.View style={{ transform: [{ translateY: floatY }], alignItems: 'center' }}>
              <View style={[styles.emptyHalo, { backgroundColor: theme.accentSoftBg, borderColor: theme.borderStrong }]}>
                <CoupleAvatarSeal size={58} accentHex={theme.accentPrimary} />
                <View style={[styles.emptyGiftCorner, { backgroundColor: theme.accentGradient[0] }]}>
                  <Ionicons name="gift" size={15} color={theme.textOnAccent} />
                </View>
              </View>
            </Animated.View>

            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              {tab === 'inbox' ? 'Your Surprise Box is Waiting' : 'No Sent Surprises Yet'}
            </Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Wrap an encrypted love note, secret date clue, or scheduled memory tied with our Couple Seal.
            </Text>

            <TouchableOpacity
              onPress={() => handleOpenComposeWithIdea()}
              style={[styles.emptyCta, { backgroundColor: theme.accentGradient[0] }]}
            >
              <Ionicons name="sparkles" size={15} color={theme.textOnAccent} />
              <Text style={[styles.emptyCtaTxt, { color: theme.textOnAccent }]}>Wrap a Surprise</Text>
            </TouchableOpacity>

            <Text style={[styles.ideasHdr, { color: theme.textMuted }]}>QUICK SURPRISE IDEAS</Text>
            <View style={styles.ideasRow}>
              {QUICK_IDEA_PROMPTS.map((idea) => (
                <TouchableOpacity
                  key={idea.label}
                  onPress={() => handleOpenComposeWithIdea(idea)}
                  style={[styles.ideaChip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                >
                  <Text style={[styles.ideaChipTxt, { color: theme.accentChipText }]}>{idea.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {visibleList.map((item) => {
              const status = resolveSurpriseStatus(item, myRole, Date.now());
              const isLocked = status === 'scheduled';
              const wStyle = resolveWrapStyle(item.wrapStyle);
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => (tab === 'inbox' ? void handleOpenTap(item) : setViewing(item))}
                  activeOpacity={0.86}
                  style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: wStyle.accent }]}
                >
                  {/* Decorative Top Ribbon Accent */}
                  <LinearGradient
                    colors={wStyle.ribbon}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.giftRibbonTop}
                  />
                  <View style={styles.cardBodyWrap}>
                    <View style={styles.cardTop}>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: status === 'ready' ? wStyle.ribbon[0] : theme.accentSoftBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusTxt,
                            { color: status === 'ready' ? '#FFFFFF' : theme.accentChipText },
                          ]}
                        >
                          {status.toUpperCase()}
                        </Text>
                      </View>
                      {item.unlockAtIso ? (
                        <Text style={[styles.unlockTxt, { color: theme.goldAccent }]}>
                          {isLocked ? formatUnlockCountdown(item.unlockAtIso) : `Unlocked ${new Date(item.unlockAtIso).toLocaleDateString()}`}
                        </Text>
                      ) : (
                        <Text style={[styles.unlockTxt, { color: theme.textMuted }]}>Anytime Gift</Text>
                      )}
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <CoupleAvatarSeal size={38} accentHex={wStyle.accent} animate={status === 'ready'} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                        <Text style={[styles.cardSub, { color: theme.textSecondary }]} numberOfLines={2}>
                          {isLocked && tab === 'inbox'
                            ? 'Sealed securely — contents stay hidden until the unlock time.'
                            : item.openedAtIso
                              ? 'Opened · Tap to revisit this keepsake'
                              : tab === 'inbox'
                                ? 'Ready! Tap to break the wax seal & unwrap'
                                : item.secretBody || 'Encrypted surprise wrapped'}
                        </Text>
                      </View>
                    </View>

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
                        <Text style={[styles.withdrawTxt, { color: theme.dangerText }]}>Withdraw Before Open</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Open / Unwrap Surprise Modal (respects timeLocked strictly!) */}
      <Modal visible={Boolean(viewing)} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <Animated.View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surfaceModalSheet,
                borderColor: resolveWrapStyle(viewing?.wrapStyle).accent,
                transform: [{ scale: revealScale }],
              },
            ]}
          >
            <CoupleAvatarSeal size={56} accentHex={resolveWrapStyle(viewing?.wrapStyle).accent} />
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>{viewing?.title}</Text>
            <Text style={[styles.revealBody, { color: theme.textSecondary }]}>
              {viewing?.timeLocked
                ? 'Sealed securely on server until unlock date.'
                : viewing?.secretBody || 'Unwrapped!'}
            </Text>
            {viewing?.mediaPhotoId && !viewing.timeLocked ? (
              (() => {
                const mem = galleryItems.find((g) => g.id === viewing.mediaPhotoId);
                return mem ? (
                  <View style={{ alignItems: 'center', gap: 6, width: '100%' }}>
                    <PrivateVaultImage
                      assetId={mem.assetId}
                      style={{ width: '100%', height: 150, borderRadius: 14 }}
                    />
                    <Text style={[styles.unlockTxt, { color: theme.goldAccent }]}>Memory: {mem.title}</Text>
                  </View>
                ) : null;
              })()
            ) : null}
            <TouchableOpacity
              onPress={() => setViewing(null)}
              style={[styles.modalPrimaryBtn, { backgroundColor: theme.accentGradient[0] }]}
            >
              <Text style={[styles.modalPrimaryTxt, { color: theme.textOnAccent }]}>Keep Close</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Modal>

      {/* Wrap a New Surprise Modal */}
      <Modal visible={composeOpen} transparent animationType="slide" onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop, justifyContent: 'flex-end', padding: 0 }]}
        >
          <View style={[styles.composeSheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <View style={styles.composeTop}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.eyebrow, { color: theme.accentPrimary }]}>ENCRYPTED GIFT COMPOSER</Text>
                <Text style={[styles.modalTitle, { color: theme.textPrimary, textAlign: 'left' }]}>Wrap a New Surprise</Text>
              </View>
              <TouchableOpacity
                onPress={() => setComposeOpen(false)}
                style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
              >
                <Ionicons name="close" size={19} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {/* Live Gift Preview Card */}
              <View style={[styles.livePreviewBox, { backgroundColor: selectedWrap.tint, borderColor: selectedWrap.accent }]}>
                <LinearGradient colors={selectedWrap.ribbon} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.giftRibbonTop} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
                  <CoupleAvatarSeal size={42} accentHex={selectedWrap.accent} animate={false} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary, fontSize: 15 }]} numberOfLines={1}>
                      {title.trim() || 'Your Surprise Label Preview'}
                    </Text>
                    <Text style={[styles.unlockTxt, { color: theme.textSecondary }]}>
                      {selectedWrap.label} · {resolvedScheduleIso ? formatUnlockCountdown(resolvedScheduleIso) : 'Unlocks right away'}
                    </Text>
                  </View>
                </View>
              </View>

              {formError ? (
                <View style={[styles.errorBanner, { backgroundColor: theme.dangerTint }]}>
                  <Text style={{ color: theme.dangerText, fontSize: 12, fontWeight: '700' }}>{formError}</Text>
                </View>
              ) : null}

              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Visible cover label (no spoilers!)"
                placeholderTextColor={theme.placeholderText}
                maxLength={65}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />

              <View style={{ gap: 4 }}>
                <TextInput
                  value={secretBody}
                  onChangeText={setSecretBody}
                  placeholder="Hidden note (encrypted & locked until unlock time)…"
                  placeholderTextColor={theme.placeholderText}
                  multiline
                  maxLength={600}
                  style={[
                    styles.input,
                    {
                      height: 98,
                      paddingTop: 10,
                      textAlignVertical: 'top',
                      backgroundColor: theme.surfaceInput,
                      borderColor: theme.surfaceInputBorder,
                      color: theme.textPrimary,
                    },
                  ]}
                />
                <Text style={{ color: theme.textMuted, fontSize: 10.5, textAlign: 'right' }}>
                  {secretBody.length}/600
                </Text>
              </View>

              {/* Wrap & Ribbon Style Picker */}
              <View style={{ gap: 6 }}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Wrap &amp; Ribbon Style</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {WRAP_STYLES.map((ws) => {
                    const active = wrapStyle === ws.id;
                    return (
                      <TouchableOpacity
                        key={ws.id}
                        onPress={() => setWrapStyle(ws.id)}
                        style={[
                          styles.styleChip,
                          {
                            backgroundColor: active ? ws.tint : theme.surfaceInput,
                            borderColor: active ? ws.accent : theme.borderSubtle,
                          },
                        ]}
                      >
                        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: ws.ribbon[0] }} />
                        <Text style={[styles.styleChipTxt, { color: theme.textPrimary }]}>{ws.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* Unlock Schedule Picker */}
              <View style={{ gap: 6 }}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Unlock Schedule</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {(
                    [
                      { id: 'now', label: 'Unlock Now' },
                      { id: '6h', label: 'Lock 6h' },
                      { id: '24h', label: 'Lock 24h' },
                      { id: 'custom', label: 'Pick Date & Time' },
                    ] as const
                  ).map((opt) => {
                    const active = scheduleMode === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        onPress={() => setScheduleMode(opt.id)}
                        style={[
                          styles.styleChip,
                          {
                            backgroundColor: active ? theme.accentSoftBg : theme.surfaceInput,
                            borderColor: active ? theme.accentPrimary : theme.borderSubtle,
                          },
                        ]}
                      >
                        <Text style={[styles.styleChipTxt, { color: active ? theme.accentChipText : theme.textSecondary }]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {scheduleMode === 'custom' && (
                  <View style={[styles.customSchedBox, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}>
                    <View style={styles.schedRow}>
                      <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                        Date: +{customDays} day(s)
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <TouchableOpacity onPress={() => setCustomDays((d) => Math.max(0, d - 1))} style={[styles.stepBtn, { backgroundColor: theme.surfaceCard }]}>
                          <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>-1d</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setCustomDays((d) => Math.min(365, d + 1))} style={[styles.stepBtn, { backgroundColor: theme.surfaceCard }]}>
                          <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>+1d</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    <View style={styles.schedRow}>
                      <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                        Time: {String(customHour).padStart(2, '0')}:{String(customMinute).padStart(2, '0')}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <TouchableOpacity onPress={() => setCustomHour((h) => (h + 23) % 24)} style={[styles.stepBtn, { backgroundColor: theme.surfaceCard }]}>
                          <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>-1h</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setCustomHour((h) => (h + 1) % 24)} style={[styles.stepBtn, { backgroundColor: theme.surfaceCard }]}>
                          <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>+1h</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setCustomMinute((m) => (m + 15) % 60)} style={[styles.stepBtn, { backgroundColor: theme.surfaceCard }]}>
                          <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>+15m</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    {resolvedScheduleIso ? (
                      <Text style={{ color: theme.accentChipText, fontSize: 11.5, fontWeight: '700' }}>
                        Unlocks: {new Date(resolvedScheduleIso).toLocaleString()}
                      </Text>
                    ) : null}
                  </View>
                )}
              </View>

              {/* Optional Photo Memory Attachment */}
              {galleryItems.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Attach Gallery Photo (Optional)</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {galleryItems.slice(0, 12).map((g) => {
                      const active = pickedPhotoId === g.id;
                      return (
                        <TouchableOpacity
                          key={g.id}
                          onPress={() => setPickedPhotoId(active ? null : g.id)}
                          style={{
                            width: 54,
                            height: 54,
                            borderRadius: 12,
                            overflow: 'hidden',
                            borderWidth: active ? 2.5 : 1,
                            borderColor: active ? theme.accentPrimary : theme.borderSubtle,
                          }}
                        >
                          <PrivateVaultImage
                            assetId={g.assetId}
                            style={{ width: '100%', height: '100%' }}
                          />
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                <TouchableOpacity
                  onPress={() => setComposeOpen(false)}
                  style={[styles.modalGhostBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}
                >
                  <Text style={[styles.modalGhostTxt, { color: theme.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void handleCreate()}
                  style={[styles.modalPrimaryBtn, { flex: 1.4, backgroundColor: theme.accentGradient[0] }]}
                >
                  <Text style={[styles.modalPrimaryTxt, { color: theme.textOnAccent }]}>Seal &amp; Send</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 26, fontWeight: '900', fontFamily: SERIF },
  addBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  addBtnTxt: { fontSize: 12.5, fontWeight: '900' },
  toastBanner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  toastTxt: { fontSize: 12.5, fontWeight: '800' },
  emptyBox: {
    paddingHorizontal: 22,
    paddingVertical: 28,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    gap: 12,
  },
  emptyHalo: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  emptyGiftCorner: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 19, fontWeight: '800', fontFamily: SERIF, textAlign: 'center' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  emptyCta: {
    marginTop: 4,
    height: 42,
    paddingHorizontal: 22,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  emptyCtaTxt: { fontSize: 13.5, fontWeight: '800' },
  ideasHdr: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginTop: 8 },
  ideasRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  ideaChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 12, borderWidth: 1 },
  ideaChipTxt: { fontSize: 11.5, fontWeight: '700' },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  giftRibbonTop: { height: 6, width: '100%' },
  cardBodyWrap: { padding: 15, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 3.5, borderRadius: 8 },
  statusTxt: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7 },
  unlockTxt: { fontSize: 11.5, fontWeight: '700' },
  cardTitle: { fontSize: 16.5, fontWeight: '800', fontFamily: SERIF },
  cardSub: { fontSize: 12.5, lineHeight: 18 },
  withdrawTxt: { fontSize: 11.5, fontWeight: '700' },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 24, padding: 20, borderWidth: 1.5, gap: 12, alignItems: 'center' },
  composeSheet: {
    width: '100%',
    maxHeight: '90%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 18,
    borderTopWidth: 1.5,
    gap: 12,
  },
  composeTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  livePreviewBox: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  errorBanner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '800' },
  styleChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 12, borderWidth: 1 },
  styleChipTxt: { fontSize: 12, fontWeight: '700' },
  customSchedBox: { padding: 11, borderRadius: 14, borderWidth: 1, gap: 8 },
  schedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9 },
  modalTitle: { fontSize: 19, fontWeight: '800', fontFamily: SERIF, textAlign: 'center' },
  revealBody: { fontSize: 14.5, lineHeight: 22, textAlign: 'center', width: '100%' },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  modalPrimaryBtn: { width: '100%', height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  modalPrimaryTxt: { fontSize: 13.5, fontWeight: '800' },
  modalGhostBtn: { height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  modalGhostTxt: { fontSize: 13.5, fontWeight: '700' },
});
