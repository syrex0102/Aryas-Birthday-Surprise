import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useCarrom } from '@/context/CarromContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { recordArcadeMatchWin } from '@/services/games/gameStatsStore';
import {
  CARROM_BOARD_THEMES,
  CarromBoardView,
  type CarromBoardThemeId,
  type CarromBoardViewHandle,
  type StrikerTrailPoint,
} from '@/components/carrom/CarromBoardView';
import { CarromEquipmentView } from '@/components/carrom/CarromEquipmentView';
import { MiniModeBoardIcon, StrikerDiscSvg } from '@/components/carrom/CarromArtwork';
import {
  CARROM_POWERS,
  CARROM_STRIKERS,
  createDefaultEquipmentState,
  getStrikerStats,
  loadCarromEquipment,
  saveCarromEquipment,
  type CarromEquipmentState,
} from '@/services/carrom/carromEquipment';
import {
  BASELINE_MAX_X,
  BASELINE_MIN_X,
  CARROM_MODES,
  arePiecesSettled,
  clampStrikerX,
  computeAiShot,
  createInitialGameState,
  findNearestValidStrikerX,
  getBaselineY,
  isStrikerPlacementValid,
  resolveCarromTurn,
  stepCarromPhysics,
  type CarromAiDifficulty,
  type CarromGameState,
  type CarromMode,
  type CarromSeat,
} from '@/services/carrom/carromEngine';

type PlayType = 'online' | 'ai' | 'local';
type HubTab = 'home' | 'friends' | 'equipment' | 'events' | 'shop';

const QUICK_EMOTES = ['🔥', '👏', '😂', '❤️', '😍', '😮'] as const;
const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

/**
 * Bulletproof Zero-Lag, Zero-Inversion Wooden Striker Slider (Screenshot 9).
 * Uses PURE relative finger delta (pageX - startPageX) from grant:
 *  - Drag RIGHT  -> dx > 0 -> striker ALWAYS moves RIGHT (never flips/inverts!)
 *  - Drag LEFT   -> dx < 0 -> striker ALWAYS moves LEFT
 *  - Updates knob position directly via native ref (no React re-render lag!)
 *  - Never depends on buggy locationX or async measureInWindow!
 */
function CarromWoodenSlider({
  value,
  disabled,
  invalid,
  width,
  strikerId,
  onSlideLive,
  onChange,
}: {
  value: number;
  disabled: boolean;
  invalid: boolean;
  width: number;
  strikerId: string;
  onSlideLive?: (nextVisualX: number) => void;
  onChange: (nextVisualX: number) => void;
}) {
  const knobRef = useRef<View | null>(null);
  const pad = 20;
  const innerW = Math.max(140, width - pad * 2);
  const currentValRef = useRef(clampStrikerX(value));
  currentValRef.current = clampStrikerX(value);

  const dragStartRef = useRef<{ pageX: number; startVal: number; dragging: boolean }>({
    pageX: 0,
    startVal: 500,
    dragging: false,
  });
  const propsRef = useRef({ disabled, innerW, onSlideLive, onChange });
  propsRef.current = { disabled, innerW, onSlideLive, onChange };

  const valToLeft = (v: number) => {
    const r = (clampStrikerX(v) - BASELINE_MIN_X) / (BASELINE_MAX_X - BASELINE_MIN_X);
    return pad + r * innerW - 20;
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !propsRef.current.disabled,
        onMoveShouldSetPanResponder: () => !propsRef.current.disabled,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          dragStartRef.current = {
            pageX: evt.nativeEvent.pageX,
            startVal: currentValRef.current,
            dragging: true,
          };
        },
        onPanResponderMove: (evt) => {
          if (propsRef.current.disabled || !dragStartRef.current.dragging) return;
          const dx = evt.nativeEvent.pageX - dragStartRef.current.pageX;
          const range = BASELINE_MAX_X - BASELINE_MIN_X;
          const nextVisualX = clampStrikerX(
            dragStartRef.current.startVal + (dx / Math.max(propsRef.current.innerW, 1)) * range,
          );
          currentValRef.current = nextVisualX;
          const ratio = (nextVisualX - BASELINE_MIN_X) / range;
          const leftPx = 20 + ratio * propsRef.current.innerW - 20;
          knobRef.current?.setNativeProps({ style: { left: leftPx } });
          propsRef.current.onSlideLive?.(nextVisualX);
        },
        onPanResponderRelease: () => {
          dragStartRef.current.dragging = false;
          propsRef.current.onChange(currentValRef.current);
        },
        onPanResponderTerminate: () => {
          dragStartRef.current.dragging = false;
          propsRef.current.onChange(currentValRef.current);
        },
      }),
    [],
  );

  return (
    <View style={[styles.woodSliderOuter, { width, opacity: disabled ? 0.52 : 1 }]} {...pan.panHandlers}>
      <LinearGradient
        colors={['#6D3418', '#4E220D', '#6D3418']}
        style={styles.woodSliderTrack}
      >
        <View
          ref={knobRef}
          pointerEvents="none"
          style={[
            styles.woodSliderKnob,
            {
              left: valToLeft(value),
              borderColor: invalid ? '#EF4444' : 'rgba(255,235,205,0.65)',
            },
          ]}
        >
          <StrikerDiscSvg id={strikerId} size={34} />
        </View>
      </LinearGradient>
    </View>
  );
}

