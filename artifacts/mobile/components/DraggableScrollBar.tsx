import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

export interface DraggableScrollBarHandle {
  setScrollOffset: (offset: number) => void;
}

interface DraggableScrollBarProps {
  contentHeight: number;
  viewportHeight: number;
  onScrollTo: (offset: number) => void;
  /** UI-thread scroll worklet (for example reanimated `scrollTo` on an animated ref). */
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
    const visibilityOpacity = useSharedValue(0.56);
    const lastScrollDispatchTs = useSharedValue(0);

    const isDraggingRef = useRef(false);
    const dragCooldownTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastProgressUpdate = useRef(0);
    const pendingOffset = useRef<number | null>(null);
    const rafId = useRef<number | null>(null);

    const maxScroll = Math.max(0, contentHeight - viewportHeight);
    const trackInset = 2;
    const usableTrackHeight = Math.max(0, trackHeight - trackInset * 2);
    // Keep thumb compact (38..68px) instead of letting short overflows create a giant bar down the screen.
    const rawProportion = contentHeight > 0 && usableTrackHeight > 0
      ? (viewportHeight / contentHeight) * usableTrackHeight
      : 42;
    const thumbHeight = usableTrackHeight > 0 && maxScroll > 56
      ? Math.min(usableTrackHeight, Math.min(68, Math.max(38, rawProportion)))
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
        if (hideTimer.current) clearTimeout(hideTimer.current);
        if (rafId.current !== null) cancelAnimationFrame(rafId.current);
      };
    }, []);

    const revealTemporarily = useCallback(() => {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      visibilityOpacity.value = withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) });
      if (!isDraggingRef.current) {
        hideTimer.current = setTimeout(() => {
          hideTimer.current = null;
          if (!isDraggingRef.current) {
            visibilityOpacity.value = withTiming(0.52, { duration: 280, easing: Easing.inOut(Easing.quad) });
          }
        }, 1400);
      }
    }, [visibilityOpacity]);

    const syncAccessibilityProgress = useCallback((offset: number) => {
      const now = Date.now();
      if (now - lastProgressUpdate.current < 600) return;
      lastProgressUpdate.current = now;
      const nextProgress = maxScroll > 0
        ? Math.round((clamp(offset, 0, maxScroll) / maxScroll) * 100)
        : 0;
      setProgress((current) => current === nextProgress ? current : nextProgress);
    }, [maxScroll]);

    const setScrollOffset = useCallback((offset: number) => {
      if (isDraggingRef.current || isDragging.value) return;
      const nextOffset = clamp(offset, 0, maxScroll);
      scrollOffset.value = nextOffset;
      if (maxScroll > 56 && nextOffset > 2) {
        revealTemporarily();
      }
      syncAccessibilityProgress(nextOffset);
    }, [isDragging, maxScroll, revealTemporarily, scrollOffset, syncAccessibilityProgress]);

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
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      isDraggingRef.current = true;
      visibilityOpacity.value = withTiming(1, { duration: 100 });
      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => undefined);
      }
    }, [visibilityOpacity]);

    const endDragJs = useCallback((finalOffset: number) => {
      if (rafId.current !== null) {
        cancelAnimationFrame(rafId.current);
        rafId.current = null;
      }
      pendingOffset.current = null;
      onScrollTo(finalOffset);
      syncAccessibilityProgress(finalOffset);

      dragCooldownTimer.current = setTimeout(() => {
        isDraggingRef.current = false;
        dragCooldownTimer.current = null;
        revealTemporarily();
      }, 160);
    }, [onScrollTo, revealTemporarily, syncAccessibilityProgress]);

    const scrollToThumbPosition = useCallback((top: number) => {
      'worklet';
      const curMaxScroll = maxScrollSV.value;
      const curThumbTravel = thumbTravelSV.value;
      if (curMaxScroll <= 0 || curThumbTravel <= 0) return 0;

      const nextTop = clamp(top, trackInset, trackInset + curThumbTravel);
      const nextOffset = ((nextTop - trackInset) / curThumbTravel) * curMaxScroll;
      scrollOffset.value = nextOffset;
      if (scrollToOnUI) {
        const now = Date.now();
        if (now - lastScrollDispatchTs.value >= 16) {
          lastScrollDispatchTs.value = now;
          scrollToOnUI(nextOffset);
        }
      } else {
        runOnJS(dispatchScrollJs)(nextOffset);
      }
      return nextOffset;
    }, [dispatchScrollJs, lastScrollDispatchTs, maxScrollSV, scrollOffset, scrollToOnUI, thumbTravelSV, trackInset]);

    const panGesture = useMemo(
      () => Gesture.Pan()
        .minDistance(2)
        .onStart((event) => {
          isDragging.value = true;
          thumbScale.value = 1.25;
          visibilityOpacity.value = 1;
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
      [dragStartTop, endDragJs, isDragging, maxScrollSV, scrollOffset, scrollToThumbPosition, startDragJs, thumbHeightSV, thumbScale, thumbTravelSV, trackInset, visibilityOpacity],
    );

    const containerVisibilityStyle = useAnimatedStyle(() => ({
      opacity: visibilityOpacity.value,
    }));

    const thumbAnimatedStyle = useAnimatedStyle(() => {
      const curMaxScroll = maxScrollSV.value;
      const curThumbTravel = thumbTravelSV.value;
      const offset = curMaxScroll > 0 && curThumbTravel > 0
        ? (clamp(scrollOffset.value, 0, curMaxScroll) / curMaxScroll) * curThumbTravel
        : 0;
      return {
        transform: [{ translateY: offset }, { scaleX: thumbScale.value }],
      };
    }, [maxScrollSV, scrollOffset, thumbScale, thumbTravelSV]);

    const handleTrackLayout = useCallback((event: LayoutChangeEvent) => {
      setTrackHeight(event.nativeEvent.layout.height);
    }, []);

    // Only mount for genuinely tall scrollable content (>56px overflow).
    if (contentHeight <= viewportHeight + 56) return null;

    return (
      <View pointerEvents="box-none" style={[styles.container, style]}>
        <GestureDetector gesture={panGesture}>
          <Animated.View
            accessible={false}
            onLayout={handleTrackLayout}
            style={[styles.trackPressable, containerVisibilityStyle]}
          >
            <View pointerEvents="none" style={styles.track} />
            {trackHeight > 0 && thumbHeight > 0 && (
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
                renderToHardwareTextureAndroid
                style={[styles.thumb, { height: thumbHeight, top: trackInset }, thumbAnimatedStyle]}
              />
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
    top: 136,
    right: 2,
    bottom: 104,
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
    top: 4,
    bottom: 4,
    left: 12.5,
    width: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  thumb: {
    position: 'absolute',
    left: 9.5,
    width: 9,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 224, 240, 0.85)',
    backgroundColor: 'rgba(244, 114, 182, 0.84)',
  },
});

export default DraggableScrollBar;
