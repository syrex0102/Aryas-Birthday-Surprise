import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, StyleSheet, Text, View } from 'react-native';

const { width, height } = Dimensions.get('window');

interface Heart {
  id: number;
  x: number;
  size: number;
  emoji: string;
  delay: number;
}

const heartEmojis = ['❤️', '💕', '💖', '💗', '💓', '💞', '🌹', '✨'];

function SingleHeart({ heart }: { heart: Heart }) {
  const translateY = useRef(new Animated.Value(height + 50)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.5)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const startAnimation = () => {
      translateY.setValue(height + 50);
      opacity.setValue(0);
      scale.setValue(0.5);
      rotate.setValue(0);

      Animated.sequence([
        Animated.delay(heart.delay),
        Animated.parallel([
          Animated.timing(translateY, {
            toValue: -100,
            duration: 6000 + Math.random() * 3000,
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.timing(opacity, { toValue: 1, duration: 500, useNativeDriver: true }),
            Animated.delay(4000 + Math.random() * 2000),
            Animated.timing(opacity, { toValue: 0, duration: 1000, useNativeDriver: true }),
          ]),
          Animated.timing(scale, {
            toValue: 1 + Math.random() * 0.5,
            duration: 6000 + Math.random() * 3000,
            useNativeDriver: true,
          }),
          Animated.timing(rotate, {
            toValue: Math.random() > 0.5 ? 1 : -1,
            duration: 6000 + Math.random() * 3000,
            useNativeDriver: true,
          }),
        ]),
      ]).start(() => {
        startAnimation();
      });
    };

    startAnimation();
  }, []);

  const rotateInterpolate = rotate.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-20deg', '20deg'],
  });

  return (
    <Animated.View
      style={[
        styles.heart,
        {
          left: heart.x,
          transform: [
            { translateY },
            { scale },
            { rotate: rotateInterpolate },
          ],
          opacity,
        },
      ]}
    >
      <Text style={{ fontSize: heart.size }}>{heart.emoji}</Text>
    </Animated.View>
  );
}

export default function FloatingHearts({ count = 12 }: { count?: number }) {
  const hearts: Heart[] = Array.from({ length: count }, (_, i) => ({
    id: i,
    x: Math.random() * (width - 40),
    size: 16 + Math.random() * 20,
    emoji: heartEmojis[Math.floor(Math.random() * heartEmojis.length)],
    delay: Math.random() * 5000,
  }));

  return (
    <View style={styles.container} pointerEvents="none">
      {hearts.map((heart) => (
        <SingleHeart key={heart.id} heart={heart} />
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
