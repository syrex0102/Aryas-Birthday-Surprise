import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Audio, AVPlaybackStatus } from 'expo-av';

const MUSIC_FILE = require('../assets/audio/music.m4a');

export default function MusicPlayer() {
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);
  const rotateLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    return () => {
      sound?.unloadAsync();
    };
  }, [sound]);

  useEffect(() => {
    if (isPlaying) {
      pulseLoop.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.15, duration: 600, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
        ])
      );
      pulseLoop.current.start();

      rotateLoop.current = Animated.loop(
        Animated.timing(rotateAnim, { toValue: 1, duration: 3000, useNativeDriver: true })
      );
      rotateLoop.current.start();
    } else {
      pulseLoop.current?.stop();
      rotateLoop.current?.stop();
      Animated.timing(pulseAnim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    }
  }, [isPlaying]);

  const onPlaybackStatusUpdate = useCallback((status: AVPlaybackStatus) => {
    if (status.isLoaded) {
      setIsPlaying(status.isPlaying);
    }
  }, []);

  const toggleMusic = useCallback(async () => {
    if (isLoading) return;

    try {
      if (sound) {
        if (isPlaying) {
          await sound.pauseAsync();
        } else {
          await sound.playAsync();
        }
        return;
      }

      setIsLoading(true);
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
      });

      const { sound: newSound } = await Audio.Sound.createAsync(
        MUSIC_FILE,
        { isLooping: true, volume: 1.0 },
        onPlaybackStatusUpdate
      );

      setSound(newSound);
      await newSound.playAsync();
      setIsLoading(false);
    } catch (err) {
      setIsLoading(false);
      console.warn('Music error:', err);
    }
  }, [sound, isPlaying, isLoading, onPlaybackStatusUpdate]);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.disc, { transform: [{ rotate }] }]}>
        <Text style={styles.discEmoji}>🎵</Text>
      </Animated.View>

      <View style={styles.info}>
        <Text style={styles.title}>Sabse Tere Liye</Text>
        <Text style={styles.subtitle}>
          {isLoading ? 'Loading...' : isPlaying ? '♪ Now Playing ♪' : 'Tap to play music'}
        </Text>
      </View>

      <TouchableOpacity
        onPress={toggleMusic}
        style={styles.playBtn}
        disabled={isLoading}
        activeOpacity={0.8}
      >
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <Text style={styles.playIcon}>
            {isLoading ? '⏳' : isPlaying ? '⏸️' : '▶️'}
          </Text>
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 20, 147, 0.15)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 20, 147, 0.4)',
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
  discEmoji: {
    fontSize: 22,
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
