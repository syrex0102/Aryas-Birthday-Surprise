import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

interface EmptyStateViewProps {
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
  accentColor?: string;
  light?: boolean;
}

/**
 * Illustrated SVG empty state used consistently across Gallery, Diary, and Collection
 * to keep screens warm and alive without bulky raster assets.
 */
export function EmptyStateView({
  title,
  subtitle,
  actionLabel,
  onAction,
  accentColor = '#FF5AA8',
  light = false,
}: EmptyStateViewProps) {
  return (
    <View
      style={[
        styles.box,
        {
          backgroundColor: light ? 'rgba(92, 64, 34, 0.08)' : 'rgba(255, 255, 255, 0.05)',
          borderColor: light ? 'rgba(92, 64, 34, 0.18)' : `${accentColor}44`,
        },
      ]}
    >
      <Svg width={68} height={68} viewBox="0 0 68 68">
        <Defs>
          <SvgGradient id="emptyHeartGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={accentColor} stopOpacity="0.92" />
            <Stop offset="1" stopColor="#F5D28A" stopOpacity="0.72" />
          </SvgGradient>
        </Defs>
        <Circle cx={34} cy={34} r={30} fill={accentColor} fillOpacity={0.12} stroke={accentColor} strokeOpacity={0.28} strokeWidth={1.2} />
        <Path
          d="M34 48 C22 40 16 32 22 25 C26 20 31 22 34 26 C37 22 42 20 46 25 C52 32 46 40 34 48 Z"
          fill="url(#emptyHeartGrad)"
        />
        <Circle cx={51} cy={18} r={2.5} fill="#F5D28A" />
        <Circle cx={16} cy={22} r={1.8} fill="#FF5AA8" />
      </Svg>
      <Text style={[styles.title, { color: light ? '#2E1F11' : '#FFF7FA' }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: light ? 'rgba(46,31,17,0.72)' : '#D5B8D2' }]}>{subtitle}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity
          onPress={onAction}
          style={[styles.btn, { backgroundColor: accentColor }]}
          activeOpacity={0.85}
        >
          <Text style={styles.btnText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
  },
  title: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  btn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 16,
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
