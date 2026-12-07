import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import AppIcon from '@/components/AppIcon';
import BookmarkButton from '@/components/BookmarkButton';
import EnvelopeOpening from '@/components/EnvelopeOpening';
import LikeButton from '@/components/LikeButton';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';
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
  const [phase, setPhase] = useState<'opening' | 'reading'>('opening');
  const [reduceMotion, setReduceMotion] = useState(false);
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(30)).current;
  const sheetScale = useRef(new Animated.Value(0.95)).current;
  const closingRef = useRef(false);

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

  useEffect(() => {
    if (phase !== 'reading') return;
    sheetOpacity.setValue(0);
    sheetTranslateY.setValue(reduceMotion ? 0 : 28);
    sheetScale.setValue(reduceMotion ? 1 : 0.96);

    Animated.parallel([
      Animated.timing(sheetOpacity, {
        toValue: 1,
        duration: reduceMotion ? 160 : 290,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: reduceMotion ? 160 : 310,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetScale, {
        toValue: 1,
        duration: reduceMotion ? 160 : 310,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [phase, reduceMotion, sheetOpacity, sheetScale, sheetTranslateY]);

  const handleEnvelopeDone = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    setPhase('reading');
  }, []);

  const handleRequestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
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

        {phase === 'opening' ? (
          <View style={styles.openingStage} pointerEvents="box-none">
            <EnvelopeOpening
              title={letter.title}
              letterNum={letter.id}
              isSurprise={isSurprise}
              onDone={handleEnvelopeDone}
            />
          </View>
        ) : (
          <Animated.View
            style={[
              styles.sheetWrapper,
              {
                opacity: sheetOpacity,
                transform: [{ translateY: sheetTranslateY }, { scale: sheetScale }],
              },
            ]}
          >
            <LinearGradient
              colors={['#250734', '#14031F', '#0B0112']}
              locations={[0, 0.55, 1]}
              style={[styles.modalContainer, { paddingBottom: insets.bottom + 20 }]}
            >
              <View pointerEvents="none" style={styles.topGoldSheen} />

              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderTopRow}>
                  <View style={styles.modalHeaderLeft}>
                    <Text style={styles.modalNum}>✦ LETTER #{letter.id} ✦</Text>
                    <Text style={styles.modalTitle} numberOfLines={2}>
                      {letter.title}
                    </Text>
                  </View>
                  <View style={styles.modalActionsRow}>
                    <LikeButton
                      kind="letter"
                      id={letter.id}
                      title={letter.title}
                      iconSize={17}
                      buttonStyle={[styles.closeBtn, styles.readerActionButton]}
                    />
                    <BookmarkButton
                      kind="letter"
                      id={letter.id}
                      title={letter.title}
                      iconSize={17}
                      buttonStyle={[styles.closeBtn, styles.readerActionButton]}
                    />
                    <TouchableOpacity
                      onPress={handleRequestClose}
                      style={styles.closeBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Close letter"
                    >
                      <AppIcon name="x" size={20} color="#F5D28A" />
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={styles.modalSoundtrackRow}>
                  <SectionSoundtrackBar section="letters" variant="pill" />
                </View>
              </View>

              <ScrollView
                style={styles.modalScroll}
                showsVerticalScrollIndicator
                indicatorStyle="white"
                persistentScrollbar
              >
                <View style={styles.stationeryCrestWrap}>
                  <View style={styles.stationeryLine} />
                  <View style={styles.modalIllustration}>
                    <AppIcon name="mail" size={24} color="#F5D28A" />
                  </View>
                  <View style={styles.stationeryLine} />
                </View>

                {letter.content.split('\n').map((line, index) => (
                  <Text
                    key={index}
                    style={line.trim() === '' ? styles.modalSpacer : styles.modalContent}
                  >
                    {line}
                  </Text>
                ))}

                <View style={styles.modalFooter}>
                  <View style={styles.footerOrnamentRow}>
                    <View style={styles.footerLine} />
                    <AppIcon name="heart-filled" size={14} color="#E84A7F" />
                    <View style={styles.footerLine} />
                  </View>
                  <Text style={styles.modalFooterText}>With all my love</Text>
                </View>
              </ScrollView>
            </LinearGradient>
          </Animated.View>
        )}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 0, 14, 0.92)',
    justifyContent: 'flex-end',
  },
  openingStage: {
    ...StyleSheet.absoluteFillObject,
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
});
