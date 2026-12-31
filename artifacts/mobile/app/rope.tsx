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
  Easing as REasing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useHighRefreshRateForGame } from '@/modules/adaptive-performance';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
} from 'react-native-svg';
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
  ROPE_BASE_TAP,
  ROPE_DIFFICULTIES,
  ROPE_WIN_THRESHOLD,
  ROPE_WINS_TO_MATCH,
  applyRopeTap,
  createInitialRopeState,
  startNextRopeRound,
  type RopeDifficulty,
  type RopeGameState,
  type RopePlayerIdx,
} from '@/services/rope/ropeEngine';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

/**
 * Static memoized stadium backdrop SVG — NEVER re-renders on rapid taps.
 */
const StadiumBackdrop = React.memo(function StadiumBackdrop({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  const cy = height * 0.58;
  const cx = width / 2;
  const maxTravel = width * 0.28;

  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <SvgLinearGradient id="arenaBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#3B0B24" />
          <Stop offset="48%" stopColor="#0D1428" />
          <Stop offset="100%" stopColor="#082F49" />
        </SvgLinearGradient>
        <SvgLinearGradient id="spotLeft" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#FB7185" stopOpacity="0.28" />
          <Stop offset="100%" stopColor="#FB7185" stopOpacity="0" />
        </SvgLinearGradient>
        <SvgLinearGradient id="spotRight" x1="100%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
          <Stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </SvgLinearGradient>
        <SvgLinearGradient id="turf" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor="#1E293B" />
          <Stop offset="100%" stopColor="#070B14" />
        </SvgLinearGradient>
      </Defs>

      <Rect x={0} y={0} width={width} height={height} rx={26} fill="url(#arenaBg)" />

      {/* Diagonal arena spotlight beams */}
      <Polygon points={`0,0 ${width * 0.48},0 ${cx - 12},${height} 0,${height}`} fill="url(#spotLeft)" />
      <Polygon points={`${width},0 ${width * 0.52},0 ${cx + 12},${height} ${width},${height}`} fill="url(#spotRight)" />

      {/* Danger / Win Zone Tints */}
      <Rect x={0} y={0} width={cx - maxTravel} height={height} fill="rgba(251,113,133,0.09)" />
      <Rect x={cx + maxTravel} y={0} width={width - (cx + maxTravel)} height={height} fill="rgba(56,189,248,0.09)" />

      {/* Stadium floor */}
      <Rect x={10} y={cy + 34} width={width - 20} height={height - (cy + 44)} rx={12} fill="url(#turf)" />
      <Line x1={16} y1={cy + 34} x2={width - 16} y2={cy + 34} stroke="rgba(255,255,255,0.2)" strokeWidth={1.5} />

      {/* Chalk lines */}
      <Line x1={cx - maxTravel} y1={24} x2={cx - maxTravel} y2={height - 16} stroke="#FB7185" strokeWidth={3} strokeDasharray="8 6" opacity={0.9} />
      <Line x1={cx} y1={18} x2={cx} y2={height - 14} stroke="#FDE047" strokeWidth={2.5} opacity={0.85} />
      <Line x1={cx + maxTravel} y1={24} x2={cx + maxTravel} y2={height - 16} stroke="#38BDF8" strokeWidth={3} strokeDasharray="8 6" opacity={0.9} />

      {/* Center chalk circle */}
      <Ellipse cx={cx} cy={cy + 46} rx={36} ry={9} fill="none" stroke="rgba(253,224,71,0.35)" strokeWidth={2} />
    </Svg>
  );
});

/**
 * Memoized tug assembly SVG (athletes + braided golden rope + pennant).
 * Rendered ONCE and moved purely on the GPU via Animated.View translateX!
 */
