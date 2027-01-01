import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Line,
  Path,
  Polygon,
  Rect,
} from 'react-native-svg';
import type { MuseumHallId } from '@/services/features/expansionFeaturesModel';

interface LogoProps {
  hallId: MuseumHallId;
  exhibitId?: string;
  accentColor: string;
  size?: number;
  badgeMode?: boolean;
}

export type MuseumLogoKind =
  | 'love_letter'
  | 'bouquet'
  | 'shayari_book'
  | 'gallery_frame'
  | 'scrapbook'
  | 'melody'
  | 'voice_vault'
  | 'constellation'
  | 'milestone';

export function resolveMuseumLogoKind(hallId: MuseumHallId, exhibitId?: string): MuseumLogoKind {
  if (exhibitId) {
    if (exhibitId === 'ex-flower-bouquets') return 'bouquet';
    if (exhibitId === 'ex-letters-collection') return 'love_letter';
    if (exhibitId === 'ex-shayari-archive') return 'shayari_book';
    if (exhibitId.startsWith('ex-sb-')) return 'scrapbook';
    if (exhibitId.startsWith('ex-photo-')) return 'gallery_frame';
    if (exhibitId === 'ex-melody-hall') return 'melody';
    if (exhibitId === 'ex-voice-hall') return 'voice_vault';
    if (exhibitId.startsWith('ex-star-')) return 'constellation';
    if (exhibitId.startsWith('ex-mile-')) return 'milestone';
  }
  switch (hallId) {
    case 'letters':
      return 'love_letter';
    case 'shayari':
      return 'shayari_book';
    case 'gallery':
      return 'gallery_frame';
    case 'voices-melody':
      return 'melody';
    case 'constellation-chapters':
      return 'constellation';
  }
}

