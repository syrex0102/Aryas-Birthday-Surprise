import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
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

interface LetterReaderModalProps {
  letter: LoveLetter;
  isSurprise?: boolean;
  onClose: () => void;
}

/**
 * Shared silky letter reader modal using one persistent scrim backdrop across both
 * envelope opening and reading phases so Android never flickers dark/bright between phases.
 */
export default function LetterReaderModal({
  letter,
  isSurprise = false,
  onClose,
}: LetterReaderModalProps) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<'opening' | 'reading'>('opening');
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(28)).current;
  const sheetScale = useRef(new Animated.Value(0.96)).current;
  const closingRef = useRef(false);

  useEffect(() => {
    Animated.timing(backdropOpacity, {
      toValue: 1,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [backdropOpacity]);

  useEffect(() => {
    if (phase !== 'reading') return;
    sheetOpacity.setValue(0);
    sheetTranslateY.setValue(28);
    sheetScale.setValue(0.96);

    Animated.parallel([
      Animated.timing(sheetOpacity, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetScale, {
        toValue: 1,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [phase, sheetOpacity, sheetScale, sheetTranslateY]);

  const handleEnvelopeDone = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setPhase('reading');
  }, []);

  const handleRequestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    Animated.parallel([
      Animated.timing(sheetOpacity, {
        toValue: 0,
        duration: 170,
        easing: Easing.in(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 22,
        duration: 170,
        easing: Easing.in(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(() => {
      onClose();
    });
  }, [backdropOpacity, onClose, sheetOpacity, sheetTranslateY]);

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
              colors={['#1E0436', '#0D0018']}
              style={[styles.modalContainer, { paddingBottom: insets.bottom + 20 }]}
            >
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderTopRow}>
                  <View style={styles.modalHeaderLeft}>
                    <Text style={styles.modalNum}>Letter #{letter.id}</Text>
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
                      buttonStyle={[styles.closeBtn, styles.readerBookmarkButton]}
                    />
                    <BookmarkButton
                      kind="letter"
                      id={letter.id}
                      title={letter.title}
                      iconSize={17}
                      buttonStyle={[styles.closeBtn, styles.readerBookmarkButton]}
                    />
                    <TouchableOpacity
                      onPress={handleRequestClose}
                      style={styles.closeBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Close letter"
                    >
                      <AppIcon name="x" size={22} color="#FF1493" />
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
                <View style={styles.modalIllustration}>
                  <AppIcon name="mail" size={28} color="#F4A8C3" />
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
    backgroundColor: 'rgba(6, 0, 18, 0.9)',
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
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: 'rgba(255, 165, 215, 0.24)',
  },
  modalHeader: {
    gap: 10,
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,20,147,0.15)',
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
    color: '#FF1493',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  modalTitle: {
    color: '#FFD700',
    fontSize: 20,
    fontWeight: '800',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,20,147,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readerBookmarkButton: {
    backgroundColor: 'rgba(255,20,147,0.12)',
  },
  modalScroll: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 24,
  },
  modalIllustration: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,20,147,0.12)',
    marginTop: 20,
    marginBottom: 16,
  },
  modalContent: {
    color: '#FFE0EE',
    fontSize: 15,
    lineHeight: 26,
  },
  modalSpacer: {
    height: 10,
  },
  modalFooter: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  modalFooterText: {
    color: '#FF69B4',
    fontSize: 16,
    fontWeight: '600',
  },
});
