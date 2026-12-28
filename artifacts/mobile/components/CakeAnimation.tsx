import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAudioPlayer } from 'expo-audio';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { stopTrackedAnimations as stopAnimationSet } from '@/modules/adaptive-performance/src/animationRegistry';
import { beginForegroundAudio, registerForegroundAudioStopper } from '@/context/AudioCoordinator';
import SectionSoundtrackBar from '@/components/audio/SectionSoundtrackBar';

const BIRTHDAY_PIANO = require('../assets/audio/happy-birthday-piano.wav');
const CAKE_ARTWORK = require('../assets/images/cartoon-birthday-cake.png');
const { width: SCREEN_W } = Dimensions.get('window');
const USE_NATIVE = Platform.OS !== 'web';

const CAKE_W = Math.min(SCREEN_W * 0.86, 340);
const TOP_TIER_W = CAKE_W * 0.66;
const TOP_TIER_L = (CAKE_W - TOP_TIER_W) / 2;
const TIERS_H = CAKE_W * (644 / 846);
const TOP_TIER_H = TIERS_H * 0.49;
const BOTTOM_TIER_H = TIERS_H - TOP_TIER_H;
const CANDLE_AREA_H = 56;
const HEADROOM = 92;
const SLICE_DROP = 46;
const PLATE_H = 16;
const STAGE_W = CAKE_W + 44;
const STAGE_H = HEADROOM + CANDLE_AREA_H + TIERS_H + PLATE_H + SLICE_DROP + 26;
const CAKE_TOP = HEADROOM + CANDLE_AREA_H;
const CAKE_LEFT = (STAGE_W - CAKE_W) / 2;
const CUT_A = CAKE_W * 0.39;
const CUT_B = CAKE_W * 0.61;
const KNIFE_W = 20;
const KNIFE_H = 152;
const BURST_X = STAGE_W / 2;
const BURST_Y = CAKE_TOP + 24;

const CONFETTI_COLORS = ['#FF1493', '#FFD700', '#FF69B4', '#FFFFFF', '#B388FF', '#FF8A80', '#FFB6D9'];
const SPARKLE_SPOTS = [
  { x: 0.06, y: 0.42, s: 14, c: '#FFD700' },
  { x: 0.94, y: 0.38, s: 12, c: '#FFB6D9' },
  { x: 0.14, y: 0.24, s: 10, c: '#FFFFFF' },
  { x: 0.86, y: 0.2, s: 15, c: '#FFD700' },
  { x: 0.02, y: 0.68, s: 11, c: '#FF69B4' },
  { x: 0.98, y: 0.64, s: 13, c: '#FFFFFF' },
  { x: 0.3, y: 0.12, s: 9, c: '#FFB6D9' },
  { x: 0.7, y: 0.1, s: 11, c: '#FFFFFF' },
  { x: 0.08, y: 0.86, s: 9, c: '#FFD700' },
  { x: 0.92, y: 0.84, s: 10, c: '#FF69B4' },
];
const FIREWORKS = [
  { x: 0.18, y: 0.2, color: '#FFD700', delay: 0 },
  { x: 0.82, y: 0.16, color: '#FF69B4', delay: 260 },
  { x: 0.5, y: 0.05, color: '#FFFFFF', delay: 520 },
];
const FIREWORK_RAYS = 12;
const MESSAGE_WORDS = ['Happy', 'Birthday,', 'my', 'Arya!'];

type Phase = 'idle' | 'wishing' | 'cutting' | 'done';

interface Particle {
  id: number;
  progress: Animated.Value;
  dx: number;
  peak: number;
  fall: number;
  spin: number;
  color: string;
  kind: 'rect' | 'heart' | 'star';
  size: number;
  duration: number;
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

function haptic(kind: 'light' | 'medium' | 'success') {
  if (Platform.OS === 'web') return;
  if (kind === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  else if (kind === 'medium') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}

function timing(
  value: Animated.Value,
  toValue: number,
  duration: number,
  easing: (t: number) => number = Easing.inOut(Easing.cubic),
) {
  return Animated.timing(value, { toValue, duration, easing, useNativeDriver: USE_NATIVE });
}


const CakeTiers = React.memo(function CakeTiers() {
  return (
    <View style={styles.cakeArtworkWrap}>
      <Image
        source={CAKE_ARTWORK}
        resizeMode="stretch"
        accessible={false}
        style={styles.cakeArtwork}
      />
      <Text pointerEvents="none" style={[styles.cakePlaque, styles.namePlaque]}>
        Arya
      </Text>
      <Text pointerEvents="none" style={[styles.cakePlaque, styles.birthdayPlaque]}>
        Happy Birthday
      </Text>
    </View>
  );
});

function CutFace({ edge }: { edge: 'left' | 'right' }) {
  return (
    <View style={[styles.cutFace, edge === 'left' ? { left: 0 } : { right: 0 }]}>
      <View style={[styles.cutLayer, { top: 12, height: TOP_TIER_H - 14 }]}>
        <View style={styles.sponge} />
        <View style={styles.jam} />
        <View style={styles.cream} />
        <View style={styles.sponge} />
      </View>
      <View style={[styles.cutLayer, { top: TOP_TIER_H + 12, height: BOTTOM_TIER_H - 16 }]}>
        <View style={styles.sponge} />
        <View style={styles.jam} />
        <View style={styles.cream} />
        <View style={styles.sponge} />
        <View style={styles.jam} />
        <View style={styles.sponge} />
      </View>
    </View>
  );
}

function CakePiece({
  start,
  end,
  edges,
  reveal,
  style,
}: {
  start: number;
  end: number;
  edges: ('left' | 'right')[];
  reveal: Animated.Value;
  style?: object;
}) {
  return (
    <Animated.View style={[styles.piece, { left: CAKE_LEFT + start, width: end - start }, style]}>
      <View style={[styles.pieceInner, { left: -start }]}>
        <CakeTiers />
      </View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: reveal }]}>
        {edges.map((e) => (
          <CutFace key={e} edge={e} />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

function Candle({
  flicker,
  flameOut,
  smoke,
  bend,
  stripe,
}: {
  flicker: Animated.Value;
  flameOut: Animated.Value;
  smoke: Animated.Value;
  bend: Animated.Value;
  stripe: string;
}) {
  const flameScale = Animated.multiply(flicker, flameOut);
  return (
    <View style={styles.candleWrap}>
      <Animated.View
        style={[
          styles.smoke,
          {
            opacity: smoke.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.6, 0] }),
            transform: [
              { translateY: smoke.interpolate({ inputRange: [0, 1], outputRange: [0, -56] }) },
              { translateX: smoke.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [0, 6, -4, 3] }) },
              { scale: smoke.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.2] }) },
            ],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.flameGlow,
          {
            opacity: Animated.multiply(flameOut, flicker.interpolate({ inputRange: [0.8, 1.1], outputRange: [0.6, 1] })),
            transform: [{ scale: flameScale }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.flame,
          {
            opacity: flameOut,
            transform: [
              { translateX: bend.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) },
              { rotate: bend.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-32deg'] }) },
              { scaleY: flameScale },
              { scaleX: flameOut },
            ],
          },
        ]}
      >
        <LinearGradient colors={['#FFF59D', '#FFB300', '#FF6F00']} style={styles.flameFill} />
        <View style={styles.flameCore} />
      </Animated.View>
      <View style={styles.wick} />
      <LinearGradient colors={['#FFFFFF', '#FFE3F1']} style={styles.candleStick}>
        {[2, 12, 22].map((t) => (
          <View key={t} style={[styles.candleStripe, { top: t, backgroundColor: stripe }]} />
        ))}
      </LinearGradient>
    </View>
  );
}

