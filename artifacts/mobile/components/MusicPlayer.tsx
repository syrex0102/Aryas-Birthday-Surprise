import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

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
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);
  const rotateLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => () => {
    soundRef.current?.unloadAsync();
    soundRef.current = null;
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

  const onPlaybackStatusUpdate = useCallback((status: AVPlaybackStatus) => {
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
    if (playbackState === 'loading') return;

    try {
      setErrorMessage('');
      if (sound) {
        if (isPlaying) {
          await sound.pauseAsync();
          setPlaybackState('paused');
        } else {
          setPlaybackState('loading');
          await sound.playAsync();
          setPlaybackState('playing');
        }
        return;
      }

      setPlaybackState('loading');
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
      });

      const { sound: newSound } = await Audio.Sound.createAsync(
        MUSIC_FILE,
        { isLooping: true, volume: 1.0 },
        onPlaybackStatusUpdate
      );

      soundRef.current = newSound;
      setSound(newSound);
      await newSound.playAsync();
      setIsPlaying(true);
      setPlaybackState('playing');
    } catch (err) {
      soundRef.current?.unloadAsync();
      soundRef.current = null;
      setSound(null);
      setIsPlaying(false);
      setPlaybackState('error');
      setErrorMessage('Music could not start. Tap to try again.');
      console.warn('Music error:', err);
    }
  }, [sound, isPlaying, playbackState, onPlaybackStatusUpdate]);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <GlassView radius={22} floating tintColor="rgba(255, 20, 147, 0.14)" style={styles.container}>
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
  );
}

const styles = StyleSheet.create({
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
