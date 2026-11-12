import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

const { width: SCREEN_W } = Dimensions.get('window');
const CAKE_W = Math.min(SCREEN_W * 0.72, 280);
const HALF_W = CAKE_W / 2;
const TOP_TIER_W = CAKE_W * 0.66;
const TOP_TIER_H = 72;
const BOTTOM_TIER_H = 92;
const PLATE_H = 14;
const CAKE_H = TOP_TIER_H + BOTTOM_TIER_H + PLATE_H;
const CANDLE_AREA_H = 58;
const STAGE_W = CAKE_W + 60;
const STAGE_H = CAKE_H + CANDLE_AREA_H + 90;
const CAKE_TOP = STAGE_H - CAKE_H - 10;
const CAKE_CENTER_Y = CAKE_TOP + CAKE_H / 2;
const USE_NATIVE = Platform.OS !== 'web';

const CONFETTI_COLORS = ['#FF1493', '#FFD700', '#FF69B4', '#FFFFFF', '#B388FF', '#FF8A80', '#FFB6D9'];
const SPRINKLES = [
  { x: 0.12, y: 0.62, c: '#FFD700', r: 12 },
  { x: 0.26, y: 0.78, c: '#FFFFFF', r: -20 },
  { x: 0.4, y: 0.66, c: '#B388FF', r: 35 },
  { x: 0.6, y: 0.8, c: '#FFD700', r: -10 },
  { x: 0.74, y: 0.64, c: '#FFFFFF', r: 25 },
  { x: 0.88, y: 0.76, c: '#B388FF', r: -30 },
];
const DRIPS = [0.08, 0.2, 0.33, 0.47, 0.6, 0.74, 0.87];

type Phase = 'idle' | 'cutting' | 'done';

interface Particle {
  id: number;
  progress: Animated.Value;
  dx: number;
  peak: number;
  fall: number;
  spin: number;
  color: string;
  heart: boolean;
  size: number;
}

interface RisingHeart {
  id: number;
  progress: Animated.Value;
  x: number;
  sway: number;
  size: number;
  color: string;
  duration: number;
  delay: number;
}

function haptic(kind: 'light' | 'success') {
  if (Platform.OS === 'web') return;
  if (kind === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}

function CakeBody() {
  return (
    <View style={styles.cakeBody}>
      {/* Top tier */}
      <View style={[styles.tier, styles.topTier]}>
        <LinearGradient colors={['#FFC6E2', '#FF9FCB']} style={StyleSheet.absoluteFill} />
        <View style={styles.frosting} />
        {DRIPS.slice(1, 6).map((x, i) => (
          <View key={i} style={[styles.drip, { left: `${x * 100}%`, height: 10 + (i % 3) * 6 }]} />
        ))}
        <Text style={styles.topTierText}>Arya</Text>
      </View>

      {/* Bottom tier */}
      <View style={[styles.tier, styles.bottomTier]}>
        <LinearGradient colors={['#FF5FAE', '#E0287F']} style={StyleSheet.absoluteFill} />
        <View style={styles.frosting} />
        {DRIPS.map((x, i) => (
          <View key={i} style={[styles.drip, { left: `${x * 100}%`, height: 12 + ((i * 2) % 3) * 7 }]} />
        ))}
        {SPRINKLES.map((s, i) => (
          <View
            key={i}
            style={[
              styles.sprinkle,
              { left: `${s.x * 100}%`, top: `${s.y * 100}%`, backgroundColor: s.c, transform: [{ rotate: `${s.r}deg` }] },
            ]}
          />
        ))}
        <Text style={styles.bottomTierText}>Happy Birthday</Text>
      </View>

      {/* Plate */}
      <LinearGradient colors={['#FFE29A', '#E8B04B']} style={styles.plate} />
    </View>
  );
}

function CutFace({ side }: { side: 'left' | 'right' }) {
  return (
    <View style={[styles.cutFace, side === 'left' ? { right: 0 } : { left: 0 }]}>
      <View style={[styles.cutLayer, { top: 0, height: TOP_TIER_H, left: side === 'left' ? 0 : undefined }]}>
        <View style={styles.sponge} />
        <View style={styles.jam} />
        <View style={styles.sponge} />
      </View>
      <View style={[styles.cutLayer, { top: TOP_TIER_H, height: BOTTOM_TIER_H }]}>
        <View style={styles.sponge} />
        <View style={styles.jam} />
        <View style={styles.sponge} />
        <View style={styles.jam} />
        <View style={styles.sponge} />
      </View>
    </View>
  );
}

function Candle({
  flicker,
  flameOut,
  smoke,
}: {
  flicker: Animated.Value;
  flameOut: Animated.Value;
  smoke: Animated.Value;
}) {
  const flameScale = Animated.multiply(flicker, flameOut);
  return (
    <View style={styles.candleWrap}>
      <Animated.View
        style={[
          styles.smoke,
          {
            opacity: smoke.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.55, 0] }),
            transform: [
              { translateY: smoke.interpolate({ inputRange: [0, 1], outputRange: [0, -44] }) },
              { translateX: smoke.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 5, -3] }) },
              { scale: smoke.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.8] }) },
            ],
          },
        ]}
      />
      <Animated.View style={[styles.flameGlow, { opacity: flameOut, transform: [{ scale: flameScale }] }]} />
      <Animated.View style={[styles.flame, { opacity: flameOut, transform: [{ scaleY: flameScale }, { scaleX: flameOut }] }]}>
        <View style={styles.flameCore} />
      </Animated.View>
      <View style={styles.wick} />
      <LinearGradient colors={['#FFFFFF', '#FFD1E8']} style={styles.candleStick}>
        <View style={styles.candleStripe} />
        <View style={[styles.candleStripe, { top: 14 }]} />
      </LinearGradient>
    </View>
  );
}

