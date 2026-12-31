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
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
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
  applyClassicMove,
  applyUltimateMove,
  chooseBestClassicMove,
  chooseBestUltimateMove,
  createInitialTttState,
  type TttDifficulty,
  type TttMode,
  type TttState,
  type TttVariant,
} from '@/services/tictactoe/ticTacToeEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const MARK_COLOR = ['#2DD4BF', '#FB7185'] as const;

const PopInMark = React.memo(function PopInMark({
  text,
  style,
}: {
  text: string;
  style: any;
}) {
  const s = useSharedValue(0.2);
  useEffect(() => {
    s.value = withSpring(1, { damping: 12, stiffness: 320 });
  }, [s]);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: s.value }],
  }));
  return (
    <Animated.Text style={[style, animStyle]}>
      {text}
    </Animated.Text>
  );
});

function TicTacToeScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('tictactoe');
  const markColor = [
    getReadablePaletteAccent(matchPalette.p1Color, 'dark'),
    getReadablePaletteAccent(matchPalette.p2Color, 'dark'),
  ] as const;
  const { width: winW, height: winH } = useWindowDimensions();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const privateSpace = useOptionalPrivateSpace();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: 0 | 1 = params.seat === '1' ? 1 : 0;

  const [variant, setVariant] = useState<TttVariant>('classic');
  const [lobbyMode, setLobbyMode] = useState<'online' | 'bot' | 'local'>('online');
  const [difficulty, setDifficulty] = useState<TttDifficulty>('hard');
  const [state, setState] = useState<TttState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [roomSeat, setRoomSeat] = useState<0 | 1>(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());

  const onlineMatchId = activeRoom?.id ?? inviteMatchId;
  const localSeat: 0 | 1 = activeRoom ? roomSeat : inviteSeat;

  const recordedRef = useRef(false);
  const stateRef = useRef<TttState | null>(null);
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

  useEffect(() => {
    if (!inviteMatchId || activeRoom) return;
    const v: TttVariant = params.mode === 'ultimate' ? 'ultimate' : 'classic';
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
          setVariant(v);
          setLobbyMode('online');
          recordedRef.current = false;
          setState(createInitialTttState(v, 'local', 'hard'));
        });
      return;
    }
    setVariant(v);
    setLobbyMode('online');
    recordedRef.current = false;
    setState(createInitialTttState(v, 'local', 'hard'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, inviteMatchId]);

  const syncAfterMove = useCallback(
    (next: TttState) => {
      stateRef.current = next;
      setState(next);

      if (onlineMatchId) {
        arcade.broadcastGameState('tictactoe', onlineMatchId, next as unknown as Record<string, unknown>);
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
          idempotencyKey: makeIdempotencyKey('ttt'),
          payload: {
            nextState: attachMatchPalette(next as unknown as Record<string, unknown>, getMatchPalettePrefsSync('tictactoe')),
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
            if (res.conflict && res.room.state_json?.variant) {
              lastRemoteSeqRef.current = res.room.seq;
              setActiveRoom(res.room);
              setState(res.room.state_json as unknown as TttState);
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
    return arcade.registerGameStateListener('tictactoe', (mid, incoming) => {
      if (mid !== onlineMatchId) return;
      const inc = incoming as unknown as TttState;
      if (!inc || (inc.variant !== 'classic' && inc.variant !== 'ultimate')) return;
      const cur = stateRef.current;
      if (cur && inc.movesCount > 0 && inc.movesCount < cur.movesCount) return;
      if (inc.movesCount === 0) recordedRef.current = false;
      playGameSfx('ui_tap', 0.45, 30);
      setState(inc);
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
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'tictactoe' });
      if (res.room.state_json?.variant) {
        lastRemoteSeqRef.current = res.room.seq;
        setState(res.room.state_json as unknown as TttState);
      }
    } catch {
      if (mountedRef.current) setReconnecting(true);
    }
  }, [privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'tictactoe');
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
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'tictactoe' });
          if (res.room.seq > lastRemoteSeqRef.current && res.room.state_json?.variant) {
            lastRemoteSeqRef.current = res.room.seq;
            setState(res.room.state_json as unknown as TttState);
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
    const v: TttVariant = room.mode === 'ultimate' ? 'ultimate' : 'classic';
    setVariant(v);
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'tictactoe' });
    const rs = room.state_json as unknown as TttState;
    if (rs && (rs.variant === 'classic' || rs.variant === 'ultimate')) {
      setState(rs);
    } else {
      setState(createInitialTttState(v, 'local', 'hard', [room.host_name || 'Anup', room.guest_name || 'Arya']));
    }
  }, []);

  const handleClassicTap = useCallback(
    (cell: number, fromBot = false) => {
      const cur = stateRef.current;
      if (!cur || cur.variant !== 'classic' || cur.phase !== 'playing') return;
      if (onlineMatchId && !fromBot && cur.turn !== localSeat) return;
      const next = applyClassicMove(cur, cell);
      if (next === cur) return;
      if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
      playGameSfx(next.phase === 'gameover' ? 'victory' : 'ui_tap', 0.6, 35);
      syncAfterMove(next);
    },
    [localSeat, onlineMatchId, syncAfterMove],
  );

  const handleUltimateTap = useCallback(
    (bIdx: number, cIdx: number, fromBot = false) => {
      const cur = stateRef.current;
      if (!cur || cur.variant !== 'ultimate' || cur.phase !== 'playing') return;
      if (onlineMatchId && !fromBot && cur.turn !== localSeat) return;
      const next = applyUltimateMove(cur, bIdx, cIdx);
      if (next === cur) return;
      if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
      const captured = next.meta[bIdx] !== null && cur.meta[bIdx] === null;
      playGameSfx(next.phase === 'gameover' ? 'victory' : captured ? 'capture' : 'ui_tap', 0.6, 35);
      syncAfterMove(next);
    },
    [localSeat, onlineMatchId, syncAfterMove],
  );

  // Bot automation with fallback watchdog
  useEffect(() => {
    if (!state || state.phase !== 'playing' || state.mode !== 'bot' || state.turn !== 1) return;
    const runFallback = () => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 1) return;
      if (cur.variant === 'classic') {
        const idx = cur.board.findIndex((c) => c === null);
        if (idx >= 0) handleClassicTap(idx, true);
      } else {
        for (let b = 0; b < 9; b += 1) {
          if (cur.meta[b] !== null) continue;
          if (cur.activeBoard !== null && cur.activeBoard !== b) continue;
          const c = cur.boards[b].findIndex((v) => v === null);
          if (c >= 0) { handleUltimateTap(b, c, true); return; }
        }
      }
    };
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 1) return;
      try {
        if (cur.variant === 'classic') {
          const m = chooseBestClassicMove(cur);
          if (m !== null) handleClassicTap(m, true);
          else runFallback();
        } else {
          const m = chooseBestUltimateMove(cur);
          if (m) handleUltimateTap(m.board, m.cell, true);
          else runFallback();
        }
      } catch {
        runFallback();
      }
    }, 360);
    const wd = setTimeout(runFallback, 2800);
    return () => {
      clearTimeout(t);
      clearTimeout(wd);
    };
  }, [handleClassicTap, handleUltimateTap, state?.phase, state?.turn, state?.movesCount]);

  useEffect(() => {
    if (!state || state.phase !== 'gameover' || recordedRef.current || !onlineMatchId) return;
    recordedRef.current = true;
    if (state.winner === 'draw') void recordArcadeMatchWin('tictactoe', 'draw');
    else if (state.winner === 0) void recordArcadeMatchWin('tictactoe', 'anup');
    else void recordArcadeMatchWin('tictactoe', 'arya');
  }, [onlineMatchId, state]);

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
    if (!next) playGameSfx('ui_tap', 0.45, 30);
  };

  const startGame = (selectedMode: TttMode) => {
    recordedRef.current = false;
    setMenuOpen(false);
    const v = state?.variant ?? variant;
    const fresh = createInitialTttState(
      v,
      onlineMatchId ? 'local' : selectedMode,
      difficulty,
      activeRoom ? [activeRoom.host_name || 'Anup', activeRoom.guest_name || 'Arya'] : undefined,
    );
    syncAfterMove(fresh);
  };

  const initialRoomState = useMemo(
    () => createInitialTttState(variant, 'local', 'hard') as unknown as Record<string, unknown>,
    [variant],
  );

  // LOBBY
  if (!state) {
    return (
      <View style={styles.root}>
        <LinearGradient colors={['#042F2E', '#0F172A', '#1E1B4B']} style={StyleSheet.absoluteFill} />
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
              <Text style={styles.eyebrow}>CLASSIC &amp; ULTIMATE</Text>
              <Text style={styles.title}>Tic-Tac-Toe</Text>
            </View>
            <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={19} color="#FDE047" />
            </TouchableOpacity>
          </View>

          <GameInviteStatusBar />

          <Text style={styles.sectionLabel}>Board Style</Text>
          <View style={styles.row2}>
            {(
              [
                { id: 'classic', title: 'Classic 3×3', sub: 'Fast 3 in a row' },
                { id: 'ultimate', title: 'Ultimate 9×9', sub: 'Meta-grid strategy' },
              ] as const
            ).map((v) => {
              const active = variant === v.id;
              return (
                <TouchableOpacity
                  key={v.id}
                  onPress={() => setVariant(v.id)}
                  style={[styles.variantCard, active && styles.variantCardActive]}
                >
                  <Text style={styles.modeTitle}>{v.title}</Text>
                  <Text style={styles.modeSub}>{v.sub}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.sectionLabel}>Match Mode</Text>
          <View style={styles.row3}>
            {(
              [
                { id: 'online', title: 'Online', sub: '2 Phones', icon: 'wifi', color: '#4ADE80' },
                { id: 'bot', title: 'vs Bot', sub: 'Smart AI', icon: 'hardware-chip', color: '#2DD4BF' },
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
                {(['easy', 'medium', 'hard'] as TttDifficulty[]).map((d) => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setDifficulty(d)}
                    style={[
                      styles.pillBtn,
                      difficulty === d && { backgroundColor: '#14B8A6', borderColor: '#99F6E4' },
                    ]}
                  >
                    <Text style={[styles.pillTxt, difficulty === d && { color: '#042F2E' }]}>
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
                <LinearGradient colors={['#2DD4BF', '#0D9488']} style={styles.ctaBtn}>
                  <Ionicons name="key" size={18} color="#042F2E" />
                  <Text style={[styles.ctaTxt, { color: '#042F2E' }]}>Private Room Code</Text>
                </LinearGradient>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  void arcade.sendGameInvite(
                    'tictactoe',
                    variant,
                    `Tic-Tac-Toe · ${variant === 'ultimate' ? 'Ultimate' : 'Classic'}`,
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
              <LinearGradient colors={['#2DD4BF', '#0F766E']} style={styles.ctaBtn}>
                <Ionicons name="play" size={20} color="#042F2E" />
                <Text style={[styles.ctaTxt, { color: '#042F2E' }]}>
                  Start {variant === 'ultimate' ? 'Ultimate' : 'Classic'}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
        </ScrollView>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="tictactoe"
          mode={variant}
          gameLabel={`Tic-Tac-Toe (${variant === 'ultimate' ? 'Ultimate' : 'Classic'})`}
          initialState={initialRoomState}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // ACTIVE GAME
  const isHumanTurn = onlineMatchId ? state.turn === localSeat : state.mode === 'local' || state.turn === 0;
  const boardSize = Math.min(winW - 24, winH - insets.top - insets.bottom - 240, 396);
  const p0Name = state.playerNames[0];
  const p1Name = state.playerNames[1];

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#042F2E', '#0F172A', '#1E1B4B']} style={StyleSheet.absoluteFill} />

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
            <Text style={[styles.turnMark, { color: markColor[state.turn] }]}>
              {state.turn === 0 ? 'X' : 'O'}
            </Text>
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
              state.turn === 0 && { borderColor: markColor[0], backgroundColor: `${markColor[0]}26` },
            ]}
          >
            <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: matchPalette.p1Color.primary, borderWidth: 1, borderColor: matchPalette.p1Color.hudBorder }} />
            <Text style={[styles.chipMark, { color: markColor[0] }]}>X</Text>
            <Text style={styles.chipName} numberOfLines={1}>{p0Name}</Text>
          </View>
          {activeRoom && <Text style={styles.roomBadge}>{activeRoom.room_code}</Text>}
          <View
            style={[
              styles.playerChip,
              state.turn === 1 && { borderColor: markColor[1], backgroundColor: `${markColor[1]}26` },
            ]}
          >
            <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: matchPalette.p2Color.primary, borderWidth: 1, borderColor: matchPalette.p2Color.hudBorder }} />
            <Text style={[styles.chipMark, { color: markColor[1] }]}>O</Text>
            <Text style={styles.chipName} numberOfLines={1}>{p1Name}</Text>
          </View>
        </View>

        {state.variant === 'classic' ? (
          <View style={[styles.classicGrid, { width: boardSize, height: boardSize }]}>
            {state.board.map((cell, idx) => {
              const isWin = state.winLine.includes(idx);
              return (
                <Pressable
                  key={idx}
                  disabled={cell !== null || !isHumanTurn || state.phase !== 'playing'}
                  onPress={() => handleClassicTap(idx)}
                  style={[
                    styles.classicCell,
                    isWin && {
                      backgroundColor: cell === 0 ? `${markColor[0]}38` : `${markColor[1]}38`,
                      borderColor: '#FDE047',
                    },
                  ]}
                >
                  {cell !== null && (
                    <PopInMark
                      text={cell === 0 ? 'X' : 'O'}
                      style={[styles.classicMark, { color: markColor[cell] }]}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={[styles.ultGrid, { width: boardSize, height: boardSize }]}>
            {state.boards.map((sub, bIdx) => {
              const metaOwner = state.meta[bIdx];
              const isAllowed =
                state.phase === 'playing' &&
                metaOwner === null &&
                (state.activeBoard === null || state.activeBoard === bIdx);
              const isMetaWin = state.winLine.includes(bIdx);

              return (
                <View
                  key={bIdx}
                  style={[
                    styles.ultSubBoard,
                    isAllowed && isHumanTurn && styles.ultSubActive,
                    isMetaWin && { borderColor: '#FDE047', borderWidth: 2.5 },
                  ]}
                >
                  {metaOwner !== null ? (
                    <View
                      style={[
                        styles.ultCapturedOverlay,
                        {
                          backgroundColor:
                            metaOwner === 0
                              ? `${markColor[0]}38`
                              : metaOwner === 1
                                ? `${markColor[1]}38`
                                : 'rgba(148,163,184,0.18)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.ultCapturedMark,
                          {
                            color:
                              metaOwner === 0 ? markColor[0] : metaOwner === 1 ? markColor[1] : '#94A3B8',
                          },
                        ]}
                      >
                        {metaOwner === 0 ? 'X' : metaOwner === 1 ? 'O' : '—'}
                      </Text>
                    </View>
                  ) : (
                    sub.map((cell, cIdx) => {
                      const isLast =
                        state.lastMove?.board === bIdx && state.lastMove?.cell === cIdx;
                      return (
                        <Pressable
                          key={cIdx}
                          disabled={!isAllowed || cell !== null || !isHumanTurn}
                          onPress={() => handleUltimateTap(bIdx, cIdx)}
                          style={[
                            styles.ultCell,
                            isLast && { backgroundColor: 'rgba(253,224,71,0.18)' },
                          ]}
                        >
                          {cell !== null && (
                            <Text style={[styles.ultMark, { color: markColor[cell] }]}>
                              {cell === 0 ? 'X' : 'O'}
                            </Text>
                          )}
                        </Pressable>
                      );
                    })
                  )}
                </View>
              );
            })}
          </View>
        )}

        <Text style={styles.hintTxt}>
          {state.variant === 'ultimate'
            ? state.activeBoard === null
              ? 'Free choice: play inside any open mini-board!'
              : 'Play inside the highlighted mini-board'
            : 'Get 3 in a row to win'}
        </Text>
      </View>

      {/* Game Over Modal */}
      <Modal visible={state.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#042F2E', '#0F172A']} style={styles.modalCard}>
            <Text style={{ fontSize: 44 }}>{state.winner === 'draw' ? '🤝' : '🏆'}</Text>
            <Text style={styles.eyebrow}>
              {state.variant === 'ultimate' ? 'ULTIMATE MATCH' : 'CLASSIC MATCH'}
            </Text>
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
                <Text style={[styles.modalBtnTxt, { color: '#042F2E' }]}>Play Again</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>

      {/* Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#042F2E', '#0F172A']} style={[styles.modalCard, { maxWidth: 348 }]}>
            <Text style={styles.modalTitle}>Tic-Tac-Toe</Text>
            <MatchPalettePicker
              compact
              gameType="tictactoe"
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
              <Text style={[styles.modalBtnTxt, { color: '#042F2E' }]}>Resume</Text>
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

export default function TicTacToeScreen() {
  return (
    <PrivateContentGate sectionLabel="Tic-Tac-Toe">
      <TicTacToeScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#042F2E' },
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
  eyebrow: { color: '#5EEAD4', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  sectionLabel: { color: '#FDE047', fontSize: 11, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  row2: { flexDirection: 'row', gap: 10 },
  row3: { flexDirection: 'row', gap: 9 },
  variantCard: {
    flex: 1,
    padding: 15,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.8,
    borderColor: 'rgba(255,255,255,0.14)',
    gap: 3,
  },
  variantCardActive: { borderColor: '#2DD4BF', backgroundColor: 'rgba(45,212,191,0.18)' },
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
  modeTitle: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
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
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  topBar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  turnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  turnMark: { fontSize: 15, fontWeight: '900' },
  turnTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900', letterSpacing: 0.6 },
  playersBar: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  playerChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  chipMark: { fontSize: 18, fontWeight: '900' },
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
  classicGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    padding: 10,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.34)',
    borderWidth: 2,
    borderColor: 'rgba(94,234,212,0.36)',
  },
  classicCell: {
    width: '31%',
    height: '31%',
    flexGrow: 1,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  classicMark: { fontSize: 56, fontWeight: '900' },
  ultGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 6,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.42)',
    borderWidth: 2,
    borderColor: 'rgba(94,234,212,0.36)',
  },
  ultSubBoard: {
    width: '31.8%',
    height: '31.8%',
    flexGrow: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: 10,
    padding: 2,
    gap: 2,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  ultSubActive: {
    borderColor: '#FDE047',
    backgroundColor: 'rgba(253,224,71,0.09)',
  },
  ultCell: {
    width: '31.5%',
    height: '31.5%',
    flexGrow: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ultMark: { fontSize: 16, fontWeight: '900' },
  ultCapturedOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  ultCapturedMark: { fontSize: 48, fontWeight: '900' },
  hintTxt: { color: '#CBD5E1', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 320, borderRadius: 26, padding: 24, borderWidth: 2, borderColor: '#2DD4BF', alignItems: 'center', gap: 10 },
  modalTitle: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  modalBtnPrimary: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#2DD4BF', alignItems: 'center' },
  modalBtnGhost: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center' },
  modalBtnTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
