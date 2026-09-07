import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const { width } = Dimensions.get('window');
const ENVELOPE_WIDTH = Math.min(width - 72, 286);
// The body is a complete rectangle. The flap sits on top of it rather than
// extending the envelope's height, which keeps the envelope visually connected.
const ENVELOPE_HEIGHT = Math.round(ENVELOPE_WIDTH * 0.66);
const FLAP_HEIGHT = Math.round(ENVELOPE_WIDTH * 0.4);
const PAPER_WIDTH = ENVELOPE_WIDTH - 28;
const PAPER_HEIGHT = ENVELOPE_HEIGHT - 12;

type Props = {
  title: string;
  letterNum: number;
  isSurprise?: boolean;
  onDone: () => void;
};

type ParticleProps = {
  left: number;
  delay: number;
  symbol: string;
};

function HeartParticle({ left, delay, symbol }: ParticleProps) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(progress, {
        toValue: 1,
        duration: 850,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [delay, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -92],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, left < 0 ? left - 8 : left + 8, left],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.12, 0.72, 1],
    outputRange: [0, 1, 0.8, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.18, 1],
    outputRange: [0.5, 1, 0.72],
  });

  return (
    <Animated.Text
      pointerEvents="none"
      style={[
        styles.particle,
        {
          left,
          opacity,
          transform: [{ translateX }, { translateY }, { scale }],
        },
      ]}
    >
      {symbol}
    </Animated.Text>
  );
}

