import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

interface DateThemeDef {
  id: 'cinema' | 'tea' | 'vinyl' | 'balcony';
  label: string;
  subtitle: string;
  colors: readonly [string, string, string];
  accent: string;
  prompt: string;
}

const DATE_THEMES: readonly DateThemeDef[] = [
  {
    id: 'cinema',
    label: 'Starlight Cinema',
    subtitle: 'Midnight screen glow & soft whispers',
    colors: ['#140525', '#2E0948', '#090212'],
    accent: '#F5D28A',
    prompt: 'Cue our favorite song together and share one unforgettable moment from this week.',
  },
  {
    id: 'tea',
    label: 'Midnight Tea Room',
    subtitle: 'Warm amber light & slow conversation',
    colors: ['#26101B', '#3E162B', '#11040B'],
    accent: '#F9A8D4',
    prompt: 'Brew tea on both sides, put the phone on speaker, and talk without rushing.',
  },
  {
    id: 'vinyl',
    label: 'Vinyl Rain Lounge',
    subtitle: 'Slow late-night playlist listening together',
    colors: ['#0C142B', '#1B254B', '#060A18'],
    accent: '#7DD3FC',
    prompt: 'Pick one track that reminds you of your partner right now and hit Listen Together.',
  },
  {
    id: 'balcony',
    label: 'Candlelit Balcony',
    subtitle: 'Under the same night sky',
    colors: ['#1B0628', '#330B3F', '#0C0215'],
    accent: '#C084FC',
    prompt: 'Take two minutes of calm listening side by side before choosing your next question.',
  },
];

const QUICK_ACTIVITIES = [
  '3-word mood check-in',
  'Pick our next date outfit',
  'Guess why I picked this song',
  'Favorite photo of us & why',
] as const;

const DATE_REACTIONS = ['❤️', '🥂', '🌙', '🫂', '✨'] as const;

function DateNightContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const privateSpace = useOptionalPrivateSpace();
  const music = useMusicPlayer();

  const [sceneId, setSceneId] = useState<DateThemeDef['id']>('cinema');
  const [sessionActive, setSessionActive] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState<string>(QUICK_ACTIVITIES[0]);
  const [lastReaction, setLastReaction] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const activeScene = useMemo(
    () => DATE_THEMES.find((d) => d.id === sceneId) ?? DATE_THEMES[0],
    [sceneId],
  );

  // Sync inbound Date Night scene / reactions / session changes from partner
  useEffect(() => {
    const rec = (privateSpace?.sharedRecords ?? [])
      .filter((r) => r.recordType === 'date_night_session' && !r.deletedAt && r.data)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
    if (rec?.data) {
      const d = rec.data;
      if (typeof d.sceneId === 'string' && DATE_THEMES.some((t) => t.id === d.sceneId)) {
        setSceneId(d.sceneId as DateThemeDef['id']);
      }
      if (typeof d.active === 'boolean') {
        setSessionActive(d.active);
      }
      if (typeof d.activity === 'string') {
        setSelectedActivity(d.activity);
      }
    }
  }, [privateSpace?.sharedRecords]);

  useEffect(() => {
    if (!privateSpace?.registerPartnerPulseListener) return;
    return privateSpace.registerPartnerPulseListener((payload) => {
      if (payload.kind !== 'date_night') return;
      setLastReaction(payload.note || 'Partner sent ✨ during Date Night');
    });
  }, [privateSpace]);

  const partnerOnline = useMemo(() => {
    const entries = Object.values(privateSpace?.livePresenceByDeviceId ?? {});
    const now = Date.now();
    return entries.some((p) => p.online && now - p.atMs < 90_000);
  }, [privateSpace?.livePresenceByDeviceId]);

  const persistSession = async (next: {
    active: boolean;
    sceneId: DateThemeDef['id'];
    activity: string;
  }) => {
    if (!privateSpace?.upsertSharedFeature) return;
    try {
      await privateSpace.upsertSharedFeature('date_night_session', 'active-date-night', {
        ...next,
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // Fall back quietly if offline or before Edge Function redeploy; realtime pulse still works
    }
  };

  const handleStartOrJoinSession = async () => {
    setSessionActive(true);
    triggerGentleHaptic('success');
    if (!music.listeningTogetherOn) {
      await music.toggleListeningTogether();
    }
    if (!music.isPlaying) {
      await music.playTrack(music.currentTrackId);
    }
    await persistSession({ active: true, sceneId, activity: selectedActivity });
    void privateSpace?.sendPartnerFeatureNotification?.(
      `date-${Date.now()}`,
      'date_night',
      '/date-night',
    );
    setToast('Date Night active with shared Listen Together sync ✓');
    setTimeout(() => setToast(null), 2800);
  };

  const handleEndSession = () => {
    Alert.alert(
      'End Date Night?',
      'Stops shared listening playback cleanly so nothing keeps running in the background.',
      [
        { text: 'Stay', style: 'cancel' },
        {
          text: 'End Session',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setSessionActive(false);
              if (music.listeningTogetherOn) {
                await music.toggleListeningTogether();
              }
              await music.stop();
              await persistSession({ active: false, sceneId, activity: selectedActivity });
              setToast('Date Night ended cleanly ✓');
              setTimeout(() => setToast(null), 2400);
            })();
          },
        },
      ],
    );
  };

  const handleSendReaction = (emoji: string) => {
    triggerGentleHaptic('light');
    privateSpace?.sendPartnerPulse?.('date_night', `Date Night ${emoji}`);
    setLastReaction(`You sent ${emoji}`);
  };

  return (
    <LinearGradient colors={activeScene.colors} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={styles.iconBtn}
          >
            <Ionicons name="chevron-back" size={21} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: activeScene.accent }]}>SHARED ROMANTIC EVENING</Text>
            <Text style={styles.title}>Virtual Date Night</Text>
          </View>
          <View
            style={[
              styles.connPill,
              {
                borderColor: partnerOnline ? '#34D399' : '#F472B6',
                backgroundColor: partnerOnline ? 'rgba(16, 185, 129, 0.16)' : 'rgba(244, 114, 182, 0.14)',
              },
            ]}
          >
            <View style={[styles.dot, { backgroundColor: partnerOnline ? '#34D399' : '#F472B6' }]} />
            <Text style={{ color: '#FFF7ED', fontSize: 10.5, fontWeight: '800' }}>
              {partnerOnline ? 'BOTH ONLINE' : 'WAITING PARTNER'}
            </Text>
          </View>
        </View>

        {toast ? (
          <View style={[styles.toastBanner, { borderColor: activeScene.accent }]}>
            <Text style={{ color: activeScene.accent, fontSize: 12.5, fontWeight: '800' }}>{toast}</Text>
          </View>
        ) : null}

        {/* Atmosphere Theme Switcher */}
        <Text style={styles.sectionLbl}>ATMOSPHERE</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {DATE_THEMES.map((item) => {
            const active = item.id === sceneId;
            return (
              <TouchableOpacity
                key={item.id}
                onPress={() => {
                  setSceneId(item.id);
                  if (sessionActive) {
                    void persistSession({ active: true, sceneId: item.id, activity: selectedActivity });
                  }
                }}
                style={[
                  styles.themeChip,
                  {
                    borderColor: active ? item.accent : 'rgba(255,255,255,0.16)',
                    backgroundColor: active ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)',
                  },
                ]}
              >
                <Text style={{ color: '#FFF7ED', fontSize: 12.5, fontWeight: '800' }}>{item.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Active Room Prompt Card */}
        <View style={[styles.card, { borderColor: activeScene.accent }]}>
          <Text style={[styles.cardHeading, { color: activeScene.accent }]}>{activeScene.label}</Text>
          <Text style={styles.cardSub}>{activeScene.subtitle}</Text>
          <Text style={styles.promptBody}>“{activeScene.prompt}”</Text>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            {QUICK_ACTIVITIES.map((act) => {
              const chosen = selectedActivity === act;
              return (
                <TouchableOpacity
                  key={act}
                  onPress={() => {
                    setSelectedActivity(act);
                    if (sessionActive) {
                      void persistSession({ active: true, sceneId, activity: act });
                    }
                  }}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: chosen ? activeScene.accent : 'rgba(255,255,255,0.18)',
                      backgroundColor: chosen ? 'rgba(255,255,255,0.14)' : 'transparent',
                    },
                  ]}
                >
                  <Text style={{ color: '#FDE7F3', fontSize: 11.5, fontWeight: '700' }}>{act}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Reused Single Shared Music Player Card */}
        <View style={[styles.card, { borderColor: 'rgba(255,255,255,0.18)' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={styles.sectionLbl}>OUR BUNDLED SOUNDTRACK SYNC</Text>
            <Text style={{ color: music.listeningTogetherOn ? '#34D399' : '#F5D28A', fontSize: 11, fontWeight: '800' }}>
              {music.listeningTogetherOn
                ? music.syncDriftMs !== null && Math.abs(music.syncDriftMs) < 180
                  ? 'SYNCHRONIZED'
                  : 'SYNC ACTIVE'
                : 'LOCAL ONLY'}
            </Text>
          </View>

          <Text style={[styles.trackTitle, { color: '#FFF8ED' }]} numberOfLines={1}>
            {music.currentTrack.title}
          </Text>
          <Text style={{ color: 'rgba(245,216,228,0.72)', fontSize: 12.5 }} numberOfLines={1}>
            {music.currentTrack.artist}
          </Text>

          <View style={styles.controlsRow}>
            <TouchableOpacity onPress={() => void music.previous()} style={styles.ctrlBtn}>
              <Ionicons name="play-skip-back" size={20} color="#FFF8ED" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void music.togglePlayPause()}
              style={[styles.playCircle, { backgroundColor: activeScene.accent }]}
            >
              <Ionicons name={music.isPlaying ? 'pause' : 'play'} size={22} color="#180529" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void music.next()} style={styles.ctrlBtn}>
              <Ionicons name="play-skip-forward" size={20} color="#FFF8ED" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void music.stop()}
              accessibilityLabel="Stop Date Night Music"
              style={styles.ctrlBtn}
            >
              <Ionicons name="stop" size={18} color="#FDA4AF" />
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 4 }}>
            {music.tracks.slice(0, 10).map((t) => {
              const current = t.id === music.currentTrackId;
              return (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => void music.selectTrack(t.id, { autoplay: true, explicitUserChoice: true })}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: current ? activeScene.accent : 'rgba(255,255,255,0.16)',
                      backgroundColor: current ? 'rgba(255,255,255,0.14)' : 'transparent',
                    },
                  ]}
                >
                  <Text style={{ color: '#FFF7ED', fontSize: 11.5 }}>{t.title}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Live Reactions */}
        <View style={[styles.card, { borderColor: 'rgba(255,255,255,0.16)' }]}>
          <Text style={styles.sectionLbl}>SEND A REACTION</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
            {DATE_REACTIONS.map((emoji) => (
              <TouchableOpacity
                key={emoji}
                onPress={() => handleSendReaction(emoji)}
                style={styles.emojiBtn}
              >
                <Text style={{ fontSize: 24 }}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {lastReaction ? (
            <Text style={{ color: activeScene.accent, fontSize: 12, textAlign: 'center', fontWeight: '700' }}>
              {lastReaction}
            </Text>
          ) : null}
        </View>

        {/* Start / Join / End Session */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity
            onPress={() => void handleStartOrJoinSession()}
            style={[styles.primaryBtn, { backgroundColor: theme.accentGradient[0], flex: 1.4 }]}
          >
            <Ionicons name="sparkles" size={16} color={theme.textOnAccent} />
            <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>
              {sessionActive ? 'Sync Music Now' : 'Start Date Night'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleEndSession}
            style={[styles.primaryBtn, { backgroundColor: 'rgba(244,63,94,0.2)', borderWidth: 1, borderColor: '#FB7185', flex: 1 }]}
          >
            <Text style={{ color: '#FFE4E6', fontWeight: '800' }}>End Date</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

export default function DateNightScreen() {
  return (
    <PrivateContentGate sectionLabel="Virtual Date Night">
      <DateNightContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 13 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 25, fontWeight: '900', color: '#FFF8ED', fontFamily: SERIF },
  connPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, borderWidth: 1 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  toastBanner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, alignItems: 'center' },
  sectionLbl: { fontSize: 10.5, fontWeight: '800', color: 'rgba(245,216,228,0.72)', letterSpacing: 1.1 },
  themeChip: { paddingHorizontal: 13, height: 36, borderRadius: 12, borderWidth: 1, justifyContent: 'center' },
  card: { padding: 16, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, gap: 8 },
  cardHeading: { fontSize: 19, fontWeight: '800', fontFamily: SERIF },
  cardSub: { fontSize: 12.5, color: 'rgba(245,216,228,0.76)' },
  promptBody: { fontSize: 14, lineHeight: 21, color: '#FFF8ED', fontStyle: 'italic' },
  miniChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 11, borderWidth: 1 },
  trackTitle: { fontSize: 18, fontWeight: '800', fontFamily: SERIF },
  controlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 4 },
  ctrlBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  playCircle: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  emojiBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  primaryBtn: { height: 46, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
});