const TugAssemblySvg = React.memo(function TugAssemblySvg({
  assemblyWidth,
  height,
  leftColor = '#FB7185',
  leftAccent = '#FFE4E6',
  rightColor = '#38BDF8',
  rightAccent = '#E0F2FE',
}: {
  assemblyWidth: number;
  height: number;
  leftColor?: string;
  leftAccent?: string;
  rightColor?: string;
  rightAccent?: string;
}) {
  const cy = height * 0.58;
  const cx = assemblyWidth / 2;
  const athleteOffset = Math.min(118, assemblyWidth * 0.25);
  const leftX = cx - athleteOffset;
  const rightX = cx + athleteOffset;
  const ropeLeft = leftX + 12;
  const ropeRight = rightX - 12;
  const segCount = Math.max(10, Math.round((ropeRight - ropeLeft) / 14));
  const segW = (ropeRight - ropeLeft) / segCount;

  const renderAthlete = (x: number, isLeft: boolean, jersey: string, accent: string, gradId: string) => {
    const face = isLeft ? 1 : -1;
    return (
      <G transform={`translate(${x}, ${cy})`}>
        <Ellipse cx={0} cy={43} rx={30} ry={9} fill="rgba(0,0,0,0.48)" />
        <G transform={`scale(${face}, 1)`}>
          {/* Legs leaning back in tug stance */}
          <Line x1={-6} y1={15} x2={-20} y2={39} stroke="#090D16" strokeWidth={12} strokeLinecap="round" />
          <Line x1={-6} y1={15} x2={-20} y2={39} stroke="#334155" strokeWidth={6.5} strokeLinecap="round" />
          <Line x1={5} y1={15} x2={15} y2={39} stroke="#090D16" strokeWidth={12} strokeLinecap="round" />
          <Line x1={5} y1={15} x2={15} y2={39} stroke="#334155" strokeWidth={6.5} strokeLinecap="round" />
          {/* Sneakers */}
          <Ellipse cx={-18} cy={40} rx={10} ry={5} fill="#FFFFFF" stroke="#090D16" strokeWidth={2} />
          <Ellipse cx={17} cy={40} rx={10} ry={5} fill="#FFFFFF" stroke="#090D16" strokeWidth={2} />
          {/* Torso */}
          <Path
            d="M -15 -16 C -19 1 -10 15 4 17 L 15 10 C 14 -5 9 -19 -6 -23 Z"
            fill={`url(#${gradId})`}
            stroke="#090D16"
            strokeWidth={3.2}
          />
          {/* Jersey stripe */}
          <Line x1={-7} y1={-12} x2={7} y2={6} stroke={accent} strokeWidth={3} strokeLinecap="round" opacity={0.6} />
          {/* Gripping arm */}
          <Line x1={2} y1={-8} x2={18} y2={0} stroke={jersey} strokeWidth={9} strokeLinecap="round" />
          <Circle cx={19} cy={0} r={6} fill="#FDE1C3" stroke="#090D16" strokeWidth={2.2} />
          {/* Head */}
          <Circle cx={-10} cy={-26} r={14.5} fill="#FDE1C3" stroke="#090D16" strokeWidth={3} />
          {/* Hair + headband */}
          <Path d="M -24 -28 C -24 -44 4 -44 4 -28 C -4 -33 -16 -33 -24 -28 Z" fill="#1E293B" />
          <Rect x={-23} y={-32} width={26} height={4.5} rx={2} fill={jersey} />
          {/* Determined eyes */}
          <Circle cx={-4} cy={-24} r={2} fill="#0F172A" />
          <Line x1={-8} y1={-28} x2={-2} y2={-26} stroke="#0F172A" strokeWidth={1.8} strokeLinecap="round" />
        </G>
      </G>
    );
  };

  return (
    <Svg width={assemblyWidth} height={height}>
      <Defs>
        <SvgLinearGradient id="athLeftGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor={leftAccent} />
          <Stop offset="100%" stopColor={leftColor} />
        </SvgLinearGradient>
        <SvgLinearGradient id="athRightGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor={rightAccent} />
          <Stop offset="100%" stopColor={rightColor} />
        </SvgLinearGradient>
      </Defs>

      {/* Rope shadow + body */}
      <Line x1={ropeLeft} y1={cy + 5} x2={ropeRight} y2={cy + 5} stroke="rgba(0,0,0,0.45)" strokeWidth={13} strokeLinecap="round" />
      <Line x1={ropeLeft} y1={cy} x2={ropeRight} y2={cy} stroke="#0F172A" strokeWidth={13} strokeLinecap="round" />
      <Line x1={ropeLeft} y1={cy} x2={ropeRight} y2={cy} stroke="#F59E0B" strokeWidth={8} strokeLinecap="round" />
      {Array.from({ length: segCount }).map((_, i) => {
        const sx = ropeLeft + i * segW;
        return (
          <Line
            key={i}
            x1={sx + 2}
            y1={cy - 4}
            x2={sx + segW - 2}
            y2={cy + 4}
            stroke={i % 2 === 0 ? '#FEF08A' : '#92400E'}
            strokeWidth={2.2}
            opacity={0.82}
          />
        );
      })}

      {/* Center Pennant Knot */}
      <G transform={`translate(${cx}, ${cy})`}>
        <Polygon points="0,0 -13,-28 13,-28" fill="#EF4444" stroke="#FDE047" strokeWidth={2.2} />
        <Polygon points="0,0 -9,20 9,20" fill="#FDE047" stroke="#0F172A" strokeWidth={2} />
        <Circle cx={0} cy={0} r={7.5} fill="#FDE047" stroke="#0F172A" strokeWidth={2.5} />
      </G>

      {renderAthlete(leftX, true, leftColor, leftAccent, 'athLeftGrad')}
      {renderAthlete(rightX, false, rightColor, rightAccent, 'athRightGrad')}
    </Svg>
  );
});

const WinPips = React.memo(function WinPips({
  won,
  total,
  color,
}: {
  won: number;
  total: number;
  color: string;
}) {
  return (
    <View style={styles.pipsRow}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.pip,
            {
              backgroundColor: i < won ? color : 'rgba(255,255,255,0.14)',
              borderColor: i < won ? '#FFFFFF' : 'rgba(255,255,255,0.32)',
            },
          ]}
        />
      ))}
    </View>
  );
});