export default function EnvelopeOpening({
  title,
  letterNum,
  isSurprise = false,
  onDone,
}: Props) {
  const sceneOpacity = useRef(new Animated.Value(0)).current;
  const sceneScale = useRef(new Animated.Value(0.92)).current;
  const envelopeScale = useRef(new Animated.Value(0.9)).current;
  const envelopeY = useRef(new Animated.Value(18)).current;
  const surpriseOpacity = useRef(new Animated.Value(0)).current;
  const surpriseY = useRef(new Animated.Value(10)).current;
  const surpriseScale = useRef(new Animated.Value(0.92)).current;
  const sealScale = useRef(new Animated.Value(1)).current;
  const sealOpacity = useRef(new Animated.Value(1)).current;
  const sealGlow = useRef(new Animated.Value(0.4)).current;
  const flapProgress = useRef(new Animated.Value(0)).current;
  const paperProgress = useRef(new Animated.Value(0)).current;
  const paperOpacity = useRef(new Animated.Value(0)).current;
  const exitOpacity = useRef(new Animated.Value(1)).current;
  const exitScale = useRef(new Animated.Value(1)).current;

  const flapTranslateY = flapProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -FLAP_HEIGHT * 0.72],
  });
  const flapScaleY = flapProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.34],
  });
  const flapOpacity = flapProgress.interpolate({
    inputRange: [0, 0.6, 1],
    outputRange: [1, 0.9, 0],
  });
  const paperTranslateY = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -(PAPER_HEIGHT * 0.78)],
  });
  const glowScale = sealGlow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.45],
  });
  const glowOpacity = sealGlow.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0.12, 0.55, 0],
  });

  useEffect(() => {
    let cancelled = false;
    let particleTimer: ReturnType<typeof setTimeout> | undefined;

    const run = Animated.sequence([
      // Entrance: soft fade + spring-like scale.
      Animated.parallel([
        Animated.timing(sceneOpacity, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(sceneScale, {
          toValue: 1,
          friction: 8,
          tension: 70,
          useNativeDriver: true,
        }),
        Animated.spring(envelopeScale, {
          toValue: 1,
          friction: 7,
          tension: 65,
          useNativeDriver: true,
        }),
        Animated.timing(envelopeY, {
          toValue: 0,
          duration: 420,
          easing: Easing.out(Easing.back(1.3)),
          useNativeDriver: true,
        }),
        ...(isSurprise
          ? [
              Animated.sequence([
                Animated.delay(220),
                Animated.parallel([
                  Animated.timing(surpriseOpacity, {
                    toValue: 1,
                    duration: 260,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: true,
                  }),
                  Animated.spring(surpriseScale, {
                    toValue: 1,
                    friction: 7,
                    tension: 90,
                    useNativeDriver: true,
                  }),
                  Animated.timing(surpriseY, {
                    toValue: 0,
                    duration: 300,
                    easing: Easing.out(Easing.back(1.2)),
                    useNativeDriver: true,
                  }),
                ]),
              ]),
            ]
          : []),
      ]),
      Animated.delay(260),

      // Seal: glow, pulse, then break.
      Animated.parallel([
        Animated.sequence([
          Animated.timing(sealGlow, { toValue: 1, duration: 160, useNativeDriver: true }),
          Animated.timing(sealGlow, { toValue: 0, duration: 440, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(sealScale, { toValue: 1.22, duration: 130, useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 0.86, duration: 90, useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 1.08, duration: 80, useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 1, duration: 70, useNativeDriver: true }),
        ]),
      ]),

      // Flap lifts while paper begins to show.
      Animated.parallel([
        Animated.timing(sealOpacity, {
          toValue: 0,
          duration: 230,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(flapProgress, {
          toValue: 1,
          duration: 620,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(180),
          Animated.parallel([
            Animated.timing(paperOpacity, {
              toValue: 1,
              duration: 260,
              useNativeDriver: true,
            }),
            Animated.timing(paperProgress, {
              toValue: 1,
              duration: 720,
              easing: Easing.out(Easing.back(1.08)),
              useNativeDriver: true,
            }),
          ]),
        ]),
      ]),
      Animated.delay(550),

      // Elegant handoff to the actual letter.
      Animated.parallel([
        Animated.timing(exitOpacity, {
          toValue: 0,
          duration: 300,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(exitScale, {
          toValue: 0.94,
          duration: 300,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    ]);

    particleTimer = setTimeout(() => {
      // Particles are always mounted below; this timer only keeps the timing
      // aligned with the seal break without changing layout during the run.
    }, 860);

    run.start(({ finished }) => {
      if (finished && !cancelled) onDone();
    });

    return () => {
      cancelled = true;
      if (particleTimer) clearTimeout(particleTimer);
      run.stop();
    };
  }, [
    envelopeScale,
    envelopeY,
    exitOpacity,
    exitScale,
    flapProgress,
    onDone,
    paperOpacity,
    paperProgress,
    sceneOpacity,
    sceneScale,
    sealGlow,
    sealOpacity,
    sealScale,
    surpriseOpacity,
    surpriseScale,
    surpriseY,
  ]);

  return (
    <Animated.View
      style={[
        styles.scene,
        {
          opacity: Animated.multiply(sceneOpacity, exitOpacity),
          transform: [{ scale: Animated.multiply(sceneScale, exitScale) }],
        },
      ]}
    >
      <Animated.View
        style={[
          styles.envelopeStage,
          {
            transform: [{ translateY: envelopeY }, { scale: envelopeScale }],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.paper,
            {
              opacity: paperOpacity,
              transform: [{ translateY: paperTranslateY }],
            },
          ]}
        >
          <View style={styles.paperInner}>
            <Text style={styles.paperGreeting}>Dear Arya,</Text>
            <View style={styles.paperRule} />
            <View style={[styles.paperRule, { width: '78%' }]} />
            <View style={[styles.paperRule, { width: '90%' }]} />
            <View style={[styles.paperRule, { width: '66%' }]} />
            <View style={[styles.paperRule, { width: '82%' }]} />
            <Text style={styles.paperHeart}>💕</Text>
          </View>
        </Animated.View>

        <LinearGradient
          colors={['#4A075F', '#250035']}
          style={styles.envelopeBody}
        >
          <View style={styles.foldLeft} />
          <View style={styles.foldRight} />

          <View style={styles.particles} pointerEvents="none">
            <HeartParticle left={-52} delay={0} symbol="❤️" />
            <HeartParticle left={-26} delay={70} symbol="💕" />
            <HeartParticle left={0} delay={140} symbol="✨" />
            <HeartParticle left={26} delay={210} symbol="💖" />
            <HeartParticle left={52} delay={280} symbol="🌸" />
          </View>
        </LinearGradient>

        <Animated.View
          style={[
            styles.flap,
            {
              opacity: flapOpacity,
              transform: [{ translateY: flapTranslateY }, { scaleY: flapScaleY }],
            },
          ]}
        >
          <View style={styles.flapTriangle} />
        </Animated.View>

        {/* Keep the round seal in front of the letter and flap. */}
        <Animated.View
          style={[
            styles.sealGlow,
            { opacity: glowOpacity, transform: [{ scale: glowScale }] },
          ]}
        />
        <Animated.View
          style={[
            styles.seal,
            { opacity: sealOpacity, transform: [{ scale: sealScale }] },
          ]}
        >
          <Text style={styles.sealText}>💌</Text>
        </Animated.View>
      </Animated.View>

      <Animated.View style={styles.caption}>
        {isSurprise && (
          <Animated.View
            style={[
              styles.surpriseBadge,
              {
                opacity: surpriseOpacity,
                transform: [{ translateY: surpriseY }, { scale: surpriseScale }],
              },
            ]}
          >
            <Text style={styles.surpriseBadgeText}>✨ A SURPRISE FOR ARYA ✨</Text>
          </Animated.View>
        )}
        <Text style={styles.captionNumber}>LETTER #{letterNum}</Text>
        <Text style={styles.captionTitle} numberOfLines={2}>{title}</Text>
        <Text style={styles.captionHint}>A little love, sealed just for you</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scene: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  envelopeStage: {
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
  },
  paper: {
    position: 'absolute',
    zIndex: 1,
    left: 14,
    bottom: 10,
    width: PAPER_WIDTH,
    height: PAPER_HEIGHT,
    borderRadius: 7,
    backgroundColor: '#FFF9EF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.32,
    shadowRadius: 9,
    elevation: 7,
  },
  paperInner: {
    padding: 16,
    gap: 10,
  },
  paperGreeting: {
    color: '#9A6B20',
    fontSize: 14,
    fontStyle: 'italic',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    marginBottom: 5,
  },
  paperRule: {
    width: '92%',
    height: 7,
    borderRadius: 4,
    backgroundColor: '#E8D38E',
  },
  paperHeart: {
    marginTop: 5,
    fontSize: 22,
    textAlign: 'center',
  },
  envelopeBody: {
    position: 'absolute',
    zIndex: 2,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 20, 147, 0.6)',
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    overflow: 'visible',
    alignItems: 'center',
    justifyContent: 'center',
  },
  foldLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH / 2,
    height: 1,
    backgroundColor: 'rgba(255, 115, 204, 0.38)',
    transform: [{ rotate: '30deg' }, { translateY: 26 }],
  },
  foldRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: ENVELOPE_WIDTH / 2,
    height: 1,
    backgroundColor: 'rgba(255, 115, 204, 0.38)',
    transform: [{ rotate: '-30deg' }, { translateY: 26 }],
  },
  sealGlow: {
    position: 'absolute',
    zIndex: 6,
    left: ENVELOPE_WIDTH / 2 - 44,
    top: ENVELOPE_HEIGHT / 2 - 44,
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#FF1493',
  },
  seal: {
    position: 'absolute',
    zIndex: 7,
    left: ENVELOPE_WIDTH / 2 - 34,
    top: ENVELOPE_HEIGHT / 2 - 34,
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#190025',
    borderWidth: 2,
    borderColor: '#FF4EB2',
    shadowColor: '#FF1493',
    shadowOpacity: 0.8,
    shadowRadius: 11,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  sealText: {
    fontSize: 30,
  },
  particles: {
    position: 'absolute',
    zIndex: 8,
    top: ENVELOPE_HEIGHT / 2 - 8,
    left: ENVELOPE_WIDTH / 2,
    width: 1,
    height: 1,
  },
  particle: {
    position: 'absolute',
    top: 0,
    fontSize: 18,
  },
  flap: {
    position: 'absolute',
    zIndex: 5,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: FLAP_HEIGHT,
    alignItems: 'center',
  },
  flapTriangle: {
    width: 0,
    height: 0,
    borderLeftWidth: ENVELOPE_WIDTH / 2,
    borderRightWidth: ENVELOPE_WIDTH / 2,
    borderTopWidth: FLAP_HEIGHT,
    borderStyle: 'solid',
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#681078',
  },
  caption: {
    alignItems: 'center',
    marginTop: 28,
    paddingHorizontal: 30,
  },
  surpriseBadge: {
    marginBottom: 9,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 20, 147, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255, 105, 180, 0.65)',
  },
  surpriseBadgeText: {
    color: '#FFD7EA',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  captionNumber: {
    color: '#FF56B7',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.7,
  },
  captionTitle: {
    marginTop: 5,
    color: '#FFD700',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  captionHint: {
    marginTop: 6,
    color: 'rgba(255, 205, 230, 0.7)',
    fontSize: 12,
    fontStyle: 'italic',
  },
});