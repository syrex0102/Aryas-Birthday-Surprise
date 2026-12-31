import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  Animated,
  AppState,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Rect } from 'react-native-svg';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useCarrom } from '@/context/CarromContext';
import { useAdaptivePerformance, useHighRefreshRateForGame } from '@/modules/adaptive-performance';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { GameInviteStatusBar } from '@/components/games/GameInviteStatusBar';
import { GameRoomModal } from '@/components/games/GameRoomModal';
import { MatchPalettePicker } from '@/components/games/MatchPalettePicker';
import {
  applyRoomPaletteIfNewer,
  getMatchPalettePrefsSync,
  saveMatchPalettePrefs,
  useMatchPalette,
} from '@/services/games/gamePaletteStore';
import {
  getReadablePaletteAccent,
  type TunedPuckPaletteId,
} from '@/services/games/gamePuckPalettes';
import {
  attachMatchPalette,
  extractRoomMatchPalette,
} from '@/services/games/gameSyncGuards';
import { recordArcadeMatchWin } from '@/services/games/gameStatsStore';
import {
  isGameSfxMuted,
  loadGameSfxMuted,
  playGameSfx,
  setGameSfxMuted,
} from '@/services/games/gameSfx';
import {
  leaveGameRoom,
  makeIdempotencyKey,
  sendGameRoomActionWithRetry,
  sendGameRoomHeartbeat,
  syncGameRoom,
  updateGameRoomPalette,
  type GameRoomRow,
} from '@/services/games/gameRoomService';
import { SnakesBoardView } from '@/components/snakes/SnakesBoardView';
import { PinTokenSvg, WhiteDice } from '@/components/games/WhiteDice';
import {
  SNAKES_PRESETS,
  applySnakesRoll,
  createInitialSnakesState,
  getSnakesStepPath,
  type SnakesGameState,
  type SnakesPlayer,
  type SnakesPresetId,
} from '@/services/snakes/snakesEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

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

function SnakesScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('snakes');
  const { appForeground, tier } = useAdaptivePerformance();
  const privateSpace = useOptionalPrivateSpace();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: 0 | 1 = params.seat === '1' ? 1 : 0;

  const [preset, setPreset] = useState<SnakesPresetId>('duel');
  const [exactFinish, setExactFinish] = useState(true);
  const [sixToStart, setSixToStart] = useState(false);
  const [gameState, setGameState] = useState<SnakesGameState | null>(null);
  const [displayPlayers, setDisplayPlayers] = useState<SnakesPlayer[] | null>(null);
  const [movingPlayerId, setMovingPlayerId] = useState<string | null>(null);
  const [slideKind, setSlideKind] = useState<'ladder' | 'snake' | null>(null);
  const [rolling, setRolling] = useState(false);
  const [diceFace, setDiceFace] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());

  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [roomSeat, setRoomSeat] = useState<0 | 1>(inviteSeat);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const arrowAnim = useRef(new Animated.Value(0)).current;
  const stateRef = useRef<SnakesGameState | null>(null);
  stateRef.current = gameState;
  const isAnimatingRef = useRef(false);
  const mountedRef = useRef(true);
  const animTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const rollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordedWinRef = useRef(false);
  const lastRemoteSeqRef = useRef(0);
  const activeRoomRef = useRef<GameRoomRow | null>(activeRoom);
  activeRoomRef.current = activeRoom;

  const onlineMatchId = activeRoom?.id ?? inviteMatchId;
  const isOnline = Boolean(onlineMatchId);
  const localSeat: 0 | 1 = activeRoom ? roomSeat : inviteSeat;

  const clearTimers = useCallback(() => {
    animTimersRef.current.forEach((t) => clearTimeout(t));
    animTimersRef.current = [];
    if (rollIntervalRef.current) {
      clearInterval(rollIntervalRef.current);
      rollIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadGameSfxMuted().then(setSfxMuted);
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  useEffect(() => {
    if (!appForeground) {
      arrowAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(arrowAnim, { toValue: 6, duration: 420, useNativeDriver: true }),
        Animated.timing(arrowAnim, { toValue: 0, duration: 420, useNativeDriver: true }),
      ]),
    );
    loop.start();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') loop.start();
      else loop.stop();
    });
    return () => {
      loop.stop();
      sub.remove();
    };
  }, [appForeground, arrowAnim, tier]);

  const boardSize = useMemo(() => {
    const maxByWidth = winW - 14;
    const maxByHeight = winH - insets.top - insets.bottom - 240;
    return Math.max(260, Math.min(maxByWidth, maxByHeight, 440));
  }, [insets.bottom, insets.top, winH, winW]);

  const animateMove = useCallback((basePlayers: SnakesPlayer[], nextState: SnakesGameState, onDone: () => void) => {
    const move = nextState.lastMove;
    if (!move || (move.kind === 'blocked' || move.kind === 'need_six')) {
      onDone();
      return;
    }
    const steps = getSnakesStepPath(move.from, move.landed);
    if (steps.length === 0) {
      onDone();
      return;
    }

    isAnimatingRef.current = true;
    setMovingPlayerId(move.playerId);
    setSlideKind(null);
    const working = basePlayers.map((p) => ({ ...p }));
    setDisplayPlayers(working.map((p) => ({ ...p })));

    const stepMs = 155;
    steps.forEach((sq, idx) => {
      const t = setTimeout(() => {
        if (!mountedRef.current) return;
        const mover = working.find((p) => p.id === move.playerId);
        if (mover) {
          mover.position = sq;
          playGameSfx('token_step', 0.52, 50);
          setDisplayPlayers(working.map((p) => ({ ...p })));
        }
        if (idx === steps.length - 1) {
          if (move.kind === 'ladder' || move.kind === 'snake') {
            setSlideKind(move.kind);
            const slideTimer = setTimeout(() => {
              if (!mountedRef.current) return;
              playGameSfx(move.kind === 'ladder' ? 'ladder' : 'snake', 0.78, 40);
              const m2 = working.find((p) => p.id === move.playerId);
              if (m2) {
                m2.position = move.finalPos;
                setDisplayPlayers(working.map((p) => ({ ...p })));
              }
              const doneTimer = setTimeout(() => {
                if (!mountedRef.current) return;
                isAnimatingRef.current = false;
                setMovingPlayerId(null);
                setSlideKind(null);
                setDisplayPlayers(null);
                onDone();
              }, 340);
              animTimersRef.current.push(doneTimer);
            }, 220);
            animTimersRef.current.push(slideTimer);
          } else {
            if (move.kind === 'win') playGameSfx('victory', 0.9, 20);
            const doneTimer = setTimeout(() => {
              if (!mountedRef.current) return;
              isAnimatingRef.current = false;
              setMovingPlayerId(null);
              setSlideKind(null);
              setDisplayPlayers(null);
              onDone();
            }, 140);
            animTimersRef.current.push(doneTimer);
          }
        }
      }, (idx + 1) * stepMs);
      animTimersRef.current.push(t);
    });
  }, []);

  useEffect(() => {
    if (!inviteMatchId || activeRoom) return;
    const preloaded = arcade.getEnteredRoom(inviteMatchId);
    if (preloaded) {
      const myDev = privateSpace?.identity?.deviceId?.toLowerCase();
      const seat: 0 | 1 = myDev && preloaded.host_device_id.toLowerCase() === myDev ? 0 : inviteSeat;
      handleEnterRoom(preloaded, seat);
      return;
    }
    const id = privateSpace?.identity;
    if (id?.vaultId && id.deviceId) {
      void syncGameRoom({ vaultId: id.vaultId, deviceId: id.deviceId, roomId: inviteMatchId })
        .then((res) => {
          if (mountedRef.current) handleEnterRoom(res.room, res.seat);
        })
        .catch(() => {
          if (!mountedRef.current) return;
          const modeParam = (params.mode as SnakesPresetId) || 'duel';
          setPreset(modeParam);
          recordedWinRef.current = false;
          setGameState(createInitialSnakesState(modeParam, exactFinish, sixToStart));
        });
      return;
    }
    const modeParam = (params.mode as SnakesPresetId) || 'duel';
    setPreset(modeParam);
    recordedWinRef.current = false;
    setGameState(createInitialSnakesState(modeParam, exactFinish, sixToStart));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, inviteMatchId]);

  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('snakes', (mid, incoming) => {
      if (mid !== onlineMatchId) return;
      const incomingSeq = typeof incoming._seq === 'number' ? incoming._seq : 0;
      if (incomingSeq > 0 && incomingSeq <= lastRemoteSeqRef.current) return;
      if (incomingSeq > 0) lastRemoteSeqRef.current = incomingSeq;
      const next = incoming as unknown as SnakesGameState;
      if (next.lastDice) setDiceFace(next.lastDice);
      setGameState(next);
    });
  }, [arcade, onlineMatchId]);

  const resyncOnlineRoom = useCallback(async () => {
    const liveRoom = activeRoomRef.current;
    const id = privateSpace?.identity;
    if (!liveRoom || !id?.vaultId || !id.deviceId) return;
    try {
      const res = await syncGameRoom({ vaultId: id.vaultId, deviceId: id.deviceId, roomId: liveRoom.id });
      if (!mountedRef.current) return;
      setReconnecting(false);
      activeRoomRef.current = res.room;
      setActiveRoom(res.room);
      const roomPal = extractRoomMatchPalette(res.room);
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'snakes' });
      if (Array.isArray(res.room.state_json?.players)) {
        clearTimers();
        isAnimatingRef.current = false;
        setRolling(false);
        setDisplayPlayers(null);
        setMovingPlayerId(null);
        setSlideKind(null);
        lastRemoteSeqRef.current = res.room.seq;
        setGameState(res.room.state_json as unknown as SnakesGameState);
      }
    } catch {
      if (mountedRef.current) setReconnecting(true);
    }
  }, [clearTimers, privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'snakes');
      const liveRoom = activeRoomRef.current;
      arcade.sendPaletteChange({
        type: 'palette_changed',
        paletteId: nextId,
        swapped: nextSwapped,
        roomId: liveRoom?.id,
        rev,
      });
      if (liveRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
        void updateGameRoomPalette({
          vaultId: privateSpace.identity.vaultId,
          deviceId: privateSpace.identity.deviceId,
          roomId: liveRoom.id,
          paletteId: nextId,
          swapped: nextSwapped,
          rev,
        }).catch(() => undefined);
      }
    },
    [arcade, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, setLocalMatchPalette],
  );

  // Heartbeat, palette sync & AppState resume for persisted rooms
  useEffect(() => {
    if (!activeRoom || !privateSpace?.identity?.vaultId || !privateSpace.identity.deviceId) return;
    const vaultId = privateSpace.identity.vaultId;
    const deviceId = privateSpace.identity.deviceId;
    const roomId = activeRoom.id;

    const tick = () => {
      void sendGameRoomHeartbeat({ vaultId, deviceId, roomId })
        .then((res) => {
          if (!mountedRef.current) return;
          setReconnecting(false);
          setOpponentOfflineSec(res.opponentOfflineSec);
          activeRoomRef.current = res.room;
          setActiveRoom(res.room);
          const roomPal = extractRoomMatchPalette(res.room);
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'snakes' });
          if (res.room.seq > lastRemoteSeqRef.current && Array.isArray(res.room.state_json?.players) && !isAnimatingRef.current) {
            lastRemoteSeqRef.current = res.room.seq;
            setGameState(res.room.state_json as unknown as SnakesGameState);
          }
        })
        .catch(() => {
          if (mountedRef.current) setReconnecting(true);
        });
    };
    tick();
    const interval = setInterval(tick, 4500);
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void resyncOnlineRoom();
    });
    return () => {
      clearInterval(interval);
      appSub.remove();
    };
  }, [activeRoom?.id, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, resyncOnlineRoom]);

  // Safety watchdogs: never leave dice rolling or token slide animation permanently locked
  useEffect(() => {
    if (!rolling) return;
    const t = setTimeout(() => {
      if (!mountedRef.current) return;
      if (rollIntervalRef.current) {
        clearInterval(rollIntervalRef.current);
        rollIntervalRef.current = null;
      }
      setRolling(false);
    }, 3500);
    return () => clearTimeout(t);
  }, [rolling]);

  useEffect(() => {
    if (!movingPlayerId) return;
    const t = setTimeout(() => {
      if (!mountedRef.current) return;
      isAnimatingRef.current = false;
      setMovingPlayerId(null);
      setSlideKind(null);
      setDisplayPlayers(null);
    }, 4500);
    return () => clearTimeout(t);
  }, [movingPlayerId]);

  useEffect(() => {
    if (!gameState || gameState.phase !== 'gameover' || !gameState.winner || recordedWinRef.current || !onlineMatchId) return;
    recordedWinRef.current = true;
    const name = gameState.winner.name.toLowerCase();
    void recordArcadeMatchWin('snakes', name.includes('arya') ? 'arya' : 'anup');
  }, [gameState, onlineMatchId]);

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
  };

  const broadcastState = useCallback(
    (next: SnakesGameState, seq?: number) => {
      if (!onlineMatchId) return;
      arcade.broadcastGameState('snakes', onlineMatchId, {
        ...(next as unknown as Record<string, unknown>),
        _seq: seq ?? Date.now(),
      });
    },
    [arcade, onlineMatchId],
  );

  const handleRestart = () => {
    clearTimers();
    isAnimatingRef.current = false;
    recordedWinRef.current = false;
    setMenuOpen(false);
    setActiveRoom(null);
    setDisplayPlayers(null);
    setMovingPlayerId(null);
    setSlideKind(null);
    const next = createInitialSnakesState(preset, exactFinish, sixToStart);
    setGameState(next);
    if (onlineMatchId) broadcastState(next);
  };

  const handleEnterRoom = useCallback((room: GameRoomRow, seat: 0 | 1) => {
    setRoomModalOpen(false);
    activeRoomRef.current = room;
    setActiveRoom(room);
    setRoomSeat(seat);
    recordedWinRef.current = false;
    lastRemoteSeqRef.current = room.seq;
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'snakes' });
    const rs = room.state_json as unknown as SnakesGameState;
    if (rs && Array.isArray(rs.players) && rs.players.length > 0) {
      setGameState(rs);
    } else {
      setGameState(createInitialSnakesState((room.mode as SnakesPresetId) || 'duel', exactFinish, sixToStart));
    }
  }, [exactFinish, sixToStart]);

  const handleExitMatch = () => {
    clearTimers();
    isAnimatingRef.current = false;
    setMenuOpen(false);
    if (activeRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
      void leaveGameRoom({
        vaultId: privateSpace.identity.vaultId,
        deviceId: privateSpace.identity.deviceId,
        roomId: activeRoom.id,
      }).catch(() => undefined);
    }
    setActiveRoom(null);
    setGameState(null);
  };

  const handleRoll = useCallback(async () => {
    const cur = stateRef.current;
    if (!cur || cur.phase !== 'roll' || rolling || isAnimatingRef.current) return;
    if (isOnline && cur.turnIndex !== localSeat) return;

    setRolling(true);
    playGameSfx('dice_roll', 0.72, 120);
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    }

    let serverRoll: number | null = null;
    const rollRoom = activeRoomRef.current;
    if (rollRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
      try {
        const res = await sendGameRoomActionWithRetry({
          vaultId: privateSpace.identity.vaultId,
          deviceId: privateSpace.identity.deviceId,
          roomId: rollRoom.id,
          actionType: 'roll',
          expectedSeq: rollRoom.seq,
          idempotencyKey: makeIdempotencyKey('snakes-roll'),
          payload: {},
        });
        activeRoomRef.current = res.room;
        setActiveRoom(res.room);
        lastRemoteSeqRef.current = res.room.seq;
        if (res.conflict) {
          setRolling(false);
          if (Array.isArray(res.room.state_json?.players)) {
            setGameState(res.room.state_json as unknown as SnakesGameState);
          }
          return;
        }
        if (typeof res.action?.diceValue === 'number') serverRoll = res.action.diceValue;
      } catch {
        setReconnecting(true);
      }
    }

    let ticks = 0;
    if (rollIntervalRef.current) clearInterval(rollIntervalRef.current);
    rollIntervalRef.current = setInterval(() => {
      ticks += 1;
      setDiceFace(Math.floor(Math.random() * 6) + 1);
      if (ticks >= 8) {
        if (rollIntervalRef.current) {
          clearInterval(rollIntervalRef.current);
          rollIntervalRef.current = null;
        }
        const value = serverRoll ?? Math.floor(Math.random() * 6) + 1;
        setDiceFace(value);
        setRolling(false);
        const latest = stateRef.current;
        if (!latest || latest.phase !== 'roll') return;
        const next = applySnakesRoll(latest, value);
        animateMove(latest.players, next, () => {
          setGameState(next);
          const moveRoom = activeRoomRef.current;
          if (moveRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
            void sendGameRoomActionWithRetry({
              vaultId: privateSpace.identity.vaultId,
              deviceId: privateSpace.identity.deviceId,
              roomId: moveRoom.id,
              actionType: 'move',
              expectedSeq: moveRoom.seq,
              idempotencyKey: makeIdempotencyKey('snakes-move'),
              payload: {
                nextState: attachMatchPalette(next as unknown as Record<string, unknown>, getMatchPalettePrefsSync('snakes')),
                nextTurnSeat: next.turnIndex === 1 ? 1 : 0,
                finished: next.phase === 'gameover',
                winnerSeat: next.phase === 'gameover' ? (next.winner?.id === 'p1' ? 1 : 0) : null,
                winnerLabel: next.winner?.name ?? null,
              },
            })
              .then((res) => {
                if (!mountedRef.current) return;
                activeRoomRef.current = res.room;
                setActiveRoom(res.room);
                lastRemoteSeqRef.current = res.room.seq;
                broadcastState(next, res.room.seq);
              })
              .catch(() => broadcastState(next));
          } else if (onlineMatchId) {
            broadcastState(next);
          }
        });
      }
    }, 62);
  }, [activeRoom, animateMove, broadcastState, isOnline, localSeat, onlineMatchId, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, rolling]);

  useEffect(() => {
    if (!gameState || gameState.phase !== 'roll' || rolling || isAnimatingRef.current || isOnline) return;
    const player = gameState.players[gameState.turnIndex];
    if (!player || player.controller !== 'bot') return;
    const t = setTimeout(() => void handleRoll(), 620);
    return () => clearTimeout(t);
  }, [gameState, handleRoll, isOnline, rolling]);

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
            <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))} style={styles.iconBtn}>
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

          <View style={styles.ruleCard}>
            <Text style={styles.ruleText}>Require a 6 to enter board</Text>
            <Switch value={sixToStart} onValueChange={setSixToStart} trackColor={{ true: '#4ADE80' }} />
          </View>

          <TouchableOpacity onPress={() => setRoomModalOpen(true)} activeOpacity={0.86} style={styles.startBtnOuter}>
            <LinearGradient colors={['#38BDF8', '#0284C7']} style={styles.startBtn}>
              <Ionicons name="key" size={18} color="#082F49" />
              <Text style={[styles.startBtnText, { color: '#082F49' }]}>Online Room / Join Code</Text>
            </LinearGradient>
          </TouchableOpacity>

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
              <Text style={[styles.startBtnText, { color: '#451A03' }]}>Play Now</Text>
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="snakes"
          mode={preset}
          gameLabel="Snakes & Ladders"
          rules={{ exactFinish, sixToStart }}
          initialState={createInitialSnakesState(preset, exactFinish, sixToStart) as unknown as Record<string, unknown>}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // =========================================================================
  // ACTIVE ARENA
  // =========================================================================
  const activePlayer = gameState.players[gameState.turnIndex];
  const isTwoPlayerMode = gameState.players.length === 2;
  const isBotTurn = !isOnline && activePlayer.controller === 'bot';
  const isRemoteTurn = Boolean(isOnline && gameState.turnIndex !== localSeat);
  const canRoll = gameState.phase === 'roll' && !isBotTurn && !isRemoteTurn && !rolling && !isAnimatingRef.current;

  return (
    <View style={styles.root}>
      <SnakesPatternBg />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 8) + 4, paddingBottom: Math.max(insets.bottom, 10) + 6 },
        ]}
      >
        {isOnline && (
          <View style={styles.onlineStrip}>
            <View style={[styles.onlineDot, { backgroundColor: reconnecting ? '#FACC15' : '#4ADE80' }]} />
            <Text style={styles.onlineStripText}>
              {reconnecting
                ? 'Reconnecting…'
                : activeRoom
                  ? `Room ${activeRoom.room_code}${opponentOfflineSec !== null && opponentOfflineSec > 12 ? ` · Opponent offline ${opponentOfflineSec}s` : ' · Live'}`
                  : 'Online 1v1 Live'}
            </Text>
          </View>
        )}

        <View style={styles.scoreRow}>
          {gameState.players.map((p, idx) => {
            const active = idx === gameState.turnIndex;
            const livePos = (displayPlayers ?? gameState.players).find((x) => x.id === p.id)?.position ?? p.position;
            const paletteCoin = isTwoPlayerMode ? (idx === 0 ? matchPalette.p1Color : matchPalette.p2Color) : null;
            const tokenColor = paletteCoin ? getReadablePaletteAccent(paletteCoin, 'dark') : p.color;
            const tokenAccent = paletteCoin ? paletteCoin.highlight : p.accent;
            return (
              <View
                key={p.id}
                style={[
                  styles.miniScore,
                  active && [styles.miniScoreActive, paletteCoin && { borderColor: tokenColor }],
                ]}
              >
                <PinTokenSvg color={tokenColor} darkColor="#0F172A" lightColor={tokenAccent} size={24} showBaseRing={false} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.miniName} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.miniPos}>{livePos === 0 ? 'Start (6)' : `Sq ${livePos}`}</Text>
                </View>
              </View>
            );
          })}
        </View>

        <View style={styles.statusSlot}>
          {gameState.lastEvent ? (
            <View style={styles.eventPill}>
              <Text style={styles.eventText}>{gameState.lastEvent}</Text>
            </View>
          ) : (
            <Text style={styles.turnHint}>Roll 6 for bonus turn · Reach 100 first!</Text>
          )}
        </View>

        <SnakesBoardView
          players={displayPlayers ?? gameState.players}
          movingPlayerId={movingPlayerId}
          slideKind={slideKind}
          colorOverrides={
            isTwoPlayerMode && gameState.players.length === 2
              ? {
                  [gameState.players[0].id]: {
                    main: getReadablePaletteAccent(matchPalette.p1Color, 'dark'),
                    accent: matchPalette.p1Color.highlight,
                  },
                  [gameState.players[1].id]: {
                    main: getReadablePaletteAccent(matchPalette.p2Color, 'dark'),
                    accent: matchPalette.p2Color.highlight,
                  },
                }
              : undefined
          }
          size={boardSize}
        />

        <View style={styles.bottomBar}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity onPress={() => setMenuOpen(true)} activeOpacity={0.85} style={styles.goldMenuBtn}>
              <LinearGradient colors={['#FEF08A', '#F59E0B', '#B45309']} style={styles.goldMenuGrad}>
                <Ionicons name="list" size={22} color="#FFFFFF" />
              </LinearGradient>
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleMute} activeOpacity={0.85} style={styles.soundBtn}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#FEF08A" />
            </TouchableOpacity>
          </View>

          <View style={styles.diceBadgeRow}>
            <TouchableOpacity
              disabled={!canRoll}
              onPress={() => void handleRoll()}
              activeOpacity={0.86}
              style={[styles.diceCard, canRoll && styles.diceCardActive]}
            >
              <PinTokenSvg
                color={
                  isTwoPlayerMode
                    ? getReadablePaletteAccent(gameState.turnIndex === 0 ? matchPalette.p1Color : matchPalette.p2Color, 'dark')
                    : activePlayer.color
                }
                darkColor="#0F172A"
                lightColor={
                  isTwoPlayerMode
                    ? (gameState.turnIndex === 0 ? matchPalette.p1Color : matchPalette.p2Color).highlight
                    : activePlayer.accent
                }
                size={32}
                showBaseRing={false}
              />
              <View style={styles.creamDiceBox}>
                <WhiteDice
                  value={gameState.lastDice ?? diceFace}
                  size={44}
                  rolling={rolling}
                  dimmed={!canRoll}
                />
              </View>
              <View style={{ minWidth: 84 }}>
                <Text style={styles.dicePlayerName} numberOfLines={1}>{activePlayer.name}</Text>
                <Text style={styles.diceSub}>
                  {rolling ? 'Rolling…' : isAnimatingRef.current ? 'Moving…' : isBotTurn ? 'Bot turn…' : isRemoteTurn ? 'Opponent…' : 'Tap to Roll'}
                </Text>
              </View>
            </TouchableOpacity>
            {canRoll && (
              <Animated.View style={{ transform: [{ translateX: arrowAnim }] }}>
                <Ionicons name="caret-back" size={26} color="#FDE047" />
              </Animated.View>
            )}
          </View>
        </View>
      </View>

      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#14532D', '#052E16']} style={[styles.menuCard, { maxWidth: 348 }]}>
            <Text style={styles.menuTitle}>Snakes Menu</Text>
            <MatchPalettePicker
              compact
              gameType="snakes"
              paletteId={matchPaletteId}
              swapped={matchPaletteSwapped}
              p1Label="P1"
              p2Label="P2"
              onSelectPalette={handleSelectPalette}
            />
            {isOnline && activeRoom && (
              <TouchableOpacity
                onPress={() => {
                  setMenuOpen(false);
                  void resyncOnlineRoom();
                }}
                style={[styles.menuOptGold, { backgroundColor: '#0284C7' }]}
              >
                <Text style={styles.menuOptText}>Resync Match</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => setMenuOpen(false)} style={styles.menuOptGreen}>
              <Text style={styles.menuOptText}>Resume</Text>
            </TouchableOpacity>
            {!isOnline && (
              <TouchableOpacity onPress={handleRestart} style={styles.menuOptGold}>
                <Text style={[styles.menuOptText, { color: '#451A03' }]}>Restart Match</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={handleExitMatch} style={styles.menuOptRed}>
              <Text style={styles.menuOptText}>Back to Lobby</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>

      <Modal visible={gameState.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#14532D', '#052E16']} style={styles.winCard}>
            <Ionicons name="trophy" size={56} color="#FACC15" />
            <Text style={styles.eyebrow}>RACE COMPLETE</Text>
            <Text style={styles.winTitle}>{gameState.winner?.name} Reached 100!</Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 10 }}>
              <TouchableOpacity onPress={handleExitMatch} style={styles.ghostBtn}>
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

export default function SnakesScreen() {
  return (
    <PrivateContentGate sectionLabel="Snakes & Ladders">
      <SnakesScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0A3320' },
  lobbyContent: { paddingHorizontal: 18, gap: 11 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 2 },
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
    padding: 13,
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
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(5, 46, 22, 0.62)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  ruleText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  startBtnOuter: { borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: '#FFFFFF' },
  startBtn: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  startBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  onlineStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(5, 46, 22, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  onlineDot: { width: 7, height: 7, borderRadius: 3.5 },
  onlineStripText: { color: '#DCFCE7', fontSize: 10.5, fontWeight: '800' },
  scoreRow: { width: '100%', flexDirection: 'row', gap: 6, paddingHorizontal: 2 },
  miniScore: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(5, 46, 22, 0.72)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  miniScoreActive: { borderColor: '#FDE047', backgroundColor: '#166534' },
  miniName: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  miniPos: { color: '#FDE047', fontSize: 10.5, fontWeight: '800' },
  statusSlot: { minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  eventPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(5, 46, 22, 0.88)',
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
    paddingHorizontal: 6,
  },
  goldMenuBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2.5,
    borderColor: '#FEF9C3',
    overflow: 'hidden',
    elevation: 8,
  },
  goldMenuGrad: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  soundBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(5, 46, 22, 0.74)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  diceBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  diceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#166534',
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: '#86EFAC',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  diceCardActive: { borderColor: '#FDE047', elevation: 8 },
  creamDiceBox: {
    width: 52,
    height: 52,
    borderRadius: 11,
    backgroundColor: '#FDE8E8',
    borderWidth: 2,
    borderColor: '#FDE047',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dicePlayerName: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  diceSub: { color: '#FEF08A', fontSize: 11, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  menuCard: { width: '100%', maxWidth: 300, borderRadius: 22, padding: 20, gap: 10, borderWidth: 2, borderColor: '#FDE047' },
  menuTitle: { color: '#FEF08A', fontSize: 22, fontWeight: '900', textAlign: 'center', marginBottom: 4 },
  menuOptGreen: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#16A34A', alignItems: 'center' },
  menuOptGold: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#FACC15', alignItems: 'center' },
  menuOptRed: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#DC2626', alignItems: 'center' },
  menuOptText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  winCard: { width: '100%', maxWidth: 330, borderRadius: 26, padding: 26, alignItems: 'center', gap: 8, borderWidth: 2, borderColor: '#FDE047' },
  winTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  ghostBtn: { flex: 1, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  ghostBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  primaryBtn: { flex: 1.4, height: 44, borderRadius: 14, backgroundColor: '#4ADE80', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#052E16', fontSize: 14.5, fontWeight: '900' },
});
