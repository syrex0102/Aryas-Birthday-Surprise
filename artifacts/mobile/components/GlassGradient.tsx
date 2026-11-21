import React from 'react';
import { Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView } from '@/components/Glass';

type GlassGradientProps = {
  /** Same shape as LinearGradient colours; the last stop becomes the glass tint over a mostly opaque base so text stays readable. */
  colors: readonly string[];
  style?: StyleProp<ViewStyle>;
  radius?: number;
  children?: React.ReactNode;
};

/** Drop-in replacement for a tinted LinearGradient card surface. */
export default function GlassGradient({ colors, style, radius, children }: GlassGradientProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  const cornerRadius = radius ?? (typeof flat.borderRadius === 'number' ? flat.borderRadius : 16);

  if (Platform.OS === 'android') {
    return (
      <LinearGradient
        colors={[colors[0] || 'rgba(255,20,147,0.22)', 'rgba(24, 3, 38, 0.92)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          {
            borderRadius: cornerRadius,
            borderWidth: 1,
            borderColor: 'rgba(255, 105, 180, 0.22)',
            overflow: 'hidden',
          },
          style,
        ]}
      >
        {children}
      </LinearGradient>
    );
  }

  return (
    <GlassView
      radius={cornerRadius}
      intensity={22}
      tintColor={colors[colors.length - 1]}
      style={[{ backgroundColor: 'rgba(16, 2, 30, 0.82)' }, style]}
    >
      {children}
    </GlassView>
  );
}
