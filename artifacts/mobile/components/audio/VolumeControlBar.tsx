import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import AppIcon from '@/components/AppIcon';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

const VOLUME_KNOB_SIZE = 16;

export interface VolumeControlBarProps {
  volume: number;
  muted: boolean;
  accentColor?: string;
  onSetVolume: (next: number, persist?: boolean) => void;
  onToggleMute: () => void;
}

/**
 * Shared GPU-composited Reanimated volume scrubber with tap/pan gestures,
 * coarse +/- steps, and mute toggle. Keeps React commits throttled while dragging.
 */
export default function VolumeControlBar({
  volume,
  muted,
  accentColor = '#FF1493',
  onSetVolume,
  onToggleMute,
}: VolumeControlBarProps) {
  const theme = useSanctuaryTheme();
  const [barWidth, setBarWidth] = useState(0);
  const [dragVolume, setDragVolume] = useState<number | null>(null);
  const trackWidthSV = useSharedValue(0);
  const ratioSV = useSharedValue(muted ? 0 : volume);
  const isDraggingSV = useSharedValue(false);
  const lastLivePushAtRef = useRef(0);

  const externalRatio = muted ? 0 : Math.min(1, Math.max(0, volume));

  useEffect(() => {
    if (!isDraggingSV.value && dragVolume === null) {
      ratioSV.value = externalRatio;
    }
  }, [dragVolume, externalRatio, isDraggingSV, ratioSV]);

  const previewVolume = useCallback(
    (ratio: number) => {
      const now = Date.now();
      if (now - lastLivePushAtRef.current < 40) return;
      lastLivePushAtRef.current = now;
      setDragVolume(ratio);
      onSetVolume(ratio, false);
    },
    [onSetVolume],
  );

  const clearDrag = useCallback(() => {
    setDragVolume(null);
  }, []);

  const commitVolume = useCallback(
    (ratio: number) => {
      setDragVolume(null);
      onSetVolume(ratio, true);
    },
    [onSetVolume],
  );

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetX([-3, 3])
      .failOffsetY([-80, 80])
      .shouldCancelWhenOutside(false)
      .onBegin((event) => {
        const w = trackWidthSV.value;
        if (w <= 0) return;
        isDraggingSV.value = true;
        const r = Math.min(1, Math.max(0, event.x / w));
        ratioSV.value = r;
        runOnJS(previewVolume)(r);
      })
      .onUpdate((event) => {
        const w = trackWidthSV.value;
        if (w <= 0) return;
        const r = Math.min(1, Math.max(0, event.x / w));
        ratioSV.value = r;
        runOnJS(previewVolume)(r);
      })
      .onEnd((event) => {
        const w = trackWidthSV.value;
        const r = w > 0 ? Math.min(1, Math.max(0, event.x / w)) : ratioSV.value;
        ratioSV.value = r;
        isDraggingSV.value = false;
        runOnJS(commitVolume)(r);
      })
      .onFinalize(() => {
        if (isDraggingSV.value) {
          isDraggingSV.value = false;
          runOnJS(clearDrag)();
        }
      });

    const tap = Gesture.Tap().onEnd((event, success) => {
      if (!success) return;
      const w = trackWidthSV.value;
      if (w <= 0) return;
      const r = Math.min(1, Math.max(0, event.x / w));
      ratioSV.value = r;
      runOnJS(commitVolume)(r);
    });

    return Gesture.Race(pan, tap);
  }, [clearDrag, commitVolume, isDraggingSV, previewVolume, ratioSV, trackWidthSV]);

  const fillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.max(0, Math.min(1, ratioSV.value)) }],
  }));

  const knobAnimatedStyle = useAnimatedStyle(() => {
    const maxTravel = Math.max(0, trackWidthSV.value - VOLUME_KNOB_SIZE);
    const x = Math.max(
      0,
      Math.min(maxTravel, ratioSV.value * trackWidthSV.value - VOLUME_KNOB_SIZE / 2),
    );
    return {
      transform: [{ translateX: x }, { scale: isDraggingSV.value ? 1.24 : 1 }],
    };
  });

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const w = event.nativeEvent.layout.width;
      trackWidthSV.value = w;
      setBarWidth((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
    },
    [trackWidthSV],
  );

  const displayedRatio = dragVolume ?? externalRatio;
  const effectivePercent = Math.round(displayedRatio * 100);

  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor: theme.surfaceCard,
          borderColor: theme.borderSubtle,
        },
      ]}
    >
      <View style={styles.row}>
        <TouchableOpacity
          onPress={onToggleMute}
          style={[
            styles.iconBtn,
            {
              backgroundColor: muted ? theme.dangerTint : theme.surfaceInput,
              borderColor: muted ? theme.dangerText : theme.borderSubtle,
            },
          ]}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Unmute audio' : 'Mute audio'}
        >
          <AppIcon
            name={muted || displayedRatio === 0 ? 'volume-x' : 'volume-2'}
            size={15}
            color={muted ? theme.dangerText : theme.accentPrimary}
          />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => onSetVolume(Math.max(0, volume - 0.1), true)}
          style={[
            styles.stepBtn,
            {
              backgroundColor: theme.accentSoftBg,
              borderColor: theme.accentBorder,
            },
          ]}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Decrease volume"
        >
          <Text style={[styles.stepText, { color: theme.textPrimary }]}>-</Text>
        </TouchableOpacity>

        <GestureDetector gesture={gesture}>
          <Animated.View
            collapsable={false}
            style={styles.sliderWrap}
            onLayout={handleLayout}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Music volume"
            accessibilityValue={{ min: 0, max: 100, now: effectivePercent }}
          >
            <View
              pointerEvents="none"
              style={[
                styles.rail,
                {
                  backgroundColor: theme.isLight
                    ? 'rgba(131, 24, 67, 0.14)'
                    : 'rgba(255, 228, 240, 0.16)',
                },
              ]}
            >
              <Animated.View pointerEvents="none" style={[styles.fillWrap, fillAnimatedStyle]}>
                <LinearGradient
                  colors={[accentColor, theme.accentSecondary, theme.goldAccent]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            </View>
            {barWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.knob,
                  {
                    backgroundColor: theme.isLight ? '#FFFFFF' : '#FFF5F8',
                    borderColor: accentColor,
                  },
                  knobAnimatedStyle,
                ]}
              />
            )}
          </Animated.View>
        </GestureDetector>

        <TouchableOpacity
          onPress={() => onSetVolume(Math.min(1, volume + 0.1), true)}
          style={[
            styles.stepBtn,
            {
              backgroundColor: theme.accentSoftBg,
              borderColor: theme.accentBorder,
            },
          ]}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Increase volume"
        >
          <Text style={[styles.stepText, { color: theme.textPrimary }]}>+</Text>
        </TouchableOpacity>

        <Text style={[styles.pctText, { color: theme.textPrimary }]}>{effectivePercent}%</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginTop: 12,
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(18, 4, 24, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.24)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 105, 180, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 188, 224, 0.26)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    color: '#FFE5F2',
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 18,
  },
  sliderWrap: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
    position: 'relative',
  },
  rail: {
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 228, 240, 0.14)',
    overflow: 'hidden',
  },
  fillWrap: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
    transformOrigin: 'left',
  },
  knob: {
    position: 'absolute',
    left: 0,
    top: (28 - VOLUME_KNOB_SIZE) / 2,
    width: VOLUME_KNOB_SIZE,
    height: VOLUME_KNOB_SIZE,
    borderRadius: VOLUME_KNOB_SIZE / 2,
    backgroundColor: '#FFF5F8',
    borderWidth: 2,
    borderColor: '#F5D28A',
  },
  pctText: {
    color: '#F5D28A',
    fontSize: 11.5,
    fontWeight: '700',
    minWidth: 34,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
