import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  Animated,
  AppState,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useHighRefreshRateForGame } from '@/modules/adaptive-performance';
import { useCarrom } from '@/context/CarromContext';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { useProfilePhoto } from '@/services/profile/profilePhotoStore';
import { usePartnerAvatar } from '@/services/profile/profileAvatarSync';
import { PRIMARY_PERMANENT_DISPLAY_NAME } from '@/services/sync/privateSpaceModel';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';
import { GameInviteStatusBar } from '@/components/games/GameInviteStatusBar';
import { GameRoomModal } from '@/components/games/GameRoomModal';
import { MatchPalettePicker } from '@/components/games/MatchPalettePicker';
import {
  applyRoomPaletteIfNewer,
  getMatchPalettePrefsSync,
  saveMatchPalettePrefs,
  useMatchPalette,
} from '@/services/games/gamePaletteStore';
import type { TunedPuckPaletteId } from '@/services/games/gamePuckPalettes';
import {
  attachMatchPalette,
  createActionWatchdog,
  extractRoomMatchPalette,
  shouldAcceptRoomSnapshot,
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
import {
  CARROM_BOARD_THEMES,
  CarromBoardView,
  type CarromBoardThemeId,
  type CarromBoardViewHandle,
} from '@/components/carrom/CarromBoardView';
import { CarromEquipmentView } from '@/components/carrom/CarromEquipmentView';
import { MiniModeBoardIcon, StrikerDiscSvg } from '@/components/carrom/CarromArtwork';
import {
  CARROM_POWERS,
  CARROM_STRIKERS,
  CARROM_TRAILS,
  createDefaultEquipmentState,
  getStrikerStats,
  loadCarromEquipment,
  resolvePuckAppearance,
  saveCarromEquipment,
  type CarromEquipmentState,
} from '@/services/carrom/carromEquipment';
import {
  BASELINE_MAX_X,
  BASELINE_MIN_X,
  CARROM_MODES,
  MAX_LAUNCH_SPEED,
  clampStrikerX,
  computeAiShot,
  createInitialGameState,
  findNearestValidStrikerX,
  getBaselineY,
  getSeatPieceColor,
  isStrikerPlacementValid,
  resolveCarromTurn,
  type CarromAiDifficulty,
  type CarromGameState,
  type CarromMode,
  type CarromSeat,
} from '@/services/carrom/carromEngine';

type PlayType = 'online' | 'ai' | 'local';

const QUICK_EMOTES = ['🔥', '👏', '😂', '❤️', '😍'] as const;
const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

/**
 * Authoritative turn-owner check used across UI, slider handlers, and board shot handler.
 * Never allows a human to control the Bot's striker, an opponent's online striker,
 * or any striker while physics are running.
 */
function canSeatControlInput(
  state: CarromGameState | null,
  sliderOwnerSeat: CarromSeat,
  playType: PlayType | null,
  localSeat: CarromSeat,
): boolean {
  if (!state || state.phase !== 'aiming' || !playType) return false;
  if (state.turn !== sliderOwnerSeat) return false;
  if (playType === 'local') return true;
  if (playType === 'ai') return sliderOwnerSeat === 0;
  return sliderOwnerSeat === localSeat;
}

/**
 * Strict, zero-leak wooden striker slider with multitouch rejection and explicit
 * disabled guards on every PanResponder phase (including Release & Terminate).
 */
const CarromWoodenSlider = React.memo(function CarromWoodenSlider({
  value,
  disabled,
  invalid,
  width,
  ownerSeat,
  strikerId,
  onSlideLive,
  onChange,
}: {
  value: number;
  disabled: boolean;
  invalid: boolean;
  width: number;
  ownerSeat: CarromSeat;
  strikerId: string;
  onSlideLive?: (ownerSeat: CarromSeat, nextVisualX: number) => void;
  onChange: (ownerSeat: CarromSeat, nextVisualX: number) => void;
}) {
  const pad = 20;
  const innerW = Math.max(140, width - pad * 2);
  const currentValRef = useRef(clampStrikerX(value));
  currentValRef.current = clampStrikerX(value);

  const valToLeft = (v: number) => {
    const r = (clampStrikerX(v) - BASELINE_MIN_X) / (BASELINE_MAX_X - BASELINE_MIN_X);
    return pad + r * innerW - 19;
  };
  const knobXSV = useSharedValue(valToLeft(value));

  useEffect(() => {
    if (dragStartRef.current.dragging) return;
    const r = (clampStrikerX(value) - BASELINE_MIN_X) / (BASELINE_MAX_X - BASELINE_MIN_X);
    knobXSV.value = withTiming(pad + r * innerW - 19, {
      duration: 95,
      easing: Easing.out(Easing.cubic),
    });
  }, [innerW, knobXSV, value]);

  const knobAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: knobXSV.value }],
  }));

  const dragStartRef = useRef<{ pageX: number; startVal: number; dragging: boolean }>({
    pageX: 0,
    startVal: 500,
    dragging: false,
  });
  const propsRef = useRef({ disabled, innerW, ownerSeat, onSlideLive, onChange });
  propsRef.current = { disabled, innerW, ownerSeat, onSlideLive, onChange };

  // Cancel dragging immediately if slider gets disabled mid-gesture
  useEffect(() => {
    if (disabled && dragStartRef.current.dragging) {
      dragStartRef.current.dragging = false;
    }
  }, [disabled]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (evt) =>
          !propsRef.current.disabled && evt.nativeEvent.touches.length === 1,
        onMoveShouldSetPanResponder: (evt) =>
          !propsRef.current.disabled && evt.nativeEvent.touches.length === 1,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          if (propsRef.current.disabled || evt.nativeEvent.touches.length > 1) return;
          dragStartRef.current = {
            pageX: evt.nativeEvent.pageX,
            startVal: currentValRef.current,
            dragging: true,
          };
        },
        onPanResponderMove: (evt) => {
          if (propsRef.current.disabled || !dragStartRef.current.dragging) return;
          if (evt.nativeEvent.touches.length > 1) {
            dragStartRef.current.dragging = false;
            return;
          }
          const dx = evt.nativeEvent.pageX - dragStartRef.current.pageX;
          const range = BASELINE_MAX_X - BASELINE_MIN_X;
          const nextVisualX = clampStrikerX(
            dragStartRef.current.startVal + (dx / Math.max(propsRef.current.innerW, 1)) * range,
          );
          currentValRef.current = nextVisualX;
          const ratio = (nextVisualX - BASELINE_MIN_X) / range;
          knobXSV.value = 20 + ratio * propsRef.current.innerW - 19;
          propsRef.current.onSlideLive?.(propsRef.current.ownerSeat, nextVisualX);
        },
        onPanResponderRelease: () => {
          const wasDragging = dragStartRef.current.dragging;
          dragStartRef.current.dragging = false;
          if (!wasDragging || propsRef.current.disabled) return;
          propsRef.current.onChange(propsRef.current.ownerSeat, currentValRef.current);
        },
        onPanResponderTerminate: () => {
          const wasDragging = dragStartRef.current.dragging;
          dragStartRef.current.dragging = false;
          if (!wasDragging || propsRef.current.disabled) return;
          propsRef.current.onChange(propsRef.current.ownerSeat, currentValRef.current);
        },
      }),
    [knobXSV],
  );

  return (
    <View
      style={[styles.woodSliderOuter, { width, opacity: disabled ? 0.36 : 1 }]}
      pointerEvents={disabled ? 'none' : 'auto'}
      {...pan.panHandlers}
    >
      <LinearGradient colors={['#6D3418', '#4A1E0A', '#6D3418']} style={styles.woodSliderTrack}>
        <Reanimated.View
          pointerEvents="none"
          style={[
            styles.woodSliderKnob,
            {
              left: 0,
              borderColor: invalid ? '#EF4444' : '#FEF3C7',
            },
            knobAnimStyle,
          ]}
        >
          <StrikerDiscSvg id={strikerId} size={32} />
        </Reanimated.View>
      </LinearGradient>
    </View>
  );
});

function CarromScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const carrom = useCarrom();
  const privateSpace = useOptionalPrivateSpace();
  const myPhoto = useProfilePhoto();
  const partnerAvatar = usePartnerAvatar();

  const myDisplayName = useMemo(() => {
    const id = privateSpace?.identity;
    if (id?.role === 'primary') return PRIMARY_PERMANENT_DISPLAY_NAME;
    return (
      privateSpace?.myDisplayName?.trim() ||
      privateSpace?.pairIdentity?.pairedPermanentName ||
      'You'
    );
  }, [privateSpace?.identity, privateSpace?.myDisplayName, privateSpace?.pairIdentity?.pairedPermanentName]);

  const [hubTab, setHubTab] = useState<'play' | 'powers' | 'gear'>('play');
  const lastTabSwitchAtRef = useRef(0);
  const switchHubTab = useCallback((next: 'play' | 'powers' | 'gear') => {
    const now = Date.now();
    if (now - lastTabSwitchAtRef.current < 120) return;
    lastTabSwitchAtRef.current = now;
    setHubTab(next);
  }, []);
  const [equipment, setEquipment] = useState<CarromEquipmentState>(() => createDefaultEquipmentState());
  const [aiDifficulty, setAiDifficulty] = useState<CarromAiDifficulty>('medium');
  const [boardTheme, setBoardTheme] = useState<CarromBoardThemeId>('classic');
  const [lobbyMode, setLobbyMode] = useState<CarromMode>('carrom');
  const [playType, setPlayType] = useState<PlayType | null>(null);
  const [gameState, setGameState] = useState<CarromGameState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastAnim = useRef(new Animated.Value(0)).current;
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());
  const [floatingEmote, setFloatingEmote] = useState<{ emoji: string; name: string } | null>(null);
  const emoteAnim = useRef(new Animated.Value(0)).current;

  // Persisted online room state
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [opponentCosmetics, setOpponentCosmetics] = useState<{ strikerId?: string; puckId?: string; rev?: number }>({});
  const [remoteAimPreview, setRemoteAimPreview] = useState<{
    active: boolean;
    aimDx: number;
    aimDy: number;
    powerRatio: number;
    strikerX?: number;
  } | null>(null);
  const aimPreviewThrottleRef = useRef(0);
  const cosmeticRevRef = useRef(0);
  const opponentCosmeticRevRef = useRef(-1);
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('carrom');
  const [roomSeat, setRoomSeat] = useState<CarromSeat>(0);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const boardRef = useRef<CarromBoardViewHandle | null>(null);
  const isSimulatingRef = useRef(false);
  const shotWatchdogRef = useRef(createActionWatchdog());
  const botWatchdogRef = useRef(createActionWatchdog());
  const stallRecoveryRef = useRef(createActionWatchdog());
  const shootingStartedAtRef = useRef(0);
  const settledShotIdsRef = useRef<Set<number>>(new Set());
  const pendingBoardSyncRef = useRef<CarromGameState | null>(null);
  const pendingSettleStateRef = useRef<CarromGameState | null>(null);
  const settleRetryInFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const appActiveRef = useRef(true);
  const strikerSyncThrottleRef = useRef(0);
  const activeStateRef = useRef<CarromGameState | null>(null);
  activeStateRef.current = gameState;
  const activeMatchRef = useRef(carrom.activeOnlineMatch);
  activeMatchRef.current = carrom.activeOnlineMatch;
  const activeRoomRef = useRef<GameRoomRow | null>(activeRoom);
  activeRoomRef.current = activeRoom;
  const startedMatchIdRef = useRef<string | null>(null);
  const playTypeRef = useRef<PlayType | null>(playType);
  playTypeRef.current = playType;
  const lastRemoteSeqRef = useRef(0);
  const seenShotSeqRef = useRef<Set<string>>(new Set());
  const recordedWinRef = useRef(false);

  const localSeat: CarromSeat =
    playType === 'online'
      ? activeRoom
        ? roomSeat
        : carrom.activeOnlineMatch?.localSeat ?? 0
      : 0;
  const flipBoard = playType === 'online' && localSeat === 1;
  const flipBoardRef = useRef(flipBoard);
  flipBoardRef.current = flipBoard;
  const activeOnlineMatchId = activeRoom?.id ?? carrom.activeOnlineMatch?.matchId ?? null;

  useEffect(() => {
    mountedRef.current = true;
    void loadGameSfxMuted().then(setSfxMuted);
    void loadCarromEquipment().then((eq) => {
      setEquipment(eq);
      if (eq.equippedArenaId) setBoardTheme(eq.equippedArenaId);
    });
    const sub = AppState.addEventListener('change', (s) => {
      appActiveRef.current = s === 'active';
    });
    return () => {
      mountedRef.current = false;
      sub.remove();
      shotWatchdogRef.current.disarm();
      botWatchdogRef.current.disarm();
      stallRecoveryRef.current.disarm();
      isSimulatingRef.current = false;
      boardRef.current?.cancelShotSimulation();
    };
  }, []);

  const updateEquipment = useCallback((updater: (prev: CarromEquipmentState) => CarromEquipmentState) => {
    setEquipment((prev) => {
      const next = updater(prev);
      void saveCarromEquipment(next);
      return next;
    });
  }, []);

  const handleEquipStriker = useCallback((id: string) => {
    playGameSfx('ui_tap', 0.4, 30);
    updateEquipment((prev) => ({ ...prev, equippedStrikerId: id }));
  }, [updateEquipment]);

  const handleUpgradeStriker = useCallback((id: string) => {
    const def = CARROM_STRIKERS.find((s) => s.id === id);
    if (!def) return;
    playGameSfx('ui_tap', 0.55, 30);
    updateEquipment((prev) => {
      const curLv = prev.strikerLevels[id] ?? 1;
      if (curLv >= def.maxLevel) return prev;
      const nextPower = prev.collectionPower + def.powerGainPerUpgrade;
      const autoUnlocked = CARROM_POWERS.filter((pw) => nextPower >= pw.requiredPower).map((pw) => pw.id);
      return {
        ...prev,
        strikerLevels: { ...prev.strikerLevels, [id]: curLv + 1 },
        collectionPower: nextPower,
        unlockedPowerIds: Array.from(new Set([...prev.unlockedPowerIds, ...autoUnlocked])),
      };
    });
  }, [updateEquipment]);

  const handleEquipPower = useCallback((id: string) => {
    playGameSfx('ui_tap', 0.4, 30);
    updateEquipment((prev) => ({ ...prev, equippedPowerId: id }));
  }, [updateEquipment]);

  const handleUnlockPowerFree = useCallback((id: string) => {
    playGameSfx('ui_tap', 0.55, 30);
    updateEquipment((prev) => ({
      ...prev,
      unlockedPowerIds: Array.from(new Set([...prev.unlockedPowerIds, id])),
      equippedPowerId: id,
    }));
  }, [updateEquipment]);

  const handleEquipPuck = useCallback((id: string) => {
    playGameSfx('ui_tap', 0.4, 30);
    updateEquipment((prev) => ({ ...prev, equippedPuckId: id }));
  }, [updateEquipment]);

  const handleEquipTrail = useCallback((id: string) => {
    playGameSfx('ui_tap', 0.4, 30);
    updateEquipment((prev) => ({ ...prev, equippedTrailId: id }));
  }, [updateEquipment]);

  // Immediately broadcast our authoritative seat cosmetics whenever entering/reconnecting a room
  // or equipping a different striker/puck so both devices ALWAYS render identical seat appearances.
  useEffect(() => {
    if (playType !== 'online' || !activeOnlineMatchId) return;
    cosmeticRevRef.current += 1;
    carrom.sendCosmetics({
      matchId: activeOnlineMatchId,
      seat: localSeat,
      strikerId: equipment.equippedStrikerId,
      puckId: equipment.equippedPuckId,
      arenaId: boardTheme,
      rev: cosmeticRevRef.current,
    });
  }, [
    activeOnlineMatchId,
    boardTheme,
    carrom,
    equipment.equippedPuckId,
    equipment.equippedStrikerId,
    localSeat,
    playType,
  ]);

  const handleEquipPocket = useCallback((id: string) => {
    playGameSfx('ui_tap', 0.4, 30);
    updateEquipment((prev) => ({ ...prev, equippedPocketId: id }));
  }, [updateEquipment]);

  const equippedStriker = useMemo(
    () => CARROM_STRIKERS.find((s) => s.id === equipment.equippedStrikerId) ?? CARROM_STRIKERS[0],
    [equipment.equippedStrikerId],
  );
  const equippedPower = useMemo(
    () => CARROM_POWERS.find((p) => p.id === equipment.equippedPowerId) ?? null,
    [equipment.equippedPowerId],
  );
  const equippedStats = useMemo(
    () => getStrikerStats(equippedStriker, equipment.strikerLevels[equippedStriker.id] ?? 1, equippedPower),
    [equippedPower, equippedStriker, equipment.strikerLevels],
  );
  void resolvePuckAppearance;

  const handleSelectPalette = useCallback(
    (nextPaletteId: TunedPuckPaletteId, nextSwapped: boolean) => {
      playGameSfx('ui_tap', 0.38, 30);
      const rev = Date.now();
      setLocalMatchPalette(nextPaletteId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextPaletteId, swapped: nextSwapped, rev }, 'carrom');
      carrom.sendPaletteChange({
        type: 'palette_changed',
        paletteId: nextPaletteId,
        swapped: nextSwapped,
        matchId: activeOnlineMatchId ?? undefined,
        roomId: activeRoomRef.current?.id,
        rev,
      });
      const liveRoom = activeRoomRef.current;
      if (liveRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
        void updateGameRoomPalette({
          vaultId: privateSpace.identity.vaultId,
          deviceId: privateSpace.identity.deviceId,
          roomId: liveRoom.id,
          paletteId: nextPaletteId,
          swapped: nextSwapped,
          rev,
        })
          .then((res) => {
            if (!mountedRef.current) return;
            activeRoomRef.current = res.room;
            setActiveRoom(res.room);
          })
          .catch(() => undefined);
      }
    },
    [activeOnlineMatchId, carrom, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, setLocalMatchPalette],
  );

  // Large, prominent portrait Carrom board sizing
  const boardSize = useMemo(() => {
    const maxByWidth = winW - 8;
    const maxByHeight = winH - insets.top - insets.bottom - 245;
    return Math.max(270, Math.min(maxByWidth, maxByHeight, 460));
  }, [insets.bottom, insets.top, winH, winW]);

  const playerNames: [string, string] = useMemo(() => {
    if (playType === 'online') {
      if (activeRoom) {
        return [activeRoom.host_name, activeRoom.guest_name ?? 'Opponent'];
      }
      if (carrom.activeOnlineMatch) {
        return [carrom.activeOnlineMatch.hostName, carrom.activeOnlineMatch.guestName];
      }
    }
    if (playType === 'ai') return [myDisplayName, `Bot (${aiDifficulty.toUpperCase()})`];
    return [myDisplayName, 'Player 2'];
  }, [activeRoom, aiDifficulty, carrom.activeOnlineMatch, myDisplayName, playType]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    toastAnim.setValue(0);
    Animated.spring(toastAnim, {
      toValue: 1,
      friction: 7,
      tension: 110,
      useNativeDriver: true,
    }).start();
  }, [toastAnim]);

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

  // Auto-enter online match when authoritative backend match reaches GAME_STARTED
  useEffect(() => {
    const online = carrom.activeOnlineMatch;
    if (!online) {
      startedMatchIdRef.current = null;
      return;
    }
    if (startedMatchIdRef.current === online.matchId) return;
    startedMatchIdRef.current = online.matchId;
    isSimulatingRef.current = false;
    boardRef.current?.cancelShotSimulation();
    recordedWinRef.current = false;
    seenShotSeqRef.current.clear();
    setRoomSeat(online.localSeat);
    if (online.authoritativeRoom) {
      activeRoomRef.current = online.authoritativeRoom;
      setActiveRoom(online.authoritativeRoom);
      lastRemoteSeqRef.current = online.authoritativeRoom.seq;
      const roomPal = extractRoomMatchPalette(online.authoritativeRoom);
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: online.authoritativeRoom.id, gameType: 'carrom' });
    } else {
      activeRoomRef.current = null;
      setActiveRoom(null);
    }
    setPlayType('online');
    const existingPieces = online.authoritativeRoom?.state_json?.pieces;
    if (Array.isArray(existingPieces) && existingPieces.length > 0) {
      setGameState(online.authoritativeRoom!.state_json as unknown as CarromGameState);
    } else {
      setGameState(createInitialGameState(online.mode, 0));
    }
    showToast(`${online.hostName} vs ${online.guestName} · Live!`);
  }, [carrom.activeOnlineMatch, showToast]);

  // Manual & automatic snapshot resync helper for long-distance recovery
  const resyncOnlineRoom = useCallback(
    async (force = false) => {
      const liveRoom = activeRoomRef.current;
      const vId = privateSpace?.identity?.vaultId;
      const dId = privateSpace?.identity?.deviceId;
      if (!liveRoom || !vId || !dId) return;
      try {
        const res = await syncGameRoom({ vaultId: vId, deviceId: dId, roomId: liveRoom.id });
        if (!mountedRef.current) return;
        setReconnecting(false);
        activeRoomRef.current = res.room;
        setActiveRoom(res.room);
        const roomPal = extractRoomMatchPalette(res.room);
        if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'carrom' });
        const remoteState = res.room.state_json as unknown as CarromGameState | undefined;
        if (remoteState && Array.isArray(remoteState.pieces) && remoteState.pieces.length > 0) {
          const localCur = activeStateRef.current;
          const canAccept = shouldAcceptRoomSnapshot({
            localSeq: lastRemoteSeqRef.current,
            remoteSeq: res.room.seq,
            localPhase: localCur?.phase,
            remotePhase: remoteState.phase,
            localShotSeq: localCur?.shotSeq,
            remoteShotSeq: remoteState.shotSeq,
            isSimulating: !force && isSimulatingRef.current,
            force,
          });
          if (canAccept) {
            shotWatchdogRef.current.disarm();
            stallRecoveryRef.current.disarm();
            isSimulatingRef.current = false;
            pendingBoardSyncRef.current = null;
            boardRef.current?.cancelShotSimulation();
            lastRemoteSeqRef.current = res.room.seq;
            // Never trap players on a stale server 'shooting' snapshot after a manual/auto resync.
            const safeState: CarromGameState =
              remoteState.phase === 'shooting'
                ? { ...remoteState, phase: 'aiming' }
                : remoteState;
            setGameState(safeState);
            if (force) showToast('Synced with partner!');
          }
        }
      } catch {
        if (mountedRef.current) {
          setReconnecting(true);
          if (force) showToast('Could not reach server — retrying…');
        }
      }
    },
    [privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, showToast],
  );

  // Heartbeat, reconnect & AppState resume recovery for persisted room matches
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
          if (roomPal) applyRoomPaletteIfNewer(roomPal);
          const remoteState = res.room.state_json as unknown as CarromGameState | undefined;
          const pendingSettle = pendingSettleStateRef.current;
          if (
            pendingSettle &&
            !settleRetryInFlightRef.current &&
            remoteState &&
            (remoteState.phase === 'shooting' || (remoteState.shotSeq ?? 0) < pendingSettle.shotSeq)
          ) {
            settleRetryInFlightRef.current = true;
            const retryPal = attachMatchPalette(
              pendingSettle as unknown as Record<string, unknown>,
              getMatchPalettePrefsSync(),
            );
            void sendGameRoomActionWithRetry({
              vaultId,
              deviceId,
              roomId,
              actionType: 'settle',
              expectedSeq: res.room.seq,
              idempotencyKey: makeIdempotencyKey(`carrom-settle-${pendingSettle.shotSeq}`),
              payload: {
                nextState: retryPal,
                winnerLabel:
                  pendingSettle.winner === 'draw'
                    ? 'Draw'
                    : playerNames[pendingSettle.winner ?? 0],
              },
            })
              .then((retryRes) => {
                if (!mountedRef.current) return;
                pendingSettleStateRef.current = null;
                activeRoomRef.current = retryRes.room;
                setActiveRoom(retryRes.room);
                lastRemoteSeqRef.current = retryRes.room.seq;
              })
              .catch(() => undefined)
              .finally(() => {
                settleRetryInFlightRef.current = false;
              });
          }
          const localCur = activeStateRef.current;
          if (
            remoteState &&
            Array.isArray(remoteState.pieces) &&
            shouldAcceptRoomSnapshot({
              localSeq: lastRemoteSeqRef.current,
              remoteSeq: res.room.seq,
              localPhase: localCur?.phase,
              remotePhase: remoteState.phase,
              localShotSeq: localCur?.shotSeq,
              remoteShotSeq: remoteState.shotSeq,
              isSimulating: isSimulatingRef.current,
            })
          ) {
            lastRemoteSeqRef.current = res.room.seq;
            if (remoteState.phase !== 'shooting') {
              shotWatchdogRef.current.disarm();
              stallRecoveryRef.current.disarm();
              isSimulatingRef.current = false;
              pendingBoardSyncRef.current = null;
              boardRef.current?.cancelShotSimulation();
              if (pendingSettle && remoteState.shotSeq >= pendingSettle.shotSeq) {
                pendingSettleStateRef.current = null;
              }
            }
            setGameState(remoteState);
          }
        })
        .catch(() => {
          if (mountedRef.current) setReconnecting(true);
        });
    };
    tick();
    const interval = setInterval(tick, 4000);
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void resyncOnlineRoom(false);
      }
    });
    return () => {
      clearInterval(interval);
      appSub.remove();
    };
  }, [activeRoom?.id, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, resyncOnlineRoom]);

  // Stall recovery watchdog: if stuck in 'shooting' ('Rolling...') without an active
  // simulation for >3s, auto-resync or deterministically unlock back to 'aiming'.
  useEffect(() => {
    if (!gameState || gameState.phase !== 'shooting') {
      stallRecoveryRef.current.disarm();
      return;
    }
    stallRecoveryRef.current.arm(3200, () => {
      if (!mountedRef.current || isSimulatingRef.current) return;
      if (playTypeRef.current === 'online' && activeRoomRef.current) {
        void resyncOnlineRoom(true);
      } else {
        setGameState((prev) => (prev && prev.phase === 'shooting' ? { ...prev, phase: 'aiming' } : prev));
      }
    });
    return () => {
      stallRecoveryRef.current.disarm();
    };
  }, [gameState?.phase, gameState?.shotSeq, resyncOnlineRoom]);

  const runShotSimulation = useCallback(
    (initialState: CarromGameState, strikerX: number, vx: number, vy: number, isLocalShooter: boolean) => {
      shotWatchdogRef.current.disarm();
      boardRef.current?.cancelShotSimulation();
      const clampedX = clampStrikerX(strikerX);
      const shootingState: CarromGameState = {
        ...initialState,
        strikerX: clampedX,
        phase: 'shooting',
      };
      const targetShotSeq = initialState.shotSeq;
      let didSettle = false;
      shootingStartedAtRef.current = Date.now();
      isSimulatingRef.current = true;
      pendingBoardSyncRef.current = null;
      setRemoteAimPreview(null);
      setGameState(shootingState);
      playGameSfx('carrom_shot', 0.72, 80);

      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      }

      const finalizeShot = (settledPieces: typeof initialState.pieces, pocketedIds: string[], fromWatchdog = false) => {
        if (didSettle || !mountedRef.current) return;
        didSettle = true;
        shotWatchdogRef.current.disarm();
        if (fromWatchdog) {
          boardRef.current?.cancelShotSimulation();
        }
        isSimulatingRef.current = false;
        settledShotIdsRef.current.add(targetShotSeq);

        const deferredSync = pendingBoardSyncRef.current;
        pendingBoardSyncRef.current = null;
        const localResolved = resolveCarromTurn(
          shootingState,
          settledPieces,
          pocketedIds,
        );
        const nextState =
          !isLocalShooter && deferredSync && deferredSync.shotSeq >= localResolved.nextState.shotSeq
            ? deferredSync
            : localResolved.nextState;
        const banner = nextState.lastBanner ?? localResolved.summary.banner;
        setGameState(nextState);
        if (banner) showToast(banner);
        else if (fromWatchdog) showToast('Turn settled');

        if (nextState.phase === 'gameover' && !recordedWinRef.current) {
          recordedWinRef.current = true;
          playGameSfx('victory', 0.9, 20);
          if (playTypeRef.current === 'online') {
            if (nextState.winner === 'draw') {
              void recordArcadeMatchWin('carrom', 'draw');
            } else {
              const winName = (playerNames[nextState.winner ?? 0] ?? '').toLowerCase();
              const key = winName.includes('arya') ? 'arya' : 'anup';
              void recordArcadeMatchWin('carrom', key);
            }
          }
        }

        if (isLocalShooter && playTypeRef.current === 'online') {
          const liveRoom = activeRoomRef.current;
          const curPal = getMatchPalettePrefsSync();
          const stateWithPalette = attachMatchPalette(
            nextState as unknown as Record<string, unknown>,
            curPal,
          );
          if (liveRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
            void sendGameRoomActionWithRetry({
              vaultId: privateSpace.identity.vaultId,
              deviceId: privateSpace.identity.deviceId,
              roomId: liveRoom.id,
              actionType: 'settle',
              expectedSeq: liveRoom.seq,
              idempotencyKey: makeIdempotencyKey(`carrom-settle-${nextState.shotSeq}`),
              payload: {
                nextState: stateWithPalette,
                winnerLabel: nextState.winner === 'draw' ? 'Draw' : playerNames[nextState.winner ?? 0],
              },
            })
              .then((res) => {
                if (!mountedRef.current) return;
                pendingSettleStateRef.current = null;
                activeRoomRef.current = res.room;
                setActiveRoom(res.room);
                lastRemoteSeqRef.current = res.room.seq;
                if (res.conflict && Array.isArray(res.room.state_json?.pieces)) {
                  const srv = res.room.state_json as unknown as CarromGameState;
                  if (srv.phase !== 'shooting') {
                    setGameState(srv);
                  }
                }
              })
              .catch(() => {
                // Retain pending settled state so the next heartbeat finishes committing to server.
                pendingSettleStateRef.current = nextState;
              });
          }
          const liveSyncId = activeMatchRef.current?.matchId ?? activeRoomRef.current?.id;
          if (liveSyncId) {
            carrom.sendBoardSync({
              matchId: liveSyncId,
              state: nextState,
            });
          }
        }
      };

      // Hard settlement watchdog (6.5s max): guarantees neither phone can ever freeze on `Rolling...`
      shotWatchdogRef.current.arm(6500, () => {
        if (didSettle || !mountedRef.current) return;
        const liveCaptured = boardRef.current?.getCurrentPieces();
        const basePieces = liveCaptured && liveCaptured.length > 0 ? liveCaptured : initialState.pieces;
        const safePieces = basePieces.map((p) =>
          p.kind === 'striker'
            ? { ...p, x: clampedX, y: getBaselineY(initialState.turn), vx: 0, vy: 0 }
            : { ...p, vx: 0, vy: 0 },
        );
        const alreadyPocketedIds = new Set(
          initialState.pieces.filter((p) => p.pocketed).map((p) => p.id),
        );
        const newlyPocketedIds = safePieces
          .filter((p) => p.pocketed && !alreadyPocketedIds.has(p.id))
          .map((p) => p.id);
        if (!isLocalShooter && playTypeRef.current === 'online' && activeRoomRef.current) {
          void resyncOnlineRoom(true);
        }
        finalizeShot(safePieces, newlyPocketedIds, true);
      });

      boardRef.current?.startShotSimulation(
        initialState.pieces,
        clampedX,
        initialState.turn,
        vx,
        vy,
        flipBoard,
        {
          onCoinHit: (_bx, _by, strength) => {
            playGameSfx('carrom_hit', Math.min(0.8, 0.25 + strength * 0.55), 55);
          },
          onWallHit: () => {
            playGameSfx('carrom_hit', 0.35, 80);
          },
          onPocket: (pieceId) => {
            const pkPiece = initialState.pieces.find((p) => p.id === pieceId);
            playGameSfx(pkPiece?.kind === 'queen' ? 'queen' : 'pocket', 0.85, 60);
            if (Platform.OS !== 'web') {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
            }
          },
          onSettled: (settledPieces, pocketedIds) => {
            finalizeShot(settledPieces, pocketedIds, false);
          },
        },
      );
    },
    [carrom, flipBoard, playerNames, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, resyncOnlineRoom, showToast],
  );

  // Register realtime online handlers
  useEffect(() => {
    return carrom.registerMatchHandlers({
      onRemoteStrikerMove: (ev) => {
        const match = activeMatchRef.current;
        const room = activeRoomRef.current;
        const idOk = (match && ev.matchId === match.matchId) || (room && ev.matchId === room.id);
        if (!idOk) return;
        const sx = clampStrikerX(ev.strikerX);
        boardRef.current?.syncStrikerXDirect(sx, ev.seat, flipBoardRef.current);
        setGameState((prev) => {
          if (!prev || prev.phase !== 'aiming' || prev.turn !== ev.seat) return prev;
          return {
            ...prev,
            strikerX: sx,
            pieces: prev.pieces.map((p) =>
              p.kind === 'striker' ? { ...p, x: sx, y: getBaselineY(ev.seat) } : p,
            ),
          };
        });
      },
      onRemoteAimPreview: (ev) => {
        const match = activeMatchRef.current;
        const room = activeRoomRef.current;
        const idOk = (match && ev.matchId === match.matchId) || (room && ev.matchId === room.id);
        if (!idOk || ev.seat === localSeat) return;
        const liveX = ev.strikerX !== undefined ? clampStrikerX(ev.strikerX) : undefined;
        if (liveX !== undefined) {
          boardRef.current?.syncStrikerXDirect(liveX, ev.seat, flipBoardRef.current);
        }
        setRemoteAimPreview(
          ev.active
            ? {
                active: true,
                aimDx: ev.aimDx,
                aimDy: ev.aimDy,
                powerRatio: ev.powerRatio,
                strikerX: liveX,
              }
            : null,
        );
      },
      onRemotePaletteChange: (ev) => {
        const curRoom = activeRoomRef.current;
        const curMatch = activeMatchRef.current;
        const matchesRoom =
          (!ev.matchId && !ev.roomId) ||
          (curRoom && ev.roomId === curRoom.id) ||
          (curMatch && ev.matchId === curMatch.matchId);
        if (!matchesRoom) return;
        applyRoomPaletteIfNewer(
          { paletteId: ev.paletteId, swapped: ev.swapped, rev: ev.rev },
          { roomId: ev.roomId ?? curRoom?.id ?? curMatch?.matchId },
        );
      },
      onRemoteShot: (ev) => {
        const match = activeMatchRef.current;
        const room = activeRoomRef.current;
        const cur = activeStateRef.current;
        const idOk = (match && ev.matchId === match.matchId) || (room && ev.matchId === room.id);
        if (!idOk || !cur) return;
        const shotKey = ev.shotId || `${ev.matchId}:${ev.seq}:${ev.seat}`;
        if (seenShotSeqRef.current.has(shotKey)) return;
        seenShotSeqRef.current.add(shotKey);
        if (typeof ev.seq === 'number' && ev.seq > 0 && ev.seq <= cur.shotSeq) return;
        if (ev.seat !== cur.turn || cur.phase !== 'aiming') return;
        if (ev.strikerId || ev.puckId) {
          setOpponentCosmetics((prev) => ({
            strikerId: ev.strikerId ?? prev.strikerId,
            puckId: ev.puckId ?? prev.puckId,
            rev: Math.max(prev.rev ?? 0, ev.seq),
          }));
        }
        runShotSimulation(cur, ev.strikerX, ev.vx, ev.vy, false);
      },
      onRemoteCosmetics: (ev) => {
        const match = activeMatchRef.current;
        const room = activeRoomRef.current;
        const idOk = (match && ev.matchId === match.matchId) || (room && ev.matchId === room.id);
        if (!idOk) return;
        if (ev.seat === localSeat) return;
        if (ev.rev < opponentCosmeticRevRef.current) return;
        opponentCosmeticRevRef.current = ev.rev;
        setOpponentCosmetics({ strikerId: ev.strikerId, puckId: ev.puckId, rev: ev.rev });
        if (
          ev.seat === 0 &&
          (ev.arenaId === 'classic' ||
            ev.arenaId === 'royal' ||
            ev.arenaId === 'walnut' ||
            ev.arenaId === 'midnight')
        ) {
          setBoardTheme(ev.arenaId);
        }
      },
      onRemoteBoardSync: (ev) => {
        const match = activeMatchRef.current;
        const room = activeRoomRef.current;
        const idOk = (match && ev.matchId === match.matchId) || (room && ev.matchId === room.id);
        if (!idOk) return;
        const cur = activeStateRef.current;
        if (cur && typeof ev.state.shotSeq === 'number' && ev.state.shotSeq < cur.shotSeq) {
          return;
        }
        if (isSimulatingRef.current && cur && ev.state.shotSeq <= cur.shotSeq + 1) {
          pendingBoardSyncRef.current = ev.state;
          return;
        }
        pendingBoardSyncRef.current = null;
        isSimulatingRef.current = false;
        boardRef.current?.cancelShotSimulation();
        setGameState(ev.state);
        if (ev.state.lastBanner) showToast(ev.state.lastBanner);
      },
      onRemoteEmote: (ev) => {
        const match = activeMatchRef.current;
        const room = activeRoomRef.current;
        const idOk = (match && ev.matchId === match.matchId) || (room && ev.matchId === room.id);
        if (!idOk) return;
        showEmote(ev.emoji, ev.fromName);
      },
      onRemoteRematch: (matchId, mode) => {
        const match = activeMatchRef.current;
        const room = activeRoomRef.current;
        const idOk = (match && matchId === match.matchId) || (room && matchId === room.id);
        if (!idOk) return;
        pendingBoardSyncRef.current = null;
        isSimulatingRef.current = false;
        boardRef.current?.cancelShotSimulation();
        recordedWinRef.current = false;
        setGameState(createInitialGameState(mode, 0));
        showToast('Rematch started!');
      },
      onRemoteLeave: (matchId, fromName) => {
        const match = activeMatchRef.current;
        const room = activeRoomRef.current;
        const idOk = (match && matchId === match.matchId) || (room && matchId === room.id);
        if (!idOk) return;
        pendingBoardSyncRef.current = null;
        isSimulatingRef.current = false;
        boardRef.current?.cancelShotSimulation();
        setPlayType(null);
        setGameState(null);
        showToast(`${fromName} left the match.`);
      },
    });
  }, [carrom, runShotSimulation, showEmote, showToast]);

  // Bot turn execution — single source of truth for strikerX, slider thumb, and aim vector + watchdog fallback
  useEffect(() => {
    if (playType !== 'ai' || !gameState || gameState.phase !== 'aiming' || gameState.turn !== 1) {
      botWatchdogRef.current.disarm();
      return;
    }
    let plannedAi: { strikerX: number; vx: number; vy: number };
    try {
      plannedAi = computeAiShot(gameState, 1, aiDifficulty);
    } catch {
      const safeX = findNearestValidStrikerX(gameState.pieces, 500, 1);
      plannedAi = { strikerX: safeX, vx: 0, vy: 920 };
    }
    const legalX = findNearestValidStrikerX(gameState.pieces, plannedAi.strikerX, 1);
    const shotSpeed = Math.hypot(plannedAi.vx, plannedAi.vy) || 1;
    const aimDx = plannedAi.vx / shotSpeed;
    const aimDy = plannedAi.vy / shotSpeed;
    const aimPower = Math.min(0.95, Math.max(0.28, shotSpeed / MAX_LAUNCH_SPEED));

    // Hide aim overlay while repositioning striker so it never floats detached at center.
    setRemoteAimPreview(null);

    const tSlide = setTimeout(() => {
      if (!appActiveRef.current || !mountedRef.current) return;
      boardRef.current?.syncStrikerXDirect(legalX, 1, flipBoardRef.current);
      setGameState((prev) => {
        if (!prev || prev.phase !== 'aiming' || prev.turn !== 1) return prev;
        return {
          ...prev,
          strikerX: legalX,
          pieces: prev.pieces.map((p) =>
            p.kind === 'striker' ? { ...p, x: legalX, y: getBaselineY(1) } : p,
          ),
        };
      });
    }, 140);
    const tAim = setTimeout(() => {
      if (!appActiveRef.current || !mountedRef.current) return;
      setRemoteAimPreview({
        active: true,
        aimDx,
        aimDy,
        powerRatio: aimPower,
        strikerX: legalX,
      });
    }, 320);
    const tShoot = setTimeout(() => {
      if (!appActiveRef.current || !mountedRef.current) return;
      const cur = activeStateRef.current;
      if (!cur || cur.phase !== 'aiming' || cur.turn !== 1) return;
      botWatchdogRef.current.disarm();
      runShotSimulation(cur, legalX, plannedAi.vx, plannedAi.vy, true);
    }, 640);

    // Watchdog: if timers/appState paused during bot turn, execute safe fallback shot.
    botWatchdogRef.current.arm(4500, () => {
      const cur = activeStateRef.current;
      if (!mountedRef.current || !cur || cur.phase !== 'aiming' || cur.turn !== 1) return;
      const fallbackX = findNearestValidStrikerX(cur.pieces, legalX, 1);
      runShotSimulation(cur, fallbackX, plannedAi.vx, plannedAi.vy, true);
    });

    return () => {
      clearTimeout(tSlide);
      clearTimeout(tAim);
      clearTimeout(tShoot);
      botWatchdogRef.current.disarm();
      setRemoteAimPreview(null);
    };
  }, [aiDifficulty, gameState?.phase, gameState?.turn, gameState?.shotSeq, playType, runShotSimulation]);

  useEffect(() => {
    if (!gameState || gameState.phase === 'shooting') return;
    boardRef.current?.syncPiecesDirect(gameState.pieces, flipBoard);
  }, [flipBoard, gameState]);

  const handleStrikerSlideLive = useCallback(
    (ownerSeat: CarromSeat, visualX: number) => {
      const cur = activeStateRef.current;
      if (!canSeatControlInput(cur, ownerSeat, playTypeRef.current, localSeat) || !cur) return;
      const boardX = clampStrikerX(flipBoard ? 1000 - visualX : visualX);
      boardRef.current?.syncStrikerXDirect(boardX, cur.turn, flipBoard);
      if (playTypeRef.current === 'online' && activeOnlineMatchId) {
        const now = Date.now();
        if (now - strikerSyncThrottleRef.current > 65) {
          strikerSyncThrottleRef.current = now;
          carrom.sendStrikerMove(activeOnlineMatchId, localSeat, boardX);
        }
      }
    },
    [activeOnlineMatchId, carrom, flipBoard, localSeat],
  );

  const handleStrikerSlide = useCallback(
    (ownerSeat: CarromSeat, visualX: number) => {
      setGameState((prev) => {
        if (!canSeatControlInput(prev, ownerSeat, playTypeRef.current, localSeat) || !prev) {
          return prev;
        }
        const clamped = clampStrikerX(flipBoard ? 1000 - visualX : visualX);
        if (playTypeRef.current === 'online' && activeOnlineMatchId) {
          carrom.sendStrikerMove(activeOnlineMatchId, localSeat, clamped);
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
    [activeOnlineMatchId, carrom, flipBoard, localSeat],
  );

  const handleAimPreview = useCallback(
    (preview: { active: boolean; aimDx: number; aimDy: number; powerRatio: number; strikerX?: number }) => {
      if (playTypeRef.current !== 'online') return;
      const targetId = activeRoomRef.current?.id ?? carrom.activeOnlineMatch?.matchId;
      if (!targetId) return;
      const now = Date.now();
      if (preview.active && now - aimPreviewThrottleRef.current < 55) return;
      aimPreviewThrottleRef.current = now;
      carrom.sendAimPreview({
        matchId: targetId,
        seat: localSeat,
        ...preview,
      });
    },
    [carrom, localSeat],
  );

  const handleShoot = useCallback(
    (sx: number, vx: number, vy: number) => {
      const cur = activeStateRef.current;
      if (!cur || !canSeatControlInput(cur, cur.turn, playTypeRef.current, localSeat)) return;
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

      if (playTypeRef.current === 'online') {
        if (activeRoomRef.current && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
          const liveRoom = activeRoomRef.current;
          void sendGameRoomActionWithRetry({
            vaultId: privateSpace.identity.vaultId,
            deviceId: privateSpace.identity.deviceId,
            roomId: liveRoom.id,
            actionType: 'shot',
            expectedSeq: liveRoom.seq,
            idempotencyKey: makeIdempotencyKey(`carrom-shot-${cur.shotSeq}`),
            payload: { strikerX: sx, vx, vy },
          })
            .then((res) => {
              if (!mountedRef.current) return;
              activeRoomRef.current = res.room;
              setActiveRoom(res.room);
              lastRemoteSeqRef.current = res.room.seq;
            })
            .catch(() => undefined);
        }
        if (activeOnlineMatchId) {
          const nextSeq = cur.shotSeq + 1;
          carrom.sendShot({
            matchId: activeOnlineMatchId,
            shotId: `${activeOnlineMatchId}:${localSeat}:${nextSeq}:${Date.now().toString(36)}`,
            seq: nextSeq,
            seat: localSeat,
            strikerX: sx,
            vx,
            vy,
            sentAtMs: Date.now(),
            strikerId: equippedStriker.id,
            puckId: equipment.equippedPuckId,
          });
        }
      }

      runShotSimulation(cur, sx, vx, vy, true);
    },
    [activeOnlineMatchId, carrom, equipment.equippedPuckId, equippedStriker.id, localSeat, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, runShotSimulation, showToast],
  );

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
  };

  const startGame = (mode: CarromMode, type: 'ai' | 'local') => {
    playGameSfx('ui_tap', 0.45, 40);
    isSimulatingRef.current = false;
    boardRef.current?.cancelShotSimulation();
    recordedWinRef.current = false;
    seenShotSeqRef.current.clear();
    activeRoomRef.current = null;
    setActiveRoom(null);
    setMenuOpen(false);
    setPlayType(type);
    setGameState(createInitialGameState(mode, 0));
  };

  const handleEnterRoom = useCallback((room: GameRoomRow, seat: 0 | 1) => {
    setRoomModalOpen(false);
    activeRoomRef.current = room;
    setActiveRoom(room);
    setRoomSeat(seat);
    setPlayType('online');
    pendingBoardSyncRef.current = null;
    setRemoteAimPreview(null);
    recordedWinRef.current = false;
    seenShotSeqRef.current.clear();
    lastRemoteSeqRef.current = room.seq;
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal);
    const mode = (room.mode as CarromMode) || 'carrom';
    const rs = room.state_json as unknown as CarromGameState;
    if (rs && Array.isArray(rs.pieces) && rs.pieces.length > 0) {
      setGameState(rs);
    } else {
      setGameState(createInitialGameState(mode, 0));
    }
    showToast(`Room ${room.room_code} · You are ${seat === 0 ? 'P1' : 'P2'}`);
  }, [showToast]);

  const handleExitGame = () => {
    isSimulatingRef.current = false;
    boardRef.current?.cancelShotSimulation();
    setMenuOpen(false);
    const liveRoom = activeRoomRef.current;
    if (liveRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
      void leaveGameRoom({
        vaultId: privateSpace.identity.vaultId,
        deviceId: privateSpace.identity.deviceId,
        roomId: liveRoom.id,
      }).catch(() => undefined);
    }
    activeRoomRef.current = null;
    setActiveRoom(null);
    if (playType === 'online') carrom.clearActiveOnlineMatch(true);
    setPlayType(null);
    setGameState(null);
  };

  const handleRematch = () => {
    if (!gameState) return;
    pendingBoardSyncRef.current = null;
    isSimulatingRef.current = false;
    boardRef.current?.cancelShotSimulation();
    setMenuOpen(false);
    recordedWinRef.current = false;
    seenShotSeqRef.current.clear();
    if (playType === 'online' && activeOnlineMatchId) {
      carrom.sendRematch(activeOnlineMatchId, gameState.mode);
    }
    setGameState(createInitialGameState(gameState.mode, 0));
  };

  // =========================================================================
  // CLEAN, FREE, PROFILE-ONLY CARROM HUB (NO COINS / DIAMONDS / PLAYER LEVEL)
  // =========================================================================
  if (!gameState || !playType) {
    return (
      <View style={styles.root}>
        <LinearGradient colors={['#4B1B0D', '#2D0F07', '#190804']} style={StyleSheet.absoluteFill} />
        <View
          style={{
            flex: 1,
            paddingTop: Math.max(insets.top, 12) + 8,
            paddingBottom: hubTab !== 'play' ? Math.max(insets.bottom, 8) : 0,
          }}
        >
          {/* Header with Player Profile Photo & Name ONLY (zero coins, diamonds, or level!) */}
          <View style={[styles.hubHeader, { paddingHorizontal: 16 }]}>
            <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))} style={styles.hubBack}>
              <Ionicons name="chevron-back" size={22} color="#FFF8ED" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.hubEyebrow}>CARROM</Text>
              <View style={styles.profileStrip}>
                <View style={styles.profileAvatar}>
                  {myPhoto ? (
                    <Image source={{ uri: myPhoto.uri }} style={styles.profileAvatarImg} contentFit="cover" />
                  ) : (
                    <Ionicons name="person" size={16} color="#FEF3C7" />
                  )}
                </View>
                <Text style={styles.hubTitle} numberOfLines={1}>{myDisplayName}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={toggleMute} style={styles.hubBack}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={20} color="#FDE6C4" />
            </TouchableOpacity>
          </View>

          {/* Capsule Play / Powers / Gear Switcher */}
          <View style={styles.hubTabBarWrap}>
            <PillSegmentedTabs
              value={hubTab}
              onChange={switchHubTab}
              palette={SECTION_TAB_PALETTES.carrom}
              height={46}
              accessibilityLabel="Carrom sections"
              items={[
                { id: 'play', label: 'Play', icon: 'play' },
                { id: 'powers', label: 'Powers', icon: 'sliders' },
                { id: 'gear', label: 'Gear', icon: 'disc' },
              ]}
            />
          </View>

          {hubTab !== 'play' ? (
            <CarromEquipmentView
              equipment={equipment}
              section={hubTab}
              onEquipStriker={handleEquipStriker}
              onUpgradeStriker={handleUpgradeStriker}
              onEquipPower={handleEquipPower}
              onUnlockPowerFree={handleUnlockPowerFree}
              onEquipPuck={handleEquipPuck}
              onEquipTrail={handleEquipTrail}
              onEquipPocket={handleEquipPocket}
            />
          ) : (
            <ScrollView
              contentContainerStyle={[
                styles.hubScroll,
                { paddingTop: 10, paddingBottom: Math.max(insets.bottom, 22) + 20 },
              ]}
              showsVerticalScrollIndicator={false}
            >
              <GameInviteStatusBar />

              {/* Equipped Power & Striker Quick Summary */}
              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => setHubTab('powers')}
                style={styles.equippedSummaryCard}
              >
                <StrikerDiscSvg id={equippedStriker.id} size={42} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.equippedTitle}>{equippedStriker.name} · {equippedPower?.name ?? 'No Power'}</Text>
                  <Text style={styles.equippedStats}>
                    Force {equippedStats.force}  ·  Aim {equippedStats.aim}  ·  Trail: {CARROM_TRAILS.find((t) => t.id === equipment.equippedTrailId)?.name ?? 'Classic'}
                  </Text>
                </View>
                <View style={styles.equippedGearPill}>
                  <Text style={styles.equippedGearTxt}>FREE</Text>
                  <Ionicons name="chevron-forward" size={14} color="#FDE047" />
                </View>
              </TouchableOpacity>

              {/* Single Source of Truth Legend + Synced Tuned Puck Style Selector */}
              <View style={styles.legendCard}>
                <View style={styles.legendItem}>
                  <View
                    style={[
                      styles.pCoinWhite,
                      {
                        backgroundColor: matchPalette.p1Color.primary,
                        borderColor: matchPalette.p1Color.hudBorder,
                      },
                    ]}
                  />
                  <Text style={styles.legendTxt}>P1 · {matchPalette.preset.label}</Text>
                </View>
                <View style={styles.legendItem}>
                  <View
                    style={[
                      styles.pCoinBlack,
                      {
                        backgroundColor: matchPalette.p2Color.primary,
                        borderColor: matchPalette.p2Color.hudBorder,
                      },
                    ]}
                  />
                  <Text style={styles.legendTxt}>P2</Text>
                </View>
                <View style={styles.legendItem}>
                  <View
                    style={[
                      styles.pCoinQueen,
                      {
                        backgroundColor: matchPalette.queen.primary,
                        borderColor: matchPalette.queen.outerGoldRing,
                      },
                    ]}
                  />
                  <Text style={styles.legendTxt}>Queen</Text>
                </View>
              </View>

              <MatchPalettePicker
                gameType="carrom"
                paletteId={matchPaletteId}
                swapped={matchPaletteSwapped}
                p1Label="P1"
                p2Label="P2"
                onSelectPalette={handleSelectPalette}
              />

              {/* Custom Carrom Arenas selector (synced across 2 devices, purely cosmetic) */}
              <Text style={styles.sectionLabel}>Custom Carrom Arena</Text>
              <View style={[styles.themeRow, { flexWrap: 'wrap' }]}>
                {CARROM_BOARD_THEMES.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => {
                      setBoardTheme(t.id);
                      updateEquipment((prev) => ({ ...prev, equippedArenaId: t.id }));
                    }}
                    style={[styles.themeChip, boardTheme === t.id && styles.themeChipActive]}
                  >
                    <View style={[styles.themeSwatch, { backgroundColor: t.tableBg[0] }]} />
                    <Text style={styles.themeChipText}>{t.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Bot Difficulty Picker */}
              <Text style={styles.sectionLabel}>Bot Difficulty</Text>
              <PillSegmentedTabs
                value={aiDifficulty}
                onChange={setAiDifficulty}
                palette={SECTION_TAB_PALETTES.carrom}
                height={40}
                accessibilityLabel="Carrom bot difficulty"
                items={[
                  { id: 'easy', label: 'NOOB' },
                  { id: 'medium', label: 'PRO' },
                  { id: 'pro', label: 'HARD' },
                ]}
              />

              {/* 3 Complete Carrom Modes */}
              <Text style={styles.sectionLabel}>Select Mode</Text>
              <View style={{ gap: 11 }}>
                {(
                  [
                    {
                      id: 'carrom' as CarromMode,
                      title: 'Classic Carrom',
                      rule: '9 White · 9 Black · Red Queen w/ cover rule',
                      colors: ['#15803D', '#166534', '#0F3D21'] as const,
                    },
                    {
                      id: 'disc_pool' as CarromMode,
                      title: 'Disc Pool',
                      rule: 'Clear all 9 of your discs first · No Queen',
                      colors: ['#1E40AF', '#1D4ED8', '#172554'] as const,
                    },
                    {
                      id: 'freestyle' as CarromMode,
                      title: 'Freestyle',
                      rule: 'White 20 · Black 10 · Queen 50 · First to 120',
                      colors: ['#C2410C', '#9A3412', '#6C220B'] as const,
                    },
                  ]
                ).map((m) => (
                  <View key={m.id} style={styles.modeCardWrap}>
                    <LinearGradient colors={m.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.modeCard}>
                      <View style={styles.modeCardTop}>
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={styles.modeCardTitle}>{m.title}</Text>
                          <Text style={styles.modeCardRule}>{m.rule}</Text>
                        </View>
                        <MiniModeBoardIcon mode={m.id} />
                      </View>
                      <View style={styles.modeActionsRow}>
                        <TouchableOpacity
                          onPress={() => startGame(m.id, 'ai')}
                          style={styles.modeActionPrimary}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="hardware-chip-outline" size={15} color="#0F172A" />
                          <Text style={styles.modeActionPrimaryTxt}>vs Bot</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => startGame(m.id, 'local')}
                          style={styles.modeActionSecondary}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="people-outline" size={15} color="#FFFFFF" />
                          <Text style={styles.modeActionSecondaryTxt}>Pass &amp; Play</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            setLobbyMode(m.id);
                            setRoomModalOpen(true);
                          }}
                          style={styles.modeActionSecondary}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="key-outline" size={15} color="#FEF08A" />
                          <Text style={[styles.modeActionSecondaryTxt, { color: '#FEF08A' }]}>Online</Text>
                        </TouchableOpacity>
                      </View>
                    </LinearGradient>
                  </View>
                ))}
              </View>

              {/* Direct Online Invite */}
              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => void carrom.sendInvite(lobbyMode, true)}
                style={styles.inviteBtnOuter}
              >
                <LinearGradient colors={['#2563EB', '#1D4ED8']} style={styles.inviteBtn}>
                  <Ionicons name="paper-plane" size={18} color="#FEF08A" />
                  <Text style={styles.inviteBtnText}>Invite Partner Live (1v1 Online)</Text>
                </LinearGradient>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="carrom"
          mode={lobbyMode}
          gameLabel={`Carrom · ${CARROM_MODES.find((m) => m.id === lobbyMode)?.title ?? lobbyMode}`}
          initialState={createInitialGameState(lobbyMode, 0) as unknown as Record<string, unknown>}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // =========================================================================
  // ACTIVE CARROM GAMEPLAY ARENA
  // =========================================================================
  const bottomSeat: CarromSeat = flipBoard ? 1 : 0;
  const topSeat: CarromSeat = flipBoard ? 0 : 1;

  const canControlBottom = canSeatControlInput(gameState, bottomSeat, playType, localSeat);
  const canControlTop = canSeatControlInput(gameState, topSeat, playType, localSeat);
  const canShootBoard = canControlBottom || canControlTop;

  const bottomColor = getSeatPieceColor(gameState, bottomSeat);
  const topColor = getSeatPieceColor(gameState, topSeat);
  const isFreestyle = gameState.mode === 'freestyle';

  const strikerValid = isStrikerPlacementValid(gameState.pieces, gameState.strikerX, gameState.turn);
  const activeTheme = CARROM_BOARD_THEMES.find((t) => t.id === boardTheme) ?? CARROM_BOARD_THEMES[0];

  const renderColorBadge = (color: 'white' | 'black', isQueenOwner: boolean) => {
    if (isFreestyle) {
      return (
        <View style={styles.freestyleChip}>
          <Text style={styles.freestyleChipTxt}>PTS</Text>
          {isQueenOwner && (
            <View
              style={[
                styles.miniQueenDot,
                {
                  backgroundColor: matchPalette.queen.primary,
                  borderColor: matchPalette.queen.outerGoldRing,
                },
              ]}
            />
          )}
        </View>
      );
    }
    const coinColor = color === 'white' ? matchPalette.p1Color : matchPalette.p2Color;
    return (
      <View style={styles.coinOwnerPill}>
        <View
          style={[
            styles.pCoinUnified,
            {
              backgroundColor: coinColor.primary,
              borderColor: coinColor.hudBorder,
            },
          ]}
        >
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 3.5,
              backgroundColor: coinColor.centerFill,
              borderWidth: 0.75,
              borderColor: coinColor.rim,
            }}
          />
        </View>
        <Text style={styles.coinOwnerTxt}>{color === 'white' ? 'P1' : 'P2'}</Text>
        {isQueenOwner && (
          <View
            style={[
              styles.miniQueenDot,
              {
                backgroundColor: matchPalette.queen.primary,
                borderColor: matchPalette.queen.outerGoldRing,
              },
            ]}
          />
        )}
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[activeTheme.tableBg[0], '#45120A', activeTheme.tableBg[1]]}
        style={StyleSheet.absoluteFill}
      />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 6) + 4, paddingBottom: Math.max(insets.bottom, 8) + 4 },
        ]}
      >
        {/* Top Player HUD — Both HUD Coin Badges & Board Read Identical Synced Palette */}
        <View style={styles.topPlayersRow}>
          <View style={styles.pHud}>
            <LinearGradient
              colors={gameState.turn === bottomSeat ? ['#38BDF8', '#0369A1'] : ['#475569', '#1E293B']}
              style={[
                styles.pAvatarBox,
                gameState.turn === bottomSeat && [
                  styles.pAvatarActive,
                  { borderColor: (bottomSeat === 0 ? matchPalette.p1Color : matchPalette.p2Color).highlight },
                ],
              ]}
            >
              {myPhoto ? (
                <Image source={{ uri: myPhoto.uri }} style={styles.pAvatarImg} contentFit="cover" />
              ) : (
                <Ionicons name="person" size={24} color="#E0F2FE" />
              )}
            </LinearGradient>
            <View style={{ gap: 2 }}>
              <Text style={styles.pHudName} numberOfLines={1}>{playerNames[bottomSeat]}</Text>
              <View style={styles.pScoreRow}>
                <Text style={styles.pScoreNum}>{gameState.scores[bottomSeat]}</Text>
                {renderColorBadge(bottomColor, gameState.queenOwner === bottomSeat)}
              </View>
            </View>
          </View>

          <View style={styles.centerStatus}>
            {toast ? (
              <Animated.View
                style={[
                  styles.arenaToast,
                  {
                    opacity: toastAnim,
                    transform: [
                      { scale: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
                    ],
                  },
                ]}
              >
                <Text style={styles.arenaToastText}>{toast}</Text>
              </Animated.View>
            ) : gameState.queenPendingCover !== null ? (
              <View style={[styles.arenaToast, { borderColor: matchPalette.queen.outerGoldRing, flexDirection: 'row', alignItems: 'center', gap: 5 }]}>
                <View style={[styles.miniQueenDot, { backgroundColor: matchPalette.queen.primary, borderColor: matchPalette.queen.outerGoldRing }]} />
                <Text style={[styles.arenaToastText, { color: '#FECDD3' }]}>
                  Cover Queen · {gameState.queenPendingCover === 0 ? 'P1' : 'P2'}
                </Text>
              </View>
            ) : (
              <View style={{ alignItems: 'center', gap: 2 }}>
                <Text style={styles.modeMiniLabel}>
                  {CARROM_MODES.find((m) => m.id === gameState.mode)?.title ?? 'Carrom'}
                </Text>
                <View style={styles.turnPill}>
                  <View style={[styles.turnDot, { backgroundColor: gameState.turn === bottomSeat ? '#4ADE80' : '#FB923C' }]} />
                  <Text style={styles.turnPillTxt} numberOfLines={1}>
                    {gameState.phase === 'shooting'
                      ? 'Rolling…'
                      : gameState.turn === bottomSeat
                        ? canControlBottom ? 'Your turn' : `${playerNames[bottomSeat]}`
                        : `${playerNames[topSeat]}`}
                  </Text>
                </View>
                {activeOnlineMatchId && (
                  <Text style={styles.onlineMiniTxt}>
                    {reconnecting
                      ? 'Reconnecting…'
                      : opponentOfflineSec !== null && opponentOfflineSec > 12
                        ? `Opponent offline ${opponentOfflineSec}s`
                        : activeRoom
                          ? `Room ${activeRoom.room_code}`
                          : 'Online'}
                  </Text>
                )}
              </View>
            )}
          </View>

          <View style={[styles.pHud, { flexDirection: 'row-reverse' }]}>
            <LinearGradient
              colors={gameState.turn === topSeat ? ['#FB923C', '#C2410C'] : ['#475569', '#1E293B']}
              style={[
                styles.pAvatarBox,
                gameState.turn === topSeat && [
                  styles.pAvatarActive,
                  { borderColor: (topSeat === 0 ? matchPalette.p1Color : matchPalette.p2Color).highlight },
                ],
              ]}
            >
              {playType === 'online' && partnerAvatar ? (
                <Image source={{ uri: partnerAvatar }} style={styles.pAvatarImg} contentFit="cover" />
              ) : (
                <Ionicons
                  name={playType === 'ai' ? 'hardware-chip' : 'person'}
                  size={24}
                  color="#FFEDD5"
                />
              )}
            </LinearGradient>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={styles.pHudName} numberOfLines={1}>{playerNames[topSeat]}</Text>
              <View style={styles.pScoreRow}>
                {renderColorBadge(topColor, gameState.queenOwner === topSeat)}
                <Text style={styles.pScoreNum}>{gameState.scores[topSeat]}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Top Slider: STRICTLY owns topSeat — disabled during Bot / Online / Shooting */}
        <CarromWoodenSlider
          ownerSeat={topSeat}
          value={gameState.turn === topSeat ? (flipBoard ? 1000 - gameState.strikerX : gameState.strikerX) : 500}
          disabled={!canControlTop}
          invalid={!strikerValid && gameState.turn === topSeat}
          width={boardSize * 0.72}
          strikerId={equippedStriker.id}
          onSlideLive={handleStrikerSlideLive}
          onChange={handleStrikerSlide}
        />

        {/* Large Premium Wooden Carrom Board */}
        <View style={styles.boardCenter}>
          <CarromBoardView
            ref={boardRef}
            pieces={gameState.pieces}
            activeSeat={gameState.turn}
            flipBoard={flipBoard}
            canShoot={canShootBoard}
            strikerX={gameState.strikerX}
            strikerId={
              playType === 'online' && gameState.turn !== localSeat && opponentCosmetics.strikerId
                ? opponentCosmetics.strikerId
                : equippedStriker.id
            }
            powerId={equipment.equippedPowerId}
            puckId={equipment.equippedPuckId}
            whitePuckId={
              playType === 'online'
                ? localSeat === 0
                  ? equipment.equippedPuckId
                  : opponentCosmetics.puckId ?? 'classic'
                : equipment.equippedPuckId
            }
            blackPuckId={
              playType === 'online'
                ? localSeat === 1
                  ? equipment.equippedPuckId
                  : opponentCosmetics.puckId ?? 'classic'
                : equipment.equippedPuckId
            }
            matchPalette={matchPalette}
            trailId={equipment.equippedTrailId}
            pocketId={equipment.equippedPocketId}
            boardTheme={boardTheme}
            forceStat={equippedStats.force}
            aimStat={equippedStats.aim}
            remoteAimPreview={remoteAimPreview}
            onAimPreview={handleAimPreview}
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

        {/* Bottom Slider: STRICTLY owns bottomSeat — disabled during Bot / Opponent / Shooting */}
        <CarromWoodenSlider
          ownerSeat={bottomSeat}
          value={gameState.turn === bottomSeat ? (flipBoard ? 1000 - gameState.strikerX : gameState.strikerX) : 500}
          disabled={!canControlBottom}
          invalid={!strikerValid && gameState.turn === bottomSeat}
          width={boardSize * 0.78}
          strikerId={equippedStriker.id}
          onSlideLive={handleStrikerSlideLive}
          onChange={handleStrikerSlide}
        />

        {/* Bottom Utility Row */}
        <View style={styles.bottomArenaRow}>
          <View style={styles.emoteRow}>
            {QUICK_EMOTES.map((emoji) => (
              <TouchableOpacity
                key={emoji}
                onPress={() => {
                  showEmote(emoji, 'You');
                  if (playType === 'online' && activeOnlineMatchId) {
                    carrom.sendEmote(activeOnlineMatchId, localSeat, emoji);
                  }
                }}
                style={styles.emoteMini}
              >
                <Text style={{ fontSize: 17 }}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TouchableOpacity onPress={toggleMute} style={styles.soundMiniBtn}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#FEF08A" />
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.85} onPress={() => setMenuOpen(true)} style={styles.goldMenuBtn}>
              <LinearGradient colors={['#FEF08A', '#F59E0B', '#B45309']} style={styles.goldMenuGrad}>
                <Ionicons name="menu" size={24} color="#451A03" />
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#5A2310', '#2E1106']} style={[styles.menuModal, { maxWidth: 348 }]}>
            <Text style={styles.menuModalTitle}>Carrom Menu</Text>
            <MatchPalettePicker
              compact
              gameType="carrom"
              paletteId={matchPaletteId}
              swapped={matchPaletteSwapped}
              p1Label="P1"
              p2Label="P2"
              onSelectPalette={handleSelectPalette}
            />
            {playType === 'online' && activeRoom && (
              <TouchableOpacity
                onPress={() => {
                  setMenuOpen(false);
                  void resyncOnlineRoom(true);
                }}
                style={[styles.menuOptGold, { backgroundColor: '#0284C7' }]}
              >
                <Text style={styles.menuOptTxt}>Resync Match</Text>
              </TouchableOpacity>
            )}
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
            <Ionicons name="trophy" size={56} color="#FACC15" />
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

export default function CarromScreen() {
  return (
    <PrivateContentGate sectionLabel="Carrom">
      <CarromScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#2B0D06' },
  hubScroll: { paddingHorizontal: 16, gap: 13 },
  hubHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hubBack: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubEyebrow: { color: '#F4C97A', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  hubTitle: { color: '#FFF8ED', fontSize: 24, fontWeight: '900', fontFamily: SERIF, flexShrink: 1 },
  profileStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  profileAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1.5,
    borderColor: '#F4C97A',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  profileAvatarImg: { width: '100%', height: '100%' },
  hubTabBarWrap: {
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
  },
  equippedSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1.2,
    borderColor: 'rgba(250,204,21,0.38)',
  },
  equippedTitle: { color: '#FFF8ED', fontSize: 14, fontWeight: '900' },
  equippedStats: { color: '#FDE68A', fontSize: 11.5, fontWeight: '700' },
  equippedGearPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(74,222,128,0.18)',
    borderWidth: 1,
    borderColor: '#4ADE80',
  },
  equippedGearTxt: { color: '#DCFCE7', fontSize: 9.5, fontWeight: '900' },
  legendCard: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.34)',
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.3)',
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendTxt: { color: '#FEF3C7', fontSize: 11.5, fontWeight: '800' },
  sectionLabel: { color: '#FDE68A', fontSize: 11, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  themeRow: { flexDirection: 'row', gap: 8 },
  themeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  themeChipActive: { borderColor: '#FACC15', backgroundColor: 'rgba(250,204,21,0.16)' },
  themeSwatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: '#FFF' },
  themeChipText: { color: '#FEF3C7', fontSize: 10.5, fontWeight: '800' },
  diffStrip: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.28)',
    padding: 5,
    borderRadius: 12,
  },
  diffBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  diffBtnActive: { backgroundColor: '#FACC15' },
  diffBtnText: { color: '#EED6B8', fontSize: 11.5, fontWeight: '900' },
  diffBtnTextActive: { color: '#451A03' },
  modeCardWrap: {
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,248,237,0.22)',
  },
  modeCard: { padding: 14, gap: 11 },
  modeCardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  modeCardTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', fontFamily: SERIF },
  modeCardRule: { color: 'rgba(255,248,237,0.86)', fontSize: 12, fontWeight: '700' },
  modeActionsRow: { flexDirection: 'row', gap: 7 },
  modeActionPrimary: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FDE047',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  modeActionPrimaryTxt: { color: '#0F172A', fontSize: 12, fontWeight: '900' },
  modeActionSecondary: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.34)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  modeActionSecondaryTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  inviteBtnOuter: { borderRadius: 16, overflow: 'hidden', borderWidth: 1.5, borderColor: '#93C5FD' },
  inviteBtn: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  inviteBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  topPlayersRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  pHud: { flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '38%' },
  pAvatarBox: {
    width: 46,
    height: 46,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  pAvatarImg: { width: '100%', height: '100%' },
  pAvatarActive: { borderColor: '#FDE047', borderWidth: 3 },
  pHudName: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  pScoreRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pScoreNum: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  coinOwnerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  coinOwnerTxt: { color: '#FEF3C7', fontSize: 9.5, fontWeight: '900' },
  freestyleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(249,115,22,0.25)',
    borderWidth: 1,
    borderColor: '#FB923C',
  },
  freestyleChipTxt: { color: '#FED7AA', fontSize: 9, fontWeight: '900' },
  miniQueenDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#E11D48',
    borderWidth: 1,
    borderColor: '#FEF08A',
  },
  pCoinUnified: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pCoinBlack: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#1F2329', borderWidth: 1.8, borderColor: '#9CA3AF' },
  pCoinWhite: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#FBF3E2', borderWidth: 1.8, borderColor: '#B08952' },
  pCoinQueen: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#C81E32', borderWidth: 1.8, borderColor: '#FEF08A' },
  centerStatus: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  modeMiniLabel: { color: 'rgba(255,248,237,0.78)', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.5 },
  turnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.42)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(253,224,71,0.42)',
  },
  turnDot: { width: 6, height: 6, borderRadius: 3 },
  turnPillTxt: { color: '#FEF08A', fontSize: 9.5, fontWeight: '800' },
  onlineMiniTxt: { color: '#4ADE80', fontSize: 9.5, fontWeight: '800' },
  arenaToast: {
    backgroundColor: 'rgba(0,0,0,0.74)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#FACC15',
  },
  arenaToastText: { color: '#FEF08A', fontSize: 10.5, fontWeight: '800', textAlign: 'center' },
  woodSliderOuter: { height: 40, justifyContent: 'center' },
  woodSliderTrack: {
    height: 26,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#9A5A32',
    justifyContent: 'center',
  },
  woodSliderKnob: {
    position: 'absolute',
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    backgroundColor: 'rgba(255,245,230,0.34)',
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
    paddingHorizontal: 10,
  },
  emoteRow: { flexDirection: 'row', gap: 6 },
  emoteMini: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  soundMiniBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.38)',
    borderWidth: 1.5,
    borderColor: 'rgba(253,224,71,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldMenuBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2.5,
    borderColor: '#FEF9C3',
    overflow: 'hidden',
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
    maxWidth: 330,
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
