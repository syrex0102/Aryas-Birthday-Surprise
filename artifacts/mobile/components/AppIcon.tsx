import React from 'react';
import { type ColorValue, Platform, StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export type AppIconName =
  | 'alert-circle'
  | 'arrow-right'
  | 'arrow-up-right'
  | 'book-open'
  | 'bookmark'
  | 'bookmark-filled'
  | 'calendar'
  | 'camera'
  | 'camera-off'
  | 'check'
  | 'check-circle'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'clock'
  | 'copy'
  | 'disc'
  | 'edit'
  | 'feather'
  | 'forward'
  | 'maximize'
  | 'mic'
  | 'mic-off'
  | 'minus'
  | 'phone'
  | 'phone-off'
  | 'pin'
  | 'video'
  | 'gift'
  | 'grid'
  | 'heart'
  | 'heart-filled'
  | 'home'
  | 'image'
  | 'list'
  | 'mail'
  | 'lock'
  | 'message-circle'
  | 'moon'
  | 'music'
  | 'pause'
  | 'play'
  | 'plus'
  | 'refresh-cw'
  | 'repeat'
  | 'search'
  | 'send'
  | 'shield'
  | 'shuffle'
  | 'skip-back'
  | 'skip-forward'
  | 'sliders'
  | 'star'
  | 'stop'
  | 'trash-2'
  | 'upload'
  | 'user'
  | 'users'
  | 'volume-2'
  | 'volume-x'
  | 'wifi-off'
  | 'x'
  | 'x-circle'
  | 'zoom-in';

interface AppIconProps {
  name: AppIconName;
  size?: number;
  color: ColorValue;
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
      {iconName === 'chevron-down' && <Path d="m6 9 6 6 6-6" />}
      {iconName === 'chevron-left' && <Path d="m15 18-6-6 6-6" />}
      {iconName === 'chevron-right' && <Path d="m9 18 6-6-6-6" />}
      {iconName === 'list' && <Path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />}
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
      {iconName === 'stop' && <Rect x={6} y={6} width={12} height={12} rx={1.5} fill={color} />}
      {iconName === 'play' && <Path d="m8 5 12 7-12 7V5Z" fill={color} />}
      {iconName === 'check-circle' && (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Path d="m9 12 2 2 4-4" />
        </>
      )}
      {iconName === 'disc' && (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Circle cx={12} cy={12} r={2.5} />
        </>
      )}
      {iconName === 'repeat' && (
        <>
          <Path d="m17 2 4 4-4 4" />
          <Path d="M3 11V9a4 4 0 0 1 4-4h14" />
          <Path d="m7 22-4-4 4-4" />
          <Path d="M21 13v2a4 4 0 0 1-4 4H3" />
        </>
      )}
      {iconName === 'shield' && (
        <Path d="M12 3 5 6v6c0 5 3.4 8.7 7 9.9 3.6-1.2 7-4.9 7-9.9V6l-7-3Z" />
      )}
      {iconName === 'shuffle' && (
        <>
          <Path d="M16 3h5v5" />
          <Path d="M4 20 21 3" />
          <Path d="M21 16v5h-5" />
          <Path d="M15 15l6 6" />
          <Path d="M4 4l5 5" />
        </>
      )}
      {iconName === 'skip-back' && (
        <>
          <Path d="M19 20 9 12l10-8v16Z" fill={color} />
          <Line x1={5} y1={19} x2={5} y2={5} />
        </>
      )}
      {iconName === 'skip-forward' && (
        <>
          <Path d="m5 4 10 8-10 8V4Z" fill={color} />
          <Line x1={19} y1={5} x2={19} y2={19} />
        </>
      )}
      {iconName === 'upload' && (
        <>
          <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <Path d="m17 8-5-5-5 5" />
          <Path d="M12 3v12" />
        </>
      )}
      {iconName === 'volume-2' && (
        <>
          <Path d="M11 5 6 9H2v6h4l5 4V5Z" />
          <Path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <Path d="M19.1 5a10 10 0 0 1 0 14" />
        </>
      )}
      {iconName === 'volume-x' && (
        <>
          <Path d="M11 5 6 9H2v6h4l5 4V5Z" />
          <Path d="m22 9-6 6" />
          <Path d="m16 9 6 6" />
        </>
      )}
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
      {iconName === 'moon' && (
        <Path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      )}
      {iconName === 'clock' && (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Path d="M12 7v5l3 2" />
        </>
      )}
      {iconName === 'sliders' && (
        <>
          <Line x1={4} y1={21} x2={4} y2={14} />
          <Line x1={4} y1={10} x2={4} y2={3} />
          <Line x1={12} y1={21} x2={12} y2={12} />
          <Line x1={12} y1={8} x2={12} y2={3} />
          <Line x1={20} y1={21} x2={20} y2={16} />
          <Line x1={20} y1={12} x2={20} y2={3} />
          <Line x1={1} y1={14} x2={7} y2={14} />
          <Line x1={9} y1={8} x2={15} y2={8} />
          <Line x1={17} y1={16} x2={23} y2={16} />
        </>
      )}
      {iconName === 'feather' && (
        <>
          <Path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5l6.74-6.76z" />
          <Line x1={16} y1={8} x2={2} y2={22} />
          <Line x1={17.5} y1={15} x2={9} y2={15} />
        </>
      )}
      {iconName === 'message-circle' && (
        <Path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      )}
      {iconName === 'send' && (
        <>
          <Line x1={22} y1={2} x2={11} y2={13} />
          <Path d="M22 2 15 22l-4-9-9-4 20-7z" />
        </>
      )}
      {iconName === 'calendar' && (
        <>
          <Rect x={3} y={4} width={18} height={18} rx={2} />
          <Line x1={16} y1={2} x2={16} y2={6} />
          <Line x1={8} y1={2} x2={8} y2={6} />
          <Line x1={3} y1={10} x2={21} y2={10} />
        </>
      )}
      {iconName === 'check' && <Path d="m20 6-11 11-5-5" />}
      {iconName === 'plus' && (
        <>
          <Line x1={12} y1={5} x2={12} y2={19} />
          <Line x1={5} y1={12} x2={19} y2={12} />
        </>
      )}
      {iconName === 'minus' && <Line x1={5} y1={12} x2={19} y2={12} />}
      {iconName === 'zoom-in' && (
        <>
          <Circle cx={11} cy={11} r={7} />
          <Path d="m20 20-4-4" />
          <Line x1={11} y1={8} x2={11} y2={14} />
          <Line x1={8} y1={11} x2={14} y2={11} />
        </>
      )}
      {iconName === 'trash-2' && (
        <>
          <Path d="M3 6h18" />
          <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
          <Path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </>
      )}
      {iconName === 'refresh-cw' && (
        <>
          <Path d="M23 4v6h-6" />
          <Path d="M1 20v-6h6" />
          <Path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
        </>
      )}
      {iconName === 'wifi-off' && (
        <>
          <Line x1={2} y1={2} x2={22} y2={22} />
          <Path d="M8.5 16.5a5 5 0 0 1 7 0" />
          <Path d="M5 13a10 10 0 0 1 5.17-2.69" />
          <Path d="M16.72 11.06A10.94 10.94 0 0 1 19 13" />
        </>
      )}
      {iconName === 'phone' && (
        <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
      )}
      {iconName === 'phone-off' && (
        <>
          <Path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07" />
          <Path d="M22 16.92v3" />
          <Line x1={2} y1={2} x2={22} y2={22} />
        </>
      )}
      {iconName === 'video' && (
        <>
          <Path d="m23 7-7 5 7 5V7z" />
          <Rect x={1} y={5} width={15} height={14} rx={2} />
        </>
      )}
      {iconName === 'mic' && (
        <>
          <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
          <Path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <Line x1={12} y1={19} x2={12} y2={23} />
          <Line x1={8} y1={23} x2={16} y2={23} />
        </>
      )}
      {iconName === 'mic-off' && (
        <>
          <Line x1={1} y1={1} x2={23} y2={23} />
          <Path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6" />
          <Path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23" />
          <Line x1={12} y1={19} x2={12} y2={23} />
          <Line x1={8} y1={23} x2={16} y2={23} />
        </>
      )}
      {iconName === 'camera' && (
        <>
          <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <Circle cx={12} cy={13} r={4} />
        </>
      )}
      {iconName === 'camera-off' && (
        <>
          <Line x1={2} y1={2} x2={22} y2={22} />
          <Path d="M7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16" />
          <Path d="M9.5 4h5L17 7h3a2 2 0 0 1 2 2v7.5" />
        </>
      )}
      {iconName === 'copy' && (
        <>
          <Rect x={9} y={9} width={13} height={13} rx={2} />
          <Path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </>
      )}
      {iconName === 'pin' && (
        <>
          <Line x1={12} y1={17} x2={12} y2={22} />
          <Path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
        </>
      )}
      {iconName === 'edit' && (
        <Path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
      )}
      {iconName === 'forward' && (
        <>
          <Path d="m15 17 5-5-5-5" />
          <Path d="M4 18v-2a4 4 0 0 1 4-4h12" />
        </>
      )}
    </Svg>
  );
}
