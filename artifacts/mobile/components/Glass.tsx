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

const isWeb = Platform.OS === 'web';

/**
 * iOS-style liquid glass: saturated backdrop blur, a light tint, a specular
 * sheen falling from the top edge, a soft inner glow at the bottom and a
 * bright rim. Children render above all of the glass layers.
 */
export const GlassView = React.memo(function GlassView({
  children,
  style,
  radius = 24,
  intensity = 38,
  tintColor = 'rgba(20, 4, 34, 0.22)',
  floating = false,
}: GlassViewProps) {
  const round = { borderRadius: radius };

  return (
    <View style={[round, floating && styles.floating, style, styles.clip, round]}>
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
              backdropFilter: `blur(${Math.round(intensity / 3.5)}px) saturate(190%) brightness(1.06)`,
              WebkitBackdropFilter: `blur(${Math.round(intensity / 3.5)}px) saturate(190%) brightness(1.06)`,
            } as ViewStyle,
          ]}
        />
      ) : Platform.OS === 'android' ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.clip,
            round,
            { backgroundColor: 'rgba(20, 4, 34, 0.46)' },
          ]}
        />
      ) : (
        <BlurView intensity={intensity} tint="dark" style={[StyleSheet.absoluteFill, styles.clip, round]} />
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, round, { backgroundColor: tintColor }]} />
      {Platform.OS === 'android' ? (
        <>
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0.18)', 'rgba(255,170,215,0.06)', 'transparent']}
            locations={[0, 0.4, 1]}
            style={[StyleSheet.absoluteFill, round]}
          />
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rim, round]} />
        </>
      ) : (
        <>
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0.20)', 'rgba(255,255,255,0.05)', 'rgba(255,255,255,0)']}
            locations={[0, 0.35, 0.6]}
            style={[StyleSheet.absoluteFill, round]}
          />
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,170,215,0)', 'rgba(255,170,215,0.10)']}
            locations={[0.6, 1]}
            style={[StyleSheet.absoluteFill, round]}
          />
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rim, round]} />
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.75)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.topHighlight, { left: radius * 0.5, right: radius * 0.5 }]}
          />
        </>
      )}
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  floating: isWeb
    ? ({ boxShadow: '0 12px 32px rgba(20, 0, 30, 0.45), 0 2px 8px rgba(255, 79, 160, 0.18)' } as ViewStyle)
    : {
        shadowColor: '#1A0020',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.45,
        shadowRadius: 22,
        elevation: 12,
      },
  rim: isWeb
    ? ({
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.22)',
        boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.35), inset 0 -1px 1px rgba(255,255,255,0.10)',
      } as ViewStyle)
    : {
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.24)',
      },
  topHighlight: {
    position: 'absolute',
    top: 0,
    height: 1,
  },
});
