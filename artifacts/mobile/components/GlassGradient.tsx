import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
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
