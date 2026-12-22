import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type { CoupleAvatarConfig, AvatarExpression, AvatarPose } from '@/services/avatars/avatarModel';

interface CoupleAvatar3DProps {
  config: CoupleAvatarConfig;
  size?: number;
  expressionOverride?: AvatarExpression;
  poseOverride?: AvatarPose;
  facing?: 'left' | 'right' | 'center';
  animate?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Lighten or darken a #RRGGBB hex string cleanly for 3D specular/ambient shading. */
function shadeHex(hex: string, delta: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + delta));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + delta));
  const b = Math.max(0, Math.min(255, (n & 255) + delta));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/**
 * Volumetric 3D-shaded, animated couple character rendered with crisp multi-stop
 * radial/linear gradients, specular rim lighting, expressive faces, and smooth
 * GPU-composited idle motion. Zero heavyweight native deps, 60 FPS on 3GB RAM Android.
 */
export const CoupleAvatar3D = React.memo(function CoupleAvatar3D({
  config,
  size = 156,
  expressionOverride,
  poseOverride,
  facing = 'center',
  animate = true,
  style,
}: CoupleAvatar3DProps) {
  const breathe = useRef(new Animated.Value(0)).current;
  const expr = expressionOverride ?? config.expression;
  const pose = poseOverride ?? config.pose;

  useEffect(() => {
    if (!animate) {
      breathe.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: pose === 'walk' ? 650 : 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: pose === 'walk' ? 650 : 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, breathe, pose]);

  const uid = useMemo(() => `${config.slot}-${Math.round(size)}`, [config.slot, size]);
  const skinLight = shadeHex(config.skinTone, 24);
  const skinShadow = shadeHex(config.skinTone, -28);
  const hairLight = shadeHex(config.hairColor, 44);
  const hairDark = shadeHex(config.hairColor, -22);
  const outfitLight = shadeHex(config.outfitPrimaryColor, 34);
  const outfitDark = shadeHex(config.outfitPrimaryColor, -34);
  const accentLight = shadeHex(config.outfitAccentColor, 26);

  const isSeated = pose === 'sit';
  const translateY = breathe.interpolate({
    inputRange: [0, 1],
    outputRange: [0, pose === 'walk' ? -5 : -2.6],
  });
  const scaleY = breathe.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.012],
  });

  const flipX = facing === 'left' ? -1 : 1;
  const height = Math.round(size * 1.42);
  const isTraditionalDraped = config.outfitStyle === 'saree' || config.outfitStyle === 'anarkali' || config.outfitStyle === 'dress';

  const renderBackHair = () => {
    if (config.hairStyle === 'wavy_long') {
      return (
        <Path
          d="M 55 58 C 46 84 44 128 54 152 C 62 146 68 138 74 146 C 84 140 94 146 104 146 C 114 140 124 146 132 152 C 142 128 140 84 131 58 Z"
          fill={`url(#${uid}-hair)`}
        />
      );
    }
    if (config.hairStyle === 'bun_jasmine') {
      return (
        <G>
          <Circle cx="93" cy="28" r="19" fill={`url(#${uid}-hair)`} />
          <Circle cx="93" cy="26" r="16" fill="none" stroke={hairLight} strokeWidth="2" opacity="0.45" />
          {/* Jasmine gajra garland around bun */}
          <Path d="M 75 34 Q 93 42 111 34" fill="none" stroke="#FFFBEB" strokeWidth="6" strokeLinecap="round" strokeDasharray="1 7" />
        </G>
      );
    }
    if (config.hairStyle === 'ponytail') {
      return (
        <Path
          d="M 118 46 C 142 48 150 82 142 118 C 134 106 126 98 118 82 Z"
          fill={`url(#${uid}-hair)`}
        />
      );
    }
    if (config.hairStyle === 'bob_soft') {
      return (
        <Path
          d="M 56 62 C 50 82 50 106 60 118 L 126 118 C 136 106 136 82 130 62 Z"
          fill={`url(#${uid}-hair)`}
        />
      );
    }
    return null;
  };

  const renderFrontHair = () => {
    switch (config.hairStyle) {
      case 'quiff':
        return (
          <G>
            <Path
              d="M 58 60 C 56 32 74 16 96 18 C 118 20 130 34 128 60 C 120 44 106 38 92 40 C 78 42 66 48 58 60 Z"
              fill={`url(#${uid}-hair)`}
            />
            <Path d="M 70 28 Q 96 16 116 30" fill="none" stroke={hairLight} strokeWidth="3.5" strokeLinecap="round" opacity="0.48" />
          </G>
        );
      case 'messy':
        return (
          <G>
            <Path
              d="M 56 64 C 54 34 72 18 93 20 C 116 18 134 36 130 64 L 120 50 L 110 56 L 98 42 L 88 53 L 76 42 L 66 56 Z"
              fill={`url(#${uid}-hair)`}
            />
            <Path d="M 74 30 Q 94 22 114 32" fill="none" stroke={hairLight} strokeWidth="2.8" strokeLinecap="round" opacity="0.4" />
          </G>
        );
      case 'sidepart':
        return (
          <G>
            <Path
              d="M 57 62 C 56 30 76 18 96 20 C 118 22 130 36 128 62 C 118 48 96 36 74 44 C 66 48 61 54 57 62 Z"
              fill={`url(#${uid}-hair)`}
            />
            <Path d="M 74 31 Q 98 22 118 38" fill="none" stroke={hairLight} strokeWidth="2.5" strokeLinecap="round" opacity="0.42" />
          </G>
        );
      case 'classic':
        return (
          <Path
            d="M 57 62 C 57 30 75 18 93 18 C 113 18 129 30 129 62 C 122 46 108 38 93 38 C 78 38 64 46 57 62 Z"
            fill={`url(#${uid}-hair)`}
          />
        );
      default:
        // Soft parted feminine hairline (works cleanly for bun, wavy_long, ponytail, bob)
        return (
          <G>
            <Path
              d="M 56 66 C 55 36 72 22 93 22 C 114 22 131 36 130 66 C 122 50 108 38 93 36 C 78 38 64 50 56 66 Z"
              fill={`url(#${uid}-hair)`}
            />
            <Path d="M 70 38 Q 84 26 93 34" fill="none" stroke={hairLight} strokeWidth="2.4" strokeLinecap="round" opacity="0.48" />
            <Path d="M 116 38 Q 102 26 93 34" fill="none" stroke={hairLight} strokeWidth="2.4" strokeLinecap="round" opacity="0.48" />
          </G>
        );
    }
  };

  const renderEyes = () => {
    if (expr === 'sleepy' || expr === 'shy' || expr === 'calm') {
      return (
        <G stroke="#23141C" strokeWidth="2.6" strokeLinecap="round" fill="none">
          <Path d="M 71 74 Q 77 78 83 74" />
          <Path d="M 103 74 Q 109 78 115 74" />
        </G>
      );
    }
    if (expr === 'love') {
      return (
        <G>
          <Path d="M 77 80 C 69 75 69 66 74 66 C 76 66 77 68 77 69 C 77 68 78 66 80 66 C 85 66 85 75 77 80 Z" fill="#F43F8E" />
          <Path d="M 109 80 C 101 75 101 66 106 66 C 108 66 109 68 109 69 C 109 68 110 66 112 66 C 117 66 117 75 109 80 Z" fill="#F43F8E" />
        </G>
      );
    }
    return (
      <G>
        {/* Left eye */}
        <Ellipse cx="77" cy="73" rx="6.2" ry={config.eyeShape === 'almond' ? 5.2 : 6.2} fill="#FFFDFD" />
        <Circle cx="77" cy="73.5" r="4.2" fill={config.eyeColor} />
        <Circle cx="77" cy="73.5" r="2.1" fill="#0B0612" />
        <Circle cx="75.3" cy="71.6" r="1.4" fill="#FFFFFF" />
        <Path d="M 70 70 Q 77 66 84 70" fill="none" stroke="#1E1018" strokeWidth="1.9" strokeLinecap="round" />

        {/* Right eye (wink override) */}
        {expr === 'wink' ? (
          <Path d="M 103 73.5 Q 109 68.5 115 73.5" fill="none" stroke="#1E1018" strokeWidth="2.6" strokeLinecap="round" />
        ) : (
          <G>
            <Ellipse cx="109" cy="73" rx="6.2" ry={config.eyeShape === 'almond' ? 5.2 : 6.2} fill="#FFFDFD" />
            <Circle cx="109" cy="73.5" r="4.2" fill={config.eyeColor} />
            <Circle cx="109" cy="73.5" r="2.1" fill="#0B0612" />
            <Circle cx="107.3" cy="71.6" r="1.4" fill="#FFFFFF" />
            <Path d="M 102 70 Q 109 66 116 70" fill="none" stroke="#1E1018" strokeWidth="1.9" strokeLinecap="round" />
          </G>
        )}
      </G>
    );
  };

  const renderMouth = () => {
    if (expr === 'happy' || expr === 'excited') {
      return (
        <G>
          <Path d="M 83 89 Q 93 102 103 89 Z" fill="#9F1239" stroke="#7F1D1D" strokeWidth="1.2" />
          <Path d="M 85 90 Q 93 93 101 90" stroke="#FFFDFD" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </G>
      );
    }
    if (expr === 'shy') {
      return <Path d="M 87 91 Q 93 95 99 91" fill="none" stroke="#9F1239" strokeWidth="2.1" strokeLinecap="round" />;
    }
    if (expr === 'sleepy') {
      return <Ellipse cx="93" cy="92" rx="3.2" ry="2.2" fill="#BE185D" opacity="0.7" />;
    }
    return (
      <Path d="M 84 90 Q 93 98 102 90" fill="none" stroke="#9F1239" strokeWidth="2.4" strokeLinecap="round" />
    );
  };

  const renderArms = () => {
    if (pose === 'wave') {
      return (
        <G>
          {/* Relaxed left arm */}
          <Path d="M 61 122 Q 48 148 52 174" fill="none" stroke={outfitDark} strokeWidth="16" strokeLinecap="round" />
          <Path d="M 61 122 Q 48 148 52 174" fill="none" stroke={`url(#${uid}-outfit)`} strokeWidth="13" strokeLinecap="round" />
          <Circle cx="52" cy="176" r="8" fill={`url(#${uid}-skin)`} />
          {/* Raised waving right arm */}
          <Path d="M 125 122 Q 146 106 144 76" fill="none" stroke={`url(#${uid}-outfit)`} strokeWidth="13" strokeLinecap="round" />
          <Circle cx="144" cy="72" r="8.5" fill={`url(#${uid}-skin)`} />
        </G>
      );
    }
    if (pose === 'heart' || pose === 'hug') {
      return (
        <G>
          <Path d="M 61 122 Q 52 146 80 150" fill="none" stroke={`url(#${uid}-outfit)`} strokeWidth="13" strokeLinecap="round" />
          <Path d="M 125 122 Q 134 146 106 150" fill="none" stroke={`url(#${uid}-outfit)`} strokeWidth="13" strokeLinecap="round" />
          <Circle cx="82" cy="150" r="7.5" fill={`url(#${uid}-skin)`} />
          <Circle cx="104" cy="150" r="7.5" fill={`url(#${uid}-skin)`} />
          {pose === 'heart' && (
            <Path
              d="M 93 158 C 82 149 82 138 88 138 C 91 138 93 141 93 142 C 93 141 95 138 98 138 C 104 138 104 149 93 158 Z"
              fill="#FF4CA8"
              stroke="#FFE4F1"
              strokeWidth="1.5"
            />
          )}
        </G>
      );
    }
    if (isSeated) {
      return (
        <G>
          <Path d="M 61 122 Q 52 148 68 164" fill="none" stroke={`url(#${uid}-outfit)`} strokeWidth="13" strokeLinecap="round" />
          <Path d="M 125 122 Q 134 148 118 164" fill="none" stroke={`url(#${uid}-outfit)`} strokeWidth="13" strokeLinecap="round" />
          <Circle cx="70" cy="166" r="7.5" fill={`url(#${uid}-skin)`} />
          <Circle cx="116" cy="166" r="7.5" fill={`url(#${uid}-skin)`} />
        </G>
      );
    }
    return (
      <G>
        <Path d="M 61 122 Q 49 148 52 174" fill="none" stroke={`url(#${uid}-outfit)`} strokeWidth="13" strokeLinecap="round" />
        <Path d="M 125 122 Q 137 148 134 174" fill="none" stroke={`url(#${uid}-outfit)`} strokeWidth="13" strokeLinecap="round" />
        <Circle cx="52" cy="176" r="8" fill={`url(#${uid}-skin)`} />
        <Circle cx="134" cy="176" r="8" fill={`url(#${uid}-skin)`} />
        {config.accessory === 'watch' && (
          <Rect x="45" y="167" width="13" height="5" rx="2.5" fill="#F5D28A" stroke="#78350F" strokeWidth="1" />
        )}
      </G>
    );
  };

  return (
    <Animated.View
      style={[
        {
          width: size,
          height,
          alignItems: 'center',
          justifyContent: 'flex-end',
          transform: [{ translateY }, { scaleY }, { scaleX: flipX }],
        },
        style,
      ]}
      pointerEvents="none"
    >
      <Svg width={size} height={height} viewBox="0 0 186 264">
        <Defs>
          <RadialGradient id={`${uid}-skin`} cx="38%" cy="30%" r="72%">
            <Stop offset="0%" stopColor={skinLight} />
            <Stop offset="62%" stopColor={config.skinTone} />
            <Stop offset="100%" stopColor={skinShadow} />
          </RadialGradient>
          <LinearGradient id={`${uid}-hair`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={hairLight} />
            <Stop offset="45%" stopColor={config.hairColor} />
            <Stop offset="100%" stopColor={hairDark} />
          </LinearGradient>
          <LinearGradient id={`${uid}-outfit`} x1="15%" y1="0%" x2="90%" y2="100%">
            <Stop offset="0%" stopColor={outfitLight} />
            <Stop offset="55%" stopColor={config.outfitPrimaryColor} />
            <Stop offset="100%" stopColor={outfitDark} />
          </LinearGradient>
          <LinearGradient id={`${uid}-accent`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={accentLight} />
            <Stop offset="100%" stopColor={config.outfitAccentColor} />
          </LinearGradient>
          <RadialGradient id={`${uid}-shadow`} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#090112" stopOpacity="0.58" />
            <Stop offset="100%" stopColor="#090112" stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/* Ground contact shadow */}
        <Ellipse cx="93" cy={isSeated ? 222 : 248} rx={isSeated ? 56 : 44} ry="10" fill={`url(#${uid}-shadow)`} />

        {/* Back hair layer for depth */}
        {renderBackHair()}

        {/* Legs & shoes */}
        {isSeated ? (
          <G>
            <Rect x="62" y="182" width="62" height="28" rx="14" fill={isTraditionalDraped ? `url(#${uid}-outfit)` : config.bottomColor} />
            <Ellipse cx="72" cy="215" rx="15" ry="9" fill={config.shoeColor} />
            <Ellipse cx="114" cy="215" rx="15" ry="9" fill={config.shoeColor} />
          </G>
        ) : (
          <G>
            {isTraditionalDraped ? (
              <Path d="M 60 166 L 126 166 L 140 238 L 46 238 Z" fill={`url(#${uid}-outfit)`} />
            ) : (
              <G>
                <Rect x="66" y="176" width="22" height="62" rx="10" fill={config.bottomColor} />
                <Rect x="98" y="176" width="22" height="62" rx="10" fill={config.bottomColor} />
              </G>
            )}
            {/* Shoes with subtle rim highlight */}
            <Ellipse cx="74" cy="242" rx="14" ry="8" fill={config.shoeColor} stroke="#0F172A" strokeWidth="1" />
            <Ellipse cx="71" cy="239" rx="6" ry="2.2" fill="#FFFFFF" opacity="0.28" />
            <Ellipse cx="112" cy="242" rx="14" ry="8" fill={config.shoeColor} stroke="#0F172A" strokeWidth="1" />
            <Ellipse cx="109" cy="239" rx="6" ry="2.2" fill="#FFFFFF" opacity="0.28" />
          </G>
        )}

        {/* Torso & Outfit with 3D draped folds / lapel highlights */}
        <Path
          d="M 59 124 C 59 112 72 108 93 108 C 114 108 127 112 127 124 L 124 182 Q 93 188 62 182 Z"
          fill={`url(#${uid}-outfit)`}
        />

        {/* Saree pallu diagonal silk drape */}
        {config.outfitStyle === 'saree' && (
          <G>
            <Path d="M 62 114 L 122 114 L 78 186 L 56 176 Z" fill={`url(#${uid}-accent)`} opacity="0.26" />
            <Path d="M 60 116 Q 94 148 126 116" fill="none" stroke={`url(#${uid}-accent)`} strokeWidth="5" opacity="0.92" />
            <Path d="M 50 232 L 136 232" fill="none" stroke={`url(#${uid}-accent)`} strokeWidth="6" opacity="0.88" />
          </G>
        )}

        {/* Jacket zipper & lapel */}
        {(config.outfitStyle === 'jacket' || config.outfitStyle === 'shirt') && (
          <G>
            <Line x1="93" y1="112" x2="93" y2="180" stroke={config.outfitAccentColor} strokeWidth="2.4" opacity="0.85" />
            <Path d="M 79 110 L 93 128 L 107 110" fill="#FFFFFF" opacity="0.22" />
          </G>
        )}

        {/* Kurta / Hoodie subtle collar */}
        {(config.outfitStyle === 'kurta' || config.outfitStyle === 'hoodie' || config.outfitStyle === 'sweater') && (
          <G>
            <Path d="M 78 110 Q 93 124 108 110" fill="none" stroke={config.outfitAccentColor} strokeWidth="3.2" strokeLinecap="round" opacity="0.85" />
            {config.outfitStyle === 'hoodie' && (
              <G>
                <Line x1="87" y1="118" x2="86" y2="136" stroke="#FFFFFF" strokeWidth="2" opacity="0.65" />
                <Line x1="99" y1="118" x2="100" y2="136" stroke="#FFFFFF" strokeWidth="2" opacity="0.65" />
              </G>
            )}
          </G>
        )}

        {/* Neck with soft ambient chin shadow */}
        <Rect x="84" y="96" width="18" height="19" rx="7" fill={`url(#${uid}-skin)`} />
        <Ellipse cx="93" cy="102" rx="9" ry="4" fill="#3B1A08" opacity="0.18" />

        {/* Necklace accessory */}
        {(config.accessory === 'necklace' || config.accessory === 'bindi_jhumka') && (
          <Path d="M 76 112 Q 93 124 110 112" fill="none" stroke="#FFFBEB" strokeWidth="2.8" strokeDasharray="1 5" strokeLinecap="round" />
        )}

        {/* Arms */}
        {renderArms()}

        {/* Ears & Jhumka earrings */}
        <Ellipse cx="57" cy="76" rx="6.5" ry="9" fill={`url(#${uid}-skin)`} />
        <Ellipse cx="129" cy="76" rx="6.5" ry="9" fill={`url(#${uid}-skin)`} />
        {config.accessory === 'bindi_jhumka' && (
          <G>
            <Circle cx="55" cy="86" r="4.5" fill="#FDE68A" stroke="#B45309" strokeWidth="1" />
            <Circle cx="131" cy="86" r="4.5" fill="#FDE68A" stroke="#B45309" strokeWidth="1" />
          </G>
        )}

        {/* 3D-shaded sculpted head */}
        <Ellipse cx="93" cy="70" rx="35" ry="37" fill={`url(#${uid}-skin)`} />
        {/* Soft specular brow glow */}
        <Ellipse cx="82" cy="54" rx="14" ry="8" fill="#FFFFFF" opacity="0.12" />

        {/* Rosy cheeks */}
        <Ellipse cx="70" cy="82" rx="7.5" ry="4.2" fill="#FB7185" opacity={config.blushIntensity * 0.45} />
        <Ellipse cx="116" cy="82" rx="7.5" ry="4.2" fill="#FB7185" opacity={config.blushIntensity * 0.45} />

        {/* Eyebrows */}
        <Path d="M 69 63 Q 77 59 84 62" fill="none" stroke={hairDark} strokeWidth="2.2" strokeLinecap="round" />
        <Path d="M 102 62 Q 109 59 117 63" fill="none" stroke={hairDark} strokeWidth="2.2" strokeLinecap="round" />

        {/* Bindi */}
        {(config.accessory === 'bindi_jhumka' || config.accessory === 'jasmine_hair') && (
          <Circle cx="93" cy="60" r="2.1" fill="#E11D48" />
        )}

        {/* Eyes & Mouth */}
        {renderEyes()}
        {renderMouth()}

        {/* Subtle nose highlight */}
        <Path d="M 92 78 Q 95 82 91 83" fill="none" stroke={skinShadow} strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />

        {/* Glasses accessory */}
        {config.accessory === 'glasses' && (
          <G stroke="#1E1B4B" strokeWidth="2.2" fill="rgba(255,255,255,0.12)">
            <Circle cx="77" cy="73" r="10.5" />
            <Circle cx="109" cy="73" r="10.5" />
            <Line x1="87.5" y1="73" x2="98.5" y2="73" />
          </G>
        )}

        {/* Front hair layer */}
        {renderFrontHair()}

        {/* Rose pin or jasmine flower */}
        {(config.accessory === 'rose_pin' || config.accessory === 'jasmine_hair') && (
          <G>
            <Circle cx="120" cy="48" r="6" fill={config.accessory === 'rose_pin' ? '#E11D48' : '#FFFBEB'} />
            <Circle cx="120" cy="48" r="2.5" fill={config.accessory === 'rose_pin' ? '#FDA4AF' : '#FDE047'} />
          </G>
        )}

        {/* Headphones accessory */}
        {config.accessory === 'headphones' && (
          <G>
            <Path d="M 55 70 C 55 24 131 24 131 70" fill="none" stroke="#E879F9" strokeWidth="5" />
            <Rect x="49" y="64" width="12" height="22" rx="6" fill="#3B0764" stroke="#E879F9" strokeWidth="2" />
            <Rect x="125" y="64" width="12" height="22" rx="6" fill="#3B0764" stroke="#E879F9" strokeWidth="2" />
          </G>
        )}
      </Svg>
    </Animated.View>
  );
});
