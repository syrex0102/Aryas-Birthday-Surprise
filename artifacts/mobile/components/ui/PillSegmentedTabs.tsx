import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { triggerGentleHaptic } from '@/utils/haptics';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import AppIcon, { type AppIconName } from '@/components/AppIcon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

export interface PillTabPalette {
  gradient: readonly [string, string];
  trackBg?: string;
  trackBorder?: string;
  pillBorder?: string;
  activeTextColor?: string;
  inactiveTextColor?: string;
  badgeBg?: string;
  badgeTextColor?: string;
}

export const SECTION_TAB_PALETTES = {
  gallery: {
    gradient: ['#F472B6', '#C92A82'] as const,
    trackBg: 'rgba(24, 6, 40, 0.78)',
    trackBorder: 'rgba(255, 206, 232, 0.24)',
    pillBorder: 'rgba(255, 224, 240, 0.56)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#F3CBDF',
  },
  diary: {
    gradient: ['#FF5AA8', '#D62482'] as const,
    trackBg: 'rgba(28, 7, 42, 0.84)',
    trackBorder: 'rgba(255, 196, 228, 0.22)',
    pillBorder: 'transparent',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#F3CBDF',
  },
  diaryLight: {
    gradient: ['#EC4899', '#BE185D'] as const,
    trackBg: 'rgba(131, 24, 67, 0.10)',
    trackBorder: 'rgba(190, 24, 93, 0.24)',
    pillBorder: 'transparent',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#831843',
  },
  bookmarks: {
    gradient: ['#F5D28A', '#D97706'] as const,
    trackBg: 'rgba(24, 8, 36, 0.78)',
    trackBorder: 'rgba(245, 210, 138, 0.26)',
    pillBorder: 'rgba(254, 243, 199, 0.58)',
    activeTextColor: '#251002',
    inactiveTextColor: '#E8D1DD',
    badgeBg: 'rgba(37, 16, 2, 0.22)',
    badgeTextColor: '#251002',
  },
  liked: {
    gradient: ['#FB7185', '#DB2777'] as const,
    trackBg: 'rgba(24, 6, 36, 0.78)',
    trackBorder: 'rgba(251, 113, 133, 0.28)',
    pillBorder: 'rgba(255, 228, 235, 0.55)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#F3CBE0',
  },
  letters: {
    gradient: ['#EC4899', '#9D174D'] as const,
    trackBg: 'rgba(24, 6, 38, 0.78)',
    trackBorder: 'rgba(244, 114, 182, 0.26)',
    pillBorder: 'rgba(255, 220, 238, 0.5)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#EFC9DF',
  },
  messenger: {
    gradient: ['#C084FC', '#7E22CE'] as const,
    trackBg: 'rgba(22, 7, 38, 0.80)',
    trackBorder: 'rgba(192, 132, 252, 0.28)',
    pillBorder: 'rgba(233, 213, 255, 0.52)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#DCC4EE',
  },
  melody: {
    gradient: ['#F472B6', '#9333EA'] as const,
    trackBg: 'rgba(26, 6, 40, 0.78)',
    trackBorder: 'rgba(232, 121, 249, 0.28)',
    pillBorder: 'rgba(250, 232, 255, 0.54)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#EACAE8',
  },
  player: {
    gradient: ['#E879F9', '#A21CAF'] as const,
    trackBg: 'rgba(24, 6, 40, 0.78)',
    trackBorder: 'rgba(232, 121, 249, 0.28)',
    pillBorder: 'rgba(250, 232, 255, 0.52)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#ECCCEE',
  },
  carrom: {
    gradient: ['#FACC15', '#CA8A04'] as const,
    trackBg: 'rgba(24, 10, 4, 0.72)',
    trackBorder: 'rgba(250, 204, 21, 0.30)',
    pillBorder: 'rgba(254, 249, 195, 0.62)',
    activeTextColor: '#3B1803',
    inactiveTextColor: '#FDE6C4',
  },
  collection: {
    gradient: ['#34D399', '#059669'] as const,
    trackBg: 'rgba(12, 18, 28, 0.78)',
    trackBorder: 'rgba(52, 211, 153, 0.28)',
    pillBorder: 'rgba(209, 250, 229, 0.54)',
    activeTextColor: '#042317',
    inactiveTextColor: '#CFEFE2',
  },
  tournaments: {
    gradient: ['#38BDF8', '#2563EB'] as const,
    trackBg: 'rgba(12, 16, 36, 0.78)',
    trackBorder: 'rgba(56, 189, 248, 0.28)',
    pillBorder: 'rgba(224, 242, 254, 0.54)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#CBDDF6',
  },
  bucket: {
    gradient: ['#34D399', '#0D9488'] as const,
    trackBg: 'rgba(10, 22, 30, 0.76)',
    trackBorder: 'rgba(52, 211, 153, 0.28)',
    pillBorder: 'rgba(204, 251, 241, 0.52)',
    activeTextColor: '#04261E',
    inactiveTextColor: '#CBEBE2',
  },
  surprises: {
    gradient: ['#F472B6', '#9333EA'] as const,
    trackBg: 'rgba(26, 6, 40, 0.78)',
    trackBorder: 'rgba(244, 114, 182, 0.28)',
    pillBorder: 'rgba(255, 224, 244, 0.52)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#ECC7E8',
  },
  journey: {
    gradient: ['#60A5FA', '#4F46E5'] as const,
    trackBg: 'rgba(16, 8, 38, 0.78)',
    trackBorder: 'rgba(96, 165, 250, 0.28)',
    pillBorder: 'rgba(224, 231, 255, 0.52)',
    activeTextColor: '#FFFFFF',
    inactiveTextColor: '#CBD5F6',
  },
} satisfies Record<string, PillTabPalette>;

