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
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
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
import type { TunedPuckPaletteId } from '@/services/games/gamePuckPalettes';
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
  C4_COLS,
  C4_ROWS,
  applyC4Move,
  chooseBestC4Col,
  createInitialC4State,
  type C4Difficulty,
  type C4GameState,
  type C4Mode,
} from '@/services/connect4/connect4Engine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const DISC_COLORS = ['#FB7185', '#FACC15'] as const;
const DISC_BORDERS = ['#FFE4E6', '#FEF9C3'] as const;

function Connect4ScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('connect4');
  const discColors = [matchPalette.p1Color.primary, matchPalette.p2Color.primary] as const;
  const discBorders = [matchPalette.p1Color.hudBorder, matchPalette.p2Color.hudBorder] as const;
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const privateSpace = useOptionalPrivateSpace();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: 0 | 1 = params.seat === '1' ? 1 : 0;

  const [lobbyMode, setLobbyMode] = useState<'online' | 'bot' | 'local'>('online');
  const [difficulty, setDifficulty] = useState<C4Difficulty>('medium');
  const [state, setState] = useState<C4GameState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [roomSeat, setRoomSeat] = useState<0 | 1>(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());

  const onlineMatchId = activeRoom?.id ?? inviteMatchId;
  const localSeat: 0 | 1 = activeRoom ? roomSeat : inviteSeat;

  const dropAnimSV = useSharedValue(0);
  const lastDropStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dropAnimSV.value }],
  }));
  const recordedRef = useRef(false);
  const stateRef = useRef<C4GameState | null>(null);
  const mountedRef = useRef(true);
  const lastRemoteSeqRef = useRef(0);
  const activeRoomRef = useRef<GameRoomRow | null>(activeRoom);
  activeRoomRef.current = activeRoom;
  stateRef.current = state;

  useEffect(() => {
    mountedRef.current = true;
    void loadGameSfxMuted().then(setSfxMuted);
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const boardW = Math.min(winW - 22, winH - insets.top - insets.bottom - 260, 412);
  const cellPad = 6;
  const cellSize = Math.floor((boardW - cellPad * 2) / C4_COLS);
  const exactBoardW = cellSize * C4_COLS + cellPad * 2;
  const exactBoardH = cellSize * C4_ROWS + cellPad * 2;

  const animateDrop = useCallback(() => {
    const startOffset = -Math.max(220, exactBoardH * 0.85);
    dropAnimSV.value = startOffset;
    dropAnimSV.value = withSpring(0, { damping: 13, stiffness: 210, mass: 0.9 });
  }, [dropAnimSV, exactBoardH]);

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
          recordedRef.current = false;
          setLobbyMode('online');
          setState(createInitialC4State('local', 'medium'));
        });
      return;
    }
    recordedRef.current = false;
    setLobbyMode('online');
    setState(createInitialC4State('local', 'medium'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, inviteMatchId]);

  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('connect4', (mid, incoming) => {
      if (mid !== onlineMatchId) return;
      const incomingState = incoming as unknown as C4GameState;
      if (!incomingState || !Array.isArray(incomingState.board)) return;
      const cur = stateRef.current;
      if (cur && incomingState.movesCount > 0 && incomingState.movesCount < cur.movesCount) return;
      if (incomingState.movesCount === 0) recordedRef.current = false;
      animateDrop();
      playGameSfx('token_step', 0.45, 35);
      setState(incomingState);
    });
  }, [animateDrop, arcade, onlineMatchId]);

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
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'connect4' });
      if (Array.isArray(res.room.state_json?.board)) {
        lastRemoteSeqRef.current = res.room.seq;
        setState(res.room.state_json as unknown as C4GameState);
      }
    } catch {
      if (mountedRef.current) setReconnecting(true);
    }
  }, [privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'connect4');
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

  // Heartbeat, palette sync, AppState resume & reconnection sync for private rooms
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
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'connect4' });
          if (res.room.seq > lastRemoteSeqRef.current && Array.isArray(res.room.state_json?.board)) {
            lastRemoteSeqRef.current = res.room.seq;
            setState(res.room.state_json as unknown as C4GameState);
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

  const handleEnterRoom = useCallback((room: GameRoomRow, seat: 0 | 1) => {
    setRoomModalOpen(false);
    activeRoomRef.current = room;
    setActiveRoom(room);
    setRoomSeat(seat);
    setLobbyMode('online');
    recordedRef.current = false;
    lastRemoteSeqRef.current = room.seq;
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'connect4' });
    const rs = room.state_json as unknown as C4GameState;
    if (rs && Array.isArray(rs.board) && rs.board.length === C4_ROWS) {
      setState(rs);
    } else {
      setState(createInitialC4State('local', 'medium', [room.host_name || 'Anup', room.guest_name || 'Arya']));
    }
  }, []);

  const commitCol = useCallback(
    (col: number, fromBot = false) => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing') return;
      if (onlineMatchId && !fromBot && cur.turn !== localSeat) return;

      const next = applyC4Move(cur, col);
      if (next === cur) return;

      animateDrop();
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
      if (next.phase === 'gameover') {
        playGameSfx('victory', 0.85, 60);
      } else {
        playGameSfx('token_step', 0.5, 35);
      }

      stateRef.current = next;
      setState(next);

      if (onlineMatchId) {
        arcade.broadcastGameState('connect4', onlineMatchId, next as unknown as Record<string, unknown>);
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
          idempotencyKey: makeIdempotencyKey('c4'),
          payload: {
            nextState: attachMatchPalette(next as unknown as Record<string, unknown>, getMatchPalettePrefsSync('connect4')),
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
            if (res.conflict && Array.isArray(res.room.state_json?.board)) {
              lastRemoteSeqRef.current = res.room.seq;
              setActiveRoom(res.room);
              setState(res.room.state_json as unknown as C4GameState);
              return;
            }
            if (res.room.seq > lastRemoteSeqRef.current) lastRemoteSeqRef.current = res.room.seq;
            setActiveRoom(res.room);
          })
          .catch(() => undefined);
      }
    },
    [animateDrop, arcade, localSeat, onlineMatchId, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId],
  );

  // Bot turn with fallback watchdog
  useEffect(() => {
    if (!state || state.phase !== 'playing' || state.mode !== 'bot' || state.turn !== 1) return;
    const runFallback = () => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 1) return;
      for (let c = 0; c < C4_COLS; c += 1) {
        if (cur.board[0][c] === null) { commitCol(c, true); return; }
      }
    };
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 1) return;
      try {
        const col = chooseBestC4Col(cur);
        if (col !== null) commitCol(col, true);
        else runFallback();
      } catch {
        runFallback();
      }
    }, 380);
    const wd = setTimeout(runFallback, 2800);
    return () => {
      clearTimeout(t);
      clearTimeout(wd);
    };
  }, [commitCol, state?.phase, state?.turn, state?.movesCount]);

  useEffect(() => {
    if (!state || state.phase !== 'gameover' || recordedRef.current || !onlineMatchId) return;
    recordedRef.current = true;
    if (state.winner === 'draw') void recordArcadeMatchWin('connect4', 'draw');
    else if (state.winner === 0) void recordArcadeMatchWin('connect4', 'anup');
    else void recordArcadeMatchWin('connect4', 'arya');
  }, [onlineMatchId, state]);

  const winSet = useMemo(() => {
    const set = new Set<string>();
    if (!state) return set;
    for (const c of state.winningCells) set.add(`${c.row}:${c.col}`);
    return set;
  }, [state]);

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
    if (!next) playGameSfx('ui_tap', 0.45, 30);
  };

  const startGame = (selectedMode: C4Mode) => {
    recordedRef.current = false;
    setMenuOpen(false);
    const fresh = createInitialC4State(
      onlineMatchId ? 'local' : selectedMode,
      difficulty,
      activeRoom ? [activeRoom.host_name || 'Anup', activeRoom.guest_name || 'Arya'] : undefined,
    );
    stateRef.current = fresh;
    setState(fresh);
    if (onlineMatchId) {
      arcade.broadcastGameState('connect4', onlineMatchId, fresh as unknown as Record<string, unknown>);
    }
  };

  const initialRoomState = useMemo(
    () => createInitialC4State('local', 'medium') as unknown as Record<string, unknown>,
    [],
  );

  // LOBBY
  if (!state) {
    return (
      <View style={styles.root}>
        <LinearGradient colors={['#0C1B3A', '#172554', '#0F172A']} style={StyleSheet.absoluteFill} />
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
              <Text style={styles.eyebrow}>STRATEGY · 4 IN A ROW</Text>
              <Text style={styles.title}>Connect 4</Text>
            </View>
            <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={19} color="#FDE047" />
            </TouchableOpacity>
          </View>

          <GameInviteStatusBar />

          <View style={styles.heroPreview}>
            <View style={styles.heroMiniGrid}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                <View
                  key={i}
                  style={[
                    styles.heroSlot,
                    i === 1 || i === 5 || i === 6
                      ? { backgroundColor: '#FB7185' }
                      : i === 2 || i === 4
                        ? { backgroundColor: '#FACC15' }
                        : null,
                  ]}
                />
              ))}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.heroTitle}>Drop &amp; Connect Four</Text>
              <Text style={styles.heroSub}>Rose (Anup) vs Gold (Arya) · Horizontal, vertical or diagonal</Text>
            </View>
          </View>

          <Text style={styles.sectionLabel}>Match Mode</Text>
          <View style={styles.row3}>
            {(
              [
                { id: 'online', title: 'Online', sub: '2 Phones', icon: 'wifi', color: '#4ADE80' },
                { id: 'bot', title: 'vs Bot', sub: 'Smart AI', icon: 'hardware-chip', color: '#FACC15' },
                { id: 'local', title: 'Pass & Play', sub: 'Same Phone', icon: 'people', color: '#FB7185' },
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
              <Text style={styles.sectionLabel}>AI Difficulty</Text>
              <View style={styles.row3}>
                {(['easy', 'medium', 'hard'] as C4Difficulty[]).map((d) => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setDifficulty(d)}
                    style={[
                      styles.pillBtn,
                      difficulty === d && { backgroundColor: '#F59E0B', borderColor: '#FEF08A' },
                    ]}
                  >
                    <Text style={[styles.pillTxt, difficulty === d && { color: '#0B1120' }]}>
                      {d.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          {lobbyMode === 'online' ? (
            <View style={{ gap: 10, marginTop: 6 }}>
              <TouchableOpacity onPress={() => setRoomModalOpen(true)} style={styles.ctaOuter}>
                <LinearGradient colors={['#F59E0B', '#D97706']} style={styles.ctaBtn}>
                  <Ionicons name="key" size={18} color="#0B1120" />
                  <Text style={[styles.ctaTxt, { color: '#0B1120' }]}>Private Room Code</Text>
                </LinearGradient>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void arcade.sendGameInvite('connect4', 'classic', 'Connect 4')}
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
              <LinearGradient colors={['#FB7185', '#E11D48']} style={styles.ctaBtn}>
                <Ionicons name="play" size={20} color="#FFFFFF" />
                <Text style={styles.ctaTxt}>Start Connect 4</Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
        </ScrollView>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="connect4"
          mode="classic"
          gameLabel="Connect 4"
          initialState={initialRoomState}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // ACTIVE BOARD
  const isHumanTurn = onlineMatchId ? state.turn === localSeat : state.mode === 'local' || state.turn === 0;
  const p0Name = onlineMatchId ? (localSeat === 0 ? 'You' : activeRoom?.host_name || 'Anup') : 'Anup';
  const p1Name = onlineMatchId
    ? localSeat === 1
      ? 'You'
      : activeRoom?.guest_name || 'Arya'
    : state.mode === 'bot'
      ? `Bot (${state.difficulty.toUpperCase()})`
      : 'Arya';

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#09142B', '#172554', '#0A0F1F']} style={StyleSheet.absoluteFill} />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 10) + 4, paddingBottom: Math.max(insets.bottom, 16) + 10 },
        ]}
      >
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={styles.iconBtn}>
            <Ionicons name="menu" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.turnPill}>
            <View style={[styles.turnDot, { backgroundColor: discColors[state.turn] }]} />
            <Text style={styles.turnTxt}>
              {reconnecting
                ? 'RECONNECTING…'
                : opponentOfflineSec !== null && opponentOfflineSec >= 12
                  ? `OFFLINE (${opponentOfflineSec}s)`
                  : state.phase === 'gameover'
                    ? state.winner === 'draw'
                      ? 'DRAW MATCH'
                      : `${state.winner === 0 ? p0Name : p1Name} WINS!`
                    : isHumanTurn
                      ? `${state.turn === 0 ? p0Name : p1Name}'S TURN`
                      : 'WAITING…'}
            </Text>
          </View>
          <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
            <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#FDE047" />
          </TouchableOpacity>
        </View>

        <View style={styles.playersBar}>
          <View
            style={[
              styles.playerChip,
              state.turn === 0 && { borderColor: discBorders[0], backgroundColor: `${discColors[0]}26` },
            ]}
          >
            <View style={[styles.chipDisc, { backgroundColor: discColors[0], borderWidth: 1.5, borderColor: discBorders[0] }]} />
            <Text style={styles.chipName} numberOfLines={1}>{p0Name}</Text>
          </View>
          {activeRoom && <Text style={styles.roomBadge}>{activeRoom.room_code}</Text>}
          <View
            style={[
              styles.playerChip,
              state.turn === 1 && { borderColor: discBorders[1], backgroundColor: `${discColors[1]}26` },
            ]}
          >
            <View style={[styles.chipDisc, { backgroundColor: discColors[1], borderWidth: 1.5, borderColor: discBorders[1] }]} />
            <Text style={styles.chipName} numberOfLines={1}>{p1Name}</Text>
          </View>
        </View>

        {/* Drop Indicator Row */}
        <View style={[styles.colArrows, { width: exactBoardW, paddingHorizontal: cellPad }]}>
          {Array.from({ length: C4_COLS }).map((_, col) => {
            const full = state.board[0][col] !== null;
            return (
              <Pressable
                key={col}
                disabled={full || !isHumanTurn || state.phase !== 'playing'}
                onPress={() => commitCol(col)}
                style={[styles.arrowBtn, { width: cellSize }]}
              >
                <Ionicons
                  name="caret-down"
                  size={20}
                  color={full || !isHumanTurn || state.phase !== 'playing' ? 'rgba(255,255,255,0.12)' : discColors[state.turn]}
                />
              </Pressable>
            );
          })}
        </View>

        {/* Royal Blue Connect 4 Frame */}
        <View style={[styles.boardFrame, { width: exactBoardW, height: exactBoardH, padding: cellPad }]}>
          {Array.from({ length: C4_ROWS }).map((_, r) => (
            <View key={r} style={styles.boardRow}>
              {Array.from({ length: C4_COLS }).map((__, c) => {
                const cell = state.board[r][c];
                const isLast = state.lastMove?.row === r && state.lastMove?.col === c;
                const isWin = winSet.has(`${r}:${c}`);
                const dropDistance = isLast ? (r + 1) * cellSize : 0;

                return (
                  <Pressable
                    key={c}
                    disabled={state.board[0][c] !== null || !isHumanTurn || state.phase !== 'playing'}
                    onPress={() => commitCol(c)}
                    style={[styles.slotCell, { width: cellSize, height: cellSize }]}
                  >
                    <View style={styles.slotHole}>
                      {cell !== null && (
                        <Animated.View
                          style={[
                            styles.disc,
                            {
                              backgroundColor: discColors[cell],
                              borderColor: isWin ? '#FFFFFF' : discBorders[cell],
                              borderWidth: isWin ? 3.5 : 2,
                            },
                            isLast && lastDropStyle,
                            isWin && styles.discWin,
                          ]}
                        >
                          <View style={styles.discInnerRing} />
                        </Animated.View>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        <Text style={styles.hintTxt}>
          {isHumanTurn && state.phase === 'playing'
            ? 'Tap any column to drop your disc'
            : state.phase === 'gameover'
              ? 'Tap Play Again for a rematch'
              : 'Waiting for opponent move…'}
        </Text>
      </View>

      {/* Game Over Modal */}
      <Modal visible={state.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#1E293B', '#0F172A']} style={styles.modalCard}>
            <Text style={{ fontSize: 44 }}>{state.winner === 'draw' ? '🤝' : '🏆'}</Text>
            <Text style={styles.eyebrow}>MATCH COMPLETE</Text>
            <Text style={styles.modalTitle}>
              {state.winner === 'draw'
                ? "It's a Draw!"
                : `${state.winner === 0 ? p0Name : p1Name} Wins!`}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 4 }}>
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
          <LinearGradient colors={['#1E293B', '#0F172A']} style={[styles.modalCard, { maxWidth: 348 }]}>
            <Text style={styles.modalTitle}>Connect 4</Text>
            <MatchPalettePicker
              compact
              gameType="connect4"
              paletteId={matchPaletteId}
              swapped={matchPaletteSwapped}
              p1Label={p0Name}
              p2Label={p1Name}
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
              <Text style={styles.modalBtnTxt}>Restart</Text>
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

export default function Connect4Screen() {
  return (
    <PrivateContentGate sectionLabel="Connect 4">
      <Connect4ScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0C1B3A' },
  lobbyContent: { paddingHorizontal: 18, gap: 14 },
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
  eyebrow: { color: '#FDE047', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  heroPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(30, 58, 138, 0.55)',
    borderWidth: 1.5,
    borderColor: 'rgba(250, 204, 21, 0.36)',
  },
  heroMiniGrid: {
    width: 84,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    padding: 6,
    borderRadius: 12,
    backgroundColor: '#1D4ED8',
  },
  heroSlot: { width: 15, height: 15, borderRadius: 7.5, backgroundColor: '#0F172A' },
  heroTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  heroSub: { color: '#CBD5E1', fontSize: 11.5, lineHeight: 16 },
  sectionLabel: { color: '#FDE047', fontSize: 11, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  row3: { flexDirection: 'row', gap: 9 },
  modeCard: {
    flex: 1,
    paddingVertical: 14,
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
  ctaTxt: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  topBar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  turnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(15,23,42,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  turnDot: { width: 10, height: 10, borderRadius: 5 },
  turnTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900', letterSpacing: 0.6 },
  playersBar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  playerChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  playerChipActiveRose: { borderColor: '#FB7185', backgroundColor: 'rgba(251,113,133,0.18)' },
  playerChipActiveGold: { borderColor: '#FACC15', backgroundColor: 'rgba(250,204,21,0.18)' },
  chipDisc: { width: 16, height: 16, borderRadius: 8 },
  chipName: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', flex: 1 },
  roomBadge: {
    color: '#FDE047',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(250,204,21,0.14)',
  },
  colArrows: { flexDirection: 'row', height: 24, alignItems: 'center' },
  arrowBtn: { alignItems: 'center', justifyContent: 'center' },
  boardFrame: {
    borderRadius: 22,
    backgroundColor: '#1D4ED8',
    borderWidth: 3,
    borderColor: '#60A5FA',
    overflow: 'hidden',
  },
  boardRow: { flexDirection: 'row' },
  slotCell: { alignItems: 'center', justifyContent: 'center', padding: 3 },
  slotHole: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#0B1224',
    padding: 2,
    overflow: 'hidden',
  },
  disc: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discWin: {
    transform: [{ scale: 1.05 }],
  },
  discInnerRing: {
    width: '66%',
    height: '66%',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
  },
  hintTxt: { color: '#CBD5E1', fontSize: 12, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 320, borderRadius: 26, padding: 24, borderWidth: 2, borderColor: '#FACC15', alignItems: 'center', gap: 10 },
  modalTitle: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  modalBtnPrimary: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#F59E0B', alignItems: 'center' },
  modalBtnGhost: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center' },
  modalBtnTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
