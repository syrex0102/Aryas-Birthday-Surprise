import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  AppState,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  CHESS_PIECE_STYLES,
  CHESS_THEMES,
  loadCollectionState,
  type ChessPieceStyleDef,
  type ChessThemeDef,
} from '@/services/collection/collectionCatalog';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useHighRefreshRateForGame } from '@/modules/adaptive-performance';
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
  CHESS_TIME_CONTROLS,
  createInitialChessState,
  getLegalMovesForSquare,
  makeChessMove,
  offerChessDraw,
  pickChessBotMove,
  resignChessGame,
  respondChessDraw,
  timeoutChessClock,
  type ChessColor,
  type ChessGameState,
  type ChessMove,
  type ChessPiece,
  type ChessPieceType,
  type ChessTimeControlId,
  type PromotionPiece,
  type SquareCoord,
} from '@/services/chess/chessEngine';
import { ChessPieceSvg } from '@/components/chess/ChessPieceSvg';
import {
  loadChessHistory,
  replayChessHistoryAtPly,
  saveChessHistoryRecord,
  type ChessHistoryRecord,
} from '@/services/chess/chessHistoryStore';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const HERO_PIECES: ChessPieceType[] = ['k', 'q', 'r', 'b', 'n', 'p'];

function formatClock(ms: number | null): string {
  if (ms === null) return '∞';
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function ChessScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: 0 | 1 = params.seat === '1' ? 1 : 0;
  const arcade = useCarrom();
  const privateSpace = useOptionalPrivateSpace();
  const { width: winW } = useWindowDimensions();
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('chess');

  const [timeControl, setTimeControl] = useState<ChessTimeControlId>('rapid10');
  const [mode, setMode] = useState<'online' | 'ai' | 'local'>('ai');
  const [state, setState] = useState<ChessGameState | null>(null);
  const [selected, setSelected] = useState<SquareCoord | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: SquareCoord; to: SquareCoord } | null>(null);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [myColor, setMyColor] = useState<ChessColor>('w');
  const [reconnecting, setReconnecting] = useState(false);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [boardTheme, setBoardTheme] = useState<ChessThemeDef>(CHESS_THEMES[0]);
  const [pieceStyle, setPieceStyle] = useState<ChessPieceStyleDef>(CHESS_PIECE_STYLES[0]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyRecords, setHistoryRecords] = useState<ChessHistoryRecord[]>([]);
  const [replayItem, setReplayItem] = useState<ChessHistoryRecord | null>(null);
  const [replayPly, setReplayPly] = useState(0);
  const matchStartedAtRef = useRef(Date.now());

  const replayBoardState = useMemo(
    () => (replayItem ? replayChessHistoryAtPly(replayItem.moveHistory, replayPly, replayItem.timeControl) : null),
    [replayItem, replayPly],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadCollectionState().then((col) => {
        if (!active) return;
        const found =
          CHESS_THEMES.find((t) => t.id === col.equippedChessThemeId) ?? CHESS_THEMES[0];
        const foundPieces =
          CHESS_PIECE_STYLES.find((p) => p.id === col.equippedChessPieceStyleId) ??
          CHESS_PIECE_STYLES[0];
        setBoardTheme(found);
        setPieceStyle(foundPieces);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  const stateRef = useRef<ChessGameState | null>(null);
  stateRef.current = state;
  const roomRef = useRef<GameRoomRow | null>(activeRoom);
  roomRef.current = activeRoom;
  const recordedWinRef = useRef(false);
  const hydratedInviteRef = useRef<string | null>(null);

  const isOnline = Boolean(activeRoom);
  const flipBoard = isOnline && myColor === 'b';
  const boardSize = Math.max(280, Math.min(winW - 18, 420));
  const sqSize = boardSize / 8;

  useEffect(() => {
    void loadGameSfxMuted().then(setSfxMuted);
    void loadChessHistory().then(setHistoryRecords);
  }, []);

  const legalMoves = useMemo<ChessMove[]>(() => {
    if (!state || !selected) return [];
    return getLegalMovesForSquare(state, selected);
  }, [selected, state]);

  const legalTargetSet = useMemo(
    () => new Set(legalMoves.map((m) => `${m.to.r},${m.to.c}`)),
    [legalMoves],
  );

  const commitOnlineState = useCallback(
    (next: ChessGameState, finished = false) => {
      const liveRoom = roomRef.current;
      const id = privateSpace?.identity;
      if (!liveRoom || !id?.vaultId || !id.deviceId) return;
      const curPal = getMatchPalettePrefsSync('chess');
      const stateWithPal = attachMatchPalette(next as unknown as Record<string, unknown>, curPal);
      arcade.broadcastGameState('chess', liveRoom.id, { kind: 'state', state: stateWithPal });
      void sendGameRoomActionWithRetry({
        vaultId: id.vaultId,
        deviceId: id.deviceId,
        roomId: liveRoom.id,
        actionType: 'move',
        expectedSeq: liveRoom.seq,
        idempotencyKey: makeIdempotencyKey(`chess-move-${next.seq}`),
        payload: {
          nextState: stateWithPal,
          nextTurnSeat: next.turn === 'w' ? 0 : 1,
          finished,
          winnerSeat: next.winner === 'w' ? 0 : next.winner === 'b' ? 1 : undefined,
          winnerLabel:
            next.winner === 'w'
              ? liveRoom.host_name
              : next.winner === 'b'
                ? liveRoom.guest_name ?? 'Partner'
                : 'Draw',
          endReason: next.endReason ?? undefined,
        },
      })
        .then((res) => {
          roomRef.current = res.room;
          setActiveRoom(res.room);
          if (res.conflict && res.room.state_json && Array.isArray((res.room.state_json as { board?: unknown }).board)) {
            setPendingPromo(null);
            setState(res.room.state_json as unknown as ChessGameState);
          }
        })
        .catch(() => undefined);
    },
    [arcade, privateSpace?.identity],
  );

  const resyncOnlineRoom = useCallback(async () => {
    const liveRoom = roomRef.current;
    const id = privateSpace?.identity;
    if (!liveRoom || !id?.vaultId || !id.deviceId) return;
    try {
      const res = await syncGameRoom({ vaultId: id.vaultId, deviceId: id.deviceId, roomId: liveRoom.id });
      setReconnecting(false);
      roomRef.current = res.room;
      setActiveRoom(res.room);
      const roomPal = extractRoomMatchPalette(res.room);
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'chess' });
      const remote = res.room.state_json as unknown as ChessGameState | undefined;
      if (remote && Array.isArray(remote.board)) {
        setPendingPromo(null);
        setSelected(null);
        setState(remote);
      }
    } catch {
      setReconnecting(true);
    }
  }, [privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'chess');
      const liveRoom = roomRef.current;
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

  // Realtime listener for online moves, draw offers, resign, rematch
  useEffect(() => {
    const matchId = activeRoom?.id;
    if (!matchId) return;
    return arcade.registerGameStateListener('chess', (mid, ev) => {
      if (mid !== matchId) return;
      if (ev.kind === 'state' && ev.state && typeof ev.state === 'object') {
        const incoming = ev.state as ChessGameState;
        if (stateRef.current && incoming.seq < stateRef.current.seq) return;
        setPendingPromo(null);
        setState(incoming);
        setSelected(null);
        playGameSfx('token_step', 0.65, 30);
      } else if (ev.kind === 'rematch') {
        recordedWinRef.current = false;
        setPendingPromo(null);
        setSelected(null);
        setState(createInitialChessState(timeControl));
      }
    });
  }, [activeRoom?.id, arcade, timeControl]);

  // Heartbeat, palette sync, AppState resume & reconnect sync
  useEffect(() => {
    if (!activeRoom || !privateSpace?.identity?.vaultId || !privateSpace.identity.deviceId) return;
    const vaultId = privateSpace.identity.vaultId;
    const deviceId = privateSpace.identity.deviceId;
    const roomId = activeRoom.id;
    const tick = () => {
      void sendGameRoomHeartbeat({ vaultId, deviceId, roomId })
        .then((res) => {
          setReconnecting(false);
          setOpponentOfflineSec(res.opponentOfflineSec);
          setActiveRoom(res.room);
          const roomPal = extractRoomMatchPalette(res.room);
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'chess' });
          const remote = res.room.state_json as unknown as ChessGameState;
          if (remote && Array.isArray(remote.board) && (!stateRef.current || remote.seq > stateRef.current.seq)) {
            setPendingPromo(null);
            setState(remote);
          }
        })
        .catch(() => setReconnecting(true));
    };
    tick();
    const t = setInterval(tick, 4500);
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void resyncOnlineRoom();
    });
    return () => {
      clearInterval(t);
      appSub.remove();
    };
  }, [activeRoom?.id, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, resyncOnlineRoom]);

  // Live chess clock countdown
  useEffect(() => {
    if (!state || state.phase !== 'playing') return;
    if (state.clocksMs[state.turn] === null) return;
    const timer = setInterval(() => {
      setState((prev) => {
        if (!prev || prev.phase !== 'playing') return prev;
        const curMs = prev.clocksMs[prev.turn];
        if (curMs === null) return prev;
        const nextMs = curMs - 500;
        if (nextMs <= 0) {
          const timed = timeoutChessClock(prev, prev.turn);
          if (roomRef.current) commitOnlineState(timed, true);
          return timed;
        }
        return { ...prev, clocksMs: { ...prev.clocksMs, [prev.turn]: nextMs } };
      });
    }, 500);
    return () => clearInterval(timer);
  }, [commitOnlineState, state?.phase, state?.turn]);

  // Bot move execution (Black) with safe fallback watchdog
  useEffect(() => {
    if (mode !== 'ai' || !state || state.phase !== 'playing' || state.turn !== 'b') return;
    const runFallback = () => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 'b') return;
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          const piece = cur.board[r][c];
          if (!piece || piece.color !== 'b') continue;
          const moves = getLegalMovesForSquare(cur, { r, c });
          if (moves.length > 0) {
            const m = moves[0];
            const res = makeChessMove(cur, m.from, m.to, m.promotion ?? 'q');
            if (res.ok) {
              setState(res.state);
              playGameSfx(res.state.inCheck ? 'capture' : 'token_step', 0.65, 30);
            }
            return;
          }
        }
      }
    };
    const timer = setTimeout(() => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 'b') return;
      try {
        const move = pickChessBotMove(cur);
        if (!move) {
          runFallback();
          return;
        }
        const res = makeChessMove(cur, move.from, move.to, move.promotion);
        if (res.ok) {
          setState(res.state);
          playGameSfx(res.state.inCheck ? 'capture' : 'token_step', 0.65, 30);
        } else {
          runFallback();
        }
      } catch {
        runFallback();
      }
    }, 420);
    const watchdog = setTimeout(runFallback, 3200);
    return () => {
      clearTimeout(timer);
      clearTimeout(watchdog);
    };
  }, [mode, state?.phase, state?.turn, state?.seq]);

  // Record win stats + Chess Rematch History
  useEffect(() => {
    if (!state || state.phase === 'playing' || recordedWinRef.current) return;
    recordedWinRef.current = true;
    playGameSfx('victory', 0.9, 40);
    const durSec = Math.max(1, Math.round((Date.now() - matchStartedAtRef.current) / 1000));
    const entry: ChessHistoryRecord = {
      matchId: activeRoom?.id ?? `local-chess-${Date.now().toString(36)}`,
      playedAt: new Date().toISOString(),
      timeControl: state.timeControl,
      whiteName: activeRoom ? activeRoom.host_name : 'You (White)',
      blackName: activeRoom ? (activeRoom.guest_name ?? 'Partner') : mode === 'ai' ? 'Bot' : 'Local P2',
      winner: state.winner === 'w' || state.winner === 'b' ? state.winner : 'draw',
      endReason: state.endReason ?? state.phase,
      durationSec: durSec,
      moveHistory: [...state.history],
      mode,
    };
    void saveChessHistoryRecord(entry).then(setHistoryRecords);
    if (isOnline && activeRoom) {
      if (state.winner === 'draw') void recordArcadeMatchWin('chess', 'draw');
      else {
        const wName = (state.winner === 'w' ? activeRoom.host_name : activeRoom.guest_name ?? '').toLowerCase();
        void recordArcadeMatchWin('chess', wName.includes('arya') ? 'arya' : 'anup');
      }
    }
  }, [activeRoom, isOnline, mode, state]);

  const executeMove = useCallback(
    (from: SquareCoord, to: SquareCoord, promotion?: PromotionPiece) => {
      const cur = stateRef.current;
      if (!cur) return;
      const res = makeChessMove(cur, from, to, promotion);
      if (!res.ok) return;
      setSelected(null);
      setPendingPromo(null);
      setState(res.state);
      playGameSfx(res.move.isCapture || res.state.inCheck ? 'capture' : 'token_step', 0.72, 30);
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(
          res.state.inCheck ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
        ).catch(() => undefined);
      }
      if (isOnline) {
        commitOnlineState(res.state, res.state.phase !== 'playing');
      }
    },
    [commitOnlineState, isOnline],
  );

  const handleSquarePress = (r: number, c: number) => {
    if (!state || state.phase !== 'playing') return;
    if (mode === 'ai' && state.turn !== 'w') return;
    if (isOnline && state.turn !== myColor) return;

    if (selected && legalTargetSet.has(`${r},${c}`)) {
      const piece = state.board[selected.r][selected.c];
      if (piece?.type === 'p' && (r === 0 || r === 7)) {
        setPendingPromo({ from: selected, to: { r, c } });
        return;
      }
      executeMove(selected, { r, c });
      return;
    }

    const piece = state.board[r][c];
    if (piece && piece.color === state.turn) {
      setSelected({ r, c });
    } else {
      setSelected(null);
    }
  };

  const startLocal = (m: 'ai' | 'local') => {
    recordedWinRef.current = false;
    matchStartedAtRef.current = Date.now();
    setActiveRoom(null);
    roomRef.current = null;
    setMyColor('w');
    setMode(m);
    setSelected(null);
    setMenuOpen(false);
    setState(createInitialChessState(timeControl));
  };

  const handleEnterRoom = useCallback((room: GameRoomRow, seat: 0 | 1) => {
    setRoomModalOpen(false);
    setActiveRoom(room);
    roomRef.current = room;
    setMyColor(seat === 0 ? 'w' : 'b');
    setMode('online');
    setSelected(null);
    recordedWinRef.current = false;
    matchStartedAtRef.current = Date.now();
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'chess' });
    const remote = room.state_json as unknown as ChessGameState;
    if (remote && Array.isArray(remote.board)) {
      setState(remote);
    } else {
      setState(createInitialChessState((room.mode as ChessTimeControlId) || timeControl));
    }
  }, [timeControl]);

  useEffect(() => {
    if (!inviteMatchId || activeRoom) return;
    if (hydratedInviteRef.current === inviteMatchId) return;
    const preloaded = arcade.getEnteredRoom(inviteMatchId);
    if (preloaded) {
      hydratedInviteRef.current = inviteMatchId;
      const myDev = privateSpace?.identity?.deviceId?.toLowerCase();
      const seat: 0 | 1 =
        myDev && preloaded.host_device_id.toLowerCase() === myDev ? 0 : inviteSeat;
      handleEnterRoom(preloaded, seat);
      return;
    }
    const id = privateSpace?.identity;
    if (id?.vaultId && id.deviceId) {
      hydratedInviteRef.current = inviteMatchId;
      void syncGameRoom({ vaultId: id.vaultId, deviceId: id.deviceId, roomId: inviteMatchId })
        .then((res) => {
          handleEnterRoom(res.room, res.seat);
        })
        .catch(() => undefined);
    }
  }, [activeRoom, arcade, handleEnterRoom, inviteMatchId, inviteSeat, privateSpace?.identity]);

  const handleExit = () => {
    setMenuOpen(false);
    const liveRoom = roomRef.current;
    if (liveRoom && privateSpace?.identity?.vaultId && privateSpace.identity.deviceId) {
      void leaveGameRoom({
        vaultId: privateSpace.identity.vaultId,
        deviceId: privateSpace.identity.deviceId,
        roomId: liveRoom.id,
      }).catch(() => undefined);
    }
    setActiveRoom(null);
    roomRef.current = null;
    setState(null);
    setSelected(null);
  };

  const handleRematch = () => {
    recordedWinRef.current = false;
    setMenuOpen(false);
    setSelected(null);
    const fresh = createInitialChessState(state?.timeControl ?? timeControl);
    setState(fresh);
    if (isOnline && roomRef.current) {
      arcade.broadcastGameState('chess', roomRef.current.id, { kind: 'rematch' });
      commitOnlineState(fresh, false);
    }
  };

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
  };

  // =========================================================================
  // LOBBY
  // =========================================================================
  if (!state) {
    return (
      <View style={styles.root}>
        <LinearGradient colors={['#291B0F', '#160B1E', '#09060E']} style={StyleSheet.absoluteFill} />
        <ScrollView
          contentContainerStyle={[
            styles.lobbyContent,
            { paddingTop: Math.max(insets.top, 12) + 8, paddingBottom: Math.max(insets.bottom, 22) + 20 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="#FEF3C7" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>CLASSIC 1V1 STRATEGY</Text>
              <Text style={styles.title}>Chess</Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setReplayItem(null);
                setHistoryOpen(true);
              }}
              style={styles.iconBtn}
              accessibilityLabel="Chess rematch history"
            >
              <Ionicons name="time-outline" size={19} color="#FDE68A" />
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#FDE68A" />
            </TouchableOpacity>
          </View>

          <GameInviteStatusBar />

          <View style={styles.heroCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              {HERO_PIECES.map((pt, i) => (
                <ChessPieceSvg
                  key={pt}
                  type={pt}
                  color={i % 2 === 0 ? 'w' : 'b'}
                  size={40}
                  styleDef={pieceStyle}
                />
              ))}
            </View>
            <Text style={styles.heroSub}>Full legal rules · Castling · En passant · Promotion · Clocks</Text>
          </View>

          <Text style={styles.sectionLabel}>Time Control</Text>
          <View style={styles.chipRow}>
            {CHESS_TIME_CONTROLS.map((tc) => (
              <TouchableOpacity
                key={tc.id}
                onPress={() => setTimeControl(tc.id)}
                style={[styles.chip, timeControl === tc.id && styles.chipActive]}
              >
                <Text style={[styles.chipText, timeControl === tc.id && styles.chipTextActive]}>{tc.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity onPress={() => startLocal('ai')} style={styles.ctaOuter} activeOpacity={0.86}>
            <LinearGradient colors={['#FDE047', '#D97706']} style={styles.ctaBtn}>
              <Ionicons name="hardware-chip-outline" size={20} color="#3B1D05" />
              <Text style={[styles.ctaText, { color: '#3B1D05' }]}>Play vs Bot (White)</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => startLocal('local')} style={styles.ctaOuter} activeOpacity={0.86}>
            <LinearGradient colors={['#8B5CF6', '#5B21B6']} style={styles.ctaBtn}>
              <Ionicons name="people-outline" size={20} color="#FFFFFF" />
              <Text style={styles.ctaText}>Same Phone (2 Players)</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setRoomModalOpen(true)} style={styles.ctaOuter} activeOpacity={0.86}>
            <LinearGradient colors={['#10B981', '#047857']} style={styles.ctaBtn}>
              <Ionicons name="key-outline" size={20} color="#FFFFFF" />
              <Text style={styles.ctaText}>Private Room (Online 1v1)</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => void arcade.sendGameInvite('chess', timeControl, `Chess · ${CHESS_TIME_CONTROLS.find((t) => t.id === timeControl)?.label ?? 'Rapid'}`)}
            style={styles.ctaOuter}
            activeOpacity={0.86}
          >
            <LinearGradient colors={['#2563EB', '#1D4ED8']} style={styles.ctaBtn}>
              <Ionicons name="paper-plane" size={18} color="#FEF08A" />
              <Text style={styles.ctaText}>Invite Partner Live</Text>
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="chess"
          mode={timeControl}
          gameLabel={`Chess · ${CHESS_TIME_CONTROLS.find((t) => t.id === timeControl)?.label ?? 'Rapid'}`}
          initialState={createInitialChessState(timeControl) as unknown as Record<string, unknown>}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />

        {/* Completed Chess Match History & Step-by-Step Replay Modal */}
        <Modal visible={historyOpen} transparent animationType="fade" onRequestClose={() => setHistoryOpen(false)}>
          <View style={styles.modalBackdrop}>
            <LinearGradient colors={['#291B0F', '#140B1B']} style={[styles.modalCard, { maxWidth: 360, maxHeight: '85%' }]}>
              <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[styles.modalTitle, { fontSize: 19 }]}>
                  {replayItem ? 'Match Replay' : 'Match History'}
                </Text>
                <TouchableOpacity onPress={() => (replayItem ? setReplayItem(null) : setHistoryOpen(false))}>
                  <Ionicons name="close" size={22} color="#FDE68A" />
                </TouchableOpacity>
              </View>

              {replayItem && replayBoardState ? (
                <View style={{ width: '100%', alignItems: 'center', gap: 10 }}>
                  <Text style={styles.heroSub}>
                    {replayItem.whiteName} vs {replayItem.blackName} · Ply {replayPly}/{replayItem.moveHistory.length}
                  </Text>
                  <View style={{ width: 224, height: 224, borderWidth: 2, borderColor: '#D97706', borderRadius: 6, overflow: 'hidden' }}>
                    {replayBoardState.board.map((rowArr, rr) => (
                      <View key={`rp-${rr}`} style={{ flexDirection: 'row', height: 28 }}>
                        {rowArr.map((cellPiece, cc) => (
                          <View
                            key={`rp-${rr}-${cc}`}
                            style={{
                              width: 28,
                              height: 28,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: (rr + cc) % 2 === 0 ? boardTheme.lightSquare : boardTheme.darkSquare,
                            }}
                          >
                            {cellPiece ? (
                              <ChessPieceSvg type={cellPiece.type} color={cellPiece.color} size={24} styleDef={pieceStyle} />
                            ) : null}
                          </View>
                        ))}
                      </View>
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
                    <TouchableOpacity onPress={() => setReplayPly(0)} style={[styles.modalBtnGhost, { flex: 1, paddingVertical: 8 }]}>
                      <Text style={styles.modalBtnTxt}>|◀</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setReplayPly((p) => Math.max(0, p - 1))} style={[styles.modalBtnGhost, { flex: 1, paddingVertical: 8 }]}>
                      <Text style={styles.modalBtnTxt}>◀</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setReplayPly((p) => Math.min(replayItem.moveHistory.length, p + 1))} style={[styles.modalBtnGhost, { flex: 1, paddingVertical: 8 }]}>
                      <Text style={styles.modalBtnTxt}>▶</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setReplayPly(replayItem.moveHistory.length)} style={[styles.modalBtnGhost, { flex: 1, paddingVertical: 8 }]}>
                      <Text style={styles.modalBtnTxt}>▶|</Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      setHistoryOpen(false);
                      void arcade.sendGameInvite('chess', replayItem.timeControl, 'Chess Rematch');
                    }}
                    style={styles.modalBtnPrimary}
                  >
                    <Text style={styles.modalBtnTxt}>Challenge Partner Rematch</Text>
                  </TouchableOpacity>
                </View>
              ) : historyRecords.length === 0 ? (
                <Text style={styles.heroSub}>No finished chess matches saved yet. Play a game to save moves here.</Text>
              ) : (
                <ScrollView style={{ width: '100%', maxHeight: 320 }} contentContainerStyle={{ gap: 8 }}>
                  {historyRecords.map((rec) => (
                    <TouchableOpacity
                      key={rec.matchId}
                      onPress={() => {
                        setReplayItem(rec);
                        setReplayPly(rec.moveHistory.length);
                      }}
                      style={{ padding: 11, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', gap: 3 }}
                    >
                      <Text style={{ color: '#FFFBEB', fontSize: 13.5, fontWeight: '800' }}>
                        {rec.whiteName} vs {rec.blackName}
                      </Text>
                      <Text style={{ color: '#FDE68A', fontSize: 11.5 }}>
                        {rec.winner === 'draw' ? 'Draw' : `${rec.winner === 'w' ? 'White' : 'Black'} won`} · {rec.endReason} · {rec.moveHistory.length} moves · {rec.durationSec}s
                      </Text>
                      <Text style={{ color: '#BFA0B4', fontSize: 10.5 }}>
                        {new Date(rec.playedAt).toLocaleDateString()} · Tap to replay moves
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </LinearGradient>
          </View>
        </Modal>
      </View>
    );
  }

  // =========================================================================
  // ACTIVE CHESS BOARD
  // =========================================================================
  const topColor: ChessColor = flipBoard ? 'w' : 'b';
  const bottomColor: ChessColor = flipBoard ? 'b' : 'w';
  const topCoin = topColor === 'w' ? matchPalette.p1Color : matchPalette.p2Color;
  const bottomCoin = bottomColor === 'w' ? matchPalette.p1Color : matchPalette.p2Color;
  const useThemedRings = !matchPalette.chessUsesTraditionalPieces;
  const turnAccent =
    state.turn === 'w'
      ? getReadablePaletteAccent(matchPalette.p1Color, 'dark')
      : getReadablePaletteAccent(matchPalette.p2Color, 'dark');
  const topName = isOnline
    ? (topColor === 'w' ? activeRoom?.host_name ?? 'White' : activeRoom?.guest_name ?? 'Black')
    : mode === 'ai' ? 'Bot (Black)' : 'Black';
  const bottomName = isOnline
    ? (bottomColor === 'w' ? activeRoom?.host_name ?? 'White' : activeRoom?.guest_name ?? 'Black')
    : 'White';

  const rowIndices = flipBoard ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colIndices = flipBoard ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#24160A', '#13091B', '#08050D']} style={StyleSheet.absoluteFill} />
      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 8) + 4, paddingBottom: Math.max(insets.bottom, 10) + 6 },
        ]}
      >
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={styles.iconBtn}>
            <Ionicons name="menu" size={20} color="#FEF3C7" />
          </TouchableOpacity>
          <View style={styles.statusPill}>
            <Text style={styles.statusPillText}>
              {reconnecting
                ? 'Reconnecting…'
                : state.phase !== 'playing'
                  ? (state.endReason ?? state.phase).toUpperCase()
                  : state.inCheck
                    ? `CHECK · ${state.turn === 'w' ? 'WHITE' : 'BLACK'}`
                    : `${state.turn === 'w' ? 'WHITE' : 'BLACK'} TO MOVE`}
            </Text>
          </View>
          <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
            <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#FDE68A" />
          </TouchableOpacity>
        </View>

        {isOnline && opponentOfflineSec !== null && opponentOfflineSec > 10 && (
          <Text style={styles.offlineTxt}>Partner offline ({opponentOfflineSec}s)</Text>
        )}

        {/* Top Player Bar */}
        <View
          style={[
            styles.playerBar,
            state.turn === topColor && [
              styles.playerBarActive,
              useThemedRings && { borderColor: getReadablePaletteAccent(topCoin, 'dark') },
            ],
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <View
              style={{
                width: 13,
                height: 13,
                borderRadius: 6.5,
                backgroundColor: topCoin.primary,
                borderWidth: 1.5,
                borderColor: topCoin.hudBorder,
              }}
            />
            <Text style={styles.playerName} numberOfLines={1}>{topName}</Text>
          </View>
          <Text style={styles.clockVal}>{formatClock(state.clocksMs[topColor])}</Text>
        </View>

        {/* 8x8 Chessboard */}
        <View style={[styles.boardFrame, { width: boardSize + 8, height: boardSize + 8 }]}>
          <View style={{ width: boardSize, height: boardSize }}>
            {rowIndices.map((r) => (
              <View key={r} style={{ flexDirection: 'row', height: sqSize }}>
                {colIndices.map((c) => {
                  const isLight = (r + c) % 2 === 0;
                  const piece: ChessPiece | null = state.board[r][c];
                  const isSel = selected?.r === r && selected?.c === c;
                  const isLast =
                    (state.lastMove?.from.r === r && state.lastMove?.from.c === c) ||
                    (state.lastMove?.to.r === r && state.lastMove?.to.c === c);
                  const isLegal = legalTargetSet.has(`${r},${c}`);
                  const pieceBaseRing =
                    useThemedRings && piece
                      ? (piece.color === 'w' ? matchPalette.p1Color : matchPalette.p2Color).primary
                      : null;
                  return (
                    <TouchableOpacity
                      key={c}
                      activeOpacity={0.85}
                      onPress={() => handleSquarePress(r, c)}
                      style={[
                        styles.square,
                        {
                          width: sqSize,
                          height: sqSize,
                          backgroundColor: isSel
                            ? (useThemedRings ? turnAccent : '#F59E0B')
                            : isLast
                              ? isLight ? '#EED784' : '#B59B47'
                              : isLight ? boardTheme.lightSquare : boardTheme.darkSquare,
                        },
                      ]}
                    >
                      {pieceBaseRing && (
                        <View
                          pointerEvents="none"
                          style={{
                            position: 'absolute',
                            bottom: 2,
                            width: sqSize * 0.62,
                            height: 4,
                            borderRadius: 2,
                            backgroundColor: pieceBaseRing,
                            opacity: 0.78,
                          }}
                        />
                      )}
                      {piece && (
                        <ChessPieceSvg
                          type={piece.type}
                          color={piece.color}
                          size={sqSize * 0.9}
                          styleDef={pieceStyle}
                          inCheck={
                            state.inCheck &&
                            piece.type === 'k' &&
                            piece.color === state.turn
                          }
                        />
                      )}
                      {isLegal && (
                        <View
                          pointerEvents="none"
                          style={piece ? styles.legalCaptureRing : styles.legalDot}
                        />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* Bottom Player Bar */}
        <View
          style={[
            styles.playerBar,
            state.turn === bottomColor && [
              styles.playerBarActive,
              useThemedRings && { borderColor: getReadablePaletteAccent(bottomCoin, 'dark') },
            ],
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <View
              style={{
                width: 13,
                height: 13,
                borderRadius: 6.5,
                backgroundColor: bottomCoin.primary,
                borderWidth: 1.5,
                borderColor: bottomCoin.hudBorder,
              }}
            />
            <Text style={styles.playerName} numberOfLines={1}>{bottomName}</Text>
          </View>
          <Text style={styles.clockVal}>{formatClock(state.clocksMs[bottomColor])}</Text>
        </View>

        {/* Draw Offer Banner */}
        {state.drawOfferBy && state.phase === 'playing' && (
          <View style={styles.drawBanner}>
            <Text style={styles.drawBannerTxt}>
              {state.drawOfferBy === myColor || !isOnline
                ? 'Draw offered'
                : 'Partner offered a draw'}
            </Text>
            {(state.drawOfferBy !== myColor || !isOnline) && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  onPress={() => {
                    const next = respondChessDraw(state, true);
                    setState(next);
                    if (isOnline) commitOnlineState(next, true);
                  }}
                  style={styles.drawAcceptBtn}
                >
                  <Text style={styles.drawBtnTxt}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const next = respondChessDraw(state, false);
                    setState(next);
                    if (isOnline) commitOnlineState(next, false);
                  }}
                  style={styles.drawDeclineBtn}
                >
                  <Text style={styles.drawBtnTxt}>Decline</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {/* Compact Move History & Actions */}
        <View style={styles.footerRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
            <Text style={styles.historyTxt}>
              {state.history.length === 0 ? 'Tap a piece to start' : state.history.slice(-12).join('  ')}
            </Text>
          </ScrollView>
          <TouchableOpacity
            onPress={() => {
              const next = offerChessDraw(state, isOnline ? myColor : state.turn);
              setState(next);
              if (isOnline) commitOnlineState(next, false);
            }}
            style={styles.miniActionBtn}
          >
            <Text style={styles.miniActionTxt}>Draw</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              const next = resignChessGame(state, isOnline ? myColor : state.turn);
              setState(next);
              if (isOnline) commitOnlineState(next, true);
            }}
            style={[styles.miniActionBtn, { backgroundColor: '#7F1D1D' }]}
          >
            <Text style={styles.miniActionTxt}>Resign</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Promotion Picker Modal */}
      <Modal visible={Boolean(pendingPromo)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#3B210E', '#1E0F05']} style={styles.modalCard}>
            <Text style={styles.modalTitle}>Promote Pawn</Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {(['q', 'r', 'b', 'n'] as PromotionPiece[]).map((pt) => (
                <TouchableOpacity
                  key={pt}
                  onPress={() => pendingPromo && executeMove(pendingPromo.from, pendingPromo.to, pt)}
                  style={styles.promoBtn}
                >
                  <ChessPieceSvg
                    type={pt}
                    color={state.turn}
                    size={42}
                    styleDef={pieceStyle}
                  />
                </TouchableOpacity>
              ))}
            </View>
          </LinearGradient>
        </View>
      </Modal>

      {/* Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#2C1A0B', '#140B05']} style={[styles.modalCard, { maxWidth: 348 }]}>
            <Text style={styles.modalTitle}>Chess Menu</Text>
            <MatchPalettePicker
              compact
              gameType="chess"
              paletteId={matchPaletteId}
              swapped={matchPaletteSwapped}
              p1Label={bottomName}
              p2Label={topName}
              onSelectPalette={handleSelectPalette}
            />
            {isOnline && activeRoom && (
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
            <TouchableOpacity onPress={handleRematch} style={styles.modalBtnGhost}>
              <Text style={styles.modalBtnTxt}>New Game</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleExit} style={styles.modalBtnGhost}>
              <Text style={styles.modalBtnTxt}>Exit to Lobby</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>

      {/* Match Over Modal */}
      <Modal visible={state.phase !== 'playing'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#3B210E', '#1A0D1C']} style={styles.modalCard}>
            <Ionicons name="trophy" size={50} color="#FACC15" />
            <Text style={styles.eyebrow}>{(state.endReason ?? 'GAME OVER').toUpperCase()}</Text>
            <Text style={styles.modalTitle}>
              {state.winner === 'draw'
                ? "It's a Draw!"
                : `${state.winner === 'w' ? 'White' : 'Black'} Wins!`}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity onPress={handleExit} style={[styles.modalBtnGhost, { flex: 1 }]}>
                <Text style={styles.modalBtnTxt}>Lobby</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleRematch} style={[styles.modalBtnPrimary, { flex: 1.2 }]}>
                <Text style={styles.modalBtnTxt}>Rematch</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>
    </View>
  );
}

export default function ChessScreen() {
  return (
    <PrivateContentGate sectionLabel="Chess">
      <ChessScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#09060E' },
  lobbyContent: { paddingHorizontal: 18, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(254,243,199,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#FDE68A', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: '#FFFBEB', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  heroCard: {
    borderRadius: 20,
    padding: 18,
    backgroundColor: 'rgba(255,248,220,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(253,230,138,0.28)',
    alignItems: 'center',
    gap: 6,
  },
  heroPieces: { fontSize: 30, color: '#FEF3C7', letterSpacing: 6 },
  heroSub: { color: '#EEDAB5', fontSize: 12, textAlign: 'center' },
  sectionLabel: { color: '#FDE68A', fontSize: 11, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
  },
  chipActive: { borderColor: '#FACC15', backgroundColor: 'rgba(250,204,21,0.22)' },
  chipText: { color: '#EEDAB5', fontSize: 11.5, fontWeight: '800' },
  chipTextActive: { color: '#FFFFFF' },
  ctaOuter: { borderRadius: 16, overflow: 'hidden', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.3)' },
  ctaBtn: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  topBar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statusPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(253,230,138,0.4)',
  },
  statusPillText: { color: '#FEF08A', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  offlineTxt: { color: '#FCD34D', fontSize: 11, fontWeight: '700' },
  playerBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  playerBarActive: { borderColor: '#FACC15', backgroundColor: 'rgba(250,204,21,0.14)' },
  playerName: { color: '#FFFBEB', fontSize: 14, fontWeight: '800', flex: 1 },
  clockVal: { color: '#FDE68A', fontSize: 18, fontWeight: '900' },
  boardFrame: {
    padding: 4,
    borderRadius: 10,
    backgroundColor: '#5B3416',
    borderWidth: 2,
    borderColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
  square: { alignItems: 'center', justifyContent: 'center', position: 'relative' },
  pieceText: { textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  legalDot: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(22, 163, 74, 0.55)',
  },
  legalCaptureRing: {
    position: 'absolute',
    width: '86%',
    height: '86%',
    borderRadius: 999,
    borderWidth: 3.5,
    borderColor: 'rgba(22, 163, 74, 0.65)',
  },
  drawBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(250,204,21,0.18)',
    borderWidth: 1,
    borderColor: '#FACC15',
  },
  drawBannerTxt: { color: '#FEF3C7', fontSize: 12, fontWeight: '800' },
  drawAcceptBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#16A34A' },
  drawDeclineBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#991B1B' },
  drawBtnTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  footerRow: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  historyTxt: { color: '#EEDAB5', fontSize: 11.5, fontWeight: '600' },
  miniActionBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.14)' },
  miniActionTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  promoBtn: { width: 54, height: 54, borderRadius: 12, backgroundColor: '#F0D9B5', alignItems: 'center', justifyContent: 'center' },
  promoGlyph: { fontSize: 34, color: '#1A120B' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 320, borderRadius: 24, padding: 24, borderWidth: 1.8, borderColor: '#FACC15', alignItems: 'center', gap: 12 },
  modalTitle: { color: '#FFFBEB', fontSize: 24, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  modalBtnPrimary: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#D97706', alignItems: 'center' },
  modalBtnGhost: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center' },
  modalBtnTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