function Knife({ gleam }: { gleam: Animated.Value }) {
  return (
    <View style={styles.knife}>
      <LinearGradient colors={['#A0522D', '#6D3517']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.knifeHandle}>
        <View style={styles.rivet} />
        <View style={[styles.rivet, { marginTop: 10 }]} />
      </LinearGradient>
      <LinearGradient colors={['#FFE8A3', '#C9A04B']} style={styles.knifeBolster} />
      <View style={styles.knifeBladeWrap}>
        <LinearGradient
          colors={['#FFFFFF', '#C9D3DF', '#EEF2F7']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View
          style={[
            styles.knifeGleam,
            { transform: [{ translateY: gleam.interpolate({ inputRange: [0, 1], outputRange: [-40, 110] }) }, { rotate: '-30deg' }] },
          ]}
        />
      </View>
    </View>
  );
}

function Sparkle({ spot, index, active }: { spot: (typeof SPARKLE_SPOTS)[number]; index: number; active: boolean }) {
  const twinkle = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(index * 170),
        timing(twinkle, 1, 900 + (index % 4) * 220, Easing.inOut(Easing.sin)),
        timing(twinkle, 0, 900 + (index % 3) * 260, Easing.inOut(Easing.sin)),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, twinkle, index]);
  return (
    <Animated.Text
      pointerEvents="none"
      style={[
        styles.sparkle,
        {
          left: spot.x * STAGE_W - spot.s / 2,
          top: spot.y * (CAKE_TOP + TIERS_H) + 20,
          fontSize: spot.s,
          color: spot.c,
          opacity: twinkle.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }),
          transform: [
            { scale: twinkle.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.25] }) },
            { rotate: twinkle.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) },
          ],
        },
      ]}
    >
      {'\u2726'}
    </Animated.Text>
  );
}

function Firework({ progress, x, y, color }: { progress: Animated.Value; x: number; y: number; color: string }) {
  return (
    <View pointerEvents="none" style={[styles.fireworkOrigin, { left: x * STAGE_W, top: y * STAGE_H + 40 }]}>
      {Array.from({ length: FIREWORK_RAYS }, (_, i) => {
        const angle = (i / FIREWORK_RAYS) * Math.PI * 2;
        const r = 44;
        return (
          <Animated.View
            key={i}
            style={[
              styles.fireworkDot,
              {
                backgroundColor: color,
                opacity: progress.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 0.8, 0] }),
                transform: [
                  { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * r] }) },
                  { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * r + 10] }) },
                  { scale: progress.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1.2, 0.3] }) },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

