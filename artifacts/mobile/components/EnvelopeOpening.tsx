/**
 * EnvelopeOpening
 * Professional 4-phase animation:
 *   1. Envelope scales in with wax seal
 *   2. Seal pulses → flap lifts open (3-D rotateX around fold line)
 *   3. Letter paper rises from inside the envelope
 *   4. Everything fades out → onDone() is called → letter content slides in
 */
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

const { width: SW } = Dimensions.get('window');
const ENV_W = Math.min(SW * 0.68, 260);
const ENV_H = ENV_W * 0.72;
const FLAP_H = ENV_H * 0.44;   // flap triangle height
const BODY_H = ENV_H - FLAP_H;  // rectangle below fold

// ─── helpers ──────────────────────────────────────────────────────────────────
// Rotate around the BOTTOM EDGE of the flap (= fold line between flap & body).
// Standard RN transform pivot is center; we shift it with translate-rotate-translate.
function flapTransform(rotX: Animated.AnimatedInterpolation<string>) {
  return [
    { perspective: 900 },
    { translateY: FLAP_H / 2 },   // move pivot to bottom edge
    { rotateX: rotX },
    { translateY: -FLAP_H / 2 },
  ];
}

interface Props {
  title: string;
  letterNum: number;
  onDone: () => void;
}

