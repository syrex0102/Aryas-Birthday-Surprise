import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { LudoBoardView } from '@/components/ludo/LudoBoardView';
import { PinTokenSvg, WhiteDice } from '@/components/games/WhiteDice';
import {
  DEFAULT_LUDO_RULES,
  LUDO_COLORS,
  LUDO_PRESETS,
  applyLudoMove,
  applyLudoRoll,
  buildSeatsForPreset,
  chooseBestLudoMove,
  createInitialLudoState,
  getLegalMoves,
  type LudoColor,
  type LudoGameState,
  type LudoPresetId,
  type LudoRules,
  type LudoSeatConfig,
  type LudoSeatController,
} from '@/services/ludo/ludoEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const CONTROLLERS: LudoSeatController[] = ['anup', 'arya', 'bot', 'off'];

const BADGE_COLORS: Record<LudoColor, { main: string; dark: string; light: string }> = {
  red: { main: '#E11D25', dark: '#991B1B', light: '#FCA5A5' },
  green: { main: '#169C3B', dark: '#14532D', light: '#86EFAC' },
  yellow: { main: '#FDD416', dark: '#A16207', light: '#FEF08A' },
  blue: { main: '#1F99F2', dark: '#0369A1', light: '#BAE6FD' },
};

/** Classic blue geometric Ludo King tiled background (Screenshot 8!) */
const LudoPatternBg = React.memo(function LudoPatternBg() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#1B5694', '#2A72B5', '#174A82']} style={StyleSheet.absoluteFill} />
      <Svg width="100%" height="100%" viewBox="0 0 400 840" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        {[0, 1, 2, 3, 4].map((row) =>
          [0, 1, 2].map((col) => {
            const x = col * 150 - 30 + (row % 2) * 55;
            const y = row * 185 - 20;
            return (
              <G key={`${row}-${col}`} transform={`rotate(-18 ${x + 55} ${y + 55})`} opacity={0.14}>
                <Rect x={x} y={y} width={110} height={110} rx={10} fill="#0F2C52" />
                <Rect x={x + 12} y={y + 12} width={86} height={86} rx={6} fill="#38BDF8" />
                <Circle cx={x + 34} cy={y + 34} r={10} fill="#0F2C52" />
                <Circle cx={x + 76} cy={y + 34} r={10} fill="#0F2C52" />
                <Circle cx={x + 34} cy={y + 76} r={10} fill="#0F2C52" />
                <Circle cx={x + 76} cy={y + 76} r={10} fill="#0F2C52" />
              </G>
            );
          }),
        )}
      </Svg>
    </View>
  );
});

