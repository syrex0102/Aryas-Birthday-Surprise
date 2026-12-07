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
        duration: 680,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [delay, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -118],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0, left < 0 ? left - 12 : left + 12, left * 1.1],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.16, 0.72, 1],
    outputRange: [0, 1, 0.85, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.25, 0.7, 1],
    outputRange: [0.4, 1.08, 0.95, 0.72],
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
  const sceneScale = useRef(new Animated.Value(0.9)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const calledDoneRef = useRef(false);
  const envelopeScale = useRef(new Animated.Value(0.88)).current;
  const envelopeY = useRef(new Animated.Value(22)).current;
  const envelopeTilt = useRef(new Animated.Value(0)).current;
  const envelopeHalo = useRef(new Animated.Value(0.15)).current;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const captionY = useRef(new Animated.Value(12)).current;
  const surpriseOpacity = useRef(new Animated.Value(0)).current;
  const surpriseY = useRef(new Animated.Value(10)).current;
  const surpriseScale = useRef(new Animated.Value(0.92)).current;
  const sealScale = useRef(new Animated.Value(1)).current;
  const sealOpacity = useRef(new Animated.Value(1)).current;
  const sealGlow = useRef(new Animated.Value(0.35)).current;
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

  const envelopeRotate = envelopeTilt.interpolate({
    inputRange: [0, 1],
    outputRange: ['-2.2deg', '0deg'],
  });
  // Use hinge-pinned scaleY across closed outer flap (0..0.5) and open inner flap (0.45..1)
  // so Android never suffers 3D rotateX backface clipping glitches mid-opening.
  const closedFlapScaleY = flapProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0, 0],
  });
  const closedFlapOpacity = flapProgress.interpolate({
    inputRange: [0, 0.44, 0.52, 1],
    outputRange: [1, 0.92, 0, 0],
  });
  const openFlapScaleY = flapProgress.interpolate({
    inputRange: [0, 0.46, 1],
    outputRange: [0, 0, 1],
  });
  const openFlapOpacity = flapProgress.interpolate({
    inputRange: [0, 0.44, 0.54, 1],
    outputRange: [0, 0, 1, 1],
  });
  const paperTranslateY = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -(PAPER_HEIGHT * 0.84)],
  });
  const paperScale = paperProgress.interpolate({
    inputRange: [0, 0.65, 1],
    outputRange: [0.92, 1.03, 1],
  });
  const paperUnfold = paperProgress.interpolate({
    inputRange: [0, 0.38, 1],
    outputRange: [0.84, 1.03, 1],
  });
  const paperRotate = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['1.6deg', '0deg'],
  });
  const glowScale = sealGlow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.86, 1.56],
  });
  const glowOpacity = sealGlow.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0.14, 0.62, 0],
  });

  useEffect(() => {
    let cancelled = false;

    const run = Animated.sequence([
      // 1. Silky romantic arrival (~320ms)
      Animated.parallel([
        Animated.timing(sceneOpacity, {
          toValue: 1,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(sceneScale, {
          toValue: 1,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeScale, {
          toValue: 1,
          duration: 320,
          easing: Easing.out(Easing.back(1.1)),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeY, {
          toValue: 0,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeTilt, {
          toValue: 1,
          duration: 340,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.delay(70),
          Animated.parallel([
            Animated.timing(captionOpacity, {
              toValue: 1,
              duration: 260,
              easing: Easing.out(Easing.quad),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(captionY, {
              toValue: 0,
              duration: 280,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
        ...(isSurprise
          ? [
              Animated.sequence([
                Animated.delay(95),
                Animated.parallel([
                  Animated.timing(surpriseOpacity, {
                    toValue: 1,
                    duration: 230,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                  Animated.timing(surpriseScale, {
                    toValue: 1,
                    duration: 260,
                    easing: Easing.out(Easing.back(1.25)),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                  Animated.timing(surpriseY, {
                    toValue: 0,
                    duration: 250,
                    easing: Easing.out(Easing.back(1.25)),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                ]),
              ]),
            ]
          : []),
      ]),
      Animated.delay(60),

      // 2. Warm double heartbeat pulse & glowing wax seal unlock (~440ms)
      Animated.parallel([
        Animated.sequence([
          Animated.timing(sealScale, {
            toValue: 1.24,
            duration: 130,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(sealScale, {
            toValue: 1.0,
            duration: 110,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(sealScale, {
            toValue: 1.18,
            duration: 100,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(sealScale, {
            toValue: 0.86,
            duration: 100,
            easing: Easing.in(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.sequence([
          Animated.timing(sealGlow, {
            toValue: 0.95,
            duration: 150,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(sealGlow, {
            toValue: 0.45,
            duration: 100,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(sealGlow, {
            toValue: 1,
            duration: 95,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(sealGlow, {
            toValue: 0,
            duration: 155,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.timing(envelopeHalo, {
          toValue: 0.65,
          duration: 360,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),

      // 3. Flap unfolds smoothly & rose-cream parchment glides out (~720ms)
      Animated.parallel([
        Animated.timing(sealOpacity, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(flapProgress, {
          toValue: 1,
          duration: 480,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeY, {
          toValue: 22,
          duration: 520,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeHalo, {
          toValue: 0.35,
          duration: 520,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.delay(150),
          Animated.parallel([
            Animated.timing(paperOpacity, {
              toValue: 1,
              duration: 280,
              easing: Easing.out(Easing.quad),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(paperProgress, {
              toValue: 1,
              duration: 560,
              easing: Easing.out(Easing.back(1.12)),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
      ]),
      Animated.delay(180),

      // 4. Graceful zoom-bloom handoff into full letter modal (~220ms)
      Animated.parallel([
        Animated.timing(exitOpacity, {
          toValue: 0,
          duration: 220,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(exitScale, {
          toValue: 1.045,
          duration: 220,
          easing: Easing.out(Easing.cubic),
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
    captionOpacity,
    captionY,
    completeOnce,
    envelopeHalo,
    envelopeScale,
    envelopeTilt,
    envelopeY,
    exitOpacity,
    exitScale,
    flapProgress,
    isSurprise,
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
            transform: [
              { translateY: envelopeY },
              { scale: envelopeScale },
              { rotate: envelopeRotate },
            ],
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.envelopeAmbientHalo,
            { opacity: envelopeHalo },
          ]}
        />
        {/* Inner opened top flap (behind rising letter paper) */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.openFlap,
            {
              opacity: openFlapOpacity,
              transform: [
                { translateY: FLAP_HEIGHT / 2 },
                { scaleY: openFlapScaleY },
                { translateY: -FLAP_HEIGHT / 2 },
              ],
            },
          ]}
        >
          <View style={styles.openFlapTriangle} />
        </Animated.View>

        {/* Back pocket surface */}
        <LinearGradient
          colors={['#3D1631', '#210E27']}
          style={styles.envelopeBack}
        />

        {/* Rising letter parchment tucked cleanly inside front pocket */}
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

        {/* Front envelope V-pocket that conceals the lower parchment cleanly */}
        <View pointerEvents="none" style={styles.envelopeBody}>
          <Svg
            width={ENVELOPE_WIDTH}
            height={ENVELOPE_HEIGHT}
            style={styles.envelopeSeams}
            viewBox={`0 0 ${ENVELOPE_WIDTH} ${ENVELOPE_HEIGHT}`}
          >
            <Path
              d={`M 0 0 L ${ENVELOPE_WIDTH / 2} ${ENVELOPE_HEIGHT * 0.56} L 0 ${ENVELOPE_HEIGHT} Z`}
              fill="#4A1D3B"
            />
            <Path
              d={`M ${ENVELOPE_WIDTH} 0 L ${ENVELOPE_WIDTH / 2} ${ENVELOPE_HEIGHT * 0.56} L ${ENVELOPE_WIDTH} ${ENVELOPE_HEIGHT} Z`}
              fill="#411934"
            />
            <Path
              d={`M 0 ${ENVELOPE_HEIGHT} L ${ENVELOPE_WIDTH / 2} ${ENVELOPE_HEIGHT * 0.44} L ${ENVELOPE_WIDTH} ${ENVELOPE_HEIGHT} Z`}
              fill="#562244"
              stroke="rgba(238, 190, 128, 0.72)"
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <Path
              d={`M 0 0 L ${ENVELOPE_WIDTH / 2} ${ENVELOPE_HEIGHT * 0.56} L ${ENVELOPE_WIDTH} 0`}
              fill="none"
              stroke="rgba(255, 224, 185, 0.45)"
              strokeWidth={1.4}
              strokeLinejoin="round"
            />
          </Svg>
        </View>

        <View style={styles.particles} pointerEvents="none">
          <HeartParticle left={-56} delay={860} icon="heart" />
          <HeartParticle left={-34} delay={920} icon="star" />
          <HeartParticle left={-14} delay={980} icon="heart" />
          <HeartParticle left={8} delay={1020} icon="star" />
          <HeartParticle left={28} delay={1080} icon="heart" />
          <HeartParticle left={48} delay={1140} icon="star" />
          <HeartParticle left={64} delay={1180} icon="heart" />
        </View>

        {/* Closed front flap (hinges smoothly up along top edge 0..90 deg) */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.flap,
            {
              opacity: closedFlapOpacity,
              transform: [
                { translateY: -FLAP_HEIGHT / 2 },
                { scaleY: closedFlapScaleY },
                { translateY: FLAP_HEIGHT / 2 },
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

      <Animated.View
        style={[
          styles.caption,
          {
            opacity: captionOpacity,
            transform: [{ translateY: captionY }],
          },
        ]}
      >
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
    width: '100%',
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
  envelopeAmbientHalo: {
    position: 'absolute',
    zIndex: 0,
    left: -18,
    right: -18,
    top: -14,
    bottom: -14,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 45, 149, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 122, 0.25)',
  },
  paper: {
    position: 'absolute',
    zIndex: 2,
    left: 14,
    bottom: 10,
    width: PAPER_WIDTH,
    height: PAPER_HEIGHT,
    borderRadius: 7,
    backgroundColor: '#FFF9EF',
    borderWidth: 1,
    borderColor: 'rgba(238, 190, 128, 0.45)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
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
  envelopeBack: {
    position: 'absolute',
    zIndex: 1,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(238, 190, 128, 0.55)',
  },
  envelopeBody: {
    position: 'absolute',
    zIndex: 3,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
    borderWidth: 1.5,
    borderColor: 'rgba(238, 190, 128, 0.82)',
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    overflow: 'hidden',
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
  },

  particles: {
    position: 'absolute',
    zIndex: 4,
    top: ENVELOPE_HEIGHT / 2 - 8,
    left: ENVELOPE_WIDTH / 2,
    width: 1,
    height: 1,
  },
  particle: {
    position: 'absolute',
    top: 0,
  },
  openFlap: {
    position: 'absolute',
    zIndex: 1,
    top: -FLAP_HEIGHT,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: FLAP_HEIGHT,
    alignItems: 'center',
  },
  openFlapTriangle: {
    width: 0,
    height: 0,
    borderLeftWidth: ENVELOPE_WIDTH / 2,
    borderRightWidth: ENVELOPE_WIDTH / 2,
    borderBottomWidth: FLAP_HEIGHT,
    borderStyle: 'solid',
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#66314F',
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
