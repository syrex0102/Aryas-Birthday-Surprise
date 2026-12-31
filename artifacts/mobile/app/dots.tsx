import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  Animated,
  AppState,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Line, Rect } from 'react-native-svg';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useCarrom } from '@/context/CarromContext';
import { useAdaptivePerformance, useHighRefreshRateForGame } from '@/modules/adaptive-performance';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { playGameSfx } from '@/services/games/gameSfx';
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
  applyDotsMove,
  chooseBestDotsMove,
  createInitialDotsState,
  type DotsDifficulty,
  type DotsEdgeMove,
  type DotsGameState,
  type DotsMode,
} from '@/services/dots/dotsEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

type LobbyMode = 'online' | 'bot' | 'local';

// Exact vibrant palette matching the Dots & Boxes design
const TURN_BG = ['#38B6FF', '#FF5B55'] as const;
const LINE_COLOR = ['#00A8FF', '#FF4540'] as const;
const BOX_FILL = ['#B8E7FF', '#FFD1CF'] as const;
const BOX_INNER_BORDER = ['#67CEFF', '#FF9F9B'] as const;
const SCORE_NUM = ['#00B4FF', '#FF4D47'] as const;

function countDrawnEdges(s: DotsGameState): number {
  let total = 0;
  for (const row of s.hEdges) {
    for (const v of row) if (v !== null) total += 1;
  }
  for (const row of s.vEdges) {
    for (const v of row) if (v !== null) total += 1;
  }
  return total;
}

function DotsScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const { appForeground, tier } = useAdaptivePerformance();
  const privateSpace = useOptionalPrivateSpace();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: 0 | 1 = params.seat === '1' ? 1 : 0;

  // Default 6x6 dots (5x5 boxes)
  const [dotsCount, setDotsCount] = useState<4 | 5 | 6>(6);
  const [lobbyMode, setLobbyMode] = useState<LobbyMode>('online');
  const [difficulty, setDifficulty] = useState<DotsDifficulty>('medium');
  const [state, setState] = useState<DotsGameState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [roomSeat, setRoomSeat] = useState<0 | 1>(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);

  const onlineMatchId = activeRoom?.id ?? inviteMatchId;
  const localSeat: 0 | 1 = activeRoom ? roomSeat : inviteSeat;
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('dots');
  const lineColors = [
    getReadablePaletteAccent(matchPalette.p1Color, 'light'),
    getReadablePaletteAccent(matchPalette.p2Color, 'light'),
  ] as const;
  const scoreColors = [
    getReadablePaletteAccent(matchPalette.p1Color, 'dark'),
    getReadablePaletteAccent(matchPalette.p2Color, 'dark'),
  ] as const;
  const boxFills = [`${lineColors[0]}36`, `${lineColors[1]}36`] as const;
  const boxInnerBorders = [`${lineColors[0]}99`, `${lineColors[1]}99`] as const;

  const recordedRef = useRef(false);
  const stateRef = useRef<DotsGameState | null>(null);
  const mountedRef = useRef(true);
  const lastRemoteSeqRef = useRef(0);
  const activeRoomRef = useRef<GameRoomRow | null>(activeRoom);
  activeRoomRef.current = activeRoom;
  stateRef.current = state;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const toastAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { width: winW, height: winH } = useWindowDimensions();
  const boardSize = Math.min(winW - 22, winH - 240, 412);

  // Subtle turn pill pulse during active play
  useEffect(() => {
    if (!state || state.phase !== 'playing' || !appForeground) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.07, duration: 700, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [appForeground, pulseAnim, state?.phase, tier]);

  const showToast = useCallback(
    (msg: string) => {
      setToastText(msg);
      toastAnim.setValue(0);
      Animated.spring(toastAnim, {
        toValue: 1,
        friction: 7,
        tension: 90,
        useNativeDriver: true,
      }).start();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        Animated.timing(toastAnim, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
          setToastText(null);
        });
      }, 1250);
    },
    [toastAnim],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Initialize & hydrate authoritative room when entering an accepted online match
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
          const grid = Number(params.mode);
          const n: 4 | 5 | 6 = grid === 4 || grid === 5 ? grid : 6;
          setDotsCount(n);
          setLobbyMode('online');
          recordedRef.current = false;
          setState(createInitialDotsState(n, 'local', 'medium'));
        });
      return;
    }
    const grid = Number(params.mode);
    const n: 4 | 5 | 6 = grid === 4 || grid === 5 ? grid : 6;
    setDotsCount(n);
    setLobbyMode('online');
    recordedRef.current = false;
    setState(createInitialDotsState(n, 'local', 'medium'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, inviteMatchId]);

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
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'dots' });
      if (Array.isArray(res.room.state_json?.hEdges)) {
        lastRemoteSeqRef.current = res.room.seq;
        setState(res.room.state_json as unknown as DotsGameState);
      }
    } catch {
      if (mountedRef.current) setReconnecting(true);
    }
  }, [privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'dots');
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
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'dots' });
          if (res.room.seq > lastRemoteSeqRef.current && Array.isArray(res.room.state_json?.hEdges)) {
            lastRemoteSeqRef.current = res.room.seq;
            setState(res.room.state_json as unknown as DotsGameState);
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
    const grid = Number(room.mode);
    const n: 4 | 5 | 6 = grid === 4 || grid === 5 ? grid : 6;
    setDotsCount(n);
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'dots' });
    const rs = room.state_json as unknown as DotsGameState;
    if (rs && Array.isArray(rs.hEdges) && Array.isArray(rs.vEdges)) {
      setState(rs);
    } else {
      const fresh = createInitialDotsState(n, 'local', 'medium');
      fresh.playerNames = [room.host_name || 'Anup', room.guest_name || 'Arya'];
      setState(fresh);
    }
  }, []);

  // Listen to partner's live moves & rematches over E2EE Supabase Realtime
  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('dots', (mid, incoming) => {
      if (mid !== onlineMatchId) return;
      const incomingState = incoming as unknown as DotsGameState;
      if (!incomingState || !Array.isArray(incomingState.hEdges) || !Array.isArray(incomingState.vEdges)) {
        return;
      }
      const cur = stateRef.current;
      const incomingEdges = countDrawnEdges(incomingState);
      if (cur) {
        const curEdges = countDrawnEdges(cur);
        // Ignore stale out-of-order packets, EXCEPT allow 0-edge resets (rematch/restart)
        if (incomingEdges > 0 && incomingEdges < curEdges) return;
        const gained =
          incomingState.scores[0] +
          incomingState.scores[1] -
          (cur.scores[0] + cur.scores[1]);
        if (gained > 0) {
          showToast(gained >= 2 ? `Partner scored +${gained}!` : 'Partner claimed a box!');
        }
      }
      if (incomingEdges === 0) {
        recordedRef.current = false;
        showToast('New match started!');
      }
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
      setState(incomingState);
    });
  }, [arcade, onlineMatchId, showToast]);

  const commitMove = useCallback(
    (move: DotsEdgeMove, fromBot = false) => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing') return;
      // Enforce seat ownership in online multiplayer
      if (onlineMatchId && !fromBot && cur.turn !== localSeat) return;

      const next = applyDotsMove(cur, move);
      if (next === cur) return; // edge already taken or invalid

      const gained =
        next.scores[0] + next.scores[1] - (cur.scores[0] + cur.scores[1]);

      if (Platform.OS !== 'web') {
        if (gained > 0) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        } else {
          void Haptics.selectionAsync().catch(() => undefined);
        }
      }
      if (next.phase === 'gameover') {
        playGameSfx('victory', 0.85, 60);
      } else if (gained > 0) {
        playGameSfx('capture', 0.65, 50);
      } else {
        playGameSfx('ui_tap', 0.38, 30);
      }

      if (gained > 0 && next.phase === 'playing') {
        const extraMsg = gained >= 2 ? `+${gained} DOUBLE! EXTRA TURN` : '+1 BOX! EXTRA TURN';
        showToast(fromBot ? `Bot scored +${gained}!` : extraMsg);
      }

      stateRef.current = next;
      setState(next);

      // Broadcast outside setState updater so StrictMode never double-sends
      if (onlineMatchId) {
        arcade.broadcastGameState('dots', onlineMatchId, next as unknown as Record<string, unknown>);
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
          idempotencyKey: makeIdempotencyKey('dots'),
          payload: {
            nextState: attachMatchPalette(next as unknown as Record<string, unknown>, getMatchPalettePrefsSync('dots')),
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
            if (res.conflict && Array.isArray(res.room.state_json?.hEdges)) {
              lastRemoteSeqRef.current = res.room.seq;
              setActiveRoom(res.room);
              setState(res.room.state_json as unknown as DotsGameState);
              return;
            }
            if (res.room.seq > lastRemoteSeqRef.current) {
              lastRemoteSeqRef.current = res.room.seq;
            }
            setActiveRoom(res.room);
          })
          .catch(() => undefined);
      }
    },
    [arcade, localSeat, onlineMatchId, privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId, showToast],
  );

  // Bot turn automation with fallback watchdog
  useEffect(() => {
    if (!state || state.phase !== 'playing' || state.mode !== 'bot' || state.turn !== 1) return;
    const delay = state.difficulty === 'pro' ? 360 : 460;
    const runFallback = () => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 1) return;
      for (let r = 0; r < cur.dotsCount; r += 1) {
        for (let c = 0; c < cur.dotsCount - 1; c += 1) {
          if (cur.hEdges[r][c] === null) { commitMove({ kind: 'h', row: r, col: c }, true); return; }
        }
      }
      for (let r = 0; r < cur.dotsCount - 1; r += 1) {
        for (let c = 0; c < cur.dotsCount; c += 1) {
          if (cur.vEdges[r][c] === null) { commitMove({ kind: 'v', row: r, col: c }, true); return; }
        }
      }
    };
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing' || cur.turn !== 1) return;
      try {
        const move = chooseBestDotsMove(cur);
        if (move) commitMove(move, true);
        else runFallback();
      } catch {
        runFallback();
      }
    }, delay);
    const wd = setTimeout(runFallback, 3000);
    return () => {
      clearTimeout(t);
      clearTimeout(wd);
    };
  }, [commitMove, state?.phase, state?.turn, state?.scores[0], state?.scores[1]]);

  // Record match stats once (online partner matches only)
  useEffect(() => {
    if (!state || state.phase !== 'gameover' || recordedRef.current || !onlineMatchId) return;
    recordedRef.current = true;
    if (state.winner === 'draw') void recordArcadeMatchWin('dots', 'draw');
    else if (state.winner === 0) void recordArcadeMatchWin('dots', 'anup');
    else void recordArcadeMatchWin('dots', 'arya');
  }, [onlineMatchId, state]);

  const startLocalOrBot = useCallback(
    (selectedMode: DotsMode) => {
      recordedRef.current = false;
      setMenuOpen(false);
      const next = createInitialDotsState(dotsCount, onlineMatchId ? 'local' : selectedMode, difficulty);
      stateRef.current = next;
      setState(next);
      if (onlineMatchId) {
        arcade.broadcastGameState('dots', onlineMatchId, next as unknown as Record<string, unknown>);
        showToast('Rematch synced with partner!');
      }
    },
    [arcade, difficulty, dotsCount, onlineMatchId, showToast],
  );

  const handlePrimaryLobbyAction = () => {
    if (lobbyMode === 'online') {
      void arcade.sendGameInvite('dots', String(dotsCount), `Dots & Boxes · ${dotsCount - 1}×${dotsCount - 1}`);
      return;
    }
    startLocalOrBot(lobbyMode);
  };

  const completedBoxes = useMemo(() => {
    if (!state) return 0;
    return state.scores[0] + state.scores[1];
  }, [state]);

  // =========================================================================
  // LOBBY (Vibrant Coral & Sky-Blue Matching Theme with Online First)
  // =========================================================================
  if (!state) {
    return (
      <View style={[styles.root, { backgroundColor: '#FF5B55' }]}>
        <LinearGradient colors={['#FF6862', '#FF5B55', '#E84640']} style={StyleSheet.absoluteFill} />
        <ScrollView
          contentContainerStyle={[
            styles.lobbyContent,
            { paddingTop: Math.max(insets.top, 14) + 8, paddingBottom: Math.max(insets.bottom, 22) + 22 },
          ]}
        >
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))} style={styles.lobbyBackBtn}>
              <Ionicons name="chevron-back" size={22} color="#111827" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>LIVE MULTIPLAYER · CLASSIC</Text>
              <Text style={styles.title}>Dots &amp; Boxes</Text>
            </View>
            <View style={styles.miniGridPreview}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={[styles.miniDot, i === 0 && { backgroundColor: '#00A8FF' }, i === 3 && { backgroundColor: '#FF4540' }]} />
              ))}
            </View>
          </View>

          <GameInviteStatusBar />

          {/* Visual mini board preview */}
          <View style={styles.previewBanner}>
            <View style={[styles.previewBadgeBlue, { borderColor: lineColors[0] }]}>
              <Text style={[styles.previewBadgeNum, { color: lineColors[0] }]}>0</Text>
            </View>
            <View style={styles.previewMid}>
              <Text style={styles.previewTitle}>Claim boxes · Chain extra turns!</Text>
              <Text style={styles.previewSub}>
                Anup vs Arya · {matchPalette.preset.label} · Tap any white line to play
              </Text>
            </View>
            <View style={[styles.previewBadgeRed, { borderColor: lineColors[1] }]}>
              <Text style={[styles.previewBadgeNumRed, { color: lineColors[1] }]}>0</Text>
            </View>
          </View>

          <View style={{ marginBottom: 10 }}>
            <MatchPalettePicker
              compact
              gameType="dots"
              paletteId={matchPaletteId}
              swapped={matchPaletteSwapped}
              p1Label="Anup"
              p2Label="Arya"
              onSelectPalette={(pid, sw) => {
                setLocalMatchPalette(pid, sw);
                void saveMatchPalettePrefs({ paletteId: pid, swapped: sw }, 'dots');
              }}
            />
          </View>

          <Text style={styles.sectionLabel}>Match Mode</Text>
          <View style={styles.row3}>
            {(
              [
                { id: 'online', title: 'Online', sub: 'Anup vs Arya', icon: 'wifi', accent: '#00A8FF' },
                { id: 'bot', title: 'vs Bot', sub: 'Smart AI', icon: 'hardware-chip', accent: '#FF4540' },
                { id: 'local', title: 'Pass & Play', sub: 'Same Phone', icon: 'people', accent: '#111827' },
              ] as const
            ).map((m) => {
              const active = lobbyMode === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => setLobbyMode(m.id)}
                  activeOpacity={0.86}
                  style={[styles.choiceCard, active && styles.choiceCardActive]}
                >
                  {m.id === 'online' && (
                    <View style={styles.liveDotBadge}>
                      <View style={styles.liveDot} />
                      <Text style={styles.liveDotText}>LIVE</Text>
                    </View>
                  )}
                  <Ionicons name={m.icon} size={23} color={active ? m.accent : '#475569'} />
                  <Text style={styles.choiceTitle}>{m.title}</Text>
                  <Text style={styles.choiceSub}>{m.sub}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.sectionLabel}>Grid Size</Text>
          <View style={styles.row3}>
            {([4, 5, 6] as const).map((g) => (
              <TouchableOpacity
                key={g}
                onPress={() => setDotsCount(g)}
                activeOpacity={0.86}
                style={[styles.pillBtn, dotsCount === g && styles.pillBtnActive]}
              >
                <Text style={[styles.pillTxt, dotsCount === g && { color: '#FFFFFF' }]}>
                  {g - 1}×{g - 1}
                </Text>
                <Text style={[styles.pillSubTxt, dotsCount === g && { color: '#94A3B8' }]}>
                  {(g - 1) * (g - 1)} boxes
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {lobbyMode === 'bot' && (
            <>
              <Text style={styles.sectionLabel}>Bot Difficulty</Text>
              <View style={styles.row3}>
                {(['easy', 'medium', 'pro'] as DotsDifficulty[]).map((d) => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setDifficulty(d)}
                    activeOpacity={0.86}
                    style={[styles.pillBtn, difficulty === d && styles.pillBtnActive]}
                  >
                    <Text style={[styles.pillTxt, difficulty === d && { color: '#FFFFFF' }]}>
                      {d.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          <TouchableOpacity
            onPress={handlePrimaryLobbyAction}
            activeOpacity={0.86}
            style={[styles.playBtn, lobbyMode === 'online' && { backgroundColor: '#050505' }]}
          >
            <Ionicons
              name={lobbyMode === 'online' ? 'paper-plane' : 'play'}
              size={20}
              color="#FFFFFF"
            />
            <Text style={styles.playBtnTxt}>
              {lobbyMode === 'online'
                ? `Invite Partner Online (${dotsCount - 1}×${dotsCount - 1})`
                : lobbyMode === 'bot'
                  ? `Play vs ${difficulty.toUpperCase()} Bot`
                  : 'Start Pass & Play'}
            </Text>
          </TouchableOpacity>

          {lobbyMode === 'online' && (
            <TouchableOpacity
              onPress={() => setRoomModalOpen(true)}
              activeOpacity={0.86}
              style={styles.secondaryOnlineBtn}
            >
              <Ionicons name="key" size={16} color="#FFFFFF" />
              <Text style={styles.secondaryOnlineTxt}>Private Room Code ({dotsCount - 1}×{dotsCount - 1})</Text>
            </TouchableOpacity>
          )}

          {lobbyMode !== 'online' && (
            <TouchableOpacity
              onPress={() => {
                void arcade.sendGameInvite(
                  'dots',
                  String(dotsCount),
                  `Dots & Boxes · ${dotsCount - 1}×${dotsCount - 1}`,
                );
              }}
              activeOpacity={0.86}
              style={styles.secondaryOnlineBtn}
            >
              <Ionicons name="radio" size={16} color="#FFFFFF" />
              <Text style={styles.secondaryOnlineTxt}>Or Invite Partner Online</Text>
            </TouchableOpacity>
          )}
        </ScrollView>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="dots"
          mode={String(dotsCount)}
          gameLabel={`Dots & Boxes (${dotsCount - 1}×${dotsCount - 1})`}
          initialState={createInitialDotsState(dotsCount, 'local', 'medium') as unknown as Record<string, unknown>}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // =========================================================================
  // ACTIVE BOARD — VIBRANT, RESPONSIVE & MULTIPLAYER-SYNCED
  // =========================================================================
  const n = state.dotsCount;
  const b = n - 1;
  const totalBoxes = b * b;
  const boxesLeft = Math.max(0, totalBoxes - completedBoxes);
  const progressPct = totalBoxes > 0 ? Math.min(100, (completedBoxes / totalBoxes) * 100) : 0;

  const pad = n === 6 ? 28 : 32;
  const step = (boardSize - pad * 2) / b;
  const isHumanTurn = onlineMatchId
    ? state.turn === localSeat
    : state.mode === 'local' || state.turn === 0;
  const dotRadius = n === 6 ? 11 : n === 5 ? 12.5 : 14.5;
  const trackWidth = n === 6 ? 11 : 13;

  const p0Label = onlineMatchId
    ? localSeat === 0
      ? 'YOU'
      : (activeRoom?.host_name || 'ANUP').toUpperCase()
    : 'ANUP';
  const p1Label = onlineMatchId
    ? localSeat === 1
      ? 'YOU'
      : (activeRoom?.guest_name || 'ARYA').toUpperCase()
    : state.mode === 'bot'
      ? 'BOT'
      : 'ARYA';

  const statusText =
    state.phase === 'gameover'
      ? 'MATCH COMPLETE'
      : reconnecting
        ? 'RECONNECTING…'
        : opponentOfflineSec !== null && opponentOfflineSec >= 12
          ? `PARTNER OFFLINE (${opponentOfflineSec}s)`
          : onlineMatchId
            ? isHumanTurn
              ? 'YOUR TURN'
              : "PARTNER'S TURN"
            : state.mode === 'bot'
              ? state.turn === 0
                ? 'YOUR TURN'
                : 'BOT THINKING…'
              : state.turn === 0
                ? "ANUP'S TURN"
                : "ARYA'S TURN";

  const margin = Math.abs(state.scores[0] - state.scores[1]);

  return (
    <View style={[styles.root, { backgroundColor: lineColors[state.turn] }]}>
      {/* Top-Left Black Rounded Score Pill (Seat 0) */}
      <Animated.View
        style={[
          styles.topScorePill,
          {
            top: Math.max(insets.top, 14) + 10,
            borderColor: state.turn === 0 ? '#FFFFFF' : '#050505',
            transform: [{ scale: state.turn === 0 && state.phase === 'playing' ? pulseAnim : 1 }],
          },
        ]}
      >
        <Text style={[styles.pillScoreNum, { color: scoreColors[0] }]}>{state.scores[0]}</Text>
        <Text style={styles.pillPlayerTag}>{p0Label}</Text>
      </Animated.View>

      {/* Top-Right Compact Turn / Online Status Pill */}
      <View style={[styles.statusPill, { top: Math.max(insets.top, 14) + 18 }]}>
        {onlineMatchId && <View style={[styles.statusLiveDot, { backgroundColor: isHumanTurn ? '#4ADE80' : '#FACC15' }]} />}
        <Text style={styles.statusPillText}>{statusText}</Text>
        <Text style={styles.statusLeftText}>{boxesLeft} left</Text>
      </View>

      {/* Floating Combo / Event Toast */}
      {toastText && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.toastPill,
            {
              top: Math.max(insets.top, 14) + 74,
              opacity: toastAnim,
              transform: [
                {
                  translateY: toastAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-12, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Text style={styles.toastText}>{toastText}</Text>
        </Animated.View>
      )}

      {/* Center Blush-White Rounded Board Card */}
      <View style={styles.boardCenterWrap}>
        <View style={[styles.boardCard, { width: boardSize, height: boardSize }]}>
          <Svg width={boardSize} height={boardSize} pointerEvents="none">
            {/* Soft blush-white board background */}
            <Rect x={0} y={0} width={boardSize} height={boardSize} rx={24} fill="#FBEAE9" />
            <Rect
              x={3}
              y={3}
              width={boardSize - 6}
              height={boardSize - 6}
              rx={21}
              fill="none"
              stroke="rgba(255,255,255,0.75)"
              strokeWidth={2}
            />

            {/* Completed Boxes with crisp inner accent frame */}
            {Array.from({ length: b }).map((_, r) =>
              Array.from({ length: b }).map((__, c) => {
                const owner = state.boxes[r][c];
                if (owner === null) return null;
                const x = pad + c * step;
                const y = pad + r * step;
                return (
                  <G key={`bx-${r}-${c}`}>
                    <Rect x={x} y={y} width={step} height={step} fill={boxFills[owner]} />
                    <Rect
                      x={x + 5}
                      y={y + 5}
                      width={step - 10}
                      height={step - 10}
                      rx={8}
                      fill="none"
                      stroke={boxInnerBorders[owner]}
                      strokeWidth={2}
                      opacity={0.75}
                    />
                  </G>
                );
              }),
            )}

            {/* Horizontal White Guide Tracks & Colored Drawn Lines */}
            {Array.from({ length: n }).map((_, r) =>
              Array.from({ length: b }).map((__, c) => {
                const owner = state.hEdges[r][c];
                const x1 = pad + c * step;
                const y1 = pad + r * step;
                const x2 = x1 + step;
                const isLast =
                  state.lastMove?.kind === 'h' &&
                  state.lastMove.row === r &&
                  state.lastMove.col === c;
                return (
                  <G key={`h-${r}-${c}`}>
                    <Line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y1}
                      stroke={owner === null ? '#FFFFFF' : lineColors[owner]}
                      strokeWidth={isLast ? trackWidth + 3.5 : trackWidth}
                      strokeLinecap="round"
                    />
                    {isLast && owner !== null && (
                      <Line
                        x1={x1 + 12}
                        y1={y1}
                        x2={x2 - 12}
                        y2={y1}
                        stroke="#FFFFFF"
                        strokeWidth={2.8}
                        strokeLinecap="round"
                        opacity={0.85}
                      />
                    )}
                  </G>
                );
              }),
            )}

            {/* Vertical White Guide Tracks & Colored Drawn Lines */}
            {Array.from({ length: b }).map((_, r) =>
              Array.from({ length: n }).map((__, c) => {
                const owner = state.vEdges[r][c];
                const x1 = pad + c * step;
                const y1 = pad + r * step;
                const y2 = y1 + step;
                const isLast =
                  state.lastMove?.kind === 'v' &&
                  state.lastMove.row === r &&
                  state.lastMove.col === c;
                return (
                  <G key={`v-${r}-${c}`}>
                    <Line
                      x1={x1}
                      y1={y1}
                      x2={x1}
                      y2={y2}
                      stroke={owner === null ? '#FFFFFF' : lineColors[owner]}
                      strokeWidth={isLast ? trackWidth + 3.5 : trackWidth}
                      strokeLinecap="round"
                    />
                    {isLast && owner !== null && (
                      <Line
                        x1={x1}
                        y1={y1 + 12}
                        x2={x1}
                        y2={y2 - 12}
                        stroke="#FFFFFF"
                        strokeWidth={2.8}
                        strokeLinecap="round"
                        opacity={0.85}
                      />
                    )}
                  </G>
                );
              }),
            )}

            {/* Crisp Pure Black Circular Dots */}
            {Array.from({ length: n }).map((_, r) =>
              Array.from({ length: n }).map((__, c) => (
                <Circle
                  key={`d-${r}-${c}`}
                  cx={pad + c * step}
                  cy={pad + r * step}
                  r={dotRadius}
                  fill="#050505"
                />
              )),
            )}
          </Svg>

          {/* Subtle Crisp Owner Initials Inside Claimed Boxes */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {Array.from({ length: b }).map((_, r) =>
              Array.from({ length: b }).map((__, c) => {
                const owner = state.boxes[r][c];
                if (owner === null) return null;
                const badgeChar = owner === 0 ? 'A' : state.mode === 'bot' && !onlineMatchId ? 'B' : 'AR';
                const badgeSize = Math.max(
                  12,
                  Math.round(step * (badgeChar.length > 1 ? 0.27 : 0.34)),
                );
                return (
                  <View
                    key={`lbl-${r}-${c}`}
                    style={{
                      position: 'absolute',
                      left: pad + c * step,
                      top: pad + r * step,
                      width: step,
                      height: step,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        color: lineColors[owner],
                        fontSize: badgeSize,
                        fontWeight: '900',
                        letterSpacing: badgeChar.length > 1 ? -0.5 : 0,
                        opacity: 0.9,
                      }}
                    >
                      {badgeChar}
                    </Text>
                  </View>
                );
              }),
            )}
          </View>

          {/* Native View Touch Overlays (100% reliable on Android, iOS & Web) */}
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            {Array.from({ length: n }).map((_, r) =>
              Array.from({ length: b }).map((__, c) => {
                const owner = state.hEdges[r][c];
                const disabled = state.phase !== 'playing' || !isHumanTurn || owner !== null;
                const hitThick = Math.min(36, step * 0.56);
                return (
                  <Pressable
                    key={`hit-h-${r}-${c}`}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel={`Horizontal line row ${r + 1} column ${c + 1}`}
                    onPress={() => commitMove({ kind: 'h', row: r, col: c })}
                    style={({ pressed }) => ({
                      position: 'absolute',
                      left: pad + c * step + dotRadius * 0.6,
                      top: pad + r * step - hitThick / 2,
                      width: Math.max(18, step - dotRadius * 1.2),
                      height: hitThick,
                      borderRadius: hitThick / 2,
                      backgroundColor: pressed && !disabled ? `${lineColors[state.turn]}66` : 'transparent',
                    })}
                  />
                );
              }),
            )}
            {Array.from({ length: b }).map((_, r) =>
              Array.from({ length: n }).map((__, c) => {
                const owner = state.vEdges[r][c];
                const disabled = state.phase !== 'playing' || !isHumanTurn || owner !== null;
                const hitThick = Math.min(36, step * 0.56);
                return (
                  <Pressable
                    key={`hit-v-${r}-${c}`}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel={`Vertical line row ${r + 1} column ${c + 1}`}
                    onPress={() => commitMove({ kind: 'v', row: r, col: c })}
                    style={({ pressed }) => ({
                      position: 'absolute',
                      left: pad + c * step - hitThick / 2,
                      top: pad + r * step + dotRadius * 0.6,
                      width: hitThick,
                      height: Math.max(18, step - dotRadius * 1.2),
                      borderRadius: hitThick / 2,
                      backgroundColor: pressed && !disabled ? `${lineColors[state.turn]}66` : 'transparent',
                    })}
                  />
                );
              }),
            )}
          </View>
        </View>

        {/* Subtle Board Completion Progress Bar */}
        <View style={[styles.progressTrack, { width: boardSize * 0.72 }]}>
          <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: lineColors[state.turn === 0 ? 0 : 1] }]} />
        </View>
      </View>

      {/* Bottom-Center White Circular Close/Menu Button */}
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={() => setMenuOpen(true)}
        style={[styles.closeCircleBtn, { bottom: Math.max(insets.bottom, 18) + 14 }]}
      >
        <Ionicons name="close" size={26} color="#8FAEC9" />
      </TouchableOpacity>

      {/* Bottom-Right Black Rounded Score Pill (Seat 1) */}
      <Animated.View
        style={[
          styles.bottomScorePill,
          {
            bottom: Math.max(insets.bottom, 18) + 10,
            borderColor: state.turn === 1 ? '#FFFFFF' : '#050505',
            transform: [{ scale: state.turn === 1 && state.phase === 'playing' ? pulseAnim : 1 }],
          },
        ]}
      >
        <Text style={styles.pillPlayerTag}>{p1Label}</Text>
        <Text style={[styles.pillScoreNum, { color: scoreColors[1] }]}>{state.scores[1]}</Text>
      </Animated.View>

      {/* Pause / Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.menuCard, { maxWidth: 348 }]}>
            <Text style={styles.menuTitle}>Dots &amp; Boxes</Text>
            <Text style={styles.menuSub}>
              {onlineMatchId ? 'Live Online Match' : state.mode === 'bot' ? `vs ${state.difficulty.toUpperCase()} Bot` : 'Pass & Play'}
              {' · '}
              {b}×{b}
            </Text>
            <View style={{ width: '100%' }}>
              <MatchPalettePicker
                compact
                gameType="dots"
                paletteId={matchPaletteId}
                swapped={matchPaletteSwapped}
                p1Label={p0Label}
                p2Label={p1Label}
                onSelectPalette={handleSelectPalette}
              />
            </View>
            {onlineMatchId && activeRoom && (
              <TouchableOpacity
                onPress={() => {
                  setMenuOpen(false);
                  void resyncOnlineRoom();
                }}
                style={[styles.menuBtnBlue, { backgroundColor: '#0284C7' }]}
              >
                <Text style={styles.menuBtnTxt}>Resync Match</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => setMenuOpen(false)} style={styles.menuBtnBlue}>
              <Text style={styles.menuBtnTxt}>Resume</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => startLocalOrBot(state.mode)} style={styles.menuBtnRed}>
              <Text style={styles.menuBtnTxt}>{onlineMatchId ? 'Restart Match (Synced)' : 'Restart'}</Text>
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
                if (onlineMatchId) { if (router.canGoBack()) router.back(); else router.replace('/games'); }
                else setState(null);
              }}
              style={styles.menuBtnDark}
            >
              <Text style={styles.menuBtnTxt}>{onlineMatchId ? 'Leave Match' : 'Exit to Lobby'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Victory Modal */}
      <Modal visible={state.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.menuCard}>
            <Text style={{ fontSize: 48 }}>{state.winner === 'draw' ? '🤝' : '👑'}</Text>
            <Text style={styles.menuTitle}>
              {state.winner === 'draw' ? "It's a Draw!" : `${state.playerNames[state.winner ?? 0]} Wins!`}
            </Text>
            <Text style={styles.menuSub}>
              {state.winner === 'draw'
                ? 'All boxes filled · Exact tie!'
                : `All boxes filled · Won by ${margin} ${margin === 1 ? 'point' : 'points'}!`}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12, width: '100%', justifyContent: 'center', marginVertical: 4 }}>
              <View style={{ alignItems: 'center', flex: 1, paddingVertical: 10, borderRadius: 14, backgroundColor: state.winner === 0 ? `${lineColors[0]}1F` : '#FFFFFF', borderWidth: 2, borderColor: state.winner === 0 ? lineColors[0] : 'transparent' }}>
                <Text style={{ fontSize: 11, fontWeight: '900', color: '#475569' }}>{state.playerNames[0].toUpperCase()}</Text>
                <Text style={{ fontSize: 28, fontWeight: '900', color: lineColors[0] }}>{state.scores[0]}</Text>
                {state.winner !== 'draw' && (
                  <Text style={{ fontSize: 9.5, fontWeight: '900', color: state.winner === 0 ? lineColors[0] : '#94A3B8' }}>
                    {state.winner === 0 ? 'WINNER' : '2ND PLACE'}
                  </Text>
                )}
              </View>
              <View style={{ alignItems: 'center', flex: 1, paddingVertical: 10, borderRadius: 14, backgroundColor: state.winner === 1 ? `${lineColors[1]}1F` : '#FFFFFF', borderWidth: 2, borderColor: state.winner === 1 ? lineColors[1] : 'transparent' }}>
                <Text style={{ fontSize: 11, fontWeight: '900', color: '#475569' }}>{state.playerNames[1].toUpperCase()}</Text>
                <Text style={{ fontSize: 28, fontWeight: '900', color: lineColors[1] }}>{state.scores[1]}</Text>
                {state.winner !== 'draw' && (
                  <Text style={{ fontSize: 9.5, fontWeight: '900', color: state.winner === 1 ? lineColors[1] : '#94A3B8' }}>
                    {state.winner === 1 ? 'WINNER' : '2ND PLACE'}
                  </Text>
                )}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity
                onPress={() => {
                  if (activeRoom) {
                    setActiveRoom(null);
                    setState(null);
                  } else if (onlineMatchId) {
                    if (router.canGoBack()) router.back(); else router.replace('/games');
                  } else {
                    setState(null);
                  }
                }}
                style={[styles.menuBtnDark, { flex: 1 }]}
              >
                <Text style={styles.menuBtnTxt}>{activeRoom ? 'Lobby' : onlineMatchId ? 'Back' : 'Lobby'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => startLocalOrBot(state.mode)}
                style={[styles.menuBtnBlue, { flex: 1.3 }]}
              >
                <Text style={styles.menuBtnTxt}>{onlineMatchId ? 'Rematch' : 'Play Again'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function DotsScreen() {
  return (
    <PrivateContentGate sectionLabel="Dots & Boxes">
      <DotsScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  lobbyContent: { paddingHorizontal: 18, gap: 13 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lobbyBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FBEAE9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#FFE4E2', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  miniGridPreview: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#FBEAE9',
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 9,
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  miniDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#050505' },
  previewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(11,18,24,0.28)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  previewBadgeBlue: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#0B1218',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#00B4FF',
  },
  previewBadgeRed: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#0B1218',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FF4D47',
  },
  previewBadgeNum: { color: '#00B4FF', fontSize: 18, fontWeight: '900' },
  previewBadgeNumRed: { color: '#FF4D47', fontSize: 18, fontWeight: '900' },
  previewMid: { flex: 1, gap: 2 },
  previewTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  previewSub: { color: '#FFE4E2', fontSize: 11, fontWeight: '700' },
  sectionLabel: { color: '#FBEAE9', fontSize: 11.5, fontWeight: '900', letterSpacing: 0.9, textTransform: 'uppercase', marginTop: 4 },
  row3: { flexDirection: 'row', gap: 8 },
  choiceCard: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 18,
    backgroundColor: '#FBEAE9',
    borderWidth: 3,
    borderColor: 'transparent',
    alignItems: 'center',
    gap: 4,
    position: 'relative',
  },
  choiceCardActive: { borderColor: '#050505', backgroundColor: '#FFFFFF' },
  liveDotBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#050505',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 999,
  },
  liveDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#4ADE80' },
  liveDotText: { color: '#4ADE80', fontSize: 7.5, fontWeight: '900', letterSpacing: 0.4 },
  choiceTitle: { color: '#111827', fontSize: 13, fontWeight: '900', textAlign: 'center' },
  choiceSub: { color: '#475569', fontSize: 10, fontWeight: '700', textAlign: 'center' },
  pillBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: '#FBEAE9',
    alignItems: 'center',
    gap: 2,
  },
  pillBtnActive: { backgroundColor: '#050505' },
  pillTxt: { color: '#111827', fontSize: 14, fontWeight: '900' },
  pillSubTxt: { color: '#64748B', fontSize: 10, fontWeight: '700' },
  playBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: '#00A8FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    marginTop: 6,
  },
  playBtnTxt: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  secondaryOnlineBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(5,5,5,0.45)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  secondaryOnlineTxt: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },

  // Active Arena Styles
  topScorePill: {
    position: 'absolute',
    left: 0,
    backgroundColor: '#0B1218',
    borderTopRightRadius: 28,
    borderBottomRightRadius: 28,
    borderWidth: 3,
    borderLeftWidth: 0,
    borderColor: '#050505',
    paddingLeft: 18,
    paddingRight: 20,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  bottomScorePill: {
    position: 'absolute',
    right: 0,
    backgroundColor: '#0B1218',
    borderTopLeftRadius: 28,
    borderBottomLeftRadius: 28,
    borderWidth: 3,
    borderRightWidth: 0,
    borderColor: '#050505',
    paddingLeft: 20,
    paddingRight: 18,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  pillScoreNum: {
    fontSize: 30,
    fontWeight: '900',
    lineHeight: 34,
  },
  pillPlayerTag: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  statusPill: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(11,18,24,0.82)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
    zIndex: 10,
  },
  statusLiveDot: { width: 7, height: 7, borderRadius: 3.5 },
  statusPillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  statusLeftText: { color: 'rgba(255,255,255,0.65)', fontSize: 10.5, fontWeight: '800' },
  toastPill: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: '#0B1218',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    zIndex: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 10,
  },
  toastText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900', letterSpacing: 0.5 },
  boardCenterWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  boardCard: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#FBEAE9',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 12,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(11,18,24,0.22)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  closeCircleBtn: {
    position: 'absolute',
    alignSelf: 'center',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  menuCard: {
    width: '100%',
    maxWidth: 310,
    borderRadius: 26,
    padding: 24,
    backgroundColor: '#FBEAE9',
    alignItems: 'center',
    gap: 10,
  },
  menuTitle: { color: '#111827', fontSize: 24, fontWeight: '900', fontFamily: SERIF },
  menuSub: { color: '#475569', fontSize: 12.5, fontWeight: '700', marginBottom: 4 },
  finalScoreTxt: { fontSize: 32, fontWeight: '900', color: '#111827', marginVertical: 4 },
  menuBtnBlue: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#00A8FF', alignItems: 'center' },
  menuBtnRed: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#FF4540', alignItems: 'center' },
  menuBtnDark: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#111827', alignItems: 'center' },
  menuBtnTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
