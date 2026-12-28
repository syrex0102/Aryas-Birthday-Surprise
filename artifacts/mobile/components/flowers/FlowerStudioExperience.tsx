/**
 * Full Interactive Animated Flower Studio & Private Bouquet Gift Experience.
 * Allows building multi-variety bouquets (all 11 distinct varieties + Chafa clusters),
 * previewing real-time bloom choreography + Sakura Petal Fall, saving to Gallery,
 * and sending/receiving E2EE bouquet gifts exclusively between the two paired users.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import AppIcon from '@/components/AppIcon';
import { CoupleAvatarSeal } from '@/components/privacy/CoupleAvatarSeal';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useFlowerGifts } from '@/hooks/useFlowerGifts';
import {
  FLOWER_SPECIES_CATALOG,
  FLOWER_THEME_CATALOG,
  RIBBON_CATALOG,
  STEM_FOLIAGE_PALETTES,
  getFlowerColorVariant,
  getFlowerSpecies,
  getFlowerTheme,
  type AnimationSpeedId,
  type BouquetArrangementId,
  type BouquetSizeId,
  type FlowerSpeciesDefinition,
  type FlowerSpeciesId,
  type GiftMessageTypographyId,
  type RibbonFinishId,
} from '@/services/flowers/flowerCatalog';
import {
  MAX_BOUQUET_STEMS,
  MAX_MESSAGE_CHARS,
  MAX_RECIPIENT_CHARS,
  MAX_SENDER_CHARS,
  MAX_TAG_CHARS,
  clampGraphemeString,
  countGraphemeChars,
  getTotalStemCount,
  summarizeBouquetLabel,
  type BouquetConfig,
  type FlowerGiftRecord,
} from '@/services/flowers/flowerBouquetModel';
import { FlowerThumbSvg } from '@/components/flowers/FlowerSpeciesSvg';
import { BouquetStageCanvas } from '@/components/flowers/BouquetStageCanvas';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

type StudioTab = 'builder' | 'gifts';
type BuilderStep = 'flowers' | 'style' | 'theme' | 'note';

export default function FlowerStudioExperience({
  initialGiftId,
}: {
  initialGiftId?: string;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const theme = useSanctuaryTheme();
  const systemReducedMotion = useReducedMotion();

  const {
    myRole,
    syncConfigured,
    draft,
    updateDraft,
    resetDraft,
    receivedGifts,
    sentGifts,
    allGifts,
    sendBouquetGift,
    saveBouquetToGallery,
  } = useFlowerGifts();

  const [tab, setTab] = useState<StudioTab>('builder');
  const [step, setStep] = useState<BuilderStep>('flowers');
  const [undoStack, setUndoStack] = useState<BouquetConfig[]>([]);
  const [replayKey, setReplayKey] = useState(1);
  const [previewPaused, setPreviewPaused] = useState(false);
  const [theaterGift, setTheaterGift] = useState<FlowerGiftRecord | null>(null);
  const [theaterDraftMode, setTheaterDraftMode] = useState(false);
  const [theaterReplayKey, setTheaterReplayKey] = useState(1);
  const [theaterPaused, setTheaterPaused] = useState(false);
  const [detailSpecies, setDetailSpecies] = useState<FlowerSpeciesDefinition | null>(null);
  const [sendBusy, setSendBusy] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const handledDeepGiftRef = useRef<string | null>(null);

  const stageWidth = Math.min(360, Math.max(256, winWidth - 36));
  const theaterWidth = Math.min(400, Math.max(280, winWidth - 28));
  const totalStems = getTotalStemCount(draft);

  // Deep-open if navigated with ?giftId=... from Messenger or Letters
  useEffect(() => {
    if (!initialGiftId || handledDeepGiftRef.current === initialGiftId) return;
    const match = allGifts.find((g) => g.id === initialGiftId && !g.deletedAtIso);
    if (match) {
      handledDeepGiftRef.current = initialGiftId;
      setTab('gifts');
      setTheaterDraftMode(false);
      setTheaterGift(match);
      setTheaterReplayKey((k) => k + 1);
      setTheaterPaused(false);
    }
  }, [allGifts, initialGiftId]);

  const mutateBouquet = useCallback(
    (updater: (prev: BouquetConfig) => BouquetConfig) => {
      updateDraft((prev) => {
        setUndoStack((hist) => [prev, ...hist].slice(0, 18));
        return updater(prev);
      });
    },
    [updateDraft],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const [latest, ...rest] = hist;
      updateDraft(latest);
      return rest;
    });
  }, [updateDraft]);

  const handleReset = useCallback(() => {
    setUndoStack((hist) => [draft, ...hist].slice(0, 18));
    resetDraft();
    setReplayKey((k) => k + 1);
    setFeedbackBanner({ kind: 'ok', text: 'Bouquet reset to fresh spring preset.' });
  }, [draft, resetDraft]);

  const adjustSpeciesQuantity = useCallback(
    (speciesId: FlowerSpeciesId, delta: number) => {
      void Haptics.selectionAsync().catch(() => undefined);
      mutateBouquet((prev) => {
        const sp = getFlowerSpecies(speciesId);
        const idx = prev.flowers.findIndex((f) => f.speciesId === speciesId);
        if (idx === -1) {
          if (delta <= 0 || getTotalStemCount(prev) >= MAX_BOUQUET_STEMS) return prev;
          return {
            ...prev,
            flowers: [
              ...prev.flowers,
              {
                speciesId,
                colorId: sp.colors[0].id,
                quantity: 1,
                clusterMode: sp.defaultClusterMode,
              },
            ],
          };
        }
        const cur = prev.flowers[idx];
        const currentTotal = getTotalStemCount(prev);
        if (delta > 0 && currentTotal >= MAX_BOUQUET_STEMS) return prev;
        const nextQty = Math.max(0, cur.quantity + delta);
        const nextFlowers = [...prev.flowers];
        if (nextQty === 0) {
          nextFlowers.splice(idx, 1);
        } else {
          nextFlowers[idx] = { ...cur, quantity: nextQty };
        }
        return { ...prev, flowers: nextFlowers };
      });
    },
    [mutateBouquet],
  );

  const setSpeciesColor = useCallback(
    (speciesId: FlowerSpeciesId, colorId: string) => {
      void Haptics.selectionAsync().catch(() => undefined);
      mutateBouquet((prev) => {
        const idx = prev.flowers.findIndex((f) => f.speciesId === speciesId);
        if (idx === -1) {
          if (getTotalStemCount(prev) >= MAX_BOUQUET_STEMS) return prev;
          const sp = getFlowerSpecies(speciesId);
          return {
            ...prev,
            flowers: [
              ...prev.flowers,
              { speciesId, colorId, quantity: 1, clusterMode: sp.defaultClusterMode },
            ],
          };
        }
        const nextFlowers = [...prev.flowers];
        nextFlowers[idx] = { ...nextFlowers[idx], colorId };
        return { ...prev, flowers: nextFlowers };
      });
    },
    [mutateBouquet],
  );

  const toggleSpeciesCluster = useCallback(
    (speciesId: FlowerSpeciesId) => {
      mutateBouquet((prev) => ({
        ...prev,
        flowers: prev.flowers.map((f) =>
          f.speciesId === speciesId ? { ...f, clusterMode: !f.clusterMode } : f,
        ),
      }));
    },
    [mutateBouquet],
  );

  const handleSaveDraftToGallery = useCallback(async () => {
    if (totalStems === 0) {
      setFeedbackBanner({ kind: 'err', text: 'Add at least one flower stem before saving.' });
      return;
    }
    const saved = await saveBouquetToGallery({ bouquet: draft });
    if (saved) {
      setFeedbackBanner({
        kind: 'ok',
        text: 'Saved to your Gallery keepsakes so you can replay it anytime.',
      });
    }
  }, [draft, saveBouquetToGallery, totalStems]);

  const handleSendToPartner = useCallback(
    async (retryGift?: FlowerGiftRecord) => {
      if (sendBusy) return;
      setSendBusy(true);
      setFeedbackBanner(null);
      try {
        const res = await sendBouquetGift(retryGift ? retryGift.bouquet : draft, {
          existingGiftId: retryGift?.id,
          alsoSaveToGallery: true,
          announceInChat: !retryGift,
        });
        if (res.ok) {
          setFeedbackBanner({
            kind: 'ok',
            text: 'Delivered privately over E2EE & saved to Gallery!',
          });
          setTab('gifts');
        } else {
          setFeedbackBanner({
            kind: 'err',
            text: res.error ?? 'Failed to deliver right now — tap Retry in Sent & Gifts.',
          });
        }
      } finally {
        setSendBusy(false);
      }
    },
    [draft, sendBouquetGift, sendBusy],
  );

  const activeTheaterBouquet = theaterDraftMode
    ? draft
    : theaterGift?.bouquet ?? draft;

  const isLight = theme.isLight;
  const surfaceBg = isLight ? theme.surfaceCard : 'rgba(22, 10, 34, 0.88)';
  const chipBg = isLight ? theme.surfaceElevated : 'rgba(255, 255, 255, 0.08)';
  const chipBorder = isLight ? theme.borderSubtle : 'rgba(255, 198, 224, 0.22)';

  return (
    <View style={[styles.screen, { backgroundColor: theme.bgPage }]}>
      <LinearGradient
        colors={theme.backdropColors}
        style={StyleSheet.absoluteFill}
      />

      {/* Top Navigation & Actions */}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.iconCircle, { backgroundColor: chipBg, borderColor: chipBorder }]}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <AppIcon name="chevron-left" size={18} color={theme.textPrimary} />
        </TouchableOpacity>

        <View style={styles.topCenter}>
          <View style={styles.eyebrowRow}>
            <CoupleAvatarSeal size={18} animate={false} />
            <Text style={[styles.eyebrowText, { color: theme.goldAccent }]}>
              PRIVATE TWO-PERSON STUDIO
            </Text>
          </View>
          <Text style={[styles.topTitle, { color: theme.textPrimary }]}>
            Flower <Text style={{ color: theme.accentPrimary }}>Studio</Text>
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => {
            setTheaterDraftMode(true);
            setTheaterGift(null);
            setTheaterReplayKey((k) => k + 1);
            setTheaterPaused(false);
          }}
          style={[styles.previewPill, { backgroundColor: theme.accentPrimary }]}
          accessibilityRole="button"
          accessibilityLabel="Full gift preview"
        >
          <AppIcon name="play" size={13} color={theme.textOnAccent} />
          <Text style={[styles.previewPillText, { color: theme.textOnAccent }]}>Preview</Text>
        </TouchableOpacity>
      </View>

      {/* Create vs Private Gifts Switcher */}
      <View style={styles.modeSwitchRow}>
        <Pressable
          onPress={() => setTab('builder')}
          style={[
            styles.modeBtn,
            { backgroundColor: chipBg, borderColor: chipBorder },
            tab === 'builder' && {
              backgroundColor: theme.accentPrimary,
              borderColor: theme.accentPrimary,
            },
          ]}
        >
          <Text
            style={[
              styles.modeBtnText,
              { color: tab === 'builder' ? theme.textOnAccent : theme.textPrimary },
            ]}
          >
            Craft Bouquet ({totalStems})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setTab('gifts')}
          style={[
            styles.modeBtn,
            { backgroundColor: chipBg, borderColor: chipBorder },
            tab === 'gifts' && {
              backgroundColor: theme.accentPrimary,
              borderColor: theme.accentPrimary,
            },
          ]}
        >
          <Text
            style={[
              styles.modeBtnText,
              { color: tab === 'gifts' ? theme.textOnAccent : theme.textPrimary },
            ]}
          >
            Gift Box ({receivedGifts.length + sentGifts.length})
          </Text>
        </Pressable>
      </View>

      {feedbackBanner && (
        <View
          style={[
            styles.banner,
            {
              backgroundColor:
                feedbackBanner.kind === 'ok'
                  ? 'rgba(16, 185, 129, 0.18)'
                  : 'rgba(239, 68, 68, 0.20)',
              borderColor:
                feedbackBanner.kind === 'ok'
                  ? 'rgba(52, 211, 153, 0.45)'
                  : 'rgba(248, 113, 113, 0.48)',
            },
          ]}
        >
          <Text style={[styles.bannerText, { color: theme.textPrimary }]}>
            {feedbackBanner.text}
          </Text>
          <TouchableOpacity onPress={() => setFeedbackBanner(null)} hitSlop={8}>
            <AppIcon name="x" size={14} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      {tab === 'builder' ? (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 28 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Live Bouquet Preview Card */}
          <BouquetStageCanvas
            bouquet={draft}
            stageWidth={stageWidth}
            stageHeight={268}
            replayKey={replayKey}
            paused={previewPaused || Boolean(theaterGift) || theaterDraftMode}
            reducedMotionOverride={systemReducedMotion}
            compactPreview
          />

          {/* Canvas Toolbar */}
          <View style={styles.toolbarRow}>
            <TouchableOpacity
              onPress={() => {
                setPreviewPaused(false);
                setReplayKey((k) => k + 1);
              }}
              style={[styles.toolBtn, { backgroundColor: chipBg, borderColor: chipBorder }]}
            >
              <AppIcon name="refresh-cw" size={14} color={theme.accentPrimary} />
              <Text style={[styles.toolBtnText, { color: theme.textPrimary }]}>Replay</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setPreviewPaused((p) => !p)}
              style={[styles.toolBtn, { backgroundColor: chipBg, borderColor: chipBorder }]}
            >
              <AppIcon name={previewPaused ? 'play' : 'pause'} size={14} color={theme.textPrimary} />
              <Text style={[styles.toolBtnText, { color: theme.textPrimary }]}>
                {previewPaused ? 'Resume' : 'Pause'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleUndo}
              disabled={undoStack.length === 0}
              style={[
                styles.toolBtn,
                {
                  backgroundColor: chipBg,
                  borderColor: chipBorder,
                  opacity: undoStack.length === 0 ? 0.45 : 1,
                },
              ]}
            >
              <Text style={[styles.toolBtnText, { color: theme.textPrimary }]}>Undo</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleReset}
              style={[styles.toolBtn, { backgroundColor: chipBg, borderColor: chipBorder }]}
            >
              <Text style={[styles.toolBtnText, { color: theme.textSecondary }]}>Reset</Text>
            </TouchableOpacity>
          </View>

          {/* 4-Step Builder Subtabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.stepTabsRow}
          >
            {(
              [
                { id: 'flowers', label: '1. Flowers' },
                { id: 'style', label: '2. Style & Ribbon' },
                { id: 'theme', label: '3. Theme & Petals' },
                { id: 'note', label: '4. Note & Send' },
              ] as const
            ).map((item) => {
              const active = step === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setStep(item.id)}
                  style={[
                    styles.stepChip,
                    { backgroundColor: chipBg, borderColor: chipBorder },
                    active && {
                      backgroundColor: theme.accentSecondary,
                      borderColor: theme.accentPrimary,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.stepChipText,
                      { color: active ? theme.textOnAccent : theme.textPrimary },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* STEP 1: FLOWERS */}
          {step === 'flowers' && (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  11 Signature Flowers
                </Text>
                <Text style={[styles.countTag, { color: theme.goldAccent }]}>
                  {totalStems} / {MAX_BOUQUET_STEMS} stems
                </Text>
              </View>

              {FLOWER_SPECIES_CATALOG.map((sp) => {
                const selected = draft.flowers.find((f) => f.speciesId === sp.id);
                const qty = selected?.quantity ?? 0;
                const activeColorId = selected?.colorId ?? sp.colors[0].id;
                const activeColor = getFlowerColorVariant(sp.id, activeColorId);
                return (
                  <View
                    key={sp.id}
                    style={[
                      styles.speciesCard,
                      {
                        backgroundColor: surfaceBg,
                        borderColor: qty > 0 ? theme.accentPrimary : chipBorder,
                      },
                    ]}
                  >
                    <View style={styles.speciesTopRow}>
                      <Pressable
                        onPress={() => setDetailSpecies(sp)}
                        style={[
                          styles.thumbFrame,
                          {
                            backgroundColor: isLight
                              ? 'rgba(255,244,250,0.92)'
                              : 'rgba(18, 8, 28, 0.72)',
                            borderColor: chipBorder,
                          },
                        ]}
                      >
                        <FlowerThumbSvg
                          speciesId={sp.id}
                          colorId={activeColorId}
                          size={54}
                          uidPrefix="card"
                        />
                      </Pressable>

                      <View style={styles.speciesMeta}>
                        <View style={styles.speciesTitleRow}>
                          <Text style={[styles.speciesName, { color: theme.textPrimary }]}>
                            {sp.name}
                          </Text>
                          <TouchableOpacity onPress={() => setDetailSpecies(sp)} hitSlop={8}>
                            <Text style={[styles.detailLink, { color: theme.accentPrimary }]}>
                              Details
                            </Text>
                          </TouchableOpacity>
                        </View>
                        <Text style={[styles.speciesLatin, { color: theme.textSecondary }]}>
                          {sp.botanicalName} · {sp.petalCountLabel}
                        </Text>
                        <Text style={[styles.speciesDesc, { color: theme.textSecondary }]} numberOfLines={2}>
                          {sp.shortDesc}
                        </Text>
                      </View>

                      <View style={styles.stepperCol}>
                        <TouchableOpacity
                          onPress={() => adjustSpeciesQuantity(sp.id, 1)}
                          disabled={totalStems >= MAX_BOUQUET_STEMS}
                          style={[
                            styles.stepBtn,
                            {
                              backgroundColor: theme.accentPrimary,
                              opacity: totalStems >= MAX_BOUQUET_STEMS ? 0.4 : 1,
                            },
                          ]}
                          accessibilityLabel={`Add ${sp.name}`}
                        >
                          <AppIcon name="plus" size={14} color={theme.textOnAccent} />
                        </TouchableOpacity>
                        <Text style={[styles.qtyLabel, { color: theme.textPrimary }]}>{qty}</Text>
                        <TouchableOpacity
                          onPress={() => adjustSpeciesQuantity(sp.id, -1)}
                          disabled={qty === 0}
                          style={[
                            styles.stepBtn,
                            {
                              backgroundColor: chipBg,
                              borderWidth: 1,
                              borderColor: chipBorder,
                              opacity: qty === 0 ? 0.35 : 1,
                            },
                          ]}
                          accessibilityLabel={`Remove ${sp.name}`}
                        >
                          <AppIcon name="minus" size={14} color={theme.textPrimary} />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Color Variants & Cluster Toggle */}
                    <View style={styles.variantBar}>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.swatchRow}
                      >
                        {sp.colors.map((c) => {
                          const isSelectedColor = activeColor.id === c.id;
                          return (
                            <Pressable
                              key={c.id}
                              onPress={() => setSpeciesColor(sp.id, c.id)}
                              style={[
                                styles.colorPill,
                                {
                                  backgroundColor: chipBg,
                                  borderColor: isSelectedColor ? theme.accentPrimary : chipBorder,
                                },
                              ]}
                            >
                              <View
                                style={[
                                  styles.swatchDot,
                                  {
                                    backgroundColor: c.petalPrimary,
                                    borderColor: c.centerPrimary,
                                  },
                                ]}
                              />
                              <Text style={[styles.colorLabel, { color: theme.textPrimary }]}>
                                {c.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>

                      {sp.supportsCluster && qty > 0 && (
                        <Pressable
                          onPress={() => toggleSpeciesCluster(sp.id)}
                          style={[
                            styles.clusterBtn,
                            {
                              backgroundColor: selected?.clusterMode
                                ? theme.accentSecondary
                                : chipBg,
                              borderColor: selected?.clusterMode
                                ? theme.accentPrimary
                                : chipBorder,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.clusterBtnText,
                              {
                                color: selected?.clusterMode
                                  ? theme.textOnAccent
                                  : theme.textSecondary,
                              },
                            ]}
                          >
                            {selected?.clusterMode ? 'Cluster Bloom' : 'Single Bloom'}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* STEP 2: STYLE & RIBBON */}
          {step === 'style' && (
            <View style={[styles.panelCard, { backgroundColor: surfaceBg, borderColor: chipBorder }]}>
              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>Bouquet Size</Text>
              <View style={styles.optionRow}>
                {(['small', 'medium', 'large'] as BouquetSizeId[]).map((sz) => (
                  <Pressable
                    key={sz}
                    onPress={() => mutateBouquet((p) => ({ ...p, size: sz }))}
                    style={[
                      styles.choicePill,
                      { backgroundColor: chipBg, borderColor: chipBorder },
                      draft.size === sz && { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        { color: draft.size === sz ? theme.textOnAccent : theme.textPrimary },
                      ]}
                    >
                      {sz[0].toUpperCase() + sz.slice(1)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>Arrangement Shape</Text>
              <View style={styles.optionWrap}>
                {(
                  [
                    { id: 'balanced', label: 'Balanced' },
                    { id: 'rounded', label: 'Rounded' },
                    { id: 'tall', label: 'Tall Spire' },
                    { id: 'wild-garden', label: 'Wild Garden' },
                    { id: 'compact', label: 'Compact' },
                  ] as Array<{ id: BouquetArrangementId; label: string }>
                ).map((arr) => (
                  <Pressable
                    key={arr.id}
                    onPress={() => mutateBouquet((p) => ({ ...p, arrangement: arr.id }))}
                    style={[
                      styles.choicePill,
                      { backgroundColor: chipBg, borderColor: chipBorder },
                      draft.arrangement === arr.id && { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color:
                            draft.arrangement === arr.id ? theme.textOnAccent : theme.textPrimary,
                        },
                      ]}
                    >
                      {arr.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>Stems & Foliage</Text>
              <View style={styles.optionWrap}>
                {STEM_FOLIAGE_PALETTES.map((st) => (
                  <Pressable
                    key={st.id}
                    onPress={() => mutateBouquet((p) => ({ ...p, stemStyle: st.id }))}
                    style={[
                      styles.choicePill,
                      { backgroundColor: chipBg, borderColor: chipBorder },
                      draft.stemStyle === st.id && { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <View style={[styles.tinyDot, { backgroundColor: st.leafFill }]} />
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color: draft.stemStyle === st.id ? theme.textOnAccent : theme.textPrimary,
                        },
                      ]}
                    >
                      {st.name}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>Ribbon Color</Text>
              <View style={styles.optionWrap}>
                {RIBBON_CATALOG.map((rib) => (
                  <Pressable
                    key={rib.id}
                    onPress={() =>
                      mutateBouquet((p) => ({ ...p, ribbon: { ...p.ribbon, colorId: rib.id } }))
                    }
                    style={[
                      styles.choicePill,
                      { backgroundColor: chipBg, borderColor: chipBorder },
                      draft.ribbon.colorId === rib.id && { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <View style={[styles.tinyDot, { backgroundColor: rib.primary }]} />
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color:
                            draft.ribbon.colorId === rib.id
                              ? theme.textOnAccent
                              : theme.textPrimary,
                        },
                      ]}
                    >
                      {rib.name}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>Ribbon Finish</Text>
              <View style={styles.optionRow}>
                {(['satin', 'velvet', 'shimmer'] as RibbonFinishId[]).map((fin) => (
                  <Pressable
                    key={fin}
                    onPress={() =>
                      mutateBouquet((p) => ({ ...p, ribbon: { ...p.ribbon, finish: fin } }))
                    }
                    style={[
                      styles.choicePill,
                      { backgroundColor: chipBg, borderColor: chipBorder },
                      draft.ribbon.finish === fin && { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color:
                            draft.ribbon.finish === fin ? theme.textOnAccent : theme.textPrimary,
                        },
                      ]}
                    >
                      {fin[0].toUpperCase() + fin.slice(1)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>Show Ribbon Bow</Text>
                <Switch
                  value={draft.ribbon.showBow}
                  onValueChange={(val) =>
                    mutateBouquet((p) => ({ ...p, ribbon: { ...p.ribbon, showBow: val } }))
                  }
                />
              </View>

              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>Show Gift Tag</Text>
                <Switch
                  value={draft.ribbon.showGiftTag}
                  onValueChange={(val) =>
                    mutateBouquet((p) => ({ ...p, ribbon: { ...p.ribbon, showGiftTag: val } }))
                  }
                />
              </View>

              {draft.ribbon.showGiftTag && (
                <TextInput
                  value={draft.ribbon.giftTagText ?? ''}
                  onChangeText={(txt) =>
                    updateDraft((p) => ({
                      ...p,
                      ribbon: { ...p.ribbon, giftTagText: clampGraphemeString(txt, MAX_TAG_CHARS) },
                    }))
                  }
                  placeholder="Gift tag text (e.g. For Arya)"
                  placeholderTextColor={theme.placeholderText}
                  style={[
                    styles.inputBox,
                    {
                      color: theme.textPrimary,
                      backgroundColor: chipBg,
                      borderColor: chipBorder,
                    },
                  ]}
                />
              )}
            </View>
          )}

          {/* STEP 3: THEME & EFFECTS */}
          {step === 'theme' && (
            <View style={[styles.panelCard, { backgroundColor: surfaceBg, borderColor: chipBorder }]}>
              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>
                Atmospheric Themes
              </Text>
              <View style={styles.themeGrid}>
                {FLOWER_THEME_CATALOG.map((th) => {
                  const selected = draft.themeId === th.id;
                  return (
                    <Pressable
                      key={th.id}
                      onPress={() =>
                        mutateBouquet((p) => ({
                          ...p,
                          themeId: th.id,
                          effects: {
                            ...p.effects,
                            // Cherry Blossom Garden / Dreamy Pink auto-activate Sakura Petal Fall
                            sakuraPetalFall: th.defaultSakuraPetalFall
                              ? true
                              : p.effects.sakuraPetalFall,
                          },
                        }))
                      }
                      style={[
                        styles.themeTile,
                        { borderColor: selected ? theme.accentPrimary : chipBorder },
                      ]}
                    >
                      <LinearGradient
                        colors={th.gradientColors}
                        style={styles.themePreviewStrip}
                      />
                      <Text style={[styles.themeTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                        {th.name}
                      </Text>
                      <Text style={[styles.themeSub, { color: theme.textSecondary }]} numberOfLines={2}>
                        {th.subtitle}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>Animation Speed</Text>
              <View style={styles.optionRow}>
                {(
                  [
                    { id: 'slow', label: 'Slow Bloom' },
                    { id: 'normal', label: 'Natural' },
                    { id: 'breeze', label: 'Breeze' },
                  ] as Array<{ id: AnimationSpeedId; label: string }>
                ).map((sp) => (
                  <Pressable
                    key={sp.id}
                    onPress={() => {
                      mutateBouquet((p) => ({ ...p, speed: sp.id }));
                      setReplayKey((k) => k + 1);
                    }}
                    style={[
                      styles.choicePill,
                      { backgroundColor: chipBg, borderColor: chipBorder },
                      draft.speed === sp.id && { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        { color: draft.speed === sp.id ? theme.textOnAccent : theme.textPrimary },
                      ]}
                    >
                      {sp.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  Sakura Petal Fall
                </Text>
                <Switch
                  value={draft.effects.sakuraPetalFall}
                  onValueChange={(val) =>
                    mutateBouquet((p) => ({ ...p, effects: { ...p.effects, sakuraPetalFall: val } }))
                  }
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  Light Glints & Sparkles
                </Text>
                <Switch
                  value={draft.effects.sparkles}
                  onValueChange={(val) =>
                    mutateBouquet((p) => ({ ...p, effects: { ...p.effects, sparkles: val } }))
                  }
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  Soft Bouquet Glow
                </Text>
                <Switch
                  value={draft.effects.ambientGlow}
                  onValueChange={(val) =>
                    mutateBouquet((p) => ({ ...p, effects: { ...p.effects, ambientGlow: val } }))
                  }
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: theme.textPrimary }]}>
                  Low Effects (Battery Saver)
                </Text>
                <Switch
                  value={draft.effects.lowEffectsMode}
                  onValueChange={(val) =>
                    mutateBouquet((p) => ({ ...p, effects: { ...p.effects, lowEffectsMode: val } }))
                  }
                />
              </View>
            </View>
          )}

          {/* STEP 4: NOTE & SEND */}
          {step === 'note' && (
            <View style={[styles.panelCard, { backgroundColor: surfaceBg, borderColor: chipBorder }]}>
              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>
                Personal Note & Delivery
              </Text>

              <TextInput
                value={draft.message.recipientName}
                onChangeText={(txt) =>
                  updateDraft((p) => ({
                    ...p,
                    message: {
                      ...p.message,
                      recipientName: clampGraphemeString(txt, MAX_RECIPIENT_CHARS),
                    },
                  }))
                }
                placeholder="Recipient name (optional)"
                placeholderTextColor={theme.placeholderText}
                style={[
                  styles.inputBox,
                  { color: theme.textPrimary, backgroundColor: chipBg, borderColor: chipBorder },
                ]}
              />

              <TextInput
                value={draft.message.message}
                onChangeText={(txt) =>
                  updateDraft((p) => ({
                    ...p,
                    message: {
                      ...p.message,
                      message: clampGraphemeString(txt, MAX_MESSAGE_CHARS),
                    },
                  }))
                }
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                placeholder="Write a heartfelt note (emojis welcome)..."
                placeholderTextColor={theme.placeholderText}
                style={[
                  styles.inputBox,
                  styles.multilineInput,
                  { color: theme.textPrimary, backgroundColor: chipBg, borderColor: chipBorder },
                ]}
              />
              <Text style={[styles.counterText, { color: theme.textSecondary }]}>
                {countGraphemeChars(draft.message.message)} / {MAX_MESSAGE_CHARS} characters
              </Text>

              <TextInput
                value={draft.message.senderName}
                onChangeText={(txt) =>
                  updateDraft((p) => ({
                    ...p,
                    message: {
                      ...p.message,
                      senderName: clampGraphemeString(txt, MAX_SENDER_CHARS),
                    },
                  }))
                }
                placeholder="Your signature (optional)"
                placeholderTextColor={theme.placeholderText}
                style={[
                  styles.inputBox,
                  { color: theme.textPrimary, backgroundColor: chipBg, borderColor: chipBorder },
                ]}
              />

              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>Note Position</Text>
              <View style={styles.optionRow}>
                {(['above', 'below'] as const).map((pos) => (
                  <Pressable
                    key={pos}
                    onPress={() =>
                      mutateBouquet((p) => ({ ...p, message: { ...p.message, placement: pos } }))
                    }
                    style={[
                      styles.choicePill,
                      { backgroundColor: chipBg, borderColor: chipBorder },
                      draft.message.placement === pos && { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color:
                            draft.message.placement === pos ? theme.textOnAccent : theme.textPrimary,
                        },
                      ]}
                    >
                      {pos === 'above' ? 'Above Bouquet' : 'Below Bouquet'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.groupTitle, { color: theme.textPrimary }]}>Typography</Text>
              <View style={styles.optionWrap}>
                {(
                  [
                    { id: 'editorial-serif', label: 'Editorial Serif' },
                    { id: 'soft-sans', label: 'Soft Sans' },
                    { id: 'poetic-italic', label: 'Poetic Italic' },
                  ] as Array<{ id: GiftMessageTypographyId; label: string }>
                ).map((ty) => (
                  <Pressable
                    key={ty.id}
                    onPress={() =>
                      mutateBouquet((p) => ({ ...p, message: { ...p.message, typography: ty.id } }))
                    }
                    style={[
                      styles.choicePill,
                      { backgroundColor: chipBg, borderColor: chipBorder },
                      draft.message.typography === ty.id && { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color:
                            draft.message.typography === ty.id
                              ? theme.textOnAccent
                              : theme.textPrimary,
                        },
                      ]}
                    >
                      {ty.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.actionStack}>
                <TouchableOpacity
                  onPress={() => void handleSaveDraftToGallery()}
                  style={[styles.secondaryCta, { borderColor: theme.accentPrimary }]}
                >
                  <AppIcon name="bookmark" size={16} color={theme.accentPrimary} />
                  <Text style={[styles.secondaryCtaText, { color: theme.accentPrimary }]}>
                    Save Bouquet to Gallery
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => void handleSendToPartner()}
                  disabled={sendBusy || totalStems === 0}
                  style={[
                    styles.primaryCta,
                    {
                      backgroundColor: theme.accentPrimary,
                      opacity: sendBusy || totalStems === 0 ? 0.55 : 1,
                    },
                  ]}
                >
                  <AppIcon name="send" size={16} color={theme.textOnAccent} />
                  <Text style={[styles.primaryCtaText, { color: theme.textOnAccent }]}>
                    {sendBusy
                      ? 'Encrypting & Sending...'
                      : syncConfigured
                        ? 'Send Privately to Partner'
                        : 'Save Offline (Sync Pending)'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>
      ) : (
        /* GIFT BOX TAB */
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 28 }]}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.sectionTitle, { color: theme.textPrimary, marginTop: 6 }]}>
            Received From Partner ({receivedGifts.length})
          </Text>
          {receivedGifts.length === 0 ? (
            <View style={[styles.panelCard, { backgroundColor: surfaceBg, borderColor: chipBorder }]}>
              <Text style={[styles.emptyCopy, { color: theme.textSecondary }]}>
                When your partner sends a blooming bouquet, it will appear right here with its personal message.
              </Text>
            </View>
          ) : (
            receivedGifts.map((gift) => {
              const gTheme = getFlowerTheme(gift.bouquet.themeId);
              return (
                <View
                  key={gift.id}
                  style={[styles.giftCard, { backgroundColor: surfaceBg, borderColor: chipBorder }]}
                >
                  <View style={styles.giftRow}>
                    <LinearGradient
                      colors={gTheme.gradientColors}
                      style={styles.giftThumbBadge}
                    >
                      <FlowerThumbSvg
                        speciesId={gift.bouquet.flowers[0]?.speciesId ?? 'chafa'}
                        colorId={gift.bouquet.flowers[0]?.colorId ?? 'white-gold'}
                        size={44}
                        uidPrefix={`rx-${gift.id}`}
                      />
                    </LinearGradient>
                    <View style={styles.giftMeta}>
                      <Text style={[styles.giftTitle, { color: theme.textPrimary }]}>
                        {summarizeBouquetLabel(gift.bouquet)}
                      </Text>
                      <Text style={[styles.giftMsgPreview, { color: theme.textSecondary }]} numberOfLines={2}>
                        {gift.bouquet.message.message || 'A blooming bouquet created for you'}
                      </Text>
                      <Text style={[styles.giftDate, { color: theme.goldAccent }]}>
                        Received · {new Date(gift.createdAtIso).toLocaleDateString()}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.giftActionsRow}>
                    <TouchableOpacity
                      onPress={() => {
                        setTheaterDraftMode(false);
                        setTheaterGift(gift);
                        setTheaterReplayKey((k) => k + 1);
                        setTheaterPaused(false);
                      }}
                      style={[styles.giftOpenBtn, { backgroundColor: theme.accentPrimary }]}
                    >
                      <AppIcon name="play" size={14} color={theme.textOnAccent} />
                      <Text style={[styles.giftOpenBtnText, { color: theme.textOnAccent }]}>
                        Watch Bloom
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => void saveBouquetToGallery({ gift })}
                      style={[styles.giftSaveBtn, { borderColor: chipBorder, backgroundColor: chipBg }]}
                    >
                      <AppIcon
                        name={gift.savedInGalleryAtIso ? 'check-circle' : 'bookmark'}
                        size={14}
                        color={theme.accentPrimary}
                      />
                      <Text style={[styles.giftSaveBtnText, { color: theme.textPrimary }]}>
                        {gift.savedInGalleryAtIso ? 'Saved in Gallery' : 'Save to Gallery'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}

          <Text style={[styles.sectionTitle, { color: theme.textPrimary, marginTop: 18 }]}>
            Created & Sent ({sentGifts.length})
          </Text>
          {sentGifts.length === 0 ? (
            <View style={[styles.panelCard, { backgroundColor: surfaceBg, borderColor: chipBorder }]}>
              <Text style={[styles.emptyCopy, { color: theme.textSecondary }]}>
                Bouquets you create, save, or send appear here with truthful delivery status.
              </Text>
            </View>
          ) : (
            sentGifts.map((gift) => (
              <View
                key={gift.id}
                style={[styles.giftCard, { backgroundColor: surfaceBg, borderColor: chipBorder }]}
              >
                <View style={styles.giftRow}>
                  <View style={[styles.giftThumbBadge, { backgroundColor: chipBg }]}>
                    <FlowerThumbSvg
                      speciesId={gift.bouquet.flowers[0]?.speciesId ?? 'chafa'}
                      colorId={gift.bouquet.flowers[0]?.colorId ?? 'white-gold'}
                      size={44}
                      uidPrefix={`tx-${gift.id}`}
                    />
                  </View>
                  <View style={styles.giftMeta}>
                    <Text style={[styles.giftTitle, { color: theme.textPrimary }]}>
                      {summarizeBouquetLabel(gift.bouquet)}
                    </Text>
                    <Text style={[styles.giftDate, { color: theme.textSecondary }]}>
                      Status: {gift.deliveryStatus.toUpperCase()}
                      {gift.senderRole === myRole ? ' · By You' : ''}
                    </Text>
                    {gift.lastError ? (
                      <Text style={styles.errorText}>{gift.lastError}</Text>
                    ) : null}
                  </View>
                </View>
                <View style={styles.giftActionsRow}>
                  <TouchableOpacity
                    onPress={() => {
                      setTheaterDraftMode(false);
                      setTheaterGift(gift);
                      setTheaterReplayKey((k) => k + 1);
                      setTheaterPaused(false);
                    }}
                    style={[styles.giftOpenBtn, { backgroundColor: theme.accentPrimary }]}
                  >
                    <Text style={[styles.giftOpenBtnText, { color: theme.textOnAccent }]}>
                      Open Gift
                    </Text>
                  </TouchableOpacity>
                  {gift.deliveryStatus === 'failed' && (
                    <TouchableOpacity
                      onPress={() => void handleSendToPartner(gift)}
                      style={[styles.giftSaveBtn, { borderColor: theme.accentPrimary, backgroundColor: chipBg }]}
                    >
                      <AppIcon name="refresh-cw" size={14} color={theme.accentPrimary} />
                      <Text style={[styles.giftSaveBtnText, { color: theme.accentPrimary }]}>
                        Retry Send
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Flower Detail Sheet */}
      <Modal
        visible={Boolean(detailSpecies)}
        transparent
        animationType="fade"
        onRequestClose={() => setDetailSpecies(null)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.detailCard, { backgroundColor: surfaceBg, borderColor: chipBorder }]}>
            {detailSpecies && (
              <>
                <View style={styles.detailTop}>
                  <FlowerThumbSvg
                    speciesId={detailSpecies.id}
                    colorId={detailSpecies.colors[0].id}
                    size={76}
                    uidPrefix="detail"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.speciesName, { color: theme.textPrimary }]}>
                      {detailSpecies.name}
                    </Text>
                    <Text style={[styles.speciesLatin, { color: theme.goldAccent }]}>
                      {detailSpecies.botanicalName}
                    </Text>
                    <Text style={[styles.speciesDesc, { color: theme.textSecondary }]}>
                      {detailSpecies.meaning}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.detailBody, { color: theme.textPrimary }]}>
                  {detailSpecies.shortDesc}. Supports {detailSpecies.colors.length} color variants
                  {detailSpecies.supportsCluster ? ' plus natural cluster blooms.' : '.'}
                </Text>
                <TouchableOpacity
                  onPress={() => setDetailSpecies(null)}
                  style={[styles.primaryCta, { backgroundColor: theme.accentPrimary, marginTop: 12 }]}
                >
                  <Text style={[styles.primaryCtaText, { color: theme.textOnAccent }]}>Close</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Full Gift Theater Modal */}
      <Modal
        visible={theaterDraftMode || Boolean(theaterGift)}
        animationType="fade"
        transparent={false}
        onRequestClose={() => {
          setTheaterDraftMode(false);
          setTheaterGift(null);
        }}
      >
        <View style={[styles.theaterRoot, { backgroundColor: getFlowerTheme(activeTheaterBouquet.themeId).gradientColors[0] }]}>
          <ScrollView
            contentContainerStyle={[
              styles.theaterScroll,
              { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 24 },
            ]}
          >
            <View style={styles.theaterHeader}>
              <TouchableOpacity
                onPress={() => {
                  setTheaterDraftMode(false);
                  setTheaterGift(null);
                }}
                style={[styles.iconCircle, { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.28)' }]}
              >
                <AppIcon name="x" size={18} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={styles.theaterTitle}>
                {theaterDraftMode ? 'Gift Preview' : 'Blooming Bouquet Gift'}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setTheaterPaused(false);
                  setTheaterReplayKey((k) => k + 1);
                }}
                style={[styles.iconCircle, { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.28)' }]}
                accessibilityLabel="Replay bloom animation"
              >
                <AppIcon name="refresh-cw" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <BouquetStageCanvas
              bouquet={activeTheaterBouquet}
              stageWidth={theaterWidth}
              stageHeight={372}
              replayKey={theaterReplayKey}
              paused={theaterPaused}
              reducedMotionOverride={systemReducedMotion}
              showMessageCard
            />

            <View style={styles.theaterFooterRow}>
              <TouchableOpacity
                onPress={() => setTheaterPaused((p) => !p)}
                style={styles.theaterActionBtn}
              >
                <AppIcon name={theaterPaused ? 'play' : 'pause'} size={15} color="#FFFFFF" />
                <Text style={styles.theaterActionTxt}>
                  {theaterPaused ? 'Resume Bloom' : 'Pause'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setTheaterPaused(false);
                  setTheaterReplayKey((k) => k + 1);
                }}
                style={styles.theaterActionBtn}
              >
                <AppIcon name="refresh-cw" size={15} color="#FFFFFF" />
                <Text style={styles.theaterActionTxt}>Replay Bloom</Text>
              </TouchableOpacity>

              {!theaterDraftMode && theaterGift && (
                <TouchableOpacity
                  onPress={() => {
                    void saveBouquetToGallery({ gift: theaterGift });
                    setFeedbackBanner({ kind: 'ok', text: 'Bouquet saved in Gallery!' });
                  }}
                  style={styles.theaterActionBtn}
                >
                  <AppIcon name="bookmark" size={15} color="#FFFFFF" />
                  <Text style={styles.theaterActionTxt}>
                    {theaterGift.savedInGalleryAtIso ? 'Saved' : 'Save'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: { alignItems: 'center' },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrowText: { fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  topTitle: { fontSize: 21, fontFamily: SERIF, fontWeight: '700' },
  previewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  previewPillText: { fontSize: 12.5, fontWeight: '700' },
  modeSwitchRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
  },
  modeBtnText: { fontSize: 13, fontWeight: '700' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  bannerText: { flex: 1, fontSize: 12.5, fontWeight: '600', marginRight: 8 },
  scrollContent: { paddingHorizontal: 16, gap: 12 },
  toolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
  },
  toolBtnText: { fontSize: 12, fontWeight: '600' },
  stepTabsRow: { gap: 8, paddingVertical: 2 },
  stepChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  stepChipText: { fontSize: 12.5, fontWeight: '700' },
  sectionBlock: { gap: 10 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  countTag: { fontSize: 12.5, fontWeight: '700' },
  speciesCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  speciesTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumbFrame: {
    width: 62,
    height: 62,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speciesMeta: { flex: 1, gap: 2 },
  speciesTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  speciesName: { fontSize: 14.5, fontWeight: '700' },
  detailLink: { fontSize: 12, fontWeight: '600' },
  speciesLatin: { fontSize: 11, fontStyle: 'italic' },
  speciesDesc: { fontSize: 11.5, lineHeight: 15 },
  stepperCol: { alignItems: 'center', gap: 4 },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyLabel: { fontSize: 13, fontWeight: '700' },
  variantBar: { gap: 6 },
  swatchRow: { gap: 7 },
  colorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  swatchDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  colorLabel: { fontSize: 11.5, fontWeight: '600' },
  clusterBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  clusterBtnText: { fontSize: 11.5, fontWeight: '700' },
  panelCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  groupTitle: { fontSize: 13.5, fontWeight: '700', marginTop: 4 },
  optionRow: { flexDirection: 'row', gap: 8 },
  optionWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  choiceText: { fontSize: 12.5, fontWeight: '600' },
  tinyDot: { width: 10, height: 10, borderRadius: 5 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  switchLabel: { fontSize: 13.5, fontWeight: '600' },
  inputBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  multilineInput: { minHeight: 92 },
  counterText: { fontSize: 11.5, textAlign: 'right' },
  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  themeTile: {
    width: '48%',
    borderRadius: 14,
    borderWidth: 1.5,
    overflow: 'hidden',
    paddingBottom: 8,
  },
  themePreviewStrip: { height: 42, marginBottom: 6 },
  themeTitle: { fontSize: 12.5, fontWeight: '700', paddingHorizontal: 8 },
  themeSub: { fontSize: 10.5, paddingHorizontal: 8, lineHeight: 14 },
  actionStack: { gap: 10, marginTop: 6 },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 16,
  },
  primaryCtaText: { fontSize: 14, fontWeight: '700' },
  secondaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: 1.2,
  },
  secondaryCtaText: { fontSize: 13.5, fontWeight: '700' },
  emptyCopy: { fontSize: 13, lineHeight: 19 },
  giftCard: { borderRadius: 18, borderWidth: 1, padding: 12, gap: 10 },
  giftRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  giftThumbBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  giftMeta: { flex: 1, gap: 2 },
  giftTitle: { fontSize: 14, fontWeight: '700' },
  giftMsgPreview: { fontSize: 12 },
  giftDate: { fontSize: 11.5, fontWeight: '600' },
  errorText: { color: '#FCA5A5', fontSize: 11.5 },
  giftActionsRow: { flexDirection: 'row', gap: 8 },
  giftOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  giftOpenBtnText: { fontSize: 12.5, fontWeight: '700' },
  giftSaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  giftSaveBtnText: { fontSize: 12.5, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  detailCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  detailTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  detailBody: { fontSize: 13.5, lineHeight: 20 },
  theaterRoot: { flex: 1 },
  theaterScroll: { paddingHorizontal: 14, gap: 14 },
  theaterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  theaterTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontFamily: SERIF,
    fontWeight: '700',
  },
  theaterFooterRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  theaterActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderColor: 'rgba(255,255,255,0.3)',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  theaterActionTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
