import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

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

const isWeb = Platform.OS === 'web';
const isAndroid = Platform.OS === 'android';

/**
 * iOS 27 ultra-luxurious liquid glass: saturated backdrop refraction,
 * dual specular caustic sheens falling from top and bottom rims,
 * chromatic dispersion highlights, and soft liquid luminescence.
 * On Android: skips native BlurView and limits multi-stop LinearGradient
 * shaders to floating hero cards so scrolling lists stay smooth on low-end GPUs.
 */
export const GlassView = React.memo(function GlassView({
  children,
  style,
  radius = 24,
  intensity = 48,
  tintColor,
  floating = false,
}: GlassViewProps) {
  const theme = useSanctuaryTheme();
  const round = { borderRadius: radius };
  const renderSheenGradients = !isAndroid || floating;
  const resolvedTint =
    tintColor ?? (theme.isLight ? 'rgba(255, 248, 252, 0.88)' : 'rgba(24, 6, 40, 0.28)');
  const resolvedAndroidBase = theme.isLight ? theme.surfaceCard : 'rgba(24, 6, 40, 0.84)';
  const resolvedRimBorder = theme.isLight
    ? theme.borderSubtle
    : isAndroid
      ? 'rgba(255, 198, 228, 0.24)'
      : 'rgba(255, 255, 255, 0.38)';
  const sheenColors: readonly [string, string, string, string] = theme.isLight
    ? ['rgba(255,255,255,0.68)', 'rgba(255,240,248,0.18)', 'rgba(255,255,255,0)', 'rgba(219,39,119,0.06)']
    : ['rgba(255,255,255,0.26)', 'rgba(255,180,225,0.08)', 'rgba(255,255,255,0)', 'rgba(255,120,195,0.12)'];

  return (
    <View
      style={[
        round,
        isAndroid ? { backgroundColor: resolvedAndroidBase } : undefined,
        floating && (theme.isLight ? styles.floatingLight : styles.floating),
        style,
        styles.clip,
        round,
      ]}
    >
      {isWeb ? (
        // Applying the backdrop filter on a rounded, clipped layer of its own keeps
        // Chrome on Android from painting the blur as a square behind round glass.
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.clip,
            round,
            {
              backdropFilter: `blur(${Math.max(16, Math.round(intensity / 2.6))}px) saturate(${theme.isLight ? 140 : 220}%) brightness(${theme.isLight ? 1.02 : 1.10})`,
              WebkitBackdropFilter: `blur(${Math.max(16, Math.round(intensity / 2.6))}px) saturate(${theme.isLight ? 140 : 220}%) brightness(${theme.isLight ? 1.02 : 1.10})`,
            } as ViewStyle,
          ]}
        />
      ) : !isAndroid ? (
        <BlurView
          intensity={intensity}
          tint={theme.isLight ? 'light' : 'dark'}
          style={[StyleSheet.absoluteFill, styles.clip, round]}
        />
      ) : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, round, { backgroundColor: resolvedTint }]} />
      {renderSheenGradients && (
        <LinearGradient
          pointerEvents="none"
          colors={sheenColors}
          locations={[0, 0.28, 0.70, 1]}
          style={[StyleSheet.absoluteFill, round]}
        />
      )}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          isAndroid ? styles.androidRim : styles.rim,
          { borderColor: resolvedRimBorder },
          round,
        ]}
      />
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  androidBase: {
    backgroundColor: 'rgba(24, 6, 40, 0.84)',
  },
  androidRim: {
    borderWidth: 1,
    borderColor: 'rgba(255, 198, 228, 0.24)',
  },
  floatingLight: isWeb
    ? ({
        boxShadow:
          '0 12px 30px rgba(91, 56, 99, 0.12), 0 2px 10px rgba(219, 39, 119, 0.10), inset 0 1px 1px rgba(255,255,255,0.9)',
      } as ViewStyle)
    : Platform.OS === 'ios'
      ? {
          shadowColor: '#5B3863',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.12,
          shadowRadius: 16,
        }
      : {
          elevation: 0,
        },
  floating: isWeb
    ? ({
        boxShadow:
          '0 18px 46px rgba(10, 0, 24, 0.65), 0 3px 14px rgba(255, 79, 160, 0.28), inset 0 1px 1.5px rgba(255,255,255,0.60), inset 0 -1px 2px rgba(255,120,195,0.22)',
      } as ViewStyle)
    : Platform.OS === 'ios'
      ? {
          shadowColor: '#FF69B4',
          shadowOffset: { width: 0, height: 14 },
          shadowOpacity: 0.35,
          shadowRadius: 24,
        }
      : {
          elevation: 0,
        },
  rim: isWeb
    ? ({
        borderWidth: 1.2,
        borderColor: 'rgba(255, 255, 255, 0.38)',
        boxShadow: 'inset 0 1.5px 2px rgba(255,255,255,0.50), inset 0 -1.5px 2px rgba(255,140,210,0.22)',
      } as ViewStyle)
    : {
        borderWidth: 1.2,
        borderColor: 'rgba(255, 255, 255, 0.38)',
      },
  topHighlight: {
    position: 'absolute',
    top: 0,
    height: 1.5,
  },
});
