import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';

const { width } = Dimensions.get('window');
const CAKE_SIZE = Math.min(width * 0.7, 280);

interface Sparkle {
  id: number;
  x: Animated.Value;
  y: Animated.Value;
  opacity: Animated.Value;
  scale: Animated.Value;
  emoji: string;
}

const confettiEmojis = ['🎉', '✨', '🎊', '⭐', '💫', '🌟', '❤️', '🎈', '🌹', '💕'];

export default function CakeAnimation() {
  const [cut, setCut] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  const [sparkles, setSparkles] = useState<Sparkle[]>([]);
  const knifeY = useRef(new Animated.Value(0)).current;
  const cakeScale = useRef(new Animated.Value(1)).current;
  const messageOpacity = useRef(new Animated.Value(0)).current;
  const knifeOpacity = useRef(new Animated.Value(1)).current;
  const candleFlicker1 = useRef(new Animated.Value(1)).current;
  const candleFlicker2 = useRef(new Animated.Value(1)).current;
  const candleFlicker3 = useRef(new Animated.Value(1)).current;
  const glowScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Candle flicker animations
    const flicker = (anim: Animated.Value, delay: number) => {
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, { toValue: 0.7, duration: 150 + Math.random() * 100, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 1, duration: 150 + Math.random() * 100, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 0.85, duration: 200, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 1, duration: 180, useNativeDriver: true }),
        ])
      ).start();
    };

    flicker(candleFlicker1, 0);
    flicker(candleFlicker2, 200);
    flicker(candleFlicker3, 400);

    // Glow pulse
    Animated.loop(
      Animated.sequence([
        Animated.timing(glowScale, { toValue: 1.15, duration: 1200, useNativeDriver: true }),
        Animated.timing(glowScale, { toValue: 1, duration: 1200, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  const createSparkles = useCallback(() => {
    const newSparkles: Sparkle[] = Array.from({ length: 30 }, (_, i) => {
      const angle = (i / 30) * Math.PI * 2;
      const distance = 80 + Math.random() * 120;
      const targetX = Math.cos(angle) * distance;
      const targetY = Math.sin(angle) * distance - Math.random() * 80;
      return {
        id: i,
        x: new Animated.Value(0),
        y: new Animated.Value(0),
        opacity: new Animated.Value(1),
        scale: new Animated.Value(0),
        emoji: confettiEmojis[Math.floor(Math.random() * confettiEmojis.length)],
      };
    });

    setSparkles(newSparkles);

    newSparkles.forEach((sparkle, i) => {
      const angle = (i / newSparkles.length) * Math.PI * 2;
      const distance = 80 + Math.random() * 130;
      const tx = Math.cos(angle) * distance;
      const ty = Math.sin(angle) * distance - Math.random() * 100;

      Animated.parallel([
        Animated.timing(sparkle.x, { toValue: tx, duration: 1200 + Math.random() * 500, useNativeDriver: true }),
        Animated.timing(sparkle.y, { toValue: ty, duration: 1200 + Math.random() * 500, useNativeDriver: true }),
        Animated.sequence([
          Animated.timing(sparkle.scale, { toValue: 1 + Math.random(), duration: 400, useNativeDriver: true }),
          Animated.timing(sparkle.opacity, { toValue: 0, duration: 800 + Math.random() * 400, useNativeDriver: true }),
        ]),
      ]).start();
    });

    setTimeout(() => setSparkles([]), 2500);
  }, []);

  const handleCut = useCallback(() => {
    if (cut) return;
    setCut(true);

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    // Knife slices down
    Animated.sequence([
      Animated.timing(knifeY, { toValue: 60, duration: 300, useNativeDriver: true }),
      Animated.timing(knifeY, { toValue: 0, duration: 200, useNativeDriver: true }),
      Animated.timing(knifeOpacity, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();

    // Cake bounce
    Animated.sequence([
      Animated.timing(cakeScale, { toValue: 0.92, duration: 200, useNativeDriver: true }),
      Animated.spring(cakeScale, { toValue: 1.08, friction: 4, useNativeDriver: true }),
      Animated.spring(cakeScale, { toValue: 1, friction: 6, useNativeDriver: true }),
    ]).start();

    createSparkles();

    setTimeout(() => {
      setShowMessage(true);
      Animated.timing(messageOpacity, { toValue: 1, duration: 600, useNativeDriver: true }).start();
    }, 600);
  }, [cut, createSparkles]);

  return (
    <View style={styles.container}>
      {/* Glow behind cake */}
      <Animated.View style={[styles.glow, { transform: [{ scale: glowScale }] }]} />

      {/* Sparkle confetti */}
      {sparkles.map((sparkle) => (
        <Animated.View
          key={sparkle.id}
          style={[
            styles.sparkle,
            {
              opacity: sparkle.opacity,
              transform: [
                { translateX: sparkle.x },
                { translateY: sparkle.y },
                { scale: sparkle.scale },
              ],
            },
          ]}
        >
          <Text style={styles.sparkleText}>{sparkle.emoji}</Text>
        </Animated.View>
      ))}

      {/* Cake */}
      <Animated.View style={[styles.cakeContainer, { transform: [{ scale: cakeScale }] }]}>
        {/* Candles */}
        <View style={styles.candlesRow}>
          {[candleFlicker1, candleFlicker2, candleFlicker3].map((flicker, i) => (
            <View key={i} style={styles.candleWrapper}>
              <Animated.Text style={[styles.flame, { opacity: flicker, transform: [{ scale: flicker }] }]}>🔥</Animated.Text>
              <View style={styles.candle} />
            </View>
          ))}
        </View>

        {/* Cake body */}
        <View style={styles.cakeTop}>
          <Text style={styles.cakeTopText}>🌹 Happy Birthday 🌹</Text>
        </View>
        <View style={styles.cakeMiddle}>
          <Text style={styles.cakeDecor}>✨ Arya ✨</Text>
        </View>
        <View style={styles.cakeBottom}>
          <Text style={styles.cakeBottomText}>💕 With Love 💕</Text>
        </View>
      </Animated.View>

      {/* Knife */}
      {!cut && (
        <Animated.View style={[styles.knifeWrapper, { transform: [{ translateY: knifeY }], opacity: knifeOpacity }]}>
          <Text style={styles.knifeEmoji}>🔪</Text>
        </Animated.View>
      )}

      {/* Cut button */}
      {!cut && (
        <TouchableOpacity style={styles.cutButton} onPress={handleCut} activeOpacity={0.85}>
          <Text style={styles.cutButtonText}>🎂 Cut the Cake!</Text>
        </TouchableOpacity>
      )}

      {/* Message after cutting */}
      {showMessage && (
        <Animated.View style={[styles.messageBox, { opacity: messageOpacity }]}>
          <Text style={styles.messageText}>🎉 Happy Birthday Arya! 🎉</Text>
          <Text style={styles.messageSubText}>Wishing you a lifetime of happiness & love 💕</Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
  },
  glow: {
    position: 'absolute',
    width: CAKE_SIZE * 1.3,
    height: CAKE_SIZE * 1.3,
    borderRadius: CAKE_SIZE,
    backgroundColor: 'rgba(255, 20, 147, 0.12)',
  },
  sparkle: {
    position: 'absolute',
    zIndex: 10,
  },
  sparkleText: {
    fontSize: 22,
  },
  candlesRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 40,
    marginBottom: 4,
  },
  candleWrapper: {
    alignItems: 'center',
  },
  flame: {
    fontSize: 18,
  },
  candle: {
    width: 10,
    height: 22,
    backgroundColor: '#FFD700',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#FFA500',
  },
  cakeContainer: {
    width: CAKE_SIZE,
    shadowColor: '#FF1493',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 12,
  },
  cakeTop: {
    backgroundColor: '#FF69B4',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FF1493',
  },
  cakeTopText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  cakeMiddle: {
    backgroundColor: '#FF1493',
    paddingVertical: 22,
    alignItems: 'center',
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: '#CC0066',
  },
  cakeDecor: {
    color: '#FFD700',
    fontWeight: '800',
    fontSize: 22,
    letterSpacing: 2,
  },
  cakeBottom: {
    backgroundColor: '#C2185B',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#880E4F',
  },
  cakeBottomText: {
    color: '#FFE8F0',
    fontWeight: '600',
    fontSize: 13,
  },
  knifeWrapper: {
    marginTop: 12,
  },
  knifeEmoji: {
    fontSize: 40,
    transform: [{ rotate: '90deg' }],
  },
  cutButton: {
    marginTop: 20,
    backgroundColor: '#FF1493',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 30,
    shadowColor: '#FF1493',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.6,
    shadowRadius: 12,
    elevation: 8,
  },
  cutButtonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 17,
    letterSpacing: 0.5,
  },
  messageBox: {
    marginTop: 20,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  messageText: {
    color: '#FFD700',
    fontWeight: '800',
    fontSize: 20,
    textAlign: 'center',
  },
  messageSubText: {
    color: '#FFB3D9',
    fontSize: 14,
    marginTop: 6,
    textAlign: 'center',
  },
});
