import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  AppState,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useHighRefreshRateForGame } from '@/modules/adaptive-performance';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useCarrom } from '@/context/CarromContext';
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
import {
  leaveGameRoom,
  makeIdempotencyKey,
  sendGameRoomActionWithRetry,
  sendGameRoomHeartbeat,
  syncGameRoom,
  updateGameRoomPalette,
  type GameRoomRow,
} from '@/services/games/gameRoomService';
import { recordArcadeMatchWin } from '@/services/games/gameStatsStore';
import {
  isGameSfxMuted,
  loadGameSfxMuted,
  playGameSfx,
  setGameSfxMuted,
} from '@/services/games/gameSfx';
import {
  MEMORY_GRIDS,
  MEMORY_SYMBOLS,
  chooseBotMemoryFlip,
  createInitialCardMatchState,
  flipMemoryCard,
  getMemoryGridConfig,
  resolveMemoryMismatch,
  type MemoryCard,
  type MemoryDifficulty,
  type MemoryGameState,
  type MemoryGridId,
  type MemoryMode,
  type MemorySeat,
} from '@/services/cardmatch/cardMatchEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const SEAT_COLOR = ['#FB7185', '#38BDF8'] as const;
const SEAT_BG = ['rgba(251,113,133,0.22)', 'rgba(56,189,248,0.22)'] as const;

const MemoryTile = React.memo(function MemoryTile({
  index,
  card,
  revealed,
  size,
  glyphSize,
  disabled,
  seatColors,
  seatBgs,
  onFlip,
}: {
  index: number;
  card: MemoryCard;
  revealed: boolean;
  size: number;
  glyphSize: number;
  disabled: boolean;
  seatColors: readonly [string, string];
  seatBgs: readonly [string, string];
  onFlip: (idx: number) => void;
}) {
  const sym = MEMORY_SYMBOLS[card.pairId % MEMORY_SYMBOLS.length];
  const matched = card.matchedBy !== null;
  const faceUp = matched || revealed;
  const handlePress = useCallback(() => onFlip(index), [index, onFlip]);

  const flipSV = useSharedValue(faceUp ? 1 : 0);
  const popSV = useSharedValue(1);

  useEffect(() => {
    flipSV.value = withTiming(faceUp ? 1 : 0, {
      duration: 210,
      easing: Easing.out(Easing.cubic),
    });
  }, [faceUp, flipSV]);

  useEffect(() => {
    if (matched) {
      popSV.value = 1.14;
      popSV.value = withSpring(1, { damping: 12, stiffness: 260 });
    }
  }, [matched, popSV]);

  const cardAnimStyle = useAnimatedStyle(() => {
    const scaleX = Math.max(0.08, Math.abs(Math.cos(flipSV.value * Math.PI)));
    return {
      transform: [
        { scale: popSV.value },
        { scaleX },
      ],
    };
  });

  return (
    <Pressable
      disabled={disabled || faceUp}
      onPress={handlePress}
    >
      <Animated.View
        style={[
          styles.tile,
          {
            width: size,
            height: size,
            borderRadius: size < 48 ? 10 : 13,
          },
          matched && {
            backgroundColor: seatBgs[card.matchedBy!],
            borderColor: seatColors[card.matchedBy!],
            borderWidth: 2,
          },
          revealed && !matched && {
            backgroundColor: '#FFFBEB',
            borderColor: sym.accent,
            borderWidth: 2.2,
          },
          !faceUp && styles.tileBack,
          cardAnimStyle,
        ]}
      >
        {faceUp ? (
          <Text style={{ fontSize: glyphSize }}>{sym.glyph}</Text>
        ) : (
          <Text style={[styles.tileBackMark, { fontSize: Math.max(11, Math.round(glyphSize * 0.65)) }]}>
            ✦
          </Text>
        )}
      </Animated.View>
    </Pressable>
  );
});

function CardMatchScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('cardmatch');
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const privateSpace = useOptionalPrivateSpace();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: MemorySeat = params.seat === '1' ? 1 : 0;

  // Default to a generous 6×6 (36 cards · 18 pairs) board!
  const [gridId, setGridId] = useState<MemoryGridId>('6x6');
  const [lobbyMode, setLobbyMode] = useState<'online' | 'bot' | 'local'>('online');
  const [difficulty, setDifficulty] = useState<MemoryDifficulty>('medium');
  const [state, setState] = useState<MemoryGameState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [roomSeat, setRoomSeat] = useState<MemorySeat>(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());

  const onlineMatchId = activeRoom?.id ?? inviteMatchId;
  const localSeat: MemorySeat = onlineMatchId ? (activeRoom ? roomSeat : inviteSeat) : 0;

  const recordedRef = useRef(false);
  const stateRef = useRef<MemoryGameState | null>(null);
  const mountedRef = useRef(true);
  const lastRemoteSeqRef = useRef(0);
  const mismatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRoomRef = useRef<GameRoomRow | null>(activeRoom);
  activeRoomRef.current = activeRoom;
  stateRef.current = state;

  useEffect(() => {
    mountedRef.current = true;
    void loadGameSfxMuted().then(setSfxMuted);
    return () => {
      mountedRef.current = false;
      if (mismatchTimerRef.current) clearTimeout(mismatchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!inviteMatchId || activeRoom) return;
    const validGrid: MemoryGridId =
      params.mode === '4x4' || params.mode === '6x4' || params.mode === '6x6' || params.mode === '8x6'
        ? params.mode
        : '6x6';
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
        .then((res) => handleEnterRoom(res.room, res.seat))
        .catch(() => {
          setGridId(validGrid);
          setLobbyMode('online');
          recordedRef.current = false;
          setState(createInitialCardMatchState('local', 'medium', undefined, validGrid));
        });
      return;
    }
    setGridId(validGrid);
    setLobbyMode('online');
    recordedRef.current = false;
    setState(createInitialCardMatchState('local', 'medium', undefined, validGrid));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, inviteMatchId]);

  const syncAfterAction = useCallback(
    (next: MemoryGameState) => {
      stateRef.current = next;
      setState(next);

      if (onlineMatchId) {
        arcade.broadcastGameState('cardmatch', onlineMatchId, next as unknown as Record<string, unknown>);
      }
      const liveRoom = activeRoomRef.current;
      if (liveRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
        const winnerSeat = next.phase === 'gameover' && next.winner !== 'draw' ? next.winner : null;
        void sendGameRoomActionWithRetry({
          vaultId: privateSpace.identity.vaultId,
          deviceId: privateSpace.identity.deviceId,
          roomId: liveRoom.id,
          actionType: 'move',
          expectedSeq: liveRoom.seq,
          idempotencyKey: makeIdempotencyKey('mem'),
          payload: {
            nextState: attachMatchPalette(next as unknown as Record<string, unknown>, getMatchPalettePrefsSync('cardmatch')),
            nextTurnSeat: next.turn,
            finished: next.phase === 'gameover',
            winnerSeat,
            winnerLabel: winnerSeat !== null ? next.playerNames[winnerSeat] : undefined,
            endReason: next.winner === 'draw' ? 'draw' : undefined,
          },
        })
          .then((res) => {
            if (!mountedRef.current) return;
            activeRoomRef.current = res.room;
            if (res.conflict && Array.isArray(res.room.state_json?.cards)) {
              lastRemoteSeqRef.current = res.room.seq;
              setActiveRoom(res.room);
              setState(res.room.state_json as unknown as MemoryGameState);
              return;
            }
            if (res.room.seq > lastRemoteSeqRef.current) lastRemoteSeqRef.current = res.room.seq;
            setActiveRoom(res.room);
          })
          .catch(() => undefined);
      }
    },
    [arcade, onlineMatchId, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId],
  );

  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('cardmatch', (mid, incoming) => {
      if (mid !== onlineMatchId) return;
      const incomingState = incoming as unknown as MemoryGameState;
      if (!incomingState || !Array.isArray(incomingState.cards)) return;
      const cur = stateRef.current;
      if (cur && incomingState.movesCount > 0 && incomingState.movesCount < cur.movesCount) return;
      if (incomingState.movesCount === 0) recordedRef.current = false;
      playGameSfx('ui_tap', 0.35, 35);
      setState(incomingState);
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
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'cardmatch' });
      if (Array.isArray(res.room.state_json?.cards)) {
        lastRemoteSeqRef.current = res.room.seq;
        setState(res.room.state_json as unknown as MemoryGameState);
      }
    } catch {
      if (mountedRef.current) setReconnecting(true);
    }
  }, [privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'cardmatch');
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
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'cardmatch' });
          if (res.room.seq > lastRemoteSeqRef.current && Array.isArray(res.room.state_json?.cards)) {
            lastRemoteSeqRef.current = res.room.seq;
            setState(res.room.state_json as unknown as MemoryGameState);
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

  // Automatically flip back mismatched pair after 820ms (with 3.5s deadlock fallback for either player online)
  useEffect(() => {
    if (!state || state.phase !== 'playing' || state.flipped.length !== 2) return;
    const isOwner = !onlineMatchId || state.turn === localSeat;
    const delayMs = isOwner ? 820 : 3500;

    if (mismatchTimerRef.current) clearTimeout(mismatchTimerRef.current);
    mismatchTimerRef.current = setTimeout(() => {
      const cur = stateRef.current;
      if (!cur || cur.flipped.length !== 2) return;
      if (isOwner) {
        syncAfterAction(resolveMemoryMismatch(cur));
      } else {
        void resyncOnlineRoom();
      }
    }, delayMs);
    return () => {
      if (mismatchTimerRef.current) {
        clearTimeout(mismatchTimerRef.current);
        mismatchTimerRef.current = null;
      }
    };
  }, [localSeat, onlineMatchId, resyncOnlineRoom, state?.flipped.length, state?.phase, state?.turn, syncAfterAction]);

  const handleEnterRoom = useCallback((room: GameRoomRow, seat: 0 | 1) => {
    setRoomModalOpen(false);
    activeRoomRef.current = room;
    setActiveRoom(room);
    setRoomSeat(seat);
    setLobbyMode('online');
    recordedRef.current = false;
    lastRemoteSeqRef.current = room.seq;
    const validGrid: MemoryGridId =
      room.mode === '4x4' || room.mode === '6x4' || room.mode === '6x6' || room.mode === '8x6'
        ? room.mode
        : '6x6';
    setGridId(validGrid);
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'cardmatch' });
    const rs = room.state_json as unknown as MemoryGameState;
    if (rs && Array.isArray(rs.cards) && rs.cards.length >= 16) {
      setState(rs);
    } else {
      setState(
        createInitialCardMatchState(
          'local',
          'medium',
          [room.host_name || 'Anup', room.guest_name || 'Arya'],
          validGrid,
        ),
      );
    }
  }, []);

  const handleFlip = useCallback(
    (cardIdx: number, fromBot = false) => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.flipped.length >= 2) return;
      const actingSeat: MemorySeat = onlineMatchId ? localSeat : cur.turn;
      if (cur.turn !== actingSeat) return;
      if (!onlineMatchId && cur.mode === 'bot' && cur.turn === 1 && !fromBot) return;

      const next = flipMemoryCard(cur, actingSeat, cardIdx);
      if (next === cur) return;

      const matchedPair = next.scores[0] + next.scores[1] > cur.scores[0] + cur.scores[1];
      if (Platform.OS !== 'web') {
        if (matchedPair) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        } else {
          void Haptics.selectionAsync().catch(() => undefined);
        }
      }
      playGameSfx(
        next.phase === 'gameover' ? 'victory' : matchedPair ? 'capture' : 'ui_tap',
        matchedPair ? 0.65 : 0.4,
        35,
      );
      syncAfterAction(next);
    },
    [localSeat, onlineMatchId, syncAfterAction],
  );

  // Bot turn with fallback watchdog
  useEffect(() => {
    if (!state || state.phase !== 'playing' || state.mode !== 'bot' || state.turn !== 1) return;
    if (state.flipped.length >= 2) return;
    const runFallback = () => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 1 || cur.flipped.length >= 2) return;
      const idx = cur.cards.findIndex((c, i) => c.matchedBy === null && !cur.flipped.includes(i));
      if (idx >= 0) handleFlip(idx, true);
    };
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 1 || cur.flipped.length >= 2) return;
      try {
        const pick = chooseBotMemoryFlip(cur);
        if (pick !== null) handleFlip(pick, true);
        else runFallback();
      } catch {
        runFallback();
      }
    }, state.flipped.length === 0 ? 480 : 560);
    const wd = setTimeout(runFallback, 3000);
    return () => {
      clearTimeout(t);
      clearTimeout(wd);
    };
  }, [handleFlip, state?.phase, state?.turn, state?.flipped.length, state?.movesCount]);

  useEffect(() => {
    if (!state || state.phase !== 'gameover' || recordedRef.current || !onlineMatchId) return;
    recordedRef.current = true;
    if (state.winner === 'draw') void recordArcadeMatchWin('cardmatch', 'draw');
    else if (state.winner === 0) void recordArcadeMatchWin('cardmatch', 'anup');
    else void recordArcadeMatchWin('cardmatch', 'arya');
  }, [onlineMatchId, state]);

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
    if (!next) playGameSfx('ui_tap', 0.45, 30);
  };

  const startGame = (selectedMode: MemoryMode) => {
    if (mismatchTimerRef.current) clearTimeout(mismatchTimerRef.current);
    recordedRef.current = false;
    setMenuOpen(false);
    const gId = state?.gridId ?? gridId;
    const fresh = createInitialCardMatchState(
      onlineMatchId ? 'local' : selectedMode,
      difficulty,
      activeRoom ? [activeRoom.host_name || 'Anup', activeRoom.guest_name || 'Arya'] : undefined,
      gId,
    );
    syncAfterAction(fresh);
  };

  const initialRoomState = useMemo(
    () => createInitialCardMatchState('local', 'medium', undefined, gridId) as unknown as Record<string, unknown>,
    [gridId],
  );

  // LOBBY
  if (!state) {
    const selectedCfg = getMemoryGridConfig(gridId);
    return (
      <View style={styles.root}>
        <LinearGradient colors={['#2E1065', '#4C1D95', '#0F172A']} style={StyleSheet.absoluteFill} />
        <ScrollView
          contentContainerStyle={[
            styles.lobbyContent,
            { paddingTop: Math.max(insets.top, 14) + 8, paddingBottom: Math.max(insets.bottom, 22) + 22 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))}
              style={styles.iconBtn}
            >
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>MEMORY GAME · MATCH THE PAIR</Text>
              <Text style={styles.title}>Memory Cards</Text>
            </View>
            <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={19} color="#FDE047" />
            </TouchableOpacity>
          </View>

          <GameInviteStatusBar />

          <View style={styles.heroCard}>
            <View style={styles.heroGrid}>
              {['💖', '✦', '🦋', '🌟', '✦', '💖', '🌟', '🦋'].map((g, i) => (
                <View
                  key={i}
                  style={[styles.heroMiniTile, g === '✦' && styles.heroMiniTileBack]}
                >
                  <Text style={{ fontSize: g === '✦' ? 14 : 18, color: '#FDE047' }}>{g}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.heroSub}>
              All cards lie face-down on the table. Flip two to match pairs — score a match &amp; get an extra turn!
            </Text>
          </View>

          <Text style={styles.sectionLabel}>Board Size</Text>
          <View style={styles.gridPicker}>
            {MEMORY_GRIDS.map((g) => {
              const active = gridId === g.id;
              return (
                <TouchableOpacity
                  key={g.id}
                  onPress={() => setGridId(g.id)}
                  style={[styles.gridCard, active && styles.gridCardActive]}
                >
                  <Text style={[styles.gridLabel, active && { color: '#FDE047' }]}>{g.label}</Text>
                  <Text style={styles.gridMeta}>{g.cards} cards</Text>
                  <Text style={styles.gridPairs}>{g.pairs} pairs</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.sectionLabel}>Match Mode</Text>
          <View style={styles.row3}>
            {(
              [
                { id: 'online', title: 'Online', sub: '2 Phones', icon: 'wifi', color: '#4ADE80' },
                { id: 'bot', title: 'vs Bot', sub: 'Memory AI', icon: 'hardware-chip', color: '#E879F9' },
                { id: 'local', title: 'Pass & Play', sub: 'Same Phone', icon: 'people', color: '#FACC15' },
              ] as const
            ).map((m) => {
              const active = lobbyMode === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => setLobbyMode(m.id)}
                  style={[styles.modeCard, active && { borderColor: m.color, backgroundColor: `${m.color}22` }]}
                >
                  <Ionicons name={m.icon} size={22} color={active ? m.color : '#CBD5E1'} />
                  <Text style={styles.modeTitle}>{m.title}</Text>
                  <Text style={styles.modeSub}>{m.sub}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {lobbyMode === 'bot' && (
            <>
              <Text style={styles.sectionLabel}>Bot Memory Skill</Text>
              <View style={styles.row3}>
                {(['easy', 'medium', 'hard'] as MemoryDifficulty[]).map((d) => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setDifficulty(d)}
                    style={[
                      styles.pillBtn,
                      difficulty === d && { backgroundColor: '#C026D3', borderColor: '#F5D0FE' },
                    ]}
                  >
                    <Text style={styles.pillTxt}>{d.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          {lobbyMode === 'online' ? (
            <View style={{ gap: 10, marginTop: 4 }}>
              <TouchableOpacity onPress={() => setRoomModalOpen(true)} style={styles.ctaOuter}>
                <LinearGradient colors={['#E879F9', '#9333EA']} style={styles.ctaBtn}>
                  <Ionicons name="key" size={18} color="#FFFFFF" />
                  <Text style={styles.ctaTxt}>Private Room Code ({selectedCfg.cards} Cards)</Text>
                </LinearGradient>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  void arcade.sendGameInvite(
                    'cardmatch',
                    gridId,
                    `Memory Cards · ${selectedCfg.cards} Cards`,
                  )
                }
                style={[styles.ctaOuter, { borderColor: '#86EFAC' }]}
              >
                <LinearGradient colors={['#4ADE80', '#16A34A']} style={styles.ctaBtn}>
                  <Ionicons name="paper-plane" size={18} color="#052E16" />
                  <Text style={[styles.ctaTxt, { color: '#052E16' }]}>Invite Partner Live</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => startGame(lobbyMode)} style={styles.ctaOuter}>
              <LinearGradient colors={['#E879F9', '#A21CAF']} style={styles.ctaBtn}>
                <Ionicons name="play" size={20} color="#FFFFFF" />
                <Text style={styles.ctaTxt}>Start ({selectedCfg.cards} Cards · {selectedCfg.pairs} Pairs)</Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
        </ScrollView>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="cardmatch"
          mode={gridId}
          gameLabel={`Memory Cards (${selectedCfg.cards} Cards)`}
          initialState={initialRoomState}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // ACTIVE TABLE — ALL CARDS FACE-DOWN ON THE BOARD!
  const gap = state.cols >= 6 ? 6 : 8;
  const availW = Math.min(winW - 22, 420);
  const availH = winH - insets.top - insets.bottom - 205;
  const tileByW = Math.floor((availW - gap * (state.cols - 1)) / state.cols);
  const tileByH = Math.floor((availH - gap * (state.rows - 1)) / state.rows);
  const tileSize = Math.max(36, Math.min(tileByW, tileByH, 76));
  const glyphSize = Math.max(18, Math.round(tileSize * 0.54));
  const gridWidth = tileSize * state.cols + gap * (state.cols - 1);

  const totalPairs = state.cards.length / 2;
  const pairsLeft = Math.max(0, totalPairs - (state.scores[0] + state.scores[1]));
  const isHumanTurn = onlineMatchId ? state.turn === localSeat : state.mode === 'local' || state.turn === 0;
  const boardDisabled = state.phase !== 'playing' || !isHumanTurn || state.flipped.length >= 2;

  const p0Accent = getReadablePaletteAccent(matchPalette.p1Color, 'dark');
  const p1Accent = getReadablePaletteAccent(matchPalette.p2Color, 'dark');
  const seatColor = [p0Accent, p1Accent] as const;
  const seatBg = [`${p0Accent}36`, `${p1Accent}36`] as const;
  return (
    <View style={styles.root}>
      <LinearGradient colors={['#210A42', '#171038', '#090B1A']} style={StyleSheet.absoluteFill} />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 10) + 4, paddingBottom: Math.max(insets.bottom, 14) + 8 },
        ]}
      >
        {/* Top Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={styles.iconBtn}>
            <Ionicons name="menu" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.statusPill}>
            <Text style={styles.statusTxt}>
              {reconnecting
                ? 'RECONNECTING…'
                : opponentOfflineSec !== null && opponentOfflineSec >= 12
                  ? `OFFLINE (${opponentOfflineSec}s)`
                  : activeRoom
                    ? `${activeRoom.room_code} · ${pairsLeft} LEFT`
                    : `${state.cards.length} CARDS · ${pairsLeft} PAIRS LEFT`}
            </Text>
          </View>
          <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
            <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#FDE047" />
          </TouchableOpacity>
        </View>

        {/* Score Cards */}
        <View style={styles.scoreRow}>
          <View style={[styles.scoreCard, state.turn === 0 && { borderColor: seatColor[0], backgroundColor: seatBg[0] }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: matchPalette.p1Color.primary, borderWidth: 1, borderColor: matchPalette.p1Color.hudBorder }} />
              <Text style={styles.scoreName} numberOfLines={1}>{state.playerNames[0]}</Text>
            </View>
            <Text style={[styles.scoreNum, { color: seatColor[0] }]}>{state.scores[0]}</Text>
          </View>
          <View style={styles.turnCenter}>
            <Text style={styles.turnCenterTxt}>{isHumanTurn ? 'YOUR TURN' : 'WAITING'}</Text>
          </View>
          <View style={[styles.scoreCard, state.turn === 1 && { borderColor: seatColor[1], backgroundColor: seatBg[1] }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Text style={styles.scoreName} numberOfLines={1}>{state.playerNames[1]}</Text>
              <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: matchPalette.p2Color.primary, borderWidth: 1, borderColor: matchPalette.p2Color.hudBorder }} />
            </View>
            <Text style={[styles.scoreNum, { color: seatColor[1] }]}>{state.scores[1]}</Text>
          </View>
        </View>

        {/* All Cards Spread On The Table */}
        <View style={styles.boardCenter}>
          <View style={[styles.cardsGrid, { width: gridWidth, gap }]}>
            {state.cards.map((card, idx) => (
              <MemoryTile
                key={card.id}
                index={idx}
                card={card}
                revealed={state.flipped.includes(idx)}
                size={tileSize}
                glyphSize={glyphSize}
                disabled={boardDisabled}
                seatColors={seatColor}
                seatBgs={seatBg}
                onFlip={handleFlip}
              />
            ))}
          </View>
        </View>

        <View style={styles.eventBanner}>
          <Text style={styles.eventTxt} numberOfLines={1}>
            {state.lastStatus}
          </Text>
        </View>
      </View>

      {/* Game Over Modal */}
      <Modal visible={state.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#2E1065', '#0F172A']} style={styles.modalCard}>
            <Text style={{ fontSize: 48 }}>{state.winner === 'draw' ? '🤝' : '🏆'}</Text>
            <Text style={styles.eyebrow}>ALL {totalPairs} PAIRS FOUND!</Text>
            <Text style={styles.modalTitle}>
              {state.winner === 'draw'
                ? "It's a Tie!"
                : `${state.playerNames[state.winner ?? 0]} Wins!`}
            </Text>
            <Text style={styles.modalScore}>
              <Text style={{ color: seatColor[0] }}>{state.scores[0]}</Text>
              {'  –  '}
              <Text style={{ color: seatColor[1] }}>{state.scores[1]}</Text>
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity
                onPress={() => {
                  setActiveRoom(null);
                  setState(null);
                }}
                style={[styles.modalBtnGhost, { flex: 1 }]}
              >
                <Text style={styles.modalBtnTxt}>Lobby</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => startGame(state.mode)} style={[styles.modalBtnPrimary, { flex: 1.2 }]}>
                <Text style={styles.modalBtnTxt}>Play Again</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>

      {/* Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#2E1065', '#0F172A']} style={[styles.modalCard, { maxWidth: 348 }]}>
            <Text style={styles.modalTitle}>Memory Cards</Text>
            <MatchPalettePicker
              compact
              gameType="cardmatch"
              paletteId={matchPaletteId}
              swapped={matchPaletteSwapped}
              p1Label={state.playerNames[0]}
              p2Label={state.playerNames[1]}
              onSelectPalette={handleSelectPalette}
            />
            {onlineMatchId && activeRoom && (
              <TouchableOpacity
                onPress={() => {
                  setMenuOpen(false);
                  void resyncOnlineRoom();
                }}
                style={[styles.modalBtnPrimary, { backgroundColor: '#0284C7' }]}
              >
                <Text style={styles.modalBtnTxt}>Resync Match</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => setMenuOpen(false)} style={styles.modalBtnPrimary}>
              <Text style={styles.modalBtnTxt}>Resume</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => startGame(state.mode)} style={styles.modalBtnGhost}>
              <Text style={styles.modalBtnTxt}>Reshuffle &amp; Restart</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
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
                setState(null);
              }}
              style={styles.modalBtnGhost}
            >
              <Text style={styles.modalBtnTxt}>Exit to Lobby</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>
    </View>
  );
}

export default function CardMatchScreen() {
  return (
    <PrivateContentGate sectionLabel="Memory Cards">
      <CardMatchScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#210A42' },
  lobbyContent: { paddingHorizontal: 18, gap: 13 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#FDE047', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  heroCard: {
    padding: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1.5,
    borderColor: 'rgba(232,121,249,0.34)',
    gap: 10,
    alignItems: 'center',
  },
  heroGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, width: 196, justifyContent: 'center' },
  heroMiniTile: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMiniTileBack: {
    backgroundColor: '#3B0764',
    borderColor: '#E879F9',
  },
  heroSub: { color: '#E2E8F0', fontSize: 12, textAlign: 'center', lineHeight: 17 },
  sectionLabel: { color: '#FDE047', fontSize: 11, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  gridPicker: { flexDirection: 'row', gap: 8 },
  gridCard: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.6,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    gap: 1,
  },
  gridCardActive: {
    borderColor: '#FDE047',
    backgroundColor: 'rgba(253,224,71,0.16)',
  },
  gridLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  gridMeta: { color: '#E2E8F0', fontSize: 10, fontWeight: '700' },
  gridPairs: { color: '#94A3B8', fontSize: 9.5, fontWeight: '700' },
  row3: { flexDirection: 'row', gap: 9 },
  modeCard: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.8,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    gap: 3,
  },
  modeTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  modeSub: { color: '#CBD5E1', fontSize: 10.5 },
  pillBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
  },
  pillTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  ctaOuter: { borderRadius: 18, overflow: 'hidden', borderWidth: 1.8, borderColor: '#FFFFFF' },
  ctaBtn: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaTxt: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },
  arenaWrap: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 11 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.4)',
  },
  statusTxt: { color: '#FDE047', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  scoreName: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900', flex: 1 },
  scoreNum: { fontSize: 22, fontWeight: '900', marginLeft: 6 },
  turnCenter: { paddingHorizontal: 6 },
  turnCenterTxt: { color: '#CBD5E1', fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  boardCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cardsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBack: {
    backgroundColor: '#3B0764',
    borderWidth: 1.5,
    borderColor: 'rgba(232,121,249,0.52)',
  },
  tileBackMark: { color: '#FDE047', fontWeight: '900', opacity: 0.75 },
  eventBanner: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.44)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  eventTxt: { color: '#FEF3C7', fontSize: 12, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 320, borderRadius: 26, padding: 24, borderWidth: 2, borderColor: '#E879F9', alignItems: 'center', gap: 10 },
  modalTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  modalScore: { color: '#FFFFFF', fontSize: 30, fontWeight: '900' },
  modalBtnPrimary: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#C026D3', alignItems: 'center' },
  modalBtnGhost: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center' },
  modalBtnTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
