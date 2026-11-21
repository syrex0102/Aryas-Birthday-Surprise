import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import ReanimatedAnimated, {
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import AppIcon from '@/components/AppIcon';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { GlassView } from '@/components/Glass';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const MUSIC_FILE = require('../assets/audio/music.m4a');

export default function MusicPlayer({ active = true }: { active?: boolean }) {
  const { animationDurationScale, appForeground } = useAdaptivePerformance();
  const player = useAudioPlayer(MUSIC_FILE, { updateInterval: 300 });
  const status = useAudioPlayerStatus(player);
  const [hasStarted, setHasStarted] = useState(false);
  const [pendingPlayback, setPendingPlayback] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const pendingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPlaying = status.playing;
  const playbackState = errorMessage
    ? 'error'
    : !status.isLoaded || pendingPlayback !== null
      ? 'loading'
      : status.playing
        ? 'playing'
        : hasStarted
          ? 'paused'
          : 'idle';
  const edgeColorProgress = useSharedValue(0);
  const edgePulse = useSharedValue(0);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);
  const rotateLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    player.loop = true;
    player.volume = 1;
    try {
      player.clearLockScreenControls?.();
      player.setActiveForLockScreen?.(false);
    } catch {}
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      } catch {}
    }
    return () => {
      if (pendingTimeout.current) clearTimeout(pendingTimeout.current);
    };
  }, [player]);

  useEffect(() => {
    if (pendingPlayback === null || status.playing !== pendingPlayback) return;
    if (pendingTimeout.current) clearTimeout(pendingTimeout.current);
    pendingTimeout.current = null;
    setPendingPlayback(null);
  }, [pendingPlayback, status.playing]);

  useEffect(() => {
    if (pendingPlayback === null) return;
    pendingTimeout.current = setTimeout(() => {
      pendingTimeout.current = null;
      setPendingPlayback(null);
      setErrorMessage('Music could not start. Tap to try again.');
    }, 8000);
    return () => {
      if (pendingTimeout.current) clearTimeout(pendingTimeout.current);
    };
  }, [pendingPlayback]);

  useEffect(() => {
    if (!isPlaying || !active || !appForeground) {
      pulseLoop.current?.stop();
      rotateLoop.current?.stop();
      pulseLoop.current = null;
      rotateLoop.current = null;
      const pulseReset = Animated.timing(pulseAnim, { toValue: 1, duration: 200, useNativeDriver: USE_NATIVE_DRIVER });
      pulseReset.start();
      return () => pulseReset.stop();
    }

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.15, duration: 600 * animationDurationScale, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 600 * animationDurationScale, useNativeDriver: USE_NATIVE_DRIVER }),
      ])
    );
    const rotate = Animated.loop(
      Animated.timing(rotateAnim, { toValue: 1, duration: 3000 * animationDurationScale, useNativeDriver: USE_NATIVE_DRIVER })
    );
    pulseLoop.current = pulse;
    rotateLoop.current = rotate;
    pulse.start();
    rotate.start();

    return () => {
      pulse.stop();
      rotate.stop();
      if (pulseLoop.current === pulse) pulseLoop.current = null;
      if (rotateLoop.current === rotate) rotateLoop.current = null;
    };
  }, [active, animationDurationScale, appForeground, isPlaying, pulseAnim, rotateAnim]);

  useEffect(() => {
    if (!isPlaying || !active || !appForeground) {
      cancelAnimation(edgeColorProgress);
      cancelAnimation(edgePulse);
      edgeColorProgress.value = 0;
      edgePulse.value = 0;
      return;
    }

    edgeColorProgress.value = withRepeat(withTiming(1, { duration: 5600 * animationDurationScale }), -1, false);
    edgePulse.value = withRepeat(withTiming(1, { duration: 850 * animationDurationScale }), -1, true);
    return () => {
      cancelAnimation(edgeColorProgress);
      cancelAnimation(edgePulse);
    };
  }, [active, animationDurationScale, appForeground, edgeColorProgress, edgePulse, isPlaying]);

  const edgeAnimatedStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(
      edgeColorProgress.value,
      [0, 0.25, 0.5, 0.75, 1],
      ['#FF3FA4', '#FFD166', '#9B6BFF', '#44E5FF', '#FF3FA4'],
    ),
    opacity: 0.72 + edgePulse.value * 0.28,
  }));

  const toggleMusic = useCallback(() => {
    if (!status.isLoaded || pendingPlayback !== null) return;

    try {
      setErrorMessage('');
      setHasStarted(true);
      const nextPlayingState = !status.playing;
      setPendingPlayback(nextPlayingState);
      if (nextPlayingState) {
        try {
          player.clearLockScreenControls?.();
          player.setActiveForLockScreen?.(false);
        } catch {}
        if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
          try {
            navigator.mediaSession.metadata = null;
            navigator.mediaSession.playbackState = 'none';
          } catch {}
        }
        player.play();
      } else {
        player.pause();
      }
    } catch {
      setPendingPlayback(null);
      setErrorMessage('Music could not start. Tap to try again.');
    }
  }, [pendingPlayback, player, status.isLoaded, status.playing]);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={[styles.playerShell, isPlaying && styles.playerShellActive]}>
      <GlassView radius={22} floating tintColor="rgba(255, 20, 147, 0.14)" style={[styles.container, { margin: 1 }]}>
      <Animated.View style={[styles.disc, { transform: [{ rotate }] }]}>
        <AppIcon name="music" size={21} color="#FFE8F0" />
      </Animated.View>

      <View style={styles.info}>
        <Text style={styles.title}>Sab Tere</Text>
        <Text style={[styles.subtitle, playbackState === 'error' && styles.errorText]}>
          {playbackState === 'loading'
            ? 'Preparing your song…'
            : playbackState === 'playing'
              ? 'Now playing for you'
              : playbackState === 'paused'
                ? 'Paused — tap play to continue'
                : playbackState === 'error'
                  ? errorMessage
                  : 'Tap play to start the music'}
        </Text>
      </View>

      <TouchableOpacity
        onPress={toggleMusic}
        style={styles.playBtn}
        disabled={playbackState === 'loading'}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityState={{ disabled: playbackState === 'loading', selected: isPlaying }}
        accessibilityLabel={playbackState === 'playing' ? 'Pause Sab Tere' : 'Play Sab Tere'}
      >
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          {playbackState === 'loading' ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <AppIcon name={isPlaying ? 'pause' : 'play'} size={19} color="#FFFFFF" />
          )}
        </Animated.View>
      </TouchableOpacity>
      </GlassView>
      {isPlaying && (
        <>
          <ReanimatedAnimated.View
            pointerEvents="none"
            style={[styles.glowFrame, edgeAnimatedStyle]}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  playerShell: {
    position: 'relative',
    borderRadius: 23,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  playerShellActive: {
    borderColor: 'rgba(193, 132, 255, 0.9)',
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 0 12px rgba(180, 104, 255, 0.62), 0 0 26px rgba(255, 20, 147, 0.25)',
        }
      : Platform.OS === 'ios'
        ? {
            shadowColor: '#B468FF',
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.45,
            shadowRadius: 10,
          }
        : {}),
  },
  glowFrame: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    borderWidth: 2,
    borderRadius: 25,
    zIndex: 4,
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 0 12px rgba(255, 63, 164, 0.9), 0 0 26px rgba(155, 107, 255, 0.7)',
        }
      : {}),
  } as ViewStyle,
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 20, 147, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
  },
  title: {
    color: '#FFD700',
    fontWeight: '700',
    fontSize: 14,
  },
  subtitle: {
    color: '#FFB3D9',
    fontSize: 12,
    marginTop: 2,
  },
  errorText: {
    color: '#FF9DBF',
  },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FF1493',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF1493',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 5,
  },
  playIcon: {
    fontSize: 20,
  },
});
