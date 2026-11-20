import React, { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

export interface DraggableScrollBarHandle {
  setScrollOffset: (offset: number) => void;
}

interface DraggableScrollBarProps {
  contentHeight: number;
  viewportHeight: number;
  onScrollTo: (offset: number) => void;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

const clamp = (value: number, min: number, max: number) => {
  'worklet';
  return Math.min(max, Math.max(min, value));
};

const DraggableScrollBar = forwardRef(
  function DraggableScrollBar(
    { contentHeight, viewportHeight, onScrollTo, accessibilityLabel, style }: DraggableScrollBarProps,
    ref: React.ForwardedRef<DraggableScrollBarHandle>,
  ) {
    const [trackHeight, setTrackHeight] = useState(0);
    const [progress, setProgress] = useState(0);
    const scrollOffset = useSharedValue(0);
    const dragStartTop = useSharedValue(0);
    const lastProgressUpdate = useRef(0);

    const maxScroll = Math.max(0, contentHeight - viewportHeight);
    const trackInset = 2;
    const usableTrackHeight = Math.max(0, trackHeight - trackInset * 2);
    const thumbHeight = usableTrackHeight > 0 && contentHeight > 0
      ? Math.min(usableTrackHeight, Math.max(44, (viewportHeight / contentHeight) * usableTrackHeight))
      : 0;
    const thumbTravel = Math.max(0, usableTrackHeight - thumbHeight);

    const syncAccessibilityProgress = useCallback((offset: number) => {
      const now = Date.now();
      if (now - lastProgressUpdate.current < 160) return;
      lastProgressUpdate.current = now;
      const nextProgress = maxScroll > 0
        ? Math.round((clamp(offset, 0, maxScroll) / maxScroll) * 100)
        : 0;
      setProgress((current) => current === nextProgress ? current : nextProgress);
    }, [maxScroll]);

    const setScrollOffset = useCallback((offset: number) => {
      const nextOffset = clamp(offset, 0, maxScroll);
      scrollOffset.value = nextOffset;
      syncAccessibilityProgress(nextOffset);
    }, [maxScroll, scrollOffset, syncAccessibilityProgress]);

    useImperativeHandle(ref, () => ({ setScrollOffset }), [setScrollOffset]);

    const scrollToThumbPosition = useCallback((top: number) => {
      'worklet';
      if (maxScroll <= 0 || thumbTravel <= 0) return;

      const nextTop = clamp(top, trackInset, trackInset + thumbTravel);
      const nextOffset = ((nextTop - trackInset) / thumbTravel) * maxScroll;
      scrollOffset.value = nextOffset;
      runOnJS(onScrollTo)(nextOffset);
    }, [maxScroll, onScrollTo, scrollOffset, thumbTravel, trackInset]);

    const panGesture = useMemo(
      () => Gesture.Pan()
        .minDistance(0)
        .onStart((event) => {
          const currentThumbTop = trackInset + (maxScroll > 0 && thumbTravel > 0
            ? (clamp(scrollOffset.value, 0, maxScroll) / maxScroll) * thumbTravel
            : 0);
          const pointerTop = event.y;
          const isHandle = pointerTop >= currentThumbTop && pointerTop <= currentThumbTop + thumbHeight;
          const startTop = isHandle ? currentThumbTop : pointerTop - thumbHeight / 2;
          dragStartTop.value = clamp(startTop, trackInset, trackInset + thumbTravel);
          if (!isHandle) scrollToThumbPosition(dragStartTop.value);
        })
        .onUpdate((event) => {
          scrollToThumbPosition(dragStartTop.value + event.translationY);
        }),
      [dragStartTop, maxScroll, scrollOffset, scrollToThumbPosition, thumbHeight, thumbTravel, trackInset],
    );

    const thumbAnimatedStyle = useAnimatedStyle(() => {
      const offset = maxScroll > 0 && thumbTravel > 0
        ? (clamp(scrollOffset.value, 0, maxScroll) / maxScroll) * thumbTravel
        : 0;
      return { transform: [{ translateY: offset }] };
    }, [maxScroll, thumbTravel]);

    const handleTrackLayout = useCallback((event: LayoutChangeEvent) => {
      setTrackHeight(event.nativeEvent.layout.height);
    }, []);

    if (contentHeight <= viewportHeight + 1) return null;

    return (
      <View pointerEvents="box-none" style={[styles.container, style]}>
        <GestureDetector gesture={panGesture}>
          <Animated.View
            accessible={false}
            onLayout={handleTrackLayout}
            style={styles.trackPressable}
          >
            <View pointerEvents="none" style={styles.track} />
            {trackHeight > 0 && (
              <Animated.View
                accessibilityRole="adjustable"
                accessibilityLabel={accessibilityLabel}
                accessibilityHint="Tap the track to jump or drag the handle to move through the list."
                accessibilityValue={{ min: 0, max: 100, now: progress }}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={(event) => {
                  const delta = Math.max(80, viewportHeight * 0.8);
                  const nextOffset = event.nativeEvent.actionName === 'increment'
                    ? Math.min(maxScroll, scrollOffset.value + delta)
                    : Math.max(0, scrollOffset.value - delta);
                  setScrollOffset(nextOffset);
                  onScrollTo(nextOffset);
                }}
                pointerEvents="none"
                style={[styles.thumb, { height: thumbHeight, top: trackInset }, thumbAnimatedStyle]}
              >
                <LinearGradient
                  colors={['rgba(255,255,255,0.62)', 'rgba(255,182,217,0.22)', 'rgba(255,255,255,0.34)']}
                  start={{ x: 0.15, y: 0 }}
                  end={{ x: 0.85, y: 1 }}
                  style={StyleSheet.absoluteFillObject}
                />
                <View pointerEvents="none" style={styles.thumbHighlight} />
              </Animated.View>
            )}
          </Animated.View>
        </GestureDetector>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 86,
    right: 3,
    bottom: 92,
    width: 24,
    zIndex: 12,
    alignItems: 'center',
  },
  trackPressable: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
  },
  track: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 9,
    width: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  thumb: {
    position: 'absolute',
    left: 2,
    width: 20,
    overflow: 'hidden',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.76)',
    backgroundColor: 'rgba(255,255,255,0.18)',
    shadowColor: '#FF69B4',
    shadowOpacity: 0.38,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 1 },
    elevation: 4,
  },
  thumbHighlight: {
    position: 'absolute',
    top: 3,
    left: 4,
    right: 4,
    height: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.88)',
  },
});

export default DraggableScrollBar;