export default function EnvelopeOpening({ title, letterNum, onDone }: Props) {
  // ---------- animated values ----------
  const envScale    = useRef(new Animated.Value(0.75)).current;
  const envOpacity  = useRef(new Animated.Value(0)).current;

  const sealScale   = useRef(new Animated.Value(1)).current;
  const sealOpacity = useRef(new Animated.Value(1)).current;

  const flapAngle   = useRef(new Animated.Value(0)).current;   // 0 → 1
  const flapOpacity = useRef(new Animated.Value(1)).current;

  const paperY      = useRef(new Animated.Value(0)).current;   // 0 → 1 (rises)
  const paperOp     = useRef(new Animated.Value(0)).current;

  const exitOp      = useRef(new Animated.Value(1)).current;
  const exitScale   = useRef(new Animated.Value(1)).current;

  // ---------- derived interpolations ----------
  const rotX = flapAngle.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-180deg'],
  });

  // Hide back face of flap after it passes 90°
  const flapFaceOp = flapAngle.interpolate({
    inputRange: [0, 0.48, 0.52, 1],
    outputRange: [1, 1, 0, 0],
  });

  const paperTranslateY = paperY.interpolate({
    inputRange: [0, 1],
    outputRange: [4, -(FLAP_H + 28)],
  });

  // ---------- sequence ----------
  useEffect(() => {
    const dur  = (ms: number) => ms;
    const ease = Easing.out(Easing.cubic);

    Animated.sequence([
      // Phase 1 — envelope appears
      Animated.parallel([
        Animated.timing(envScale,   { toValue: 1,   duration: dur(450), easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }),
        Animated.timing(envOpacity, { toValue: 1,   duration: dur(380), easing: ease, useNativeDriver: true }),
      ]),

      // small pause while user registers the envelope
      Animated.delay(320),

      // Phase 2 — seal pulses then flap lifts
      Animated.sequence([
        // seal pulse
        Animated.sequence([
          Animated.timing(sealScale, { toValue: 1.25, duration: dur(110), useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 0.85, duration: dur(90),  useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 1.10, duration: dur(80),  useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 1,    duration: dur(70),  useNativeDriver: true }),
        ]),
        Animated.delay(80),
        // seal fades while flap opens
        Animated.parallel([
          Animated.timing(sealOpacity, { toValue: 0, duration: dur(280), useNativeDriver: true }),
          Animated.timing(flapAngle,   { toValue: 1, duration: dur(650), easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(flapOpacity, { toValue: 0, duration: dur(700), useNativeDriver: true }),
        ]),
      ]),

      Animated.delay(80),

      // Phase 3 — letter paper rises out of envelope
      Animated.parallel([
        Animated.timing(paperY,  { toValue: 1, duration: dur(680), easing: ease, useNativeDriver: true }),
        Animated.timing(paperOp, { toValue: 1, duration: dur(500), easing: ease, useNativeDriver: true }),
      ]),

      Animated.delay(520),

      // Phase 4 — whole scene fades out → content reveals
      Animated.parallel([
        Animated.timing(exitOp,    { toValue: 0,    duration: dur(380), easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(exitScale, { toValue: 0.88, duration: dur(380), useNativeDriver: true }),
      ]),
    ]).start(() => onDone());
  }, []);

  return (
    <Animated.View
      style={[
        styles.scene,
        { opacity: exitOp, transform: [{ scale: exitScale }] },
      ]}
    >
      {/* ── Envelope wrapper ─────────────────────────────────────── */}
      <Animated.View
        style={[
          styles.envelopeWrap,
          { opacity: envOpacity, transform: [{ scale: envScale }] },
        ]}
      >
        {/* --- flap (triangle at top, rotates around fold line) --- */}
        <Animated.View
          style={[
            styles.flapWrap,
            {
              opacity: flapFaceOp,
              transform: flapTransform(rotX),
            },
          ]}
        >
          {/* Downward-pointing triangle using border trick */}
          <View style={styles.flapTriangle} />
          {/* decorative fold lines on flap */}
          <View style={styles.flapLineLeft} />
          <View style={styles.flapLineRight} />
        </Animated.View>

        {/* --- envelope body --- */}
        <View style={styles.body}>
          {/* decorative V lines at bottom of body (envelope folds) */}
          <View style={styles.bodyLineLeft} />
          <View style={styles.bodyLineRight} />

          {/* wax seal */}
          <Animated.View
            style={[
              styles.seal,
              { opacity: sealOpacity, transform: [{ scale: sealScale }] },
            ]}
          >
            <Text style={styles.sealText}>💌</Text>
          </Animated.View>

          {/* letter paper rising from inside */}
          <Animated.View
            style={[
              styles.paper,
              {
                opacity: paperOp,
                transform: [{ translateY: paperTranslateY }],
              },
            ]}
          >
            <View style={styles.paperLines}>
              <View style={[styles.paperLine, { width: '80%' }]} />
              <View style={[styles.paperLine, { width: '65%' }]} />
              <View style={[styles.paperLine, { width: '75%' }]} />
              <Text style={styles.paperDear}>Dear Arya,</Text>
              <View style={[styles.paperLine, { width: '60%', marginTop: 6 }]} />
            </View>
          </Animated.View>
        </View>
      </Animated.View>

      {/* label below */}
      <Animated.Text style={[styles.label, { opacity: envOpacity }]}>
        Letter #{letterNum}
      </Animated.Text>
      <Animated.Text style={[styles.sublabel, { opacity: envOpacity }]}>
        {title}
      </Animated.Text>
    </Animated.View>
  );
}

// ─── styles ──────────────────────────────────────────────────────────────────
const ENV_BORDER = '#7B1060';
const ENV_BODY   = '#3A0050';
const ENV_FLAP   = '#5A0878';

const styles = StyleSheet.create({
  scene: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  envelopeWrap: {
    width: ENV_W,
    // total height = flap + body; overflow visible so paper can rise above
    alignItems: 'center',
  },

  // ── flap ──────────────────────────────────────────────────────
  flapWrap: {
    width: ENV_W,
    height: FLAP_H,
    // keep at z-index above body
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  flapTriangle: {
    width: 0,
    height: 0,
    borderLeftWidth: ENV_W / 2,
    borderRightWidth: ENV_W / 2,
    borderTopWidth: FLAP_H,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: ENV_FLAP,
    // rounded hint via borderRadius doesn't apply to borders, but looks fine
  },
  flapLineLeft: {
    position: 'absolute',
    top: 2,
    left: 2,
    width: ENV_W / 2 - 4,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.18)',
    transform: [{ rotate: '38deg' }],
  },
  flapLineRight: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: ENV_W / 2 - 4,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.18)',
    transform: [{ rotate: '-38deg' }],
  },

  // ── body ──────────────────────────────────────────────────────
  body: {
    width: ENV_W,
    height: BODY_H,
    backgroundColor: ENV_BODY,
    borderWidth: 1.5,
    borderColor: ENV_BORDER,
    borderTopWidth: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  bodyLineLeft: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: ENV_W / 2,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.15)',
    transform: [{ rotate: '-38deg' }, { translateY: -10 }],
  },
  bodyLineRight: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: ENV_W / 2,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.15)',
    transform: [{ rotate: '38deg' }, { translateY: -10 }],
  },

  // ── seal ──────────────────────────────────────────────────────
  seal: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#1A0030',
    borderWidth: 2,
    borderColor: '#FF1493',
    alignItems: 'center',
    justifyContent: 'center',
    // absolute so it stays centered when paper rises behind it
    position: 'absolute',
    alignSelf: 'center',
  },
  sealText: {
    fontSize: 28,
  },

  // ── rising paper ──────────────────────────────────────────────
  paper: {
    position: 'absolute',
    bottom: 0,
    width: ENV_W - 24,
    height: BODY_H + FLAP_H - 16,
    backgroundColor: '#FFF8F0',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    padding: 14,
    zIndex: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  paperLines: {
    marginTop: 12,
    gap: 8,
  },
  paperLine: {
    height: 8,
    backgroundColor: '#EEDD99',
    borderRadius: 4,
  },
  paperDear: {
    fontSize: 11,
    color: '#AA7733',
    fontStyle: 'italic',
    marginTop: 4,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },

  // ── labels ────────────────────────────────────────────────────
  label: {
    color: '#FF1493',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 22,
    letterSpacing: 0.5,
  },
  sublabel: {
    color: '#FFD700',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
});
