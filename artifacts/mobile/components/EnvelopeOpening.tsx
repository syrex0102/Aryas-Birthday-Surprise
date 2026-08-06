/**
 * EnvelopeOpening — Reliable 4-phase animation
 *
 * Phase 1 : Envelope bounces in
 * Phase 2 : Wax seal pulses & pops → hearts float up → flap folds away (scaleY)
 * Phase 3 : Letter paper rises from inside the envelope
 * Phase 4 : Scene fades + shrinks → onDone() fires → letter content appears
 *
 * Design notes that make it work on BOTH iOS & Android:
 *  - scaleY used for flap (not rotateX — Android perspective is flaky)
 *  - pivot correction: translateY = FLAP_H/2 * (1-scale) keeps fold-line fixed
 *  - paper is a SIBLING of the body (not inside it), so overflow:hidden never clips it
 *  - body sits at zIndex 2, paper at zIndex 1  → body background hides paper bottom
 *  - all values use useNativeDriver:true (opacity + transforms only)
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

// ── Layout constants ─────────────────────────────────────────────────────────
const ENV_W  = Math.min(SW * 0.72, 280);
const FLAP_H = Math.round(ENV_W * 0.40);   // triangle height
const BODY_H = Math.round(ENV_W * 0.52);   // rectangle height
const PAPER_W = ENV_W - 20;
const PAPER_H = BODY_H - 8;                // paper sits inside body initially

// ── Floating heart particle ──────────────────────────────────────────────────
const GLYPHS = ['❤️', '💕', '💖', '🌸', '✨'];

function Particle({ offsetX, delay, glyph }: { offsetX: number; delay: number; glyph: string }) {
  const ty  = useRef(new Animated.Value(0)).current;
  const op  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.delay(delay),
      Animated.parallel([
        Animated.timing(op, { toValue: 1,   duration: 150, useNativeDriver: true }),
        Animated.timing(ty, { toValue: -90, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
      Animated.timing(op, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <Animated.Text style={{ position: 'absolute', fontSize: 18, opacity: op, transform: [{ translateY: ty }], left: offsetX }}>
      {glyph}
    </Animated.Text>
  );
}

// ── Main component ───────────────────────────────────────────────────────────
interface Props {
  title: string;
  letterNum: number;
  onDone: () => void;
}

export default function EnvelopeOpening({ title, letterNum, onDone }: Props) {

  // ── Animated values ────────────────────────────────────────────────────────
  const envScale    = useRef(new Animated.Value(0.72)).current;
  const envOpacity  = useRef(new Animated.Value(0)).current;

  const sealScale   = useRef(new Animated.Value(1)).current;
  const sealOpacity = useRef(new Animated.Value(1)).current;

  // flapProgress 0 → 1  (closed → open)
  const flapProgress = useRef(new Animated.Value(0)).current;

  // paperProgress 0 → 1  (hidden inside → risen above)
  const paperProgress = useRef(new Animated.Value(0)).current;
  const paperOpacity  = useRef(new Animated.Value(0)).current;

  const [showParticles, setShowParticles] = React.useState(false);

  const exitOpacity = useRef(new Animated.Value(1)).current;
  const exitScale   = useRef(new Animated.Value(1)).current;

  // ── Derived interpolations ─────────────────────────────────────────────────
  // scaleY: 1 → 0  (flap folds to nothing)
  const flapScaleY = flapProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  // Keep the BOTTOM edge of the flap (= fold line) stationary while scaleY collapses it.
  // Math: when scaleY=s, center of flapWrap (FLAP_H/2) would stay fixed.
  // We need bottom edge (FLAP_H/2 + FLAP_H/2*s) to equal FLAP_H.
  // Required translateY = FLAP_H/2 * (1 - s)  [downward = positive]
  const flapTranslateY = flapProgress.interpolate({ inputRange: [0, 1], outputRange: [0, FLAP_H / 2] });

  // Flap fades out as it collapses so we don't see an ugly thin line
  const flapOpacity = flapProgress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.4, 0] });

  // Paper rises from y=0 (bottom-aligned with body top) to peeking well above
  const paperTranslateY = paperProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -(PAPER_H * 0.72)],
  });

  // ── Animation sequence ─────────────────────────────────────────────────────
  useEffect(() => {
    const easeOut = Easing.out(Easing.cubic);

    Animated.sequence([

      // Phase 1 — envelope bounces in
      Animated.parallel([
        Animated.timing(envScale,   { toValue: 1,   duration: 480, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
        Animated.timing(envOpacity, { toValue: 1,   duration: 350, easing: easeOut, useNativeDriver: true }),
      ]),

      Animated.delay(350),

      // Phase 2 — seal breaks, flap folds away
      Animated.sequence([
        // seal pulse (crack effect)
        Animated.sequence([
          Animated.timing(sealScale, { toValue: 1.30, duration: 100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 0.80, duration: 80,  useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 1.15, duration: 70,  useNativeDriver: true }),
          Animated.timing(sealScale, { toValue: 1.00, duration: 60,  useNativeDriver: true }),
        ]),

        Animated.delay(60),

        // seal disappears + flap folds up simultaneously
        Animated.parallel([
          Animated.timing(sealOpacity,  { toValue: 0, duration: 250, useNativeDriver: true }),
          Animated.timing(flapProgress, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      ]),

      Animated.delay(60),

      // Phase 3 — paper rises
      Animated.parallel([
        Animated.timing(paperOpacity,  { toValue: 1, duration: 350, easing: easeOut, useNativeDriver: true }),
        Animated.timing(paperProgress, { toValue: 1, duration: 750, easing: Easing.out(Easing.back(1.15)), useNativeDriver: true }),
      ]),

      Animated.delay(600),

      // Phase 4 — whole scene shrinks + fades → done
      Animated.parallel([
        Animated.timing(exitOpacity, { toValue: 0,    duration: 400, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(exitScale,   { toValue: 0.85, duration: 400, useNativeDriver: true }),
      ]),

    ]).start(() => onDone());

    // Trigger particles when seal breaks (roughly ~1000ms after mount)
    const particleTimer = setTimeout(() => setShowParticles(true), 990);
    return () => clearTimeout(particleTimer);
  }, []);

  return (
    <Animated.View style={[styles.scene, { opacity: exitOpacity, transform: [{ scale: exitScale }] }]}>

      {/* ── Envelope ────────────────────────────────────────────── */}
      <Animated.View style={[styles.envelopeWrap, { opacity: envOpacity, transform: [{ scale: envScale }] }]}>

        {/* Layer 1 (bottom): paper — sibling of body, NOT inside it */}
        <Animated.View
          style={[
            styles.paper,
            {
              opacity: paperOpacity,
              transform: [{ translateY: paperTranslateY }],
            },
          ]}
        >
          {/* ruled lines */}
          <View style={styles.paperInner}>
            <Text style={styles.paperDear}>Dear Arya,</Text>
            <View style={styles.paperRule} />
            <View style={[styles.paperRule, { width: '78%' }]} />
            <View style={[styles.paperRule, { width: '88%' }]} />
            <View style={[styles.paperRule, { width: '70%' }]} />
            <View style={[styles.paperRule, { width: '82%' }]} />
            <Text style={styles.paperHeart}>💕</Text>
          </View>
        </Animated.View>

        {/* Layer 2: envelope body — covers paper bottom half */}
        <View style={styles.body}>
          {/* V-crease lines */}
          <View style={styles.creaseLeft} />
          <View style={styles.creaseRight} />

          {/* Wax seal */}
          <Animated.View style={[styles.seal, { opacity: sealOpacity, transform: [{ scale: sealScale }] }]}>
            <View style={styles.sealRing}>
              <Text style={styles.sealEmoji}>💌</Text>
            </View>
          </Animated.View>

          {/* Particle burst origin — particles float from seal position */}
          {showParticles && (
            <View style={styles.particleOrigin} pointerEvents="none">
              {GLYPHS.map((g, i) => (
                <Particle
                  key={i}
                  glyph={g}
                  offsetX={-40 + i * 20}
                  delay={i * 70}
                />
              ))}
            </View>
          )}
        </View>

        {/* Layer 3 (top): flap — folds from fold-line upward */}
        <Animated.View
          style={[
            styles.flapWrap,
            {
              opacity: flapOpacity,
              transform: [
                { translateY: flapTranslateY },
                { scaleY: flapScaleY },
              ],
            },
          ]}
        >
          {/* triangle pointing down = closed flap */}
          <View style={styles.flapTriangle} />
          {/* subtle edge highlight on flap */}
          <View style={styles.flapHighlight} />
        </Animated.View>

      </Animated.View>

      {/* ── Labels ──────────────────────────────────────────────── */}
      <Animated.View style={[styles.labelBox, { opacity: envOpacity }]}>
        <Text style={styles.labelNum}>Letter #{letterNum}</Text>
        <Text style={styles.labelTitle} numberOfLines={2}>{title}</Text>
        <Text style={styles.labelHint}>Opening for you…</Text>
      </Animated.View>

    </Animated.View>
  );
}

