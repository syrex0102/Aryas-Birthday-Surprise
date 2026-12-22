import React, { useCallback, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useCouplesUniverse } from '@/context/CouplesUniverseContext';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useOptionalCarrom } from '@/context/CarromContext';
import { CoupleAvatar3D } from '@/components/avatars/CoupleAvatar3D';
import { GameInviteStatusBar } from '@/components/games/GameInviteStatusBar';
import type { SharedActivityRow } from '@/services/games/gameRoomService';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const SAFE_GAME_ROUTES = new Set([
  'carrom', 'ludo', 'snakes', 'rope', 'dots', 'connect4', 'cardmatch', 'tictactoe',
]);

function routeForActivity(act: SharedActivityRow): string {
  switch (act.activity_type) {
    case 'game':
      return act.activity_ref && SAFE_GAME_ROUTES.has(act.activity_ref)
        ? `/${act.activity_ref}`
        : '/games';
    case 'melody': return '/(tabs)/melody';
    case 'memories': return '/(tabs)/gallery';
    case 'story': return '/love-story';
    case 'world': return '/mini-world';
    case 'messenger': return '/messenger';
    default: return '/together';
  }
}

function iconForActivity(type: SharedActivityRow['activity_type']): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case 'game': return 'game-controller';
    case 'melody': return 'musical-notes';
    case 'memories': return 'images';
    case 'story': return 'book';
    case 'world': return 'planet';
    case 'messenger': return 'chatbubbles';
    default: return 'sparkles';
  }
}

