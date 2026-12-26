import React from 'react';
import { Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView } from '@/components/Glass';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

type GlassGradientProps = {
  /** Same shape as LinearGradient colours; the last stop becomes the glass tint over a mostly opaque base so text stays readable. */
  colors: readonly string[];
  style?: StyleProp<ViewStyle>;
  radius?: number;
  children?: React.ReactNode;
};

/** Drop-in replacement for a tinted LinearGradient card surface. */
export default function GlassGradient({ colors, style, radius, children }: GlassGradientProps) {
  const theme = useSanctuaryTheme();
  const flat = StyleSheet.flatten(style) ?? {};
  const cornerRadius = radius ?? (typeof flat.borderRadius === 'number' ? flat.borderRadius : 16);

  if (Platform.OS === 'android') {
    const fallbackStart = colors[0] || (theme.isLight ? theme.surfaceCardGradient[0] : 'rgba(255,20,147,0.22)');
    const fallbackEnd = theme.isLight ? theme.surfaceCardGradient[1] : 'rgba(24, 3, 38, 0.92)';
    return (
      <LinearGradient
        colors={theme.isLight ? theme.surfaceCardGradient : [fallbackStart, fallbackEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          {
            borderRadius: cornerRadius,
            borderWidth: 1,
            borderColor: theme.isLight ? theme.borderSubtle : 'rgba(255, 105, 180, 0.22)',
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
      tintColor={theme.isLight ? theme.surfaceCard : colors[colors.length - 1]}
      style={[{ backgroundColor: theme.isLight ? theme.surfaceElevated : 'rgba(16, 2, 30, 0.82)' }, style]}
    >
      {children}
    </GlassView>
  );
}
