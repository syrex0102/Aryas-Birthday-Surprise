import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { FontAwesome, Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

type Phase = 'lit' | 'blowing' | 'blown' | 'cutting' | 'done';

const CANDLE_POSITIONS = [0.18, 0.38, 0.62, 0.82];
const CONFETTI_COLORS = ['#FF1493', '#FFD700', '#FF69B4', '#FFFFFF', '#FFB3D9', '#C2185B'];
const CONFETTI_COUNT = 42;
const SMOOTH = Easing.bezier(0.22, 1, 0.36, 1);
const SLICE = Easing.bezier(0.65, 0, 0.35, 1);

function haptic(kind: 'light' | 'medium' | 'success') {
  if (Platform.OS === 'web') return;
  if (kind === 'success') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } else {
    Haptics.impactAsync(
      kind === 'light' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium,
    );
  }
}

function Flame({ flicker, out }: { flicker: Animated.Value; out: Animated.Value }) {
  const scaleY = flicker.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1.12] });
  const scaleX = flicker.interpolate({ inputRange: [0, 1], outputRange: [1.04, 0.94] });
  const glowOpacity = flicker.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.6] });

  return (
    <Animated.View
      style={[
        styles.flameWrap,
        {
          opacity: out,
          transform: [{ translateY: 8 }, { scale: out }, { translateY: -8 }],
        },
      ]}
    >
      <Animated.View style={[styles.flameGlow, { opacity: glowOpacity }]} />
      <Animated.View style={[styles.flameOuter, { transform: [{ scaleX }, { scaleY }] }]}>
        <View style={styles.flameInner} />
      </Animated.View>
    </Animated.View>
  );
}

function Smoke({ progress, offset }: { progress: Animated.Value; offset: number }) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.smoke,
        {
          opacity: progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.55, 0] }),
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -46] }) },
            { translateX: progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, offset, -offset / 2] }) },
            { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.8] }) },
          ],
        },
      ]}
    />
  );
}

function CakeArt({
  cakeWidth,
  flickers,
  flamesOut,
  smoke,
}: {
  cakeWidth: number;
  flickers: Animated.Value[];
  flamesOut: Animated.Value;
  smoke: Animated.Value;
}) {
  const topWidth = cakeWidth * 0.74;
  const drips = useMemo(() => Array.from({ length: 9 }, (_, i) => i), []);

  return (
    <View style={{ width: cakeWidth, alignItems: 'center' }}>
      <View style={[styles.candleRow, { width: topWidth }]}>
        {CANDLE_POSITIONS.map((pos, i) => (
          <View key={pos} style={[styles.candleSlot, { left: topWidth * pos - 7 }]}>
            <Smoke progress={smoke} offset={i % 2 === 0 ? 6 : -6} />
            <Flame flicker={flickers[i]} out={flamesOut} />
            <View style={styles.wick} />
            <LinearGradient
              colors={i % 2 === 0 ? ['#FFF3B0', '#FFD700'] : ['#FFE0F0', '#FF8CC6']}
              style={styles.candle}
            >
              <View style={styles.candleStripe} />
              <View style={[styles.candleStripe, { top: 18 }]} />
            </LinearGradient>
          </View>
        ))}
      </View>

      <LinearGradient
        colors={['#FF8CC6', '#FF5FAE']}
        style={[styles.tierTop, { width: topWidth }]}
      >
        <View style={styles.frostingTop}>
          {drips.slice(0, 7).map((d) => (
            <View key={d} style={[styles.drip, { height: 10 + ((d * 7) % 9) }]} />
          ))}
        </View>
        <Text style={styles.tierTopText}>Happy Birthday</Text>
      </LinearGradient>

      <LinearGradient
        colors={['#E91E7A', '#B0105C']}
        style={[styles.tierBottom, { width: cakeWidth }]}
      >
        <View style={styles.frostingBottom}>
          {drips.map((d) => (
            <View key={d} style={[styles.dripCream, { height: 12 + ((d * 5) % 11) }]} />
          ))}
        </View>
        <Text style={styles.cakeName}>Arya</Text>
        <View style={styles.pearlRow}>
          {Array.from({ length: 11 }, (_, i) => (
            <View key={i} style={styles.pearl} />
          ))}
        </View>
      </LinearGradient>
    </View>
  );
}

