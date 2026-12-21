import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMusicPlayer } from '@/context/MusicPlayerContext';

export interface CinemaSlideItem {
  id: string;
  uri: string;
  title: string;
  caption: string;
  dateLabel: string;
}

interface MemoryCinemaModalProps {
  visible: boolean;
  onClose: () => void;
  slides: CinemaSlideItem[];
}

export function MemoryCinemaModal({ visible, onClose, slides }: MemoryCinemaModalProps) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const { currentTrack, isPlaying, togglePlayPause } = useMusicPlayer();

  useEffect(() => {
    if (!visible) {
      setIndex(0);
      setPlaying(true);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || !playing || slides.length <= 1) return;
    const id = setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 4200);
    return () => clearInterval(id);
  }, [playing, slides.length, visible]);

  if (!visible) return null;
  const active = slides[index] ?? null;

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" statusBarTranslucent>
      <LinearGradient colors={['#090212', '#170528', '#090212']} style={styles.root}>
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) + 6 }]}>
          <TouchableOpacity onPress={onClose} style={styles.roundBtn}>
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ alignItems: 'center' }}>
            <Text style={styles.title}>Memory Cinema</Text>
            <Text style={styles.counter}>
              {slides.length > 0 ? `${index + 1} of ${slides.length}` : '0 memories decrypted locally'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => void togglePlayPause()} style={styles.musicPill}>
            <Ionicons name={isPlaying ? 'pause' : 'musical-notes'} size={15} color="#FF9CD0" />
            <Text style={styles.musicTxt} numberOfLines={1}>
              {currentTrack.title}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.stage}>
          {active ? (
            <>
              <Image source={{ uri: active.uri }} style={styles.photo} contentFit="contain" transition={300} />
              <View style={styles.captionCard}>
                <Text style={styles.captionDate}>{active.dateLabel}</Text>
                <Text style={styles.captionTitle}>{active.title}</Text>
                {active.caption ? <Text style={styles.captionBody}>{active.caption}</Text> : null}
              </View>
            </>
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="images-outline" size={38} color="#9F789B" />
              <Text style={styles.emptyTitle}>No Decrypted Chat Photos Ready Yet</Text>
              <Text style={styles.emptyBody}>
                Open encrypted photos inside chat or add shared moment photos so they appear privately inside Memory Cinema.
              </Text>
            </View>
          )}
        </View>

        {slides.length > 0 ? (
          <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}>
            <TouchableOpacity
              onPress={() => setIndex((prev) => (prev - 1 + slides.length) % slides.length)}
              style={styles.ctrlBtn}
            >
              <Ionicons name="play-skip-back" size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setPlaying((p) => !p)}
              style={[styles.ctrlBtn, styles.playCtrlBtn]}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setIndex((prev) => (prev + 1) % slides.length)}
              style={styles.ctrlBtn}
            >
              <Ionicons name="play-skip-forward" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        ) : null}
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 10,
  },
  roundBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#FFF8FB',
    fontSize: 18,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  counter: {
    color: '#C79EC4',
    fontSize: 11,
  },
  musicPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: 120,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  musicTxt: {
    color: '#FFE5F4',
    fontSize: 11,
    fontWeight: '600',
  },
  stage: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  photo: {
    width: '100%',
    height: '66%',
    borderRadius: 26,
    backgroundColor: '#120420',
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 236, 0.18)',
  },
  captionCard: {
    backgroundColor: 'rgba(20, 6, 34, 0.92)',
    borderRadius: 22,
    padding: 16,
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.20)',
  },
  captionDate: {
    color: '#FFB8D3',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  captionTitle: {
    color: '#FFF8FB',
    fontSize: 19,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  captionBody: {
    color: '#E9D3E6',
    fontSize: 13,
    lineHeight: 19,
  },
  emptyBox: {
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyTitle: {
    color: '#FFF4FA',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyBody: {
    color: '#C79EC4',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 18,
  },
  ctrlBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCtrlBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#D92D8A',
  },
});
