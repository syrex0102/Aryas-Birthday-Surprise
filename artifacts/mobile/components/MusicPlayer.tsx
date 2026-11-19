import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
import { Audio, AVPlaybackStatus } from 'expo-av';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';

const MUSIC_FILE = require('../assets/audio/music.m4a');

export default function MusicPlayer() {
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackState, setPlaybackState] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const soundRef = useRef<Audio.Sound | null>(null);
  const mounted = useRef(true);
  const operationInProgress = useRef(false);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const edgeSweep = useRef(new Animated.Value(0)).current;
  const edgeColorSweep = useRef(new Animated.Value(0)).current;
  const edgePulse = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);
  const rotateLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const activeSound = soundRef.current;
      soundRef.current = null;
      if (activeSound) void activeSound.unloadAsync().catch(() => undefined);
    };
  }, []);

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
    if (!isPlaying || frameSize.width === 0 || frameSize.height === 0) {
      edgeSweep.stopAnimation();
      edgeColorSweep.stopAnimation();
      edgePulse.stopAnimation();
      edgeSweep.setValue(0);
      edgeColorSweep.setValue(0);
      edgePulse.setValue(0);
      return;
    }

    const runnerLoop = Animated.loop(
      Animated.timing(edgeSweep, { toValue: 1, duration: 5200, useNativeDriver: USE_NATIVE_DRIVER }),
    );
    const colorLoop = Animated.loop(
      Animated.timing(edgeColorSweep, { toValue: 1, duration: 5600, useNativeDriver: false }),
    );
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(edgePulse, { toValue: 1, duration: 850, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(edgePulse, { toValue: 0, duration: 850, useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    );

    runnerLoop.start();
    colorLoop.start();
    glowLoop.start();
    return () => {
      runnerLoop.stop();
      colorLoop.stop();
      glowLoop.stop();
    };
  }, [edgeColorSweep, edgePulse, edgeSweep, frameSize.height, frameSize.width, isPlaying]);

  const onPlaybackStatusUpdate = useCallback((status: AVPlaybackStatus) => {
    if (!mounted.current) return;
    if (status.isLoaded) {
      setIsPlaying(status.isPlaying);
      setPlaybackState(status.isPlaying ? 'playing' : 'paused');
      setErrorMessage('');
    } else if (status.error) {
      setIsPlaying(false);
      setPlaybackState('error');
      setErrorMessage('The song could not be loaded.');
    }
  }, []);

  const toggleMusic = useCallback(async () => {
    if (playbackState === 'loading' || operationInProgress.current) return;
    operationInProgress.current = true;

    try {
      setErrorMessage('');
      if (sound) {
        if (isPlaying) {
          await sound.pauseAsync();
          if (!mounted.current) return;
          setPlaybackState('paused');
        } else {
          setPlaybackState('loading');
          await sound.playAsync();
          if (!mounted.current) return;
          setPlaybackState('playing');
        }
        return;
      }

      setPlaybackState('loading');
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
      });
      if (!mounted.current) return;

      const { sound: newSound } = await Audio.Sound.createAsync(
        MUSIC_FILE,
        { isLooping: true, volume: 1.0 },
        onPlaybackStatusUpdate
      );
      if (!mounted.current) {
        await newSound.unloadAsync();
        return;
      }

      soundRef.current = newSound;
      setSound(newSound);
      await newSound.playAsync();
      if (!mounted.current) return;
      setIsPlaying(true);
      setPlaybackState('playing');
    } catch (err) {
      const activeSound = soundRef.current;
      soundRef.current = null;
      if (activeSound) await activeSound.unloadAsync().catch(() => undefined);
      if (!mounted.current) return;
      setSound(null);
      setIsPlaying(false);
      setPlaybackState('error');
      setErrorMessage('Music could not start. Tap to try again.');
      console.warn('Music error:', err);
    } finally {
      operationInProgress.current = false;
    }
  }, [sound, isPlaying, playbackState, onPlaybackStatusUpdate]);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const edgeColor = edgeColorSweep.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: ['#FF3FA4', '#FFD166', '#9B6BFF', '#44E5FF', '#FF3FA4'],
  });
  const edgeGlowOpacity = edgePulse.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] });
  const edgeX = edgeSweep.interpolate({
    inputRange: [0, 0.22, 0.25, 0.47, 0.5, 0.72, 0.75, 0.97, 1],
    outputRange: [0, frameSize.width - 12, frameSize.width - 6, frameSize.width - 6, frameSize.width - 12, 0, -6, -6, 0],
  });
  const edgeY = edgeSweep.interpolate({
    inputRange: [0, 0.22, 0.25, 0.47, 0.5, 0.72, 0.75, 0.97, 1],
    outputRange: [-6, -6, 0, frameSize.height - 12, frameSize.height - 6, frameSize.height - 6, frameSize.height - 12, 0, -6],
  });

  return (
    <View
      onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        setFrameSize((current) => current.width === width && current.height === height ? current : { width, height });
      }}
      style={[styles.playerShell, isPlaying && styles.playerShellActive]}
    >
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
      {isPlaying && frameSize.width > 0 && frameSize.height > 0 && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.glowFrame,
              { borderColor: edgeColor, opacity: edgeGlowOpacity },
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.edgeRunner,
              {
                backgroundColor: edgeColor,
                opacity: edgeGlowOpacity,
                transform: [{ translateX: edgeX }, { translateY: edgeY }],
              },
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
  edgeRunner: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    boxShadow: '0 0 14px rgba(255, 63, 164, 1), 0 0 26px rgba(68, 229, 255, 0.86)',
    zIndex: 5,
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