export function MuseumSectionLogo({
  hallId,
  exhibitId,
  accentColor,
  size = 38,
  badgeMode = false,
}: LogoProps) {
  const kind = resolveMuseumLogoKind(hallId, exhibitId);

  const glyph = (() => {
    switch (kind) {
      case 'love_letter':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            {/* Stationery letter sheet peeking above envelope */}
            <Rect x={11} y={7} width={26} height={22} rx={3} fill={`${accentColor}30`} stroke={accentColor} strokeWidth={1.8} />
            <Line x1={16} y1={13} x2={32} y2={13} stroke={accentColor} strokeWidth={1.6} strokeLinecap="round" />
            <Line x1={16} y1={17.5} x2={27} y2={17.5} stroke={accentColor} strokeWidth={1.5} strokeLinecap="round" opacity={0.8} />
            {/* Envelope body */}
            <Rect x={6} y={18} width={36} height={23} rx={4} fill={`${accentColor}22`} stroke={accentColor} strokeWidth={2} />
            <Path d="M7 20L24 31L41 20" stroke={accentColor} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
            {/* Small wax heart seal */}
            <Path
              d="M24 35.5C24 35.5 19.5 32.6 19.5 29.7C19.5 28.1 20.8 27 22.3 27C23.2 27 23.8 27.5 24 28C24.2 27.5 24.8 27 25.7 27C27.2 27 28.5 28.1 28.5 29.7C28.5 32.6 24 35.5 24 35.5Z"
              fill={accentColor}
            />
          </Svg>
        );

      case 'bouquet':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            {/* Stems */}
            <Path d="M24 26L19 41M24 26L24 42M24 26L29 41" stroke="#34D399" strokeWidth={1.8} strokeLinecap="round" />
            {/* Leaves */}
            <Path d="M18 33C14 31 12 27 14 25C16.5 25.5 19 29 18 33Z" fill="#34D399" opacity={0.8} />
            <Path d="M30 33C34 31 36 27 34 25C31.5 25.5 29 29 30 33Z" fill="#34D399" opacity={0.8} />
            {/* Layered flower petals */}
            <Circle cx={17} cy={17} r={5.5} fill={`${accentColor}55`} stroke={accentColor} strokeWidth={1.6} />
            <Circle cx={31} cy={17} r={5.5} fill={`${accentColor}55`} stroke={accentColor} strokeWidth={1.6} />
            <Circle cx={24} cy={12} r={6} fill={`${accentColor}70`} stroke={accentColor} strokeWidth={1.7} />
            <Circle cx={24} cy={20} r={5.5} fill={`${accentColor}90`} stroke={accentColor} strokeWidth={1.7} />
            <Circle cx={24} cy={16} r={2.5} fill="#FEF08A" />
            {/* Ribbon bow */}
            <Path d="M19 34C21.5 35.5 26.5 35.5 29 34" stroke="#F472B6" strokeWidth={2.2} strokeLinecap="round" />
            <Circle cx={24} cy={34.5} r={2.2} fill="#F472B6" />
          </Svg>
        );

      case 'shayari_book':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            {/* Open poetry book */}
            <Path
              d="M6 13C11 11 19 12 24 16C29 12 37 11 42 13V36C37 34 29 35 24 39C19 35 11 34 6 36V13Z"
              fill={`${accentColor}20`}
              stroke={accentColor}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            <Line x1={24} y1={16} x2={24} y2={38} stroke={accentColor} strokeWidth={1.6} />
            {/* Verse lines */}
            <Line x1={10} y1={20} x2={19} y2={21} stroke={accentColor} strokeWidth={1.5} strokeLinecap="round" />
            <Line x1={10} y1={25} x2={18} y2={26} stroke={accentColor} strokeWidth={1.5} strokeLinecap="round" opacity={0.75} />
            <Line x1={10} y1={30} x2={17} y2={30.5} stroke={accentColor} strokeWidth={1.5} strokeLinecap="round" opacity={0.65} />
            {/* Quill feather pen angled on right page */}
            <Path
              d="M27 32L31 28M30 29C31.5 21.5 37 14 43 9C42.5 16 39 23.5 31 29Z"
              fill={`${accentColor}65`}
              stroke={accentColor}
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        );

      case 'gallery_frame':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            {/* Back polaroid shadow frame */}
            <Rect x={12} y={7} width={28} height={28} rx={4} fill={`${accentColor}16`} stroke={accentColor} strokeWidth={1.5} opacity={0.7} />
            {/* Main foreground frame */}
            <Rect x={7} y={13} width={29} height={28} rx={4} fill={`${accentColor}28`} stroke={accentColor} strokeWidth={2} />
            {/* Camera lens / portrait aperture inside */}
            <Rect x={11} y={17} width={21} height={16} rx={2.5} fill={`${accentColor}22`} stroke={accentColor} strokeWidth={1.4} />
            <Circle cx={21.5} cy={25} r={4.5} fill={`${accentColor}45`} stroke={accentColor} strokeWidth={1.6} />
            <Circle cx={28} cy={20.5} r={1.4} fill={accentColor} />
            {/* Washi corner tape */}
            <Path d="M18 11L25 11L24 14.5L17 14.5Z" fill="#F5D28A" opacity={0.9} />
          </Svg>
        );

      case 'scrapbook':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            <Rect x={9} y={8} width={30} height={32} rx={4} fill={`${accentColor}22`} stroke={accentColor} strokeWidth={2} />
            <Rect x={14} y={14} width={14} height={12} rx={2} fill={`${accentColor}45`} stroke={accentColor} strokeWidth={1.5} />
            <Line x1={14} y1={31} x2={34} y2={31} stroke={accentColor} strokeWidth={1.6} strokeLinecap="round" />
            <Line x1={14} y1={35} x2={27} y2={35} stroke={accentColor} strokeWidth={1.5} strokeLinecap="round" opacity={0.75} />
            <Path d="M29 12L35 16L33 19L27 15Z" fill="#F472B6" opacity={0.9} />
          </Svg>
        );

      case 'melody':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            {/* Headphones arc */}
            <Path d="M10 26V23C10 15.268 16.268 9 24 9C31.732 9 38 15.268 38 23V26" stroke={accentColor} strokeWidth={2.2} strokeLinecap="round" />
            <Rect x={7} y={24} width={6} height={12} rx={3} fill={`${accentColor}50`} stroke={accentColor} strokeWidth={1.8} />
            <Rect x={35} y={24} width={6} height={12} rx={3} fill={`${accentColor}50`} stroke={accentColor} strokeWidth={1.8} />
            {/* Beamed eighth notes */}
            <Path d="M20 33V20L30 18V30" stroke={accentColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={17.5} cy={33} r={2.8} fill={accentColor} />
            <Circle cx={27.5} cy={30.5} r={2.8} fill={accentColor} />
          </Svg>
        );

      case 'voice_vault':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            {/* Studio mic capsule */}
            <Rect x={19} y={9} width={10} height={18} rx={5} fill={`${accentColor}45`} stroke={accentColor} strokeWidth={2} />
            <Path d="M14 23C14 28.523 18.477 33 24 33C29.523 33 34 28.523 34 23" stroke={accentColor} strokeWidth={2} strokeLinecap="round" />
            <Line x1={24} y1={33} x2={24} y2={39} stroke={accentColor} strokeWidth={2} strokeLinecap="round" />
            <Line x1={18} y1={39} x2={30} y2={39} stroke={accentColor} strokeWidth={2} strokeLinecap="round" />
            {/* Acoustic waveform accents */}
            <Line x1={9} y1={19} x2={9} y2={26} stroke={accentColor} strokeWidth={1.8} strokeLinecap="round" opacity={0.75} />
            <Line x1={39} y1={19} x2={39} y2={26} stroke={accentColor} strokeWidth={1.8} strokeLinecap="round" opacity={0.75} />
          </Svg>
        );

      case 'constellation':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            {/* Connected celestial lines */}
            <Path d="M10 30L18 17L29 22L38 11M18 17L25 36L29 22" stroke={accentColor} strokeWidth={1.6} strokeDasharray="2.5 2" opacity={0.85} />
            {/* Stars */}
            <Polygon points="38,7 39.4,10 42.5,10.5 40.2,12.6 40.8,15.8 38,14.2 35.2,15.8 35.8,12.6 33.5,10.5 36.6,10" fill={accentColor} />
            <Circle cx={18} cy={17} r={3} fill={accentColor} />
            <Circle cx={29} cy={22} r={2.6} fill="#F472B6" />
            <Circle cx={10} cy={30} r={2.4} fill={accentColor} />
            <Circle cx={25} cy={36} r={2.4} fill="#FDE68A" />
          </Svg>
        );

      case 'milestone':
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
            {/* Celestial clock & timeline arc */}
            <Circle cx={24} cy={24} r={14} fill={`${accentColor}22`} stroke={accentColor} strokeWidth={2} />
            <Path d="M24 15V24L30 27.5" stroke={accentColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={24} cy={24} r={2.2} fill={accentColor} />
            <Polygon points="37,8 38,10.2 40.4,10.5 38.6,12.2 39,14.5 37,13.4 35,14.5 35.4,12.2 33.6,10.5 36,10.2" fill="#F472B6" />
          </Svg>
        );
    }
  })();

  if (!badgeMode) return glyph;

  return (
    <View
      style={[
        styles.badgeWrap,
        {
          width: size + 14,
          height: size + 14,
          borderRadius: Math.round((size + 14) * 0.34),
          backgroundColor: `${accentColor}1C`,
          borderColor: `${accentColor}55`,
        },
      ]}
    >
      {glyph}
    </View>
  );
}

const styles = StyleSheet.create({
  badgeWrap: {
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
