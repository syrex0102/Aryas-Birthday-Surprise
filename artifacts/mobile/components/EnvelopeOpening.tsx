import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Pressable,
  useWindowDimensions,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AppIcon from '@/components/AppIcon';
import Svg, { Path } from 'react-native-svg';

const { width } = Dimensions.get('window');
const ENVELOPE_WIDTH = Math.max(0, Math.min(width - 40, 286));
const USE_NATIVE_DRIVER = Platform.OS !== 'web';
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
  icon: 'heart' | 'star';
};

function HeartParticle({ left, delay, icon }: ParticleProps) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(progress, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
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
    <Animated.View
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
      <AppIcon name={icon} size={18} color={icon === 'star' ? '#FFD77A' : '#FF78B8'} />
    </Animated.View>
  );
}

export default function EnvelopeOpening({
  title,
  letterNum,
  isSurprise = false,
  onDone,
}: Props) {
  const { width: viewportWidth } = useWindowDimensions();
  const responsiveScale = Math.max(0.5, Math.min(1, (viewportWidth - 40) / Math.max(1, ENVELOPE_WIDTH)));
  const sceneOpacity = useRef(new Animated.Value(0)).current;
  const sceneScale = useRef(new Animated.Value(0.94)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const calledDoneRef = useRef(false);
  const envelopeScale = useRef(new Animated.Value(0.93)).current;
  const envelopeY = useRef(new Animated.Value(14)).current;
  const surpriseOpacity = useRef(new Animated.Value(0)).current;
  const surpriseY = useRef(new Animated.Value(8)).current;
  const surpriseScale = useRef(new Animated.Value(0.94)).current;
  const sealScale = useRef(new Animated.Value(1)).current;
  const sealOpacity = useRef(new Animated.Value(1)).current;
  const sealGlow = useRef(new Animated.Value(0.4)).current;
  const flapProgress = useRef(new Animated.Value(0)).current;
  const paperProgress = useRef(new Animated.Value(0)).current;
  const paperOpacity = useRef(new Animated.Value(0)).current;
  const exitOpacity = useRef(new Animated.Value(1)).current;
  const exitScale = useRef(new Animated.Value(1)).current;

  const completeOnce = useCallback(() => {
    if (calledDoneRef.current) return;
    calledDoneRef.current = true;
    onDoneRef.current();
  }, []);

  const flapTranslateY = flapProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -FLAP_HEIGHT * 0.08],
  });
  const flapRotateX = flapProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-178deg'],
  });
  const flapOpacity = flapProgress.interpolate({
    inputRange: [0, 0.72, 1],
    outputRange: [1, 0.88, 0.14],
  });
  const paperTranslateY = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -(PAPER_HEIGHT * 0.84)],
  });
  const paperScale = paperProgress.interpolate({
    inputRange: [0, 0.68, 1],
    outputRange: [0.94, 1.025, 1],
  });
  const paperUnfold = paperProgress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0.82, 1.035, 1],
  });
  const paperRotate = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['1.2deg', '0deg'],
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

    const run = Animated.sequence([
      // Crisp, swift entrance
      Animated.parallel([
        Animated.timing(sceneOpacity, {
          toValue: 1,
          duration: 140,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(sceneScale, {
          toValue: 1,
          duration: 160,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeScale, {
          toValue: 1,
          duration: 170,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeY, {
          toValue: 0,
          duration: 170,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        ...(isSurprise
          ? [
              Animated.sequence([
                Animated.delay(45),
                Animated.parallel([
                  Animated.timing(surpriseOpacity, {
                    toValue: 1,
                    duration: 140,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                  Animated.timing(surpriseScale, {
                    toValue: 1,
                    duration: 160,
                    easing: Easing.out(Easing.back(1.2)),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                  Animated.timing(surpriseY, {
                    toValue: 0,
                    duration: 150,
                    easing: Easing.out(Easing.back(1.2)),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                ]),
              ]),
            ]
          : []),
      ]),
      Animated.delay(40),

      // Seal quick glow & break
      Animated.parallel([
        Animated.sequence([
          Animated.timing(sealGlow, { toValue: 1, duration: 85, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sealGlow, { toValue: 0, duration: 115, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.sequence([
          Animated.timing(sealScale, { toValue: 1.2, duration: 75, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(sealScale, { toValue: 0.9, duration: 75, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
      ]),

      // Flap lifts & letter card rises smoothly together
      Animated.parallel([
        Animated.timing(sealOpacity, {
          toValue: 0,
          duration: 110,
          easing: Easing.in(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(flapProgress, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.delay(45),
          Animated.parallel([
            Animated.timing(paperOpacity, {
              toValue: 1,
              duration: 170,
              easing: Easing.out(Easing.quad),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(paperProgress, {
              toValue: 1,
              duration: 220,
              easing: Easing.out(Easing.back(1.1)),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
      ]),
      Animated.delay(130),

      // Snappy handoff to letter content
      Animated.parallel([
        Animated.timing(exitOpacity, {
          toValue: 0,
          duration: 120,
          easing: Easing.in(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(exitScale, {
          toValue: 0.98,
          duration: 120,
          easing: Easing.in(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    ]);

    run.start(({ finished }) => {
      if (finished && !cancelled) completeOnce();
    });

    return () => {
      cancelled = true;
      run.stop();
    };
  }, [
    completeOnce,
    envelopeScale,
    envelopeY,
    exitOpacity,
    exitScale,
    flapProgress,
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
    isSurprise,
  ]);

  return (
    <Pressable
      onPress={completeOnce}
      style={styles.scenePressable}
      accessibilityRole="button"
      accessibilityLabel="Open letter now"
    >
      <Animated.View
        style={[
          styles.scene,
          {
            opacity: Animated.multiply(sceneOpacity, exitOpacity),
            transform: [{ scale: Animated.multiply(Animated.multiply(sceneScale, exitScale), responsiveScale) }],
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
              transform: [
                { translateY: paperTranslateY },
                { scaleX: paperUnfold },
                { scale: paperScale },
                { rotate: paperRotate },
              ],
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
            <View style={styles.paperHeart}>
              <AppIcon name="heart" size={19} color="#E63E8B" />
            </View>
          </View>
        </Animated.View>

        <LinearGradient
          colors={['#572342', '#24142C']}
          style={styles.envelopeBody}
        >
          <Svg
            pointerEvents="none"
            width={ENVELOPE_WIDTH}
            height={ENVELOPE_HEIGHT}
            style={styles.envelopeSeams}
            viewBox={`0 0 ${ENVELOPE_WIDTH} ${ENVELOPE_HEIGHT}`}
          >
            <Path
              d={`M 0 ${ENVELOPE_HEIGHT * 0.38} L ${ENVELOPE_WIDTH / 2} ${
                ENVELOPE_HEIGHT
              } L ${ENVELOPE_WIDTH} ${ENVELOPE_HEIGHT * 0.38}`}
              fill="rgba(238, 190, 128, 0.1)"
              stroke="rgba(238, 190, 128, 0.72)"
              strokeWidth={2}
              strokeLinejoin="round"
            />
            <Path
              d={`M 0 0 L ${ENVELOPE_WIDTH / 2} ${
                ENVELOPE_HEIGHT * 0.62
              } L ${ENVELOPE_WIDTH} 0`}
              fill="none"
              stroke="rgba(255, 224, 185, 0.58)"
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          </Svg>

          <View style={styles.particles} pointerEvents="none">
            <HeartParticle left={-52} delay={220} icon="heart" />
            <HeartParticle left={-26} delay={250} icon="heart" />
            <HeartParticle left={0} delay={280} icon="star" />
            <HeartParticle left={26} delay={310} icon="heart" />
            <HeartParticle left={52} delay={340} icon="star" />
          </View>
        </LinearGradient>

        <Animated.View
          style={[
            styles.flap,
            {
              opacity: flapOpacity,
              transform: [
                { perspective: 900 },
                { translateY: FLAP_HEIGHT / 2 },
                { rotateX: flapRotateX },
                { translateY: -FLAP_HEIGHT / 2 },
                { translateY: flapTranslateY },
              ],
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
          <AppIcon name="heart" size={26} color="#FFF2FA" />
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
            <View style={styles.surpriseBadgeContent}>
              <AppIcon name="star" size={12} color="#FFD77A" />
              <Text style={styles.surpriseBadgeText}>A SURPRISE FOR ARYA</Text>
              <AppIcon name="star" size={12} color="#FFD77A" />
            </View>
          </Animated.View>
        )}
        <Text style={styles.captionNumber}>LETTER #{letterNum}</Text>
        <Text style={styles.captionTitle} numberOfLines={2}>{title}</Text>
        <Text style={styles.captionHint}>Tap anywhere to open right away</Text>
      </Animated.View>
    </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scenePressable: {
    flex: 1,
  },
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
    alignItems: 'center',
  },
  envelopeBody: {
    position: 'absolute',
    zIndex: 2,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
    borderWidth: 1.5,
    borderColor: 'rgba(238, 190, 128, 0.82)',
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    overflow: 'visible',
  },
  envelopeSeams: {
    position: 'absolute',
    left: 0,
    top: 0,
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
    backgroundColor: '#A64D6D',
    borderWidth: 2,
    borderColor: '#F2D194',
    shadowColor: '#FF1493',
    shadowOpacity: 0.8,
    shadowRadius: 11,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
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
  },
  flap: {
    position: 'absolute',
    zIndex: 5,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: FLAP_HEIGHT,
    alignItems: 'center',
    backfaceVisibility: 'hidden',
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
    borderTopColor: '#75405A',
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
  surpriseBadgeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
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