export default function CakeAnimation() {
  const { width } = useWindowDimensions();
  const cakeWidth = Math.min(width * 0.72, 300);
  const halfWidth = cakeWidth / 2;
  const cakeHeight = 236;

  const [phase, setPhase] = useState<Phase>('lit');
  const [burstKey, setBurstKey] = useState(0);

  const flickers = useRef(CANDLE_POSITIONS.map(() => new Animated.Value(0))).current;
  const flamesOut = useRef(new Animated.Value(1)).current;
  const smoke = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const knifeY = useRef(new Animated.Value(0)).current;
  const knifeOpacity = useRef(new Animated.Value(0)).current;
  const cutLine = useRef(new Animated.Value(0)).current;
  const split = useRef(new Animated.Value(0)).current;
  const message = useRef(new Animated.Value(0)).current;
  const confetti = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const flames = flickers.map((value, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 130),
          Animated.timing(value, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(value, { toValue: 0, duration: 380, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ),
    );
    flames.forEach((anim) => anim.start());
    return () => flames.forEach((anim) => anim.stop());
  }, [flickers]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [glow]);

  const pieces = useMemo(
    () =>
      Array.from({ length: CONFETTI_COUNT }, (_, i) => {
        const angle = (i / CONFETTI_COUNT) * Math.PI * 2 + Math.random() * 0.3;
        const power = 90 + Math.random() * 120;
        return {
          id: i,
          dx: Math.cos(angle) * power,
          peak: -(90 + Math.random() * 130),
          fall: 140 + Math.random() * 160,
          spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          heart: i % 6 === 0,
          size: 6 + Math.random() * 6,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [burstKey],
  );

  const blowCandles = useCallback(() => {
    if (phase !== 'lit') return;
    setPhase('blowing');
    haptic('light');
    smoke.setValue(0);
    Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 260, easing: SMOOTH, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(breath, { toValue: 0, duration: 380, easing: SMOOTH, useNativeDriver: true }),
        Animated.timing(flamesOut, { toValue: 0, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(smoke, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
    ]).start(() => setPhase('blown'));
  }, [breath, flamesOut, phase, smoke]);

  const cutCake = useCallback(() => {
    if (phase !== 'blown') return;
    setPhase('cutting');
    haptic('medium');
    knifeY.setValue(0);
    cutLine.setValue(0);
    setBurstKey((k) => k + 1);
    confetti.setValue(0);

    Animated.sequence([
      Animated.parallel([
        Animated.timing(knifeOpacity, { toValue: 1, duration: 260, useNativeDriver: true }),
        Animated.timing(knifeY, { toValue: 0.25, duration: 420, easing: SMOOTH, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(knifeY, { toValue: 1, duration: 900, easing: SLICE, useNativeDriver: true }),
        Animated.timing(cutLine, { toValue: 1, duration: 900, easing: SLICE, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(knifeY, { toValue: 0.1, duration: 520, easing: SMOOTH, useNativeDriver: true }),
        Animated.timing(knifeOpacity, { toValue: 0, duration: 520, useNativeDriver: true }),
        Animated.spring(split, { toValue: 1, friction: 7, tension: 50, useNativeDriver: true }),
        Animated.timing(confetti, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: true }),
        Animated.sequence([
          Animated.delay(220),
          Animated.spring(message, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }),
        ]),
      ]),
    ]).start(() => setPhase('done'));

    setTimeout(() => haptic('success'), 1550);
  }, [confetti, cutLine, knifeOpacity, knifeY, message, phase, split]);

  const reset = useCallback(() => {
    haptic('light');
    Animated.parallel([
      Animated.timing(message, { toValue: 0, duration: 260, useNativeDriver: true }),
      Animated.spring(split, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
      Animated.timing(cutLine, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start(() => {
      smoke.setValue(0);
      confetti.setValue(0);
      Animated.spring(flamesOut, { toValue: 1, friction: 5, useNativeDriver: true }).start();
      setPhase('lit');
    });
  }, [confetti, cutLine, flamesOut, message, smoke, split]);

  const glowScale = glow.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.1] });
  const glowOpacity = flamesOut.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] });
  const cakeLean = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 0.985] });
  const leftX = split.interpolate({ inputRange: [0, 1], outputRange: [0, -16] });
  const rightX = split.interpolate({ inputRange: [0, 1], outputRange: [0, 16] });
  const leftRot = split.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] });
  const rightRot = split.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '4deg'] });
  const knifeTranslate = knifeY.interpolate({ inputRange: [0, 1], outputRange: [-90, cakeHeight - 120] });
  const cutDepth = cakeHeight - 72;

  const art = (
    <CakeArt cakeWidth={cakeWidth} flickers={flickers} flamesOut={flamesOut} smoke={smoke} />
  );

  const buttonLabel =
    phase === 'lit' || phase === 'blowing'
      ? 'Make a wish & blow'
      : phase === 'done'
        ? 'Celebrate again'
        : 'Cut the cake';
  const buttonIcon: React.ComponentProps<typeof Feather>['name'] =
    phase === 'lit' || phase === 'blowing' ? 'wind' : phase === 'done' ? 'refresh-cw' : 'scissors';
  const onPress = phase === 'lit' ? blowCandles : phase === 'blown' ? cutCake : phase === 'done' ? reset : undefined;
  const busy = phase === 'blowing' || phase === 'cutting';

  const stepIndex = phase === 'lit' || phase === 'blowing' ? 0 : phase === 'done' ? 2 : 1;

  return (
    <View style={styles.container}>
      <View style={styles.steps}>
        {['Wish', 'Cut', 'Celebrate'].map((label, i) => (
          <View key={label} style={styles.stepItem}>
            <View style={[styles.stepDot, i <= stepIndex && styles.stepDotActive]}>
              <Text style={[styles.stepNum, i <= stepIndex && styles.stepNumActive]}>{i + 1}</Text>
            </View>
            <Text style={[styles.stepLabel, i <= stepIndex && styles.stepLabelActive]}>{label}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.stage, { height: cakeHeight + 60 }]}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.glow,
            {
              width: cakeWidth * 1.35,
              height: cakeWidth * 1.35,
              borderRadius: cakeWidth,
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        />

        <Animated.View style={[styles.cakeRow, { transform: [{ scaleX: cakeLean }] }]}>
          <View style={[styles.plate, { width: cakeWidth + 40 }]} />
          <Animated.View
            style={[
              styles.half,
              { width: halfWidth, height: cakeHeight, transform: [{ translateX: leftX }, { rotate: leftRot }] },
            ]}
          >
            <View style={{ position: 'absolute', left: 0, top: 0 }}>{art}</View>
          </Animated.View>
          <Animated.View
            style={[
              styles.half,
              { width: halfWidth, height: cakeHeight, transform: [{ translateX: rightX }, { rotate: rightRot }] },
            ]}
          >
            <View style={{ position: 'absolute', left: -halfWidth, top: 0 }}>{art}</View>
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              styles.cutLine,
              {
                top: 72,
                height: cutDepth,
                left: halfWidth + 19,
                opacity: cutLine.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 1, 1] }),
                transform: [
                  { translateY: cutLine.interpolate({ inputRange: [0, 1], outputRange: [-cutDepth / 2, 0] }) },
                  { scaleY: cutLine },
                ],
              },
            ]}
          />
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.knife,
            { opacity: knifeOpacity, transform: [{ translateY: knifeTranslate }] },
          ]}
        >
          <View style={styles.knifeHandle}>
            <View style={styles.knifeRivet} />
            <View style={styles.knifeRivet} />
          </View>
          <View style={styles.knifeBolster} />
          <LinearGradient
            colors={['#FFFFFF', '#C9C9D6', '#F3F3F8']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.knifeBlade}
          />
        </Animated.View>

        <View pointerEvents="none" style={styles.confettiOrigin}>
          {pieces.map((p) => {
            const translateX = confetti.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx * 1.4] });
            const translateY = confetti.interpolate({
              inputRange: [0, 0.12, 0.3, 0.6, 1],
              outputRange: [0, p.peak * 0.75, p.peak, p.peak + p.fall * 0.45, p.peak + p.fall + 160],
            });
            const rotate = confetti.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] });
            const opacity = confetti.interpolate({ inputRange: [0, 0.05, 0.75, 1], outputRange: [0, 1, 1, 0] });
            return (
              <Animated.View
                key={`${burstKey}-${p.id}`}
                style={[styles.confetti, { opacity, transform: [{ translateX }, { translateY }, { rotate }] }]}
              >
                {p.heart ? (
                  <FontAwesome name="heart" size={p.size + 6} color={p.color} />
                ) : (
                  <View
                    style={{
                      width: p.size,
                      height: p.size * 1.6,
                      borderRadius: 2,
                      backgroundColor: p.color,
                    }}
                  />
                )}
              </Animated.View>
            );
          })}
        </View>
      </View>

      <Animated.View
        style={[
          styles.messageBox,
          {
            opacity: message,
            transform: [
              { translateY: message.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
              { scale: message.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
            ],
          },
        ]}
        pointerEvents={phase === 'done' ? 'auto' : 'none'}
      >
        <Text style={styles.messageText}>Happy Birthday, Arya!</Text>
        <Text style={styles.messageSubText}>
          May your wish come true, and may this year be the sweetest slice of your life.
        </Text>
      </Animated.View>

      <Pressable
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={buttonLabel}
        style={({ pressed }) => [styles.cutButton, { opacity: busy ? 0.6 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] }]}
      >
        <LinearGradient
          colors={phase === 'done' ? ['#3A0055', '#2A0040'] : ['#FF3FA4', '#D10F72']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.cutButtonInner}
        >
          <Feather name={buttonIcon} size={18} color="#FFFFFF" />
          <Text style={styles.cutButtonText}>{buttonLabel}</Text>
        </LinearGradient>
      </Pressable>
      <Text style={styles.hint}>
        {phase === 'lit'
          ? 'Close your eyes, make a wish, then tap.'
          : phase === 'blown'
            ? 'Your wish is sealed. Now the first slice is yours.'
            : phase === 'done'
              ? 'Every wish you make, I will help come true.'
              : ' '}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  steps: {
    flexDirection: 'row',
    gap: 22,
    marginBottom: 8,
  },
  stepItem: {
    alignItems: 'center',
    gap: 4,
  },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotActive: {
    backgroundColor: '#FF1493',
    borderColor: '#FF1493',
  },
  stepNum: {
    color: '#CC88AA',
    fontSize: 11,
    fontWeight: '700',
  },
  stepNumActive: {
    color: '#FFFFFF',
  },
  stepLabel: {
    color: '#8A5A7A',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  stepLabelActive: {
    color: '#FFD700',
  },
  stage: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 20,
  },
  glow: {
    position: 'absolute',
    alignSelf: 'center',
    top: 10,
    backgroundColor: 'rgba(255, 20, 147, 0.14)',
  },
  cakeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 20,
  },
  plate: {
    position: 'absolute',
    bottom: -10,
    left: 0,
    height: 22,
    borderRadius: 40,
    backgroundColor: '#F5E6C8',
    borderBottomWidth: 4,
    borderBottomColor: '#C9A86A',
  },
  half: {
    overflow: 'hidden',
  },
  candleRow: {
    height: 70,
    position: 'relative',
  },
  candleSlot: {
    position: 'absolute',
    bottom: 0,
    width: 14,
    alignItems: 'center',
  },
  flameWrap: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: 30,
  },
  flameGlow: {
    position: 'absolute',
    bottom: -4,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,200,80,0.5)',
  },
  flameOuter: {
    width: 12,
    height: 20,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    backgroundColor: '#FF9A1F',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 3,
  },
  flameInner: {
    width: 6,
    height: 10,
    borderRadius: 3,
    backgroundColor: '#FFF4B8',
  },
  smoke: {
    position: 'absolute',
    bottom: 34,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(230,220,235,0.8)',
  },
  wick: {
    width: 2,
    height: 5,
    backgroundColor: '#3A2A20',
  },
  candle: {
    width: 12,
    height: 34,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    overflow: 'hidden',
  },
  candleStripe: {
    position: 'absolute',
    top: 6,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: 'rgba(255,20,147,0.45)',
    transform: [{ skewY: '-20deg' }],
  },
  tierTop: {
    height: 62,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  frostingTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    height: 22,
  },
  drip: {
    width: 14,
    borderBottomLeftRadius: 7,
    borderBottomRightRadius: 7,
    backgroundColor: '#FFF0F7',
  },
  tierTopText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 1.5,
    marginTop: 12,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  tierBottom: {
    height: 104,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  frostingBottom: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  dripCream: {
    width: 18,
    borderBottomLeftRadius: 9,
    borderBottomRightRadius: 9,
    backgroundColor: '#FFD1E6',
  },
  cakeName: {
    color: '#FFD700',
    fontWeight: '900',
    fontSize: 30,
    letterSpacing: 4,
    marginTop: 10,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  pearlRow: {
    position: 'absolute',
    bottom: 8,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  pearl: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFF6E0',
  },
  cutLine: {
    position: 'absolute',
    width: 2,
    backgroundColor: 'rgba(80,0,40,0.55)',
  },
  knife: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    alignItems: 'center',
    zIndex: 5,
  },
  knifeHandle: {
    width: 16,
    height: 52,
    borderRadius: 6,
    backgroundColor: '#5A2E1A',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  knifeRivet: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E8C77A',
  },
  knifeBolster: {
    width: 20,
    height: 6,
    borderRadius: 2,
    backgroundColor: '#B8B8C8',
  },
  knifeBlade: {
    width: 14,
    height: 96,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 14,
  },
  confettiOrigin: {
    position: 'absolute',
    top: '45%',
    alignSelf: 'center',
    width: 1,
    height: 1,
    zIndex: 10,
  },
  confetti: {
    position: 'absolute',
  },
  messageBox: {
    marginTop: 6,
    alignItems: 'center',
    paddingHorizontal: 24,
    minHeight: 64,
  },
  messageText: {
    color: '#FFD700',
    fontWeight: '900',
    fontSize: 22,
    textAlign: 'center',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  messageSubText: {
    color: '#FFB3D9',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
    textAlign: 'center',
  },
  cutButton: {
    marginTop: 12,
    borderRadius: 30,
    shadowColor: '#FF1493',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 8,
  },
  cutButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 30,
  },
  cutButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 0.4,
  },
  hint: {
    color: '#CC88AA',
    fontSize: 12,
    marginTop: 10,
    textAlign: 'center',
  },
});
