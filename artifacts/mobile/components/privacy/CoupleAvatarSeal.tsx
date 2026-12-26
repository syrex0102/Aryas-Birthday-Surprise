import React, { useEffect, useRef } from 'react';
import { Animated, Image, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient as SvgLinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { useSanctuaryPrefs } from '@/services/privacy/SanctuaryVaultAndPrefs';
import { resolveAccentDef, resolveAvatarDef, type PersonalizationAvatarId } from '@/services/privacy/sanctuaryPrefsModel';

const USE_NATIVE = Platform.OS !== 'web';

interface CoupleAvatarSealProps {
  size?: number;
  avatarId?: PersonalizationAvatarId;
  accentHex?: string;
  monogram?: string;
  photoUri?: string | null;
  photoZoom?: number;
  animate?: boolean;
  showRing?: boolean;
}

/**
 * Custom vector Couple Avatar Seal gallery (and clipped Custom Photo avatar)
 * with subtle ambient accent glow synced globally from Personalization Studio.
 */
export const CoupleAvatarSeal = React.memo(function CoupleAvatarSeal({
  size = 44,
  avatarId,
  accentHex,
  monogram,
  photoUri,
  photoZoom,
  animate = true,
  showRing = true,
}: CoupleAvatarSealProps) {
  const prefs = useSanctuaryPrefs();
  const resolvedId = avatarId ?? prefs.avatarPresetId;
  const resolvedAccent = accentHex ?? resolveAccentDef(prefs.accentColorId).primary;
  const resolvedDef = resolveAvatarDef(resolvedId);
  const resolvedMonogram = (monogram ?? prefs.avatarMonogram ?? 'A & A').trim() || 'A & A';
  const resolvedPhotoUri = photoUri !== undefined ? photoUri : prefs.customAvatarPhotoUri;
  const resolvedZoom = photoZoom ?? prefs.customAvatarPhotoZoom ?? 1;
  const shouldPulse = animate && prefs.visualEffectsEnabled && !prefs.reduceMotion;

  const pulseAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!shouldPulse) {
      pulseAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 2200, useNativeDriver: USE_NATIVE }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 2200, useNativeDriver: USE_NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim, shouldPulse]);

  const glowScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.07] });
  const glowOpacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.22, 0.45] });
  const innerSize = Math.max(18, Math.round(size - (showRing ? Math.max(4, size * 0.14) : 0)));
  const gradId = `seal-g-${resolvedId}-${size}`;
  const ringStops: readonly [string, string] = accentHex
    ? [accentHex, resolvedDef.ringColors[1]]
    : resolvedDef.ringColors;

  return (
    <View style={[styles.root, { width: size, height: size }]}>
      {showRing && shouldPulse && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.halo,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: resolvedAccent,
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        />
      )}

      {showRing ? (
        <LinearGradient
          colors={ringStops}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.ring,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              padding: Math.max(2, Math.round(size * 0.06)),
            },
          ]}
        >
          <View
            style={[
              styles.innerDisc,
              {
                width: innerSize,
                height: innerSize,
                borderRadius: innerSize / 2,
              },
            ]}
          >
            {renderSealArtwork({
              id: resolvedId,
              size: innerSize,
              gradId,
              ringStops,
              accent: resolvedAccent,
              monogram: resolvedMonogram,
              photoUri: resolvedPhotoUri,
              photoZoom: resolvedZoom,
            })}
          </View>
        </LinearGradient>
      ) : (
        <View style={[styles.innerDisc, { width: size, height: size, borderRadius: size / 2 }]}>
          {renderSealArtwork({
            id: resolvedId,
            size,
            gradId,
            ringStops,
            accent: resolvedAccent,
            monogram: resolvedMonogram,
            photoUri: resolvedPhotoUri,
            photoZoom: resolvedZoom,
          })}
        </View>
      )}
    </View>
  );
});

