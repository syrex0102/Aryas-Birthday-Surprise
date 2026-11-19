import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const MUSIC_FILE = require('../assets/audio/music.m4a');

export default function MusicPlayer() {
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
  const edgeColorSweep = useRef(new Animated.Value(0)).current;
  const edgePulse = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);
  const rotateLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    player.loop = true;
    player.volume = 1;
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
    if (isPlaying) {
      pulseLoop.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.15, duration: 600, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: USE_NATIVE_DRIVER }),
        ])
      );
      pulseLoop.current.start();

      rotateLoop.current = Animated.loop(
        Animated.timing(rotateAnim, { toValue: 1, duration: 3000, useNativeDriver: USE_NATIVE_DRIVER })
      );
      rotateLoop.current.start();
    } else {
      pulseLoop.current?.stop();
      rotateLoop.current?.stop();
      Animated.timing(pulseAnim, { toValue: 1, duration: 200, useNativeDriver: USE_NATIVE_DRIVER }).start();
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying) {
      edgeColorSweep.stopAnimation();
      edgePulse.stopAnimation();
      edgeColorSweep.setValue(0);
      edgePulse.setValue(0);
      return;
    }

    const colorLoop = Animated.loop(
      Animated.timing(edgeColorSweep, { toValue: 1, duration: 5600, useNativeDriver: false }),
    );
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(edgePulse, { toValue: 1, duration: 850, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(edgePulse, { toValue: 0, duration: 850, useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    );

    colorLoop.start();
    glowLoop.start();
    return () => {
      colorLoop.stop();
      glowLoop.stop();
    };
  }, [edgeColorSweep, edgePulse, isPlaying]);

  const toggleMusic = useCallback(() => {
    if (!status.isLoaded || pendingPlayback !== null) return;

    try {
      setErrorMessage('');
      setHasStarted(true);
      const nextPlayingState = !status.playing;
      setPendingPlayback(nextPlayingState);
      if (nextPlayingState) {
        player.setActiveForLockScreen(true, {
          title: 'Sab Tere',
          artist: 'Arya’s Birthday',
        });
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
  const edgeColor = edgeColorSweep.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: ['#FF3FA4', '#FFD166', '#9B6BFF', '#44E5FF', '#FF3FA4'],
  });
  const edgeGlowOpacity = edgePulse.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] });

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
          <Animated.View
            pointerEvents="none"
            style={[
              styles.glowFrame,
              { borderColor: edgeColor, opacity: edgeGlowOpacity },
            ]}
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
    boxShadow: '0 0 12px rgba(180, 104, 255, 0.62), 0 0 26px rgba(255, 20, 147, 0.25)',
  },
  glowFrame: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    borderWidth: 2,
    borderRadius: 25,
    boxShadow: '0 0 12px rgba(255, 63, 164, 0.9), 0 0 26px rgba(155, 107, 255, 0.7)',
    zIndex: 4,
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
