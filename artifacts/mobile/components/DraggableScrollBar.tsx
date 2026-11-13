import React, { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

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

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const DraggableScrollBar = forwardRef<DraggableScrollBarHandle, DraggableScrollBarProps>(
  function DraggableScrollBar(
    { contentHeight, viewportHeight, onScrollTo, accessibilityLabel, style },
    ref,
  ) {
    const [trackHeight, setTrackHeight] = useState(0);
    const [scrollOffset, setScrollOffset] = useState(0);
    const dragStartTop = useRef(0);
    const trackRef = useRef<View>(null);
    const trackPageTop = useRef(0);

    const maxScroll = Math.max(0, contentHeight - viewportHeight);
    const trackInset = 2;
    const usableTrackHeight = Math.max(0, trackHeight - trackInset * 2);
    const thumbHeight = usableTrackHeight > 0 && contentHeight > 0
      ? Math.min(usableTrackHeight, Math.max(44, (viewportHeight / contentHeight) * usableTrackHeight))
      : 0;
    const thumbTravel = Math.max(0, usableTrackHeight - thumbHeight);
    const thumbTop = trackInset + (maxScroll > 0 && thumbTravel > 0
      ? (clamp(scrollOffset, 0, maxScroll) / maxScroll) * thumbTravel
      : 0);
    const progress = maxScroll > 0 ? Math.round((clamp(scrollOffset, 0, maxScroll) / maxScroll) * 100) : 0;

    useImperativeHandle(ref, () => ({ setScrollOffset }), []);

    const metricsRef = useRef({ maxScroll, thumbTravel, thumbTop, thumbHeight, trackInset });
    metricsRef.current = { maxScroll, thumbTravel, thumbTop, thumbHeight, trackInset };

    const scrollToThumbPosition = useCallback((top: number) => {
      const { maxScroll: currentMaxScroll, thumbTravel: currentThumbTravel, trackInset: currentTrackInset } = metricsRef.current;
      if (currentMaxScroll <= 0 || currentThumbTravel <= 0) return;

      const nextTop = clamp(top, currentTrackInset, currentTrackInset + currentThumbTravel);
      const nextOffset = ((nextTop - currentTrackInset) / currentThumbTravel) * currentMaxScroll;
      setScrollOffset(nextOffset);
      onScrollTo(nextOffset);
    }, [onScrollTo]);

    const panResponder = useMemo(
      () => PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_, gesture) => {
          const {
            thumbTop: currentThumbTop,
            thumbHeight: currentThumbHeight,
            thumbTravel: currentThumbTravel,
            trackInset: currentTrackInset,
          } = metricsRef.current;
          const pointerTop = gesture.y0 - trackPageTop.current;
          const isHandle = pointerTop >= currentThumbTop && pointerTop <= currentThumbTop + currentThumbHeight;
          const startTop = isHandle ? currentThumbTop : pointerTop - currentThumbHeight / 2;
          dragStartTop.current = clamp(startTop, currentTrackInset, currentTrackInset + currentThumbTravel);
          if (!isHandle) scrollToThumbPosition(dragStartTop.current);
        },
        onPanResponderMove: (_, gesture) => {
          scrollToThumbPosition(dragStartTop.current + gesture.dy);
        },
        onPanResponderRelease: (_, gesture) => {
          scrollToThumbPosition(dragStartTop.current + gesture.dy);
        },
      }),
      [scrollToThumbPosition],
    );

    if (contentHeight <= viewportHeight + 1) return null;

    return (
      <View pointerEvents="box-none" style={[styles.container, style]}>
        <View
          {...panResponder.panHandlers}
          ref={trackRef}
          accessible={false}
          onLayout={(event) => {
            setTrackHeight(event.nativeEvent.layout.height);
            trackRef.current?.measureInWindow((_x, y) => {
              trackPageTop.current = y;
            });
          }}
          style={styles.trackPressable}
        >
          <View pointerEvents="none" style={styles.track} />
          {trackHeight > 0 && (
            <View
              accessibilityRole="adjustable"
              accessibilityLabel={accessibilityLabel}
              accessibilityHint="Tap the track to jump or drag the handle to move through the list."
              accessibilityValue={{ min: 0, max: 100, now: progress }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(event) => {
                const delta = Math.max(80, viewportHeight * 0.8);
                const nextOffset = event.nativeEvent.actionName === 'increment'
                  ? Math.min(maxScroll, scrollOffset + delta)
                  : Math.max(0, scrollOffset - delta);
                setScrollOffset(nextOffset);
                onScrollTo(nextOffset);
              }}
              style={[styles.thumb, { height: thumbHeight, top: thumbTop }]}
            />
          )}
        </View>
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
    left: 10,
    width: 4,
    borderRadius: 3,
    backgroundColor: 'rgba(244,168,195,0.25)',
  },
  thumb: {
    position: 'absolute',
    left: 1,
    width: 22,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#FFE5F1',
    backgroundColor: '#F04D9D',
    shadowColor: '#FF1493',
    shadowOpacity: 0.45,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
});

export default DraggableScrollBar;
