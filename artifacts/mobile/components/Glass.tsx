import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

type GlassViewProps = {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Corner radius shared by the blur, sheen and border layers. */
  radius?: number;
  intensity?: number;
  /** Colour wash laid over the blur, e.g. a pink tinted glass. */
  tintColor?: string;
  /** Soft drop shadow so floating glass lifts off the page. */
  floating?: boolean;
};

/**
 * Liquid-glass surface: blurred backdrop, a diagonal specular sheen and a
 * bright hairline edge. Children render above all of the glass layers.
 */
export function GlassView({
  children,
  style,
  radius = 24,
  intensity = 38,
  tintColor = 'rgba(255, 255, 255, 0.06)',
  floating = false,
}: GlassViewProps) {
  return (
    <View
      style={[
        { borderRadius: radius },
        floating && styles.floating,
        style,
        styles.clip,
        { borderRadius: radius },
      ]}
    >
      <BlurView
        intensity={intensity}
        tint="dark"
        experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tintColor }]} />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(255,255,255,0.20)', 'rgba(255,255,255,0.03)', 'rgba(255,170,215,0.10)']}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.edge, { borderRadius: radius }]}
      />
      <View pointerEvents="none" style={[styles.topHighlight, { left: radius * 0.6, right: radius * 0.6 }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  floating: {
    shadowColor: '#FF4FA0',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 22,
    elevation: 12,
  },
  edge: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
});
