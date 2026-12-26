import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';

const USE_NATIVE = Platform.OS !== 'web';

interface Heart {
  id: number;
  x: number;
  size: number;
  emoji: string;
  delay: number;
  duration: number;
  hold: number;
  scaleTo: number;
  spin: number;
}

const heartEmojis = ['❤️', '💕', '💖', '💗', '💓', '💞', '🌹'];

function SingleHeart({
  heart,
  viewportHeight,
  active,
}: {
  heart: Heart;
  viewportHeight: number;
  active: boolean;
}) {
  const { animationDurationScale, heartDelayScale } = useAdaptivePerformance();
  const translateY = useRef(new Animated.Value(viewportHeight + 50)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.5)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      opacity.setValue(0);
      return;
    }

    let cancelled = false;
    let current: Animated.CompositeAnimation | null = null;

    const startAnimation = (delay: number) => {
      if (cancelled) return;
      const duration = heart.duration * animationDurationScale;
      translateY.setValue(viewportHeight + 50);
      opacity.setValue(0);
      scale.setValue(0.5);
      rotate.setValue(0);

      current = Animated.sequence([
        Animated.delay(delay),
          Animated.parallel([
            Animated.timing(translateY, { toValue: -100, duration, useNativeDriver: USE_NATIVE }),
            Animated.sequence([
              Animated.timing(opacity, { toValue: 0.58, duration: 500 * animationDurationScale, useNativeDriver: USE_NATIVE }),
              Animated.delay(heart.hold * animationDurationScale),
              Animated.timing(opacity, { toValue: 0, duration: 1000 * animationDurationScale, useNativeDriver: USE_NATIVE }),
            ]),
          Animated.timing(scale, { toValue: heart.scaleTo, duration, useNativeDriver: USE_NATIVE }),
          Animated.timing(rotate, { toValue: heart.spin, duration, useNativeDriver: USE_NATIVE }),
        ]),
      ]);
      current.start(({ finished }) => {
        if (finished) startAnimation(0);
      });
    };

    startAnimation(Math.round(heart.delay * heartDelayScale));
    return () => {
      cancelled = true;
      current?.stop();
    };
  }, [active, heart, viewportHeight, translateY, opacity, scale, rotate, animationDurationScale, heartDelayScale]);

  const rotateInterpolate = rotate.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-20deg', '20deg'],
  });

  return (
    <Animated.View
      renderToHardwareTextureAndroid={USE_NATIVE}
      shouldRasterizeIOS
      style={[
        styles.heart,
        {
          left: heart.x,
          transform: [{ translateY }, { scale }, { rotate: rotateInterpolate }],
          opacity,
        },
      ]}
    >
      <Text style={{ fontSize: heart.size }}>{heart.emoji}</Text>
    </Animated.View>
  );
}

export default function FloatingHearts({
  count = 12,
  active = true,
}: {
  count?: number;
  active?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const { tier } = useAdaptivePerformance();
  const effectiveCount = tier === 'low' ? Math.min(count, 4) : count;
  const hearts = useMemo<Heart[]>(
    () =>
      Array.from({ length: effectiveCount }, (_, i) => ({
        id: i,
        x: Math.random() * (Math.max(width, 320) - 40),
        size: 16 + Math.random() * 20,
        emoji: heartEmojis[Math.floor(Math.random() * heartEmojis.length)],
        delay: Math.random() * 5000,
        duration: 6000 + Math.random() * 3000,
        hold: 4000 + Math.random() * 2000,
        scaleTo: 1 + Math.random() * 0.5,
        spin: Math.random() > 0.5 ? 1 : -1,
      })),
    [effectiveCount, width],
  );

  return (
    <View style={styles.container} pointerEvents="none">
      {hearts.map((heart) => (
        <SingleHeart key={heart.id} heart={heart} viewportHeight={height} active={active} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  heart: {
    position: 'absolute',
  },
});
