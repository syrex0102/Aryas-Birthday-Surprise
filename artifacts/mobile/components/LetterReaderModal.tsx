import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import AppIcon from '@/components/AppIcon';
import BookmarkButton from '@/components/BookmarkButton';
import EnvelopeOpening from '@/components/EnvelopeOpening';
import LikeButton from '@/components/LikeButton';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
import { useLettersExperience } from '@/context/LettersExperienceContext';
import {
  getLetterThemePalette,
  LETTER_THEMES,
  type LetterThemeId,
} from '@/services/letters/letterThemes';
import type { LoveLetter } from '@/modules/private-vault/types';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

interface LetterReaderModalProps {
  letter: LoveLetter;
  isSurprise?: boolean;
  onClose: () => void;
}

/**
 * Shared silky letter reader modal using one persistent scrim backdrop across both
 * envelope opening and reading phases so Android never flickers dark/bright between phases.
 * Preserves every character of letter content verbatim.
 */
export default function LetterReaderModal({
  letter,
  isSurprise = false,
  onClose,
}: LetterReaderModalProps) {
  const insets = useSafeAreaInsets();
  const {
    getLetterTheme,
    getLetterProgress,
    getLetterReceiptStatus,
    setLetterTheme,
    recordLetterOpened,
    recordLetterContentDisplayed,
    recordLetterReadCompleted,
    saveReadingProgress,
    resetReadingProgress,
  } = useLettersExperience();
  const [phase, setPhase] = useState<'opening' | 'reading'>('opening');
  const [envelopeMounted, setEnvelopeMounted] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const envelopeOverlayOpacity = useRef(new Animated.Value(1)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(18)).current;
  const displayedRecordedForRef = useRef<number | null>(null);
  const readRecordedForRef = useRef<number | null>(null);
  const shortReadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sheetScale = useRef(new Animated.Value(0.985)).current;
  const closingRef = useRef(false);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const contentHeightRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const restoredForLetterRef = useRef<number | null>(null);
  const latestScrollRef = useRef<{ offset: number; ratio: number }>({ offset: 0, ratio: 0 });
  const [liveRatio, setLiveRatio] = useState(0);

  const activeThemeId = getLetterTheme(letter.id);
  const palette = getLetterThemePalette(activeThemeId);
  const savedProgress = getLetterProgress(letter.id);
  const receiptStatus = getLetterReceiptStatus(letter.id);
  const isMarkedRead = receiptStatus === 'read';

  const markAsReadOnce = useCallback(() => {
    if (readRecordedForRef.current === letter.id) return;
    readRecordedForRef.current = letter.id;
    if (shortReadTimerRef.current) {
      clearTimeout(shortReadTimerRef.current);
      shortReadTimerRef.current = null;
    }
    recordLetterReadCompleted(letter.id);
    saveReadingProgress(letter.id, Math.max(latestScrollRef.current.offset, 1), 1, true);
    setLiveRatio(1);
  }, [letter.id, recordLetterReadCompleted, saveReadingProgress]);

  useEffect(() => {
    return () => {
      if (shortReadTimerRef.current) {
        clearTimeout(shortReadTimerRef.current);
        shortReadTimerRef.current = null;
      }
    };
  }, [letter.id]);

  useEffect(() => {
    recordLetterOpened(letter.id);
    restoredForLetterRef.current = null;
    contentHeightRef.current = 0;
    viewportHeightRef.current = 0;
    const initialRatio = savedProgress?.completed ? 1 : savedProgress?.ratio ?? 0;
    latestScrollRef.current = {
      offset: savedProgress?.offset ?? 0,
      ratio: initialRatio,
    };
    setLiveRatio(initialRatio);
  }, [letter.id, recordLetterOpened]);

  const tryRestoreSavedScroll = useCallback(() => {
    if (restoredForLetterRef.current === letter.id) return;
    const contentH = contentHeightRef.current;
    const viewH = viewportHeightRef.current;
    if (contentH <= 0 || viewH <= 0) return;

    restoredForLetterRef.current = letter.id;
    const maxOffset = Math.max(0, contentH - viewH);
    const savedOffset = savedProgress?.offset ?? 0;
    if (maxOffset > 12 && savedOffset > 8) {
      const targetOffset = Math.min(savedOffset, maxOffset);
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: targetOffset, animated: false });
      });
    }
  }, [letter.id, savedProgress?.offset]);

  const handleReaderLayout = useCallback(
    (event: { nativeEvent: { layout: { height: number } } }) => {
      viewportHeightRef.current = event.nativeEvent.layout.height;
      if (
        phase === 'reading' &&
        letter.content.trim().length > 0 &&
        displayedRecordedForRef.current !== letter.id
      ) {
        displayedRecordedForRef.current = letter.id;
        recordLetterContentDisplayed(letter.id);
      }
      tryRestoreSavedScroll();
    },
    [letter.content, letter.id, phase, recordLetterContentDisplayed, tryRestoreSavedScroll],
  );

  // For short letters that do not need scrolling, wait for sustained foreground display OR explicit "Mark as Read" button.
  useEffect(() => {
    if (phase !== 'reading' || isMarkedRead) return;
    const isShortNonScrollable =
      contentHeightRef.current > 0 &&
      viewportHeightRef.current > 0 &&
      contentHeightRef.current <= viewportHeightRef.current + 28;
    if (!isShortNonScrollable) return;
    if (shortReadTimerRef.current) clearTimeout(shortReadTimerRef.current);
    shortReadTimerRef.current = setTimeout(() => {
      if (AppState.currentState === 'active' && !closingRef.current) {
        markAsReadOnce();
      }
    }, 4500);
    return () => {
      if (shortReadTimerRef.current) {
        clearTimeout(shortReadTimerRef.current);
        shortReadTimerRef.current = null;
      }
    };
  }, [isMarkedRead, markAsReadOnce, phase, liveRatio]);

  const handleReaderContentSize = useCallback(
    (_w: number, height: number) => {
      contentHeightRef.current = height;
      tryRestoreSavedScroll();
    },
    [tryRestoreSavedScroll],
  );

  const handleReaderScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = Math.max(0, event.nativeEvent.contentOffset.y);
      const maxOffset = Math.max(
        0,
        event.nativeEvent.contentSize.height - event.nativeEvent.layoutMeasurement.height,
      );
      const ratio = maxOffset > 28 ? Math.min(1, Math.max(0, y / maxOffset)) : 0;
      latestScrollRef.current = { offset: y, ratio };
      const displayRatio = isMarkedRead || savedProgress?.completed ? 1 : ratio;
      setLiveRatio((prev) => (Math.abs(prev - displayRatio) >= 0.02 || displayRatio === 1 ? displayRatio : prev));
      saveReadingProgress(letter.id, y, displayRatio, false);
      // Reaching end of scrollable letter marks Read; stopping halfway leaves status Opened.
      if (maxOffset > 28 && ratio >= 0.95) {
        markAsReadOnce();
      }
    },
    [isMarkedRead, letter.id, markAsReadOnce, saveReadingProgress, savedProgress?.completed],
  );

  const handleSelectTheme = useCallback(
    (themeId: LetterThemeId) => {
      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => undefined);
      }
      setLetterTheme(letter.id, themeId);
    },
    [letter.id, setLetterTheme],
  );

  const handleResetProgress = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    latestScrollRef.current = { offset: 0, ratio: 0 };
    setLiveRatio(0);
    resetReadingProgress(letter.id);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, [letter.id, resetReadingProgress]);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    Animated.timing(backdropOpacity, {
      toValue: 1,
      duration: reduceMotion ? 120 : 170,
      easing: Easing.out(Easing.quad),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [backdropOpacity, reduceMotion]);

  const handleEnvelopeDone = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    setPhase('reading');
    if (letter.content.trim().length > 0 && displayedRecordedForRef.current !== letter.id) {
      displayedRecordedForRef.current = letter.id;
      recordLetterContentDisplayed(letter.id);
    }
    tryRestoreSavedScroll();
    Animated.parallel([
      Animated.timing(envelopeOverlayOpacity, {
        toValue: 0,
        duration: reduceMotion ? 110 : 210,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetOpacity, {
        toValue: 1,
        duration: reduceMotion ? 130 : 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: reduceMotion ? 130 : 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetScale, {
        toValue: 1,
        duration: reduceMotion ? 130 : 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(({ finished }) => {
      if (finished) setEnvelopeMounted(false);
    });
  }, [
    envelopeOverlayOpacity,
    letter.content,
    letter.id,
    recordLetterContentDisplayed,
    reduceMotion,
    sheetOpacity,
    sheetScale,
    sheetTranslateY,
    tryRestoreSavedScroll,
  ]);

  const handleRequestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    saveReadingProgress(
      letter.id,
      latestScrollRef.current.offset,
      latestScrollRef.current.ratio,
      true,
    );
    Animated.parallel([
      Animated.timing(sheetOpacity, {
        toValue: 0,
        duration: reduceMotion ? 120 : 190,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: reduceMotion ? 0 : 34,
        duration: reduceMotion ? 120 : 190,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetScale, {
        toValue: reduceMotion ? 1 : 0.94,
        duration: reduceMotion ? 120 : 190,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: reduceMotion ? 120 : 200,
        easing: Easing.in(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(() => {
      onClose();
    });
  }, [backdropOpacity, onClose, reduceMotion, sheetOpacity, sheetScale, sheetTranslateY]);

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleRequestClose}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={phase === 'reading' ? handleRequestClose : undefined}
        />

        {/* Pre-mounted letter sheet underneath eliminates any frame drop / Android layout flicker on handoff */}
        <Animated.View
          pointerEvents={phase === 'reading' ? 'auto' : 'none'}
          needsOffscreenAlphaCompositing={Platform.OS === 'android'}
          style={[
            styles.sheetWrapper,
            {
              opacity: sheetOpacity,
              transform: [{ translateY: sheetTranslateY }, { scale: sheetScale }],
            },
          ]}
        >
          <LinearGradient
            colors={palette.gradientColors}
            locations={[0, 0.55, 1]}
            style={[
              styles.modalContainer,
              {
                paddingBottom: insets.bottom + 20,
                borderColor: palette.borderColor,
              },
            ]}
          >
              <View pointerEvents="none" style={[styles.topGoldSheen, { backgroundColor: palette.sheenColor }]} />

              <View style={[styles.modalHeader, { borderBottomColor: palette.hairlineColor }]}>
                <View style={styles.modalHeaderTopRow}>
                  <View style={styles.modalHeaderLeft}>
                    <Text style={[styles.modalNum, { color: palette.accentColor }]}>
                      ✦ LETTER #{letter.id} ✦
                    </Text>
                    <Text style={[styles.modalTitle, { color: palette.titleColor }]} numberOfLines={2}>
                      {letter.title}
                    </Text>
                  </View>
                  <View style={styles.modalActionsRow}>
                    <LikeButton
                      kind="letter"
                      id={letter.id}
                      title={letter.title}
                      iconSize={17}
                      inactiveColor={palette.accentColor}
                      buttonStyle={[
                        styles.closeBtn,
                        styles.readerActionButton,
                        { backgroundColor: palette.actionBg, borderColor: palette.actionBorder },
                      ]}
                    />
                    <BookmarkButton
                      kind="letter"
                      id={letter.id}
                      title={letter.title}
                      iconSize={17}
                      inactiveColor={palette.accentColor}
                      buttonStyle={[
                        styles.closeBtn,
                        styles.readerActionButton,
                        { backgroundColor: palette.actionBg, borderColor: palette.actionBorder },
                      ]}
                    />
                    <TouchableOpacity
                      onPress={handleRequestClose}
                      style={[
                        styles.closeBtn,
                        { backgroundColor: palette.actionBg, borderColor: palette.actionBorder },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Close letter"
                    >
                      <AppIcon name="x" size={20} color={palette.accentColor} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.readerControlsRow}>
                  <View style={styles.themeSwatchRow}>
                    {LETTER_THEMES.map((themeOption) => {
                      const active = themeOption.id === activeThemeId;
                      return (
                        <TouchableOpacity
                          key={themeOption.id}
                          onPress={() => handleSelectTheme(themeOption.id)}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={`Set letter theme to ${themeOption.label}`}
                          style={[
                            styles.themeSwatchOuter,
                            active && {
                              borderColor: palette.accentColor,
                              transform: [{ scale: 1.08 }],
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.themeSwatchInner,
                              { backgroundColor: themeOption.swatchColor },
                            ]}
                          />
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={styles.progressStatusRow}>
                    <Text style={[styles.progressBadgeText, { color: palette.mutedColor }]}>
                      {isMarkedRead
                        ? 'Read ✓'
                        : savedProgress?.completed || liveRatio >= 0.96
                          ? 'Finished'
                          : liveRatio > 0.03
                            ? `Opened · ${Math.round(liveRatio * 100)}%`
                            : 'Opened'}
                    </Text>
                    {!isMarkedRead && (
                      <TouchableOpacity
                        onPress={() => {
                          if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
                          markAsReadOnce();
                        }}
                        style={[
                          styles.resetProgressBtn,
                          {
                            backgroundColor: palette.actionBg,
                            borderColor: palette.accentColor,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Mark this letter as read"
                      >
                        <Text style={[styles.resetProgressText, { color: palette.accentColor }]}>
                          Mark as Read
                        </Text>
                      </TouchableOpacity>
                    )}
                    {(liveRatio > 0.03 || savedProgress?.completed) && (
                      <TouchableOpacity
                        onPress={handleResetProgress}
                        style={[
                          styles.resetProgressBtn,
                          {
                            backgroundColor: palette.actionBg,
                            borderColor: palette.actionBorder,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Reset reading position to top"
                      >
                        <Text style={[styles.resetProgressText, { color: palette.accentColor }]}>
                          Reset
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <View style={[styles.progressTrack, { backgroundColor: palette.progressTrackColor }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.round((savedProgress?.completed ? 1 : liveRatio) * 100)}%`,
                        backgroundColor: palette.progressFillColor,
                      },
                    ]}
                  />
                </View>

                <View style={styles.modalSoundtrackRow}>
                  <SectionSoundtrackBar section="letters" variant="pill" />
                </View>
              </View>

              <ScrollView
                ref={scrollRef}
                style={styles.modalScroll}
                onLayout={handleReaderLayout}
                onContentSizeChange={handleReaderContentSize}
                onScroll={handleReaderScroll}
                scrollEventThrottle={32}
                showsVerticalScrollIndicator
                indicatorStyle={palette.scrollIndicatorStyle}
                persistentScrollbar
              >
                <View style={styles.stationeryCrestWrap}>
                  <View style={[styles.stationeryLine, { backgroundColor: palette.hairlineColor }]} />
                  <View
                    style={[
                      styles.modalIllustration,
                      {
                        backgroundColor: palette.actionBg,
                        borderColor: palette.actionBorder,
                      },
                    ]}
                  >
                    <AppIcon name="mail" size={24} color={palette.accentColor} />
                  </View>
                  <View style={[styles.stationeryLine, { backgroundColor: palette.hairlineColor }]} />
                </View>

                {letter.content.split('\n').map((line, index) => (
                  <Text
                    key={index}
                    style={
                      line.trim() === ''
                        ? styles.modalSpacer
                        : [styles.modalContent, { color: palette.bodyColor }]
                    }
                  >
                    {line}
                  </Text>
                ))}

                <View style={styles.modalFooter}>
                  <View style={styles.footerOrnamentRow}>
                    <View style={[styles.footerLine, { backgroundColor: palette.hairlineColor }]} />
                    <AppIcon name="heart-filled" size={14} color="#E84A7F" />
                    <View style={[styles.footerLine, { backgroundColor: palette.hairlineColor }]} />
                  </View>
                  <Text style={[styles.modalFooterText, { color: palette.accentColor }]}>
                    With all my love
                  </Text>
                  {!isMarkedRead ? (
                    <TouchableOpacity
                      onPress={() => {
                        if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
                        markAsReadOnce();
                      }}
                      style={[
                        styles.markReadFooterBtn,
                        { backgroundColor: palette.actionBg, borderColor: palette.accentColor },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Complete reading and mark letter as read"
                    >
                      <AppIcon name="check-circle" size={14} color={palette.accentColor} />
                      <Text style={[styles.markReadFooterText, { color: palette.accentColor }]}>
                        Mark Letter as Read
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={[styles.readConfirmedFooter, { color: palette.mutedColor }]}>
                      ✓ Marked as Read
                    </Text>
                  )}
                </View>
              </ScrollView>
            </LinearGradient>
        </Animated.View>

        {envelopeMounted && (
          <Animated.View
            style={[styles.openingStage, { opacity: envelopeOverlayOpacity }]}
            pointerEvents={phase === 'opening' ? 'auto' : 'none'}
          >
            <EnvelopeOpening
              title={letter.title}
              letterNum={letter.id}
              isSurprise={isSurprise}
              externalExitFade
              onDone={handleEnvelopeDone}
            />
          </Animated.View>
        )}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 1, 18, 0.96)',
    justifyContent: 'flex-end',
  },
  openingStage: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetWrapper: {
    width: '100%',
    maxHeight: '90%',
  },
  modalContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '100%',
    minHeight: '65%',
    paddingTop: 10,
    borderTopWidth: 1.2,
    borderColor: 'rgba(245, 210, 138, 0.36)',
    overflow: 'hidden',
  },
  topGoldSheen: {
    position: 'absolute',
    top: 0,
    left: 36,
    right: 36,
    height: 1.5,
    backgroundColor: 'rgba(245, 210, 138, 0.65)',
  },
  modalHeader: {
    gap: 10,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(245, 210, 138, 0.24)',
  },
  modalHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  modalHeaderLeft: {
    flex: 1,
    minWidth: 0,
  },
  modalActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  modalSoundtrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  readerControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  themeSwatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  themeSwatchOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    padding: 2,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeSwatchInner: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
  },
  progressStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  resetProgressBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  resetProgressText: {
    fontSize: 11,
    fontWeight: '700',
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    width: '100%',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  modalNum: {
    color: '#F5D28A',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  modalTitle: {
    color: '#FFF6FA',
    fontSize: 20,
    fontWeight: '800',
    fontFamily: SERIF,
    lineHeight: 26,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.38)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readerActionButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  modalScroll: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 22,
  },
  stationeryCrestWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
    marginBottom: 16,
  },
  stationeryLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(245, 210, 138, 0.34)',
  },
  modalIllustration: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 210, 138, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.44)',
  },
  modalContent: {
    color: '#FCEEF5',
    fontSize: 15.5,
    lineHeight: 27,
    letterSpacing: 0.15,
  },
  modalSpacer: {
    height: 11,
  },
  modalFooter: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  footerOrnamentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: 150,
    marginBottom: 10,
  },
  footerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(245, 210, 138, 0.32)',
  },
  modalFooterText: {
    color: '#F5D28A',
    fontSize: 15.5,
    fontStyle: 'italic',
    fontFamily: SERIF,
    fontWeight: '600',
  },
  markReadFooterBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
  },
  markReadFooterText: {
    fontSize: 13,
    fontWeight: '700',
  },
  readConfirmedFooter: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: '700',
  },
});
