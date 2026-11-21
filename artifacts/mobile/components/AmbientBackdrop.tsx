import React from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const RINGS = [1, 0.82, 0.64, 0.46, 0.28];

/** Concentric translucent discs fake a radial glow without any native blur. */
function Glow({ size, rgb, alpha, style }: { size: number; rgb: string; alpha: number; style: ViewStyle }) {
  return (
    <View pointerEvents="none" style={[styles.glow, { width: size, height: size }, style]}>
      {RINGS.map((scale) => (
        <View
          key={scale}
          style={{
            position: 'absolute',
            width: size * scale,
            height: size * scale,
            borderRadius: size,
            backgroundColor: `rgba(${rgb}, ${alpha})`,
          }}
        />
      ))}
    </View>
  );
}

/**
 * Deep plum canvas with soft colour pools.
 * On Android: single-pass gradient removes 15 concentric transparent discs to eliminate GPU overdraw.
 */
const AmbientBackdrop = React.memo(function AmbientBackdrop() {
  if (Platform.OS === 'android') {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient
          colors={['#1D0436', '#0D0018', '#160228', '#0D0018']}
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
        colors={['#1A0430', '#0D0018', '#150225']}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Glow size={420} rgb="255, 60, 150" alpha={0.07} style={{ top: -140, right: -150 }} />
      <Glow size={480} rgb="130, 60, 255" alpha={0.07} style={{ top: '34%', left: -240 }} />
      <Glow size={360} rgb="255, 190, 80" alpha={0.05} style={{ bottom: 40, right: -140 }} />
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
