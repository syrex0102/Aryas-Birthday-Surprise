import React from 'react';
import { Platform, StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type AppIconName =
  | 'alert-circle'
  | 'arrow-right'
  | 'arrow-up-right'
  | 'book-open'
  | 'bookmark'
  | 'bookmark-filled'
  | 'chevron-left'
  | 'chevron-right'
  | 'maximize'
  | 'gift'
  | 'grid'
  | 'heart'
  | 'heart-filled'
  | 'home'
  | 'image'
  | 'mail'
  | 'lock'
  | 'music'
  | 'pause'
  | 'play'
  | 'search'
  | 'star'
  | 'user'
  | 'users'
  | 'x'
  | 'x-circle';

interface AppIconProps {
  name: AppIconName;
  size?: number;
  color: string;
  style?: StyleProp<ViewStyle>;
}

export default function AppIcon({ name, size = 20, color, style }: AppIconProps) {
  const filled = name.endsWith('-filled');
  const iconName = name.replace('-filled', '') as AppIconName;

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      // On web the SVG is statically positioned, so absolutely positioned glass layers would paint over it.
      style={Platform.OS === 'web' ? [{ position: 'relative' }, style] : style}
      {...(Platform.OS === 'web' ? { 'aria-hidden': true } : { accessible: false })}
    >
      {iconName === 'alert-circle' && (
        <>
          <Circle cx={12} cy={12} r={10} />
          <Path d="M12 8v4m0 4h.01" />
        </>
      )}
      {iconName === 'arrow-right' && <Path d="M5 12h14m-7-7 7 7-7 7" />}
      {iconName === 'chevron-left' && <Path d="m15 18-6-6 6-6" />}
      {iconName === 'chevron-right' && <Path d="m9 18 6-6-6-6" />}
      {iconName === 'maximize' && <Path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />}
      {iconName === 'arrow-up-right' && <Path d="M7 17 17 7M7 7h10v10" />}
      {iconName === 'book-open' && (
        <>
          <Path d="M12 7v14" />
          <Path d="M3 18V5a2 2 0 0 1 2-2h3a4 4 0 0 1 4 4 4 4 0 0 1 4-4h3a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1h-4a4 4 0 0 0-4 2 4 4 0 0 0-4-2H4a1 1 0 0 1-1-1Z" />
        </>
      )}
      {iconName === 'bookmark' && (
        <Path
          d="M6 3h12v18l-6-4-6 4V3Z"
          fill={filled ? color : 'none'}
        />
      )}
      {iconName === 'gift' && (
        <>
          <Rect x={3} y={8} width={18} height={13} rx={2} />
          <Rect x={2} y={5} width={20} height={3} rx={1} />
          <Path d="M12 5v16m0-16c0-4-6-4-6-1 0 2 3 2 6 2m0-1c0-4 6-4 6-1 0 2-3 2-6 2" />
        </>
      )}
      {iconName === 'grid' && (
        <>
          <Rect x={3} y={3} width={8} height={8} rx={1} />
          <Rect x={13} y={3} width={8} height={8} rx={1} />
          <Rect x={3} y={13} width={8} height={8} rx={1} />
          <Rect x={13} y={13} width={8} height={8} rx={1} />
        </>
      )}
      {iconName === 'heart' && (
        <Path
          d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z"
          fill={filled ? color : 'none'}
        />
      )}
      {iconName === 'home' && (
        <>
          <Path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10Z" />
        </>
      )}
      {iconName === 'image' && (
        <>
          <Rect x={3} y={3} width={18} height={18} rx={2} />
          <Circle cx={8.5} cy={8.5} r={1.5} />
          <Path d="m21 15-5-5L5 21" />
        </>
      )}
      {iconName === 'mail' && (
        <>
          <Rect x={3} y={5} width={18} height={14} rx={2} />
          <Path d="m3 7 9 6 9-6" />
        </>
      )}
      {iconName === 'lock' && (
        <>
          <Rect x={4} y={10} width={16} height={11} rx={2} />
          <Path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
        </>
      )}
      {iconName === 'music' && (
        <>
          <Path d="M9 18V5l12-2v13" />
          <Circle cx={6} cy={18} r={3} />
          <Circle cx={18} cy={16} r={3} />
        </>
      )}
      {iconName === 'pause' && <Path d="M8 5v14m8-14v14" />}
      {iconName === 'play' && <Path d="m8 5 12 7-12 7V5Z" fill={color} />}
      {iconName === 'search' && (
        <>
          <Circle cx={11} cy={11} r={7} />
          <Path d="m20 20-4-4" />
        </>
      )}
      {iconName === 'star' && (
        <Path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" />
      )}
      {iconName === 'user' && (
        <>
          <Circle cx={12} cy={8} r={4} />
          <Path d="M4 21c0-4 3.5-7 8-7s8 3 8 7" />
        </>
      )}
      {iconName === 'users' && (
        <>
          <Path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <Circle cx={10} cy={7} r={4} />
          <Path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
        </>
      )}
      {iconName === 'x' && <Path d="m18 6-12 12M6 6l12 12" />}
      {iconName === 'x-circle' && (
        <>
          <Circle cx={12} cy={12} r={10} />
          <Path d="m15 9-6 6m0-6 6 6" />
        </>
      )}
    </Svg>
  );
}
