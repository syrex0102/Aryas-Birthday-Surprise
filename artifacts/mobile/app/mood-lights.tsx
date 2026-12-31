import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useExpansionFeatures } from '@/hooks/useExpansionFeatures';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  clampBrightness,
  MOOD_LIGHT_PRESETS,
} from '@/services/features/expansionFeaturesModel';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const BRIGHTNESS_STEPS = [0.25, 0.45, 0.65, 0.85, 1.0] as const;

function MoodLightsContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const { tier, appForeground } = useAdaptivePerformance();
  const reduceMotion = useReducedMotion();
  const { isOnline, myRole, moodLight, setMoodLightOptimistic } = useExpansionFeatures();

  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const activePreset =
    MOOD_LIGHT_PRESETS.find((p) => p.id === moodLight?.presetId) ?? MOOD_LIGHT_PRESETS[0];
  const primaryHex = moodLight?.primaryHex ?? activePreset.primaryHex;
  const secondaryHex = moodLight?.secondaryHex ?? activePreset.secondaryHex;
  const brightness = moodLight?.brightness ?? activePreset.defaultBrightness;
  const ambientPulse = moodLight?.ambientPulse ?? true;

  const breath = useRef(new Animated.Value(0)).current;
  const shouldPulse = ambientPulse && focused && appForeground && !reduceMotion && tier !== 'low';

  useEffect(() => {
    if (!shouldPulse) {
      breath.stopAnimation();
      breath.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: activePreset.pulseSpeedMs / 2, useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: activePreset.pulseSpeedMs / 2, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [activePreset.pulseSpeedMs, breath, shouldPulse]);

  const applyLight = (next: {
    presetId?: string;
    primaryHex?: string;
    secondaryHex?: string;
    brightness?: number;
    ambientPulse?: boolean;
  }) => {
    triggerGentleHaptic('light');
    setMoodLightOptimistic({
      presetId: next.presetId ?? activePreset.id,
      primaryHex: next.primaryHex ?? primaryHex,
      secondaryHex: next.secondaryHex ?? secondaryHex,
      brightness: clampBrightness(next.brightness ?? brightness),
      ambientPulse: next.ambientPulse ?? ambientPulse,
    });
  };

  const orbScale = breath.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.07] });
  const orbOpacity = breath.interpolate({
    inputRange: [0, 1],
    outputRange: [Math.max(0.25, brightness * 0.7), brightness],
  });

  return (
    <LinearGradient colors={['#090214', '#17072E', '#06010D']} style={styles.root}>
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
            style={[styles.iconBtn, { backgroundColor: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.16)' }]}
          >
            <Ionicons name="chevron-back" size={21} color="#FFF8F4" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: primaryHex }]}>SHARED IN-APP AMBIENCE</Text>
            <Text style={[styles.title, { color: '#FFF8F4' }]}>Mood Lights</Text>
          </View>
          <View style={[styles.statusPill, { borderColor: isOnline ? '#34D399' : '#F472B6' }]}>
            <Text style={{ color: isOnline ? '#34D399' : '#F472B6', fontSize: 10.5, fontWeight: '900' }}>
              {isOnline ? 'SYNCED' : 'OFFLINE'}
            </Text>
          </View>
        </View>

        {/* Live Glowing Virtual Room Lamp */}
        <View style={styles.stageBox}>
          <Animated.View
            style={[
              styles.outerGlow,
              {
                backgroundColor: primaryHex,
                opacity: orbOpacity,
                transform: [{ scale: orbScale }],
              },
            ]}
          />
          <View style={[styles.innerCore, { backgroundColor: secondaryHex, opacity: brightness }]}>
            <Ionicons name="sparkles" size={32} color="#FFF8F4" />
            <Text style={{ color: '#FFF8F4', fontSize: 16, fontWeight: '900', fontFamily: SERIF }}>
              {activePreset.label}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11.5 }}>
              Brightness {Math.round(brightness * 100)}%
            </Text>
          </View>
        </View>

        <Text style={{ color: 'rgba(255,244,250,0.72)', fontSize: 11.5, textAlign: 'center' }}>
          Virtual ambience synchronized between {myRole === 'primary' ? 'Anup' : 'Arya'} &amp; partner. Uses gentle screen lighting only (does not alter hardware smart bulbs).
        </Text>

        {/* Mood Presets */}
        <View style={[styles.panel, { backgroundColor: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.14)' }]}>
          <Text style={[styles.lbl, { color: '#F5D28A' }]}>AMBIENT MOODS</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {MOOD_LIGHT_PRESETS.map((preset) => {
              const active = preset.id === activePreset.id;
              return (
                <TouchableOpacity
                  key={preset.id}
                  onPress={() =>
                    applyLight({
                      presetId: preset.id,
                      primaryHex: preset.primaryHex,
                      secondaryHex: preset.secondaryHex,
                      brightness: preset.defaultBrightness,
                    })
                  }
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: active ? `${preset.primaryHex}30` : 'rgba(255,255,255,0.05)',
                      borderColor: active ? preset.primaryHex : 'rgba(255,255,255,0.14)',
                    },
                  ]}
                >
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: preset.primaryHex }} />
                  <Text style={{ color: '#FFF8F4', fontSize: 12.5, fontWeight: '800' }}>{preset.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Brightness & Motion Controls */}
        <View style={[styles.panel, { backgroundColor: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.14)' }]}>
          <Text style={[styles.lbl, { color: '#F5D28A' }]}>INTENSITY &amp; MOTION</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {BRIGHTNESS_STEPS.map((bVal) => {
              const on = Math.abs(brightness - bVal) < 0.08;
              return (
                <TouchableOpacity
                  key={bVal}
                  onPress={() => applyLight({ brightness: bVal })}
                  style={[
                    styles.brightStep,
                    {
                      flex: 1,
                      backgroundColor: on ? primaryHex : 'rgba(255,255,255,0.08)',
                    },
                  ]}
                >
                  <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '800' }}>{Math.round(bVal * 100)}%</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity
            onPress={() => applyLight({ ambientPulse: !ambientPulse })}
            style={[
              styles.pulseBtn,
              { backgroundColor: ambientPulse ? `${primaryHex}28` : theme.surfaceInput, borderColor: ambientPulse ? primaryHex : 'rgba(255,255,255,0.18)' },
            ]}
          >
            <Ionicons name={ambientPulse ? 'pulse' : 'pause'} size={16} color="#FFF8F4" />
            <Text style={{ color: '#FFF8F4', fontSize: 12.5, fontWeight: '800' }}>
              {ambientPulse ? 'Breathing Pulse Active' : 'Static Candle Glow'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

export default function MoodLightsScreen() {
  return (
    <PrivateContentGate sectionLabel="Mood Lights">
      <MoodLightsContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 22, fontWeight: '900', fontFamily: SERIF },
  statusPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  stageBox: { height: 260, alignItems: 'center', justifyContent: 'center' },
  outerGlow: { position: 'absolute', width: 220, height: 220, borderRadius: 110 },
  innerCore: { width: 152, height: 152, borderRadius: 76, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 12 },
  panel: { padding: 15, borderRadius: 18, borderWidth: 1, gap: 10 },
  lbl: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.1 },
  presetChip: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, height: 36, borderRadius: 12, borderWidth: 1 },
  brightStep: { height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pulseBtn: { height: 40, borderRadius: 12, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
