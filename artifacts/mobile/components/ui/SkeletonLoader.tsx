import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from '@/hooks/useReducedMotion';

interface SkeletonCardProps {
  height?: number;
  borderRadius?: number;
  light?: boolean;
  style?: ViewStyle;
}

/**
 * Shimmering skeleton card used strictly while real local/encrypted data loads.
 * Never fakes fixed timer progress; renders subtle breathing pulse on Android/iOS.
 */
export function SkeletonBox({
  height = 88,
  borderRadius = 18,
  light = false,
  style,
}: SkeletonCardProps) {
  const reduceMotion = useReducedMotion();
  const pulse = useRef(new Animated.Value(0.38)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.45);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.78,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0.36,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return (
    <Animated.View
      style={[
        {
          height,
          borderRadius,
          backgroundColor: light ? 'rgba(92, 64, 34, 0.12)' : 'rgba(255, 255, 255, 0.08)',
          borderWidth: 1,
          borderColor: light ? 'rgba(92, 64, 34, 0.14)' : 'rgba(255, 255, 255, 0.10)',
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

export function SkeletonList({
  count = 4,
  itemHeight = 98,
  light = false,
}: {
  count?: number;
  itemHeight?: number;
  light?: boolean;
}) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, idx) => (
        <SkeletonBox key={`sk-${idx}`} height={itemHeight} light={light} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 12,
  },
});
