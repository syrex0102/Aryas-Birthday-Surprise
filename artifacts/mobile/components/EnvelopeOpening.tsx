import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, {
  ClipPath,
  Defs,
  LinearGradient as SvgGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import AppIcon from '@/components/AppIcon';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';

const ENVELOPE_WIDTH = 296;
const ENVELOPE_HEIGHT = 194;
const CORNER_R = 14;
const FLAP_HEIGHT = Math.round(ENVELOPE_HEIGHT * 0.56); // 109px — exact center convergence
const FLAP_SHADOW_PAD = 14;
const SEAL_SIZE = 62;
const SEAL_GLOW_SIZE = 88;
const PAPER_WIDTH = ENVELOPE_WIDTH - 28;
const PAPER_HEIGHT = ENVELOPE_HEIGHT - 16;

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

type Props = {
  title: string;
  letterNum: number;
  isSurprise?: boolean;
  externalExitFade?: boolean;
  onDone: () => void;
};

type ParticleProps = {
  left: number;
  delay: number;
  icon: 'heart-filled' | 'star';
  size?: number;
};

function EmberParticle({ left, delay, icon, size = 15 }: ParticleProps) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(progress, {
        toValue: 1,
        duration: 720,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [delay, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -126],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0, left < 0 ? left - 10 : left + 10, left * 1.15],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.18, 0.72, 1],
    outputRange: [0, 1, 0.82, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.28, 0.7, 1],
    outputRange: [0.4, 1.08, 0.92, 0.68],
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
      <AppIcon name={icon} size={size} color={icon === 'star' ? '#F5D28A' : '#FF7EB6'} />
    </Animated.View>
  );
}

/**
 * Handcrafted SVG luxury envelope opening sequence using only native-driver-compatible
 * opacity, translate, scale, and rotate animations (no rotateX / perspective pivots) so
 * Android, iOS, and Web render identically with razor-sharp rounded geometry.
 */