export default function CarromScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const carrom = useCarrom();
  const privateSpace = useOptionalPrivateSpace();

  const [hubTab, setHubTab] = useState<HubTab>('home');
  const [equipment, setEquipment] = useState<CarromEquipmentState>(() => createDefaultEquipmentState());
  /** Locked snapshot of equipment during an active match (cannot swap mid-match!) */
  const [matchLoadout, setMatchLoadout] = useState<{
    strikerId: string;
    powerId: string;
    puckId: string;
    trailId: string;
    pocketId: string;
    force: number;
    aim: number;
  } | null>(null);
  const [aiDifficulty, setAiDifficulty] = useState<CarromAiDifficulty>('medium');
  const [boardTheme] = useState<CarromBoardThemeId>('classic');
  const [playType, setPlayType] = useState<PlayType | null>(null);
  const [gameState, setGameState] = useState<CarromGameState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [floatingEmote, setFloatingEmote] = useState<{ emoji: string; name: string } | null>(null);
  const emoteAnim = useRef(new Animated.Value(0)).current;

  const boardRef = useRef<CarromBoardViewHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  const pocketedThisShotRef = useRef<string[]>([]);
  const trailRef = useRef<StrikerTrailPoint[]>([]);
  const trailTickRef = useRef(0);
  const strikerSyncThrottleRef = useRef(0);
  const activeStateRef = useRef<CarromGameState | null>(null);
  activeStateRef.current = gameState;
  const activeMatchRef = useRef(carrom.activeOnlineMatch);
  activeMatchRef.current = carrom.activeOnlineMatch;
  const startedMatchIdRef = useRef<string | null>(null);
  const playTypeRef = useRef<PlayType | null>(playType);
  playTypeRef.current = playType;

  // Load saved free-upgraded equipment
  useEffect(() => {
    void loadCarromEquipment().then(setEquipment);
  }, []);

  const updateEquipment = useCallback((updater: (prev: CarromEquipmentState) => CarromEquipmentState) => {
    // Hard guard: equipment cannot be modified while a match is actively in progress
    if (activeStateRef.current && activeStateRef.current.phase !== 'gameover') return;
    setEquipment((prev) => {
      const next = updater(prev);
      void saveCarromEquipment(next);
      return next;
    });
  }, []);

  const equippedStriker = useMemo(
    () => CARROM_STRIKERS.find((s) => s.id === equipment.equippedStrikerId) ?? CARROM_STRIKERS[0],
    [equipment.equippedStrikerId],
  );
  const equippedPower = useMemo(
    () => CARROM_POWERS.find((p) => p.id === equipment.equippedPowerId) ?? null,
    [equipment.equippedPowerId],
  );
  const activeStats = useMemo(
    () => getStrikerStats(equippedStriker, equipment.strikerLevels[equippedStriker.id] ?? 1, equippedPower),
    [equippedPower, equippedStriker, equipment.strikerLevels],
  );

  const screenWidth = Dimensions.get('window').width;
  const boardSize = Math.min(screenWidth - 16, 420);

  const localSeat: CarromSeat =
    playType === 'online' && carrom.activeOnlineMatch
      ? carrom.activeOnlineMatch.localSeat
      : 0;
  const flipBoard = playType === 'online' && localSeat === 1;

  const playerNames: [string, string] = useMemo(() => {
    if (playType === 'online' && carrom.activeOnlineMatch) {
      return [carrom.activeOnlineMatch.hostName, carrom.activeOnlineMatch.guestName];
    }
    if (playType === 'ai') return ['Player 1', `Bot (${aiDifficulty.toUpperCase()})`];
    return ['Player 1', 'Player 2'];
  }, [aiDifficulty, carrom.activeOnlineMatch, playType]);

  const showToast = useCallback((msg: string) => setToast(msg), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(t);
  }, [toast]);

  const showEmote = useCallback(
    (emoji: string, name: string) => {
      setFloatingEmote({ emoji, name });
      emoteAnim.setValue(0);
      Animated.sequence([
        Animated.spring(emoteAnim, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
        Animated.delay(1100),
        Animated.timing(emoteAnim, { toValue: 0, duration: 260, useNativeDriver: true }),
      ]).start(() => setFloatingEmote(null));
    },
    [emoteAnim],
  );

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Auto-enter online match when partner accepts invite
  useEffect(() => {
    const online = carrom.activeOnlineMatch;
    if (!online) {
      startedMatchIdRef.current = null;
      return;
    }
    if (startedMatchIdRef.current === online.matchId) return;
    startedMatchIdRef.current = online.matchId;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    setPlayType('online');
    const s = CARROM_STRIKERS.find((x) => x.id === equipment.equippedStrikerId) ?? CARROM_STRIKERS[0];
    const pw = CARROM_POWERS.find((x) => x.id === equipment.equippedPowerId) ?? null;
    const st = getStrikerStats(s, equipment.strikerLevels[s.id] ?? 1, pw);
    setMatchLoadout({
      strikerId: s.id,
      powerId: equipment.equippedPowerId,
      puckId: equipment.equippedPuckId,
      trailId: equipment.equippedTrailId,
      pocketId: equipment.equippedPocketId,
      force: st.force,
      aim: st.aim,
    });
    setGameState(createInitialGameState(online.mode, 0));
    showToast(`${online.hostName} vs ${online.guestName} · Live!`);
  }, [carrom.activeOnlineMatch, equipment, showToast]);

  const runShotSimulation = useCallback(
    (initialState: CarromGameState, strikerX: number, vx: number, vy: number, isLocalShooter: boolean) => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      const pieces = initialState.pieces.map((p) => ({ ...p }));
      const striker = pieces.find((p) => p.kind === 'striker');
      if (!striker) return;
      striker.pocketed = false;
      striker.x = clampStrikerX(strikerX);
      striker.y = getBaselineY(initialState.turn);
      striker.vx = vx;
      striker.vy = vy;

      pocketedThisShotRef.current = [];
      trailRef.current = [{ x: striker.x, y: striker.y }];
      trailTickRef.current = 0;
      boardRef.current?.syncTrailDirect([{ x: striker.x, y: striker.y }]);
      let lastHitHaptic = 0;
      let lastImpactFx = 0;
      let lastFrameMs = Date.now();
      let accumulator = 0;
      const FIXED_DT = 1 / 120;

      const shootingState: CarromGameState = {
        ...initialState,
        pieces,
        strikerX: striker.x,
        phase: 'shooting',
      };
      setGameState(shootingState);
      boardRef.current?.syncPiecesDirect(pieces, flipBoard);

      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      }

      const tick = () => {
        const nowMs = Date.now();
        // True wall-clock delta ensures 100% real-time explosive break speed even on low-FPS phones!
        const realDt = Math.min(0.06, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
        lastFrameMs = nowMs;
        accumulator += realDt;

        let maxCoinHit = 0;
        let maxWallHit = 0;
        let bestImpact: { x: number; y: number } | null = null;
        const newlyPocketed: string[] = [];

        while (accumulator >= FIXED_DT) {
          const events = stepCarromPhysics(pieces, FIXED_DT, 4);
          accumulator -= FIXED_DT;
          if (events.pocketedIds.length > 0) {
            newlyPocketed.push(...events.pocketedIds);
          }
          if (events.coinHitStrength > maxCoinHit) {
            maxCoinHit = events.coinHitStrength;
            bestImpact = events.impactPoint ?? null;
          }
          if (events.wallHitStrength > maxWallHit) {
            maxWallHit = events.wallHitStrength;
          }
        }

        if (newlyPocketed.length > 0) {
          pocketedThisShotRef.current.push(...newlyPocketed);
          for (const pid of newlyPocketed) {
            const pkPiece = pieces.find((p) => p.id === pid);
            if (pkPiece) boardRef.current?.triggerPocketBurst(pkPiece.x, pkPiece.y);
          }
          if (Platform.OS !== 'web') {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
          }
        } else if (maxCoinHit > 0.28 && nowMs - lastImpactFx > 75) {
          lastImpactFx = nowMs;
          if (bestImpact) {
            boardRef.current?.triggerImpact(bestImpact.x, bestImpact.y, maxCoinHit);
          }
          if (nowMs - lastHitHaptic > 75 && Platform.OS !== 'web') {
            lastHitHaptic = nowMs;
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          }
        } else if (maxWallHit > 0.35 && nowMs - lastHitHaptic > 90 && Platform.OS !== 'web') {
          lastHitHaptic = nowMs;
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        }

        // Direct GPU transform update — ZERO parent React re-render during flight!
        boardRef.current?.syncPiecesDirect(pieces, flipBoard);

        // Throttled live trail ribbon update inside board view
        trailTickRef.current += 1;
        if (trailTickRef.current % 2 === 0) {
          if (!striker.pocketed && Math.hypot(striker.vx, striker.vy) > 120) {
            trailRef.current.push({ x: striker.x, y: striker.y });
            if (trailRef.current.length > 10) trailRef.current.shift();
            boardRef.current?.syncTrailDirect([...trailRef.current]);
          } else if (trailRef.current.length > 0) {
            trailRef.current.shift();
            boardRef.current?.syncTrailDirect([...trailRef.current]);
          }
        }

        if (arePiecesSettled(pieces)) {
          rafRef.current = null;
          trailRef.current = [];
          boardRef.current?.syncTrailDirect([]);
          const { nextState, summary } = resolveCarromTurn(
            shootingState,
            pieces,
            pocketedThisShotRef.current,
          );
          setGameState(nextState);
          if (summary.banner) showToast(summary.banner);

          if (nextState.phase === 'gameover') {
            if (nextState.winner === 'draw') {
              void recordArcadeMatchWin('carrom', 'draw');
            } else {
              const winName = (playerNames[nextState.winner ?? 0] ?? '').toLowerCase();
              const key = winName.includes('bot')
                ? 'bot'
                : winName.includes('arya')
                  ? 'arya'
                  : 'anup';
              void recordArcadeMatchWin('carrom', key);
            }
          }

          if (isLocalShooter && playTypeRef.current === 'online' && activeMatchRef.current) {
            carrom.sendBoardSync({
              matchId: activeMatchRef.current.matchId,
              state: nextState,
            });
          }
          return;
        }

        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [carrom, flipBoard, playerNames, showToast],
  );

  useEffect(() => {
    return carrom.registerMatchHandlers({
      onRemoteStrikerMove: (ev) => {
        const match = activeMatchRef.current;
        if (!match || ev.matchId !== match.matchId) return;
        setGameState((prev) => {
          if (!prev || prev.phase !== 'aiming' || prev.turn !== ev.seat) return prev;
          const sx = clampStrikerX(ev.strikerX);
          return {
            ...prev,
            strikerX: sx,
            pieces: prev.pieces.map((p) =>
              p.kind === 'striker' ? { ...p, x: sx, y: getBaselineY(ev.seat) } : p,
            ),
          };
        });
      },
      onRemoteShot: (ev) => {
        const match = activeMatchRef.current;
        const cur = activeStateRef.current;
        if (!match || !cur || ev.matchId !== match.matchId) return;
        runShotSimulation(cur, ev.strikerX, ev.vx, ev.vy, false);
      },
      onRemoteBoardSync: (ev) => {
        const match = activeMatchRef.current;
        if (!match || ev.matchId !== match.matchId) return;
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        boardRef.current?.syncTrailDirect([]);
        setGameState(ev.state);
        if (ev.state.lastBanner) showToast(ev.state.lastBanner);
      },
      onRemoteEmote: (ev) => {
        const match = activeMatchRef.current;
        if (!match || ev.matchId !== match.matchId) return;
        showEmote(ev.emoji, ev.fromName);
      },
      onRemoteRematch: (matchId, mode) => {
        const match = activeMatchRef.current;
        if (!match || matchId !== match.matchId) return;
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        boardRef.current?.syncTrailDirect([]);
        setGameState(createInitialGameState(mode, 0));
        showToast('Rematch started!');
      },
      onRemoteLeave: (matchId, fromName) => {
        const match = activeMatchRef.current;
        if (!match || matchId !== match.matchId) return;
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        boardRef.current?.syncTrailDirect([]);
        setPlayType(null);
        setGameState(null);
        showToast(`${fromName} left the match.`);
      },
    });
  }, [carrom, runShotSimulation, showEmote, showToast]);

  // AI shot trigger
  useEffect(() => {
    if (playType !== 'ai' || !gameState || gameState.phase !== 'aiming' || gameState.turn !== 1) return;
    const t = setTimeout(() => {
      const cur = activeStateRef.current;
      if (!cur || cur.phase !== 'aiming' || cur.turn !== 1) return;
      const ai = computeAiShot(cur, 1, aiDifficulty);
      runShotSimulation(cur, ai.strikerX, ai.vx, ai.vy, true);
    }, 820);
    return () => clearTimeout(t);
  }, [aiDifficulty, gameState, playType, runShotSimulation]);

  // Re-sync GPU piece sprites whenever turn/phase/strikerX changes so striker never stays visually stuck
  useEffect(() => {
    if (!gameState || gameState.phase === 'shooting') return;
    boardRef.current?.syncPiecesDirect(gameState.pieces, flipBoard);
  }, [flipBoard, gameState]);

  const handleStrikerSlideLive = useCallback(
    (visualX: number) => {
      const cur = activeStateRef.current;
      if (!cur || cur.phase !== 'aiming') return;
      const boardX = clampStrikerX(flipBoard ? 1000 - visualX : visualX);
      // Instant GPU-composited striker move — ZERO React lag during dragging!
      boardRef.current?.syncStrikerXDirect(boardX, cur.turn, flipBoard);
      if (playType === 'online' && carrom.activeOnlineMatch) {
        const now = Date.now();
        if (now - strikerSyncThrottleRef.current > 65) {
          strikerSyncThrottleRef.current = now;
          carrom.sendStrikerMove(carrom.activeOnlineMatch.matchId, localSeat, boardX);
        }
      }
    },
    [carrom, flipBoard, localSeat, playType],
  );

  const handleStrikerSlide = useCallback(
    (visualX: number) => {
      setGameState((prev) => {
        if (!prev || prev.phase !== 'aiming') return prev;
        const canControl =
          playType === 'local' ||
          (playType === 'ai' && prev.turn === 0) ||
          (playType === 'online' && prev.turn === localSeat);
        if (!canControl) return prev;
        const clamped = clampStrikerX(flipBoard ? 1000 - visualX : visualX);
        if (playType === 'online' && carrom.activeOnlineMatch) {
          carrom.sendStrikerMove(carrom.activeOnlineMatch.matchId, localSeat, clamped);
        }
        return {
          ...prev,
          strikerX: clamped,
          pieces: prev.pieces.map((p) =>
            p.kind === 'striker' ? { ...p, x: clamped, y: getBaselineY(prev.turn) } : p,
          ),
        };
      });
    },
    [carrom, flipBoard, localSeat, playType],
  );

  const handleShoot = useCallback(
    (sx: number, vx: number, vy: number) => {
      const cur = activeStateRef.current;
      if (!cur || cur.phase !== 'aiming') return;
      if (!isStrikerPlacementValid(cur.pieces, sx, cur.turn)) {
        const nearest = findNearestValidStrikerX(cur.pieces, sx, cur.turn);
        setGameState({
          ...cur,
          strikerX: nearest,
          pieces: cur.pieces.map((p) =>
            p.kind === 'striker' ? { ...p, x: nearest, y: getBaselineY(cur.turn) } : p,
          ),
        });
        showToast('Slide striker clear of coins');
        return;
      }
      if (playType === 'online' && carrom.activeOnlineMatch) {
        carrom.sendShot({
          matchId: carrom.activeOnlineMatch.matchId,
          seq: cur.shotSeq + 1,
          seat: localSeat,
          strikerX: sx,
          vx,
          vy,
        });
      }
      runShotSimulation(cur, sx, vx, vy, true);
    },
    [carrom, localSeat, playType, runShotSimulation, showToast],
  );

  const snapshotLoadout = useCallback(() => {
    const s = CARROM_STRIKERS.find((x) => x.id === equipment.equippedStrikerId) ?? CARROM_STRIKERS[0];
    const pw = CARROM_POWERS.find((x) => x.id === equipment.equippedPowerId) ?? null;
    const st = getStrikerStats(s, equipment.strikerLevels[s.id] ?? 1, pw);
    setMatchLoadout({
      strikerId: s.id,
      powerId: equipment.equippedPowerId,
      puckId: equipment.equippedPuckId,
      trailId: equipment.equippedTrailId,
      pocketId: equipment.equippedPocketId,
      force: st.force,
      aim: st.aim,
    });
  }, [equipment]);

  const startGame = (mode: CarromMode, type: 'ai' | 'local') => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    boardRef.current?.syncTrailDirect([]);
    snapshotLoadout();
    setMenuOpen(false);
    setPlayType(type);
    setGameState(createInitialGameState(mode, 0));
  };

  const handleExitGame = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    boardRef.current?.syncTrailDirect([]);
    setMenuOpen(false);
    setMatchLoadout(null);
    if (playType === 'online') carrom.clearActiveOnlineMatch(true);
    setPlayType(null);
    setGameState(null);
  };

  const handleRematch = () => {
    if (!gameState) return;
    setMenuOpen(false);
    if (playType === 'online' && carrom.activeOnlineMatch) {
      carrom.sendRematch(carrom.activeOnlineMatch.matchId, gameState.mode);
    }
    boardRef.current?.syncTrailDirect([]);
    snapshotLoadout();
    setGameState(createInitialGameState(gameState.mode, 0));
  };

  // =========================================================================
  // LOBBY / HOME / EQUIPMENT HUB (Matches Screenshots 1-7 & 10!)
  // =========================================================================
  if (!gameState || !playType) {
    return (
      <View style={styles.root}>
        {/* Deep mahogany / burgundy background matching Screenshot 10 */}
        <LinearGradient colors={['#5A180D', '#7A2411', '#48120A']} style={StyleSheet.absoluteFill} />

        {/* Wooden Top Header Bar */}
        <LinearGradient
          colors={['#D7B18A', '#B58458', '#8F5B31']}
          style={[styles.woodHeader, { paddingTop: Math.max(insets.top, 10) + 6 }]}
        >
          <TouchableOpacity onPress={() => router.back()} style={styles.headerBack}>
            <Ionicons name="chevron-back" size={22} color="#FFF8ED" />
          </TouchableOpacity>

          {hubTab === 'equipment' ? (
            <Text style={styles.headerEquipmentTitle}>Equipment</Text>
          ) : (
            <View style={styles.profileBadge}>
              <Ionicons name="person" size={18} color="#38BDF8" />
              <View style={styles.profileLvBadge}>
                <Text style={styles.profileLvText}>13</Text>
              </View>
            </View>
          )}

          <View style={styles.currencyRow}>
            <View style={styles.currencyPill}>
              <Text style={styles.gemIcon}>💎</Text>
              <Text style={styles.currencyText}>353</Text>
              <View style={styles.plusBtn}>
                <Ionicons name="add" size={12} color="#FFFFFF" />
              </View>
            </View>
            <View style={styles.currencyPill}>
              <Text style={styles.gemIcon}>🪙</Text>
              <Text style={styles.currencyText}>48 296</Text>
              <View style={styles.plusBtn}>
                <Ionicons name="add" size={12} color="#FFFFFF" />
              </View>
            </View>
          </View>
        </LinearGradient>

        {/* TAB BODY */}
        {hubTab === 'equipment' ? (
          <CarromEquipmentView
            equipment={equipment}
            onEquipStriker={(id) => {
              updateEquipment((p) => ({ ...p, equippedStrikerId: id }));
              showToast('Striker equipped!');
            }}
            onUpgradeStriker={(id) => {
              const s = CARROM_STRIKERS.find((x) => x.id === id);
              if (!s) return;
              updateEquipment((prev) => {
                const curLv = prev.strikerLevels[id] ?? 1;
                if (curLv >= s.maxLevel) return prev;
                const nextPower = prev.collectionPower + s.powerGainPerUpgrade;
                return {
                  ...prev,
                  strikerLevels: { ...prev.strikerLevels, [id]: curLv + 1 },
                  collectionPower: nextPower,
                };
              });
              if (Platform.OS !== 'web') {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
              }
              showToast(`${s.name} upgraded! +${s.powerGainPerUpgrade} Power`);
            }}
            onEquipPower={(id) => {
              updateEquipment((p) => ({ ...p, equippedPowerId: id }));
              showToast('Power equipped!');
            }}
            onUnlockPowerFree={(id) => {
              updateEquipment((p) => ({
                ...p,
                equippedPowerId: id,
                unlockedPowerIds: Array.from(new Set([...p.unlockedPowerIds, id])),
              }));
              showToast('Power unlocked & equipped!');
            }}
            onEquipPuck={(id) => {
              updateEquipment((p) => ({ ...p, equippedPuckId: id }));
              showToast('Puck style equipped!');
            }}
            onEquipTrail={(id) => {
              updateEquipment((p) => ({ ...p, equippedTrailId: id }));
              showToast('Trail equipped!');
            }}
            onEquipPocket={(id) => {
              updateEquipment((p) => ({ ...p, equippedPocketId: id }));
              showToast('Pocket effect equipped!');
            }}
          />
        ) : (
          <ScrollView
            contentContainerStyle={styles.homeScroll}
            showsVerticalScrollIndicator={false}
          >
            {/* Top Shortcut Pills matching Screenshot 10 */}
            <View style={styles.shortcutRow}>
              <TouchableOpacity
                onPress={() => {
                  updateEquipment((p) => ({
                    ...p,
                    collectionPower: p.collectionPower + 20,
                    dailyRewardsClaimed: p.dailyRewardsClaimed + 1,
                  }));
                  showToast('Free Power Bonus! +20 Collection Power');
                }}
                style={styles.shortcutCard}
              >
                <Text style={styles.shortcutIcon}>🎁</Text>
                <Text style={styles.shortcutTitle}>Free Rewards</Text>
                <Text style={styles.shortcutSub}>Collect Now!</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => startGame('disc_pool', 'local')}
                style={styles.shortcutCard}
              >
                <Text style={styles.shortcutIcon}>🎯</Text>
                <Text style={styles.shortcutTitle}>Lucky Shot</Text>
                <Text style={styles.shortcutSub}>Pass &amp; Play</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setHubTab('equipment')}
                style={styles.shortcutCard}
              >
                <Text style={styles.shortcutIcon}>📊</Text>
                <Text style={styles.shortcutTitle}>Power Rank</Text>
                <Text style={styles.shortcutSub}>{equipment.collectionPower} pts</Text>
              </TouchableOpacity>
            </View>

            {/* Golden Collect Rewards Banner matching Screenshot 10 */}
            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => setHubTab('equipment')}
              style={styles.goldenBannerWrap}
            >
              <LinearGradient
                colors={['#FEF08A', '#FACC15', '#EAB308']}
                style={styles.goldenBanner}
              >
                <View style={styles.shieldCircle}>
                  <Ionicons name="shield-checkmark" size={20} color="#7C3AED" />
                </View>
                <Text style={styles.goldenBannerText}>Collect Rewards</Text>
              </LinearGradient>
            </TouchableOpacity>

            {/* Pending Invite or Feedback */}
            {carrom.outgoingInvite && (
              <View style={styles.waitingCard}>
                <Text style={styles.waitingTitle}>Waiting for partner to accept…</Text>
                <TouchableOpacity onPress={() => carrom.cancelOutgoingInvite()} style={styles.cancelBtn}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Bot Difficulty Picker */}
            <View style={styles.diffStrip}>
              <Text style={styles.diffLabel}>Bot Difficulty:</Text>
              {(['easy', 'medium', 'pro'] as CarromAiDifficulty[]).map((d) => (
                <TouchableOpacity
                  key={d}
                  onPress={() => setAiDifficulty(d)}
                  style={[styles.diffBtn, aiDifficulty === d && styles.diffBtnActive]}
                >
                  <Text style={[styles.diffBtnText, aiDifficulty === d && styles.diffBtnTextActive]}>
                    {d.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Exact 4 Beveled Mode Cards from Screenshot 10! */}
            <View style={styles.modeButtonsStack}>
              <TouchableOpacity activeOpacity={0.88} onPress={() => startGame('disc_pool', 'ai')}>
                <LinearGradient
                  colors={['#1E40AF', '#1D4ED8', '#172554']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modeBanner}
                >
                  <Text style={styles.modeBannerText}>Play{'\n'}Disc Pool</Text>
                  <MiniModeBoardIcon mode="disc_pool" />
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity activeOpacity={0.88} onPress={() => startGame('carrom', 'ai')}>
                <LinearGradient
                  colors={['#15803D', '#16A34A', '#14532D']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modeBanner}
                >
                  <Text style={styles.modeBannerText}>Play{'\n'}Carrom</Text>
                  <MiniModeBoardIcon mode="carrom" />
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity activeOpacity={0.88} onPress={() => startGame('freestyle', 'ai')}>
                <LinearGradient
                  colors={['#C2410C', '#EA580C', '#7C2D12']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modeBanner}
                >
                  <Text style={styles.modeBannerText}>Play{'\n'}Freestyle</Text>
                  <MiniModeBoardIcon mode="freestyle" />
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => void carrom.sendInvite('disc_pool', true)}
              >
                <LinearGradient
                  colors={['#1E3A8A', '#2563EB', '#1E3A8A']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modeBanner}
                >
                  <Text style={styles.modeBannerText}>Invite{'\n'}Partner Live</Text>
                  <View style={styles.eventEmblem}>
                    <Ionicons name="paper-plane" size={26} color="#FDE047" />
                    <Text style={styles.eventEmblemTxt}>1V1 ONLINE</Text>
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            </View>

            {/* Quick Local Pass & Play */}
            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => startGame('carrom', 'local')}
              style={styles.passPlayRow}
            >
              <Ionicons name="people" size={18} color="#FDE047" />
              <Text style={styles.passPlayText}>Pass &amp; Play (2 Players · Same Phone)</Text>
              <Ionicons name="chevron-forward" size={18} color="#FDE68A" />
            </TouchableOpacity>

            {/* Quick Equipped Preview */}
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => setHubTab('equipment')}
              style={styles.equippedChip}
            >
              <StrikerDiscSvg id={equippedStriker.id} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.equippedTitle}>
                  {equippedStriker.name} Lv.{equipment.strikerLevels[equippedStriker.id] ?? 1}
                </Text>
                <Text style={styles.equippedSub}>
                  Force {activeStats.force} · Aim {activeStats.aim} · Tap to upgrade
                </Text>
              </View>
              <View style={styles.upgradeMiniBtn}>
                <Text style={styles.upgradeMiniTxt}>UPGRADE</Text>
              </View>
            </TouchableOpacity>
          </ScrollView>
        )}

        {/* Toast Notification */}
        {toast && (
          <View pointerEvents="none" style={[styles.lobbyToast, { bottom: Math.max(insets.bottom, 8) + 74 }]}>
            <Text style={styles.lobbyToastText}>{toast}</Text>
          </View>
        )}

        {/* Bottom Navigation Bar matching Screenshot 10! */}
        <LinearGradient
          colors={['#A86839', '#6E3C1D']}
          style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 8) }]}
        >
          {(
            [
              { id: 'home', label: 'Home', icon: 'home' },
              { id: 'friends', label: 'Friends', icon: 'people' },
              { id: 'equipment', label: 'Equipment', icon: 'disc', badge: '5' },
              { id: 'events', label: 'Events', icon: 'trophy' },
              { id: 'shop', label: 'Shop', icon: 'cart' },
            ] as const
          ).map((item) => {
            const active =
              hubTab === item.id ||
              (item.id === 'events' && hubTab === 'home' && false);
            return (
              <TouchableOpacity
                key={item.id}
                onPress={() => {
                  if (item.id === 'friends') {
                    void carrom.sendInvite('disc_pool', true);
                    showToast('Sent live invite to partner!');
                  } else if (item.id === 'shop' || item.id === 'events') {
                    setHubTab('equipment');
                  } else {
                    setHubTab(item.id);
                  }
                }}
                style={[styles.navItem, active && styles.navItemActive]}
              >
                <View style={{ position: 'relative' }}>
                  <Ionicons
                    name={item.icon as keyof typeof Ionicons.glyphMap}
                    size={22}
                    color={active ? '#451A03' : '#FDE6C4'}
                  />
                  {'badge' in item && item.badge && (
                    <View style={styles.navBadge}>
                      <Text style={styles.navBadgeTxt}>+</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.navLabel, active && styles.navLabelActive]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </LinearGradient>
      </View>
    );
  }

  // =========================================================================
  // ACTIVE CARROM GAMEPLAY ARENA (Exact Screenshot 9 Match!)
  // =========================================================================
  const canShootNow =
    gameState.phase === 'aiming' &&
    (playType === 'local' ||
      (playType === 'ai' && gameState.turn === 0) ||
      (playType === 'online' && gameState.turn === localSeat));
  const strikerValid = isStrikerPlacementValid(gameState.pieces, gameState.strikerX, gameState.turn);
  const myIdx = flipBoard ? 1 : 0;
  const oppIdx = flipBoard ? 0 : 1;
  const activeTheme = CARROM_BOARD_THEMES.find((t) => t.id === boardTheme) ?? CARROM_BOARD_THEMES[0];

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[activeTheme.tableBg[0], '#54140B', activeTheme.tableBg[1]]}
        style={StyleSheet.absoluteFill}
      />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 8) + 4, paddingBottom: Math.max(insets.bottom, 10) + 6 },
        ]}
      >
        {/* Top Player HUD matching Screenshot 9 */}
        <View style={styles.topPlayersRow}>
          {/* Player 1 (Left) */}
          <View style={styles.pHud}>
            <LinearGradient
              colors={gameState.turn === myIdx ? ['#38BDF8', '#0369A1'] : ['#475569', '#1E293B']}
              style={[styles.pAvatarBox, gameState.turn === myIdx && styles.pAvatarActive]}
            >
              <Ionicons name="person" size={30} color="#E0F2FE" />
            </LinearGradient>
            <Text style={styles.pHudName} numberOfLines={1}>{playerNames[myIdx]}</Text>
            <View style={styles.pScoreRow}>
              <Text style={styles.pScoreNum}>{gameState.scores[myIdx]}</Text>
              <View style={styles.pCoinBlack} />
            </View>
          </View>

          {/* Toast / Status Center */}
          <View style={styles.centerStatus}>
            {toast ? (
              <View style={styles.arenaToast}>
                <Text style={styles.arenaToastText}>{toast}</Text>
              </View>
            ) : (
              <Text style={styles.modeMiniLabel}>
                {CARROM_MODES.find((m) => m.id === gameState.mode)?.title ?? 'Carrom'}
              </Text>
            )}
          </View>

          {/* Player 2 (Right) */}
          <View style={[styles.pHud, { alignItems: 'flex-end' }]}>
            <LinearGradient
              colors={gameState.turn === oppIdx ? ['#FB923C', '#C2410C'] : ['#475569', '#1E293B']}
              style={[styles.pAvatarBox, gameState.turn === oppIdx && styles.pAvatarActive]}
            >
              <Ionicons name="person" size={30} color="#FFEDD5" />
            </LinearGradient>
            <Text style={styles.pHudName} numberOfLines={1}>{playerNames[oppIdx]}</Text>
            <View style={styles.pScoreRow}>
              <View style={styles.pCoinWhite} />
              <Text style={styles.pScoreNum}>{gameState.scores[oppIdx]}</Text>
            </View>
          </View>
        </View>

        {/* Top Wooden Slider Bar (mirrors opponent's striker position) */}
        <CarromWoodenSlider
          value={gameState.turn === oppIdx ? (flipBoard ? 1000 - gameState.strikerX : gameState.strikerX) : 500}
          disabled={playType !== 'local' || gameState.turn !== oppIdx}
          invalid={!strikerValid && gameState.turn === oppIdx}
          width={boardSize * 0.72}
          strikerId={matchLoadout?.strikerId ?? equippedStriker.id}
          onSlideLive={handleStrikerSlideLive}
          onChange={handleStrikerSlide}
        />

        {/* Authentic Carrom Board (locked to match loadout!) */}
        <View style={styles.boardCenter}>
          <CarromBoardView
            ref={boardRef}
            pieces={gameState.pieces}
            activeSeat={gameState.turn}
            flipBoard={flipBoard}
            canShoot={canShootNow}
            strikerX={gameState.strikerX}
            strikerId={matchLoadout?.strikerId ?? equippedStriker.id}
            powerId={matchLoadout?.powerId ?? equipment.equippedPowerId}
            puckId={matchLoadout?.puckId ?? equipment.equippedPuckId}
            trailId={matchLoadout?.trailId ?? equipment.equippedTrailId}
            pocketId={matchLoadout?.pocketId ?? equipment.equippedPocketId}
            boardTheme={boardTheme}
            forceStat={matchLoadout?.force ?? activeStats.force}
            aimStat={matchLoadout?.aim ?? activeStats.aim}
            onShoot={handleShoot}
            size={boardSize}
          />
          {floatingEmote && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.emotePop,
                {
                  opacity: emoteAnim,
                  transform: [
                    { scale: emoteAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.15] }) },
                    { translateY: emoteAnim.interpolate({ inputRange: [0, 1], outputRange: [20, -10] }) },
                  ],
                },
              ]}
            >
              <Text style={styles.emotePopEmoji}>{floatingEmote.emoji}</Text>
              <Text style={styles.emotePopName}>{floatingEmote.name}</Text>
            </Animated.View>
          )}
        </View>

        {/* Bottom Wooden Slider Bar (exact Screenshot 9 — zero-lag relative delta!) */}
        <CarromWoodenSlider
          value={flipBoard ? 1000 - gameState.strikerX : gameState.strikerX}
          disabled={!canShootNow}
          invalid={!strikerValid && canShootNow}
          width={boardSize * 0.76}
          strikerId={matchLoadout?.strikerId ?? equippedStriker.id}
          onSlideLive={handleStrikerSlideLive}
          onChange={handleStrikerSlide}
        />

        {/* Bottom Utility Row with Emotes + Glowing Golden Menu Button (Screenshot 9!) */}
        <View style={styles.bottomArenaRow}>
          <View style={styles.emoteRow}>
            {QUICK_EMOTES.slice(0, 5).map((emoji) => (
              <TouchableOpacity
                key={emoji}
                onPress={() => {
                  showEmote(emoji, 'You');
                  if (playType === 'online' && carrom.activeOnlineMatch) {
                    carrom.sendEmote(carrom.activeOnlineMatch.matchId, localSeat, emoji);
                  }
                }}
                style={styles.emoteMini}
              >
                <Text style={{ fontSize: 18 }}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setMenuOpen(true)}
            style={styles.goldMenuBtn}
          >
            <LinearGradient colors={['#FEF08A', '#F59E0B', '#B45309']} style={styles.goldMenuGrad}>
              <Ionicons name="menu" size={26} color="#451A03" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>

      {/* Pause / Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#5A2310', '#2E1106']} style={styles.menuModal}>
            <Text style={styles.menuModalTitle}>Game Menu</Text>
            <TouchableOpacity onPress={() => setMenuOpen(false)} style={styles.menuOptGreen}>
              <Text style={styles.menuOptTxt}>Resume Match</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleRematch} style={styles.menuOptGold}>
              <Text style={[styles.menuOptTxt, { color: '#451A03' }]}>Restart Match</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleExitGame} style={styles.menuOptRed}>
              <Text style={styles.menuOptTxt}>Exit to Carrom Hub</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>

      {/* Victory Modal */}
      <Modal visible={gameState.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#5A2310', '#260C04']} style={styles.winCard}>
            <Text style={{ fontSize: 48 }}>👑</Text>
            <Text style={styles.winEyebrow}>MATCH COMPLETE</Text>
            <Text style={styles.winTitle}>
              {gameState.winner === 'draw' ? "It's a Draw!" : `${playerNames[gameState.winner ?? 0]} Wins!`}
            </Text>
            <Text style={styles.winReason}>{gameState.winReason}</Text>
            <View style={styles.winBtnRow}>
              <TouchableOpacity onPress={handleExitGame} style={styles.winBtnGhost}>
                <Text style={styles.winBtnGhostText}>Hub</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleRematch} style={styles.winBtnPrimary}>
                <Text style={styles.winBtnPrimaryText}>Rematch</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#3A0A05' },
  woodHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderBottomWidth: 3,
    borderBottomColor: '#4E220D',
    gap: 8,
  },
  headerBack: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerEquipmentTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    flex: 1,
    textShadowColor: 'rgba(0,0,0,0.4)',
    textShadowRadius: 3,
  },
  profileBadge: {
    width: 42,
    height: 42,
    borderRadius: 8,
    backgroundColor: '#1E3A5F',
    borderWidth: 2,
    borderColor: '#93C5FD',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 'auto',
  },
  profileLvBadge: {
    position: 'absolute',
    right: -6,
    top: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#F59E0B',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileLvText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '900' },
  currencyRow: { flexDirection: 'row', gap: 6 },
  currencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#3A190A',
    borderRadius: 999,
    paddingLeft: 6,
    paddingRight: 3,
    paddingVertical: 3,
    borderWidth: 1.5,
    borderColor: '#C58A54',
  },
  gemIcon: { fontSize: 13 },
  currencyText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900', paddingHorizontal: 2 },
  plusBtn: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#4ADE80',
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeScroll: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 96,
    gap: 12,
  },
  shortcutRow: { flexDirection: 'row', gap: 8 },
  shortcutCard: {
    flex: 1,
    backgroundColor: '#9B4D20',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E8A56C',
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  shortcutIcon: { fontSize: 20 },
  shortcutTitle: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900' },
  shortcutSub: { color: '#FEF08A', fontSize: 9.5, fontWeight: '800' },
  goldenBannerWrap: { borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: '#FFFBEB' },
  goldenBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 11,
  },
  shieldCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldenBannerText: { color: '#451A03', fontSize: 17, fontWeight: '900' },
  waitingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(250,204,21,0.2)',
    borderWidth: 1,
    borderColor: '#FACC15',
  },
  waitingTitle: { color: '#FEF3C7', fontSize: 12.5, fontWeight: '800' },
  cancelBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#991B1B' },
  cancelText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  diffStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.25)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  diffLabel: { color: '#FDE6C4', fontSize: 11, fontWeight: '800', marginRight: 4 },
  diffBtn: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
  },
  diffBtnActive: { backgroundColor: '#FACC15' },
  diffBtnText: { color: '#EED6B8', fontSize: 10, fontWeight: '900' },
  diffBtnTextActive: { color: '#451A03' },
  modeButtonsStack: { gap: 11, paddingHorizontal: 6 },
  modeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: '#8B4A23',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  modeBannerText: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '900',
    lineHeight: 26,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 3,
  },
  eventEmblem: { alignItems: 'center', gap: 2 },
  eventEmblemTxt: { color: '#FDE047', fontSize: 11, fontWeight: '900' },
  passPlayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1.5,
    borderColor: 'rgba(253,224,71,0.45)',
  },
  passPlayText: { color: '#FEF3C7', fontSize: 13.5, fontWeight: '800' },
  equippedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#4E220D',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#C58A54',
    padding: 10,
  },
  equippedTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  equippedSub: { color: '#FDE6C4', fontSize: 11, fontWeight: '700' },
  upgradeMiniBtn: {
    backgroundColor: '#22C55E',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A3E635',
  },
  upgradeMiniTxt: { color: '#052E16', fontSize: 10, fontWeight: '900' },
  bottomNav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    borderTopWidth: 2,
    borderTopColor: '#FDBA74',
    paddingTop: 6,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 2,
    borderRadius: 10,
    marginHorizontal: 2,
  },
  navItemActive: { backgroundColor: '#FACC15' },
  navBadge: {
    position: 'absolute',
    top: -4,
    right: -8,
    width: 15,
    height: 15,
    borderRadius: 7.5,
    backgroundColor: '#22C55E',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBadgeTxt: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', lineHeight: 12 },
  navLabel: { color: '#FDE6C4', fontSize: 10, fontWeight: '800' },
  navLabelActive: { color: '#451A03' },
  lobbyToast: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(12, 26, 15, 0.94)',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#4ADE80',
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  lobbyToastText: { color: '#DCFCE7', fontSize: 12.5, fontWeight: '800' },
  arenaWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  topPlayersRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  pHud: { width: 92, alignItems: 'flex-start', gap: 3 },
  pAvatarBox: {
    width: 56,
    height: 56,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pAvatarActive: { borderColor: '#FDE047', borderWidth: 3 },
  pHudName: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  pScoreRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pScoreNum: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  pCoinBlack: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#18181B', borderWidth: 2, borderColor: '#71717A' },
  pCoinWhite: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#F5E7CE', borderWidth: 2, borderColor: '#B08952' },
  centerStatus: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 14 },
  modeMiniLabel: { color: 'rgba(255,248,237,0.72)', fontSize: 11.5, fontWeight: '800', letterSpacing: 0.6 },
  arenaToast: {
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FACC15',
  },
  arenaToastText: { color: '#FEF08A', fontSize: 11, fontWeight: '800', textAlign: 'center' },
  woodSliderOuter: { height: 42, justifyContent: 'center' },
  woodSliderTrack: {
    height: 28,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#9A5A32',
    justifyContent: 'center',
  },
  woodSliderKnob: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    backgroundColor: 'rgba(255,245,230,0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardCenter: { alignItems: 'center', justifyContent: 'center', position: 'relative' },
  emotePop: {
    position: 'absolute',
    alignItems: 'center',
    backgroundColor: 'rgba(24,10,4,0.88)',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: '#FACC15',
  },
  emotePopEmoji: { fontSize: 38 },
  emotePopName: { color: '#FDE047', fontSize: 11, fontWeight: '800' },
  bottomArenaRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  emoteRow: { flexDirection: 'row', gap: 8 },
  emoteMini: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldMenuBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 3,
    borderColor: '#FEF9C3',
    overflow: 'hidden',
    shadowColor: '#FACC15',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 12,
    elevation: 10,
  },
  goldMenuGrad: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  menuModal: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 22,
    padding: 20,
    gap: 10,
    borderWidth: 2,
    borderColor: '#FACC15',
  },
  menuModalTitle: { color: '#FEF08A', fontSize: 22, fontWeight: '900', textAlign: 'center', marginBottom: 4 },
  menuOptGreen: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#16A34A', alignItems: 'center' },
  menuOptGold: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#FACC15', alignItems: 'center' },
  menuOptRed: { paddingVertical: 13, borderRadius: 12, backgroundColor: '#991B1B', alignItems: 'center' },
  menuOptTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  winCard: {
    width: '100%',
    borderRadius: 26,
    padding: 26,
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderColor: '#FACC15',
  },
  winEyebrow: { color: '#FDE047', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  winTitle: { color: '#FFF8ED', fontSize: 26, fontWeight: '800', fontFamily: SERIF, textAlign: 'center' },
  winReason: { color: '#FDE6C4', fontSize: 13, textAlign: 'center' },
  winBtnRow: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 10 },
  winBtnGhost: { flex: 1, height: 46, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  winBtnGhostText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  winBtnPrimary: { flex: 1.4, height: 46, borderRadius: 14, backgroundColor: '#22C55E', alignItems: 'center', justifyContent: 'center' },
  winBtnPrimaryText: { color: '#052E16', fontSize: 15, fontWeight: '900' },
});
