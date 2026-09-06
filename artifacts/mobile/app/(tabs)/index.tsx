import React, { useRef } from 'react';
import {
  Animated,
  Dimensions,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import CakeAnimation from '@/components/CakeAnimation';
import FloatingHearts from '@/components/FloatingHearts';
import MusicPlayer from '@/components/MusicPlayer';

const { width } = Dimensions.get('window');

const bannerImage = require('../../assets/images/banner.png');

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const scrollY = useRef(new Animated.Value(0)).current;

  const headerOpacity = scrollY.interpolate({
    inputRange: [0, 100],
    outputRange: [1, 0.8],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#0D0018" />
      <FloatingHearts count={14} />

      <Animated.ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + (Platform.OS === 'web' ? 67 : 0),
            paddingBottom: insets.bottom + 100 + (Platform.OS === 'web' ? 34 : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
        })}
        scrollEventThrottle={16}
      >
        {/* Hero Banner */}
        <Animated.View style={[styles.heroSection, { opacity: headerOpacity }]}>
          <Image source={bannerImage} style={styles.bannerImage} resizeMode="cover" />
          <LinearGradient
            colors={['transparent', 'rgba(13,0,24,0.85)', '#0D0018']}
            style={styles.bannerGradient}
          />
          <View style={styles.heroTextContainer}>
            <Text style={styles.heroSmall}>🌹 A Special Gift for</Text>
            <Text style={styles.heroName}>Arya</Text>
            <Text style={styles.heroWish}>Happy Birthday, My Love 💕</Text>
          </View>
        </Animated.View>

        {/* Music Player */}
        <View style={styles.section}>
          <MusicPlayer />
        </View>

        {/* Birthday Message */}
        <LinearGradient
          colors={['rgba(255,20,147,0.12)', 'rgba(255,20,147,0.04)']}
          style={styles.messageCard}
        >
          <Text style={styles.messageTitle}>To My Dearest Arya 🌹</Text>
          <Text style={styles.messageBody}>
            On your birthday, I wanted to give you something that comes straight from the deepest
            corner of my heart — words that tell you how much you mean to me, every single day.
          </Text>
          <Text style={styles.messageBody}>
            This app is filled with 100 love letters, 100 shayaris, our beautiful memories in
            the gallery, and a little cake just for you — all made with endless love. 💖
          </Text>
          <Text style={styles.messageSignature}>— Forever Yours Anup 💕</Text>
        </LinearGradient>

        {/* Divider */}
        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>🎂</Text>
          <View style={styles.dividerLine} />
        </View>

        {/* Cake Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🎂 Cut the Birthday Cake!</Text>
          <Text style={styles.sectionSubtitle}>Tap below to celebrate your special day</Text>
          <CakeAnimation />
        </View>

        {/* Nav Hint Cards */}
        <View style={styles.hintRow}>
          <TouchableOpacity activeOpacity={0.8} style={styles.hintCard} onPress={() => router.push('/(tabs)/letters')}>
            <LinearGradient colors={['rgba(255,20,147,0.2)', 'rgba(255,20,147,0.05)']} style={styles.hintCardInner}>
              <Text style={styles.hintEmoji}>💌</Text>
              <Text style={styles.hintLabel}>150 Love Letters</Text>
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.8} style={styles.hintCard} onPress={() => router.push('/(tabs)/shayari')}>
            <LinearGradient colors={['rgba(255,215,0,0.2)', 'rgba(255,215,0,0.05)']} style={styles.hintCardInner}>
              <Text style={styles.hintEmoji}>📜</Text>
              <Text style={styles.hintLabel}>150 Shayaris</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
        <TouchableOpacity activeOpacity={0.8} style={styles.hintCardFull} onPress={() => router.push('/(tabs)/gallery')}>
          <LinearGradient colors={['rgba(255,20,147,0.15)', 'rgba(255,20,147,0.03)']} style={styles.hintCardInner}>
            <Text style={styles.hintEmoji}>🖼️</Text>
            <Text style={styles.hintLabel}>Our Beautiful Gallery</Text>
          </LinearGradient>
        </TouchableOpacity>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 0,
  },
  heroSection: {
    width: '100%',
    height: 280,
    position: 'relative',
    marginBottom: 0,
  },
  bannerImage: {
    width: '100%',
    height: 280,
    position: 'absolute',
  },
  bannerGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 200,
  },
  heroTextContainer: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  heroSmall: {
    color: '#FFB3D9',
    fontSize: 14,
    letterSpacing: 1,
  },
  heroName: {
    color: '#FFD700',
    fontSize: 46,
    fontWeight: '900',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    letterSpacing: 4,
    textShadowColor: 'rgba(255,20,147,0.8)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 20,
  },
  heroWish: {
    color: '#FFE8F0',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 4,
    letterSpacing: 0.5,
  },
  section: {
    paddingHorizontal: 20,
    marginTop: 20,
  },
  sectionTitle: {
    color: '#FFD700',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  sectionSubtitle: {
    color: '#CC88AA',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  messageCard: {
    marginHorizontal: 20,
    marginTop: 20,
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.25)',
  },
  messageTitle: {
    color: '#FFD700',
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  messageBody: {
    color: '#FFE0EE',
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 8,
  },
  messageSignature: {
    color: '#FF69B4',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'right',
    marginTop: 4,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 24,
    marginBottom: 4,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,20,147,0.25)',
  },
  dividerText: {
    fontSize: 24,
    marginHorizontal: 12,
  },
  hintRow: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 20,
    marginTop: 20,
  },
  hintCard: {
    flex: 1,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.2)',
  },
  hintCardFull: {
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,20,147,0.2)',
  },
  hintCardInner: {
    padding: 16,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  hintEmoji: {
    fontSize: 28,
    marginBottom: 4,
  },
  hintLabel: {
    color: '#FFE8F0',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});