function Knife() {
  return (
    <View style={styles.knife}>
      <View style={styles.knifeHandle}>
        <View style={styles.rivet} />
        <View style={[styles.rivet, { marginTop: 10 }]} />
      </View>
      <View style={styles.knifeBolster} />
      <LinearGradient colors={['#FFFFFF', '#C9D3DF', '#EEF2F7']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.knifeBlade} />
    </View>
  );
}

export default function CakeAnimation() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [particles, setParticles] = useState<Particle[]>([]);
  const [hearts, setHearts] = useState<RisingHeart[]>([]);

  const float = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const buttonPulse = useRef(new Animated.Value(0)).current;
  const flickers = useRef([0, 1, 2].map(() => new Animated.Value(1))).current;
  const flameOuts = useRef([0, 1, 2].map(() => new Animated.Value(1))).current;
  const smokes = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const candlesOpacity = useRef(new Animated.Value(1)).current;
  const knife = useRef(new Animated.Value(0)).current;
  const knifeSlice = useRef(new Animated.Value(0)).current;
  const knifeExit = useRef(new Animated.Value(0)).current;
  const cutLine = useRef(new Animated.Value(0)).current;
  const split = useRef(new Animated.Value(0)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const message = useRef(new Animated.Value(0)).current;
  const buttonOpacity = useRef(new Animated.Value(1)).current;
  const heartLoops = useRef<Animated.CompositeAnimation[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const loops: Animated.CompositeAnimation[] = [
      Animated.loop(
        Animated.sequence([
          Animated.timing(float, { toValue: 1, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
          Animated.timing(float, { toValue: 0, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
        ]),
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(glow, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
          Animated.timing(glow, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
        ]),
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(buttonPulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: USE_NATIVE }),
          Animated.timing(buttonPulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: USE_NATIVE }),
        ]),
      ),
      ...flickers.map((f, i) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(i * 130),
            Animated.timing(f, { toValue: 0.82, duration: 260 + i * 40, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
            Animated.timing(f, { toValue: 1.08, duration: 320 + i * 30, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
            Animated.timing(f, { toValue: 0.92, duration: 240, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
            Animated.timing(f, { toValue: 1, duration: 280, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE }),
          ]),
        ),
      ),
    ];
    loops.forEach((l) => l.start());
    const pendingTimers = timers.current;
    const pendingHearts = heartLoops.current;
    return () => {
      loops.forEach((l) => l.stop());
      pendingHearts.forEach((l) => l.stop());
      pendingTimers.forEach(clearTimeout);
    };
  }, [float, glow, buttonPulse, flickers]);

  const burstConfetti = useCallback(() => {
    const next: Particle[] = Array.from({ length: 44 }, (_, i) => {
      const angle = (i / 44) * Math.PI * 2 + Math.random() * 0.3;
      const power = 70 + Math.random() * 110;
      return {
        id: Date.now() + i,
        progress: new Animated.Value(0),
        dx: Math.cos(angle) * power,
        peak: -(60 + Math.random() * 120) + Math.sin(angle) * 30,
        fall: 90 + Math.random() * 120,
        spin: (Math.random() > 0.5 ? 1 : -1) * (180 + Math.random() * 540),
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        heart: i % 4 === 0,
        size: 7 + Math.random() * 7,
      };
    });
    setParticles(next);
    Animated.stagger(
      8,
      next.map((p) =>
        Animated.timing(p.progress, {
          toValue: 1,
          duration: 1700 + Math.random() * 700,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE,
        }),
      ),
    ).start(() => setParticles([]));
  }, []);

  const startRisingHearts = useCallback(() => {
    const next: RisingHeart[] = Array.from({ length: 9 }, (_, i) => ({
      id: i,
      progress: new Animated.Value(0),
      x: (i / 8 - 0.5) * CAKE_W * 0.9,
      sway: 8 + Math.random() * 14,
      size: 14 + Math.random() * 14,
      color: i % 3 === 0 ? '#FFD700' : i % 2 === 0 ? '#FF69B4' : '#FF1493',
      duration: 3200 + Math.random() * 1800,
      delay: i * 380,
    }));
    setHearts(next);
    heartLoops.current = next.map((h) => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(h.delay),
          Animated.timing(h.progress, { toValue: 1, duration: h.duration, easing: Easing.out(Easing.sin), useNativeDriver: USE_NATIVE }),
          Animated.timing(h.progress, { toValue: 0, duration: 0, useNativeDriver: USE_NATIVE }),
        ]),
      );
      loop.start();
      return loop;
    });
  }, []);

  const handleCut = useCallback(() => {
    if (phase !== 'idle') return;
    setPhase('cutting');
    haptic('light');

    Animated.timing(buttonOpacity, { toValue: 0, duration: 250, useNativeDriver: USE_NATIVE }).start();

    const blowOut = Animated.stagger(
      140,
      flameOuts.map((f, i) =>
        Animated.parallel([
          Animated.timing(f, { toValue: 0, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: USE_NATIVE }),
          Animated.timing(smokes[i], { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE }),
        ]),
      ),
    );

    Animated.sequence([
      blowOut,
      Animated.timing(candlesOpacity, { toValue: 0, duration: 380, easing: Easing.inOut(Easing.quad), useNativeDriver: USE_NATIVE }),
      Animated.timing(knife, { toValue: 1, duration: 760, easing: Easing.out(Easing.cubic), useNativeDriver: USE_NATIVE }),
      Animated.delay(160),
      Animated.parallel([
        Animated.timing(knifeSlice, { toValue: 1, duration: 560, easing: Easing.inOut(Easing.cubic), useNativeDriver: USE_NATIVE }),
        Animated.timing(cutLine, { toValue: 1, duration: 560, easing: Easing.inOut(Easing.cubic), useNativeDriver: USE_NATIVE }),
      ]),
    ]).start(() => {
      haptic('success');
      burstConfetti();

      Animated.parallel([
        Animated.timing(knifeExit, { toValue: 1, duration: 520, easing: Easing.in(Easing.cubic), useNativeDriver: USE_NATIVE }),
        Animated.spring(split, { toValue: 1, friction: 5, tension: 60, useNativeDriver: USE_NATIVE }),
        Animated.sequence([
          Animated.timing(flash, { toValue: 1, duration: 140, useNativeDriver: USE_NATIVE }),
          Animated.timing(flash, { toValue: 0, duration: 700, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE }),
        ]),
      ]).start();

      timers.current.push(
        setTimeout(() => {
          setPhase('done');
          startRisingHearts();
          Animated.spring(message, { toValue: 1, friction: 6, tension: 70, useNativeDriver: USE_NATIVE }).start();
        }, 450),
      );
    });
  }, [phase, buttonOpacity, flameOuts, smokes, candlesOpacity, knife, knifeSlice, cutLine, knifeExit, split, flash, message, burstConfetti, startRisingHearts]);

  const handleReset = useCallback(() => {
    haptic('light');
    heartLoops.current.forEach((l) => l.stop());
    heartLoops.current = [];
    setHearts([]);
    setParticles([]);
    Animated.parallel([
      Animated.timing(message, { toValue: 0, duration: 250, useNativeDriver: USE_NATIVE }),
      Animated.spring(split, { toValue: 0, friction: 7, tension: 50, useNativeDriver: USE_NATIVE }),
      Animated.timing(cutLine, { toValue: 0, duration: 300, useNativeDriver: USE_NATIVE }),
    ]).start(() => {
      [knife, knifeSlice, knifeExit, ...smokes].forEach((v) => v.setValue(0));
      flameOuts.forEach((f) => f.setValue(0));
      setPhase('idle');
      Animated.parallel([
        Animated.timing(candlesOpacity, { toValue: 1, duration: 400, useNativeDriver: USE_NATIVE }),
        Animated.timing(buttonOpacity, { toValue: 1, duration: 400, useNativeDriver: USE_NATIVE }),
        Animated.stagger(
          120,
          flameOuts.map((f) => Animated.spring(f, { toValue: 1, friction: 4, useNativeDriver: USE_NATIVE })),
        ),
      ]).start();
    });
  }, [message, split, cutLine, knife, knifeSlice, knifeExit, smokes, flameOuts, candlesOpacity, buttonOpacity]);

  const floatY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
  const leftX = split.interpolate({ inputRange: [0, 1], outputRange: [0, -18] });
  const rightX = split.interpolate({ inputRange: [0, 1], outputRange: [0, 18] });
  const leftRot = split.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] });
  const rightRot = split.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '4deg'] });

  const knifeTranslateX = knife.interpolate({ inputRange: [0, 1], outputRange: [120, 0] });
  const knifeTranslateY = Animated.add(
    Animated.add(
      knife.interpolate({ inputRange: [0, 1], outputRange: [-80, 0] }),
      knifeSlice.interpolate({ inputRange: [0, 1], outputRange: [0, CAKE_H * 0.72] }),
    ),
    knifeExit.interpolate({ inputRange: [0, 1], outputRange: [0, -CAKE_H * 1.4] }),
  );
  const knifeRotate = knife.interpolate({ inputRange: [0, 1], outputRange: ['32deg', '0deg'] });
  const knifeOpacity = Animated.multiply(
    knife.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
    knifeExit.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] }),
  );

  const isCutting = phase !== 'idle';

  return (
    <View style={styles.container}>
      <View style={styles.stage}>
        {/* Glow */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.glow,
            {
              opacity: Animated.add(
                glow.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
                flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.8] }),
              ),
              transform: [
                { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.12] }) },
              ],
            },
          ]}
        />

        {/* Rising hearts */}
        {hearts.map((h) => (
          <Animated.Text
            key={h.id}
            pointerEvents="none"
            style={[
              styles.risingHeart,
              {
                fontSize: h.size,
                color: h.color,
                left: STAGE_W / 2 - 8 + h.x,
                opacity: h.progress.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 0.9, 0] }),
                transform: [
                  { translateX: h.progress.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, h.sway, 0, -h.sway, 0] }) },
                  { translateY: h.progress.interpolate({ inputRange: [0, 1], outputRange: [0, -STAGE_H * 0.85] }) },
                  { scale: h.progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.4, 1, 0.8] }) },
                ],
              },
            ]}
          >
            {'\u2665'}
          </Animated.Text>
        ))}

        {/* Cake with candles, floating */}
        <Animated.View style={[styles.cakeGroup, { transform: [{ translateY: floatY }] }]}>
          <Animated.View style={[styles.candlesRow, { opacity: candlesOpacity }]}>
            {flickers.map((f, i) => (
              <Candle key={i} flicker={f} flameOut={flameOuts[i]} smoke={smokes[i]} />
            ))}
          </Animated.View>

          <View style={styles.cakeHalves}>
            <Animated.View style={[styles.half, { transform: [{ translateX: leftX }, { rotate: leftRot }] }]}>
              <View style={[styles.halfInner, { left: 0 }]}>
                <CakeBody />
              </View>
              <Animated.View style={{ opacity: split, ...StyleSheet.absoluteFillObject }}>
                <CutFace side="left" />
              </Animated.View>
            </Animated.View>
            <Animated.View style={[styles.half, { transform: [{ translateX: rightX }, { rotate: rightRot }] }]}>
              <View style={[styles.halfInner, { left: -HALF_W }]}>
                <CakeBody />
              </View>
              <Animated.View style={{ opacity: split, ...StyleSheet.absoluteFillObject }}>
                <CutFace side="right" />
              </Animated.View>
            </Animated.View>

            {/* Glowing slice line */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.cutLine,
                {
                  opacity: Animated.multiply(cutLine, split.interpolate({ inputRange: [0, 0.4], outputRange: [1, 0], extrapolate: 'clamp' })),
                  transform: [
                    { translateY: cutLine.interpolate({ inputRange: [0, 1], outputRange: [-(CAKE_H - PLATE_H) / 2, 0] }) },
                    { scaleY: cutLine },
                  ],
                },
              ]}
            />
          </View>
        </Animated.View>

        {/* Knife */}
        {isCutting && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.knifeWrap,
              {
                opacity: knifeOpacity,
                transform: [{ translateX: knifeTranslateX }, { translateY: knifeTranslateY }, { rotate: knifeRotate }],
              },
            ]}
          >
            <Knife />
          </Animated.View>
        )}

        {/* Confetti */}
        {particles.map((p) => {
          const style = {
            opacity: p.progress.interpolate({ inputRange: [0, 0.05, 0.75, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: p.progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
              { translateY: p.progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, p.peak, p.peak + p.fall] }) },
              { rotate: p.progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
            ],
          };
          return p.heart ? (
            <Animated.Text key={p.id} pointerEvents="none" style={[styles.particle, { color: p.color, fontSize: p.size * 2 }, style]}>
              {'\u2665'}
            </Animated.Text>
          ) : (
            <Animated.View
              key={p.id}
              pointerEvents="none"
              style={[styles.particle, { width: p.size, height: p.size * 0.55, backgroundColor: p.color, borderRadius: 2 }, style]}
            />
          );
        })}
      </View>

      {/* Action area */}
      <View style={styles.actionArea}>
        {phase !== 'done' && (
          <Animated.View
            style={{
              opacity: buttonOpacity,
              transform: [{ scale: buttonPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }],
            }}
          >
            <TouchableOpacity
              onPress={handleCut}
              activeOpacity={0.85}
              disabled={isCutting}
              accessibilityRole="button"
              accessibilityLabel="Blow the candles and cut the birthday cake"
            >
              <LinearGradient colors={['#FF4FA3', '#FF1493', '#C2185B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cutButton}>
                <Text style={styles.cutButtonText}>Make a wish & cut the cake</Text>
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>
        )}

        {phase === 'done' && (
          <Animated.View
            style={[
              styles.messageBox,
              {
                opacity: message,
                transform: [
                  { scale: message.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) },
                  { translateY: message.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) },
                ],
              },
            ]}
          >
            <Text style={styles.messageText}>Happy Birthday, my Arya!</Text>
            <Text style={styles.messageSubText}>
              May every wish you just made come true. I love you more than all the cake in the world.
            </Text>
            <TouchableOpacity onPress={handleReset} style={styles.againButton} accessibilityRole="button">
              <Text style={styles.againText}>Light the candles again</Text>
            </TouchableOpacity>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
    alignItems: 'center',
  },
  glow: {
    position: 'absolute',
    top: CAKE_CENTER_Y - CAKE_W * 0.65,
    width: CAKE_W * 1.3,
    height: CAKE_W * 1.3,
    borderRadius: CAKE_W,
    backgroundColor: 'rgba(255, 20, 147, 0.16)',
  },
  cakeGroup: {
    position: 'absolute',
    top: CAKE_TOP - CANDLE_AREA_H,
    width: CAKE_W,
    alignItems: 'center',
  },
  candlesRow: {
    height: CANDLE_AREA_H,
    width: TOP_TIER_W,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'flex-end',
  },
  candleWrap: {
    alignItems: 'center',
    width: 24,
  },
  smoke: {
    position: 'absolute',
    top: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(220,210,230,0.8)',
  },
  flameGlow: {
    position: 'absolute',
    top: -4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,200,80,0.35)',
  },
  flame: {
    width: 11,
    height: 18,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    backgroundColor: '#FFB300',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 2,
  },
  flameCore: {
    width: 5,
    height: 8,
    borderRadius: 3,
    backgroundColor: '#FFF8E1',
  },
  wick: {
    width: 2,
    height: 4,
    backgroundColor: '#4E342E',
  },
  candleStick: {
    width: 10,
    height: 28,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    overflow: 'hidden',
  },
  candleStripe: {
    position: 'absolute',
    top: 4,
    left: -2,
    width: 14,
    height: 4,
    backgroundColor: '#FF69B4',
    transform: [{ rotate: '-25deg' }],
  },
  cakeHalves: {
    width: CAKE_W,
    height: CAKE_H,
    flexDirection: 'row',
  },
  half: {
    width: HALF_W,
    height: CAKE_H,
    overflow: 'hidden',
  },
  halfInner: {
    position: 'absolute',
    top: 0,
    width: CAKE_W,
    height: CAKE_H,
  },
  cakeBody: {
    width: CAKE_W,
    height: CAKE_H,
    alignItems: 'center',
  },
  tier: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTier: {
    width: TOP_TIER_W,
    height: TOP_TIER_H,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  bottomTier: {
    width: CAKE_W - 12,
    height: BOTTOM_TIER_H,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  frosting: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 12,
    backgroundColor: '#FFF0F6',
  },
  drip: {
    position: 'absolute',
    top: 8,
    width: 10,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
    backgroundColor: '#FFF0F6',
  },
  sprinkle: {
    position: 'absolute',
    width: 8,
    height: 3,
    borderRadius: 2,
  },
  topTierText: {
    marginTop: 10,
    color: '#A0105A',
    fontWeight: '800',
    fontSize: 22,
    letterSpacing: 3,
  },
  bottomTierText: {
    marginTop: 4,
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 1.5,
    textShadowColor: 'rgba(120,0,60,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  plate: {
    width: CAKE_W,
    height: PLATE_H,
    borderRadius: PLATE_H / 2,
  },
  cutFace: {
    position: 'absolute',
    top: 0,
    width: 7,
    height: TOP_TIER_H + BOTTOM_TIER_H,
  },
  cutLayer: {
    position: 'absolute',
    width: 7,
    left: 0,
    paddingTop: 12,
  },
  sponge: {
    flex: 1,
    backgroundColor: '#FFE7C2',
  },
  jam: {
    height: 4,
    backgroundColor: '#E91E63',
  },
  cutLine: {
    position: 'absolute',
    left: HALF_W - 1.5,
    top: 0,
    width: 3,
    height: CAKE_H - PLATE_H,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
    shadowColor: '#FFD700',
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  knifeWrap: {
    position: 'absolute',
    top: CAKE_TOP - 150,
    alignItems: 'center',
  },
  knife: {
    alignItems: 'center',
  },
  knifeHandle: {
    width: 16,
    height: 50,
    borderRadius: 7,
    backgroundColor: '#7B3F1E',
    alignItems: 'center',
    paddingTop: 12,
  },
  rivet: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#FFD27A',
  },
  knifeBolster: {
    width: 20,
    height: 6,
    borderRadius: 2,
    backgroundColor: '#B0BEC5',
  },
  knifeBlade: {
    width: 20,
    height: 96,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 3,
  },
  particle: {
    position: 'absolute',
    top: CAKE_CENTER_Y,
    left: STAGE_W / 2,
  },
  risingHeart: {
    position: 'absolute',
    top: CAKE_TOP,
    left: STAGE_W / 2 - 8,
  },
  actionArea: {
    minHeight: 130,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 12,
  },
  cutButton: {
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 30,
    shadowColor: '#FF1493',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 14,
    elevation: 8,
  },
  cutButtonText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 0.4,
  },
  messageBox: {
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  messageText: {
    color: '#FFD700',
    fontWeight: '800',
    fontSize: 22,
    textAlign: 'center',
  },
  messageSubText: {
    color: '#FFB3D9',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    textAlign: 'center',
  },
  againButton: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,105,180,0.5)',
  },
  againText: {
    color: '#FF9FCB',
    fontSize: 13,
    fontWeight: '600',
  },
});
