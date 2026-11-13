import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Polyline, Rect } from 'react-native-svg';

type IconProps = {
  name: string;
  size?: number;
  color?: string;
  style?: StyleProp<any>;
};

const HEART_PATH =
  'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';

function featherShapes(name: string) {
  switch (name) {
    case 'alert-circle':
      return (
        <>
          <Circle cx="12" cy="12" r="10" />
          <Line x1="12" y1="8" x2="12" y2="12" />
          <Line x1="12" y1="16" x2="12.01" y2="16" />
        </>
      );
    case 'arrow-right':
      return (
        <>
          <Line x1="5" y1="12" x2="19" y2="12" />
          <Polyline points="12 5 19 12 12 19" />
        </>
      );
    case 'book-open':
      return (
        <>
          <Path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <Path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </>
      );
    case 'chevron-left':
      return <Polyline points="15 18 9 12 15 6" />;
    case 'chevron-right':
      return <Polyline points="9 18 15 12 9 6" />;
    case 'home':
      return (
        <>
          <Path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <Polyline points="9 22 9 12 15 12 15 22" />
        </>
      );
    case 'image':
      return (
        <>
          <Rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
          <Circle cx="8.5" cy="8.5" r="1.5" />
          <Polyline points="21 15 16 10 5 21" />
        </>
      );
    case 'mail':
      return (
        <>
          <Path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
          <Polyline points="22 6 12 13 2 6" />
        </>
      );
    case 'maximize-2':
      return (
        <>
          <Polyline points="15 3 21 3 21 9" />
          <Polyline points="9 21 3 21 3 15" />
          <Line x1="21" y1="3" x2="14" y2="10" />
          <Line x1="3" y1="21" x2="10" y2="14" />
        </>
      );
    case 'search':
      return (
        <>
          <Circle cx="11" cy="11" r="8" />
          <Line x1="21" y1="21" x2="16.65" y2="16.65" />
        </>
      );
    case 'star':
      return (
        <Polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      );
    case 'x':
      return (
        <>
          <Line x1="18" y1="6" x2="6" y2="18" />
          <Line x1="6" y1="6" x2="18" y2="18" />
        </>
      );
    case 'x-circle':
      return (
        <>
          <Circle cx="12" cy="12" r="10" />
          <Line x1="15" y1="9" x2="9" y2="15" />
          <Line x1="9" y1="9" x2="15" y2="15" />
        </>
      );
    case 'play':
      return <Polygon points="6 3 20 12 6 21 6 3" />;
    case 'pause':
      return (
        <>
          <Rect x="6" y="4" width="4" height="16" />
          <Rect x="14" y="4" width="4" height="16" />
        </>
      );
    default:
      return null;
  }
}

const FILLED_FEATHER = new Set(['play', 'pause']);

function flattenViewStyle(style: StyleProp<any>): StyleProp<ViewStyle> {
  return style;
}

export function Feather({ name, size = 24, color = '#000', style }: IconProps) {
  const filled = FILLED_FEATHER.has(name);
  return (
    <View style={flattenViewStyle(style)} pointerEvents="none">
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {featherShapes(name)}
      </Svg>
    </View>
  );
}

export function FontAwesome({ name, size = 24, color = '#000', style }: IconProps) {
  let content: React.ReactNode = null;
  if (name === 'heart') {
    content = <Path d={HEART_PATH} fill={color} />;
  } else if (name === 'heart-o') {
    content = <Path d={HEART_PATH} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />;
  } else if (name === 'quote-left') {
    content = (
      <>
        <Path
          d="M3 21c3 0 7-1 7-8V5c0-1.25-.76-2-2-2H4c-1.25 0-2 .75-2 1.97V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .01-1 1.03V20c0 1 0 1 1 1z"
          fill={color}
        />
        <Path
          d="M15 21c3 0 7-1 7-8V5c0-1.25-.76-2-2-2h-4c-1.25 0-2 .75-2 1.97V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"
          fill={color}
        />
      </>
    );
  }
  return (
    <View style={flattenViewStyle(style)} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {content}
      </Svg>
    </View>
  );
}