export default function LudoScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const onlineMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;

  const [preset, setPreset] = useState<LudoPresetId>('duel');
  const [seats, setSeats] = useState<LudoSeatConfig[]>(() => buildSeatsForPreset('duel'));
  const [rules, setRules] = useState<LudoRules>(DEFAULT_LUDO_RULES);
  const [gameState, setGameState] = useState<LudoGameState | null>(null);
  const [rolling, setRolling] = useState(false);
  const [diceFace, setDiceFace] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const arrowAnim = useRef(new Animated.Value(0)).current;
  const stateRef = useRef<LudoGameState | null>(null);
  stateRef.current = gameState;
  const recordedWinRef = useRef(false);

  // Subtle bouncing arrow pointer next to active player's white dice box (Screenshot 8!)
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
    const modeParam = (params.mode as LudoPresetId) || 'duel';
    const seatList = buildSeatsForPreset(modeParam);
    setPreset(modeParam);
    setSeats(seatList);
    recordedWinRef.current = false;
    setGameState(createInitialLudoState(seatList, rules, modeParam));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineMatchId]);

  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('ludo', (mid, incoming) => {
      if (mid !== onlineMatchId) return;
      setGameState(incoming as unknown as LudoGameState);
    });
  }, [arcade, onlineMatchId]);

  useEffect(() => {
    if (!gameState || gameState.phase !== 'gameover' || recordedWinRef.current) return;
    recordedWinRef.current = true;
    const txt = (gameState.winnerText ?? '').toLowerCase();
    if (txt.includes('anup') && !txt.includes('arya')) void recordArcadeMatchWin('ludo', 'anup');
    else if (txt.includes('arya') && !txt.includes('anup')) void recordArcadeMatchWin('ludo', 'arya');
    else if (txt.includes('anup') && txt.includes('arya')) {
      void recordArcadeMatchWin('ludo', 'anup');
      void recordArcadeMatchWin('ludo', 'arya');
    } else void recordArcadeMatchWin('ludo', 'bot');
  }, [gameState]);

  const boardSize = Math.min(Dimensions.get('window').width - 12, 408);

  const selectPreset = (p: LudoPresetId) => {
    setPreset(p);
    setSeats(buildSeatsForPreset(p));
  };

  const cycleSeatController = (idx: number) => {
    setSeats((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const nextCtrl = CONTROLLERS[(CONTROLLERS.indexOf(s.controller) + 1) % CONTROLLERS.length];
        const nextName =
          nextCtrl === 'anup'
            ? 'Anup'
            : nextCtrl === 'arya'
              ? 'Arya'
              : nextCtrl === 'bot'
                ? `Bot ${idx + 1}`
                : 'Off';
        return { ...s, controller: nextCtrl, name: nextName };
      }),
    );
  };

  const toggleSeatTeam = (idx: number) => {
    setSeats((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const nextTeam = s.team === null ? 'A' : s.team === 'A' ? 'B' : null;
        return { ...s, team: nextTeam };
      }),
    );
  };

  const startGame = () => {
    const activeCount = seats.filter((s) => s.controller !== 'off').length;
    if (activeCount < 2) return;
    recordedWinRef.current = false;
    setMenuOpen(false);
    const next = createInitialLudoState(seats, rules, preset);
    setGameState(next);
    if (onlineMatchId) {
      arcade.broadcastGameState('ludo', onlineMatchId, next as unknown as Record<string, unknown>);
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
          const next = applyLudoRoll(prev, value);
          if (onlineMatchId) arcade.broadcastGameState('ludo', onlineMatchId, next as unknown as Record<string, unknown>);
          return next;
        });
      }
    }, 60);
  }, [arcade, onlineMatchId, rolling]);

  const handleTokenPress = useCallback(
    (tokenId: string) => {
      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => undefined);
      }
      setGameState((prev) => {
        if (!prev) return prev;
        const next = applyLudoMove(prev, tokenId);
        if (onlineMatchId) arcade.broadcastGameState('ludo', onlineMatchId, next as unknown as Record<string, unknown>);
        return next;
      });
    },
    [arcade, onlineMatchId],
  );

  // Auto-play Bot turns
  useEffect(() => {
    if (!gameState || gameState.phase === 'gameover' || rolling) return;
    const seat = gameState.seats.find((s) => s.color === gameState.turnColor);
    if (!seat || seat.controller !== 'bot') return;

    const timer = setTimeout(() => {
      const cur = stateRef.current;
      if (!cur || cur.phase === 'gameover') return;
      if (cur.phase === 'roll') {
        handleRoll();
      } else if (cur.phase === 'move') {
        const bestId = chooseBestLudoMove(cur);
        if (bestId) handleTokenPress(bestId);
      }
    }, 520);
    return () => clearTimeout(timer);
  }, [gameState, handleRoll, handleTokenPress, rolling]);

  const movableIds = useMemo(() => {
    if (!gameState || gameState.phase !== 'move' || !gameState.diceValue) return new Set<string>();
    return new Set(getLegalMoves(gameState, gameState.diceValue).map((t) => t.id));
  }, [gameState]);

  // =========================================================================
  // LOBBY (Bright Professional Ludo King Theme!)
  // =========================================================================
  if (!gameState) {
    return (
      <View style={styles.root}>
        <LudoPatternBg />
        <ScrollView
          contentContainerStyle={[
            styles.lobbyContent,
            { paddingTop: Math.max(insets.top, 14) + 6, paddingBottom: Math.max(insets.bottom, 22) + 18 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>CLASSIC ROYAL BOARD</Text>
              <Text style={styles.title}>Ludo King</Text>
            </View>
            <WhiteDice value={6} size={42} />
          </View>

          <GameInviteStatusBar />

          <Text style={styles.sectionLabel}>Match Mode</Text>
          <View style={{ gap: 9 }}>
            {LUDO_PRESETS.map((p) => {
              const selected = p.id === preset;
              return (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => selectPreset(p.id)}
                  style={[styles.presetCard, selected && styles.presetCardActive]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={styles.presetTitle}>{p.title}</Text>
                      <View style={[styles.badge, { backgroundColor: `${p.accent}33` }]}>
                        <Text style={[styles.badgeText, { color: '#FEF08A' }]}>{p.badge}</Text>
                      </View>
                    </View>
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
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 10 }]}>Customize Players &amp; Teams</Text>
          <View style={styles.seatGrid}>
            {seats.map((s, idx) => {
              const pal = BADGE_COLORS[s.color];
              return (
                <View key={s.color} style={[styles.seatCard, { borderColor: s.controller === 'off' ? 'rgba(255,255,255,0.2)' : pal.main }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <PinTokenSvg color={pal.main} darkColor={pal.dark} lightColor={pal.light} size={26} showBaseRing={false} />
                    <Text style={styles.seatColorLabel}>{LUDO_COLORS[s.color].label}</Text>
                  </View>
                  <TouchableOpacity onPress={() => cycleSeatController(idx)} style={styles.seatBtn}>
                    <Text style={styles.seatBtnText}>{s.controller === 'off' ? 'Disabled' : s.name}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => toggleSeatTeam(idx)} style={styles.teamPill}>
                    <Text style={styles.teamPillText}>{s.team ? `Team ${s.team}` : 'Solo'}</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 10 }]}>House Rules</Text>
          <View style={styles.rulesCard}>
            <View style={styles.ruleRow}>
              <Text style={styles.ruleText}>Quick Start (1 token open)</Text>
              <Switch value={rules.quickMode} onValueChange={(v) => setRules((r) => ({ ...r, quickMode: v }))} trackColor={{ true: '#4ADE80' }} />
            </View>
            <View style={styles.ruleRow}>
              <Text style={styles.ruleText}>Triple-6 skips turn</Text>
              <Switch value={rules.tripleSixPenalty} onValueChange={(v) => setRules((r) => ({ ...r, tripleSixPenalty: v }))} trackColor={{ true: '#4ADE80' }} />
            </View>
            <View style={styles.ruleRow}>
              <Text style={styles.ruleText}>Double-token safe blockades</Text>
              <Switch value={rules.safeBlockades} onValueChange={(v) => setRules((r) => ({ ...r, safeBlockades: v }))} trackColor={{ true: '#4ADE80' }} />
            </View>
            <View style={styles.ruleRow}>
              <Text style={styles.ruleText}>Fast 2-token match</Text>
              <Switch value={rules.tokensPerPlayer === 2} onValueChange={(v) => setRules((r) => ({ ...r, tokensPerPlayer: v ? 2 : 4 }))} trackColor={{ true: '#4ADE80' }} />
            </View>
          </View>

          <TouchableOpacity
            onPress={() => {
              const pInfo = LUDO_PRESETS.find((x) => x.id === preset);
              void arcade.sendGameInvite('ludo', preset, `Ludo King · ${pInfo?.title ?? preset}`);
            }}
            activeOpacity={0.86}
            style={styles.startBtnOuter}
          >
            <LinearGradient colors={['#4ADE80', '#16A34A']} style={styles.startBtn}>
              <Ionicons name="paper-plane" size={18} color="#052E16" />
              <Text style={styles.startBtnText}>Invite Partner Online</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity onPress={startGame} activeOpacity={0.86} style={styles.startBtnOuter}>
            <LinearGradient colors={['#FDE047', '#F59E0B']} style={styles.startBtn}>
              <Ionicons name="play" size={20} color="#451A03" />
              <Text style={[styles.startBtnText, { color: '#451A03' }]}>Play Ludo King</Text>
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  // =========================================================================
  // ACTIVE LUDO KING ARENA (Exact Screenshot 8 Layout & White Dice Box!)
  // =========================================================================
  const activeSeat = gameState.seats.find((s) => s.color === gameState.turnColor);
  const isBotTurn = activeSeat?.controller === 'bot';
  const activeColors = gameState.seats.filter((s) => s.controller !== 'off');
  const topSeats = activeColors.filter((s) => s.color === 'green' || s.color === 'yellow');
  const bottomSeats = activeColors.filter((s) => s.color === 'red' || s.color === 'blue');

  const renderPlayerDiceBadge = (seat: LudoSeatConfig) => {
    const isMyTurn = gameState.turnColor === seat.color;
    const pal = BADGE_COLORS[seat.color];
    const showRoll = isMyTurn && gameState.phase === 'roll' && !isBotTurn;
    const diceVal = isMyTurn ? (gameState.diceValue ?? diceFace) : 1;

    return (
      <View key={seat.color} style={styles.badgeWithArrow}>
        <TouchableOpacity
          activeOpacity={0.86}
          disabled={!showRoll || rolling}
          onPress={handleRoll}
          style={[
            styles.playerDiceCard,
            isMyTurn && styles.playerDiceCardActive,
          ]}
        >
          <View style={styles.pinIconWrap}>
            <PinTokenSvg color={pal.main} darkColor={pal.dark} lightColor={pal.light} size={32} showBaseRing={false} />
          </View>
          <View style={styles.creamDiceBox}>
            <WhiteDice
              value={diceVal}
              size={44}
              rolling={isMyTurn && rolling}
              dimmed={!isMyTurn}
            />
          </View>
          <Text style={styles.badgePlayerName} numberOfLines={1}>{seat.name}</Text>
        </TouchableOpacity>

        {/* Animated bouncing yellow arrow pointing at active player's dice box (Screenshot 8!) */}
        {isMyTurn && (
          <Animated.View style={{ transform: [{ translateX: arrowAnim }] }}>
            <Ionicons name="caret-back" size={30} color="#FDE047" />
          </Animated.View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <LudoPatternBg />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 10) + 6, paddingBottom: Math.max(insets.bottom, 12) + 8 },
        ]}
      >
        {/* Top Row: Top corner player dice badges */}
        <View style={styles.sideBadgesRow}>
          {topSeats.length > 0 ? topSeats.map(renderPlayerDiceBadge) : <View style={{ height: 64 }} />}
        </View>

        {/* Subtle status pill when something happens */}
        <View style={styles.statusSlot}>
          {gameState.lastEvent ? (
            <View style={styles.eventPill}>
              <Text style={styles.eventText}>{gameState.lastEvent}</Text>
            </View>
          ) : (
            <Text style={styles.turnHint}>
              {isBotTurn
                ? `${activeSeat?.name} is playing…`
                : gameState.phase === 'move'
                  ? `Tap a glowing ${LUDO_COLORS[gameState.turnColor].label} pin to move!`
                  : `${activeSeat?.name} · Tap the white dice!`}
            </Text>
          )}
        </View>

        {/* Authentic Crisp Ludo Board */}
        <LudoBoardView
          tokens={gameState.tokens}
          movableIds={movableIds}
          size={boardSize}
          onPressToken={handleTokenPress}
        />

        {/* Bottom Row: Bottom corner player dice badges */}
        <View style={styles.sideBadgesRow}>
          {bottomSeats.length > 0 ? bottomSeats.map(renderPlayerDiceBadge) : <View style={{ height: 64 }} />}
        </View>

        {/* Bottom-left Circular Golden Menu Button (exact Screenshot 8!) */}
        <View style={styles.bottomBar}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} activeOpacity={0.85} style={styles.goldMenuBtn}>
            <LinearGradient colors={['#FEF08A', '#F59E0B', '#B45309']} style={styles.goldMenuGrad}>
              <Ionicons name="list" size={24} color="#FFFFFF" />
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            disabled={isBotTurn || gameState.phase !== 'roll' || rolling}
            onPress={handleRoll}
            activeOpacity={0.86}
            style={[styles.quickRollPill, (!isBotTurn && gameState.phase === 'roll') && styles.quickRollPillActive]}
          >
            <WhiteDice value={gameState.diceValue ?? diceFace} size={30} rolling={rolling} />
            <Text style={styles.quickRollText}>
              {rolling ? 'Rolling…' : gameState.phase === 'move' ? `Moved ${gameState.diceValue}` : 'ROLL'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#1E4E8C', '#0F294E']} style={styles.menuCard}>
            <Text style={styles.menuTitle}>Ludo Menu</Text>
            <TouchableOpacity onPress={() => setMenuOpen(false)} style={styles.menuOptGreen}>
              <Text style={styles.menuOptText}>Resume</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={startGame} style={styles.menuOptGold}>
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
          <LinearGradient colors={['#1E4E8C', '#0B1E3B']} style={styles.winCard}>
            <Text style={{ fontSize: 48 }}>🏆</Text>
            <Text style={styles.eyebrow}>VICTORY</Text>
            <Text style={styles.winTitle}>{gameState.winnerText}</Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 10 }}>
              <TouchableOpacity onPress={() => setGameState(null)} style={styles.ghostBtn}>
                <Text style={styles.ghostBtnText}>Setup</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={startGame} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Rematch</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#174A82' },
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
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  sectionLabel: { color: '#FEF08A', fontSize: 11.5, fontWeight: '900', letterSpacing: 0.9, textTransform: 'uppercase' },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderRadius: 16,
    backgroundColor: 'rgba(9, 26, 52, 0.56)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  presetCardActive: { borderColor: '#FDE047', backgroundColor: 'rgba(9, 26, 52, 0.82)' },
  presetTitle: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },
  presetSub: { color: '#DBEAFE', fontSize: 11.5 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  badgeText: { fontSize: 9, fontWeight: '900' },
  seatGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  seatCard: {
    width: '48.2%',
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(9, 26, 52, 0.65)',
    borderWidth: 2,
    gap: 6,
  },
  seatColorLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  seatBtn: { paddingVertical: 6, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center' },
  seatBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  teamPill: { paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center' },
  teamPillText: { color: '#FEF08A', fontSize: 11, fontWeight: '800' },
  rulesCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(9, 26, 52, 0.62)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
    padding: 12,
    gap: 8,
  },
  ruleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ruleText: { color: '#F8FAFC', fontSize: 13, fontWeight: '700' },
  startBtnOuter: { borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: '#FFFFFF' },
  startBtn: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  startBtnText: { color: '#052E16', fontSize: 16, fontWeight: '900' },
  arenaWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  sideBadgesRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
    minHeight: 68,
  },
  badgeWithArrow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  playerDiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E64AD',
    borderRadius: 12,
    borderWidth: 2.5,
    borderColor: '#93C5FD',
    paddingVertical: 5,
    paddingHorizontal: 7,
  },
  playerDiceCardActive: {
    borderColor: '#FDE047',
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 8,
  },
  pinIconWrap: {
    width: 34,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creamDiceBox: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: '#F3D2CE',
    borderWidth: 2,
    borderColor: '#FDE047',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePlayerName: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900', maxWidth: 66 },
  statusSlot: { minHeight: 26, alignItems: 'center', justifyContent: 'center' },
  eventPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(9, 26, 52, 0.78)',
    borderWidth: 1.5,
    borderColor: '#FDE047',
  },
  eventText: { color: '#FEF08A', fontSize: 12, fontWeight: '800' },
  turnHint: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', opacity: 0.92 },
  bottomBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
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
  quickRollPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(9, 26, 52, 0.75)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  quickRollPillActive: { borderColor: '#FDE047', backgroundColor: '#1E4E8C' },
  quickRollText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center', padding: 24 },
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
  primaryBtn: { flex: 1.4, height: 44, borderRadius: 14, backgroundColor: '#22C55E', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#052E16', fontSize: 14.5, fontWeight: '900' },
});
