import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, Line, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { EncryptedMediaViewer } from '@/components/features/EncryptedMediaViewer';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';
import type { ChatAttachmentMeta } from '@/services/sync/privateSpaceModel';
import type { ConstellationStarItem } from '@/services/features/twoPersonStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

// Static ambient distant field stars (deterministic positions, zero continuous allocation)
const AMBIENT_STARS = [
  { x: 0.08, y: 0.14, r: 1.2 },
  { x: 0.19, y: 0.24, r: 1.6 },
  { x: 0.27, y: 0.11, r: 1.0 },
  { x: 0.44, y: 0.16, r: 1.5 },
  { x: 0.56, y: 0.22, r: 1.1 },
  { x: 0.72, y: 0.14, r: 1.6 },
  { x: 0.85, y: 0.19, r: 1.2 },
  { x: 0.14, y: 0.62, r: 1.3 },
  { x: 0.25, y: 0.78, r: 1.5 },
  { x: 0.49, y: 0.72, r: 1.1 },
  { x: 0.68, y: 0.81, r: 1.6 },
  { x: 0.88, y: 0.68, r: 1.2 },
  { x: 0.79, y: 0.47, r: 1.4 },
  { x: 0.12, y: 0.42, r: 1.1 },
] as const;

const STAR_TINTS = [
  { hex: '#F5D28A', label: 'Starlight Gold' },
  { hex: '#F472B6', label: 'Blush Rose' },
  { hex: '#C084FC', label: 'Royal Violet' },
  { hex: '#7DD3FC', label: 'Moonlight Blue' },
  { hex: '#FEF08A', label: 'Warm Candle' },
] as const;

function ConstellationContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );
  const { width: winW } = useWindowDimensions();
  const theme = useSanctuaryTheme();
  const { tier, appForeground } = useAdaptivePerformance();
  const reduceMotion = useReducedMotion();
  const { galleryItems } = usePrivateContent();
  const privateSpace = useOptionalPrivateSpace();
  const {
    loaded,
    constellationStars,
    upsertConstellationStar,
    deleteConstellationStar,
  } = useTwoPersonFeatures();

  const [selectedStar, setSelectedStar] = useState<ConstellationStarItem | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [placingOnSky, setPlacingOnSky] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [dateYmd, setDateYmd] = useState(() => new Date().toISOString().slice(0, 10));
  const [xPct, setXPct] = useState(0.5);
  const [yPct, setYPct] = useState(0.58);
  const [tint, setTint] = useState<string>(STAR_TINTS[0].hex);
  const [brightness, setBrightness] = useState<ConstellationStarItem['brightness']>('bright');
  const [visibility, setVisibility] = useState<'shared' | 'private'>('shared');
  const [photoId, setPhotoId] = useState<number | null>(null);
  const [pickedAttachment, setPickedAttachment] = useState<{
    uri: string;
    fileName: string;
    mimeType: string;
  } | null>(null);
  const [existingAttachment, setExistingAttachment] = useState<ChatAttachmentMeta | null>(null);
  const [linkedKind, setLinkedKind] = useState<'none' | 'letter' | 'shayari' | 'voice'>('none');
  const [linkedId, setLinkedId] = useState('');
  const [connectedIds, setConnectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const twinkle = useRef(new Animated.Value(0.6)).current;
  const shouldAnimateSky = isFocused && appForeground && !reduceMotion && tier !== 'low';

  useEffect(() => {
    if (!shouldAnimateSky) {
      twinkle.stopAnimation();
      twinkle.setValue(0.75);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(twinkle, { toValue: 1, duration: 2200, useNativeDriver: true }),
        Animated.timing(twinkle, { toValue: 0.45, duration: 2200, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shouldAnimateSky, twinkle]);

  const skyW = Math.max(280, Math.min(winW - 32, 430));
  const skyH = Math.round(skyW * 0.82);

  const sortedStars = useMemo(
    () => [...constellationStars].sort((a, b) => b.dateYmd.localeCompare(a.dateYmd)),
    [constellationStars],
  );

  // Deduplicated line pairs between linked stars
  const constellationLines = useMemo(() => {
    const byId = new Map(sortedStars.map((s) => [s.id, s]));
    const seen = new Set<string>();
    const out: Array<{ from: ConstellationStarItem; to: ConstellationStarItem; key: string }> = [];
    for (const s of sortedStars) {
      for (const targetId of s.connectedToIds ?? []) {
        const target = byId.get(targetId);
        if (!target) continue;
        const pairKey = [s.id, target.id].sort().join('--');
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);
        out.push({ from: s, to: target, key: pairKey });
      }
    }
    return out;
  }, [sortedStars]);

  const resetForm = (coords?: { xPct: number; yPct: number }) => {
    setEditingId(null);
    setTitle('');
    setNote('');
    setDateYmd(new Date().toISOString().slice(0, 10));
    setXPct(coords?.xPct ?? Number((0.2 + Math.random() * 0.6).toFixed(2)));
    setYPct(coords?.yPct ?? Number((0.22 + Math.random() * 0.56).toFixed(2)));
    setTint(STAR_TINTS[0].hex);
    setBrightness('bright');
    setVisibility('shared');
    setPhotoId(null);
    setPickedAttachment(null);
    setExistingAttachment(null);
    setLinkedKind('none');
    setLinkedId('');
    setConnectedIds([]);
    setErrMsg(null);
  };

  const openEditStar = (star: ConstellationStarItem) => {
    setSelectedStar(null);
    setEditingId(star.id);
    setTitle(star.title);
    setNote(star.note);
    setDateYmd(star.dateYmd);
    setXPct(star.xPct);
    setYPct(star.yPct);
    setTint(star.tint || STAR_TINTS[0].hex);
    setBrightness(star.brightness);
    setVisibility(star.visibility);
    setPhotoId(star.photoId ?? null);
    setPickedAttachment(null);
    setExistingAttachment(star.mediaAttachment ?? null);
    setLinkedKind(
      star.linkedMemory?.kind === 'letter' || star.linkedMemory?.kind === 'shayari' || star.linkedMemory?.kind === 'voice'
        ? star.linkedMemory.kind
        : 'none',
    );
    setLinkedId(star.linkedMemory?.id ?? '');
    setConnectedIds(star.connectedToIds ?? []);
    setErrMsg(null);
    setComposeOpen(true);
  };

  const handlePickPhoto = async () => {
    setErrMsg(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrMsg('Allow photo permission to attach a private star photo.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.88,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      if ((a.fileSize ?? 0) > 15 * 1024 * 1024) {
        setErrMsg('Please choose a photo under 15 MB.');
        return;
      }
      setPickedAttachment({
        uri: a.uri,
        fileName: a.fileName ?? `star-${Date.now()}.jpg`,
        mimeType: a.mimeType ?? 'image/jpeg',
      });
      setExistingAttachment(null);
    } catch {
      setErrMsg('Could not open photo library.');
    }
  };

  const handleSaveStar = async () => {
    if (!title.trim()) {
      setErrMsg('Give this star memory a title.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd.trim())) {
      setErrMsg('Use YYYY-MM-DD date format.');
      return;
    }
    setSaving(true);
    setErrMsg(null);
    try {
      let mediaAttachment = existingAttachment;
      if (pickedAttachment) {
        if (!privateSpace?.uploadEncryptedAttachmentFile) {
          throw new Error('Unlock Private Vault to encrypt photos.');
        }
        mediaAttachment = await privateSpace.uploadEncryptedAttachmentFile({
          localUri: pickedAttachment.uri,
          fileName: pickedAttachment.fileName,
          mimeType: pickedAttachment.mimeType,
          isImage: true,
        });
      }
      let linkedMemory: ConstellationStarItem['linkedMemory'] = null;
      if (linkedKind !== 'none' && linkedId.trim()) {
        const cleanId = linkedId.trim();
        const label =
          linkedKind === 'letter'
            ? `Love Letter #${cleanId}`
            : linkedKind === 'shayari'
              ? `Shayari #${cleanId}`
              : `Voice Keepsake`;
        linkedMemory = { kind: linkedKind, id: cleanId, label };
      }
      const synced = await upsertConstellationStar({
        id: editingId ?? undefined,
        title: title.trim(),
        note: note.trim(),
        dateYmd: dateYmd.trim(),
        xPct,
        yPct,
        brightness,
        tint,
        visibility,
        photoId,
        mediaAttachment,
        linkedMemory,
        connectedToIds: connectedIds,
      });
      triggerGentleHaptic('success');
      setComposeOpen(false);
      setToast(
        visibility === 'private'
          ? 'Saved private memory star ✓'
          : synced
            ? 'Star aligned & synced across your sky ✓'
            : 'Star saved offline — will sync on reconnect',
      );
      setTimeout(() => setToast(null), 2800);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Unable to save memory star.');
    } finally {
      setSaving(false);
    }
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#090216', '#160830', '#06010D'];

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
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>ANUP &amp; ARYA · NIGHT SKY</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Our Constellation</Text>
          </View>
          <TouchableOpacity
            onPress={() => setPlacingOnSky((v) => !v)}
            style={[styles.addBtn, { backgroundColor: placingOnSky ? '#F5D28A' : theme.accentGradient[0] }]}
          >
            <Ionicons name="sparkles" size={15} color={placingOnSky ? '#1C0929' : theme.textOnAccent} />
            <Text style={[styles.addBtnTxt, { color: placingOnSky ? '#1C0929' : theme.textOnAccent }]}>
              {placingOnSky ? 'Tap Sky…' : 'New Star'}
            </Text>
          </TouchableOpacity>
        </View>

        {toast ? (
          <View style={[styles.toastBanner, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={{ color: theme.accentChipText, fontSize: 12.5, fontWeight: '800' }}>{toast}</Text>
          </View>
        ) : null}

        {/* Interactive Night Sky Canvas */}
        <Pressable
          onPress={(ev) => {
            if (!placingOnSky) return;
            const { locationX, locationY } = ev.nativeEvent;
            const nextX = Math.max(0.08, Math.min(0.92, locationX / skyW));
            const nextY = Math.max(0.1, Math.min(0.9, locationY / skyH));
            setPlacingOnSky(false);
            resetForm({ xPct: Number(nextX.toFixed(2)), yPct: Number(nextY.toFixed(2)) });
            setComposeOpen(true);
          }}
          style={[styles.skyFrame, { width: skyW, height: skyH, borderColor: theme.borderStrong }]}
        >
          <Svg width={skyW} height={skyH}>
            <Defs>
              <RadialGradient id="skyNebula" cx="50%" cy="42%" rx="65%" ry="60%">
                <Stop offset="0%" stopColor="#3B0D6B" stopOpacity="0.95" />
                <Stop offset="55%" stopColor="#1B0635" stopOpacity="0.98" />
                <Stop offset="100%" stopColor="#070214" stopOpacity="1" />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={skyW} height={skyH} fill="url(#skyNebula)" rx={22} />

            {/* Subtle background starlight */}
            {AMBIENT_STARS.map((st, idx) => (
              <Circle
                key={`bg-${idx}`}
                cx={st.x * skyW}
                cy={st.y * skyH}
                r={st.r}
                fill="#EDE9FE"
                opacity={0.42}
              />
            ))}

            {/* Partner Binary Anchor Stars: Anup & Arya */}
            <Line
              x1={0.36 * skyW}
              y1={0.42 * skyH}
              x2={0.64 * skyW}
              y2={0.38 * skyH}
              stroke="#F5D28A"
              strokeWidth={1.6}
              strokeDasharray="4,4"
              opacity={0.65}
            />
            {[
              { x: 0.36, y: 0.42, label: 'Anup', color: '#F5D28A' },
              { x: 0.64, y: 0.38, label: 'Arya', color: '#FF7EB6' },
            ].map((anchor) => (
              <React.Fragment key={anchor.label}>
                <Circle cx={anchor.x * skyW} cy={anchor.y * skyH} r={14} fill={anchor.color} opacity={0.18} />
                <Circle cx={anchor.x * skyW} cy={anchor.y * skyH} r={5.5} fill={anchor.color} stroke="#FFFFFF" strokeWidth={1.5} />
                <SvgText
                  x={anchor.x * skyW}
                  y={anchor.y * skyH + 20}
                  fontSize={10.5}
                  fontWeight="700"
                  fill="#FFF7ED"
                  textAnchor="middle"
                >
                  {anchor.label}
                </SvgText>
              </React.Fragment>
            ))}

            {/* Connected Constellation Lines */}
            {constellationLines.map((edge) => (
              <Line
                key={edge.key}
                x1={edge.from.xPct * skyW}
                y1={edge.from.yPct * skyH}
                x2={edge.to.xPct * skyW}
                y2={edge.to.yPct * skyH}
                stroke="#C084FC"
                strokeWidth={1.4}
                opacity={0.55}
              />
            ))}

            {/* Memory Stars */}
            {sortedStars.map((star) => {
              const cx = star.xPct * skyW;
              const cy = star.yPct * skyH;
              const r = star.brightness === 'north' ? 7 : star.brightness === 'bright' ? 5.5 : 4;
              return (
                <React.Fragment key={star.id}>
                  <Circle cx={cx} cy={cy} r={r * 2.2} fill={star.tint || '#F5D28A'} opacity={0.2} />
                  <Circle cx={cx} cy={cy} r={r} fill={star.tint || '#F5D28A'} stroke="#FFFFFF" strokeWidth={1.2} />
                </React.Fragment>
              );
            })}
          </Svg>

          {/* Touch hit targets over each memory star */}
          {sortedStars.map((star) => (
            <TouchableOpacity
              key={`hit-${star.id}`}
              onPress={() => setSelectedStar(star)}
              accessibilityLabel={`Open star ${star.title}`}
              style={{
                position: 'absolute',
                left: star.xPct * skyW - 18,
                top: star.yPct * skyH - 18,
                width: 36,
                height: 36,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Animated.View
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  borderWidth: 1,
                  borderColor: star.tint || '#F5D28A',
                  opacity: twinkle,
                }}
              />
            </TouchableOpacity>
          ))}
        </Pressable>

        <Text style={[styles.hintTxt, { color: theme.textSecondary }]}>
          {placingOnSky
            ? 'Tap anywhere in the night sky above to place your new star.'
            : 'Two stars shine for Anup & Arya. Tap any memory star below or in the sky.'}
        </Text>

        {!loaded ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={{ color: theme.textSecondary }}>Loading your star chart…</Text>
          </View>
        ) : sortedStars.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Ionicons name="star-outline" size={30} color={theme.goldAccent} />
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>No Milestone Stars Yet</Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Chart your special nights, anniversaries, and secret moments across your shared sky.
            </Text>
            <TouchableOpacity
              onPress={() => {
                resetForm();
                setComposeOpen(true);
              }}
              style={[styles.ctaBtn, { backgroundColor: theme.accentGradient[0] }]}
            >
              <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Chart First Star</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {sortedStars.map((star) => (
              <TouchableOpacity
                key={star.id}
                onPress={() => setSelectedStar(star)}
                style={[styles.starCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
              >
                <View style={[styles.starDot, { backgroundColor: star.tint || '#F5D28A' }]} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={[styles.starTitle, { color: theme.textPrimary }]}>{star.title}</Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11 }}>{star.dateYmd}</Text>
                  </View>
                  {star.note ? (
                    <Text numberOfLines={2} style={{ color: theme.textSecondary, fontSize: 12.5, marginTop: 2 }}>
                      {star.note}
                    </Text>
                  ) : null}
                  <Text style={{ color: star.visibility === 'private' ? theme.goldAccent : theme.accentChipText, fontSize: 10.5, fontWeight: '800', marginTop: 4 }}>
                    {star.visibility === 'private' ? 'PRIVATE STAR' : 'SHARED CONSTELLATION'}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Star Detail Modal */}
      <Modal visible={Boolean(selectedStar)} transparent animationType="fade" onRequestClose={() => setSelectedStar(null)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surfaceModalSheet, borderColor: selectedStar?.tint ?? theme.borderStrong }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%' }}>
              <View style={[styles.starDot, { backgroundColor: selectedStar?.tint || '#F5D28A', width: 16, height: 16 }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.starTitle, { color: theme.textPrimary, fontSize: 18 }]}>{selectedStar?.title}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>{selectedStar?.dateYmd}</Text>
              </View>
            </View>
            {selectedStar?.note ? (
              <Text style={{ color: theme.textSecondary, fontSize: 14, lineHeight: 21, width: '100%' }}>
                {selectedStar.note}
              </Text>
            ) : null}
            {selectedStar?.mediaAttachment ? (
              <EncryptedMediaViewer attachment={selectedStar.mediaAttachment} kind="photo" height={170} />
            ) : null}
            {selectedStar?.photoId ? (
              (() => {
                const mem = galleryItems.find((g) => g.id === selectedStar.photoId);
                return mem ? (
                  <PrivateVaultImage assetId={mem.assetId} style={{ width: '100%', height: 150, borderRadius: 14 }} />
                ) : (
                  <TouchableOpacity
                    onPress={() => openEditStar(selectedStar)}
                    style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle, width: '100%' }]}
                  >
                    <Ionicons name="image-outline" size={14} color={theme.goldAccent} />
                    <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                      Linked gallery photo unavailable · Tap to relink
                    </Text>
                  </TouchableOpacity>
                );
              })()
            ) : null}
            {selectedStar?.linkedMemory ? (
              <TouchableOpacity
                onPress={() => {
                  const kind = selectedStar.linkedMemory?.kind;
                  setSelectedStar(null);
                  if (kind === 'letter') router.push('/(tabs)/letters' as never);
                  else if (kind === 'shayari') router.push('/(tabs)/shayari' as never);
                  else if (kind === 'voice') router.push('/keepsakes' as never);
                  else router.push('/(tabs)/gallery' as never);
                }}
                style={[styles.chip, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder, alignSelf: 'flex-start' }]}
              >
                <Ionicons name="link-outline" size={14} color={theme.accentPrimary} />
                <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '800' }}>
                  Open {selectedStar.linkedMemory.label} →
                </Text>
              </TouchableOpacity>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 4 }}>
              <TouchableOpacity
                onPress={() => {
                  if (!selectedStar) return;
                  const target = selectedStar;
                  Alert.alert('Remove Star?', target.title, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        setSelectedStar(null);
                        void deleteConstellationStar(target.id);
                      },
                    },
                  ]);
                }}
                style={[styles.ghostBtn, { backgroundColor: theme.dangerTint, flex: 1 }]}
              >
                <Text style={{ color: theme.dangerText, fontWeight: '700' }}>Remove</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => selectedStar && openEditStar(selectedStar)}
                style={[styles.ghostBtn, { backgroundColor: theme.accentSoftBg, flex: 1 }]}
              >
                <Text style={{ color: theme.accentChipText, fontWeight: '800' }}>Edit Star</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSelectedStar(null)}
                style={[styles.ghostBtn, { backgroundColor: theme.accentGradient[0], flex: 1 }]}
              >
                <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add/Edit Star Modal */}
      <Modal visible={composeOpen} transparent animationType="slide" onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop, justifyContent: 'flex-end', padding: 0 }]}
        >
          <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <View style={styles.header}>
              <Text style={[styles.starTitle, { flex: 1, fontSize: 19, color: theme.textPrimary }]}>
                {editingId ? 'Edit Memory Star' : 'Add Constellation Star'}
              </Text>
              <TouchableOpacity onPress={() => setComposeOpen(false)} style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                <Ionicons name="close" size={19} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ gap: 11, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
              {errMsg ? (
                <Text style={{ color: theme.dangerText, fontSize: 12, fontWeight: '700' }}>{errMsg}</Text>
              ) : null}

              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Milestone / Star title"
                placeholderTextColor={theme.placeholderText}
                maxLength={60}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />

              <TextInput
                value={dateYmd}
                onChangeText={setDateYmd}
                placeholder="Date (YYYY-MM-DD)"
                placeholderTextColor={theme.placeholderText}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />

              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Memory story under the stars…"
                placeholderTextColor={theme.placeholderText}
                multiline
                maxLength={500}
                style={[
                  styles.input,
                  {
                    height: 92,
                    paddingTop: 10,
                    textAlignVertical: 'top',
                    backgroundColor: theme.surfaceInput,
                    borderColor: theme.surfaceInputBorder,
                    color: theme.textPrimary,
                  },
                ]}
              />

              <Text style={{ color: theme.textSecondary, fontSize: 11.5, fontWeight: '800' }}>Visibility</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['shared', 'private'] as const).map((v) => (
                  <TouchableOpacity
                    key={v}
                    onPress={() => setVisibility(v)}
                    style={[styles.chip, { backgroundColor: visibility === v ? theme.accentSoftBg : theme.surfaceInput, borderColor: visibility === v ? theme.accentPrimary : theme.borderSubtle }]}
                  >
                    <Text style={{ color: visibility === v ? theme.accentChipText : theme.textSecondary, fontWeight: '800', fontSize: 12 }}>
                      {v === 'shared' ? 'Shared Sky' : 'Private Star'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={{ color: theme.textSecondary, fontSize: 11.5, fontWeight: '800' }}>Star Glow Color</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {STAR_TINTS.map((t) => (
                  <TouchableOpacity
                    key={t.hex}
                    onPress={() => setTint(t.hex)}
                    style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: tint === t.hex ? t.hex : theme.borderSubtle }]}
                  >
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.hex }} />
                    <Text style={{ color: theme.textPrimary, fontSize: 12 }}>{t.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {sortedStars.filter((s) => s.id !== editingId).length > 0 && (
                <>
                  <Text style={{ color: theme.textSecondary, fontSize: 11.5, fontWeight: '800' }}>Connect Constellation Line To</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {sortedStars
                      .filter((s) => s.id !== editingId)
                      .map((other) => {
                        const on = connectedIds.includes(other.id);
                        return (
                          <TouchableOpacity
                            key={other.id}
                            onPress={() =>
                              setConnectedIds((prev) =>
                                prev.includes(other.id) ? prev.filter((x) => x !== other.id) : [...prev, other.id],
                              )
                            }
                            style={[styles.chip, { backgroundColor: on ? theme.accentSoftBg : theme.surfaceInput, borderColor: on ? theme.accentPrimary : theme.borderSubtle }]}
                          >
                            <Text style={{ color: on ? theme.accentChipText : theme.textSecondary, fontSize: 12 }}>
                              ★ {other.title}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                  </ScrollView>
                </>
              )}

              <View style={{ gap: 6 }}>
                <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Link Letter, Shayari, or Voice Memory (Optional)
                </Text>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      { id: 'none', label: 'None' },
                      { id: 'letter', label: 'Love Letter' },
                      { id: 'shayari', label: 'Shayari' },
                      { id: 'voice', label: 'Voice Note' },
                    ] as const
                  ).map((opt) => (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => setLinkedKind(opt.id)}
                      style={[
                        styles.chip,
                        { backgroundColor: linkedKind === opt.id ? theme.accentSoftBg : theme.surfaceInput, borderColor: linkedKind === opt.id ? theme.accentPrimary : theme.borderSubtle },
                      ]}
                    >
                      <Text style={{ color: linkedKind === opt.id ? theme.accentChipText : theme.textSecondary, fontSize: 11.5 }}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {linkedKind !== 'none' ? (
                  <TextInput
                    value={linkedId}
                    onChangeText={setLinkedId}
                    placeholder={linkedKind === 'voice' ? 'Voice label or note ID' : 'Number (1–1550)'}
                    placeholderTextColor={theme.placeholderText}
                    style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                  />
                ) : null}
              </View>

              <TouchableOpacity
                disabled={saving}
                onPress={() => void handlePickPhoto()}
                style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle, alignSelf: 'flex-start' }]}
              >
                <Ionicons name="lock-closed" size={14} color={theme.accentPrimary} />
                <Text style={{ color: theme.textPrimary, fontSize: 12 }}>
                  {pickedAttachment ? pickedAttachment.fileName : existingAttachment ? 'Encrypted photo attached' : 'Attach Private Photo'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                disabled={saving}
                onPress={() => void handleSaveStar()}
                style={[styles.ctaBtn, { backgroundColor: theme.accentGradient[0], opacity: saving ? 0.65 : 1 }]}
              >
                <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>
                  {saving ? 'Saving Star…' : editingId ? 'Update Star' : 'Place in Our Sky'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </LinearGradient>
  );
}

export default function ConstellationScreen() {
  return (
    <PrivateContentGate sectionLabel="Our Constellation">
      <ConstellationContent />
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
  addBtn: { height: 38, paddingHorizontal: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 5 },
  addBtnTxt: { fontSize: 12.5, fontWeight: '900' },
  toastBanner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  skyFrame: { alignSelf: 'center', borderRadius: 22, borderWidth: 1.2, overflow: 'hidden', position: 'relative' },
  hintTxt: { fontSize: 12, textAlign: 'center', lineHeight: 17 },
  emptyBox: { padding: 24, borderRadius: 22, borderWidth: 1, alignItems: 'center', gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '800', fontFamily: SERIF },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  ctaBtn: { height: 42, paddingHorizontal: 20, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  starCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1 },
  starDot: { width: 12, height: 12, borderRadius: 6 },
  starTitle: { fontSize: 15.5, fontWeight: '800', fontFamily: SERIF },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 24, padding: 20, borderWidth: 1.5, gap: 12 },
  ghostBtn: { height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sheet: { width: '100%', maxHeight: '90%', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, borderTopWidth: 1.5, gap: 12 },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 12, borderWidth: 1 },
});
