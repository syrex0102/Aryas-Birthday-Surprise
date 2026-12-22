import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Rect } from 'react-native-svg';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useCarrom } from '@/context/CarromContext';
import { GameInviteStatusBar } from '@/components/games/GameInviteStatusBar';
import { recordArcadeMatchWin } from '@/services/games/gameStatsStore';
import { SnakesBoardView } from '@/components/snakes/SnakesBoardView';
import { PinTokenSvg, WhiteDice } from '@/components/games/WhiteDice';
import {
  SNAKES_PRESETS,
  applySnakesRoll,
  createInitialSnakesState,
  type SnakesGameState,
  type SnakesPresetId,
} from '@/services/snakes/snakesEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

/** Classic royal emerald/teal geometric patterned background */
const SnakesPatternBg = React.memo(function SnakesPatternBg() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#0F5132', '#14532D', '#0A3320']} style={StyleSheet.absoluteFill} />
      <Svg width="100%" height="100%" viewBox="0 0 400 840" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        {[0, 1, 2, 3, 4].map((row) =>
          [0, 1, 2].map((col) => {
            const x = col * 150 - 20 + (row % 2) * 55;
            const y = row * 185 - 20;
            return (
              <G key={`${row}-${col}`} transform={`rotate(14 ${x + 50} ${y + 50})`} opacity={0.12}>
                <Rect x={x} y={y} width={104} height={104} rx={12} fill="#052E16" />
                <Rect x={x + 12} y={y + 12} width={80} height={80} rx={8} fill="#4ADE80" />
                <Circle cx={x + 52} cy={y + 52} r={12} fill="#052E16" />
              </G>
            );
          }),
        )}
      </Svg>
    </View>
  );
});