export default function EnvelopeOpening({
  title,
  letterNum,
  isSurprise = false,
  externalExitFade = false,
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
    0.72,
    Math.min(1, (viewportWidth - 48) / ENVELOPE_WIDTH),
  );

  const sceneOpacity = useRef(new Animated.Value(0)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const calledDoneRef = useRef(false);

  const envelopeScale = useRef(new Animated.Value(0.92)).current;
  const envelopeY = useRef(new Animated.Value(18)).current;
  const envelopeTilt = useRef(new Animated.Value(0)).current;
  const envelopeHalo = useRef(new Animated.Value(0.2)).current;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const captionY = useRef(new Animated.Value(12)).current;
  const surpriseOpacity = useRef(new Animated.Value(0)).current;
  const surpriseY = useRef(new Animated.Value(8)).current;
  const surpriseScale = useRef(new Animated.Value(0.92)).current;
  const sealScale = useRef(new Animated.Value(1)).current;
  const sealOpacity = useRef(new Animated.Value(1)).current;
  const sealGlow = useRef(new Animated.Value(0.25)).current;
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
    outputRange: ['-1.6deg', '0deg'],
  });
  const closedFlapScaleY = flapProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0, 0],
  });
  const closedFlapOpacity = flapProgress.interpolate({
    inputRange: [0, 0.45, 0.52, 1],
    outputRange: [1, 0.92, 0, 0],
  });
  const openFlapScaleY = flapProgress.interpolate({
    inputRange: [0, 0.48, 1],
    outputRange: [0, 0, 1],
  });
  const openFlapOpacity = flapProgress.interpolate({
    inputRange: [0, 0.46, 0.56, 1],
    outputRange: [0, 0, 1, 1],
  });
  const paperTranslateY = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -(PAPER_HEIGHT * 0.68)],
  });
  const paperScale = paperProgress.interpolate({
    inputRange: [0, 0.68, 1],
    outputRange: [0.94, 1.02, 1],
  });
  const paperRotate = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['1.2deg', '0deg'],
  });
  const glowScale = sealGlow.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.55],
  });
  const glowOpacity = sealGlow.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0.18, 0.68, 0],
  });

  useEffect(() => {
    let cancelled = false;

    if (reduceMotion) {
      envelopeScale.setValue(1);
      envelopeY.setValue(0);
      envelopeTilt.setValue(1);
      surpriseOpacity.setValue(isSurprise ? 1 : 0);
      surpriseScale.setValue(1);
      surpriseY.setValue(0);
      const calm = Animated.sequence([
        Animated.parallel([
          Animated.timing(sceneOpacity, {
            toValue: 1,
            duration: 180,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(captionOpacity, {
            toValue: 1,
            duration: 180,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(captionY, {
            toValue: 0,
            duration: 180,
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
        ...(externalExitFade
          ? [Animated.delay(90)]
          : [
              Animated.timing(exitOpacity, {
                toValue: 0,
                duration: 160,
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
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
      // 1. Arrival
      Animated.parallel([
        Animated.timing(sceneOpacity, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeScale, {
          toValue: 1,
          duration: 320,
          easing: Easing.out(Easing.back(1.06)),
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
                Animated.delay(100),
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
                    easing: Easing.out(Easing.back(1.2)),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                  Animated.timing(surpriseY, {
                    toValue: 0,
                    duration: 250,
                    easing: Easing.out(Easing.back(1.2)),
                    useNativeDriver: USE_NATIVE_DRIVER,
                  }),
                ]),
              ]),
            ]
          : []),
      ]),
      Animated.delay(120),

      // 2. Wax seal double-heartbeat glow
      Animated.parallel([
        Animated.sequence([
          Animated.timing(sealScale, {
            toValue: 1.18,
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
            toValue: 1.14,
            duration: 100,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(sealScale, {
            toValue: 0.85,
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
            toValue: 0.42,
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
          toValue: 0.68,
          duration: 360,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),

      // 3. Unseal, unfold flap upward, and slide ivory letter out
      Animated.parallel([
        Animated.timing(sealOpacity, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(flapProgress, {
          toValue: 1,
          duration: 460,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeY, {
          toValue: 10,
          duration: 480,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(envelopeHalo, {
          toValue: 0.34,
          duration: 480,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.delay(170),
          Animated.parallel([
            Animated.timing(paperOpacity, {
              toValue: 1,
              duration: 240,
              easing: Easing.out(Easing.quad),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(paperProgress, {
              toValue: 1,
              duration: 540,
              easing: Easing.out(Easing.back(1.06)),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
      ]),

      // 4. Momentary hold before handing off to reader sheet
      Animated.delay(externalExitFade ? 180 : 240),

      ...(externalExitFade
        ? []
        : [
            // 5. Gentle fade-out into reading modal when self-managed
            Animated.parallel([
              Animated.timing(exitOpacity, {
                toValue: 0,
                duration: 220,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
              Animated.timing(exitScale, {
                toValue: 1.04,
                duration: 220,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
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
    externalExitFade,
    flapProgress,
    isSurprise,
    paperOpacity,
    paperProgress,
    reduceMotion,
    sceneOpacity,
    sealGlow,
    sealOpacity,
    sealScale,
    surpriseOpacity,
    surpriseScale,
    surpriseY,
  ]);

  const showEmbers = !reduceMotion && tier !== 'low';
  const W = ENVELOPE_WIDTH;
  const H = ENVELOPE_HEIGHT;
  const R = CORNER_R;
  const CX = W / 2;
  const FH = FLAP_HEIGHT;

  // Rounded-shoulder closed top flap path (top corners match envelope R, rounded tip at CX, FH)
  const closedFlapPath = `M 0 ${R} Q 0 0 ${R} 0 L ${W - R} 0 Q ${W} 0 ${W} ${R} L ${CX + 18} ${FH - 9} Q ${CX} ${FH + 4} ${CX - 18} ${FH - 9} Z`;
  const closedFlapVTrim = `M 2 ${R - 2} L ${CX - 18} ${FH - 9} Q ${CX} ${FH + 4} ${CX + 18} ${FH - 9} L ${W - 2} ${R - 2}`;
  const closedFlapShadowPath = `M 0 ${R + 5} L ${CX - 18} ${FH - 1} Q ${CX} ${FH + 12} ${CX + 18} ${FH - 1} L ${W} ${R + 5} L ${W} ${R} L ${CX + 18} ${FH - 9} Q ${CX} ${FH + 4} ${CX - 18} ${FH - 9} L 0 ${R} Z`;

  // Opened top flap path mirrored upward from the top edge (y = FH -> y = 0)
  const openFlapPath = `M 0 ${FH} L ${CX - 18} ${11} Q ${CX} ${-2} ${CX + 18} ${11} L ${W} ${FH} Z`;
  const openFlapTrim = `M 8 ${FH - 1} L ${CX - 15} ${16} Q ${CX} ${5} ${CX + 15} ${16} L ${W - 8} ${FH - 1}`;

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
            transform: [{ scale: exitScale }],
          },
        ]}
      >
        <View style={[styles.stageWrapper, { transform: [{ scale: responsiveScale }] }]}>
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
            {/* 1. Soft candlelit outer halo */}
            <Animated.View
              pointerEvents="none"
              style={[styles.envelopeAmbientHalo, { opacity: envelopeHalo }]}
            />

            {/* 2. Opened inner flap hinged up behind the rising letter */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.openFlap,
                {
                  opacity: openFlapOpacity,
                  transform: [
                    { translateY: FH / 2 },
                    { scaleY: openFlapScaleY },
                    { translateY: -FH / 2 },
                  ],
                },
              ]}
            >
              <Svg width={W} height={FH + 2} viewBox={`0 0 ${W} ${FH + 2}`}>
                <Defs>
                  <SvgGradient id="openFlapGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#7C2E56" />
                    <Stop offset="1" stopColor="#3B102A" />
                  </SvgGradient>
                </Defs>
                <Path d={openFlapPath} fill="url(#openFlapGrad)" />
                <Path
                  d={openFlapTrim}
                  fill="none"
                  stroke="rgba(245, 210, 138, 0.36)"
                  strokeWidth={1.1}
                  strokeLinejoin="round"
                />
              </Svg>
            </Animated.View>

            {/* 3. Inner mulberry-plum back pocket */}
            <View pointerEvents="none" style={styles.envelopeBack}>
              <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
                <Defs>
                  <SvgGradient id="backGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#2B0B24" />
                    <Stop offset="1" stopColor="#1B0618" />
                  </SvgGradient>
                </Defs>
                <Rect x={0} y={0} width={W} height={H} rx={R} ry={R} fill="url(#backGrad)" />
              </Svg>
            </View>

            {/* 4. Handmade cream-ivory letter paper (kept outside overflow:hidden) */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.paper,
                {
                  opacity: paperOpacity,
                  transform: [
                    { translateY: paperTranslateY },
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
                    <Text style={styles.paperNum}>NO. {letterNum}</Text>
                  </View>
                  <View style={styles.paperDivider} />
                  <View style={styles.paperLines}>
                    <View style={[styles.paperRule, { width: '94%' }]} />
                    <View style={[styles.paperRule, { width: '80%' }]} />
                    <View style={[styles.paperRule, { width: '88%' }]} />
                    <View style={[styles.paperRule, { width: '64%' }]} />
                  </View>
                  <View style={styles.paperHeart}>
                    <AppIcon name="heart-filled" size={14} color="#C4255E" />
                  </View>
                </View>
              </View>
            </Animated.View>

            {/* 5. Front velvet V-pocket with exact rounded corners & gold foil seams */}
            <View pointerEvents="none" style={styles.envelopeBody}>
              <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
                <Defs>
                  <ClipPath id="envClip">
                    <Rect x={0} y={0} width={W} height={H} rx={R} ry={R} />
                  </ClipPath>
                  <SvgGradient id="leftFold" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#5D2047" />
                    <Stop offset="1" stopColor="#421433" />
                  </SvgGradient>
                  <SvgGradient id="rightFold" x1="1" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#541C40" />
                    <Stop offset="1" stopColor="#39102C" />
                  </SvgGradient>
                  <SvgGradient id="bottomFold" x1="0.5" y1="0" x2="0.5" y2="1">
                    <Stop offset="0" stopColor="#6D2A53" />
                    <Stop offset="1" stopColor="#3E1230" />
                  </SvgGradient>
                </Defs>

                <Path
                  clipPath="url(#envClip)"
                  d={`M 0 0 L ${CX} ${FH - 8} L 0 ${H} Z`}
                  fill="url(#leftFold)"
                />
                <Path
                  clipPath="url(#envClip)"
                  d={`M ${W} 0 L ${CX} ${FH - 8} L ${W} ${H} Z`}
                  fill="url(#rightFold)"
                />
                <Path
                  clipPath="url(#envClip)"
                  d={`M 0 ${H} L ${CX - 16} ${FH - 10} Q ${CX} ${FH - 20} ${CX + 16} ${FH - 10} L ${W} ${H} Z`}
                  fill="url(#bottomFold)"
                />
                {/* Delicate champagne foil seam along the bottom fold */}
                <Path
                  clipPath="url(#envClip)"
                  d={`M 0 ${H} L ${CX - 16} ${FH - 10} Q ${CX} ${FH - 20} ${CX + 16} ${FH - 10} L ${W} ${H}`}
                  fill="none"
                  stroke="rgba(245, 210, 138, 0.36)"
                  strokeWidth={1.1}
                  strokeLinejoin="round"
                />
                {/* Crisp outer champagne hairline frame */}
                <Rect
                  x={0.75}
                  y={0.75}
                  width={W - 1.5}
                  height={H - 1.5}
                  rx={R}
                  ry={R}
                  fill="none"
                  stroke="rgba(245, 210, 138, 0.56)"
                  strokeWidth={1.3}
                />
              </Svg>
            </View>

            {/* 6. Soft rising hearts & golden sparkles */}
            {showEmbers && (
              <View style={styles.particles} pointerEvents="none">
                <EmberParticle left={-58} delay={880} icon="heart-filled" size={14} />
                <EmberParticle left={-30} delay={950} icon="star" size={13} />
                <EmberParticle left={-8} delay={1010} icon="heart-filled" size={16} />
                <EmberParticle left={14} delay={1050} icon="star" size={12} />
                <EmberParticle left={38} delay={1110} icon="heart-filled" size={14} />
                <EmberParticle left={58} delay={1160} icon="star" size={15} />
              </View>
            )}

            {/* 7. Closed velvet top flap with rounded shoulders, soft shadow, and gold V-trim */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.closedFlap,
                {
                  opacity: closedFlapOpacity,
                  transform: [
                    { translateY: -(FH + FLAP_SHADOW_PAD) / 2 },
                    { scaleY: closedFlapScaleY },
                    { translateY: (FH + FLAP_SHADOW_PAD) / 2 },
                  ],
                },
              ]}
            >
              <Svg
                width={W}
                height={FH + FLAP_SHADOW_PAD}
                viewBox={`0 0 ${W} ${FH + FLAP_SHADOW_PAD}`}
              >
                <Defs>
                  <SvgGradient id="closedFlapGrad" x1="0.5" y1="0" x2="0.5" y2="1">
                    <Stop offset="0" stopColor="#863661" />
                    <Stop offset="0.65" stopColor="#69244A" />
                    <Stop offset="1" stopColor="#561B3D" />
                  </SvgGradient>
                </Defs>
                {/* Soft drop shadow cast onto front pocket */}
                <Path d={closedFlapShadowPath} fill="rgba(10, 0, 18, 0.42)" />
                {/* Velvet flap fill */}
                <Path d={closedFlapPath} fill="url(#closedFlapGrad)" />
                {/* Champagne foil V-trim */}
                <Path
                  d={closedFlapVTrim}
                  fill="none"
                  stroke="rgba(245, 210, 138, 0.72)"
                  strokeWidth={1.3}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </Svg>
            </Animated.View>

            {/* 8. Sculpted crimson wax seal centered right at the flap apex */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.sealGlow,
                { opacity: glowOpacity, transform: [{ scale: glowScale }] },
              ]}
            />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.seal,
                { opacity: sealOpacity, transform: [{ scale: sealScale }] },
              ]}
            >
              <View style={styles.sealInnerCrest}>
                <AppIcon name="heart-filled" size={22} color="#FCE8D5" />
              </View>
            </Animated.View>
          </Animated.View>
        </View>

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
          <Text style={styles.captionNumber}>✦  LETTER #{letterNum}  ✦</Text>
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
    paddingHorizontal: 20,
  },
  stageWrapper: {
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  envelopeStage: {
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
  },
  envelopeAmbientHalo: {
    position: 'absolute',
    zIndex: 0,
    left: -16,
    right: -16,
    top: -12,
    bottom: -12,
    borderRadius: 24,
    backgroundColor: 'rgba(218, 42, 114, 0.20)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.22)',
  },
  openFlap: {
    position: 'absolute',
    zIndex: 1,
    top: -FLAP_HEIGHT,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: FLAP_HEIGHT + 2,
  },
  envelopeBack: {
    position: 'absolute',
    zIndex: 1,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
  },
  paper: {
    position: 'absolute',
    zIndex: 2,
    left: 14,
    bottom: 10,
    width: PAPER_WIDTH,
    height: PAPER_HEIGHT,
    borderRadius: 10,
    backgroundColor: '#FFF9F0',
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 96, 0.62)',
    padding: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 6,
  },
  paperGoldBorder: {
    flex: 1,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(196, 146, 76, 0.45)',
  },
  paperInner: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'space-between',
  },
  paperHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  paperGreeting: {
    color: '#7A4A14',
    fontSize: 13.5,
    fontStyle: 'italic',
    fontWeight: '600',
    fontFamily: SERIF,
  },
  paperNum: {
    color: '#B88740',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  paperDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(196, 146, 76, 0.36)',
    marginVertical: 6,
  },
  paperLines: {
    gap: 7,
    flex: 1,
    justifyContent: 'center',
  },
  paperRule: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(205, 168, 105, 0.30)',
  },
  paperHeart: {
    alignItems: 'center',
    paddingTop: 6,
  },
  envelopeBody: {
    position: 'absolute',
    zIndex: 3,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: ENVELOPE_HEIGHT,
  },
  particles: {
    position: 'absolute',
    zIndex: 4,
    top: ENVELOPE_HEIGHT * 0.46,
    left: ENVELOPE_WIDTH / 2,
    width: 1,
    height: 1,
  },
  particle: {
    position: 'absolute',
    top: 0,
  },
  closedFlap: {
    position: 'absolute',
    zIndex: 5,
    top: 0,
    left: 0,
    width: ENVELOPE_WIDTH,
    height: FLAP_HEIGHT + FLAP_SHADOW_PAD,
  },
  sealGlow: {
    position: 'absolute',
    zIndex: 6,
    left: ENVELOPE_WIDTH / 2 - SEAL_GLOW_SIZE / 2,
    top: FLAP_HEIGHT - 3 - SEAL_GLOW_SIZE / 2,
    width: SEAL_GLOW_SIZE,
    height: SEAL_GLOW_SIZE,
    borderRadius: SEAL_GLOW_SIZE / 2,
    backgroundColor: '#E13676',
  },
  seal: {
    position: 'absolute',
    zIndex: 7,
    left: ENVELOPE_WIDTH / 2 - SEAL_SIZE / 2,
    top: FLAP_HEIGHT - 3 - SEAL_SIZE / 2,
    width: SEAL_SIZE,
    height: SEAL_SIZE,
    borderRadius: SEAL_SIZE / 2,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#8D1642',
    borderWidth: 1.8,
    borderColor: '#F5D28A',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },
  sealInnerCrest: {
    width: '100%',
    height: '100%',
    borderRadius: (SEAL_SIZE - 8) / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.72)',
    backgroundColor: '#AE2356',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    alignItems: 'center',
    marginTop: 46,
    paddingHorizontal: 24,
    maxWidth: 340,
  },
  surpriseBadge: {
    marginBottom: 12,
    paddingHorizontal: 14,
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
    letterSpacing: 2,
  },
  captionTitle: {
    marginTop: 8,
    color: '#FFF6FA',
    fontSize: 22,
    lineHeight: 29,
    fontWeight: '700',
    fontFamily: SERIF,
    textAlign: 'center',
  },
  captionHint: {
    marginTop: 12,
    color: 'rgba(245, 216, 228, 0.68)',
    fontSize: 12.5,
    lineHeight: 18,
    fontStyle: 'italic',
    textAlign: 'center',
  },
});