function RopeScreenContent() {
  useHighRefreshRateForGame();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const privateSpace = useOptionalPrivateSpace();
  const inviteMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const inviteSeat: RopePlayerIdx = params.seat === '1' ? 1 : 0;

  const [mode, setMode] = useState<'online' | 'anup_bot' | 'arya_bot' | 'local'>('anup_bot');
  const [difficulty, setDifficulty] = useState<RopeDifficulty>('pro');
  const [state, setState] = useState<RopeGameState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [roomSeat, setRoomSeat] = useState<RopePlayerIdx>(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [opponentOfflineSec, setOpponentOfflineSec] = useState<number | null>(null);
  const [sfxMuted, setSfxMuted] = useState(() => isGameSfxMuted());
  const [tapBurst, setTapBurst] = useState(0);

  const onlineMatchId = activeRoom?.id ?? inviteMatchId;
  const localSeat: RopePlayerIdx = activeRoom ? roomSeat : inviteSeat;
  const {
    palette: matchPalette,
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette('rope');

  // True 120 FPS UI-thread Reanimated springs for zero-latency rapid tapping!
  const ropeXSV = useSharedValue(0);
  const btnScaleSV = useSharedValue(1);
  const stageBumpSV = useSharedValue(0);

  const ropeAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: ropeXSV.value }],
  }));
  const stageBumpStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: stageBumpSV.value }],
  }));
  const btnScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScaleSV.value }],
  }));

  const recordedRef = useRef(false);
  const stateRef = useRef<RopeGameState | null>(null);
  const mountedRef = useRef(true);
  const lastRemoteSeqRef = useRef(0);
  const lastRoomSyncAtRef = useRef(0);
  const pendingTapDeltaRef = useRef(0);
  const hydratedInviteRef = useRef<string | null>(null);
  const tapTimesRef = useRef<number[]>([]);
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

  const stageW = Math.min(screenW - 22, 420);
  const isLocalSplit = !onlineMatchId && state?.mode === 'local';
  const stageH = isLocalSplit ? Math.min(205, Math.round(screenH * 0.25)) : Math.min(278, Math.round(screenH * 0.34));
  const maxTravelPx = stageW * 0.28;
  const assemblyW = Math.round(stageW * 1.18);

  const myIdx: RopePlayerIdx = onlineMatchId ? localSeat : 0;
  const oppIdx: RopePlayerIdx = myIdx === 0 ? 1 : 0;
  const currentRopePos = state?.ropePos ?? 0;
  const displayRopePos = myIdx === 1 ? -currentRopePos : currentRopePos;

  // Smoothly spring rope & athletes on UI thread at native 120 Hz!
  useEffect(() => {
    const targetPx = -(displayRopePos / ROPE_WIN_THRESHOLD) * maxTravelPx;
    ropeXSV.value = withSpring(targetPx, { damping: 18, stiffness: 320, mass: 0.7 });
  }, [displayRopePos, maxTravelPx, ropeXSV]);

  const triggerPullJuice = useCallback(() => {
    stageBumpSV.value = withSequence(
      withTiming(-4, { duration: 22, easing: REasing.out(REasing.quad) }),
      withSpring(0, { damping: 14, stiffness: 360 }),
    );
    btnScaleSV.value = withSequence(
      withTiming(0.93, { duration: 22 }),
      withSpring(1, { damping: 12, stiffness: 340 }),
    );

    const now = Date.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 1000);
    recent.push(now);
    tapTimesRef.current = recent;
    setTapBurst(recent.length);
  }, [btnScaleSV, stageBumpSV]);

  const persistRopeState = useCallback(
    (next: RopeGameState, force = false) => {
      const liveRoom = activeRoomRef.current;
      if (!liveRoom || !privateSpace?.identity?.vaultId || !privateSpace.identity.deviceId) return;
      const now = Date.now();
      const isPhaseTransition = next.phase !== 'playing';
      if (!force && !isPhaseTransition && now - lastRoomSyncAtRef.current < 420) return;
      lastRoomSyncAtRef.current = now;
      const flushedDelta = pendingTapDeltaRef.current;
      pendingTapDeltaRef.current = 0;
      const winnerIdx = next.phase === 'gameover' ? (next.matchWinner ?? 0) : null;
      void sendGameRoomActionWithRetry({
        vaultId: privateSpace.identity.vaultId,
        deviceId: privateSpace.identity.deviceId,
        roomId: liveRoom.id,
        actionType: 'pull',
        expectedSeq: liveRoom.seq,
        idempotencyKey: makeIdempotencyKey('rope'),
        payload: {
          nextState: attachMatchPalette(next as unknown as Record<string, unknown>, getMatchPalettePrefsSync('rope')),
          tapDelta: !isPhaseTransition && flushedDelta > 0 ? flushedDelta : undefined,
          finished: next.phase === 'gameover',
          winnerSeat: winnerIdx,
          winnerLabel: winnerIdx !== null ? next.players[winnerIdx]?.name : undefined,
        },
      })
        .then((res) => {
          if (!mountedRef.current) return;
          if (res.room.seq > lastRemoteSeqRef.current) {
            lastRemoteSeqRef.current = res.room.seq;
          }
          activeRoomRef.current = res.room;
          setActiveRoom(res.room);
        })
        .catch(() => {
          if (flushedDelta > 0) pendingTapDeltaRef.current += flushedDelta;
        });
    },
    [privateSpace?.identity?.deviceId, privateSpace?.identity?.vaultId],
  );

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
      if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'rope' });
      const remoteRope = res.room.state_json as unknown as RopeGameState | undefined;
      if (remoteRope && Array.isArray(remoteRope.players)) {
        lastRemoteSeqRef.current = res.room.seq;
        setState(remoteRope);
      }
    } catch {
      if (mountedRef.current) setReconnecting(true);
    }
  }, [privateSpace?.identity]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, 'rope');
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
          if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: res.room.id, gameType: 'rope' });
          const remoteRope = res.room.state_json as unknown as RopeGameState | undefined;
          const curRound = stateRef.current?.round ?? 1;
          if (
            res.room.seq > lastRemoteSeqRef.current &&
            remoteRope &&
            Array.isArray(remoteRope.players) &&
            (res.room.status === 'finished' ||
              remoteRope.phase === 'gameover' ||
              remoteRope.round > curRound ||
              !stateRef.current ||
              stateRef.current.phase !== 'playing')
          ) {
            lastRemoteSeqRef.current = res.room.seq;
            setState(remoteRope);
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
    setMode('online');
    recordedRef.current = false;
    lastRemoteSeqRef.current = room.seq;
    const roomPal = extractRoomMatchPalette(room);
    if (roomPal) applyRoomPaletteIfNewer(roomPal, { roomId: room.id, gameType: 'rope' });
    const rs = room.state_json as unknown as RopeGameState;
    if (rs && Array.isArray(rs.players) && rs.players.length === 2) {
      setState(rs);
    } else {
      const fresh = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
      fresh.players[0].name = room.host_name || 'Anup';
      fresh.players[1].name = room.guest_name || 'Arya';
      setState(fresh);
    }
  }, []);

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
          if (!mountedRef.current) return;
          handleEnterRoom(res.room, res.seat);
        })
        .catch(() => {
          if (!mountedRef.current) return;
          recordedRef.current = false;
          setMode('online');
          const initial = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
          initial.players[0].name = 'Anup';
          initial.players[1].name = 'Arya';
          setState(initial);
        });
      return;
    }
    recordedRef.current = false;
    setMode('online');
    const initial = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
    initial.players[0].name = 'Anup';
    initial.players[1].name = 'Arya';
    setState(initial);
  }, [activeRoom, arcade, handleEnterRoom, inviteMatchId, inviteSeat, privateSpace?.identity]);

  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('rope', (mid, ev) => {
      if (mid !== onlineMatchId) return;
      const type = ev.type;
      const seat: RopePlayerIdx = ev.seat === 1 ? 1 : 0;
      if (type === 'tap') {
        setState((prev) => (prev ? applyRopeTap(prev, seat) : prev));
      } else if (type === 'next_round') {
        tapTimesRef.current = [];
        setTapBurst(0);
        setState((prev) => (prev ? startNextRopeRound(prev) : prev));
      } else if (type === 'rematch') {
        recordedRef.current = false;
        tapTimesRef.current = [];
        setTapBurst(0);
        const fresh = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
        fresh.players[0].name = activeRoom?.host_name || 'Anup';
        fresh.players[1].name = activeRoom?.guest_name || 'Arya';
        setState(fresh);
      }
    });
  }, [activeRoom?.guest_name, activeRoom?.host_name, arcade, onlineMatchId]);

  useEffect(() => {
    if (!state || state.phase !== 'playing' || state.mode !== 'bot') return;
    const cfg = ROPE_DIFFICULTIES.find((d) => d.id === difficulty) ?? ROPE_DIFFICULTIES[1];
    let cancelled = false;
    let nextTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNext = (delayMs: number) => {
      nextTimer = setTimeout(() => {
        if (cancelled) return;
        const cur = stateRef.current;
        if (!cur || cur.phase !== 'playing') return;
        // Bot uses exact same ROPE_BASE_TAP strength as human players — fair rhythm only!
        setState((prev) => (prev ? applyRopeTap(prev, 1, cfg.tapPower) : prev));
        const jitter = (Math.random() * 2 - 1) * cfg.jitterMs;
        scheduleNext(Math.max(120, Math.round(cfg.tapMs + jitter)));
      }, delayMs);
    };

    scheduleNext(320);
    return () => {
      cancelled = true;
      if (nextTimer) clearTimeout(nextTimer);
    };
  }, [difficulty, state?.mode, state?.phase, state?.round]);

  useEffect(() => {
    if (!state) return;
    if (state.phase === 'round_over') {
      playGameSfx('victory', 0.55, 100);
    } else if (state.phase === 'gameover' && !recordedRef.current) {
      recordedRef.current = true;
      playGameSfx('victory', 0.9, 60);
      if (onlineMatchId) {
        const winName = (state.players[state.matchWinner ?? 0]?.name ?? '').toLowerCase();
        const key = winName.includes('arya') ? 'arya' : 'anup';
        void recordArcadeMatchWin('rope', key);
      }
    }
  }, [onlineMatchId, state]);

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    void setGameSfxMuted(next);
    if (!next) playGameSfx('ui_tap', 0.45, 30);
  };

  const handleStart = () => {
    recordedRef.current = false;
    tapTimesRef.current = [];
    setTapBurst(0);
    setMenuOpen(false);
    playGameSfx('ui_tap', 0.5, 40);
    if (onlineMatchId) {
      const fresh = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
      fresh.players[0].name = activeRoom?.host_name || 'Anup';
      fresh.players[1].name = activeRoom?.guest_name || 'Arya';
      stateRef.current = fresh;
      setState(fresh);
      arcade.broadcastGameState('rope', onlineMatchId, { type: 'rematch' });
      persistRopeState(fresh, true);
      return;
    }
    const isBot = mode === 'anup_bot' || mode === 'arya_bot';
    const next = createInitialRopeState(isBot ? 'bot' : 'local', difficulty, ROPE_WINS_TO_MATCH);
    if (mode === 'arya_bot') next.players[0].name = 'Arya';
    stateRef.current = next;
    setState(next);
  };

  const handlePull = useCallback(
    (p: RopePlayerIdx) => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing') return;
      triggerPullJuice();
      playGameSfx('ui_tap', 0.25, 95);
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
      const next = applyRopeTap(cur, p);
      stateRef.current = next;
      setState(next);
      if (onlineMatchId) {
        pendingTapDeltaRef.current += ROPE_BASE_TAP;
        arcade.broadcastGameState('rope', onlineMatchId, { type: 'tap', seat: p });
        const phaseEnded = next.phase === 'round_over' || next.phase === 'gameover';
        persistRopeState(next, phaseEnded);
      }
    },
    [arcade, onlineMatchId, persistRopeState, triggerPullJuice],
  );

  const initialRoomState = useMemo(() => {
    const init = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
    init.players[0].name = privateSpace?.myDisplayName?.trim() || 'Anup';
    init.players[1].name = privateSpace?.pairIdentity?.pairedPermanentName || 'Arya';
    return init as unknown as Record<string, unknown>;
  }, [privateSpace?.myDisplayName, privateSpace?.pairIdentity?.pairedPermanentName]);

  // =========================================================================
  // REDESIGNED LOBBY
  // =========================================================================
  if (!state) {
    return (
      <View style={styles.root}>
        <LinearGradient colors={['#2A081E', '#0F172A', '#06283D']} style={StyleSheet.absoluteFill} />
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
              <Text style={styles.eyebrow}>CHAMPIONSHIP · FIRST TO 3</Text>
              <Text style={styles.title}>Pull the Rope</Text>
            </View>
            <TouchableOpacity onPress={toggleMute} style={styles.iconBtn} accessibilityLabel="Toggle sound">
              <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={19} color="#FDE047" />
            </TouchableOpacity>
          </View>

          <GameInviteStatusBar />

          {/* Live Stadium Hero Preview */}
          <View style={styles.heroCard}>
            <StadiumBackdrop width={Math.min(screenW - 36, 390)} height={148} />
            <View style={styles.heroAssembly}>
              <TugAssemblySvg
                assemblyWidth={Math.round(Math.min(screenW - 36, 390) * 1.1)}
                height={148}
                leftColor={matchPalette.p1Color.primary}
                leftAccent={matchPalette.p1Color.highlight}
                rightColor={matchPalette.p2Color.primary}
                rightAccent={matchPalette.p2Color.highlight}
              />
            </View>
            <View style={styles.heroCaptionBar}>
              <Text style={styles.heroTag}>⚡ 60FPS TAP ARENA</Text>
              <Text style={styles.heroTagGold}>FIRST TO 3 PULLS</Text>
            </View>
          </View>

          <Text style={styles.sectionLabel}>Battle Mode</Text>
          <View style={styles.modesGrid}>
            {(
              [
                { id: 'online', title: 'Online 1v1', sub: 'Room Code / Live', icon: 'globe', color: '#4ADE80' },
                { id: 'anup_bot', title: 'Anup vs Bot', sub: 'Solo Challenge', icon: 'hardware-chip', color: '#38BDF8' },
                { id: 'arya_bot', title: 'Arya vs Bot', sub: 'Solo Challenge', icon: 'sparkles', color: '#FB7185' },
                { id: 'local', title: 'Same Phone', sub: 'Split-Screen Duel', icon: 'people', color: '#FACC15' },
              ] as const
            ).map((m) => {
              const selected = mode === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => {
                    playGameSfx('ui_tap', 0.4, 30);
                    setMode(m.id);
                  }}
                  activeOpacity={0.85}
                  style={[
                    styles.modeCard,
                    selected && { borderColor: m.color, backgroundColor: `${m.color}22` },
                  ]}
                >
                  <View style={[styles.modeIconRing, { backgroundColor: `${m.color}22` }]}>
                    <Ionicons name={m.icon} size={20} color={m.color} />
                  </View>
                  <Text style={styles.modeTitle}>{m.title}</Text>
                  <Text style={styles.modeSub}>{m.sub}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {(mode === 'anup_bot' || mode === 'arya_bot') && (
            <>
              <Text style={styles.sectionLabel}>Bot Difficulty</Text>
              <View style={styles.row4}>
                {ROPE_DIFFICULTIES.map((d) => {
                  const selected = difficulty === d.id;
                  return (
                    <TouchableOpacity
                      key={d.id}
                      onPress={() => setDifficulty(d.id)}
                      activeOpacity={0.85}
                      style={[
                        styles.diffCard,
                        { borderColor: selected ? d.accent : 'rgba(255,255,255,0.16)' },
                        selected && { backgroundColor: `${d.accent}28` },
                      ]}
                    >
                      <Text style={[styles.diffLabel, selected && { color: d.accent }]}>{d.label}</Text>
                      <Text style={styles.diffSpeed}>{(1000 / d.tapMs).toFixed(1)}/s</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          {mode === 'online' ? (
            <View style={{ gap: 10, marginTop: 6 }}>
              <TouchableOpacity
                onPress={() => setRoomModalOpen(true)}
                activeOpacity={0.86}
                style={[styles.ctaOuter, { borderColor: '#FDA4AF' }]}
              >
                <LinearGradient colors={['#FB7185', '#E11D48']} style={styles.ctaBtn}>
                  <Ionicons name="key" size={18} color="#FFFFFF" />
                  <Text style={styles.ctaTxt}>Private Room Code</Text>
                </LinearGradient>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void arcade.sendGameInvite('rope', 'first3', 'Pull the Rope · First to 3')}
                activeOpacity={0.86}
                style={[styles.ctaOuter, { borderColor: '#86EFAC' }]}
              >
                <LinearGradient colors={['#4ADE80', '#16A34A']} style={styles.ctaBtn}>
                  <Ionicons name="paper-plane" size={18} color="#052E16" />
                  <Text style={[styles.ctaTxt, { color: '#052E16' }]}>Invite Partner Live</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={handleStart} activeOpacity={0.86} style={styles.ctaOuter}>
              <LinearGradient colors={['#FB7185', '#E11D48', '#BE123C']} style={styles.ctaBtn}>
                <Ionicons name="flash" size={20} color="#FEF08A" />
                <Text style={styles.ctaTxt}>Start Tug-of-War</Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
        </ScrollView>

        <GameRoomModal
          visible={roomModalOpen}
          gameType="rope"
          mode="first3"
          gameLabel="Pull the Rope"
          initialState={initialRoomState}
          onClose={() => setRoomModalOpen(false)}
          onEnterMatch={handleEnterRoom}
        />
      </View>
    );
  }

  // =========================================================================
  // ACTIVE CHAMPIONSHIP ARENA (GPU-SMOOTH, ZERO SVG REBUILDS PER TAP)
  // =========================================================================
  const myP = state.players[myIdx];
  const oppP = state.players[oppIdx];
  const myCoin = myIdx === 0 ? matchPalette.p1Color : matchPalette.p2Color;
  const oppCoin = oppIdx === 0 ? matchPalette.p1Color : matchPalette.p2Color;
  const myAccent = getReadablePaletteAccent(myCoin, 'dark');
  const oppAccent = getReadablePaletteAccent(oppCoin, 'dark');
  const advPct = Math.round(((displayRopePos + ROPE_WIN_THRESHOLD) / (ROPE_WIN_THRESHOLD * 2)) * 100);
  const clampedAdv = Math.max(4, Math.min(96, advPct));
  const momentumLabel = tapBurst >= 9 ? 'ON FIRE!' : tapBurst >= 6 ? 'FAST!' : tapBurst >= 3 ? 'PULLING' : 'TAP FAST!';
  const momentumColor = tapBurst >= 9 ? '#FDE047' : tapBurst >= 6 ? '#FB7185' : '#CBD5E1';

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#24071A', '#0D1428', '#06263A']} style={StyleSheet.absoluteFill} />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 10) + 4, paddingBottom: Math.max(insets.bottom, 14) + 10 },
        ]}
      >
        {/* Top Navigation Pill Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={styles.iconBtn}>
            <Ionicons name="menu" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.roundPill}>
            <Text style={styles.roundPillTxt}>
              {activeRoom
                ? reconnecting
                  ? 'RECONNECTING…'
                  : `ROOM ${activeRoom.room_code} · R${state.round}`
                : `ROUND ${state.round} · FIRST TO ${state.winsRequired}`}
            </Text>
          </View>
          <TouchableOpacity onPress={toggleMute} style={styles.iconBtn}>
            <Ionicons name={sfxMuted ? 'volume-mute' : 'volume-high'} size={18} color="#FDE047" />
          </TouchableOpacity>
        </View>

        {activeRoom && opponentOfflineSec !== null && opponentOfflineSec >= 12 && (
          <View style={styles.offlineBanner}>
            <Ionicons name="cloud-offline" size={14} color="#FDE68A" />
            <Text style={styles.offlineBannerTxt}>
              Partner reconnecting… ({opponentOfflineSec}s)
            </Text>
          </View>
        )}

        {/* Score Cards + Tug Tension Bar */}
        <View style={{ width: '100%', gap: 8 }}>
          <View style={styles.scoreRow}>
            <View style={[styles.scoreCard, { borderColor: myAccent }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: myCoin.primary, borderWidth: 1, borderColor: myCoin.hudBorder }} />
                <Text style={styles.scoreName} numberOfLines={1}>{myP.name}</Text>
              </View>
              <View style={styles.scoreBottom}>
                <Text style={[styles.scoreBig, { color: myAccent }]}>{myP.roundsWon}</Text>
                <WinPips won={myP.roundsWon} total={state.winsRequired} color={myAccent} />
              </View>
            </View>

            <View style={styles.vsBadge}>
              <Text style={styles.vsTxt}>VS</Text>
            </View>

            <View style={[styles.scoreCard, { borderColor: oppAccent, alignItems: 'flex-end' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text style={styles.scoreName} numberOfLines={1}>{oppP.name}</Text>
                <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: oppCoin.primary, borderWidth: 1, borderColor: oppCoin.hudBorder }} />
              </View>
              <View style={styles.scoreBottom}>
                <WinPips won={oppP.roundsWon} total={state.winsRequired} color={oppAccent} />
                <Text style={[styles.scoreBig, { color: oppAccent }]}>{oppP.roundsWon}</Text>
              </View>
            </View>
          </View>

          {/* Dynamic Advantage Tension Meter */}
          <View style={styles.tensionTrack}>
            <View style={[styles.tensionLeftFill, { width: `${clampedAdv}%`, backgroundColor: myAccent }]} />
            <View style={styles.tensionCenterTick} />
          </View>
        </View>

        {/* Top Opponent Button (Same Phone Split-Screen Only) */}
        {isLocalSplit && (
          <Pressable
            disabled={state.phase !== 'playing'}
            onPressIn={() => handlePull(oppIdx)}
            style={({ pressed }) => [
              styles.pullBtnOuter,
              { width: '100%', borderColor: oppCoin.hudBorder, transform: [{ rotate: '180deg' }, { scale: pressed ? 0.95 : 1 }] },
            ]}
          >
            <LinearGradient colors={[oppAccent, oppCoin.rim, '#0C4A6E']} style={styles.pullBtnSplit}>
              <Ionicons name="hand-left" size={20} color="#E0F2FE" />
              <Text style={styles.pullBtnTxt}>PULL!</Text>
            </LinearGradient>
          </Pressable>
        )}

        {/* GPU-Accelerated Stadium Stage */}
        <Animated.View
          style={[
            styles.stageFrame,
            { width: stageW, height: stageH },
            stageBumpStyle,
          ]}
        >
          <StadiumBackdrop width={stageW} height={stageH} />

          {/* Moving Rope + Athletes Layer (120 FPS UI-thread translateX) */}
          <Animated.View
            style={[
              styles.assemblyLayer,
              {
                width: assemblyW,
                left: (stageW - assemblyW) / 2,
              },
              ropeAnimStyle,
            ]}
          >
            <TugAssemblySvg
              assemblyWidth={assemblyW}
              height={stageH}
              leftColor={matchPalette.p1Color.primary}
              leftAccent={matchPalette.p1Color.highlight}
              rightColor={matchPalette.p2Color.primary}
              rightAccent={matchPalette.p2Color.highlight}
            />
          </Animated.View>

          {/* Corner Zone Labels */}
          <View pointerEvents="none" style={styles.stageBadgeRow}>
            <Text style={styles.winZoneLeft}>WIN</Text>
            <View style={styles.momentumPill}>
              <Text style={[styles.momentumTxt, { color: momentumColor }]}>
                {momentumLabel} {tapBurst > 0 ? `· ${tapBurst}/s` : ''}
              </Text>
            </View>
            <Text style={styles.winZoneRight}>WIN</Text>
          </View>
        </Animated.View>

        {/* Bottom Primary Instant-Tap Pull Button (fires onPressIn for zero latency!) */}
        <Animated.View style={[{ width: '100%' }, btnScaleStyle]}>
          <Pressable
            disabled={state.phase !== 'playing'}
            onPressIn={() => handlePull(myIdx)}
            style={[
              styles.pullBtnOuter,
              {
                width: '100%',
                borderColor: myIdx === 0 ? matchPalette.p1Color.highlight : matchPalette.p2Color.highlight,
                opacity: state.phase === 'playing' ? 1 : 0.5,
              },
            ]}
          >
            <LinearGradient
              colors={
                tapBurst >= 8
                  ? ['#FDE047', '#F97316', '#E11D48']
                  : myIdx === 0
                    ? [matchPalette.p1Color.highlight, matchPalette.p1Color.primary, matchPalette.p1Color.rim]
                    : [matchPalette.p2Color.highlight, matchPalette.p2Color.primary, matchPalette.p2Color.rim]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={isLocalSplit ? styles.pullBtnSplit : styles.pullBtnLarge}
            >
              <Ionicons name={tapBurst >= 8 ? 'flame' : 'hand-left'} size={24} color="#FFFFFF" />
              <View style={{ alignItems: 'center' }}>
                <Text style={styles.pullBtnTxt}>TAP TO PULL</Text>
                {!isLocalSplit && <Text style={styles.pullBtnSub}>Rapid tap for max power!</Text>}
              </View>
            </LinearGradient>
          </Pressable>
        </Animated.View>
      </View>

      {/* Round Over Modal */}
      <Modal visible={state.phase === 'round_over'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#1E293B', '#0B1120']} style={styles.modalCard}>
            <Text style={{ fontSize: 44 }}>🎉</Text>
            <Text style={styles.eyebrow}>ROUND {state.round} COMPLETE</Text>
            <Text style={styles.modalTitle}>{state.players[state.roundWinner ?? 0].name} Won!</Text>
            <Text style={styles.modalScore}>
              <Text style={{ color: myIdx === 0 ? matchPalette.p1Color.highlight : matchPalette.p2Color.highlight }}>{myP.roundsWon}</Text>
              {'  –  '}
              <Text style={{ color: myIdx === 0 ? matchPalette.p2Color.highlight : matchPalette.p1Color.highlight }}>{oppP.roundsWon}</Text>
            </Text>
            <TouchableOpacity
              onPress={() => {
                const cur = stateRef.current;
                if (!cur) return;
                tapTimesRef.current = [];
                setTapBurst(0);
                const next = startNextRopeRound(cur);
                stateRef.current = next;
                setState(next);
                if (onlineMatchId) {
                  arcade.broadcastGameState('rope', onlineMatchId, { type: 'next_round' });
                  persistRopeState(next, true);
                }
              }}
              style={styles.modalBtnPrimary}
            >
              <Text style={styles.modalBtnTxt}>Next Round</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>

      {/* Match Over Modal */}
      <Modal visible={state.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#1E293B', '#2A0E36']} style={styles.modalCard}>
            <Text style={{ fontSize: 48 }}>🏆</Text>
            <Text style={styles.eyebrow}>CHAMPION · FIRST TO {state.winsRequired}</Text>
            <Text style={styles.modalTitle}>{state.players[state.matchWinner ?? 0].name} Wins!</Text>
            <Text style={styles.modalScore}>
              <Text style={{ color: myIdx === 0 ? matchPalette.p1Color.highlight : matchPalette.p2Color.highlight }}>{myP.roundsWon}</Text>
              {'  –  '}
              <Text style={{ color: myIdx === 0 ? matchPalette.p2Color.highlight : matchPalette.p1Color.highlight }}>{oppP.roundsWon}</Text>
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
              <TouchableOpacity onPress={handleStart} style={[styles.modalBtnPrimary, { flex: 1.2 }]}>
                <Text style={styles.modalBtnTxt}>Rematch</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </Modal>

      {/* Menu Modal */}
      <Modal visible={menuOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#1E293B', '#0B1120']} style={[styles.modalCard, { maxWidth: 348 }]}>
            <Text style={styles.modalTitle}>Pull the Rope</Text>
            <MatchPalettePicker
              compact
              gameType="rope"
              paletteId={matchPaletteId}
              swapped={matchPaletteSwapped}
              p1Label={myP.name}
              p2Label={oppP.name}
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
            <TouchableOpacity onPress={handleStart} style={styles.modalBtnGhost}>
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

export default function RopeScreen() {
  return (
    <PrivateContentGate sectionLabel="Pull the Rope">
      <RopeScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0D1428' },
  lobbyContent: { paddingHorizontal: 18, gap: 13 },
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
  eyebrow: { color: '#FDE047', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  heroCard: {
    height: 148,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(253,224,71,0.34)',
    position: 'relative',
  },
  heroAssembly: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '-5%',
    right: '-5%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCaptionBar: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  heroTag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.52)',
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  heroTagGold: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(253,224,71,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.45)',
    color: '#FDE047',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  sectionLabel: { color: '#FDE047', fontSize: 11, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase', marginTop: 2 },
  modesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  modeCard: {
    width: '48.2%',
    padding: 13,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.6,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    gap: 5,
  },
  modeIconRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  modeSub: { color: '#CBD5E1', fontSize: 10.5 },
  row4: { flexDirection: 'row', gap: 7 },
  diffCard: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.8,
    alignItems: 'center',
    gap: 2,
  },
  diffLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  diffSpeed: { color: '#94A3B8', fontSize: 9.5, fontWeight: '700' },
  ctaOuter: { borderRadius: 18, overflow: 'hidden', borderWidth: 1.8, borderColor: '#FFFFFF' },
  ctaBtn: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaTxt: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', letterSpacing: 0.4 },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 11 },
  topBar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roundPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.48)',
  },
  roundPillTxt: { color: '#FEF08A', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(120, 53, 15, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.4)',
  },
  offlineBannerTxt: { color: '#FEF3C7', fontSize: 11, fontWeight: '700' },
  scoreRow: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreCard: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.78)',
    borderRadius: 16,
    borderWidth: 1.8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 1,
  },
  scoreName: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  scoreBottom: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  scoreBig: { fontSize: 28, fontWeight: '900', lineHeight: 32 },
  pipsRow: { flexDirection: 'row', gap: 5 },
  pip: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
  vsBadge: { paddingHorizontal: 2 },
  vsTxt: { color: '#FDE047', fontSize: 12, fontWeight: '900' },
  tensionTrack: {
    width: '100%',
    height: 10,
    borderRadius: 5,
    backgroundColor: '#0284C7',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    position: 'relative',
  },
  tensionLeftFill: {
    height: '100%',
    backgroundColor: '#FB7185',
  },
  tensionCenterTick: {
    position: 'absolute',
    left: '50%',
    marginLeft: -1,
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#FDE047',
  },
  stageFrame: {
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1.6,
    borderColor: 'rgba(255,255,255,0.22)',
    position: 'relative',
    backgroundColor: '#0D1428',
  },
  assemblyLayer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  stageBadgeRow: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  winZoneLeft: { color: '#FDA4AF', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  winZoneRight: { color: '#7DD3FC', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  momentumPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.48)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  momentumTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  pullBtnOuter: { borderRadius: 22, overflow: 'hidden', borderWidth: 2.5 },
  pullBtnLarge: { height: 78, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  pullBtnSplit: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  pullBtnTxt: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: 1.1 },
  pullBtnSub: { color: 'rgba(255,255,255,0.82)', fontSize: 10.5, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 320, borderRadius: 26, padding: 24, borderWidth: 2, borderColor: '#FDE047', alignItems: 'center', gap: 10 },
  modalTitle: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  modalScore: { color: '#FFFFFF', fontSize: 30, fontWeight: '900' },
  modalBtnPrimary: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#E11D48', alignItems: 'center' },
  modalBtnGhost: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center' },
  modalBtnTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
