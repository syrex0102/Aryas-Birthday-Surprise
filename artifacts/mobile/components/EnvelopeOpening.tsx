import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import AppIcon from '@/components/AppIcon';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';

const { width } = Dimensions.get('window');
const ENVELOPE_WIDTH = Math.max(0, Math.min(width - 44, 292));
const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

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

function EmberParticle({ left, delay, icon }: ParticleProps) {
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
    outputRange: [0, -122],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0, left < 0 ? left - 12 : left + 12, left * 1.12],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.16, 0.72, 1],
    outputRange: [0, 1, 0.85, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.25, 0.7, 1],
    outputRange: [0.42, 1.08, 0.95, 0.72],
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
      <AppIcon name={icon} size={17} color={icon === 'star' ? '#F5D28A' : '#FF7AB8'} />
    </Animated.View>
  );
}

/**
 * Handcrafted 7-stage romantic envelope opening choreography with hinged velvet flap,
 * crest wax seal, emerging cream stationery, particle embers, and reduced-motion support.
 */
export default function EnvelopeOpening({
  title,
  letterNum,
  isSurprise = false,
  onDone,
}: Props) {
  const { width: viewportWidth } = useWindowDimensions();
  const { tier } = useAdaptivePerformance();
  const [reduceMotion, setReduceMotion] = useState(false);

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

  const responsiveScale = Math.max(
    0.5,
    Math.min(1, (viewportWidth - 40) / Math.max(1, ENVELOPE_WIDTH)),
  );
  const sceneOpacity = useRef(new Animated.Value(0)).current;
  const sceneScale = useRef(new Animated.Value(0.92)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const calledDoneRef = useRef(false);

  const envelopeScale = useRef(new Animated.Value(0.9)).current;
  const envelopeY = useRef(new Animated.Value(20)).current;
  const envelopeTilt = useRef(new Animated.Value(0)).current;
  const envelopeHalo = useRef(new Animated.Value(0.18)).current;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const captionY = useRef(new Animated.Value(12)).current;
  const surpriseOpacity = useRef(new Animated.Value(0)).current;
  const surpriseY = useRef(new Animated.Value(10)).current;
  const surpriseScale = useRef(new Animated.Value(0.92)).current;
  const sealScale = useRef(new Animated.Value(1)).current;
  const sealOpacity = useRef(new Animated.Value(1)).current;
  const sealGlow = useRef(new Animated.Value(0.32)).current;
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
    outputRange: ['-2deg', '0deg'],
  });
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
    inputRange: [0, 0.42, 1],
    outputRange: [0.85, 1.03, 1],
  });
  const paperRotate = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['1.4deg', '0deg'],
  });
  const glowScale = sealGlow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.88, 1.56],
  });
  const glowOpacity = sealGlow.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0.16, 0.64, 0],
  });

  useEffect(() => {
    let cancelled = false;

    if (reduceMotion) {
      envelopeScale.setValue(1);
      envelopeY.setValue(0);
      envelopeTilt.setValue(1);
      sceneScale.setValue(1);
      surpriseOpacity.setValue(isSurprise ? 1 : 0);
      surpriseScale.setValue(1);
      surpriseY.setValue(0);
      const calm = Animated.sequence([
        Animated.parallel([
          Animated.timing(sceneOpacity, {
            toValue: 1,
            duration: 200,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(captionOpacity, {
            toValue: 1,
            duration: 200,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(captionY, {
            toValue: 0,
            duration: 200,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.delay(180),
        Animated.parallel([
          Animated.timing(sealOpacity, {
            toValue: 0,
            duration: 140,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(flapProgress, {
            toValue: 1,
            duration: 220,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(paperOpacity, {
            toValue: 1,
            duration: 220,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(paperProgress, {
            toValue: 1,
            duration: 240,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.timing(exitOpacity, {
          toValue: 0,
          duration: 160,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]);
      calm.start(({ finished }) => {
        if (finished && !cancelled) completeOnce();
      });
      return () => {
        cancelled = true;
        calm.stop();
      };
    }

    const run = Animated.sequence([
      // Stage 1: Candlelight silhouette arrival (~280ms)
      Animated.parallel([
        Animated.timing(sceneOpacity, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(sceneScale, {
          toValue: 1,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeScale, {
          toValue: 1,
          duration: 300,
          easing: Easing.out(Easing.back(1.08)),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeY, {
          toValue: 0,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeTilt, {
          toValue: 1,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.delay(65),
          Animated.parallel([
            Animated.timing(captionOpacity, {
              toValue: 1,
              duration: 250,
              easing: Easing.out(Easing.quad),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(captionY, {
              toValue: 0,
              duration: 270,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
        ...(isSurprise
          ? [
              Animated.sequence([
                Animated.delay(90),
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
                    easing: Easing.out(Easing.back(1.22)),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                  Animated.timing(surpriseY, {
                    toValue: 0,
                    duration: 250,
                    easing: Easing.out(Easing.back(1.22)),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                ]),
              ]),
            ]
          : []),
      ]),
      // Stage 2: Intimate pause
      Animated.delay(90),

      // Stage 3: Tactile double-heartbeat wax seal glow (~440ms)
      Animated.parallel([
        Animated.sequence([
          Animated.timing(sealScale, {
            toValue: 1.22,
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
            toValue: 1.16,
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
          toValue: 0.72,
          duration: 360,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),

      // Stage 4 & 5: Seal dissolution + Velvet flap unfold + Ivory parchment emergence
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
          toValue: 0.36,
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
              easing: Easing.out(Easing.back(1.1)),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
      ]),
      // Stage 6: Emotional hold before bloom
      Animated.delay(190),

      // Stage 7: Graceful bloom handoff into reading view (seamless shared scrim)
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
    reduceMotion,
    sceneOpacity,
    sceneScale,
    sealGlow,
    sealOpacity,
    sealScale,
    surpriseOpacity,
    surpriseScale,
    surpriseY,
  ]);

  const showEmbers = !reduceMotion && tier !== 'low';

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
            transform: [
              { scale: Animated.multiply(Animated.multiply(sceneScale, exitScale), responsiveScale) },
            ],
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
            style={[styles.envelopeAmbientHalo, { opacity: envelopeHalo }]}
          />

          {/* Opened inner velvet flap behind emerging letter */}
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

          {/* Inner mulberry-plum back pocket */}
          <LinearGradient colors={['#421433', '#230921']} style={styles.envelopeBack} />

          {/* Handmade cream-ivory letter paper with delicate champagne ruling */}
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
            <View style={styles.paperGoldBorder}>
              <View style={styles.paperInner}>
                <View style={styles.paperHeaderRow}>
                  <Text style={styles.paperGreeting}>Dearest Arya,</Text>
                  <Text style={styles.paperMonogram}>✦</Text>
                </View>
                <View style={styles.paperRule} />
                <View style={[styles.paperRule, { width: '78%' }]} />
                <View style={[styles.paperRule, { width: '90%' }]} />
                <View style={[styles.paperRule, { width: '68%' }]} />
                <View style={[styles.paperRule, { width: '82%' }]} />
                <View style={styles.paperHeart}>
                  <AppIcon name="heart-filled" size={16} color="#C9225C" />
                </View>
              </View>
            </View>
          </Animated.View>

          {/* Front velvet V-pocket with champagne foil stitchwork */}
          <View pointerEvents="none" style={styles.envelopeBody}>
            <Svg
              width={ENVELOPE_WIDTH}
              height={ENVELOPE_HEIGHT}
              style={styles.envelopeSeams}
              viewBox={`0 0 ${ENVELOPE_WIDTH} ${ENVELOPE_HEIGHT}`}
            >
              <Defs>
                <SvgGradient id="velvetFront" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#5D2047" />
                  <Stop offset="1" stopColor="#3D1331" />
                </SvgGradient>
              </Defs>
              <Path
                d={`M 0 0 L ${ENVELOPE_WIDTH / 2} ${ENVELOPE_HEIGHT * 0.56} L 0 ${ENVELOPE_HEIGHT} Z`}
                fill="#4D1A3B"
              />
              <Path
                d={`M ${ENVELOPE_WIDTH} 0 L ${ENVELOPE_WIDTH / 2} ${ENVELOPE_HEIGHT * 0.56} L ${ENVELOPE_WIDTH} ${ENVELOPE_HEIGHT} Z`}
                fill="#411532"
              />
              <Path
                d={`M 0 ${ENVELOPE_HEIGHT} L ${ENVELOPE_WIDTH / 2} ${ENVELOPE_HEIGHT * 0.44} L ${ENVELOPE_WIDTH} ${ENVELOPE_HEIGHT} Z`}
                fill="url(#velvetFront)"
                stroke="rgba(245, 210, 138, 0.72)"
                strokeWidth={1.5}
                strokeLinejoin="round"
              />
              <Path
                d={`M 0 0 L ${ENVELOPE_WIDTH / 2} ${ENVELOPE_HEIGHT * 0.56} L ${ENVELOPE_WIDTH} 0`}
                fill="none"
                stroke="rgba(255, 226, 185, 0.48)"
                strokeWidth={1.3}
                strokeLinejoin="round"
              />
            </Svg>
          </View>

          {showEmbers && (
            <View style={styles.particles} pointerEvents="none">
              <EmberParticle left={-56} delay={860} icon="heart" />
              <EmberParticle left={-32} delay={920} icon="star" />
              <EmberParticle left={-12} delay={980} icon="heart" />
              <EmberParticle left={10} delay={1020} icon="star" />
              <EmberParticle left={32} delay={1080} icon="heart" />
              <EmberParticle left={54} delay={1140} icon="star" />
            </View>
          )}

          {/* Closed front flap with top-edge hinge */}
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

          {/* Sculpted crimson-burgundy wax crest centered right at the flap apex */}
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
            <View style={styles.sealInnerCrest}>
              <AppIcon name="heart-filled" size={23} color="#FCE8D5" />
            </View>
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
                <AppIcon name="star" size={11} color="#F5D28A" />
                <Text style={styles.surpriseBadgeText}>A SURPRISE FOR ARYA</Text>
                <AppIcon name="star" size={11} color="#F5D28A" />
              </View>
            </Animated.View>
          )}
          <Text style={styles.captionNumber}>✦ LETTER #{letterNum} ✦</Text>
          <Text style={styles.captionTitle} numberOfLines={2}>
            {title}
          </Text>
          <Text style={styles.captionHint}>Tap anywhere to open immediately</Text>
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
    borderRadius: 26,
    backgroundColor: 'rgba(218, 42, 114, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  paper: {
    position: 'absolute',
    zIndex: 2,
    left: 14,
    bottom: 10,
    width: PAPER_WIDTH,
    height: PAPER_HEIGHT,
    borderRadius: 8,
    backgroundColor: '#FFF9F0',
    borderWidth: 1,
    borderColor: 'rgba(222, 178, 108, 0.55)',
    padding: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
  },
  paperGoldBorder: {
    flex: 1,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(196, 146, 76, 0.45)',
  },
  paperInner: {
    flex: 1,
    padding: 12,
    gap: 8,
  },
  paperHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  paperGreeting: {
    color: '#8C5B18',
    fontSize: 13.5,
    fontStyle: 'italic',
    fontWeight: '600',
    fontFamily: SERIF,
  },
  paperMonogram: {
    color: '#B88435',
    fontSize: 11,
  },
  paperRule: {
    width: '92%',
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(205, 168, 105, 0.34)',
  },
  paperHeart: {
    marginTop: 4,
    alignItems: 'center',
  },
  envelopeBack: {
    position: 'absolute',
    zIndex: 1,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    borderWidth: 1.4,
    borderColor: 'rgba(245, 210, 138, 0.54)',
  },
  envelopeBody: {
    position: 'absolute',
    zIndex: 3,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
    borderWidth: 1.4,
    borderColor: 'rgba(245, 210, 138, 0.78)',
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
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
    left: ENVELOPE_WIDTH / 2 - 42,
    top: FLAP_HEIGHT - 48,
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#E13676',
  },
  seal: {
    position: 'absolute',
    zIndex: 7,
    left: ENVELOPE_WIDTH / 2 - 32,
    top: FLAP_HEIGHT - 38,
    width: 64,
    height: 64,
    borderRadius: 32,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#981B48',
    borderWidth: 1.8,
    borderColor: '#F5D28A',
    shadowColor: '#D82E6E',
    shadowOpacity: 0.78,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  sealInnerCrest: {
    width: '100%',
    height: '100%',
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.72)',
    backgroundColor: '#AE2356',
    alignItems: 'center',
    justifyContent: 'center',
  },
  particles: {
    position: 'absolute',
    zIndex: 4,
    top: ENVELOPE_HEIGHT / 2 - 12,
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
    borderBottomColor: '#69284B',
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
    borderTopColor: '#763053',
  },
  caption: {
    alignItems: 'center',
    marginTop: 28,
    paddingHorizontal: 30,
  },
  surpriseBadge: {
    marginBottom: 9,
    paddingHorizontal: 13,
    paddingVertical: 5,
    borderRadius: 18,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.56)',
  },
  surpriseBadgeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  surpriseBadgeText: {
    color: '#F5D28A',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  captionNumber: {
    color: '#F5D28A',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  captionTitle: {
    marginTop: 5,
    color: '#FFF6FA',
    fontSize: 19,
    fontWeight: '800',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  captionHint: {
    marginTop: 7,
    color: 'rgba(245, 216, 228, 0.72)',
    fontSize: 12,
    fontStyle: 'italic',
  },
});