export default function SnakesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const onlineMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const localSeat = params.seat === '1' ? 1 : 0;

  const [preset, setPreset] = useState<SnakesPresetId>('duel');
  const [exactFinish, setExactFinish] = useState(true);
  const [gameState, setGameState] = useState<SnakesGameState | null>(null);
  const [rolling, setRolling] = useState(false);
  const [diceFace, setDiceFace] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const arrowAnim = useRef(new Animated.Value(0)).current;
  const stateRef = useRef<SnakesGameState | null>(null);
  stateRef.current = gameState;
  const recordedWinRef = useRef(false);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(arrowAnim, { toValue: 6, duration: 420, useNativeDriver: true }),
        Animated.timing(arrowAnim, { toValue: 0, duration: 420, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [arrowAnim]);

  useEffect(() => {
    if (!onlineMatchId) return;
    const modeParam = (params.mode as SnakesPresetId) || 'duel';
    setPreset(modeParam);
    recordedWinRef.current = false;
    setGameState(createInitialSnakesState(modeParam, exactFinish));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineMatchId]);

  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('snakes', (mid, incoming) => {
      if (mid !== onlineMatchId) return;
      setGameState(incoming as unknown as SnakesGameState);
    });
  }, [arcade, onlineMatchId]);

  useEffect(() => {
    if (!gameState || gameState.phase !== 'gameover' || !gameState.winner || recordedWinRef.current) return;
    recordedWinRef.current = true;
    const name = gameState.winner.name.toLowerCase();
    void recordArcadeMatchWin('snakes', name.includes('bot') ? 'bot' : name.includes('arya') ? 'arya' : 'anup');
  }, [gameState]);

  const boardSize = Math.min(Dimensions.get('window').width - 14, 410);

  const handleRestart = () => {
    recordedWinRef.current = false;
    setMenuOpen(false);
    const next = createInitialSnakesState(preset, exactFinish);
    setGameState(next);
    if (onlineMatchId) {
      arcade.broadcastGameState('snakes', onlineMatchId, next as unknown as Record<string, unknown>);
    }
  };

  const handleRoll = useCallback(() => {
    const cur = stateRef.current;
    if (!cur || cur.phase !== 'roll' || rolling) return;
    setRolling(true);
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    }
    let ticks = 0;
    const interval = setInterval(() => {
      ticks += 1;
      setDiceFace(Math.floor(Math.random() * 6) + 1);
      if (ticks >= 7) {
        clearInterval(interval);
        const value = Math.floor(Math.random() * 6) + 1;
        setDiceFace(value);
        setRolling(false);
        setGameState((prev) => {
          if (!prev) return prev;
          const next = applySnakesRoll(prev, value);
          if (onlineMatchId) arcade.broadcastGameState('snakes', onlineMatchId, next as unknown as Record<string, unknown>);
          return next;
        });
      }
    }, 60);
  }, [arcade, onlineMatchId, rolling]);

  useEffect(() => {
    if (!gameState || gameState.phase !== 'roll' || rolling) return;
    const player = gameState.players[gameState.turnIndex];
    if (!player || player.controller !== 'bot') return;
    const t = setTimeout(() => handleRoll(), 620);
    return () => clearTimeout(t);
  }, [gameState, handleRoll, rolling]);

  // =========================================================================
  // LOBBY
  // =========================================================================
  if (!gameState) {
    return (
      <View style={styles.root}>
        <SnakesPatternBg />
        <ScrollView
          contentContainerStyle={[
            styles.lobbyContent,
            { paddingTop: Math.max(insets.top, 14) + 6, paddingBottom: Math.max(insets.bottom, 22) + 16 },
          ]}
        >
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>ROYAL EDITION</Text>
              <Text style={styles.title}>Snakes &amp; Ladders</Text>
            </View>
            <WhiteDice value={5} size={42} />
          </View>

          <GameInviteStatusBar />

          <Text style={styles.sectionLabel}>Choose Mode</Text>
          {SNAKES_PRESETS.map((p) => {
            const selected = p.id === preset;
            return (
              <TouchableOpacity
                key={p.id}
                onPress={() => setPreset(p.id)}
                style={[styles.presetCard, selected && styles.presetCardActive]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.presetTitle}>{p.title}</Text>
                  <Text style={styles.presetSub}>{p.subtitle}</Text>
                </View>
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={selected ? '#FDE047' : 'rgba(255,255,255,0.4)'}
                />
              </TouchableOpacity>
            );
          })}

          <View style={styles.ruleCard}>
            <Text style={styles.ruleText}>Require exact roll to reach 100</Text>
            <Switch value={exactFinish} onValueChange={setExactFinish} trackColor={{ true: '#4ADE80' }} />
          </View>

          <TouchableOpacity
            onPress={() => {
              const pInfo = SNAKES_PRESETS.find((x) => x.id === preset);
              void arcade.sendGameInvite('snakes', preset, `Snakes & Ladders · ${pInfo?.title ?? preset}`);
            }}
            activeOpacity={0.86}
            style={styles.startBtnOuter}
          >
            <LinearGradient colors={['#4ADE80', '#16A34A']} style={styles.startBtn}>
              <Ionicons name="paper-plane" size={18} color="#052E16" />
              <Text style={[styles.startBtnText, { color: '#052E16' }]}>Invite Partner Online</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleRestart} activeOpacity={0.86} style={styles.startBtnOuter}>
            <LinearGradient colors={['#FDE047', '#F59E0B']} style={styles.startBtn}>
              <Ionicons name="play" size={20} color="#451A03" />
              <Text style={[styles.startBtnText, { color: '#451A03' }]}>Play Snakes &amp; Ladders</Text>
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  // =========================================================================
  // ACTIVE ARENA (Matching Professional White Dice & Pin Pieces!)
  // =========================================================================
  const activePlayer = gameState.players[gameState.turnIndex];
  const isBotTurn = activePlayer.controller === 'bot';
  const isRemoteTurn = Boolean(onlineMatchId && gameState.turnIndex !== localSeat);

  return (
    <View style={styles.root}>
      <SnakesPatternBg />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 8) + 6, paddingBottom: Math.max(insets.bottom, 12) + 8 },
        ]}
      >
        {/* Top Player Positions Strip */}
        <View style={styles.scoreRow}>
          {gameState.players.map((p, idx) => {
            const active = idx === gameState.turnIndex;
            return (
              <View key={p.id} style={[styles.miniScore, active && styles.miniScoreActive]}>
                <PinTokenSvg color={p.color} darkColor="#0F172A" lightColor={p.accent} size={26} showBaseRing={false} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.miniName} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.miniPos}>Sq {p.position}</Text>
                </View>
              </View>
            );
          })}
        </View>

        {/* Event Banner */}
        <View style={styles.statusSlot}>
          {gameState.lastEvent ? (
            <View style={styles.eventPill}>
              <Text style={styles.eventText}>{gameState.lastEvent}</Text>
            </View>
          ) : (
            <Text style={styles.turnHint}>Roll 6 for bonus turn · Reach 100 first!</Text>
          )}
        </View>

        {/* Royal Snakes & Ladders Board */}
        <SnakesBoardView players={gameState.players} size={boardSize} />

        {/* Bottom Dock: Golden Menu + Active Player Cream White-Dice Card */}
        <View style={styles.bottomBar}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} activeOpacity={0.85} style={styles.goldMenuBtn}>
            <LinearGradient colors={['#FEF08A', '#F59E0B', '#B45309']} style={styles.goldMenuGrad}>
              <Ionicons name="list" size={24} color="#FFFFFF" />
            </LinearGradient>
          </TouchableOpacity>

          <View style={styles.diceBadgeRow}>
            <TouchableOpacity
              disabled={isBotTurn || isRemoteTurn || rolling}
              onPress={handleRoll}
              activeOpacity={0.86}
              style={[styles.diceCard, !isBotTurn && !isRemoteTurn && styles.diceCardActive]}
            >
              <PinTokenSvg
                color={activePlayer.color}
                darkColor="#0F172A"
                lightColor={activePlayer.accent}
                size={34}
                showBaseRing={false}
              />
              <View style={styles.creamDiceBox}>
                <WhiteDice
                  value={gameState.lastDice ?? diceFace}
                  size={48}
                  rolling={rolling}
                  dimmed={isBotTurn || isRemoteTurn}
                />
              </View>
              <View style={{ minWidth: 90 }}>
                <Text style={styles.dicePlayerName} numberOfLines={1}>{activePlayer.name}</Text>
                <Text style={styles.diceSub}>
                  {rolling ? 'Rolling…' : isBotTurn ? 'Bot turn…' : isRemoteTurn ? 'Partner turn…' : 'Tap to Roll!'}
                </Text>
              </View>
            </TouchableOpacity>
            {!isBotTurn && !isRemoteTurn && !rolling && (
              <Animated.View style={{ transform: [{ translateX: arrowAnim }] }}>
                <Ionicons name="caret-back" size={30} color="#FDE047" />
              </Animated.View>
            )}
          </View>
        </View>
      </View>

      {/* Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#14532D', '#052E16']} style={styles.menuCard}>
            <Text style={styles.menuTitle}>Snakes Menu</Text>
            <TouchableOpacity onPress={() => setMenuOpen(false)} style={styles.menuOptGreen}>
              <Text style={styles.menuOptText}>Resume</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleRestart} style={styles.menuOptGold}>
              <Text style={[styles.menuOptText, { color: '#451A03' }]}>Restart Match</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setMenuOpen(false); setGameState(null); }} style={styles.menuOptRed}>
              <Text style={styles.menuOptText}>Back to Lobby</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>

      {/* Victory Modal */}
      <Modal visible={gameState.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#14532D', '#052E16']} style={styles.winCard}>
            <Text style={{ fontSize: 48 }}>👑</Text>
            <Text style={styles.eyebrow}>RACE COMPLETE</Text>
            <Text style={styles.winTitle}>{gameState.winner?.name} Reached 100!</Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 10 }}>
              <TouchableOpacity onPress={() => setGameState(null)} style={styles.ghostBtn}>
                <Text style={styles.ghostBtnText}>Setup</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleRestart} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Play Again</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0A3320' },
  lobbyContent: { paddingHorizontal: 18, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#FDE047', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: '#FFFFFF', fontSize: 27, fontWeight: '900', fontFamily: SERIF },
  sectionLabel: { color: '#FEF08A', fontSize: 11.5, fontWeight: '900', letterSpacing: 0.9, textTransform: 'uppercase' },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(5, 46, 22, 0.58)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  presetCardActive: { borderColor: '#FDE047', backgroundColor: 'rgba(5, 46, 22, 0.84)' },
  presetTitle: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },
  presetSub: { color: '#DCFCE7', fontSize: 12 },
  ruleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(5, 46, 22, 0.62)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  ruleText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  startBtnOuter: { borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: '#FFFFFF' },
  startBtn: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  startBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  scoreRow: { width: '100%', flexDirection: 'row', gap: 6, paddingHorizontal: 4 },
  miniScore: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(5, 46, 22, 0.72)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  miniScoreActive: { borderColor: '#FDE047', backgroundColor: '#166534' },
  miniName: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  miniPos: { color: '#FDE047', fontSize: 11, fontWeight: '800' },
  statusSlot: { minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  eventPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(5, 46, 22, 0.85)',
    borderWidth: 1.5,
    borderColor: '#FDE047',
  },
  eventText: { color: '#FEF08A', fontSize: 12, fontWeight: '800' },
  turnHint: { color: '#DCFCE7', fontSize: 12, fontWeight: '800' },
  bottomBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  goldMenuBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 3,
    borderColor: '#FEF9C3',
    overflow: 'hidden',
    elevation: 8,
  },
  goldMenuGrad: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  diceBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  diceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#166534',
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: '#86EFAC',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  diceCardActive: { borderColor: '#FDE047', elevation: 8 },
  creamDiceBox: {
    width: 56,
    height: 56,
    borderRadius: 11,
    backgroundColor: '#F3D2CE',
    borderWidth: 2,
    borderColor: '#FDE047',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dicePlayerName: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  diceSub: { color: '#FEF08A', fontSize: 11.5, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  menuCard: { width: '100%', maxWidth: 300, borderRadius: 22, padding: 20, gap: 10, borderWidth: 2, borderColor: '#FDE047' },
  menuTitle: { color: '#FEF08A', fontSize: 22, fontWeight: '900', textAlign: 'center', marginBottom: 4 },
  menuOptGreen: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#16A34A', alignItems: 'center' },
  menuOptGold: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#FACC15', alignItems: 'center' },
  menuOptRed: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#DC2626', alignItems: 'center' },
  menuOptText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  winCard: { width: '100%', borderRadius: 26, padding: 26, alignItems: 'center', gap: 8, borderWidth: 2, borderColor: '#FDE047' },
  winTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  ghostBtn: { flex: 1, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  ghostBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  primaryBtn: { flex: 1.4, height: 44, borderRadius: 14, backgroundColor: '#4ADE80', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#052E16', fontSize: 14.5, fontWeight: '900' },
});