export default function CakeAnimation({
  active = true,
  onPhaseChange,
}: {
  active?: boolean;
  onPhaseChange?: (phase: Phase) => void;
}) {
  const { width: viewportWidth } = useWindowDimensions();
  const { animationDurationScale, appForeground, confettiStaggerScale, effectMultiplier, heartDelayScale } = useAdaptivePerformance();
  const stageScale = Math.min(1, (viewportWidth - 24) / STAGE_W);
  const [phase, setPhase] = useState<Phase>('idle');
  const celebratedRef = useRef(false);
  const [showSlices, setShowSlices] = useState(false);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [hearts, setHearts] = useState<RisingHeart[]>([]);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const pianoActiveRef = useRef(false);
  const endForegroundAudioRef = useRef<(() => void) | null>(null);

  const float = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const buttonPulse = useRef(new Animated.Value(0)).current;
  const flickers = useRef([0, 1, 2].map(() => new Animated.Value(1))).current;
  const flameOuts = useRef([0, 1, 2].map(() => new Animated.Value(1))).current;
  const smokes = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const bend = useRef(new Animated.Value(0)).current;
  const candlesOpacity = useRef(new Animated.Value(1)).current;
  const wish = useRef(new Animated.Value(0)).current;
  const knifeX = useRef(new Animated.Value(STAGE_W + 40)).current;
  const knifeY = useRef(new Animated.Value(CAKE_TOP - 80)).current;
  const knifeRot = useRef(new Animated.Value(1)).current;
  const knifeOpacity = useRef(new Animated.Value(0)).current;
  const gleam = useRef(new Animated.Value(0)).current;
  const cutA = useRef(new Animated.Value(0)).current;
  const cutB = useRef(new Animated.Value(0)).current;
  const separate = useRef(new Animated.Value(0)).current;
  const slice = useRef(new Animated.Value(0)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const fireworks = useRef(FIREWORKS.map(() => new Animated.Value(0))).current;
  const words = useRef(MESSAGE_WORDS.map(() => new Animated.Value(0))).current;
  const subMessage = useRef(new Animated.Value(0)).current;
  const buttonOpacity = useRef(new Animated.Value(1)).current;

  const floatLoop = useRef<Animated.CompositeAnimation | null>(null);
  const heartLoops = useRef<Animated.CompositeAnimation[]>([]);
  const activeAnimations = useRef(new Set<Animated.CompositeAnimation>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const mounted = useRef(true);

  const runAnimation = useCallback((
    animation: Animated.CompositeAnimation,
    onComplete?: (result: { finished: boolean }) => void,
  ) => {
    activeAnimations.current.add(animation);
    animation.start((result) => {
      activeAnimations.current.delete(animation);
      if (mounted.current) onComplete?.(result);
    });
    return animation;
  }, []);

  const stopTrackedAnimations = useCallback(() => {
    stopAnimationSet(activeAnimations.current);
  }, []);
  const birthdayPlayer = useAudioPlayer(BIRTHDAY_PIANO, {
    updateInterval: 300,
    downloadFirst: Platform.OS !== 'web',
  });

  const finishForegroundAudio = useCallback(() => {
    pianoActiveRef.current = false;
    const endAudio = endForegroundAudioRef.current;
    endForegroundAudioRef.current = null;
    endAudio?.();
  }, []);

  useEffect(() => {
    try {
      birthdayPlayer.loop = false;
      birthdayPlayer.volume = 0.72;
      birthdayPlayer.clearLockScreenControls?.();
      birthdayPlayer.setActiveForLockScreen?.(false);
    } catch {
      // audio configuration fallback
    }

    const subscription = birthdayPlayer.addListener?.('playbackStatusUpdate', (status) => {
      if (pianoActiveRef.current && (status.didJustFinish || (status.playbackState === 'ended' && !status.playing))) {
        finishForegroundAudio();
      }
    });

    return () => {
      subscription?.remove?.();
      finishForegroundAudio();
    };
  }, [birthdayPlayer, finishForegroundAudio]);

  useEffect(() => {
    return registerForegroundAudioStopper(() => {
      pianoActiveRef.current = false;
      endForegroundAudioRef.current = null;
      try {
        birthdayPlayer.pause();
        void birthdayPlayer.seekTo(0).catch(() => undefined);
      } catch {
        // audio stop fallback
      }
    });
  }, [birthdayPlayer]);

  const playBirthdayPiano = useCallback(() => {
    pianoActiveRef.current = true;
    endForegroundAudioRef.current?.();
    endForegroundAudioRef.current = beginForegroundAudio();
    try {
      birthdayPlayer.volume = 0.72;
      if (birthdayPlayer.currentTime > 0.2) {
        void birthdayPlayer
          .seekTo(0)
          .then(() => {
            if (pianoActiveRef.current) birthdayPlayer.play();
          })
          .catch(() => {
            if (pianoActiveRef.current) birthdayPlayer.play();
          });
      } else {
        birthdayPlayer.play();
      }
    } catch {
      finishForegroundAudio();
    }
  }, [birthdayPlayer, finishForegroundAudio]);

  const stopBirthdayPiano = useCallback(() => {
    const wasPlaying = pianoActiveRef.current || Boolean(birthdayPlayer.playing) || birthdayPlayer.currentTime > 0.05;
    finishForegroundAudio();
    if (!wasPlaying) return;
    try {
      birthdayPlayer.pause();
      void birthdayPlayer.seekTo(0).catch(() => undefined);
    } catch {
      // audio stop fallback
    }
  }, [birthdayPlayer, finishForegroundAudio]);

  const startFloat = useCallback(() => {
    floatLoop.current?.stop();
    floatLoop.current = Animated.loop(
      Animated.sequence([
        timing(float, 1, 2000, Easing.inOut(Easing.sin)),
        timing(float, 0, 2000, Easing.inOut(Easing.sin)),
      ]),
    );
    floatLoop.current.start();
  }, [float]);

  const stopAndReset = useCallback((resetVisualState: boolean) => {
    mounted.current = false;
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    heartLoops.current.forEach((loop) => loop.stop());
    heartLoops.current = [];
    floatLoop.current?.stop();
    floatLoop.current = null;
    stopTrackedAnimations();
    stopBirthdayPiano();

    if (!resetVisualState || phaseRef.current === 'idle') return;
    float.setValue(0);
    glow.setValue(0);
    buttonPulse.setValue(0);
    flickers.forEach((value) => value.setValue(1));
    flameOuts.forEach((value) => value.setValue(1));
    smokes.forEach((value) => value.setValue(0));
    bend.setValue(0);
    candlesOpacity.setValue(1);
    wish.setValue(0);
    knifeX.setValue(STAGE_W + 40);
    knifeY.setValue(CAKE_TOP - 80);
    knifeRot.setValue(1);
    knifeOpacity.setValue(0);
    gleam.setValue(0);
    cutA.setValue(0);
    cutB.setValue(0);
    separate.setValue(0);
    slice.setValue(0);
    flash.setValue(0);
    ring.setValue(0);
    fireworks.forEach((value) => value.setValue(0));
    words.forEach((value) => value.setValue(0));
    subMessage.setValue(0);
    buttonOpacity.setValue(1);
    setParticles((prev) => (prev.length ? [] : prev));
    setHearts((prev) => (prev.length ? [] : prev));
    setShowSlices(false);
    setPhase('idle');
  }, [bend, buttonOpacity, buttonPulse, candlesOpacity, cutA, cutB, flickers, flameOuts, float, fireworks, flash, gleam, glow, heartLoops, knifeOpacity, knifeRot, knifeX, knifeY, ring, separate, slice, smokes, stopBirthdayPiano, stopTrackedAnimations, subMessage, wish, words]);

  useEffect(() => {
    if (!active || !appForeground) {
      stopAndReset(true);
      return;
    }
    mounted.current = true;
    return () => stopAndReset(false);
  }, [active, appForeground, stopAndReset]);

  useEffect(() => {
    if (!active || !appForeground) return;
    const loops: Animated.CompositeAnimation[] = [
      Animated.loop(
        Animated.sequence([
          timing(glow, 1, 2400, Easing.inOut(Easing.sin)),
          timing(glow, 0, 2400, Easing.inOut(Easing.sin)),
        ]),
      ),
      Animated.loop(
        Animated.sequence([
          timing(buttonPulse, 1, 1200, Easing.inOut(Easing.quad)),
          timing(buttonPulse, 0, 1200, Easing.inOut(Easing.quad)),
        ]),
      ),
      ...flickers.map((f, i) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(i * 130),
            timing(f, 0.84, 260 + i * 40, Easing.inOut(Easing.sin)),
            timing(f, 1.08, 320 + i * 30, Easing.inOut(Easing.sin)),
            timing(f, 0.93, 240, Easing.inOut(Easing.sin)),
            timing(f, 1, 280, Easing.inOut(Easing.sin)),
          ]),
        ),
      ),
    ];
    loops.forEach((loop) => loop.start());
    startFloat();
    return () => {
      loops.forEach((loop) => loop.stop());
      floatLoop.current?.stop();
    };
  }, [active, appForeground, glow, buttonPulse, flickers, startFloat]);

  const later = useCallback((fn: () => void, ms: number) => {
    let timer: ReturnType<typeof setTimeout>;
    timer = setTimeout(() => {
      timers.current.delete(timer);
      if (mounted.current) fn();
    }, ms);
    timers.current.add(timer);
  }, []);

  const burstConfetti = useCallback(() => {
    const count = Math.max(18, Math.round(56 * effectMultiplier));
    const next: Particle[] = Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const power = 80 + Math.random() * 120;
      return {
        id: Date.now() + i,
        progress: new Animated.Value(0),
        dx: Math.cos(angle) * power,
        peak: -(70 + Math.random() * 130) + Math.sin(angle) * 30,
        fall: 110 + Math.random() * 140,
        spin: (Math.random() > 0.5 ? 1 : -1) * (180 + Math.random() * 540),
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        kind: i % 5 === 0 ? 'heart' : i % 7 === 0 ? 'star' : 'rect',
        size: 7 + Math.random() * 7,
        duration: 1900 + Math.random() * 900,
      };
    });
    setParticles(next);
    runAnimation(
      Animated.stagger(
        Math.max(1, Math.round(6 * confettiStaggerScale)),
        next.map((p) => timing(p.progress, 1, p.duration, Easing.out(Easing.quad))),
      ),
      ({ finished }) => {
        if (finished && mounted.current) setParticles([]);
      },
    );
  }, [effectMultiplier, runAnimation, confettiStaggerScale]);

  const startRisingHearts = useCallback(() => {
    const heartCount = Math.max(4, Math.round(10 * effectMultiplier));
    const next: RisingHeart[] = Array.from({ length: heartCount }, (_, i) => ({
      id: i,
      progress: new Animated.Value(0),
      x: (i / Math.max(heartCount - 1, 1) - 0.5) * CAKE_W,
      sway: 8 + Math.random() * 14,
      size: 14 + Math.random() * 14,
      color: i % 3 === 0 ? '#FFD700' : i % 2 === 0 ? '#FF69B4' : '#FF1493',
      duration: (3400 + Math.random() * 1800) * animationDurationScale,
      delay: Math.round(i * 340 * heartDelayScale),
    }));
    setHearts(next);
    heartLoops.current = next.map((h) => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(h.delay),
          timing(h.progress, 1, h.duration, Easing.out(Easing.sin)),
          timing(h.progress, 0, 0),
        ]),
      );
      runAnimation(loop);
      return loop;
    });
  }, [runAnimation, animationDurationScale, effectMultiplier, heartDelayScale]);

  const celebrate = useCallback(() => {
    haptic('success');
    burstConfetti();
    ring.setValue(0);
    fireworks.forEach((f) => f.setValue(0));

    runAnimation(Animated.parallel([
      Animated.spring(separate, { toValue: 1, friction: 6, tension: 50, useNativeDriver: USE_NATIVE }),
      Animated.sequence([
        Animated.delay(120),
        Animated.spring(slice, { toValue: 1, friction: 7, tension: 40, useNativeDriver: USE_NATIVE }),
      ]),
      Animated.sequence([
        timing(flash, 1, 160, Easing.out(Easing.quad)),
        timing(flash, 0, 900, Easing.out(Easing.quad)),
      ]),
      timing(ring, 1, 1100, Easing.out(Easing.cubic)),
      ...fireworks.map((f, i) =>
        Animated.sequence([Animated.delay(300 + FIREWORKS[i].delay), timing(f, 1, 1300, Easing.out(Easing.cubic))]),
      ),
    ]));

    later(() => {
      if (celebratedRef.current) return;
      celebratedRef.current = true;
      setPhase('done');
      onPhaseChange?.('done');
      startRisingHearts();
      runAnimation(Animated.sequence([
        Animated.stagger(
          160,
          words.map((w) => Animated.spring(w, { toValue: 1, friction: 6, tension: 80, useNativeDriver: USE_NATIVE })),
        ),
        timing(subMessage, 1, 600, Easing.out(Easing.cubic)),
      ]));
    }, 650);
  }, [burstConfetti, ring, fireworks, separate, slice, flash, later, startRisingHearts, words, subMessage, runAnimation, onPhaseChange]);

  const handleCut = useCallback(() => {
    if (!active || !appForeground || phase !== 'idle') return;
    setPhase('wishing');
    playBirthdayPiano();
    later(() => {
      if (pianoActiveRef.current) finishForegroundAudio();
    }, 10500);
    haptic('light');

    let completionHandled = false;
    let cutSequence: Animated.CompositeAnimation | null = null;
    const finishCut = (forceEnd = false) => {
      if (completionHandled || !mounted.current) return;
      completionHandled = true;
      if (forceEnd) {
        cutSequence?.stop();
        cutA.setValue(1);
        cutB.setValue(1);
      }
      setShowSlices(true);
      runAnimation(Animated.parallel([
        timing(knifeX, STAGE_W + 60, 700, Easing.in(Easing.cubic)),
        timing(knifeY, CAKE_TOP - 140, 700, Easing.in(Easing.cubic)),
        timing(knifeRot, -1, 700, Easing.in(Easing.cubic)),
        timing(knifeOpacity, 0, 700, Easing.in(Easing.quad)),
      ]));
      celebrate();
    };

    floatLoop.current?.stop();
    runAnimation(timing(float, 0, 400));
    runAnimation(timing(buttonOpacity, 0, 300));

    const blowOut = Animated.parallel([
      timing(bend, 1, 420, Easing.out(Easing.quad)),
      Animated.stagger(
        160,
        flameOuts.map((f, i) =>
          Animated.parallel([
            timing(f, 0, 360, Easing.in(Easing.quad)),
            timing(smokes[i], 1, 950, Easing.out(Easing.quad)),
          ]),
        ),
      ),
    ]);

    const knifeCut = (cut: Animated.Value, angle: number) =>
      Animated.parallel([
        timing(knifeY, CAKE_TOP + TIERS_H + 14, 700, Easing.inOut(Easing.cubic)),
        timing(cut, 1, 700, Easing.inOut(Easing.cubic)),
        timing(knifeRot, angle, 260, Easing.inOut(Easing.quad)),
      ]);

    cutSequence = Animated.sequence([
      timing(wish, 1, 520, Easing.out(Easing.cubic)),
      Animated.delay(1200),
      blowOut,
      Animated.delay(220),
      Animated.parallel([
        timing(wish, 0, 420),
        timing(candlesOpacity, 0, 420, Easing.inOut(Easing.quad)),
        timing(knifeOpacity, 1, 340),
        timing(knifeX, CAKE_LEFT + CUT_A, 720, Easing.out(Easing.cubic)),
        timing(knifeY, CAKE_TOP - 8, 720, Easing.out(Easing.cubic)),
        timing(knifeRot, 0, 720, Easing.out(Easing.back(1.2))),
      ]),
      timing(gleam, 1, 420, Easing.inOut(Easing.quad)),
      knifeCut(cutA, 0.08),
      Animated.delay(180),
      Animated.parallel([
        timing(knifeY, CAKE_TOP + 8, 460, Easing.inOut(Easing.cubic)),
        timing(knifeX, CAKE_LEFT + CUT_B, 500, Easing.inOut(Easing.cubic)),
        timing(knifeRot, -0.12, 500, Easing.inOut(Easing.cubic)),
      ]),
      knifeCut(cutB, -0.06),
      Animated.delay(180),
    ]);
    runAnimation(cutSequence, ({ finished }) => {
      finishCut(!finished);
    });
    later(() => {
      if (completionHandled) return;
      console.warn('[v0] Cake cut animation timed out; completing the cut safely');
      finishCut(true);
    }, 12000);

    later(() => {
      setPhase('cutting');
    }, 1800);
    later(() => haptic('medium'), 4500);
  }, [active, appForeground, phase, float, buttonOpacity, bend, flameOuts, smokes, knifeY, knifeX, knifeRot, knifeOpacity, wish, candlesOpacity, gleam, cutA, cutB, later, celebrate, playBirthdayPiano, stopBirthdayPiano, runAnimation]);

  const handleReset = useCallback(() => {
    if (!active || !appForeground) return;
    void stopBirthdayPiano();
    haptic('light');
    heartLoops.current.forEach((l) => l.stop());
    heartLoops.current = [];
    setHearts([]);
    setParticles([]);
    runAnimation(Animated.parallel([
      ...words.map((w) => timing(w, 0, 250)),
      timing(subMessage, 0, 250),
      Animated.spring(slice, { toValue: 0, friction: 8, tension: 50, useNativeDriver: USE_NATIVE }),
      Animated.sequence([
        Animated.delay(200),
        Animated.spring(separate, { toValue: 0, friction: 8, tension: 50, useNativeDriver: USE_NATIVE }),
      ]),
      timing(cutA, 0, 400),
      timing(cutB, 0, 400),
    ]), () => {
      if (!mounted.current) return;
      setShowSlices(false);
      [gleam, bend, ring, ...smokes, ...fireworks].forEach((v) => v.setValue(0));
      knifeX.setValue(STAGE_W + 40);
      knifeY.setValue(CAKE_TOP - 80);
      knifeRot.setValue(1);
      knifeOpacity.setValue(0);
      flameOuts.forEach((f) => f.setValue(0));
      celebratedRef.current = false;
      setPhase('idle');
      onPhaseChange?.('idle');
      startFloat();
      runAnimation(Animated.parallel([
        timing(candlesOpacity, 1, 450),
        timing(buttonOpacity, 1, 450),
        Animated.stagger(
          140,
          flameOuts.map((f) => Animated.spring(f, { toValue: 1, friction: 4, useNativeDriver: USE_NATIVE })),
        ),
      ]));
    });
  }, [active, appForeground, words, subMessage, slice, separate, cutA, cutB, gleam, bend, ring, smokes, fireworks, knifeX, knifeY, knifeRot, knifeOpacity, flameOuts, startFloat, candlesOpacity, buttonOpacity, stopBirthdayPiano, runAnimation]);

  const floatY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -7] });
  const knifeRotate = knifeRot.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-40deg', '0deg', '36deg'] });
  const busy = phase === 'wishing' || phase === 'cutting';

  const cutLineStyle = (cut: Animated.Value, x: number) => ({
    left: CAKE_LEFT + x - 1.5,
    opacity:
      phase === 'done'
        ? 0
        : Animated.multiply(cut, separate.interpolate({ inputRange: [0, 0.3], outputRange: [1, 0], extrapolate: 'clamp' })),
    transform: [
      { translateY: cut.interpolate({ inputRange: [0, 1], outputRange: [-TIERS_H / 2, 0] }) },
      { scaleY: cut },
    ],
  });
  const cutGlowStyle = (cut: Animated.Value, x: number) => ({
    ...cutLineStyle(cut, x),
    left: CAKE_LEFT + x - 10,
  });
  const cutFlareStyle = (cut: Animated.Value, x: number) => ({
    left: CAKE_LEFT + x - 10,
    opacity:
      phase === 'done'
        ? 0
        : cut.interpolate({
            inputRange: [0, 0.015, 0.1, 0.88, 1],
            outputRange: [0, 1, 0.92, 0.7, 0],
            extrapolate: 'clamp',
          }),
    transform: [
      { translateY: cut.interpolate({ inputRange: [0, 1], outputRange: [0, TIERS_H] }) },
      { scale: cut.interpolate({ inputRange: [0, 0.05, 0.3, 1], outputRange: [0.4, 1.5, 1.1, 0.3], extrapolate: 'clamp' }) },
    ],
  });

  return (
    <View style={styles.container}>
      <View style={[styles.stage, { transform: [{ scale: stageScale }] }]}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.glow,
            {
              opacity: Animated.add(
                glow.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
                flash.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
              ),
              transform: [
                { scale: Animated.add(glow.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.1] }), flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.25] })) },
              ],
            },
          ]}
        />

        {SPARKLE_SPOTS.slice(0, Math.max(4, Math.round(SPARKLE_SPOTS.length * effectMultiplier))).map((spot, i) => (
          <Sparkle key={i} spot={spot} index={i} active={active && appForeground} />
        ))}

        <Animated.View
          pointerEvents="none"
          style={[
            styles.wishBox,
            {
              opacity: wish,
              transform: [
                { translateY: wish.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
                { scale: wish.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
              ],
            },
          ]}
        >
          <Text style={styles.wishText}>Close your eyes, my love...</Text>
          <Text style={styles.wishSub}>and make a wish</Text>
        </Animated.View>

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
                  { translateY: h.progress.interpolate({ inputRange: [0, 1], outputRange: [0, -CAKE_TOP * 0.95] }) },
                  { scale: h.progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.4, 1, 0.8] }) },
                ],
              },
            ]}
          >
            {'\u2665'}
          </Animated.Text>
        ))}

        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: floatY }] }]}>
          <Animated.View style={[styles.candlesRow, { opacity: candlesOpacity }]}>
            {flickers.map((f, i) => (
              <Candle
                key={i}
                flicker={f}
                flameOut={flameOuts[i]}
                smoke={smokes[i]}
                bend={bend}
                stripe={i === 1 ? '#FFD700' : '#FF69B4'}
              />
            ))}
          </Animated.View>

          <LinearGradient colors={['#FFF1C4', '#E8B04B', '#C98F2E']} style={styles.plate}>
            <View style={styles.plateShine} />
          </LinearGradient>

          {showSlices ? (
            <>
              <CakePiece
                start={0}
                end={CUT_A}
                edges={['right']}
                reveal={separate}
                style={{
                  transform:
                    phase === 'done'
                      ? [{ translateX: -14 }, { rotate: '-2.5deg' }]
                      : [
                          { translateX: separate.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) },
                          { rotate: separate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-2.5deg'] }) },
                        ],
                }}
              />
              <CakePiece
                start={CUT_B}
                end={CAKE_W}
                edges={['left']}
                reveal={separate}
                style={{
                  transform:
                    phase === 'done'
                      ? [{ translateX: 14 }, { rotate: '2.5deg' }]
                      : [
                          { translateX: separate.interpolate({ inputRange: [0, 1], outputRange: [0, 14] }) },
                          { rotate: separate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '2.5deg'] }) },
                        ],
                }}
              />
              <CakePiece
                start={CUT_A}
                end={CUT_B}
                edges={['left', 'right']}
                reveal={separate}
                style={[
                  phase === 'done' && styles.slice,
                  {
                    transform:
                      phase === 'done'
                        ? [{ translateX: 18 }, { translateY: SLICE_DROP * 0.7 }, { scale: 1.04 }, { rotate: '-2deg' }]
                        : [
                            { translateX: slice.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) },
                            { translateY: slice.interpolate({ inputRange: [0, 1], outputRange: [0, SLICE_DROP * 0.7] }) },
                            { scale: slice.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) },
                            { rotate: slice.interpolate({ inputRange: [0, 0.6, 1], outputRange: ['0deg', '-3deg', '-2deg'] }) },
                          ],
                  },
                ]}
              />
            </>
          ) : (
            <>
              <View pointerEvents="none" style={styles.wholeCake}>
                <CakeTiers />
              </View>
            </>
          )}
        </Animated.View>

        <Animated.View pointerEvents="none" style={[styles.cutGlow, cutGlowStyle(cutA, CUT_A)]} />
        <Animated.View pointerEvents="none" style={[styles.cutGlow, cutGlowStyle(cutB, CUT_B)]} />
        <Animated.View pointerEvents="none" style={[styles.cutLine, cutLineStyle(cutA, CUT_A)]} />
        <Animated.View pointerEvents="none" style={[styles.cutLine, cutLineStyle(cutB, CUT_B)]} />
        <Animated.View pointerEvents="none" style={[styles.cutFlare, cutFlareStyle(cutA, CUT_A)]} />
        <Animated.View pointerEvents="none" style={[styles.cutFlare, cutFlareStyle(cutB, CUT_B)]} />

        <Animated.View
          pointerEvents="none"
          style={[
            styles.knifeWrap,
            {
              opacity: knifeOpacity,
              transform: [{ translateX: knifeX }, { translateY: knifeY }, { rotate: knifeRotate }],
            },
          ]}
        >
          <Knife gleam={gleam} />
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            {
              opacity: ring.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 0] }),
              transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.2, 3] }) }],
            },
          ]}
        />

        {FIREWORKS.map((f, i) => (
          <Firework key={i} progress={fireworks[i]} x={f.x} y={f.y} color={f.color} />
        ))}

        {particles.map((p) => {
          const motion = {
            opacity: p.progress.interpolate({ inputRange: [0, 0.05, 0.75, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: p.progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
              { translateY: p.progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, p.peak, p.peak + p.fall] }) },
              { rotate: p.progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
            ],
          };
          if (p.kind === 'rect') {
            return (
              <Animated.View
                key={p.id}
                pointerEvents="none"
                style={[styles.particle, { width: p.size, height: p.size * 0.55, backgroundColor: p.color, borderRadius: 2 }, motion]}
              />
            );
          }
          return (
            <Animated.Text
              key={p.id}
              pointerEvents="none"
              style={[styles.particle, { color: p.kind === 'star' ? '#FFD700' : p.color, fontSize: p.size * 2 }, motion]}
            >
              {p.kind === 'star' ? '\u2726' : '\u2665'}
            </Animated.Text>
          );
        })}
      </View>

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
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Make a wish, blow the candles and cut the birthday cake"
            >
              <LinearGradient colors={['#FF4FA3', '#FF1493', '#C2185B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cutButton}>
                <Text style={styles.cutButtonText}>Make a wish & cut the cake</Text>
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>
        )}

        {phase === 'done' && (
          <View style={styles.messageBox}>
            <View style={styles.wordsRow}>
              {MESSAGE_WORDS.map((w, i) => (
                <Animated.Text
                  key={w}
                  style={[
                    styles.messageWord,
                    i === MESSAGE_WORDS.length - 1 && styles.messageName,
                    {
                      opacity: words[i],
                      transform: [
                        { translateY: words[i].interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
                        { scale: words[i].interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
                      ],
                    },
                  ]}
                >
                  {w}
                </Animated.Text>
              ))}
            </View>
            <Animated.View
              style={{
                width: '100%',
                alignSelf: 'stretch',
                alignItems: 'center',
                opacity: subMessage,
                transform: [{ translateY: subMessage.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
              }}
            >
              <Text style={styles.messageSubText}>
                May every wish you just made come true. This first slice is yours, just like my heart.
              </Text>
              <View style={styles.finaleCardWrap}>
                <Text style={styles.finaleHeading} numberOfLines={2}>
                  Birthday Finale
                </Text>
                <Text style={styles.finaleSubheading}>
                  &quot;Our love, our memories, our forever.&quot;
                </Text>
                <SectionSoundtrackBar
                  section="ending"
                  variant="ending"
                  subtitleOverride="Your birthday ending song · Tap play when ready"
                />
              </View>
              <TouchableOpacity onPress={handleReset} style={styles.againButton} accessibilityRole="button">
                <Text style={styles.againText}>Light the candles again</Text>
              </TouchableOpacity>
            </Animated.View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 8,
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
  },
  glow: {
    position: 'absolute',
    left: STAGE_W / 2 - CAKE_W * 0.68,
    top: CAKE_TOP + TIERS_H / 2 - CAKE_W * 0.68,
    width: CAKE_W * 1.36,
    height: CAKE_W * 1.36,
    borderRadius: CAKE_W,
    backgroundColor: 'rgba(255, 20, 147, 0.16)',
  },
  sparkle: {
    position: 'absolute',
  },
  wishBox: {
    position: 'absolute',
    top: 18,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  wishText: {
    color: '#FFE8F0',
    fontSize: 18,
    fontStyle: 'italic',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textShadowColor: 'rgba(255,20,147,0.8)',
    textShadowRadius: 12,
    textShadowOffset: { width: 0, height: 0 },
  },
  wishSub: {
    color: '#FFD700',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 3,
    marginTop: 4,
    textTransform: 'uppercase',
  },
  candlesRow: {
    position: 'absolute',
    top: CAKE_TOP - CANDLE_AREA_H - 4,
    left: CAKE_LEFT + TOP_TIER_L + 10,
    height: CANDLE_AREA_H + 4,
    width: TOP_TIER_W - 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    alignItems: 'flex-end',
  },
  candleWrap: {
    alignItems: 'center',
    width: 26,
  },
  smoke: {
    position: 'absolute',
    top: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(225,215,235,0.8)',
  },
  flameGlow: {
    position: 'absolute',
    top: -8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,200,80,0.32)',
  },
  flame: {
    width: 12,
    height: 20,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 2,
    transformOrigin: 'bottom',
  },
  flameFill: {
    ...StyleSheet.absoluteFill,
  },
  flameCore: {
    width: 5,
    height: 8,
    borderRadius: 3,
    backgroundColor: '#FFFDE7',
  },
  wick: {
    width: 2,
    height: 4,
    backgroundColor: '#4E342E',
  },
  candleStick: {
    width: 10,
    height: 32,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    overflow: 'hidden',
  },
  candleStripe: {
    position: 'absolute',
    left: -2,
    width: 14,
    height: 4,
    transform: [{ rotate: '-25deg' }],
  },
  plate: {
    position: 'absolute',
    top: CAKE_TOP + TIERS_H - 3,
    left: CAKE_LEFT - 12,
    width: CAKE_W + 24,
    height: PLATE_H,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#FFEAA6',
    alignItems: 'center',
    justifyContent: 'flex-start',
    zIndex: 0,
  },
  plateShine: {
    position: 'absolute',
    top: 2,
    left: 22,
    right: 22,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  wholeCake: {
    position: 'absolute',
    top: CAKE_TOP,
    left: CAKE_LEFT,
    width: CAKE_W,
    height: TIERS_H,
  },
  piece: {
    position: 'absolute',
    top: CAKE_TOP,
    height: TIERS_H,
    overflow: 'hidden',
  },
  pieceInner: {
    position: 'absolute',
    top: 0,
    width: CAKE_W,
    height: TIERS_H,
  },
  slice: {
    zIndex: 3,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  cakeArtworkWrap: {
    width: CAKE_W,
    height: TIERS_H,
  },
  cakeArtwork: {
    position: 'absolute',
    width: CAKE_W,
    height: TIERS_H,
  },
  cakePlaque: {
    position: 'absolute',
    left: 0,
    width: CAKE_W,
    fontWeight: '800',
    textAlign: 'center',
    includeFontPadding: false,
  },
  namePlaque: {
    top: TIERS_H * 0.3,
    color: '#A20C56',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    fontSize: CAKE_W * 0.1,
  },
  birthdayPlaque: {
    top: TIERS_H * 0.65,
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: CAKE_W * 0.06,
  },
  cutFace: {
    position: 'absolute',
    top: 0,
    width: 12,
    height: TIERS_H,
  },
  cutLayer: {
    position: 'absolute',
    left: 0,
    width: 12,
    overflow: 'hidden',
    borderRadius: 3,
  },
  sponge: {
    flex: 1,
    backgroundColor: '#FFB4CC',
  },
  jam: {
    height: 5,
    backgroundColor: '#E84D7A',
  },
  cream: {
    height: 4,
    backgroundColor: '#FFF3E8',
  },
  cutGlow: {
    position: 'absolute',
    top: CAKE_TOP,
    width: 20,
    height: TIERS_H,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 90, 174, 0.58)',
    shadowColor: '#FF3FA4',
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 0 12px rgba(255, 80, 180, 0.95), 0 0 28px rgba(255, 190, 80, 0.8)',
        }
      : {}),
    zIndex: 3,
  },
  cutLine: {
    position: 'absolute',
    top: CAKE_TOP,
    width: 5,
    height: TIERS_H,
    borderRadius: 3,
    backgroundColor: '#FFF0E8',
    shadowColor: '#C51D4A',
    shadowOpacity: 1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    zIndex: 4,
  },
  cutFlare: {
    position: 'absolute',
    top: CAKE_TOP - 10,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFF5BC',
    borderWidth: 2,
    borderColor: '#FFFCE7',
    shadowColor: '#FFB51B',
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 0 12px rgba(255, 214, 89, 1), 0 0 24px rgba(255, 110, 39, 0.9)',
        }
      : {}),
    zIndex: 5,
  },
  knifeWrap: {
    position: 'absolute',
    left: -KNIFE_W / 2,
    top: -KNIFE_H,
    width: KNIFE_W,
    height: KNIFE_H,
    zIndex: 5,
  },
  knife: {
    alignItems: 'center',
  },
  knifeHandle: {
    width: 16,
    height: 50,
    borderRadius: 7,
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
    width: 22,
    height: 6,
    borderRadius: 2,
  },
  knifeBladeWrap: {
    width: KNIFE_W,
    height: 96,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 3,
    overflow: 'hidden',
  },
  knifeGleam: {
    position: 'absolute',
    left: -10,
    width: 40,
    height: 10,
    backgroundColor: 'rgba(255,255,255,0.95)',
  },
  ring: {
    position: 'absolute',
    left: BURST_X - 50,
    top: BURST_Y - 50,
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 3,
    borderColor: '#FFD700',
    zIndex: 6,
  },
  fireworkOrigin: {
    position: 'absolute',
    width: 0,
    height: 0,
  },
  fireworkDot: {
    position: 'absolute',
    left: -3,
    top: -3,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  particle: {
    position: 'absolute',
    top: BURST_Y,
    left: BURST_X,
    zIndex: 7,
  },
  risingHeart: {
    position: 'absolute',
    top: CAKE_TOP,
  },
  actionArea: {
    width: '100%',
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 4,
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
    width: '100%',
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  finaleCardWrap: {
    width: '100%',
    alignSelf: 'stretch',
    marginTop: 14,
  },
  finaleHeading: {
    color: '#FFF8FB',
    fontSize: 20,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  finaleSubheading: {
    color: 'rgba(255, 236, 246, 0.72)',
    fontSize: 12.5,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 3,
    paddingHorizontal: 8,
  },
  wordsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'baseline',
    gap: 7,
  },
  messageWord: {
    color: '#FFD700',
    fontWeight: '800',
    fontSize: 24,
    textShadowColor: 'rgba(255,20,147,0.6)',
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 0 },
  },
  messageName: {
    color: '#FF69B4',
    fontSize: 28,
    fontStyle: 'italic',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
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
