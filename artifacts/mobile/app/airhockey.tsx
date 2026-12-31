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
  type ViewInstance,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  AIR_HOCKEY_THEMES,
  loadCollectionState,
  type AirHockeyThemeDef,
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
  DEFAULT_MATCH_SECONDS,
  DEFAULT_TARGET_GOALS,
  GOAL_LEFT,
  GOAL_RIGHT,
  GOAL_W,
  MALLET_R,
  PUCK_R,
  TABLE_H,
  TABLE_W,
  applyMalletTarget,
  computeAirHockeyBotTarget,
  createInitialAirHockeyState,
  resetAfterGoal,
  stepAirHockey,
  type AirHockeyDifficulty,
  type AirHockeyMode,
  type AirHockeySeat,
  type AirHockeyState,
} from '@/services/airhockey/airHockeyEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const FIXED_DT = 1 / 60;

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function AirHockeyScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: AirHockeySeat = params.seat === '1' ? 1 : 0;
  const arcade = useCarrom();
  const privateSpace = useOptionalPrivateSpace();
  const { width: winW, height: winH } = useWindowDimensions();
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('airhockey');

  const [mode, setMode] = useState<AirHockeyMode>('ai');
  const [difficulty, setDifficulty] = useState<AirHockeyDifficulty>('medium');
  const [targetGoals, setTargetGoals] = useState<number>(DEFAULT_TARGET_GOALS);
  const [state, setState] = useState<AirHockeyState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [localSeat, setLocalSeat] = useState<AirHockeySeat>(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [rinkTheme, setRinkTheme] = useState<AirHockeyThemeDef>(AIR_HOCKEY_THEMES[0]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadCollectionState().then((col) => {
        if (!active) return;
        const found =
          AIR_HOCKEY_THEMES.find((t) => t.id === col.equippedAirHockeyThemeId) ??
          AIR_HOCKEY_THEMES[0];
        setRinkTheme(found);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  const stateRef = useRef<AirHockeyState | null>(null);
  stateRef.current = state;
  const modeRef = useRef<AirHockeyMode>(mode);
  modeRef.current = mode;
  const roomRef = useRef<GameRoomRow | null>(activeRoom);
  roomRef.current = activeRoom;
  const seatRef = useRef<AirHockeySeat>(localSeat);
  seatRef.current = localSeat;
  const recordedWinRef = useRef(false);
  const lastRoomSeqRef = useRef(0);
  const hydratedInviteRef = useRef<string | null>(null);
  const lastSyncSentRef = useRef(0);
  const lastGoalResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activePointersRef = useRef<Map<number, AirHockeySeat>>(new Map());
  const remoteMalletTargetRef = useRef<{ seat: AirHockeySeat; x: number; y: number; at: number } | null>(null);
  const lastMalletBroadcastRef = useRef(0);
  const tableViewRef = useRef<ViewInstance | null>(null);
  const tableOriginRef = useRef<{ x: number; y: number } | null>(null);
  const tableLayoutRef = useRef<{ width: number; height: number }>({ width: 320, height: 512 });

  const measureTableOrigin = useCallback(() => {
    tableViewRef.current?.measureInWindow((wx, wy, w, h) => {
      if (Number.isFinite(wx) && Number.isFinite(wy)) {
        tableOriginRef.current = { x: wx, y: wy };
      }
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        tableLayoutRef.current = { width: w, height: h };
      }
    });
  }, []);

  const isOnline = Boolean(activeRoom);
  const isHost = !isOnline || localSeat === 0;
  const flipTable = isOnline && localSeat === 1;

  const tableDims = useMemo(() => {
    const availW = winW - 22;
    const availH = winH - insets.top - insets.bottom - 138;
    const ratio = TABLE_W / TABLE_H;
    let w = availW;
    let h = w / ratio;
    if (h > availH) {
      h = availH;
      w = h * ratio;
    }
    return { width: Math.max(240, Math.floor(w)), height: Math.max(384, Math.floor(h)) };
  }, [insets.bottom, insets.top, winH, winW]);
  tableLayoutRef.current = tableDims;

  useEffect(() => {
    void loadGameSfxMuted().then(setSfxMuted);
    return () => {
      if (lastGoalResetRef.current) clearTimeout(lastGoalResetRef.current);
    };
  }, []);

  const persistOnlineState = useCallback(
    (next: AirHockeyState, finished = false) => {
      const liveRoom = roomRef.current;
      const id = privateSpace?.identity;
      if (!liveRoom || !id?.vaultId || !id.deviceId) return;
      const curPal = getMatchPalettePrefsSync('airhockey');
      const stateWithPal = attachMatchPalette(next as unknown as Record<string, unknown>, curPal);
      void sendGameRoomActionWithRetry({
        vaultId: id.vaultId,
        deviceId: id.deviceId,
        roomId: liveRoom.id,
        actionType: 'hockey',
        expectedSeq: liveRoom.seq,
        idempotencyKey: makeIdempotencyKey(`hockey-${next.seq}`),
        payload: {
          nextState: stateWithPal,
          finished,
          winnerSeat: next.winner === 0 || next.winner === 1 ? next.winner : undefined,
          winnerLabel:
            next.winner === 0
              ? liveRoom.host_name
              : next.winner === 1
                ? liveRoom.guest_name ?? 'Partner'
                : 'Draw',
        },
      })
        .then((res) => {
          roomRef.current = res.room;
          setActiveRoom(res.room);
        })
        .catch(() => undefined);
    },
    [privateSpace?.identity],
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
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'airhockey' });
      const remote = res.room.state_json as unknown as AirHockeyState | undefined;
      if (remote && remote.puck && Array.isArray(remote.scores)) {
        const safeRemote: AirHockeyState =
          remote.phase === 'goal' ? resetAfterGoal(remote, remote.lastScorer === 0 ? 1 : 0) : remote;
        stateRef.current = safeRemote;
        setState(safeRemote);
      }
    } catch {
      setReconnecting(true);
    }
  }, [privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'airhockey');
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

  // Realtime listener for online 1v1 synchronization
  useEffect(() => {
    const matchId = activeRoom?.id;
    if (!matchId) return;
    return arcade.registerGameStateListener('airhockey', (mid, ev) => {
      if (mid !== matchId) return;
      const kind = ev.kind;
      if (kind === 'mallet' && typeof ev.x === 'number' && typeof ev.y === 'number') {
        const remoteSeat: AirHockeySeat = ev.seat === 1 ? 1 : 0;
        if (remoteSeat === seatRef.current) return;
        const tx = ev.x as number;
        const ty = ev.y as number;
        remoteMalletTargetRef.current = { seat: remoteSeat, x: tx, y: ty, at: Date.now() };
        if (stateRef.current) {
          const updated = applyMalletTarget(stateRef.current, remoteSeat, tx, ty, 0.024);
          stateRef.current = updated;
          if (!isHost) setState(updated);
        } else {
          setState((prev) => (prev ? applyMalletTarget(prev, remoteSeat, tx, ty, 0.024) : prev));
        }
        return;
      }
      if (kind === 'snapshot' && ev.snapshot && typeof ev.snapshot === 'object' && !isHost) {
        const snap = ev.snapshot as AirHockeyState;
        if (stateRef.current && snap.seq < stateRef.current.seq) return;
        setState(snap);
        return;
      }
      if (kind === 'rematch') {
        recordedWinRef.current = false;
        setState(createInitialAirHockeyState(targetGoals, DEFAULT_MATCH_SECONDS));
      }
    });
  }, [activeRoom?.id, arcade, isHost, targetGoals]);

  // Heartbeat for reconnects, palette sync, AppState resume & opponent presence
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
          roomRef.current = res.room;
          setActiveRoom(res.room);
          const roomPal = extractRoomMatchPalette(res.room);
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'airhockey' });
          const rs = res.room.state_json as unknown as AirHockeyState | undefined;
          if (
            seatRef.current === 1 &&
            res.room.seq > lastRoomSeqRef.current &&
            rs &&
            rs.puck &&
            Array.isArray(rs.scores)
          ) {
            lastRoomSeqRef.current = res.room.seq;
            setState(rs);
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

  // Goal-phase watchdog: never freeze on GOAL! overlay after interrupted timers/backgrounding
  useEffect(() => {
    if (!state || state.phase !== 'goal') return;
    const t = setTimeout(() => {
      const latest = stateRef.current;
      if (!latest || latest.phase !== 'goal') return;
      const concededBy: AirHockeySeat = latest.lastScorer === 0 ? 1 : 0;
      const resumed = resetAfterGoal(latest, concededBy);
      stateRef.current = resumed;
      setState(resumed);
      if (isOnline && roomRef.current && isHost) {
        arcade.broadcastGameState('airhockey', roomRef.current.id, { kind: 'snapshot', snapshot: resumed });
      }
    }, 2400);
    return () => clearTimeout(t);
  }, [arcade, isHost, isOnline, state?.phase, state?.seq]);

  // Refresh-rate-independent fixed-timestep physics loop (host runs authoritative loop online)
  useEffect(() => {
    if (!state || state.phase !== 'playing') return;
    if (isOnline && !isHost) return;

    let rafId = 0;
    let lastTime = Date.now();
    let accumulator = 0;

    const loop = () => {
      const now = Date.now();
      const frameDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      accumulator += frameDt;

      let cur = stateRef.current;
      if (!cur || cur.phase !== 'playing') return;

      let hitAnyWall = false;
      let hitAnyMallet = false;
      let scoredBy: AirHockeySeat | null = null;

      while (accumulator >= FIXED_DT) {
        if (modeRef.current === 'ai') {
          try {
            const botTarget = computeAirHockeyBotTarget(cur, difficulty, FIXED_DT);
            cur = applyMalletTarget(cur, 1, botTarget.x, botTarget.y, FIXED_DT);
          } catch {
            cur = applyMalletTarget(cur, 1, TABLE_W / 2, 220, FIXED_DT);
          }
        } else if (isOnline && isHost && remoteMalletTargetRef.current && Date.now() - remoteMalletTargetRef.current.at < 140) {
          const rt = remoteMalletTargetRef.current;
          cur = applyMalletTarget(cur, rt.seat, rt.x, rt.y, FIXED_DT);
        }
        const stepped = stepAirHockey(cur, FIXED_DT);
        cur = stepped.state;
        if (stepped.events.wallHit) hitAnyWall = true;
        if (stepped.events.malletHit) hitAnyMallet = true;
        if (stepped.events.scoredBy !== null) {
          scoredBy = stepped.events.scoredBy;
          break;
        }
        if (cur.phase !== 'playing') break;
        accumulator -= FIXED_DT;
      }

      if (hitAnyMallet) playGameSfx('carrom_hit', 0.55, 55);
      else if (hitAnyWall) playGameSfx('carrom_hit', 0.25, 90);

      stateRef.current = cur;
      setState(cur);

      if (scoredBy !== null) {
        playGameSfx('pocket', 0.9, 60);
        if (Platform.OS !== 'web') {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        }
        if (isOnline && roomRef.current) {
          arcade.broadcastGameState('airhockey', roomRef.current.id, { kind: 'snapshot', snapshot: cur });
          persistOnlineState(cur, cur.phase === 'gameover');
        }
        if (cur.phase === 'goal') {
          const concededBy: AirHockeySeat = scoredBy === 0 ? 1 : 0;
          if (lastGoalResetRef.current) clearTimeout(lastGoalResetRef.current);
          lastGoalResetRef.current = setTimeout(() => {
            const latest = stateRef.current;
            if (!latest || latest.phase !== 'goal') return;
            const resumed = resetAfterGoal(latest, concededBy);
            stateRef.current = resumed;
            setState(resumed);
            if (isOnline && roomRef.current) {
              arcade.broadcastGameState('airhockey', roomRef.current.id, { kind: 'snapshot', snapshot: resumed });
            }
          }, 1100);
        }
        return;
      }

      if (cur.phase === 'gameover') {
        if (isOnline && roomRef.current) {
          arcade.broadcastGameState('airhockey', roomRef.current.id, { kind: 'snapshot', snapshot: cur });
          persistOnlineState(cur, true);
        }
        return;
      }

      if (isOnline && roomRef.current && now - lastSyncSentRef.current >= 33) {
        lastSyncSentRef.current = now;
        arcade.broadcastGameState('airhockey', roomRef.current.id, { kind: 'snapshot', snapshot: cur });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [arcade, difficulty, isHost, isOnline, persistOnlineState, state?.phase]);

  // Record arcade stats on match finish
  useEffect(() => {
    if (!state || state.phase !== 'gameover' || recordedWinRef.current) return;
    recordedWinRef.current = true;
    playGameSfx('victory', 0.9, 40);
    if (isOnline && activeRoom) {
      if (state.winner === 'draw') void recordArcadeMatchWin('airhockey', 'draw');
      else {
        const wName = (state.winner === 0 ? activeRoom.host_name : activeRoom.guest_name ?? '').toLowerCase();
        void recordArcadeMatchWin('airhockey', wName.includes('arya') ? 'arya' : 'anup');
      }
    }
  }, [activeRoom, isOnline, state]);

  const toTableCoords = useCallback(
    (touch: { locationX: number; locationY: number; pageX?: number; pageY?: number }) => {
      const { width, height } = tableLayoutRef.current;
      const origin = tableOriginRef.current;
      const locX =
        origin && typeof touch.pageX === 'number' && Number.isFinite(touch.pageX)
          ? touch.pageX - origin.x
          : touch.locationX;
      const locY =
        origin && typeof touch.pageY === 'number' && Number.isFinite(touch.pageY)
          ? touch.pageY - origin.y
          : touch.locationY;
      const rawX = (locX / Math.max(width, 1)) * TABLE_W;
      const rawY = (locY / Math.max(height, 1)) * TABLE_H;
      return flipTable ? { x: TABLE_W - rawX, y: TABLE_H - rawY } : { x: rawX, y: rawY };
    },
    [flipTable],
  );

  const handleTouch = useCallback(
    (evt: { nativeEvent: { changedTouches: ReadonlyArray<{ identifier: number | string; locationX: number; locationY: number; pageX?: number; pageY?: number }> } }, phase: 'start' | 'move' | 'end') => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing') return;
      if (phase === 'start' && !tableOriginRef.current) {
        measureTableOrigin();
      }
      for (const touch of evt.nativeEvent.changedTouches) {
        const id = Number(touch.identifier) || 0;
        if (phase === 'end') {
          activePointersRef.current.delete(id);
          continue;
        }
        const pt = toTableCoords(touch);
        let owner: AirHockeySeat;
        if (phase === 'start') {
          if (modeRef.current === 'local') {
            owner = pt.y >= TABLE_H / 2 ? 0 : 1;
          } else {
            owner = seatRef.current;
          }
          activePointersRef.current.set(id, owner);
        } else {
          const existing = activePointersRef.current.get(id);
          if (existing === undefined) continue;
          owner = existing;
        }
        if (modeRef.current === 'ai' && owner !== 0) continue;
        if (modeRef.current === 'online' && owner !== seatRef.current) continue;

        const updated = applyMalletTarget(cur, owner, pt.x, pt.y, 0.02);
        stateRef.current = updated;
        setState(updated);
        if (modeRef.current === 'online' && roomRef.current) {
          const now = Date.now();
          if (phase === 'start' || now - lastMalletBroadcastRef.current >= 16) {
            lastMalletBroadcastRef.current = now;
            arcade.broadcastGameState('airhockey', roomRef.current.id, {
              kind: 'mallet',
              seat: owner,
              x: updated.mallets[owner].x,
              y: updated.mallets[owner].y,
            });
          }
        }
      }
    },
    [arcade, measureTableOrigin, toTableCoords],
  );

  const startLocalOrAi = (m: 'ai' | 'local') => {
    playGameSfx('ui_tap', 0.45, 30);
    recordedWinRef.current = false;
    setActiveRoom(null);
    roomRef.current = null;
    setLocalSeat(0);
    setMode(m);
    setMenuOpen(false);
    setState(createInitialAirHockeyState(targetGoals, DEFAULT_MATCH_SECONDS));
  };

  const handleEnterRoom = useCallback((room: GameRoomRow, seat: 0 | 1) => {
    setRoomModalOpen(false);
    setActiveRoom(room);
    roomRef.current = room;
    setLocalSeat(seat);
    seatRef.current = seat;
    setMode('online');
    recordedWinRef.current = false;
    lastRoomSeqRef.current = room.seq;
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'airhockey' });
    const rs = room.state_json as unknown as AirHockeyState;
    if (rs && rs.puck && Array.isArray(rs.scores)) {
      setState(rs);
    } else {
      setState(createInitialAirHockeyState(targetGoals, DEFAULT_MATCH_SECONDS));
    }
  }, [targetGoals]);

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
    if (lastGoalResetRef.current) clearTimeout(lastGoalResetRef.current);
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
  };

  const handleRematch = () => {
    if (lastGoalResetRef.current) clearTimeout(lastGoalResetRef.current);
    recordedWinRef.current = false;
    setMenuOpen(false);
    const fresh = createInitialAirHockeyState(targetGoals, DEFAULT_MATCH_SECONDS);
    stateRef.current = fresh;
    setState(fresh);
    if (isOnline && roomRef.current) {
      arcade.broadcastGameState('airhockey', roomRef.current.id, { kind: 'rematch' });
      persistOnlineState(fresh, false);
    }
  };

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
  };

  // =========================================================================
  // LOBBY VIEW
  // =========================================================================
  if (!state) {
    return (
      <View style={styles.root}>
        <LinearGradient colors={['#0C1E3A', '#12082B', '#060916']} style={StyleSheet.absoluteFill} />
        <ScrollView
          contentContainerStyle={[
            styles.lobbyContent,
            { paddingTop: Math.max(insets.top, 12) + 8, paddingBottom: Math.max(insets.bottom, 22) + 20 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>REAL-TIME 1V1 ARCADE</Text>
              <Text style={styles.title}>Air Hockey</Text>
            </View>
            <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#7DD3FC" />
            </TouchableOpacity>
          </View>

          <GameInviteStatusBar />

          <View style={styles.heroCard}>
            <Svg width="100%" height={126} viewBox="0 0 360 126">
              <Rect x={10} y={8} width={340} height={110} rx={18} fill="#071B34" stroke="#38BDF8" strokeWidth={3} />
              <Line x1={180} y1={10} x2={180} y2={116} stroke="#38BDF8" strokeWidth={2} strokeDasharray="6 6" opacity={0.65} />
              <Circle cx={180} cy={63} r={24} fill="none" stroke="#F472B6" strokeWidth={2.5} opacity={0.8} />
              <Circle cx={88} cy={63} r={18} fill="#0284C7" stroke="#E0F2FE" strokeWidth={3} />
              <Circle cx={272} cy={63} r={18} fill="#E11D48" stroke="#FFE4E6" strokeWidth={3} />
              <Circle cx={166} cy={52} r={11} fill="#FACC15" stroke="#FEF9C3" strokeWidth={2} />
            </Svg>
          </View>

          <Text style={styles.sectionLabel}>First to Goals</Text>
          <View style={styles.chipRow}>
            {[5, 7, 10].map((g) => (
              <TouchableOpacity
                key={g}
                onPress={() => setTargetGoals(g)}
                style={[styles.chip, targetGoals === g && styles.chipActive]}
              >
                <Text style={[styles.chipText, targetGoals === g && styles.chipTextActive]}>{g} Goals</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.sectionLabel}>Bot Difficulty</Text>
          <View style={styles.chipRow}>
            {(['easy', 'medium', 'hard'] as AirHockeyDifficulty[]).map((d) => (
              <TouchableOpacity
                key={d}
                onPress={() => setDifficulty(d)}
                style={[styles.chip, difficulty === d && styles.chipActive]}
              >
                <Text style={[styles.chipText, difficulty === d && styles.chipTextActive]}>{d.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity onPress={() => startLocalOrAi('ai')} style={styles.ctaOuter} activeOpacity={0.86}>
            <LinearGradient colors={['#38BDF8', '#0284C7']} style={styles.ctaBtn}>
              <Ionicons name="hardware-chip-outline" size={20} color="#06182A" />
              <Text style={[styles.ctaText, { color: '#06182A' }]}>Play vs Bot</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => startLocalOrAi('local')} style={styles.ctaOuter} activeOpacity={0.86}>
            <LinearGradient colors={['#EC4899', '#9333EA']} style={styles.ctaBtn}>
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
            onPress={() => void arcade.sendGameInvite('airhockey', String(targetGoals), `Air Hockey · First to ${targetGoals}`)}
            style={[styles.ctaOuter, { borderColor: '#FDE047' }]}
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
          gameType="airhockey"
          mode={String(targetGoals)}
          gameLabel={`Air Hockey · First to ${targetGoals}`}
          initialState={createInitialAirHockeyState(targetGoals, DEFAULT_MATCH_SECONDS) as unknown as Record<string, unknown>}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // =========================================================================
  // ACTIVE AIR HOCKEY TABLE
  // =========================================================================
  const sx = tableDims.width / TABLE_W;
  const sy = tableDims.height / TABLE_H;
  const puckX = (flipTable ? TABLE_W - state.puck.x : state.puck.x) * sx;
  const puckY = (flipTable ? TABLE_H - state.puck.y : state.puck.y) * sy;
  const botSeatIdx = flipTable ? 1 : 0;
  const topSeatIdx = flipTable ? 0 : 1;
  const m0 = state.mallets[botSeatIdx];
  const m1 = state.mallets[topSeatIdx];
  const botScore = state.scores[botSeatIdx];
  const topScore = state.scores[topSeatIdx];
  const botCoin = botSeatIdx === 0 ? matchPalette.p1Color : matchPalette.p2Color;
  const topCoin = topSeatIdx === 0 ? matchPalette.p1Color : matchPalette.p2Color;
  const botAccent = getReadablePaletteAccent(botCoin, 'dark');
  const topAccent = getReadablePaletteAccent(topCoin, 'dark');
  const bottomName = isOnline
    ? (flipTable ? activeRoom?.guest_name ?? 'You' : activeRoom?.host_name ?? 'You')
    : 'Anup';
  const topName = isOnline
    ? (flipTable ? activeRoom?.host_name ?? 'Partner' : activeRoom?.guest_name ?? 'Partner')
    : mode === 'ai' ? `${difficulty.toUpperCase()} BOT` : 'Arya';

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#071426', '#050816', '#160726']} style={StyleSheet.absoluteFill} />
      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 8) + 4, paddingBottom: Math.max(insets.bottom, 10) + 4 },
        ]}
      >
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={styles.iconBtn}>
            <Ionicons name="menu" size={20} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.scoreHud}>
            <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: topCoin.primary, borderWidth: 1, borderColor: topCoin.hudBorder }} />
            <Text style={[styles.hudName, { color: topAccent }]} numberOfLines={1}>{topName}</Text>
            <Text style={[styles.hudScore, { color: topAccent }]}>{topScore}</Text>
            <View style={styles.clockPill}>
              <Text style={styles.clockText}>{formatClock(state.remainingSec)}</Text>
            </View>
            <Text style={[styles.hudScore, { color: botAccent }]}>{botScore}</Text>
            <Text style={[styles.hudName, { color: botAccent }]} numberOfLines={1}>{bottomName}</Text>
            <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: botCoin.primary, borderWidth: 1, borderColor: botCoin.hudBorder }} />
          </View>

          <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
            <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#7DD3FC" />
          </TouchableOpacity>
        </View>

        {isOnline && (reconnecting || (opponentOfflineSec !== null && opponentOfflineSec > 10)) && (
          <View style={styles.statusBanner}>
            <Text style={styles.statusBannerTxt}>
              {reconnecting ? 'Reconnecting to match…' : `Partner offline ${opponentOfflineSec}s`}
            </Text>
          </View>
        )}

        <View
          ref={tableViewRef}
          onLayout={() => measureTableOrigin()}
          style={[styles.tableOuter, { width: tableDims.width, height: tableDims.height }]}
          onTouchStart={(e) => handleTouch(e, 'start')}
          onTouchMove={(e) => handleTouch(e, 'move')}
          onTouchEnd={(e) => handleTouch(e, 'end')}
          onTouchCancel={(e) => handleTouch(e, 'end')}
        >
          <Svg pointerEvents="none" width={tableDims.width} height={tableDims.height} viewBox={`0 0 ${TABLE_W} ${TABLE_H}`}>
            <Rect x={0} y={0} width={TABLE_W} height={TABLE_H} rx={44} fill={rinkTheme.tableColors[0]} stroke="#38BDF8" strokeWidth={10} />
            <Line x1={12} y1={TABLE_H / 2} x2={TABLE_W - 12} y2={TABLE_H / 2} stroke="#38BDF8" strokeWidth={5} opacity={0.55} />
            <Circle cx={TABLE_W / 2} cy={TABLE_H / 2} r={140} fill="none" stroke="#38BDF8" strokeWidth={5} opacity={0.5} />
            <Circle cx={TABLE_W / 2} cy={TABLE_H / 2} r={16} fill="#38BDF8" opacity={0.85} />
            {/* Goal mouths */}
            <Rect x={GOAL_LEFT} y={-8} width={GOAL_W} height={32} rx={10} fill={topAccent} opacity={0.85} />
            <Circle cx={TABLE_W / 2} cy={0} r={GOAL_W / 2} fill="none" stroke={topAccent} strokeWidth={4} opacity={0.5} />
            <Rect x={GOAL_LEFT} y={TABLE_H - 24} width={GOAL_W} height={32} rx={10} fill={botAccent} opacity={0.85} />
            <Circle cx={TABLE_W / 2} cy={TABLE_H} r={GOAL_W / 2} fill="none" stroke={botAccent} strokeWidth={4} opacity={0.5} />
          </Svg>

          {/* Top mallet */}
          <View
            pointerEvents="none"
            style={[
              styles.mallet,
              {
                width: MALLET_R * 2 * sx,
                height: MALLET_R * 2 * sy,
                borderRadius: MALLET_R * sx,
                backgroundColor: topCoin.primary,
                borderColor: topCoin.hudBorder,
                transform: [
                  { translateX: (flipTable ? TABLE_W - m1.x : m1.x) * sx - MALLET_R * sx },
                  { translateY: (flipTable ? TABLE_H - m1.y : m1.y) * sy - MALLET_R * sy },
                ],
              },
            ]}
          />

          {/* Bottom mallet */}
          <View
            pointerEvents="none"
            style={[
              styles.mallet,
              {
                width: MALLET_R * 2 * sx,
                height: MALLET_R * 2 * sy,
                borderRadius: MALLET_R * sx,
                backgroundColor: botCoin.primary,
                borderColor: botCoin.hudBorder,
                transform: [
                  { translateX: (flipTable ? TABLE_W - m0.x : m0.x) * sx - MALLET_R * sx },
                  { translateY: (flipTable ? TABLE_H - m0.y : m0.y) * sy - MALLET_R * sy },
                ],
              },
            ]}
          />

          {/* Puck */}
          <View
            pointerEvents="none"
            style={[
              styles.puck,
              {
                width: PUCK_R * 2 * sx,
                height: PUCK_R * 2 * sy,
                borderRadius: PUCK_R * sx,
                backgroundColor: rinkTheme.puckColor,
                transform: [
                  { translateX: puckX - PUCK_R * sx },
                  { translateY: puckY - PUCK_R * sy },
                ],
              },
            ]}
          />

          {state.phase === 'goal' && (
            <View pointerEvents="none" style={styles.goalOverlay}>
              <Text style={styles.goalText}>GOAL!</Text>
            </View>
          )}
        </View>
      </View>

      {/* Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#0F172A', '#1E1B4B']} style={[styles.modalCard, { maxWidth: 348 }]}>
            <Text style={styles.modalTitle}>Air Hockey</Text>
            <MatchPalettePicker
              compact
              gameType="airhockey"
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
                style={[styles.modalBtnPrimary, { backgroundColor: '#0369A1' }]}
              >
                <Text style={styles.modalBtnTxt}>Resync Match</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => setMenuOpen(false)} style={styles.modalBtnPrimary}>
              <Text style={styles.modalBtnTxt}>Resume</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleRematch} style={styles.modalBtnGhost}>
              <Text style={styles.modalBtnTxt}>Restart</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleExit} style={styles.modalBtnGhost}>
              <Text style={styles.modalBtnTxt}>Exit to Lobby</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>

      {/* Game Over Modal */}
      <Modal visible={state.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#0F172A', '#312E81']} style={styles.modalCard}>
            <Ionicons name="trophy" size={50} color="#FACC15" />
            <Text style={styles.eyebrow}>FULL TIME</Text>
            <Text style={styles.modalTitle}>
              {state.winner === 'draw'
                ? "It's a Draw!"
                : `${state.winner === (flipTable ? 1 : 0) ? bottomName : topName} Wins!`}
            </Text>
            <Text style={styles.scoreBig}>
              {botScore} – {topScore}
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

export default function AirHockeyScreen() {
  return (
    <PrivateContentGate sectionLabel="Air Hockey">
      <AirHockeyScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#060916' },
  lobbyContent: { paddingHorizontal: 18, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#7DD3FC', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  heroCard: { borderRadius: 20, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.04)', paddingVertical: 6 },
  sectionLabel: { color: '#FDE047', fontSize: 11, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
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
  chipActive: { borderColor: '#38BDF8', backgroundColor: 'rgba(56,189,248,0.22)' },
  chipText: { color: '#CBD5E1', fontSize: 12, fontWeight: '800' },
  chipTextActive: { color: '#FFFFFF' },
  ctaOuter: { borderRadius: 16, overflow: 'hidden', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)' },
  ctaBtn: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  topBar: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreHud: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(15,23,42,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.35)',
  },
  hudName: { fontSize: 11, fontWeight: '800', maxWidth: 64 },
  hudScore: { fontSize: 22, fontWeight: '900' },
  clockPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.1)' },
  clockText: { color: '#FDE047', fontSize: 12, fontWeight: '900' },
  statusBanner: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(180,83,9,0.7)',
  },
  statusBannerTxt: { color: '#FEF3C7', fontSize: 11, fontWeight: '700' },
  tableOuter: { borderRadius: 22, overflow: 'hidden', position: 'relative' },
  mallet: { position: 'absolute', left: 0, top: 0, borderWidth: 3 },
  puck: {
    position: 'absolute',
    left: 0,
    top: 0,
    backgroundColor: '#FACC15',
    borderWidth: 3,
    borderColor: '#FEF9C3',
  },
  goalOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  goalText: { color: '#FDE047', fontSize: 48, fontWeight: '900', letterSpacing: 4 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.76)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 320, borderRadius: 24, padding: 24, borderWidth: 1.8, borderColor: '#38BDF8', alignItems: 'center', gap: 12 },
  modalTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  scoreBig: { color: '#FDE047', fontSize: 32, fontWeight: '900' },
  modalBtnPrimary: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#0284C7', alignItems: 'center' },
  modalBtnGhost: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center' },
  modalBtnTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
