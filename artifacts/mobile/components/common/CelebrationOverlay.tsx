import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  subscribeCelebrations,
  type CelebrationEventPayload,
} from '@/services/features/celebrationBus';
import { isGameSfxMuted, playGameSfx } from '@/services/games/gameSfx';

/**
 * Restrained, non-blocking top celebration toast + subtle star burst.
 * pointerEvents="none" guarantees touches pass straight through to buttons/boards.
 */
export default function CelebrationOverlay() {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState<CelebrationEventPayload | null>(null);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return subscribeCelebrations((ev) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setActive(ev);
      if (!isGameSfxMuted()) {
        playGameSfx('victory', 0.45, 25);
        if (Platform.OS !== 'web') {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        }
      }
      if (reduceMotion) {
        slideAnim.setValue(1);
      } else {
        slideAnim.setValue(0);
        Animated.timing(slideAnim, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      }
      timerRef.current = setTimeout(() => {
        if (reduceMotion) {
          setActive(null);
        } else {
          Animated.timing(slideAnim, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }).start(() => setActive(null));
        }
      }, 2800);
    });
  }, [reduceMotion, slideAnim]);

  if (!active) return null;

  const translateY = slideAnim.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] });

  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { top: Math.max(insets.top, 12) + 8 }]}
    >
      <Animated.View
        style={[
          styles.banner,
          { borderColor: active.accent ?? '#F5D28A' },
          { opacity: slideAnim, transform: [{ translateY }] },
        ]}
      >
        <View style={[styles.iconCircle, { backgroundColor: `${active.accent ?? '#F5D28A'}26` }]}>
          <Ionicons name="sparkles" size={18} color={active.accent ?? '#F5D28A'} />
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.title}>{active.title}</Text>
          {active.subtitle ? (
            <Text numberOfLines={1} style={styles.sub}>{active.subtitle}</Text>
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  banner: {
    width: '100%',
    maxWidth: 380,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(22, 6, 36, 0.94)',
    borderWidth: 1.5,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: '#FFF7ED', fontSize: 13.5, fontWeight: '900' },
  sub: { color: '#E9D5FF', fontSize: 11.5, marginTop: 1 },
});
