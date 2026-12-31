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
import { LUDO_CLASSIC_HEX, LudoBoardView } from '@/components/ludo/LudoBoardView';
import { PinTokenSvg, WhiteDice } from '@/components/games/WhiteDice';
import {
  DEFAULT_LUDO_RULES,
  LUDO_COLORS,
  LUDO_HOME_STEP,
  LUDO_PRESETS,
  applyLudoMoveWithEvents,
  applyLudoRoll,
  buildSeatsForPreset,
  chooseBestLudoMove,
  createInitialLudoState,
  getLegalMoves,
  getTokenProgressCoords,
  type LudoAiDifficulty,
  type LudoColor,
  type LudoGameState,
  type LudoMoveEvents,
  type LudoPresetId,
  type LudoRules,
  type LudoSeatConfig,
  type LudoSeatController,
  type LudoToken,
} from '@/services/ludo/ludoEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const CONTROLLERS: LudoSeatController[] = ['anup', 'arya', 'bot', 'off'];
const DIFFICULTIES: LudoAiDifficulty[] = ['easy', 'medium', 'hard'];

const LudoPatternBg = React.memo(function LudoPatternBg() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#164E8A', '#236BAE', '#123F72']} style={StyleSheet.absoluteFill} />
      <Svg width="100%" height="100%" viewBox="0 0 400 840" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        {[0, 1, 2, 3, 4].map((row) =>
          [0, 1, 2].map((col) => {
            const x = col * 150 - 30 + (row % 2) * 55;
            const y = row * 185 - 20;
            return (
              <G key={`${row}-${col}`} transform={`rotate(-18 ${x + 55} ${y + 55})`} opacity={0.12}>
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

function LudoScreenContent() {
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
  } = useMatchPalette('ludo');
  const { appForeground, tier } = useAdaptivePerformance();
  const privateSpace = useOptionalPrivateSpace();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: 0 | 1 = params.seat === '1' ? 1 : 0;

  const [preset, setPreset] = useState<LudoPresetId>('duel');
  const [aiDifficulty, setAiDifficulty] = useState<LudoAiDifficulty>('medium');
  const [seats, setSeats] = useState<LudoSeatConfig[]>(() => buildSeatsForPreset('duel'));
  const [rules, setRules] = useState<LudoRules>(DEFAULT_LUDO_RULES);
  const [gameState, setGameState] = useState<LudoGameState | null>(null);
  const [displayTokens, setDisplayTokens] = useState<LudoToken[] | null>(null);
  const [hoppingTokenId, setHoppingTokenId] = useState<string | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [fxEvent, setFxEvent] = useState<{
    key: number;
    kind: 'capture' | 'safe' | 'home';
    row: number;
    col: number;
    color: LudoColor;
  } | null>(null);
  const [rolling, setRolling] = useState(false);
  const [diceFace, setDiceFace] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());

  // Persisted room multiplayer state
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [roomSeat, setRoomSeat] = useState<0 | 1>(inviteSeat);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const arrowAnim = useRef(new Animated.Value(0)).current;
  const stateRef = useRef<LudoGameState | null>(null);
  stateRef.current = gameState;
  const isAnimatingRef = useRef(false);
  const mountedRef = useRef(true);
  const animTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const rollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordedWinRef = useRef(false);
  const lastRemoteSeqRef = useRef(0);
  const fxCounterRef = useRef(0);
  const activeRoomRef = useRef<GameRoomRow | null>(activeRoom);
  activeRoomRef.current = activeRoom;

  const onlineMatchId = activeRoom?.id ?? inviteMatchId;
  const isOnline = Boolean(onlineMatchId);
  const myOnlineSeat: 0 | 1 = activeRoom ? roomSeat : inviteSeat;
  const myOnlineColor: LudoColor | null = useMemo(() => {
    if (!isOnline || !gameState) return null;
    const active = gameState.seats.filter((s) => s.controller !== 'off');
    return active[myOnlineSeat]?.color ?? (myOnlineSeat === 0 ? 'red' : 'yellow');
  }, [gameState, isOnline, myOnlineSeat]);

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

  // Keep arrow bounce running smoothly whenever foregrounded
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

  // Responsive board sizing so board stays big & crisp on every portrait phone
  const boardSize = useMemo(() => {
    const maxByWidth = winW - 14;
    const maxByHeight = winH - insets.top - insets.bottom - 265;
    return Math.max(260, Math.min(maxByWidth, maxByHeight, 440));
  }, [insets.bottom, insets.top, winH, winW]);

  const triggerFx = useCallback((kind: 'capture' | 'safe' | 'home', row: number, col: number, color: LudoColor) => {
    fxCounterRef.current += 1;
    setFxEvent({ key: fxCounterRef.current, kind, row, col, color });
  }, []);

  /**
   * Step-by-step cell animation that visually hops one tile at a time
   * without mutating authoritative game state until animation finishes.
   */
  const playMoveAnimation = useCallback(
    (baseTokens: LudoToken[], events: LudoMoveEvents, onComplete: () => void) => {
      isAnimatingRef.current = true;
      setSelectedTokenId(events.movedTokenId);
      setHoppingTokenId(events.movedTokenId);
      const working = baseTokens.map((t) => ({ ...t }));
      setDisplayTokens(working.map((t) => ({ ...t })));

      const stepMs = 135;
      const steps = events.progressSteps;

      const finish = () => {
        if (!mountedRef.current) return;
        const moverAfter = events.nextState.tokens.find((t) => t.id === events.movedTokenId);
        if (moverAfter) {
          const [r, c] = getTokenProgressCoords(moverAfter.color, moverAfter.progress, moverAfter.slotIndex);
          if (events.capturedTokenIds.length > 0) {
            playGameSfx('capture', 0.85, 40);
            triggerFx('capture', r, c, events.moverColor);
            if (Platform.OS !== 'web') {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
            }
          } else if (events.reachedHome) {
            playGameSfx('victory', 0.72, 40);
            triggerFx('home', r, c, events.moverColor);
          } else if (events.enteredSafeZone) {
            triggerFx('safe', r, c, events.moverColor);
          }
        }
        if (events.nextState.phase === 'gameover') {
          playGameSfx('victory', 0.9, 20);
        }

        const settleDelay = events.capturedTokenIds.length > 0 ? 280 : events.reachedHome ? 260 : 90;
        const endTimer = setTimeout(() => {
          if (!mountedRef.current) return;
          isAnimatingRef.current = false;
          setHoppingTokenId(null);
          setSelectedTokenId(null);
          setDisplayTokens(null);
          onComplete();
        }, settleDelay);
        animTimersRef.current.push(endTimer);
      };

      if (steps.length === 0) {
        finish();
        return;
      }

      steps.forEach((prog, idx) => {
        const timer = setTimeout(() => {
          if (!mountedRef.current) return;
          const t = working.find((x) => x.id === events.movedTokenId);
          if (t) {
            t.progress = prog;
            playGameSfx('token_step', 0.55, 50);
            setDisplayTokens(working.map((x) => ({ ...x })));
          }
          if (idx === steps.length - 1) {
            finish();
          }
        }, (idx + 1) * stepMs);
        animTimersRef.current.push(timer);
      });
    },
    [triggerFx],
  );

  // Enter match from invite link -> hydrate authoritative room row so both players share room/state/palette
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
          const modeParam = (params.mode as LudoPresetId) || 'duel';
          const seatList = buildSeatsForPreset(modeParam);
          setPreset(modeParam);
          setSeats(seatList);
          recordedWinRef.current = false;
          setGameState(createInitialLudoState(seatList, rules, modeParam));
        });
      return;
    }
    const modeParam = (params.mode as LudoPresetId) || 'duel';
    const seatList = buildSeatsForPreset(modeParam);
    setPreset(modeParam);
    setSeats(seatList);
    recordedWinRef.current = false;
    setGameState(createInitialLudoState(seatList, rules, modeParam));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, inviteMatchId]);

  // Listen to live E2EE realtime updates (both invite & room modes)
  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('ludo', (mid, incoming) => {
      if (mid !== onlineMatchId) return;
      const incomingSeq = typeof incoming._seq === 'number' ? incoming._seq : 0;
      if (incomingSeq > 0 && incomingSeq <= lastRemoteSeqRef.current) return;
      if (incomingSeq > 0) lastRemoteSeqRef.current = incomingSeq;
      const next = incoming as unknown as LudoGameState;
      if (next.diceValue) setDiceFace(next.diceValue);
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
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'ludo' });
      if (res.room.state_json?.tokens) {
        clearTimers();
        isAnimatingRef.current = false;
        setRolling(false);
        setDisplayTokens(null);
        setHoppingTokenId(null);
        setSelectedTokenId(null);
        lastRemoteSeqRef.current = res.room.seq;
        setGameState(res.room.state_json as unknown as LudoGameState);
      }
    } catch {
      if (mountedRef.current) setReconnecting(true);
    }
  }, [clearTimers, privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'ludo');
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

  // Heartbeat, palette sync, AppState resume & reconnection polling when inside a server-persisted room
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
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'ludo' });
          if (res.room.seq > lastRemoteSeqRef.current && res.room.state_json?.tokens && !isAnimatingRef.current) {
            lastRemoteSeqRef.current = res.room.seq;
            setGameState(res.room.state_json as unknown as LudoGameState);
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

  // Safety watchdog: never leave dice stuck on `Rolling…`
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

  // Safety watchdog: never leave token hop animation locked
  useEffect(() => {
    if (!hoppingTokenId) return;
    const t = setTimeout(() => {
      if (!mountedRef.current) return;
      isAnimatingRef.current = false;
      setHoppingTokenId(null);
      setDisplayTokens(null);
    }, 4000);
    return () => clearTimeout(t);
  }, [hoppingTokenId]);

  // Record head-to-head win stats once (online partner matches only)
  useEffect(() => {
    if (!gameState || gameState.phase !== 'gameover' || recordedWinRef.current || !onlineMatchId) return;
    recordedWinRef.current = true;
    const txt = (gameState.winnerText ?? '').toLowerCase();
    if (txt.includes('anup') && !txt.includes('arya')) void recordArcadeMatchWin('ludo', 'anup');
    else if (txt.includes('arya') && !txt.includes('anup')) void recordArcadeMatchWin('ludo', 'arya');
    else void recordArcadeMatchWin('ludo', 'draw');
  }, [gameState, onlineMatchId]);

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
  };

  const selectPreset = (p: LudoPresetId) => {
    playGameSfx('ui_tap', 0.45, 40);
    setPreset(p);
    setSeats(buildSeatsForPreset(p));
  };

  const cycleSeatController = (idx: number) => {
    setSeats((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const nextCtrl = CONTROLLERS[(CONTROLLERS.indexOf(s.controller) + 1) % CONTROLLERS.length];
        const nextName =
          nextCtrl === 'anup' ? 'Anup' : nextCtrl === 'arya' ? 'Arya' : nextCtrl === 'bot' ? `Bot ${idx + 1}` : 'Off';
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

  const broadcastState = useCallback(
    (next: LudoGameState, seq?: number) => {
      if (!onlineMatchId) return;
      const payload = { ...(next as unknown as Record<string, unknown>), _seq: seq ?? Date.now() };
      arcade.broadcastGameState('ludo', onlineMatchId, payload);
    },
    [arcade, onlineMatchId],
  );

  const startGame = () => {
    const activeCount = seats.filter((s) => s.controller !== 'off').length;
    if (activeCount < 2) return;
    clearTimers();
    isAnimatingRef.current = false;
    recordedWinRef.current = false;
    setMenuOpen(false);
    setActiveRoom(null);
    setDisplayTokens(null);
    setHoppingTokenId(null);
    setSelectedTokenId(null);
    const next = createInitialLudoState(seats, rules, preset);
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
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'ludo' });
    const roomState = room.state_json as unknown as LudoGameState;
    if (roomState && Array.isArray(roomState.tokens) && roomState.tokens.length > 0) {
      setGameState(roomState);
    } else {
      const modeParam = (room.mode as LudoPresetId) || 'duel';
      const initial = createInitialLudoState(buildSeatsForPreset(modeParam), rules, modeParam);
      setGameState(initial);
    }
  }, [rules]);

  const handleRoll = useCallback(async () => {
    const cur = stateRef.current;
    if (!cur || cur.phase !== 'roll' || rolling || isAnimatingRef.current) return;
    if (isOnline && myOnlineColor && cur.turnColor !== myOnlineColor) return;

    setRolling(true);
    playGameSfx('dice_roll', 0.72, 120);
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    }

    // Request server-authoritative CSPRNG dice value when in a persisted room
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
          idempotencyKey: makeIdempotencyKey('ludo-roll'),
          payload: {},
        });
        activeRoomRef.current = res.room;
        setActiveRoom(res.room);
        lastRemoteSeqRef.current = res.room.seq;
        if (res.conflict) {
          setRolling(false);
          if (res.room.state_json?.tokens) {
            setGameState(res.room.state_json as unknown as LudoGameState);
          }
          return;
        }
        if (typeof res.action?.diceValue === 'number') {
          serverRoll = res.action.diceValue;
        }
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
        const finalDice = serverRoll ?? Math.floor(Math.random() * 6) + 1;
        setDiceFace(finalDice);
        setRolling(false);
        const prev = stateRef.current;
        if (!prev || prev.phase !== 'roll') return;
        const next = applyLudoRoll(prev, finalDice);
        stateRef.current = next;
        setGameState(next);
        const liveRoom = activeRoomRef.current;
        if (onlineMatchId) broadcastState(next, liveRoom?.seq);
        if (
          next.phase === 'roll' &&
          liveRoom &&
          privateSpace?.identity?.vaultId &&
          privateSpace.identity.deviceId
        ) {
          const activeList = next.seats.filter((s) => s.controller !== 'off');
          const nextSeatIdx = Math.max(
            0,
            activeList.findIndex((s) => s.color === next.turnColor),
          ) as 0 | 1;
          void sendGameRoomActionWithRetry({
            vaultId: privateSpace.identity.vaultId,
            deviceId: privateSpace.identity.deviceId,
            roomId: liveRoom.id,
            actionType: 'move',
            expectedSeq: liveRoom.seq,
            idempotencyKey: makeIdempotencyKey('ludo-skip'),
            payload: {
              nextState: attachMatchPalette(next as unknown as Record<string, unknown>, getMatchPalettePrefsSync('ludo')),
              nextTurnSeat: nextSeatIdx === 1 ? 1 : 0,
              finished: false,
            },
          })
            .then((skipRes) => {
              if (!mountedRef.current) return;
              activeRoomRef.current = skipRes.room;
              setActiveRoom(skipRes.room);
              lastRemoteSeqRef.current = skipRes.room.seq;
              broadcastState(next, skipRes.room.seq);
            })
            .catch(() => undefined);
        }
      }
    }, 62);
  }, [broadcastState, isOnline, myOnlineColor, onlineMatchId, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, rolling]);

  const handleTokenPress = useCallback(
    (tokenId: string) => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'move' || rolling || isAnimatingRef.current) return;
      if (isOnline && myOnlineColor && cur.turnColor !== myOnlineColor) return;

      const events = applyLudoMoveWithEvents(cur, tokenId);
      if (!events) return;

      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => undefined);
      }

      playMoveAnimation(cur.tokens, events, () => {
        setGameState(events.nextState);
        const moveRoom = activeRoomRef.current;
        if (moveRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
          const activeList = events.nextState.seats.filter((s) => s.controller !== 'off');
          const nextSeatIdx = Math.max(0, activeList.findIndex((s) => s.color === events.nextState.turnColor)) as 0 | 1;
          const winnerColor = events.nextState.finishOrder[0];
          const winnerIdx =
            events.nextState.phase === 'gameover'
              ? events.nextState.winningTeam
                ? activeList.findIndex((s) => s.team === events.nextState.winningTeam)
                : winnerColor
                  ? activeList.findIndex((s) => s.color === winnerColor)
                  : -1
              : -1;
          const winnerSeat = winnerIdx === 0 || winnerIdx === 1 ? winnerIdx : undefined;
          void sendGameRoomActionWithRetry({
            vaultId: privateSpace.identity.vaultId,
            deviceId: privateSpace.identity.deviceId,
            roomId: moveRoom.id,
            actionType: 'move',
            expectedSeq: moveRoom.seq,
            idempotencyKey: makeIdempotencyKey('ludo-move'),
            payload: {
              tokenId,
              nextState: attachMatchPalette(events.nextState as unknown as Record<string, unknown>, getMatchPalettePrefsSync('ludo')),
              nextTurnSeat: nextSeatIdx === 1 ? 1 : 0,
              finished: events.nextState.phase === 'gameover',
              winnerSeat,
              winnerLabel: events.winnerText,
            },
          })
            .then((res) => {
              if (!mountedRef.current) return;
              activeRoomRef.current = res.room;
              setActiveRoom(res.room);
              lastRemoteSeqRef.current = res.room.seq;
              broadcastState(events.nextState, res.room.seq);
            })
            .catch(() => {
              broadcastState(events.nextState);
            });
        } else if (onlineMatchId) {
          broadcastState(events.nextState);
        }
      });
    },
    [activeRoom, broadcastState, isOnline, myOnlineColor, onlineMatchId, playMoveAnimation, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, rolling],
  );

  // Auto-play Bot turns cleanly (strictly checks not animating & not rolling)
  useEffect(() => {
    if (!gameState || gameState.phase === 'gameover' || rolling || isAnimatingRef.current) return;
    if (isOnline) return;
    const seat = gameState.seats.find((s) => s.color === gameState.turnColor);
    if (!seat || seat.controller !== 'bot') return;

    const timer = setTimeout(() => {
      const cur = stateRef.current;
      if (!cur || cur.phase === 'gameover' || isAnimatingRef.current) return;
      if (cur.phase === 'roll') {
        void handleRoll();
      } else if (cur.phase === 'move') {
        const bestId = chooseBestLudoMove(cur, aiDifficulty);
        if (bestId) handleTokenPress(bestId);
      }
    }, 540);
    return () => clearTimeout(timer);
  }, [aiDifficulty, gameState, handleRoll, handleTokenPress, isOnline, rolling]);

  const movableIds = useMemo(() => {
    if (!gameState || gameState.phase !== 'move' || !gameState.diceValue || isAnimatingRef.current) {
      return new Set<string>();
    }
    const activeSeat = gameState.seats.find((s) => s.color === gameState.turnColor);
    if (activeSeat?.controller === 'bot' && !isOnline) return new Set<string>();
    if (isOnline && myOnlineColor && gameState.turnColor !== myOnlineColor) return new Set<string>();
    return new Set(getLegalMoves(gameState, gameState.diceValue).map((t) => t.id));
  }, [gameState, isOnline, myOnlineColor]);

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

  // =========================================================================
  // LOBBY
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
            <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>CLASSIC ROYAL BOARD</Text>
              <Text style={styles.title}>Ludo</Text>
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

          <Text style={[styles.sectionLabel, { marginTop: 6 }]}>Bot Difficulty</Text>
          <View style={styles.diffRow}>
            {DIFFICULTIES.map((d) => (
              <TouchableOpacity
                key={d}
                onPress={() => setAiDifficulty(d)}
                style={[styles.diffPill, aiDifficulty === d && styles.diffPillActive]}
              >
                <Text style={[styles.diffText, aiDifficulty === d && styles.diffTextActive]}>
                  {d.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 6 }]}>Players &amp; Teams</Text>
          <View style={styles.seatGrid}>
            {seats.map((s, idx) => {
              const pal = LUDO_CLASSIC_HEX[s.color];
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

          <Text style={[styles.sectionLabel, { marginTop: 6 }]}>Rules</Text>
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

          <TouchableOpacity onPress={() => setRoomModalOpen(true)} activeOpacity={0.86} style={styles.startBtnOuter}>
            <LinearGradient colors={['#38BDF8', '#0284C7']} style={styles.startBtn}>
              <Ionicons name="key" size={18} color="#082F49" />
              <Text style={[styles.startBtnText, { color: '#082F49' }]}>Online Room / Join Code</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              const pInfo = LUDO_PRESETS.find((x) => x.id === preset);
              void arcade.sendGameInvite('ludo', preset, `Ludo · ${pInfo?.title ?? preset}`);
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
              <Text style={[styles.startBtnText, { color: '#451A03' }]}>Play Now</Text>
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="ludo"
          mode={preset}
          gameLabel="Ludo"
          rules={rules as unknown as Record<string, unknown>}
          initialState={createInitialLudoState(seats, rules, preset) as unknown as Record<string, unknown>}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // =========================================================================
  // ACTIVE ARENA
  // =========================================================================
  const activeSeat = gameState.seats.find((s) => s.color === gameState.turnColor);
  const isBotTurn = !isOnline && activeSeat?.controller === 'bot';
  const isRemoteTurn = Boolean(isOnline && myOnlineColor && gameState.turnColor !== myOnlineColor);
  const activeColors = gameState.seats.filter((s) => s.controller !== 'off');
  const topSeats = activeColors.filter((s) => s.color === 'green' || s.color === 'yellow');
  const bottomSeats = activeColors.filter((s) => s.color === 'red' || s.color === 'blue');
  const canRollNow = gameState.phase === 'roll' && !isBotTurn && !isRemoteTurn && !rolling && !isAnimatingRef.current;

  const colorOverrides = useMemo(() => {
    if (activeColors.length !== 2) return undefined;
    const map: Partial<Record<LudoSeatConfig['color'], { main: string; dark: string; light: string }>> = {};
    const c0 = activeColors[0];
    const c1 = activeColors[1];
    if (c0) {
      map[c0.color] = {
        main: getReadablePaletteAccent(matchPalette.p1Color, 'dark'),
        dark: matchPalette.p1Color.rim,
        light: matchPalette.p1Color.highlight,
      };
    }
    if (c1) {
      map[c1.color] = {
        main: getReadablePaletteAccent(matchPalette.p2Color, 'dark'),
        dark: matchPalette.p2Color.rim,
        light: matchPalette.p2Color.highlight,
      };
    }
    return map;
  }, [activeColors, matchPalette.p1Color, matchPalette.p2Color]);

  const renderPlayerDiceBadge = (seat: LudoSeatConfig) => {
    const isMyTurn = gameState.turnColor === seat.color;
    const pal = colorOverrides?.[seat.color] ?? LUDO_CLASSIC_HEX[seat.color];
    const seatIdx = activeColors.findIndex((s) => s.color === seat.color);
    const paletteCoin = seatIdx === 0 ? matchPalette.p1Color : seatIdx === 1 ? matchPalette.p2Color : null;
    const turnRingColor = paletteCoin ? getReadablePaletteAccent(paletteCoin, 'dark') : '#FDE047';
    const showRoll = isMyTurn && canRollNow;
    const diceVal = isMyTurn ? (gameState.diceValue ?? diceFace) : 1;
    const seatTokens = gameState.tokens.filter((t) => t.color === seat.color);
    const homeCount = seatTokens.filter((t) => t.progress >= LUDO_HOME_STEP).length;

    return (
      <View key={seat.color} style={styles.badgeWithArrow}>
        <TouchableOpacity
          activeOpacity={0.86}
          disabled={!showRoll}
          onPress={() => void handleRoll()}
          style={[
            styles.playerDiceCard,
            { borderColor: isMyTurn ? turnRingColor : pal.main },
            isMyTurn && styles.playerDiceCardActive,
          ]}
        >
          <View style={[styles.pinIconWrap, { backgroundColor: `${pal.main}33` }]}>
            <PinTokenSvg color={pal.main} darkColor={pal.dark} lightColor={pal.light} size={30} showBaseRing={false} />
          </View>
          <View style={styles.creamDiceBox}>
            <WhiteDice
              value={diceVal}
              size={42}
              rolling={isMyTurn && rolling}
              dimmed={!isMyTurn}
            />
          </View>
          <View style={{ maxWidth: 74, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {paletteCoin && (
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: paletteCoin.primary, borderWidth: 1, borderColor: paletteCoin.hudBorder }} />
              )}
              <Text style={styles.badgePlayerName} numberOfLines={1}>{seat.name}</Text>
            </View>
            <View style={styles.homeDotsRow}>
              {seatTokens.map((t) => (
                <View
                  key={t.id}
                  style={[
                    styles.homeDot,
                    { backgroundColor: t.progress >= LUDO_HOME_STEP ? pal.main : 'rgba(255,255,255,0.22)' },
                  ]}
                />
              ))}
              <Text style={styles.homeCountText}>{homeCount}/{seatTokens.length}</Text>
            </View>
          </View>
        </TouchableOpacity>

        {isMyTurn && (
          <Animated.View style={{ transform: [{ translateX: arrowAnim }] }}>
            <Ionicons name="caret-back" size={26} color="#FDE047" />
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
          { paddingTop: Math.max(insets.top, 8) + 4, paddingBottom: Math.max(insets.bottom, 10) + 6 },
        ]}
      >
        {/* Online connection badge */}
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

        <View style={styles.sideBadgesRow}>
          {topSeats.length > 0 ? topSeats.map(renderPlayerDiceBadge) : <View style={{ height: 62 }} />}
        </View>

        <View style={styles.statusSlot}>
          {gameState.lastEvent ? (
            <View style={styles.eventPill}>
              <Text style={styles.eventText}>{gameState.lastEvent}</Text>
            </View>
          ) : (
            <Text style={styles.turnHint}>
              {isBotTurn
                ? `${activeSeat?.name} is thinking…`
                : isRemoteTurn
                  ? `Waiting for ${activeSeat?.name}…`
                  : gameState.phase === 'move'
                    ? `Tap a glowing ${LUDO_COLORS[gameState.turnColor].label} token`
                    : `${activeSeat?.name} · Tap dice to roll`}
            </Text>
          )}
        </View>

        <LudoBoardView
          tokens={displayTokens ?? gameState.tokens}
          movableIds={movableIds}
          activeMovePhase={gameState.phase === 'move' && !isBotTurn && !isRemoteTurn}
          hoppingTokenId={hoppingTokenId}
          selectedTokenId={selectedTokenId}
          fxEvent={fxEvent}
          colorOverrides={colorOverrides}
          size={boardSize}
          onPressToken={handleTokenPress}
        />

        <View style={styles.sideBadgesRow}>
          {bottomSeats.length > 0 ? bottomSeats.map(renderPlayerDiceBadge) : <View style={{ height: 62 }} />}
        </View>

        <View style={styles.bottomBar}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity onPress={() => setMenuOpen(true)} activeOpacity={0.85} style={styles.goldMenuBtn}>
              <LinearGradient colors={['#FEF08A', '#F59E0B', '#B45309']} style={styles.goldMenuGrad}>
                <Ionicons name="list" size={22} color="#FFFFFF" />
              </LinearGradient>
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleMute} activeOpacity={0.85} style={styles.soundBtn}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={20} color="#FEF08A" />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            disabled={!canRollNow}
            onPress={() => void handleRoll()}
            activeOpacity={0.86}
            style={[styles.quickRollPill, canRollNow && styles.quickRollPillActive]}
          >
            <WhiteDice value={gameState.diceValue ?? diceFace} size={28} rolling={rolling} />
            <Text style={styles.quickRollText}>
              {rolling
                ? 'Rolling…'
                : isRemoteTurn
                  ? 'Opponent'
                  : isBotTurn
                    ? 'Bot Turn'
                    : gameState.phase === 'move'
                      ? `Move (${gameState.diceValue})`
                      : 'ROLL'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#1E4E8C', '#0F294E']} style={[styles.menuCard, { maxWidth: 348 }]}>
            <Text style={styles.menuTitle}>Ludo Menu</Text>
            <MatchPalettePicker
              compact
              gameType="ludo"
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
              <TouchableOpacity onPress={startGame} style={styles.menuOptGold}>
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
          <LinearGradient colors={['#1E4E8C', '#0B1E3B']} style={styles.winCard}>
            <Ionicons name="trophy" size={56} color="#FACC15" />
            <Text style={styles.eyebrow}>VICTORY</Text>
            <Text style={styles.winTitle}>{gameState.winnerText}</Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 10 }}>
              <TouchableOpacity onPress={handleExitMatch} style={styles.ghostBtn}>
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

export default function LudoScreen() {
  return (
    <PrivateContentGate sectionLabel="Ludo">
      <LudoScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#123F72' },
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
  presetCardActive: { borderColor: '#FDE047', backgroundColor: 'rgba(9, 26, 52, 0.84)' },
  presetTitle: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },
  presetSub: { color: '#DBEAFE', fontSize: 11.5 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  badgeText: { fontSize: 9, fontWeight: '900' },
  diffRow: { flexDirection: 'row', gap: 8 },
  diffPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(9, 26, 52, 0.55)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
  },
  diffPillActive: { backgroundColor: '#FDE047', borderColor: '#FFFFFF' },
  diffText: { color: '#E2E8F0', fontSize: 12, fontWeight: '900' },
  diffTextActive: { color: '#451A03' },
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
  startBtn: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  startBtnText: { color: '#052E16', fontSize: 15.5, fontWeight: '900' },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  onlineStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(9, 26, 52, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  onlineDot: { width: 7, height: 7, borderRadius: 3.5 },
  onlineStripText: { color: '#E0F2FE', fontSize: 10.5, fontWeight: '800' },
  sideBadgesRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
    minHeight: 64,
  },
  badgeWithArrow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  playerDiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E5FA3',
    borderRadius: 12,
    borderWidth: 2.5,
    paddingVertical: 4,
    paddingHorizontal: 7,
  },
  playerDiceCardActive: {
    shadowColor: '#FDE047',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 8,
  },
  pinIconWrap: {
    width: 32,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creamDiceBox: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#FDE8E8',
    borderWidth: 2,
    borderColor: '#FDE047',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePlayerName: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900' },
  homeDotsRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  homeDot: { width: 6, height: 6, borderRadius: 3 },
  homeCountText: { color: '#FEF08A', fontSize: 9.5, fontWeight: '900', marginLeft: 2 },
  statusSlot: { minHeight: 26, alignItems: 'center', justifyContent: 'center' },
  eventPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(9, 26, 52, 0.84)',
    borderWidth: 1.5,
    borderColor: '#FDE047',
  },
  eventText: { color: '#FEF08A', fontSize: 12, fontWeight: '800' },
  turnHint: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', opacity: 0.94 },
  bottomBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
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
    backgroundColor: 'rgba(9, 26, 52, 0.72)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickRollPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(9, 26, 52, 0.72)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.32)',
  },
  quickRollPillActive: { borderColor: '#FDE047', backgroundColor: '#1E4E8C' },
  quickRollText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.74)', alignItems: 'center', justifyContent: 'center', padding: 24 },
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
  primaryBtn: { flex: 1.4, height: 44, borderRadius: 14, backgroundColor: '#22C55E', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#052E16', fontSize: 14.5, fontWeight: '900' },
});