export default function TogetherModeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const universe = useCouplesUniverse();
  const music = useMusicPlayer();
  const arcade = useOptionalCarrom();

  const { refreshAvatars, refreshActivities } = universe;
  const [refreshing, setRefreshing] = useState(false);

  const handleManualRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refreshAvatars(),
        refreshActivities(),
        arcade?.refreshAuthoritativeInvites(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [arcade, refreshActivities, refreshAvatars]);

  useFocusEffect(
    useCallback(() => {
      void refreshAvatars();
      void refreshActivities();
      void arcade?.refreshAuthoritativeInvites();
      // Safety-net sync every 8s while Together Mode is actively open on screen
      const timer = setInterval(() => {
        void refreshAvatars();
        void refreshActivities();
      }, 8000);
      return () => clearInterval(timer);
    }, [arcade, refreshActivities, refreshAvatars]),
  );

  const openExperience = (
    type: SharedActivityRow['activity_type'],
    title: string,
    route: string,
    ref?: string,
  ) => {
    void universe.publishActivity(type, title, ref);
    router.push(route as never);
  };

  const recent = universe.activities.filter((a) => a.activity_type !== 'idle').slice(0, 6);
  const lastActivity = recent[0] ?? null;

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#270742', '#120321', '#07010E']} style={StyleSheet.absoluteFill} />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 14) + 8, paddingBottom: Math.max(insets.bottom, 22) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleManualRefresh()}
            tintColor="#F5D28A"
            colors={['#F5D28A']}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            style={styles.iconBtn}
          >
            <Ionicons name="chevron-back" size={22} color="#FFF5FA" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>OUR PRIVATE UNIVERSE</Text>
            <Text style={styles.title}>Together Mode</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/avatar-studio' as never)}
            style={styles.customizePill}
          >
            <Ionicons name="color-palette" size={14} color="#180427" />
            <Text style={styles.customizeText}>Avatars</Text>
          </TouchableOpacity>
        </View>

        <GameInviteStatusBar />

        {/* Live Couple Stage Card */}
        <LinearGradient
          colors={['rgba(217,45,138,0.28)', 'rgba(91,33,182,0.34)', 'rgba(18,4,34,0.86)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.presenceRow}>
            <View style={styles.presenceBadge}>
              <View style={[styles.dot, { backgroundColor: '#4ADE80' }]} />
              <Text style={styles.presenceText}>You · Online</Text>
            </View>
            <View style={styles.presenceBadge}>
              <View style={[styles.dot, { backgroundColor: universe.partnerOnline ? '#4ADE80' : '#94A3B8' }]} />
              <Text style={styles.presenceText}>
                {universe.avatars[universe.partnerSlot].displayName} ·{' '}
                {universe.partnerOnline ? 'Online Now' : 'Away'}
              </Text>
            </View>
          </View>

          <View style={styles.avatarPair}>
            <CoupleAvatar3D config={universe.avatars.anup} size={118} facing="right" />
            <View style={styles.heartBridge}>
              <Ionicons name="heart" size={22} color="#FF6BB5" />
            </View>
            <CoupleAvatar3D config={universe.avatars.arya} size={118} facing="left" />
          </View>

          {universe.partnerActivity ? (
            <TouchableOpacity
              onPress={() => router.push(routeForActivity(universe.partnerActivity!) as never)}
              style={styles.joinBanner}
              activeOpacity={0.86}
            >
              <Ionicons name={iconForActivity(universe.partnerActivity.activity_type)} size={16} color="#FDE047" />
              <View style={{ flex: 1 }}>
                <Text style={styles.joinTitle}>
                  {universe.partnerActivity.actor_name} is in {universe.partnerActivity.activity_title}
                </Text>
                <Text style={styles.joinSub}>Tap to join together</Text>
              </View>
              <View style={styles.joinPill}>
                <Text style={styles.joinPillText}>JOIN</Text>
              </View>
            </TouchableOpacity>
          ) : (
            <View style={styles.heroFooter}>
              <Text style={styles.heroQuote}>
                {arcade?.activeOnlineMatch
                  ? 'Live game match in progress!'
                  : music.listeningTogetherOn
                    ? `Listening together: ${music.currentTrack.title}`
                    : 'Choose an experience below to share this moment together.'}
              </Text>
            </View>
          )}
        </LinearGradient>

        {/* Continue Previous Shared Activity */}
        {lastActivity && (
          <TouchableOpacity
            onPress={() =>
              openExperience(
                lastActivity.activity_type,
                lastActivity.activity_title,
                routeForActivity(lastActivity),
                lastActivity.activity_ref ?? undefined,
              )
            }
            style={styles.continueCard}
            activeOpacity={0.86}
          >
            <View style={styles.continueIcon}>
              <Ionicons name={iconForActivity(lastActivity.activity_type)} size={18} color="#F5D28A" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.continueEyebrow}>CONTINUE TOGETHER</Text>
              <Text style={styles.continueTitle}>{lastActivity.activity_title}</Text>
            </View>
            <Ionicons name="arrow-forward-circle" size={26} color="#F472B6" />
          </TouchableOpacity>
        )}

        {/* Featured Universe Destinations */}
        <Text style={styles.sectionLabel}>SHARED EXPERIENCES</Text>
        <View style={styles.grid}>
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => openExperience('world', 'Shared Mini-World', '/mini-world', 'sunset')}
            style={styles.gridCardOuter}
          >
            <LinearGradient colors={['#7C2D12', '#831843', '#2E1065']} style={styles.gridCard}>
              <Ionicons name="sunny" size={28} color="#FDE68A" />
              <Text style={styles.gridTitle}>Mini-World</Text>
              <Text style={styles.gridSub}>Sunset, Garden, Music &amp; Rooftop</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => openExperience('story', 'Interactive Love Story', '/love-story', 'moonlit-promise')}
            style={styles.gridCardOuter}
          >
            <LinearGradient colors={['#4C1D95', '#831843', '#1E0836']} style={styles.gridCard}>
              <Ionicons name="book" size={28} color="#F9A8D4" />
              <Text style={styles.gridTitle}>Love Story</Text>
              <Text style={styles.gridSub}>Co-op chapters &amp; joint choices</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => openExperience('game', 'Game Lounge', '/games')}
            style={styles.gridCardOuter}
          >
            <LinearGradient colors={['#065F46', '#1E3A8A', '#0F172A']} style={styles.gridCard}>
              <Ionicons name="game-controller" size={28} color="#4ADE80" />
              <Text style={styles.gridTitle}>Games</Text>
              <Text style={styles.gridSub}>8 synced multiplayer games</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => openExperience('melody', 'Listen Together', '/(tabs)/melody')}
            style={styles.gridCardOuter}
          >
            <LinearGradient colors={['#86198F', '#4C1D95', '#170528']} style={styles.gridCard}>
              <Ionicons name="musical-notes" size={28} color="#F0ABFC" />
              <Text style={styles.gridTitle}>Melody</Text>
              <Text style={styles.gridSub}>
                {music.isPlaying ? music.currentTrack.title : 'Listen in real-time sync'}
              </Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => openExperience('memories', 'Memories Gallery', '/(tabs)/gallery')}
            style={styles.gridCardOuter}
          >
            <LinearGradient colors={['#9D174D', '#581C87', '#19052B']} style={styles.gridCard}>
              <Ionicons name="images" size={28} color="#FBCFE8" />
              <Text style={styles.gridTitle}>Memories</Text>
              <Text style={styles.gridSub}>Slideshow, collage &amp; prints</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => openExperience('messenger', 'Private Messenger', '/messenger')}
            style={styles.gridCardOuter}
          >
            <LinearGradient colors={['#0F766E', '#1E3A8A', '#0B1120']} style={styles.gridCard}>
              <Ionicons name="chatbubbles" size={28} color="#5EEAD4" />
              <Text style={styles.gridTitle}>Messenger</Text>
              <Text style={styles.gridSub}>Encrypted chat &amp; calls</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* Recently Played / Shared Timeline */}
        {recent.length > 0 && (
          <View style={styles.recentCard}>
            <Text style={styles.sectionLabel}>RECENT SHARED MOMENTS</Text>
            {recent.map((act) => (
              <TouchableOpacity
                key={act.id}
                onPress={() => router.push(routeForActivity(act) as never)}
                style={styles.recentRow}
              >
                <View style={styles.recentIcon}>
                  <Ionicons name={iconForActivity(act.activity_type)} size={15} color="#F472B6" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recentTitle}>{act.activity_title}</Text>
                  <Text style={styles.recentSub}>
                    {act.actor_name} · {new Date(act.updated_at).toLocaleDateString()}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.45)" />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07010E' },
  content: { paddingHorizontal: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.09)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center',
  },
  eyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.8 },
  title: { color: '#FFF5FA', fontSize: 28, fontWeight: '800', fontFamily: SERIF },
  customizePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#F5D28A',
  },
  customizeText: { color: '#180427', fontSize: 12, fontWeight: '900' },
  heroCard: {
    borderRadius: 28, padding: 16, gap: 12,
    borderWidth: 1.2, borderColor: 'rgba(244,152,204,0.34)',
  },
  presenceRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  presenceBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: 'rgba(10,2,20,0.52)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
  },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  presenceText: { color: '#FFEBF5', fontSize: 11, fontWeight: '700' },
  avatarPair: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 4, paddingVertical: 4 },
  heartBridge: {
    width: 38, height: 38, borderRadius: 19, marginBottom: 70,
    backgroundColor: 'rgba(244,114,182,0.18)', borderWidth: 1, borderColor: 'rgba(244,114,182,0.48)',
    alignItems: 'center', justifyContent: 'center',
  },
  joinBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 16,
    backgroundColor: 'rgba(250,204,21,0.16)', borderWidth: 1, borderColor: 'rgba(253,224,71,0.6)',
  },
  joinTitle: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  joinSub: { color: '#FEF08A', fontSize: 11 },
  joinPill: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, backgroundColor: '#FDE047' },
  joinPillText: { color: '#180427', fontSize: 10.5, fontWeight: '900' },
  heroFooter: { alignItems: 'center' },
  heroQuote: { color: 'rgba(255,232,246,0.82)', fontSize: 12.5, fontStyle: 'italic', textAlign: 'center' },
  continueCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 13, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(245,210,138,0.28)',
  },
  continueIcon: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: 'rgba(245,210,138,0.14)', alignItems: 'center', justifyContent: 'center',
  },
  continueEyebrow: { color: '#F5D28A', fontSize: 9.5, fontWeight: '900', letterSpacing: 1.2 },
  continueTitle: { color: '#FFF5FA', fontSize: 15, fontWeight: '800' },
  sectionLabel: { color: '#D8CAE6', fontSize: 10.5, fontWeight: '900', letterSpacing: 1.4, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 11 },
  gridCardOuter: { width: '48.2%', borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
  gridCard: { padding: 14, gap: 6, minHeight: 118, justifyContent: 'space-between' },
  gridTitle: { color: '#FFF8F2', fontSize: 17, fontWeight: '800', fontFamily: SERIF },
  gridSub: { color: 'rgba(255,240,248,0.8)', fontSize: 11.5, lineHeight: 15 },
  recentCard: {
    gap: 8, padding: 14, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  recentIcon: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: 'rgba(244,114,182,0.16)', alignItems: 'center', justifyContent: 'center',
  },
  recentTitle: { color: '#FFF5FA', fontSize: 13.5, fontWeight: '700' },
  recentSub: { color: 'rgba(220,196,232,0.68)', fontSize: 11 },
});
