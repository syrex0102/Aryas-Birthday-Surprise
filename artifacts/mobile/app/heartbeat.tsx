import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { isGameSfxMuted, playGameSfx } from '@/services/games/gameSfx';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const USE_NATIVE = Platform.OS !== 'web';

interface PulseLogEntry {
  id: string;
  direction: 'sent' | 'received';
  kind: 'heartbeat' | 'hug';
  note?: string;
  atIso: string;
  deliveryNote: string;
}

function HeartbeatContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );
  const theme = useSanctuaryTheme();
  const { tier, appForeground } = useAdaptivePerformance();
  const reduceMotion = useReducedMotion();
  const privateSpace = useOptionalPrivateSpace();

  const [noteText, setNoteText] = useState('');
  const [pulseCount, setPulseCount] = useState(0);
  const [history, setHistory] = useState<PulseLogEntry[]>([]);
  const [hugOverlayVisible, setHugOverlayVisible] = useState(false);
  const [hugOverlayTitle, setHugOverlayTitle] = useState('Sending a Warm Virtual Hug');
  const [hugOverlaySub, setHugOverlaySub] = useState('Feel this gentle embrace across the distance.');
  const [toast, setToast] = useState<string | null>(null);

  const heartScale = useRef(new Animated.Value(1)).current;
  const hugScale = useRef(new Animated.Value(0.82)).current;

  const partnerStatus = useMemo(() => {
    const entries = Object.values(privateSpace?.livePresenceByDeviceId ?? {});
    const now = Date.now();
    const onlineRecent = entries.some((p) => p.online && now - p.atMs < 90_000);
    const stale = entries.some((p) => now - p.atMs >= 90_000);
    if (onlineRecent) return { online: true, label: 'Partner Online · Synchronized Connection', color: '#34D399' };
    if (stale) return { online: false, label: 'Presence Stale · Partner May Be Backgrounded', color: '#FBBF24' };
    return {
      online: false,
      label:
        privateSpace?.connectionState === 'offline'
          ? 'Offline · Reconnect to Send Live Pulses'
          : 'Partner Offline · Waiting for Connection',
      color: '#F472B6',
    };
  }, [privateSpace?.connectionState, privateSpace?.livePresenceByDeviceId]);

  const animateBeat = (doubleBeat: boolean) => {
    if (reduceMotion) return;
    heartScale.setValue(1);
    const seq = [
      Animated.spring(heartScale, { toValue: 1.24, friction: 4, tension: 220, useNativeDriver: USE_NATIVE }),
      Animated.timing(heartScale, { toValue: 1, duration: 150, useNativeDriver: USE_NATIVE }),
    ];
    if (doubleBeat) {
      seq.push(
        Animated.spring(heartScale, { toValue: 1.18, friction: 4, tension: 210, useNativeDriver: USE_NATIVE }),
        Animated.timing(heartScale, { toValue: 1, duration: 220, useNativeDriver: USE_NATIVE }),
      );
    }
    Animated.sequence(seq).start();
  };

  // Gentle synchronized ambient glow when partner is actively connected and screen is focused
  useEffect(() => {
    if (!isFocused || !appForeground || reduceMotion || tier === 'low' || !partnerStatus.online) {
      heartScale.stopAnimation();
      heartScale.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(heartScale, { toValue: 1.07, duration: 550, useNativeDriver: USE_NATIVE }),
        Animated.timing(heartScale, { toValue: 1, duration: 950, useNativeDriver: USE_NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [appForeground, heartScale, isFocused, partnerStatus.online, reduceMotion, tier]);

  // Listen to incoming real-time pulses & virtual hugs via the single existing realtime channel
  useEffect(() => {
    if (!privateSpace?.registerPartnerPulseListener) return;
    return privateSpace.registerPartnerPulseListener((payload) => {
      if (payload.kind === 'hug') {
        if (!isGameSfxMuted()) {
          playGameSfx('victory', 0.4, 25);
        }
        if (Platform.OS === 'android') {
          Vibration.vibrate([0, 90, 60, 140]);
        }
        setHugOverlayTitle('Partner Sent You a Virtual Hug');
        setHugOverlaySub(payload.note?.trim() || 'Wrapped you in warmth right now.');
        setHugOverlayVisible(true);
        hugScale.setValue(0.8);
        if (!reduceMotion) {
          Animated.spring(hugScale, { toValue: 1, friction: 6, useNativeDriver: USE_NATIVE }).start();
        } else {
          hugScale.setValue(1);
        }
        setHistory((prev) => [
          {
            id: `rx-hug-${Date.now()}`,
            direction: 'received',
            kind: 'hug',
            note: payload.note,
            atIso: new Date().toISOString(),
            deliveryNote: 'Received live',
          },
          ...prev.slice(0, 19),
        ]);
        return;
      }

      if (payload.kind === 'heartbeat') {
        animateBeat(true);
        if (Platform.OS !== 'web' && !isGameSfxMuted()) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
        }
        setHistory((prev) => [
          {
            id: `rx-hb-${Date.now()}`,
            direction: 'received',
            kind: 'heartbeat',
            note: payload.note,
            atIso: new Date().toISOString(),
            deliveryNote: 'Received live',
          },
          ...prev.slice(0, 19),
        ]);
      }
    });
  }, [hugScale, privateSpace, reduceMotion]);

  const handleSendPulse = (kind: 'heartbeat' | 'hug') => {
    const cleanNote = noteText.trim();
    const canBroadcast =
      Boolean(privateSpace?.sendPartnerPulse) && privateSpace?.connectionState !== 'offline';

    animateBeat(kind === 'heartbeat');
    if (Platform.OS !== 'web' && !isGameSfxMuted()) {
      if (Platform.OS === 'android') {
        Vibration.vibrate(kind === 'heartbeat' ? [0, 50, 75, 70] : [0, 110, 60, 120]);
      } else {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      }
      if (kind === 'hug') {
        playGameSfx('victory', 0.35, 30);
      }
    }

    if (canBroadcast) {
      privateSpace?.sendPartnerPulse(kind, cleanNote || undefined);
      if (kind === 'hug') {
        void privateSpace?.sendPartnerFeatureNotification?.(
          `hug-${Date.now()}`,
          'heartbeat_hug',
          '/heartbeat',
        );
      }
    }

    const deliveryNote = !canBroadcast
      ? 'Not sent (device offline)'
      : partnerStatus.online
        ? 'Delivered live to connected partner ✓'
        : 'Broadcast sent (partner not currently active)';

    if (kind === 'hug') {
      setHugOverlayTitle('You Sent a Virtual Hug');
      setHugOverlaySub(cleanNote || 'Your embrace was beamed over.');
      setHugOverlayVisible(true);
      hugScale.setValue(0.84);
      if (!reduceMotion) {
        Animated.spring(hugScale, { toValue: 1, friction: 6, useNativeDriver: USE_NATIVE }).start();
      } else {
        hugScale.setValue(1);
      }
    }

    setPulseCount((c) => c + 1);
    setHistory((prev) => [
      {
        id: `tx-${Date.now()}`,
        direction: 'sent',
        kind,
        note: cleanNote || undefined,
        atIso: new Date().toISOString(),
        deliveryNote,
      },
      ...prev.slice(0, 19),
    ]);
    setNoteText('');
    setToast(deliveryNote);
    setTimeout(() => setToast(null), 2600);
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#180529', '#2E093C', '#0A0213'];

  return (
    <LinearGradient colors={bg} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="chevron-back" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.accentPrimary }]}>PLAYFUL COUPLE PRESENCE</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Heartbeat &amp; Hugs</Text>
          </View>
        </View>

        <View style={[styles.statusCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <View style={[styles.statusDot, { backgroundColor: partnerStatus.color }]} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '800' }}>
              {partnerStatus.label}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
              Playful animated connection gesture — not a physiological heart-rate sensor.
            </Text>
          </View>
        </View>

        {toast ? (
          <View style={[styles.toastBanner, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={{ color: theme.accentChipText, fontSize: 12.5, fontWeight: '800' }}>{toast}</Text>
          </View>
        ) : null}

        {/* Central Heartbeat Pulse Stage */}
        <View style={[styles.stageCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => handleSendPulse('heartbeat')}
            accessibilityRole="button"
            accessibilityLabel="Send a heartbeat pulse to your partner"
            style={[styles.heartOrb, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentPrimary }]}
          >
            <Animated.View style={{ transform: [{ scale: heartScale }], alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="heart" size={64} color="#FF4B9E" />
            </Animated.View>
          </TouchableOpacity>

          <Svg width={220} height={42} viewBox="0 0 220 42">
            <Path
              d="M 4 22 L 56 22 L 68 8 L 80 35 L 92 14 L 104 28 L 114 22 L 146 22 L 154 11 L 164 32 L 174 22 L 216 22"
              stroke={partnerStatus.online ? '#FF4B9E' : theme.accentPrimary}
              strokeWidth={2.4}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>

          <Text style={[styles.stageTitle, { color: theme.textPrimary }]}>
            Tap Heart to Send a Pulse
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12.5, textAlign: 'center' }}>
            {pulseCount > 0 ? `Pulses sent this session: ${pulseCount}` : 'Your partner feels an instant lub-dub haptic & glow.'}
          </Text>

          <TextInput
            value={noteText}
            onChangeText={setNoteText}
            placeholder="Optional sweet whisper with your pulse or hug…"
            placeholderTextColor={theme.placeholderText}
            maxLength={90}
            style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
          />

          <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
            <TouchableOpacity
              onPress={() => handleSendPulse('heartbeat')}
              style={[styles.actionBtn, { backgroundColor: theme.accentGradient[0], flex: 1 }]}
            >
              <Ionicons name="pulse" size={16} color={theme.textOnAccent} />
              <Text style={{ color: theme.textOnAccent, fontWeight: '800', fontSize: 13 }}>Send Heartbeat</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleSendPulse('hug')}
              style={[styles.actionBtn, { backgroundColor: '#F5D28A', flex: 1 }]}
            >
              <Ionicons name="sparkles" size={16} color="#1C0929" />
              <Text style={{ color: '#1C0929', fontWeight: '900', fontSize: 13 }}>Send Virtual Hug</Text>
            </TouchableOpacity>
          </View>
        </View>

        {history.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={[styles.eyebrow, { color: theme.textMuted }]}>SESSION ACTIVITY</Text>
            {history.slice(0, 8).map((entry) => (
              <View
                key={entry.id}
                style={[styles.logRow, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
              >
                <Ionicons
                  name={entry.kind === 'hug' ? 'happy-outline' : 'heart'}
                  size={16}
                  color={entry.direction === 'received' ? '#FF4B9E' : theme.goldAccent}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.textPrimary, fontSize: 12.5, fontWeight: '700' }}>
                    {entry.direction === 'received' ? 'Received' : 'Sent'}{' '}
                    {entry.kind === 'hug' ? 'Virtual Hug' : 'Heartbeat Pulse'}
                    {entry.note ? ` · “${entry.note}”` : ''}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>{entry.deliveryNote}</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Dismissible Virtual Hug Embrace Overlay */}
      <Modal
        visible={hugOverlayVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setHugOverlayVisible(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <Animated.View
            style={[
              styles.hugModal,
              {
                backgroundColor: theme.surfaceModalSheet,
                borderColor: '#FF6BB5',
                transform: [{ scale: hugScale }],
              },
            ]}
          >
            <View style={styles.hugRing}>
              <Ionicons name="heart-circle" size={62} color="#FF6BB5" />
            </View>
            <Text style={[styles.stageTitle, { color: theme.textPrimary, fontSize: 20 }]}>{hugOverlayTitle}</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 }}>
              {hugOverlaySub}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 4 }}>
              <TouchableOpacity
                onPress={() => handleSendPulse('hug')}
                style={[styles.actionBtn, { backgroundColor: '#F5D28A', flex: 1 }]}
              >
                <Text style={{ color: '#1C0929', fontWeight: '900' }}>Hug Back</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setHugOverlayVisible(false)}
                style={[styles.actionBtn, { backgroundColor: theme.accentGradient[0], flex: 1 }]}
              >
                <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Close</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

export default function HeartbeatScreen() {
  return (
    <PrivateContentGate sectionLabel="Heartbeat Connection">
      <HeartbeatContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 25, fontWeight: '900', fontFamily: SERIF },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, borderRadius: 16, borderWidth: 1 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  toastBanner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  stageCard: { padding: 20, borderRadius: 24, borderWidth: 1.2, alignItems: 'center', gap: 12 },
  heartOrb: { width: 126, height: 126, borderRadius: 63, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  stageTitle: { fontSize: 18, fontWeight: '800', fontFamily: SERIF, textAlign: 'center' },
  input: { width: '100%', height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13 },
  actionBtn: { height: 44, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 14, borderWidth: 1 },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  hugModal: { width: '100%', maxWidth: 350, borderRadius: 24, borderWidth: 1.5, padding: 22, alignItems: 'center', gap: 12 },
  hugRing: { width: 88, height: 88, borderRadius: 44, backgroundColor: 'rgba(255,107,181,0.16)', alignItems: 'center', justifyContent: 'center' },
});