export interface PillTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: AppIconName;
  count?: number;
}

interface PillSegmentedTabsProps<T extends string> {
  items: ReadonlyArray<PillTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  palette?: PillTabPalette;
  variant?: 'stacked' | 'inline';
  scrollable?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const GUTTER = 4;
const SETTLE_MS = 160;

/**
 * Old-Gallery-inspired capsule segmented switcher with smooth 120 FPS Reanimated
 * sliding gradient pill (zero boxy outlines) tailored per section palette.
 */
export function PillSegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  palette = SECTION_TAB_PALETTES.gallery,
  variant = 'inline',
  scrollable = false,
  height,
  style,
  accessibilityLabel,
}: PillSegmentedTabsProps<T>) {
  const reduceMotion = useReducedMotion();
  const theme = useSanctuaryTheme();
  const [trackWidth, setTrackWidth] = useState(0);

  const resolvedHeight = height ?? (variant === 'stacked' ? 56 : 44);
  const activeIdx = Math.max(0, items.findIndex((i) => i.id === value));
  // Account for 1px shell border on left/right and top/bottom so the active capsule stays centered symmetrically.
  const innerWidth = Math.max(0, trackWidth - 2 - GUTTER * 2);
  const segmentWidth = items.length > 0 ? innerWidth / items.length : 0;

  const pillX = useSharedValue(0);

  useEffect(() => {
    if (scrollable || segmentWidth <= 0) return;
    const target = activeIdx * segmentWidth;
    pillX.value = withTiming(target, {
      duration: reduceMotion ? 0 : SETTLE_MS,
      easing: Easing.out(Easing.cubic),
    });
  }, [activeIdx, pillX, reduceMotion, scrollable, segmentWidth]);

  const activePillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const nextW = Math.round(e.nativeEvent.layout.width);
    setTrackWidth((prev) => (Math.abs(prev - nextW) < 2 ? prev : nextW));
  }, []);

  const handlePress = useCallback(
    (nextId: T) => {
      if (nextId === value) return;
      triggerGentleHaptic('selection');
      onChange(nextId);
    },
    [onChange, value],
  );

  const useLightTrack = theme.isLight && palette !== SECTION_TAB_PALETTES.diaryLight;
  const trackBg = useLightTrack ? theme.surfaceNav : (palette.trackBg ?? 'rgba(24, 6, 40, 0.78)');
  const trackBorder = useLightTrack ? theme.surfaceNavBorder : (palette.trackBorder ?? 'rgba(255, 255, 255, 0.18)');
  const pillBorder = useLightTrack ? theme.accentBorder : (palette.pillBorder ?? 'rgba(255, 255, 255, 0.48)');
  const activeText = palette.activeTextColor ?? '#FFFFFF';
  const inactiveText = useLightTrack ? theme.textPrimary : (palette.inactiveTextColor ?? '#E8D0E2');

  if (scrollable) {
    return (
      <View
        style={[
          styles.shell,
          styles.shellScrollable,
          { backgroundColor: trackBg, borderColor: trackBorder },
          style,
        ]}
        accessibilityRole="tablist"
        accessibilityLabel={accessibilityLabel}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollTrack}
        >
          {items.map((item) => {
            const active = item.id === value;
            return (
              <Pressable
                key={item.id}
                onPress={() => handlePress(item.id)}
                android_disableSound
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.scrollItem,
                  active && [styles.scrollItemActive, { borderColor: pillBorder }],
                  pressed && !active && styles.pressedTab,
                ]}
              >
                {active && (
                  <LinearGradient
                    colors={palette.gradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                )}
                {item.icon ? (
                  <AppIcon
                    name={item.icon}
                    size={13.5}
                    color={active ? activeText : inactiveText}
                  />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={[
                    styles.labelInline,
                    { color: active ? activeText : inactiveText },
                  ]}
                >
                  {item.label}
                </Text>
                {typeof item.count === 'number' ? (
                  <View
                    style={[
                      styles.countPill,
                      active && {
                        backgroundColor: palette.badgeBg ?? 'rgba(255,255,255,0.22)',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.countTxt,
                        {
                          color: active
                            ? (palette.badgeTextColor ?? activeText)
                            : inactiveText,
                        },
                      ]}
                    >
                      {item.count}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.shell,
        {
          height: resolvedHeight,
          backgroundColor: trackBg,
          borderColor: trackBorder,
        },
        style,
      ]}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      <View pointerEvents="none" style={styles.topSheen} />
      <View style={styles.equalTrack}>
        {segmentWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activePill,
              {
                width: segmentWidth,
                height: Math.max(24, resolvedHeight - 2 - GUTTER * 2),
                borderColor: pillBorder,
              },
              activePillStyle,
            ]}
          >
            <LinearGradient
              colors={palette.gradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        )}

        {items.map((item) => {
          const active = item.id === value;
          return (
            <Pressable
              key={item.id}
              onPress={() => handlePress(item.id)}
              android_disableSound
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
              style={({ pressed }) => [
                styles.equalButton,
                pressed && !active && styles.pressedTab,
              ]}
            >
              <View
                style={
                  variant === 'stacked' ? styles.contentStacked : styles.contentInline
                }
              >
                {variant === 'stacked' && typeof item.count === 'number' ? (
                  <View style={styles.stackedTopRow}>
                    {item.icon ? (
                      <AppIcon
                        name={item.icon}
                        size={14}
                        color={active ? activeText : inactiveText}
                      />
                    ) : null}
                    <View
                      style={[
                        styles.countPill,
                        {
                          backgroundColor: active
                            ? (palette.badgeBg ?? 'rgba(255,255,255,0.24)')
                            : useLightTrack
                              ? 'rgba(139, 34, 98, 0.12)'
                              : 'rgba(255,255,255,0.14)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.countTxt,
                          {
                            color: active
                              ? (palette.badgeTextColor ?? activeText)
                              : inactiveText,
                          },
                        ]}
                      >
                        {item.count}
                      </Text>
                    </View>
                  </View>
                ) : (
                  item.icon ? (
                    <AppIcon
                      name={item.icon}
                      size={variant === 'stacked' ? 15 : 13.5}
                      color={active ? activeText : inactiveText}
                    />
                  ) : null
                )}
                <Text
                  numberOfLines={1}
                  style={[
                    variant === 'stacked' ? styles.labelStacked : styles.labelInline,
                    { color: active ? activeText : inactiveText },
                  ]}
                >
                  {item.label}
                </Text>
                {variant !== 'stacked' && typeof item.count === 'number' ? (
                  <View
                    style={[
                      styles.countPill,
                      {
                        backgroundColor: active
                          ? (palette.badgeBg ?? 'rgba(255,255,255,0.22)')
                          : useLightTrack
                            ? 'rgba(139, 34, 98, 0.12)'
                            : 'rgba(255,255,255,0.14)',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.countTxt,
                        {
                          color: active
                            ? (palette.badgeTextColor ?? activeText)
                            : inactiveText,
                        },
                      ]}
                    >
                      {item.count}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  shellScrollable: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  topSheen: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  equalTrack: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: GUTTER,
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    left: GUTTER,
    top: GUTTER,
    borderRadius: 999,
    overflow: 'hidden',
    shadowColor: '#F472B6',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  equalButton: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  contentInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    maxWidth: '100%',
  },
  contentStacked: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
  },
  labelStacked: {
    fontSize: 11,
    fontWeight: '800',
  },
  labelInline: {
    fontSize: 12.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  stackedTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  countPill: {
    minWidth: 18,
    height: 17,
    paddingHorizontal: 5,
    borderRadius: 8.5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countTxt: {
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  scrollTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  scrollItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  scrollItemActive: {
    borderWidth: 0,
  },
  pressedTab: {
    opacity: 0.82,
    transform: [{ scale: 0.965 }],
  },
});

export default PillSegmentedTabs;