// ── Styles ───────────────────────────────────────────────────────────────────
const C = {
  body:   '#2E0044',
  bodyBorder: '#8B1A6B',
  flap:   '#4A006E',
  flapEdge: 'rgba(255,20,147,0.35)',
  seal:   '#1A0030',
  sealBorder: '#FF1493',
  paper:  '#FFFBF0',
  paperLine: '#F0DDA0',
  paperText: '#8B6914',
};

const styles = StyleSheet.create({
  scene: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Envelope wrapper ─────────────────────────────────────────────
  envelopeWrap: {
    width: ENV_W,
    height: FLAP_H + BODY_H,
    // overflow visible so paper can emerge above
  },

  // ── Paper (zIndex 1, behind body) ────────────────────────────────
  paper: {
    position: 'absolute',
    bottom: 0,
    left: (ENV_W - PAPER_W) / 2,
    width: PAPER_W,
    height: PAPER_H,
    backgroundColor: C.paper,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    zIndex: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  paperInner: {
    padding: 14,
    paddingTop: 16,
    gap: 10,
  },
  paperDear: {
    fontSize: 13,
    color: C.paperText,
    fontStyle: 'italic',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    marginBottom: 4,
  },
  paperRule: {
    width: '92%',
    height: 7,
    backgroundColor: C.paperLine,
    borderRadius: 4,
  },
  paperHeart: {
    fontSize: 20,
    textAlign: 'center',
    marginTop: 6,
  },

  // ── Body (zIndex 2, covers paper bottom) ─────────────────────────
  body: {
    position: 'absolute',
    top: FLAP_H,
    left: 0,
    width: ENV_W,
    height: BODY_H,
    backgroundColor: C.body,
    borderWidth: 1.5,
    borderTopWidth: 0,
    borderColor: C.bodyBorder,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  creaseLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: ENV_W / 2,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.18)',
    transform: [{ rotate: '32deg' }, { translateY: ENV_W / 4 * 0.6 }],
  },
  creaseRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: ENV_W / 2,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.18)',
    transform: [{ rotate: '-32deg' }, { translateY: ENV_W / 4 * 0.6 }],
  },

  // ── Seal ─────────────────────────────────────────────────────────
  seal: {
    position: 'absolute',
    alignSelf: 'center',
    top: BODY_H / 2 - 34,
    zIndex: 3,
  },
  sealRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: C.seal,
    borderWidth: 2.5,
    borderColor: C.sealBorder,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF1493',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 10,
    elevation: 8,
  },
  sealEmoji: {
    fontSize: 30,
  },

  // ── Particles ────────────────────────────────────────────────────
  particleOrigin: {
    position: 'absolute',
    top: BODY_H / 2 - 20,
    left: ENV_W / 2 - 8,
    zIndex: 5,
  },

  // ── Flap (zIndex 3, above body + paper) ──────────────────────────
  flapWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: ENV_W,
    height: FLAP_H,
    zIndex: 3,
    alignItems: 'center',
  },
  flapTriangle: {
    // downward-pointing triangle using border trick
    width: 0,
    height: 0,
    borderLeftWidth: ENV_W / 2,
    borderRightWidth: ENV_W / 2,
    borderTopWidth: FLAP_H,
    borderStyle: 'solid',
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: C.flap,
  },
  flapHighlight: {
    // thin bright line at the bottom edge of the flap (fold crease)
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: C.flapEdge,
  },

  // ── Labels ───────────────────────────────────────────────────────
  labelBox: {
    marginTop: 28,
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  labelNum: {
    color: '#FF1493',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  labelTitle: {
    color: '#FFD700',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 6,
  },
  labelHint: {
    color: 'rgba(204,136,170,0.7)',
    fontSize: 12,
    fontStyle: 'italic',
  },
});
