import React from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppThemeMode } from '@/context/ThemePreferenceContext';
import { useSanctuaryPrefs } from '@/services/privacy/SanctuaryVaultAndPrefs';
import { resolveAccentDef, resolveBackdropDef } from '@/services/privacy/sanctuaryPrefsModel';

const RINGS = [1, 0.82, 0.64, 0.46, 0.28];

/** Concentric translucent discs fake a radial glow without any native blur. */
function Glow({ size, hex, alpha, style }: { size: number; hex: string; alpha: number; style: ViewStyle }) {
  return (
    <View pointerEvents="none" style={[styles.glow, { width: size, height: size, opacity: alpha }, style]}>
      {RINGS.map((scale) => (
        <View
          key={scale}
          style={{
            position: 'absolute',
            width: size * scale,
            height: size * scale,
            borderRadius: size,
            backgroundColor: hex,
            opacity: 0.22,
          }}
        />
      ))}
    </View>
  );
}

/**
 * Dynamic ambient canvas reacting live to Dark/Light theme and Personalization Studio
 * (backdrop preset, accent color, and visual effects setting) while staying 1-pass on Android low-overdraw.
 */
const AmbientBackdrop = React.memo(function AmbientBackdrop() {
  const { mode } = useAppThemeMode();
  const prefs = useSanctuaryPrefs();
  const backdrop = resolveBackdropDef(prefs.backdropStyle);
  const accent = resolveAccentDef(prefs.accentColorId);
  const colors = mode === 'light' ? backdrop.lightColors : backdrop.darkColors;

  if (Platform.OS === 'android' || !prefs.visualEffectsEnabled) {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={colors}
          locations={[0, 0.35, 0.7, 1]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={colors}
        locations={[0, 0.35, 0.7, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Glow size={420} hex={accent.primary} alpha={mode === 'light' ? 0.18 : 0.32} style={{ top: -140, right: -150 }} />
      <Glow size={480} hex={accent.secondary} alpha={mode === 'light' ? 0.14 : 0.28} style={{ top: '34%', left: -240 }} />
    </View>
  );
});

export default AmbientBackdrop;

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
