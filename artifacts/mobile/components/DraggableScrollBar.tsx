import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

export interface DraggableScrollBarHandle {
  setScrollOffset: (offset: number) => void;
}

interface DraggableScrollBarProps {
  contentHeight: number;
  viewportHeight: number;
  onScrollTo: (offset: number) => void;
  scrollToOnUI?: (offset: number) => void;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

const clamp = (value: number, min: number, max: number) => {
  'worklet';
  return Math.min(max, Math.max(min, value));
};

const DraggableScrollBar = forwardRef(
  function DraggableScrollBar(
    { contentHeight, viewportHeight, onScrollTo, scrollToOnUI, accessibilityLabel, style }: DraggableScrollBarProps,
    ref: React.ForwardedRef<DraggableScrollBarHandle>,
  ) {
    const [trackHeight, setTrackHeight] = useState(0);
    const [progress, setProgress] = useState(0);

    const scrollOffset = useSharedValue(0);
    const dragStartTop = useSharedValue(0);
    const isDragging = useSharedValue(false);
    const thumbScale = useSharedValue(1);

    const isDraggingRef = useRef(false);
    const dragCooldownTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastProgressUpdate = useRef(0);
    const pendingOffset = useRef<number | null>(null);
    const rafId = useRef<number | null>(null);

    const maxScroll = Math.max(0, contentHeight - viewportHeight);
    const trackInset = 2;
    const usableTrackHeight = Math.max(0, trackHeight - trackInset * 2);
    const thumbHeight = usableTrackHeight > 0 && contentHeight > 0
      ? Math.min(usableTrackHeight, Math.max(46, (viewportHeight / contentHeight) * usableTrackHeight))
      : 0;
    const thumbTravel = Math.max(0, usableTrackHeight - thumbHeight);

    const maxScrollSV = useSharedValue(maxScroll);
    const thumbHeightSV = useSharedValue(thumbHeight);
    const thumbTravelSV = useSharedValue(thumbTravel);

    useEffect(() => {
      maxScrollSV.value = maxScroll;
      thumbHeightSV.value = thumbHeight;
      thumbTravelSV.value = thumbTravel;
    }, [maxScroll, maxScrollSV, thumbHeight, thumbHeightSV, thumbTravel, thumbTravelSV]);

    useEffect(() => {
      return () => {
        if (dragCooldownTimer.current) clearTimeout(dragCooldownTimer.current);
        if (rafId.current !== null) cancelAnimationFrame(rafId.current);
      };
    }, []);

    const syncAccessibilityProgress = useCallback((offset: number) => {
      const now = Date.now();
      if (now - lastProgressUpdate.current < 600) return;
      lastProgressUpdate.current = now;
      const nextProgress = maxScroll > 0
        ? Math.round((clamp(offset, 0, maxScroll) / maxScroll) * 100)
        : 0;
      setProgress((current) => current === nextProgress ? current : nextProgress);
    }, [maxScroll]);

    // External scroll event handler (from FlatList / ScrollView onScroll)
    // IMPORTANT: Ignore external updates while user is actively dragging or during cooldown
    // to prevent jitter feedback loops that cause black screen rendering flashes.
    const setScrollOffset = useCallback((offset: number) => {
      if (isDraggingRef.current) return;
      const nextOffset = clamp(offset, 0, maxScroll);
      scrollOffset.value = nextOffset;
      syncAccessibilityProgress(nextOffset);
    }, [maxScroll, scrollOffset, syncAccessibilityProgress]);

    useImperativeHandle(ref, () => ({ setScrollOffset }), [setScrollOffset]);

    const dispatchScrollJs = useCallback((offset: number) => {
      pendingOffset.current = offset;
      if (rafId.current !== null) return;
      rafId.current = requestAnimationFrame(() => {
        rafId.current = null;
        const nextOffset = pendingOffset.current;
        pendingOffset.current = null;
        if (nextOffset !== null) onScrollTo(nextOffset);
      });
    }, [onScrollTo]);

    const startDragJs = useCallback(() => {
      if (dragCooldownTimer.current) {
        clearTimeout(dragCooldownTimer.current);
        dragCooldownTimer.current = null;
      }
      isDraggingRef.current = true;
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
    }, []);

    const endDragJs = useCallback((finalOffset: number) => {
      if (rafId.current !== null) {
        cancelAnimationFrame(rafId.current);
        rafId.current = null;
      }
      pendingOffset.current = null;
      onScrollTo(finalOffset);
      syncAccessibilityProgress(finalOffset);

      // Keep isDraggingRef active for 160ms so residual momentum scroll events from the list don't jerk the thumb
      dragCooldownTimer.current = setTimeout(() => {
        isDraggingRef.current = false;
        dragCooldownTimer.current = null;
      }, 160);
    }, [onScrollTo, syncAccessibilityProgress]);

    const scrollToThumbPosition = useCallback((top: number) => {
      'worklet';
      const curMaxScroll = maxScrollSV.value;
      const curThumbTravel = thumbTravelSV.value;
      if (curMaxScroll <= 0 || curThumbTravel <= 0) return 0;

      const nextTop = clamp(top, trackInset, trackInset + curThumbTravel);
      const nextOffset = ((nextTop - trackInset) / curThumbTravel) * curMaxScroll;
      scrollOffset.value = nextOffset;
      if (scrollToOnUI) {
        scrollToOnUI(nextOffset);
      } else {
        runOnJS(dispatchScrollJs)(nextOffset);
      }
      return nextOffset;
    }, [dispatchScrollJs, maxScrollSV, scrollOffset, scrollToOnUI, thumbTravelSV, trackInset]);

    const panGesture = useMemo(
      () => Gesture.Pan()
        .minDistance(0)
        .onStart((event) => {
          isDragging.value = true;
          thumbScale.value = 1.12;
          runOnJS(startDragJs)();

          const curMaxScroll = maxScrollSV.value;
          const curThumbTravel = thumbTravelSV.value;
          const curThumbHeight = thumbHeightSV.value;
          const currentThumbTop = trackInset + (curMaxScroll > 0 && curThumbTravel > 0
            ? (clamp(scrollOffset.value, 0, curMaxScroll) / curMaxScroll) * curThumbTravel
            : 0);
          const pointerTop = event.y;
          const isHandle = pointerTop >= currentThumbTop && pointerTop <= currentThumbTop + curThumbHeight;
          const startTop = isHandle ? currentThumbTop : pointerTop - curThumbHeight / 2;
          dragStartTop.value = clamp(startTop, trackInset, trackInset + curThumbTravel);
          if (!isHandle) {
            scrollToThumbPosition(dragStartTop.value);
          }
        })
        .onUpdate((event) => {
          scrollToThumbPosition(dragStartTop.value + event.translationY);
        })
        .onFinalize(() => {
          isDragging.value = false;
          thumbScale.value = 1;
          const currentOffset = scrollOffset.value;
          runOnJS(endDragJs)(currentOffset);
        }),
      [dragStartTop, endDragJs, isDragging, maxScrollSV, scrollOffset, scrollToThumbPosition, startDragJs, thumbHeightSV, thumbScale, thumbTravelSV, trackInset],
    );

    const thumbAnimatedStyle = useAnimatedStyle(() => {
      const curMaxScroll = maxScrollSV.value;
      const curThumbTravel = thumbTravelSV.value;
      const offset = curMaxScroll > 0 && curThumbTravel > 0
        ? (clamp(scrollOffset.value, 0, curMaxScroll) / curMaxScroll) * curThumbTravel
        : 0;
      return {
        transform: [
          { translateY: offset },
          { scaleX: thumbScale.value },
          { scaleY: thumbScale.value },
        ],
      };
    }, [maxScrollSV, scrollOffset, thumbScale, thumbTravelSV]);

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
                  colors={['rgba(255,255,255,0.72)', 'rgba(255,140,195,0.42)', 'rgba(255,255,255,0.48)']}
                  start={{ x: 0.15, y: 0 }}
                  end={{ x: 0.85, y: 1 }}
                  style={StyleSheet.absoluteFillObject}
                />
                <View pointerEvents="none" style={styles.thumbHighlight} />
                <View pointerEvents="none" style={styles.thumbGrip} />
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
    right: 2,
    bottom: 92,
    width: 28,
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
    left: 11,
    width: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  thumb: {
    position: 'absolute',
    left: 4,
    width: 20,
    overflow: 'hidden',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.85)',
    backgroundColor: 'rgba(255,140,195,0.25)',
    shadowColor: '#FF69B4',
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 1 },
    elevation: Platform.OS === 'android' ? 0 : 6,
  },
  thumbHighlight: {
    position: 'absolute',
    top: 2,
    left: 3,
    right: 3,
    height: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  thumbGrip: {
    position: 'absolute',
    alignSelf: 'center',
    top: '44%',
    width: 8,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255,255,255,0.65)',
  },
});

export default DraggableScrollBar;