function renderSealArtwork({
  id,
  size,
  gradId,
  ringStops,
  accent,
  monogram,
  photoUri,
  photoZoom,
}: {
  id: PersonalizationAvatarId;
  size: number;
  gradId: string;
  ringStops: readonly [string, string];
  accent: string;
  monogram: string;
  photoUri?: string | null;
  photoZoom: number;
}) {
  if (id === 'custom-photo' && photoUri) {
    return (
      <Image
        source={{ uri: photoUri }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          transform: [{ scale: photoZoom }],
        }}
        resizeMode="cover"
      />
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <SvgLinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={accent} />
          <Stop offset="1" stopColor={ringStops[1]} />
        </SvgLinearGradient>
      </Defs>
      <Circle cx={32} cy={32} r={30} fill="#1A072C" />
      <Circle cx={32} cy={32} r={27} fill="none" stroke={`url(#${gradId})`} strokeWidth={1.6} strokeOpacity={0.65} />

      {id === 'couple-heart' && (
        <G>
          <Path
            d="M27 47 C16 39 11 31 11 24 C11 18.5 15.2 14.5 20.5 14.5 C23.6 14.5 26.2 16 28 18.4 C29.8 16 32.4 14.5 35.5 14.5 C40.8 14.5 45 18.5 45 24 C45 31 40 39 27 47 Z"
            fill={`url(#${gradId})`}
            fillOpacity={0.45}
            transform="translate(-2 1) scale(0.9)"
          />
          <Path
            d="M34 48 C23 40.5 17.5 33 17.5 25.8 C17.5 20.2 21.8 16 27 16 C30.1 16 32.7 17.6 34 20.2 C35.3 17.6 37.9 16 41 16 C46.2 16 50.5 20.2 50.5 25.8 C50.5 33 45 40.5 34 48 Z"
            fill={`url(#${gradId})`}
            stroke="#FFF4FA"
            strokeWidth={1.4}
          />
        </G>
      )}

      {id === 'moon-star' && (
        <G>
          <Path
            d="M38 14 C27.5 15 20 23 20 33.2 C20 43.4 28.4 51.5 39 51.5 C43.5 51.5 47.6 50 50.8 47.3 C42 47.7 35 41 35 32.2 C35 24.4 39.8 17.8 46.8 15.2 C44 14.3 41 13.8 38 14 Z"
            fill={`url(#${gradId})`}
            stroke="#FEF3C7"
            strokeWidth={1.3}
          />
          <Path
            d="M45 19 L46.8 23.5 L51.4 25.2 L46.8 27 L45 31.6 L43.2 27 L38.6 25.2 L43.2 23.5 Z"
            fill="#FDE68A"
          />
        </G>
      )}

      {id === 'lotus' && (
        <G transform="translate(32 35)">
          <Path d="M0 -20 C6 -11 7 -3 0 6 C-7 -3 -6 -11 0 -20 Z" fill={`url(#${gradId})`} stroke="#FFF" strokeWidth={1.1} />
          <Path d="M0 5 C-8 -1 -16 -9 -17 -16 C-8 -14 -2 -7 0 5 Z" fill={accent} fillOpacity={0.8} stroke="#FFF" strokeWidth={0.9} />
          <Path d="M0 5 C8 -1 16 -9 17 -16 C8 -14 2 -7 0 5 Z" fill={accent} fillOpacity={0.8} stroke="#FFF" strokeWidth={0.9} />
          <Path d="M-2 7 C-12 6 -21 1 -23 -6 C-14 -5 -7 0 -2 7 Z" fill={ringStops[1]} fillOpacity={0.85} />
          <Path d="M2 7 C12 6 21 1 23 -6 C14 -5 7 0 2 7 Z" fill={ringStops[1]} fillOpacity={0.85} />
          <Circle cx={0} cy={-4} r={2.5} fill="#FEF08A" />
        </G>
      )}

      {id === 'vinyl' && (
        <G>
          <Circle cx={32} cy={32} r={19} fill="#140724" stroke={`url(#${gradId})`} strokeWidth={2.2} />
          <Circle cx={32} cy={32} r={13} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={1} />
          <Circle cx={32} cy={32} r={7.5} fill={`url(#${gradId})`} />
          <Path
            d="M35 20 V34 C35 36.2 33 38 30.6 38 C28.4 38 26.8 36.5 26.8 34.6 C26.8 32.7 28.5 31.3 30.8 31.3 C31.7 31.3 32.4 31.5 33 31.9 V22.5 L42 20 V29.5 C42 31.7 40 33.5 37.6 33.5"
            fill="none"
            stroke="#FFF"
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </G>
      )}

      {id === 'royal-crown' && (
        <G>
          {/* Back smaller crown */}
          <Path
            d="M15 35 L18 22 L25 28 L32 19 L39 28 L46 22 L49 35 Z"
            fill={ringStops[1]}
            fillOpacity={0.75}
            stroke="#FDE68A"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          {/* Front interlocking crown */}
          <Path
            d="M14 45 L16 28 L25 35 L32 23 L39 35 L48 28 L50 45 Z"
            fill={`url(#${gradId})`}
            stroke="#FFF7ED"
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <Path d="M16 47 H48" stroke="#FDE68A" strokeWidth={2.4} strokeLinecap="round" />
          <Circle cx={32} cy={22} r={2.2} fill="#FEF08A" />
          <Circle cx={16} cy={26.5} r={1.8} fill="#FEF08A" />
          <Circle cx={48} cy={26.5} r={1.8} fill="#FEF08A" />
        </G>
      )}

      {id === 'monogram' && (
        <G>
          <Circle cx={32} cy={32} r={22} fill="none" stroke={`url(#${gradId})`} strokeWidth={2.4} />
          <Circle cx={32} cy={32} r={18.5} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={0.9} strokeDasharray="3 2" />
          <SvgText
            x={32}
            y={37}
            fill="#FFF7FA"
            fontSize={monogram.length > 4 ? 14 : 16}
            fontWeight="800"
            textAnchor="middle"
          >
            {monogram}
          </SvgText>
        </G>
      )}

      {id === 'embrace' && (
        <G>
          {/* Minimal artistic couple silhouettes leaning together inside a heart halo */}
          <Circle cx={25.5} cy={24} r={5.4} fill={accent} />
          <Circle cx={38.5} cy={25} r={5} fill="#F5D28A" />
          <Path
            d="M15 47 C15 36.5 20.5 32 26.5 32 C30.5 32 33 34.5 33.8 37.5 C34.8 34.5 37.4 32.5 40.8 32.5 C45.8 32.5 49 37 49 47 Z"
            fill={`url(#${gradId})`}
            stroke="#FFF4FA"
            strokeWidth={1.3}
          />
          <Path d="M32 14 C34.5 11.5 38 14 32 18.8 C26 14 29.5 11.5 32 14 Z" fill="#FF5AA8" />
        </G>
      )}

      {id === 'infinity' && (
        <G>
          <Path
            d="M19.5 32 C19.5 26 26.5 25 32 32 C37.5 39 44.5 38 44.5 32 C44.5 26 37.5 25 32 32 C26.5 39 19.5 38 19.5 32 Z"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={4.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M19.5 32 C19.5 26 26.5 25 32 32 C37.5 39 44.5 38 44.5 32 C44.5 26 37.5 25 32 32 C26.5 39 19.5 38 19.5 32 Z"
            fill="none"
            stroke="#FFF8FB"
            strokeWidth={1.1}
            strokeOpacity={0.75}
          />
        </G>
      )}

      {id === 'custom-photo' && (
        <G>
          <Circle cx={32} cy={32} r={20} fill="none" stroke={`url(#${gradId})`} strokeWidth={1.8} strokeDasharray="4 3" />
          <Path
            d="M21 26 H25 L27 22.5 H37 L39 26 H43 C44.7 26 46 27.3 46 29 V41 C46 42.7 44.7 44 43 44 H21 C19.3 44 18 42.7 18 41 V29 C18 27.3 19.3 26 21 26 Z"
            fill={`url(#${gradId})`}
            fillOpacity={0.35}
            stroke="#FFF4FA"
            strokeWidth={1.5}
          />
          <Circle cx={32} cy={35} r={5.2} fill="none" stroke="#FFF4FA" strokeWidth={1.6} />
        </G>
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  halo: {
    position: 'absolute',
  },
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerDisc: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#160426',
  },
});
