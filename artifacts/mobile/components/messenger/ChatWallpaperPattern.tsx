import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, Path, Pattern, Polygon, Rect } from 'react-native-svg';

export type ChatPatternKind =
  | 'hearts'
  | 'home'
  | 'garden'
  | 'frost'
  | 'cosmic'
  | 'arcade'
  | 'festive'
  | 'waves'
  | 'sakura'
  | 'lanterns'
  | 'butterflies'
  | 'music'
  | 'rain'
  | 'clouds'
  | 'diamonds'
  | 'leaves'
  | 'origami'
  | 'aurora';

interface ChatWallpaperPatternProps {
  pattern: ChatPatternKind;
  color: string;
  opacity?: number;
}

/**
 * Lightweight tiled SVG doodle wallpaper (single GPU pattern pass — zero image
 * assets, zero memory overhead, crisp on every Android screen density).
 */
export const ChatWallpaperPattern = React.memo(function ChatWallpaperPattern({
  pattern,
  color,
  opacity = 0.22,
}: ChatWallpaperPatternProps) {
  const pid = `cp-${pattern}`;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={pid} width="96" height="96" patternUnits="userSpaceOnUse">
            {pattern === 'hearts' && (
              <>
                <Path
                  d="M20 26 C20 21, 13 21, 13 26 C13 31, 20 35, 20 37 C20 35, 27 31, 27 26 C27 21, 20 21, 20 26 Z"
                  fill="none"
                  stroke={color}
                  strokeWidth={1.3}
                />
                <Path
                  d="M72 64 C72 60, 66 60, 66 64 C66 68, 72 72, 72 74 C72 72, 78 68, 78 64 C78 60, 72 60, 72 64 Z"
                  fill="none"
                  stroke={color}
                  strokeWidth={1.2}
                />
                <Path
                  d="M66 18 L68 23 L73 25 L68 27 L66 32 L64 27 L59 25 L64 23 Z"
                  fill="none"
                  stroke={color}
                  strokeWidth={1.1}
                />
                <Rect x={16} y={64} width={18} height={13} rx={2.5} fill="none" stroke={color} strokeWidth={1.2} />
                <Path d="M16 66 L25 72 L34 66" fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={46} cy={46} r={2} fill={color} />
                <Circle cx={86} cy={14} r={1.6} fill={color} />
                <Circle cx={10} cy={46} r={1.5} fill={color} />
              </>
            )}

            {pattern === 'home' && (
              <>
                <Path d="M12 28 L24 17 L36 28 M16 26 V37 H32 V26" fill="none" stroke={color} strokeWidth={1.3} strokeLinejoin="round" />
                <Rect x={22} y={30} width={4} height={7} fill="none" stroke={color} strokeWidth={1.1} />
                <Rect x={62} y={20} width={14} height={12} rx={3} fill="none" stroke={color} strokeWidth={1.3} />
                <Path d="M76 23 C81 23, 81 29, 76 29" fill="none" stroke={color} strokeWidth={1.2} />
                <Path d="M62 66 A9 9 0 1 0 74 78 A7 7 0 1 1 62 66 Z" fill="none" stroke={color} strokeWidth={1.3} />
                <Circle cx={22} cy={70} r={8} fill="none" stroke={color} strokeWidth={1.2} />
                <Circle cx={48} cy={48} r={2} fill={color} />
                <Path d="M84 44 L86 48 L90 50 L86 52 L84 56 L82 52 L78 50 L82 48 Z" fill="none" stroke={color} strokeWidth={1} />
              </>
            )}

            {pattern === 'garden' && (
              <>
                <Path d="M22 36 V22 M22 28 C16 28, 15 21, 20 18 C21 21, 23 21, 24 18 C29 21, 28 28, 22 28 Z" fill="none" stroke={color} strokeWidth={1.25} />
                <Path d="M70 28 C64 20, 58 26, 65 32 C58 34, 62 42, 70 36 C78 42, 82 34, 75 32 C82 26, 76 20, 70 28 Z" fill="none" stroke={color} strokeWidth={1.1} />
                <Polygon points="24,62 32,74 24,82 16,74" fill="none" stroke={color} strokeWidth={1.25} />
                <Line x1={24} y1={62} x2={24} y2={82} stroke={color} strokeWidth={1} />
                <Path d="M66 64 C74 62, 78 72, 68 80 C60 76, 60 66, 66 64 Z" fill="none" stroke={color} strokeWidth={1.2} />
                <Circle cx={48} cy={14} r={2} fill={color} />
                <Circle cx={48} cy={52} r={1.8} fill={color} />
                <Circle cx={86} cy={50} r={1.4} fill={color} />
              </>
            )}

            {pattern === 'frost' && (
              <>
                <Line x1={24} y1={14} x2={24} y2={34} stroke={color} strokeWidth={1.2} />
                <Line x1={14} y1={24} x2={34} y2={24} stroke={color} strokeWidth={1.2} />
                <Line x1={17} y1={17} x2={31} y2={31} stroke={color} strokeWidth={1.1} />
                <Line x1={31} y1={17} x2={17} y2={31} stroke={color} strokeWidth={1.1} />
                <Polygon points="70,18 78,24 74,34 66,34 62,24" fill="none" stroke={color} strokeWidth={1.2} />
                <Line x1={68} y1={58} x2={68} y2={82} stroke={color} strokeWidth={1.2} />
                <Line x1={56} y1={70} x2={80} y2={70} stroke={color} strokeWidth={1.2} />
                <Circle cx={24} cy={70} r={6} fill="none" stroke={color} strokeWidth={1.1} strokeDasharray="3 2" />
                <Circle cx={48} cy={46} r={2} fill={color} />
                <Circle cx={88} cy={44} r={1.6} fill={color} />
              </>
            )}

            {pattern === 'cosmic' && (
              <>
                <Path d="M20 18 A10 10 0 1 0 32 32 A8 8 0 1 1 20 18 Z" fill="none" stroke={color} strokeWidth={1.3} />
                <Circle cx={70} cy={26} r={7} fill="none" stroke={color} strokeWidth={1.2} />
                <Line x1={58} y1={31} x2={82} y2={21} stroke={color} strokeWidth={1.1} />
                <Line x1={18} y1={70} x2={38} y2={58} stroke={color} strokeWidth={0.9} strokeDasharray="2 3" />
                <Line x1={38} y1={58} x2={56} y2={74} stroke={color} strokeWidth={0.9} strokeDasharray="2 3" />
                <Circle cx={18} cy={70} r={2} fill={color} />
                <Circle cx={38} cy={58} r={2} fill={color} />
                <Circle cx={56} cy={74} r={2} fill={color} />
                <Path d="M76 62 L78 67 L83 69 L78 71 L76 76 L74 71 L69 69 L74 67 Z" fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={48} cy={14} r={1.5} fill={color} />
              </>
            )}

            {pattern === 'arcade' && (
              <>
                <Rect x={12} y={18} width={28} height={17} rx={8} fill="none" stroke={color} strokeWidth={1.3} />
                <Line x1={20} y1={23} x2={20} y2={30} stroke={color} strokeWidth={1.2} />
                <Line x1={16.5} y1={26.5} x2={23.5} y2={26.5} stroke={color} strokeWidth={1.2} />
                <Circle cx={32} cy={25} r={1.3} fill={color} />
                <Circle cx={35} cy={28} r={1.3} fill={color} />
                <Path d="M70 16 L63 29 H70 L66 38 L77 25 H70 Z" fill="none" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
                <Polygon points="24,60 28,68 37,69 30,75 32,84 24,79 16,84 18,75 11,69 20,68" fill="none" stroke={color} strokeWidth={1.1} />
                <Rect x={60} y={62} width={22} height={16} rx={3} fill="none" stroke={color} strokeWidth={1.2} />
                <Line x1={65} y1={67} x2={77} y2={67} stroke={color} strokeWidth={1} />
                <Circle cx={48} cy={46} r={1.8} fill={color} />
              </>
            )}

            {pattern === 'festive' && (
              <>
                <Polygon points="24,14 14,32 34,32" fill="none" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
                <Line x1={24} y1={32} x2={24} y2={37} stroke={color} strokeWidth={1.3} />
                <Path d="M68 34 V20 L80 17 V31" fill="none" stroke={color} strokeWidth={1.25} />
                <Circle cx={65} cy={34} r={3} fill="none" stroke={color} strokeWidth={1.2} />
                <Circle cx={77} cy={31} r={3} fill="none" stroke={color} strokeWidth={1.2} />
                <Rect x={15} y={64} width={18} height={16} rx={2} fill="none" stroke={color} strokeWidth={1.2} />
                <Line x1={24} y1={64} x2={24} y2={80} stroke={color} strokeWidth={1.1} />
                <Line x1={15} y1={71} x2={33} y2={71} stroke={color} strokeWidth={1.1} />
                <Path d="M70 58 L72 64 L78 66 L72 68 L70 74 L68 68 L62 66 L68 64 Z" fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={46} cy={48} r={2} fill={color} />
              </>
            )}

            {pattern === 'waves' && (
              <>
                <Path d="M4 24 Q16 14 28 24 T52 24 T76 24 T100 24" fill="none" stroke={color} strokeWidth={1.2} />
                <Path d="M4 54 Q16 44 28 54 T52 54 T76 54 T100 54" fill="none" stroke={color} strokeWidth={1.1} />
                <Path d="M4 82 Q16 72 28 82 T52 82 T76 82 T100 82" fill="none" stroke={color} strokeWidth={1.2} />
                <Circle cx={24} cy={38} r={3} fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={72} cy={68} r={2.5} fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={76} cy={14} r={1.8} fill={color} />
              </>
            )}

            {pattern === 'sakura' && (
              <>
                <Path d="M24 22 C24 14, 30 14, 30 22 C30 26, 24 26, 24 22 Z" fill="none" stroke={color} strokeWidth={1.15} />
                <Path d="M24 22 C16 22, 16 28, 24 28 C28 28, 28 22, 24 22 Z" fill="none" stroke={color} strokeWidth={1.15} />
                <Path d="M24 28 C24 36, 30 36, 30 28 C30 24, 24 24, 24 28 Z" fill="none" stroke={color} strokeWidth={1.15} />
                <Path d="M30 22 C38 22, 38 28, 30 28" fill="none" stroke={color} strokeWidth={1.15} />
                <Circle cx={27} cy={25} r={2} fill={color} />
                <Path d="M72 64 C66 60, 62 66, 68 72 C74 68, 76 66, 72 64 Z" fill="none" stroke={color} strokeWidth={1.15} />
                <Path d="M76 20 C72 16, 68 20, 72 25 C76 24, 79 22, 76 20 Z" fill="none" stroke={color} strokeWidth={1.1} />
                <Path d="M18 72 C14 69, 10 73, 14 77 C18 76, 20 74, 18 72 Z" fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={50} cy={48} r={1.6} fill={color} />
                <Circle cx={48} cy={14} r={1.3} fill={color} />
              </>
            )}

            {pattern === 'lanterns' && (
              <>
                <Rect x={16} y={18} width={16} height={22} rx={7} fill="none" stroke={color} strokeWidth={1.25} />
                <Line x1={20} y1={18} x2={28} y2={18} stroke={color} strokeWidth={1.5} />
                <Line x1={24} y1={40} x2={24} y2={46} stroke={color} strokeWidth={1.2} />
                <Circle cx={24} cy={29} r={3} fill="none" stroke={color} strokeWidth={1.1} />
                <Rect x={64} y={54} width={14} height={18} rx={6} fill="none" stroke={color} strokeWidth={1.2} />
                <Line x1={71} y1={72} x2={71} y2={78} stroke={color} strokeWidth={1.2} />
                <Circle cx={71} cy={63} r={2.4} fill="none" stroke={color} strokeWidth={1} />
                <Path d="M68 18 L70 23 L75 25 L70 27 L68 32 L66 27 L61 25 L66 23 Z" fill="none" stroke={color} strokeWidth={1.05} />
                <Circle cx={46} cy={46} r={1.8} fill={color} />
                <Circle cx={14} cy={76} r={1.4} fill={color} />
              </>
            )}

            {pattern === 'butterflies' && (
              <>
                <Path d="M24 28 C16 18, 10 26, 20 32 C12 36, 18 42, 24 34 C30 42, 36 36, 28 32 C38 26, 32 18, 24 28 Z" fill="none" stroke={color} strokeWidth={1.15} />
                <Line x1={24} y1={24} x2={24} y2={38} stroke={color} strokeWidth={1.1} />
                <Path d="M72 64 C65 56, 60 63, 68 68 C62 72, 67 78, 72 70 C77 78, 82 72, 76 68 C84 63, 79 56, 72 64 Z" fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={70} cy={22} r={2} fill={color} />
                <Circle cx={20} cy={74} r={1.8} fill={color} />
                <Circle cx={48} cy={48} r={1.5} fill={color} />
              </>
            )}

            {pattern === 'music' && (
              <>
                <Path d="M20 34 V18 L34 14 V30" fill="none" stroke={color} strokeWidth={1.3} strokeLinejoin="round" />
                <Circle cx={17} cy={34} r={3.5} fill="none" stroke={color} strokeWidth={1.2} />
                <Circle cx={31} cy={30} r={3.5} fill="none" stroke={color} strokeWidth={1.2} />
                <Path d="M62 28 C62 18, 78 18, 78 28" fill="none" stroke={color} strokeWidth={1.3} />
                <Rect x={59} y={26} width={5} height={9} rx={2} fill="none" stroke={color} strokeWidth={1.2} />
                <Rect x={76} y={26} width={5} height={9} rx={2} fill="none" stroke={color} strokeWidth={1.2} />
                <Path d="M22 76 V62 L29 66" fill="none" stroke={color} strokeWidth={1.25} strokeLinecap="round" />
                <Circle cx={19} cy={76} r={3} fill="none" stroke={color} strokeWidth={1.15} />
                <Path d="M62 68 Q68 60 74 68 T86 68" fill="none" stroke={color} strokeWidth={1.15} />
                <Circle cx={46} cy={48} r={1.6} fill={color} />
              </>
            )}

            {pattern === 'rain' && (
              <>
                <Line x1={18} y1={14} x2={12} y2={28} stroke={color} strokeWidth={1.25} strokeLinecap="round" />
                <Line x1={52} y1={10} x2={46} y2={24} stroke={color} strokeWidth={1.15} strokeLinecap="round" />
                <Line x1={84} y1={22} x2={78} y2={36} stroke={color} strokeWidth={1.25} strokeLinecap="round" />
                <Line x1={32} y1={46} x2={26} y2={60} stroke={color} strokeWidth={1.2} strokeLinecap="round" />
                <Line x1={68} y1={44} x2={62} y2={58} stroke={color} strokeWidth={1.15} strokeLinecap="round" />
                <Line x1={16} y1={72} x2={10} y2={86} stroke={color} strokeWidth={1.2} strokeLinecap="round" />
                <Line x1={54} y1={74} x2={48} y2={88} stroke={color} strokeWidth={1.15} strokeLinecap="round" />
                <Path d="M72 78 C72 74, 80 74, 80 78 C80 82, 72 82, 72 78 Z" fill="none" stroke={color} strokeWidth={1} />
                <Circle cx={40} cy={32} r={1.4} fill={color} />
              </>
            )}

            {pattern === 'clouds' && (
              <>
                <Path d="M12 30 H34 C38 30, 38 23, 33 22 C32 16, 23 15, 20 20 C14 19, 10 24, 12 30 Z" fill="none" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
                <Path d="M58 72 H82 C86 72, 86 65, 81 64 C80 58, 71 57, 68 62 C62 61, 56 66, 58 72 Z" fill="none" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
                <Path d="M68 18 A8 8 0 1 0 78 28 A6 6 0 1 1 68 18 Z" fill="none" stroke={color} strokeWidth={1.15} />
                <Circle cx={22} cy={70} r={1.8} fill={color} />
                <Circle cx={46} cy={46} r={1.6} fill={color} />
                <Circle cx={88} cy={42} r={1.3} fill={color} />
              </>
            )}

            {pattern === 'diamonds' && (
              <>
                <Polygon points="48,6 88,48 48,90 8,48" fill="none" stroke={color} strokeWidth={1.05} />
                <Polygon points="48,22 72,48 48,74 24,48" fill="none" stroke={color} strokeWidth={0.95} />
                <Polygon points="48,38 56,48 48,58 40,48" fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={48} cy={48} r={2} fill={color} />
                <Circle cx={8} cy={8} r={1.5} fill={color} />
                <Circle cx={88} cy={88} r={1.5} fill={color} />
              </>
            )}

            {pattern === 'leaves' && (
              <>
                <Path d="M16 38 Q26 16 40 16 Q36 32 16 38 Z" fill="none" stroke={color} strokeWidth={1.2} />
                <Line x1={16} y1={38} x2={36} y2={20} stroke={color} strokeWidth={0.9} />
                <Path d="M82 78 Q72 56 58 56 Q62 72 82 78 Z" fill="none" stroke={color} strokeWidth={1.2} />
                <Line x1={82} y1={78} x2={62} y2={60} stroke={color} strokeWidth={0.9} />
                <Path d="M72 28 Q78 16 86 22 Q80 32 72 28 Z" fill="none" stroke={color} strokeWidth={1.1} />
                <Path d="M24 72 Q18 62 12 68 Q16 78 24 72 Z" fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={48} cy={46} r={1.6} fill={color} />
              </>
            )}

            {pattern === 'origami' && (
              <>
                <Path d="M12 28 L38 16 L28 38 L24 30 Z" fill="none" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
                <Line x1={24} y1={30} x2={38} y2={16} stroke={color} strokeWidth={1} />
                <Path d="M40 16 Q48 12 56 18" fill="none" stroke={color} strokeWidth={0.9} strokeDasharray="3 3" />
                <Path d="M60 72 L86 60 L76 82 L72 74 Z" fill="none" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
                <Polygon points="24,62 32,74 20,76" fill="none" stroke={color} strokeWidth={1.1} />
                <Circle cx={52} cy={48} r={1.6} fill={color} />
                <Circle cx={74} cy={28} r={1.4} fill={color} />
              </>
            )}

            {pattern === 'aurora' && (
              <>
                <Path d="M0 30 Q24 10 48 28 T96 22" fill="none" stroke={color} strokeWidth={1.35} />
                <Path d="M0 40 Q24 22 48 38 T96 34" fill="none" stroke={color} strokeWidth={0.95} opacity={0.75} />
                <Path d="M0 70 Q30 52 60 70 T96 64" fill="none" stroke={color} strokeWidth={1.25} />
                <Path d="M22 14 L23 17 L26 18 L23 19 L22 22 L21 19 L18 18 L21 17 Z" fill="none" stroke={color} strokeWidth={0.9} />
                <Path d="M72 52 L73 55 L76 56 L73 57 L72 60 L71 57 L68 56 L71 55 Z" fill="none" stroke={color} strokeWidth={0.9} />
                <Circle cx={48} cy={84} r={1.5} fill={color} />
              </>
            )}
          </Pattern>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${pid})`} />
      </Svg>
    </View>
  );
});
