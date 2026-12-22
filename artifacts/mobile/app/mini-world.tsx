import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useCouplesUniverse } from '@/context/CouplesUniverseContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { isVaultSyncConfigured } from '@/modules/private-vault/VaultSyncService';
import { CoupleAvatar3D } from '@/components/avatars/CoupleAvatar3D';
import type { AvatarPose } from '@/services/avatars/avatarModel';
import {
  fetchWorldSession,
  updateWorldSession,
  type WorldSessionRow,
} from '@/services/games/gameRoomService';
import {
  SKY_PALETTES,
  TIME_OF_DAY_OPTIONS,
  WORLD_LOCATIONS,
  clampWorldCoord,
  getLocationMeta,
  type WorldLocationId,
  type WorldTimeOfDay,
} from '@/services/world/miniWorldModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

export default function MiniWorldScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const universe = useCouplesUniverse();
  const privateSpace = useOptionalPrivateSpace();
  const music = useMusicPlayer();
  const vaultId = privateSpace?.identity?.vaultId ?? null;
  const deviceId = privateSpace?.identity?.deviceId ?? null;
  const mySlot = privateSpace?.identity?.role === 'paired' ? 'b' : 'a';

  const [locationId, setLocationId] = useState<WorldLocationId>('sunset');
  const [timeOfDay, setTimeOfDay] = useState<WorldTimeOfDay>('golden');
  const [playerAX, setPlayerAX] = useState(0.36);
  const [playerAY, setPlayerAY] = useState(0.68);
  const [playerAPose, setPlayerAPose] = useState<AvatarPose>('sit');
  const [playerBX, setPlayerBX] = useState(0.64);
  const [playerBY, setPlayerBY] = useState(0.68);
  const [playerBPose, setPlayerBPose] = useState<AvatarPose>('sit');
  const [burstCount, setBurstCount] = useState(0);
  const [bloomActive, setBloomActive] = useState(false);

  const stageW = winW;
  const stageH = Math.max(360, Math.round(winH * 0.56));

  const floatAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const lastVersionRef = useRef(0);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: 1, duration: 3600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration: 3600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim]);

  const applySession = useCallback((s: WorldSessionRow) => {
    if (s.version < lastVersionRef.current) return;
    lastVersionRef.current = s.version;
    setLocationId(s.location_id);
    setTimeOfDay(s.time_of_day);
    setPlayerAX(s.player_a_x);
    setPlayerAY(s.player_a_y);
    setPlayerAPose((s.player_a_pose as AvatarPose) || 'sit');
    setPlayerBX(s.player_b_x);
    setPlayerBY(s.player_b_y);
    setPlayerBPose((s.player_b_pose as AvatarPose) || 'sit');
    const inter = s.shared_interaction_json as { count?: number; bloom?: boolean } | null;
    if (typeof inter?.count === 'number') setBurstCount(inter.count);
    if (typeof inter?.bloom === 'boolean') setBloomActive(inter.bloom);
  }, []);

  const { publishActivity } = universe;
  const loadWorld = useCallback(async () => {
    if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
    try {
      const { session } = await fetchWorldSession({ vaultId, deviceId });
      applySession(session);
    } catch {
      // Offline preview works seamlessly
    }
  }, [applySession, deviceId, vaultId]);

  useEffect(() => {
    void loadWorld();
    void publishActivity('world', 'Shared Mini-World', 'sunset');
  }, [loadWorld, publishActivity]);

  useEffect(() => {
    const register = privateSpace?.registerSpaceTableListener;
    if (!register) return;
    return register((table) => {
      if (table === 'world_sessions') void loadWorld();
    });
  }, [loadWorld, privateSpace?.registerSpaceTableListener]);

  const syncWorld = useCallback(
    async (patch: Parameters<typeof updateWorldSession>[0]) => {
      if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
      try {
        const { session } = await updateWorldSession({
          ...patch,
          vaultId,
          deviceId,
        });
        applySession(session);
      } catch {
        // Non-fatal
      }
    },
    [applySession, deviceId, vaultId],
  );

  const handleStageTap = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    const clamped = clampWorldCoord(locationX / Math.max(1, stageW), locationY / Math.max(1, stageH));
    if (mySlot === 'a') {
      setPlayerAX(clamped.x);
      setPlayerAY(clamped.y);
      setPlayerAPose('walk');
    } else {
      setPlayerBX(clamped.x);
      setPlayerBY(clamped.y);
      setPlayerBPose('walk');
    }
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    void syncWorld({ vaultId: vaultId ?? '', deviceId: deviceId ?? '', x: clamped.x, y: clamped.y, pose: 'relaxed' });
  };

  const handleSelectLocation = (loc: WorldLocationId) => {
    const meta = getLocationMeta(loc);
    setLocationId(loc);
    setTimeOfDay(meta.defaultTime);
    setPlayerAPose(meta.defaultPose);
    setPlayerBPose(meta.defaultPose);
    void universe.publishActivity('world', meta.title, loc);
    void syncWorld({
      vaultId: vaultId ?? '',
      deviceId: deviceId ?? '',
      locationId: loc,
      timeOfDay: meta.defaultTime,
      pose: meta.defaultPose,
    });
  };

  const handlePose = (pose: AvatarPose) => {
    if (mySlot === 'a') setPlayerAPose(pose);
    else setPlayerBPose(pose);
    void syncWorld({ vaultId: vaultId ?? '', deviceId: deviceId ?? '', pose });
  };

  const handleInteract = () => {
    const nextCount = burstCount + 1;
    const nextBloom = locationId === 'garden' ? !bloomActive : bloomActive;
    setBurstCount(nextCount);
    setBloomActive(nextBloom);
    pulseAnim.setValue(0);
    Animated.timing(pulseAnim, { toValue: 1, duration: 950, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    void syncWorld({
      vaultId: vaultId ?? '',
      deviceId: deviceId ?? '',
      interaction: { count: nextCount, bloom: nextBloom, kind: locationId, at: Date.now() },
    });
  };

  const meta = useMemo(() => getLocationMeta(locationId), [locationId]);
  const sky = SKY_PALETTES[timeOfDay];
  const floatY = floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -14] });
  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 2.2] });
  const pulseOpacity = pulseAnim.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.9, 0] });

  const avatarSize = 98;
  const avatarH = Math.round(avatarSize * 1.42);

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#120321', '#07010E']} style={StyleSheet.absoluteFill} />

      {/* Top Bar */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 6 }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/together' as never))}
          style={styles.iconBtn}
        >
          <Ionicons name="chevron-back" size={22} color="#FFF5FA" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>SHARED MINI-WORLD</Text>
          <Text style={styles.title}>{meta.title}</Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push('/avatar-studio' as never)}
          style={styles.iconBtn}
          accessibilityLabel="Customize couple avatars"
        >
          <Ionicons name="color-palette" size={18} color="#F5D28A" />
        </TouchableOpacity>
      </View>

      {/* Interactive Virtual Scene Stage */}
      <Pressable onPress={handleStageTap} style={[styles.stage, { width: stageW, height: stageH }]}>
        <LinearGradient colors={sky} style={StyleSheet.absoluteFill} />

        {/* Environment Artwork Layer */}
        <Svg width={stageW} height={stageH} viewBox="0 0 400 420" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Stars & Moon for twilight/starlight */}
          {(timeOfDay === 'starlight' || timeOfDay === 'twilight') && (
            <>
              <Circle cx="318" cy="68" r="24" fill="#FEF3C7" opacity="0.88" />
              <Circle cx="328" cy="62" r="20" fill={sky[0]} />
              {[[42, 48], [94, 72], [148, 34], [212, 82], [268, 44], [62, 118], [184, 124], [356, 128]].map(([x, y], i) => (
                <Circle key={i} cx={x} cy={y} r={i % 2 === 0 ? 2 : 1.3} fill="#FFFBEB" opacity="0.72" />
              ))}
            </>
          )}

          {/* Sunset / Golden glowing sun + water shimmer */}
          {locationId === 'sunset' && (
            <>
              <Circle cx="200" cy="196" r="56" fill="#FDE68A" opacity="0.28" />
              <Circle cx="200" cy="196" r="36" fill="#FEF08A" opacity="0.92" />
              <Rect x="0" y="218" width="400" height="202" fill="#311042" opacity="0.78" />
              <Ellipse cx="200" cy="240" rx="68" ry="8" fill="#FDBA74" opacity="0.5" />
              <Ellipse cx="200" cy="262" rx="46" ry="5" fill="#FDE68A" opacity="0.4" />
              {/* Cozy wooden pier bench */}
              <Rect x="0" y="316" width="400" height="104" fill="#2A120A" />
              <Rect x="108" y="286" width="184" height="12" rx="5" fill="#5C2E14" />
              <Rect x="118" y="298" width="12" height="24" fill="#3B1A08" />
              <Rect x="270" y="298" width="12" height="24" fill="#3B1A08" />
            </>
          )}

          {/* Shared Garden meadow + interactive blooming flowers */}
          {locationId === 'garden' && (
            <>
              <Ellipse cx="200" cy="360" rx="260" ry="120" fill="#0E3B33" />
              <Ellipse cx="200" cy="380" rx="220" ry="96" fill="#145344" />
              <Path d="M 160 420 Q 200 290 240 420" fill="#3B2F2F" opacity="0.55" />
              {[72, 130, 268, 326].map((fx, i) => (
                <Circle key={i} cx={fx} cy={292 + (i % 2) * 26} r={bloomActive ? 13 : 8} fill={i % 2 === 0 ? '#F9A8D4' : '#FEF08A'} opacity="0.92" />
              ))}
              {[95, 298].map((lx, i) => (
                <Circle key={`l-${i}`} cx={lx} cy="164" r="10" fill="#FDE68A" opacity="0.88" />
              ))}
            </>
          )}

          {/* Music Together amphitheater stage */}
          {locationId === 'music' && (
            <>
              <Circle cx="200" cy="186" r="104" fill="#E879F9" opacity={music.isPlaying ? 0.22 : 0.08} />
              <Circle cx="200" cy="186" r="68" fill="#FDE047" opacity={music.isPlaying ? 0.16 : 0.05} />
              <Rect x="0" y="296" width="400" height="124" fill="#160728" />
              <Ellipse cx="200" cy="316" rx="150" ry="26" fill="#4C1D95" opacity="0.65" />
            </>
          )}

          {/* Starlight Rooftop city skyline */}
          {locationId === 'rooftop' && (
            <>
              {[[12, 224, 52, 110], [68, 198, 44, 136], [122, 236, 62, 98], [218, 210, 56, 124], [282, 232, 48, 102], [336, 188, 56, 146]].map(([bx, by, bw, bh], i) => (
                <Rect key={i} x={bx} y={by} width={bw} height={bh} rx="4" fill="#130826" />
              ))}
              <Rect x="0" y="308" width="400" height="112" fill="#231036" />
              <Rect x="0" y="306" width="400" height="6" fill="#F5D28A" opacity="0.45" />
            </>
          )}
        </Svg>

        {/* Floating Lanterns / Fireflies */}
        <Animated.View style={[styles.fireflyLayer, { transform: [{ translateY: floatY }] }]} pointerEvents="none">
          <Text style={[styles.firefly, { left: '18%', top: '24%' }]}>✨</Text>
          <Text style={[styles.firefly, { left: '74%', top: '20%' }]}>{locationId === 'rooftop' ? '🏮' : '✨'}</Text>
          <Text style={[styles.firefly, { left: '50%', top: '14%' }]}>{locationId === 'garden' ? '🦋' : '🌙'}</Text>
        </Animated.View>

        {/* Synchronized Interactive Pulse */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.pulseRing,
            { opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
          ]}
        >
          <Text style={{ fontSize: 38 }}>{meta.interactiveEmoji}</Text>
        </Animated.View>

        {/* Player A (Anup) Avatar */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            alignItems: 'center',
            left: Math.round(playerAX * stageW - avatarSize / 2),
            top: Math.round(playerAY * stageH - avatarH * 0.78),
          }}
        >
          <CoupleAvatar3D config={universe.avatars.anup} size={avatarSize} poseOverride={playerAPose} facing="right" />
          <View style={styles.nameTag}>
            <View style={[styles.nameDot, { backgroundColor: mySlot === 'a' || universe.partnerOnline ? '#4ADE80' : '#94A3B8' }]} />
            <Text style={styles.nameTagText}>{universe.avatars.anup.displayName}</Text>
          </View>
        </View>

        {/* Player B (Arya) Avatar */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            alignItems: 'center',
            left: Math.round(playerBX * stageW - avatarSize / 2),
            top: Math.round(playerBY * stageH - avatarH * 0.78),
          }}
        >
          <CoupleAvatar3D config={universe.avatars.arya} size={avatarSize} poseOverride={playerBPose} facing="left" />
          <View style={styles.nameTag}>
            <View style={[styles.nameDot, { backgroundColor: mySlot === 'b' || universe.partnerOnline ? '#4ADE80' : '#94A3B8' }]} />
            <Text style={styles.nameTagText}>{universe.avatars.arya.displayName}</Text>
          </View>
        </View>

        {/* Subtle scene hint */}
        <View style={styles.hintPill} pointerEvents="none">
          <Text style={styles.hintText}>Tap anywhere to walk · Shared live</Text>
        </View>
      </Pressable>

      {/* Controls Sheet */}
      <ScrollView
        contentContainerStyle={[styles.controls, { paddingBottom: Math.max(insets.bottom, 20) + 16 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Location Switcher */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {WORLD_LOCATIONS.map((loc) => (
            <TouchableOpacity
              key={loc.id}
              onPress={() => handleSelectLocation(loc.id)}
              style={[styles.locChip, locationId === loc.id && styles.locChipActive]}
            >
              <Text style={styles.locChipText}>{loc.title}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Quick Interaction + Music Together Bar */}
        <View style={styles.actionRow}>
          <TouchableOpacity onPress={handleInteract} style={styles.interactBtn}>
            <Text style={{ fontSize: 16 }}>{meta.interactiveEmoji}</Text>
            <Text style={styles.interactText}>{meta.interactiveLabel}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => void music.togglePlayPause()}
            onLongPress={() => void music.toggleListeningTogether()}
            style={styles.musicBtn}
          >
            <Ionicons name={music.isPlaying ? 'pause' : 'play'} size={15} color="#FFF5FA" />
            <Text style={styles.musicText} numberOfLines={1}>
              {music.currentTrack.title}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void music.toggleListeningTogether()}
            style={[styles.syncMusicBtn, music.listeningTogetherOn && styles.syncMusicBtnActive]}
            accessibilityLabel="Sync music together"
          >
            <Ionicons name="radio" size={14} color={music.listeningTogetherOn ? '#180427' : '#FDE68A'} />
          </TouchableOpacity>
        </View>

        {/* Pose Controls */}
        <View style={styles.chipRow}>
          {(['sit', 'relaxed', 'wave', 'heart', 'hug'] as const).map((pose) => (
            <TouchableOpacity
              key={pose}
              onPress={() => handlePose(pose)}
              style={[
                styles.smallChip,
                (mySlot === 'a' ? playerAPose : playerBPose) === pose && styles.smallChipActive,
              ]}
            >
              <Text style={styles.smallChipText}>{pose.toUpperCase()}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Sky / Lighting Switcher */}
        <View style={styles.chipRow}>
          {TIME_OF_DAY_OPTIONS.map((t) => (
            <TouchableOpacity
              key={t.id}
              onPress={() => {
                setTimeOfDay(t.id);
                void syncWorld({ vaultId: vaultId ?? '', deviceId: deviceId ?? '', timeOfDay: t.id });
              }}
              style={[styles.smallChip, timeOfDay === t.id && styles.timeChipActive]}
            >
              <Text style={styles.smallChipText}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07010E' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  iconBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center', justifyContent: 'center',
  },
  eyebrow: { color: '#F5D28A', fontSize: 9.5, fontWeight: '900', letterSpacing: 1.8 },
  title: { color: '#FFF5FA', fontSize: 22, fontWeight: '800', fontFamily: SERIF },
  stage: { position: 'relative', overflow: 'hidden', backgroundColor: '#120321' },
  fireflyLayer: { ...StyleSheet.absoluteFillObject },
  firefly: { position: 'absolute', fontSize: 18, opacity: 0.85 },
  pulseRing: { position: 'absolute', alignSelf: 'center', top: '34%' },
  hintPill: {
    position: 'absolute', bottom: 10, alignSelf: 'center',
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999,
    backgroundColor: 'rgba(8,2,18,0.62)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)',
  },
  hintText: { color: '#FDECF6', fontSize: 10.5, fontWeight: '700' },
  controls: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  locChip: {
    paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
  },
  locChipActive: { backgroundColor: '#D92D8A', borderColor: '#F9A8D4' },
  locChipText: { color: '#FFF5FA', fontSize: 12, fontWeight: '800' },
  actionRow: { flexDirection: 'row', gap: 9 },
  interactBtn: {
    flex: 1.2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    paddingVertical: 11, borderRadius: 15, backgroundColor: '#F5D28A',
  },
  interactText: { color: '#180427', fontSize: 12.5, fontWeight: '900' },
  musicBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 11, paddingHorizontal: 10, borderRadius: 15,
    backgroundColor: 'rgba(124,58,237,0.34)', borderWidth: 1, borderColor: 'rgba(196,181,253,0.4)',
  },
  musicText: { color: '#FFF5FA', fontSize: 12, fontWeight: '700', flexShrink: 1 },
  smallChip: {
    paddingHorizontal: 11, paddingVertical: 6, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  smallChipActive: { backgroundColor: 'rgba(244,114,182,0.3)', borderColor: '#F9A8D4' },
  timeChipActive: { backgroundColor: 'rgba(245,210,138,0.26)', borderColor: '#FDE68A' },
  smallChipText: { color: '#FFF5FA', fontSize: 10.5, fontWeight: '800' },
  nameTag: {
    flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -8,
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999,
    backgroundColor: 'rgba(10,2,20,0.72)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  },
  nameDot: { width: 6, height: 6, borderRadius: 3 },
  nameTagText: { color: '#FFF5FA', fontSize: 10, fontWeight: '800' },
  syncMusicBtn: {
    width: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(245,210,138,0.45)',
  },
  syncMusicBtnActive: { backgroundColor: '#FDE047', borderColor: '#FEF08A' },
});
