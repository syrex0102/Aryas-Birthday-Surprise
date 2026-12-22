import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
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
import { GameInviteStatusBar } from '@/components/games/GameInviteStatusBar';
import { recordArcadeMatchWin } from '@/services/games/gameStatsStore';
import {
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
 * Clean Championship Horizontal Stadium Tug-of-War Stage SVG (no power cards!)
 */
const StadiumRopeStage = React.memo(function StadiumRopeStage({
  width,
  height,
  ropePos,
}: {
  width: number;
  height: number;
  ropePos: number;
}) {
  const cy = height * 0.56;
  const cx = width / 2;
  const maxTravel = width * 0.27;
  const knotX = cx - (ropePos / ROPE_WIN_THRESHOLD) * maxTravel;
  const leftAthleteX = Math.max(46, knotX - width * 0.23);
  const rightAthleteX = Math.min(width - 46, knotX + width * 0.23);

  const ropeLeft = leftAthleteX + 14;
  const ropeRight = rightAthleteX - 14;
  const segCount = Math.max(10, Math.round((ropeRight - ropeLeft) / 16));
  const segW = (ropeRight - ropeLeft) / segCount;

  const renderAthlete = (x: number, isLeft: boolean, jersey: string, straining: boolean) => {
    const face = isLeft ? 1 : -1;
    const gradId = isLeft ? 'athRose' : 'athCyan';
    return (
      <G transform={`translate(${x}, ${cy})`}>
        <Ellipse cx={0} cy={40} rx={30} ry={9} fill="rgba(0,0,0,0.44)" />
        {straining && (
          <G transform={`translate(${-face * 20}, -40)`}>
            <Path d="M0 0 C-5 -10 5 -10 0 0 Z" fill="#38BDF8" />
            <Path d="M10 6 C6 -2 14 -2 10 6 Z" fill="#BAE6FD" />
          </G>
        )}
        <G transform={`scale(${face}, 1)`}>
          <Line x1={-6} y1={14} x2={-18} y2={37} stroke="#0F172A" strokeWidth={11} strokeLinecap="round" />
          <Line x1={-6} y1={14} x2={-18} y2={37} stroke="#334155" strokeWidth={6} strokeLinecap="round" />
          <Line x1={4} y1={14} x2={13} y2={37} stroke="#0F172A" strokeWidth={11} strokeLinecap="round" />
          <Line x1={4} y1={14} x2={13} y2={37} stroke="#334155" strokeWidth={6} strokeLinecap="round" />
          <Ellipse cx={-16} cy={38} rx={9.5} ry={4.8} fill="#FFFFFF" stroke="#0F172A" strokeWidth={2} />
          <Ellipse cx={15} cy={38} rx={9.5} ry={4.8} fill="#FFFFFF" stroke="#0F172A" strokeWidth={2} />
          <Path
            d="M -14 -16 C -18 0 -10 14 4 16 L 14 10 C 14 -4 8 -18 -6 -22 Z"
            fill={`url(#${gradId})`}
            stroke="#0F172A"
            strokeWidth={3.5}
          />
          <Line x1={2} y1={-8} x2={18} y2={0} stroke={jersey} strokeWidth={8.5} strokeLinecap="round" />
          <Circle cx={19} cy={0} r={5.8} fill="#FDE1C3" stroke="#0F172A" strokeWidth={2.2} />
          <Circle cx={-10} cy={-26} r={14.5} fill="#FDE1C3" stroke="#0F172A" strokeWidth={3} />
          <Path d="M -24 -28 C -24 -44 4 -44 4 -28 C -4 -33 -16 -33 -24 -28 Z" fill="#1E293B" />
          <Rect x={-23} y={-32} width={26} height={4.5} rx={2} fill={jersey} />
          <Circle cx={-4} cy={-24} r={2} fill="#0F172A" />
        </G>
      </G>
    );
  };

  return (
    <Svg width={width} height={height}>
      <Defs>
        <SvgLinearGradient id="stBg" x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0%" stopColor="#881337" stopOpacity="0.52" />
          <Stop offset="50%" stopColor="#0F172A" stopOpacity="0.76" />
          <Stop offset="100%" stopColor="#075985" stopOpacity="0.52" />
        </SvgLinearGradient>
        <SvgLinearGradient id="stFloor" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor="#1E293B" />
          <Stop offset="100%" stopColor="#090D16" />
        </SvgLinearGradient>
        <SvgLinearGradient id="athRose" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#FB7185" />
          <Stop offset="100%" stopColor="#BE123C" />
        </SvgLinearGradient>
        <SvgLinearGradient id="athCyan" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#38BDF8" />
          <Stop offset="100%" stopColor="#0369A1" />
        </SvgLinearGradient>
      </Defs>

      <Rect x={2} y={2} width={width - 4} height={height - 4} rx={26} fill="url(#stBg)" stroke="rgba(255,255,255,0.22)" strokeWidth={2} />
      <Rect x={14} y={cy + 30} width={width - 28} height={height - (cy + 42)} rx={10} fill="url(#stFloor)" />

      {/* Goal lines */}
      <Line x1={cx - maxTravel} y1={28} x2={cx - maxTravel} y2={height - 20} stroke="#FB7185" strokeWidth={3} strokeDasharray="8 6" />
      <Line x1={cx} y1={20} x2={cx} y2={height - 18} stroke="#FACC15" strokeWidth={3} opacity={0.85} />
      <Line x1={cx + maxTravel} y1={28} x2={cx + maxTravel} y2={height - 20} stroke="#38BDF8" strokeWidth={3} strokeDasharray="8 6" />

      {/* Top tug advantage meter */}
      <Rect x={cx - maxTravel} y={24} width={maxTravel * 2} height={9} rx={4.5} fill="rgba(255,255,255,0.12)" />
      {ropePos > 0 ? (
        <Rect x={knotX} y={24} width={cx - knotX} height={9} rx={4.5} fill="#FB7185" />
      ) : (
        <Rect x={cx} y={24} width={knotX - cx} height={9} rx={4.5} fill="#38BDF8" />
      )}

      {/* Braided Golden Hemp Rope */}
      <Line x1={ropeLeft} y1={cy + 4} x2={ropeRight} y2={cy + 4} stroke="rgba(0,0,0,0.45)" strokeWidth={13} strokeLinecap="round" />
      <Line x1={ropeLeft} y1={cy} x2={ropeRight} y2={cy} stroke="#0F172A" strokeWidth={13} strokeLinecap="round" />
      <Line x1={ropeLeft} y1={cy} x2={ropeRight} y2={cy} stroke="#F59E0B" strokeWidth={8} strokeLinecap="round" />
      {Array.from({ length: segCount }).map((_, i) => {
        const sx = ropeLeft + i * segW;
        return (
          <Line
            key={`tw-${i}`}
            x1={sx + 2}
            y1={cy - 4}
            x2={sx + segW - 2}
            y2={cy + 4}
            stroke={i % 2 === 0 ? '#FEF08A' : '#92400E'}
            strokeWidth={2.2}
            opacity={0.78}
          />
        );
      })}

      {/* Center Pennant Knot */}
      <G transform={`translate(${knotX}, ${cy})`}>
        <Polygon points="0,0 -12,-26 12,-26" fill="#EF4444" stroke="#FDE047" strokeWidth={2} />
        <Polygon points="0,0 -10,21 10,21" fill="#FACC15" stroke="#0F172A" strokeWidth={2} />
        <Circle cx={0} cy={0} r={7.5} fill="#FACC15" stroke="#0F172A" strokeWidth={2.5} />
      </G>

      {renderAthlete(leftAthleteX, true, '#FB7185', ropePos < -12)}
      {renderAthlete(rightAthleteX, false, '#38BDF8', ropePos > 12)}
    </Svg>
  );
});

function WinPips({ won, total, color }: { won: number; total: number; color: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 5 }}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={{
            width: 11,
            height: 11,
            borderRadius: 5.5,
            backgroundColor: i < won ? color : 'rgba(255,255,255,0.16)',
            borderWidth: 1.5,
            borderColor: i < won ? '#FFFFFF' : 'rgba(255,255,255,0.32)',
          }}
        />
      ))}
    </View>
  );
}

export default function RopeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ matchId?: string; mode?: string; seat?: string }>();
  const arcade = useCarrom();
  const onlineMatchId = typeof params.matchId === 'string' && params.matchId ? params.matchId : null;
  const localSeat: RopePlayerIdx = params.seat === '1' ? 1 : 0;

  const [mode, setMode] = useState<'online' | 'anup_bot' | 'arya_bot' | 'local'>('anup_bot');
  const [difficulty, setDifficulty] = useState<RopeDifficulty>('pro');
  const [state, setState] = useState<RopeGameState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const recordedRef = useRef(false);
  const stateRef = useRef<RopeGameState | null>(null);
  stateRef.current = state;

  const triggerPullBump = useCallback(() => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -3, duration: 25, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 35, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  useEffect(() => {
    if (!onlineMatchId) return;
    recordedRef.current = false;
    setMode('online');
    const initial = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
    initial.players[0].name = 'Anup';
    initial.players[1].name = 'Arya';
    setState(initial);
  }, [onlineMatchId]);

  useEffect(() => {
    if (!onlineMatchId) return;
    return arcade.registerGameStateListener('rope', (mid, ev) => {
      if (mid !== onlineMatchId) return;
      const type = ev.type;
      const seat: RopePlayerIdx = ev.seat === 1 ? 1 : 0;
      if (type === 'tap') {
        setState((prev) => (prev ? applyRopeTap(prev, seat) : prev));
      } else if (type === 'next_round') {
        setState((prev) => (prev ? startNextRopeRound(prev) : prev));
      } else if (type === 'rematch') {
        recordedRef.current = false;
        const fresh = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
        fresh.players[0].name = 'Anup';
        fresh.players[1].name = 'Arya';
        setState(fresh);
      }
    });
  }, [arcade, onlineMatchId]);

  // Relentless Bot pull loop (HACKER fires every 85ms with 7.5 pull power!)
  useEffect(() => {
    if (!state || state.phase !== 'playing' || state.mode !== 'bot') return;
    const cfg = ROPE_DIFFICULTIES.find((d) => d.id === difficulty) ?? ROPE_DIFFICULTIES[1];

    const stepBot = () => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'playing') return;
      setState((prev) => (prev ? applyRopeTap(prev, 1, cfg.tapPower) : prev));
    };

    const first = setTimeout(stepBot, difficulty === 'hacker' ? 120 : 280);
    const timer = setInterval(stepBot, cfg.tapMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [difficulty, state?.mode, state?.phase, state?.round]);

  useEffect(() => {
    if (!state || state.phase !== 'gameover' || recordedRef.current) return;
    recordedRef.current = true;
    const winName = (state.players[state.matchWinner ?? 0]?.name ?? '').toLowerCase();
    const key = winName.includes('bot') ? 'bot' : winName.includes('arya') ? 'arya' : 'anup';
    void recordArcadeMatchWin('rope', key);
  }, [state]);

  const handleStart = () => {
    recordedRef.current = false;
    setMenuOpen(false);
    if (onlineMatchId) {
      const fresh = createInitialRopeState('local', 'pro', ROPE_WINS_TO_MATCH);
      fresh.players[0].name = 'Anup';
      fresh.players[1].name = 'Arya';
      setState(fresh);
      arcade.broadcastGameState('rope', onlineMatchId, { type: 'rematch' });
      return;
    }
    const isBot = mode === 'anup_bot' || mode === 'arya_bot';
    const next = createInitialRopeState(isBot ? 'bot' : 'local', difficulty, ROPE_WINS_TO_MATCH);
    if (mode === 'arya_bot') next.players[0].name = 'Arya';
    setState(next);
  };

  const handlePull = (p: RopePlayerIdx) => {
    triggerPullBump();
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    setState((prev) => (prev ? applyRopeTap(prev, p) : prev));
    if (onlineMatchId) {
      arcade.broadcastGameState('rope', onlineMatchId, { type: 'tap', seat: p });
    }
  };

  // =========================================================================
  // LOBBY
  // =========================================================================
  if (!state) {
    return (
      <View style={styles.root}>
        <LinearGradient colors={['#0C1630', '#1B2A52', '#2B1037']} style={StyleSheet.absoluteFill} />
        <ScrollView
          contentContainerStyle={[
            styles.lobbyContent,
            { paddingTop: Math.max(insets.top, 14) + 8, paddingBottom: Math.max(insets.bottom, 22) + 20 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>CHAMPIONSHIP · FIRST TO 3</Text>
              <Text style={styles.title}>Pull the Rope</Text>
            </View>
            <Ionicons name="trophy" size={30} color="#FDE047" />
          </View>

          <GameInviteStatusBar />

          <Text style={styles.sectionLabel}>Battle Mode</Text>
          <View style={styles.modesGrid}>
            {(
              [
                { id: 'online', title: 'Anup vs Arya', sub: 'Online · Anywhere', icon: 'globe', color: '#4ADE80' },
                { id: 'anup_bot', title: 'Anup vs Bot', sub: 'I vs Bot', icon: 'hardware-chip', color: '#38BDF8' },
                { id: 'arya_bot', title: 'Arya vs Bot', sub: 'She vs Bot', icon: 'sparkles', color: '#FB7185' },
                { id: 'local', title: 'Same Phone', sub: 'Split-Screen', icon: 'people', color: '#FACC15' },
              ] as const
            ).map((m) => {
              const selected = mode === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => setMode(m.id)}
                  style={[styles.modeCard, selected && { borderColor: m.color, backgroundColor: `${m.color}1E` }]}
                >
                  <Ionicons name={m.icon} size={22} color={selected ? m.color : '#CBD5E1'} />
                  <Text style={styles.modeTitle}>{m.title}</Text>
                  <Text style={styles.modeSub}>{m.sub}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {(mode === 'anup_bot' || mode === 'arya_bot') && (
            <>
              <Text style={styles.sectionLabel}>Bot Level</Text>
              <View style={styles.row4}>
                {ROPE_DIFFICULTIES.map((d) => {
                  const selected = difficulty === d.id;
                  return (
                    <TouchableOpacity
                      key={d.id}
                      onPress={() => setDifficulty(d.id)}
                      style={[
                        styles.diffCard,
                        { borderColor: selected ? d.accent : 'rgba(255,255,255,0.16)' },
                        selected && { backgroundColor: `${d.accent}28` },
                      ]}
                    >
                      <Text style={[styles.diffLabel, selected && { color: d.accent }]}>{d.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          {mode === 'online' ? (
            <TouchableOpacity
              onPress={() => void arcade.sendGameInvite('rope', 'first3', 'Pull the Rope · First to 3')}
              activeOpacity={0.86}
              style={styles.ctaOuter}
            >
              <LinearGradient colors={['#4ADE80', '#16A34A']} style={styles.ctaBtn}>
                <Ionicons name="paper-plane" size={19} color="#052E16" />
                <Text style={[styles.ctaTxt, { color: '#052E16' }]}>Invite Partner Online</Text>
              </LinearGradient>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={handleStart} activeOpacity={0.86} style={styles.ctaOuter}>
              <LinearGradient colors={['#FB7185', '#E11D48']} style={styles.ctaBtn}>
                <Ionicons name="play" size={20} color="#FFFFFF" />
                <Text style={styles.ctaTxt}>Start Match (First to 3)</Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>
    );
  }

  // =========================================================================
  // ACTIVE ARENA (Pure Tap Tug-of-War — Starts 0-0, No Powers, No White ×!)
  // =========================================================================
  const screenW = Dimensions.get('window').width;
  const stageW = Math.min(screenW - 20, 412);
  const isLocalSplit = !onlineMatchId && state.mode === 'local';
  const stageH = isLocalSplit ? 215 : 285;
  const myIdx: RopePlayerIdx = onlineMatchId ? localSeat : 0;
  const oppIdx: RopePlayerIdx = myIdx === 0 ? 1 : 0;
  const myP = state.players[myIdx];
  const oppP = state.players[oppIdx];
  const displayRopePos = myIdx === 1 ? -state.ropePos : state.ropePos;

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#0C1630', '#172A4D', '#2A0E36']} style={StyleSheet.absoluteFill} />

      <View
        style={[
          styles.arenaWrap,
          { paddingTop: Math.max(insets.top, 10) + 4, paddingBottom: Math.max(insets.bottom, 14) + 8 },
        ]}
      >
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} style={styles.iconBtn}>
            <Ionicons name="menu" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.roundPill}>
            <Text style={styles.roundPillTxt}>PULL {state.round} · FIRST TO {state.winsRequired}</Text>
          </View>
          <TouchableOpacity onPress={handleStart} style={styles.iconBtn}>
            <Ionicons name="refresh" size={19} color="#FDE047" />
          </TouchableOpacity>
        </View>

        <View style={styles.scoreRow}>
          <View style={[styles.scoreCard, { borderColor: '#FB7185' }]}>
            <Text style={styles.scoreName} numberOfLines={1}>{myP.name}</Text>
            <View style={styles.scoreBottom}>
              <Text style={[styles.scoreBig, { color: '#FB7185' }]}>{myP.roundsWon}</Text>
              <WinPips won={myP.roundsWon} total={state.winsRequired} color="#FB7185" />
            </View>
          </View>
          <View style={styles.vsBadge}>
            <Text style={styles.vsTxt}>VS</Text>
          </View>
          <View style={[styles.scoreCard, { borderColor: '#38BDF8', alignItems: 'flex-end' }]}>
            <Text style={styles.scoreName} numberOfLines={1}>{oppP.name}</Text>
            <View style={styles.scoreBottom}>
              <WinPips won={oppP.roundsWon} total={state.winsRequired} color="#38BDF8" />
              <Text style={[styles.scoreBig, { color: '#38BDF8' }]}>{oppP.roundsWon}</Text>
            </View>
          </View>
        </View>

        {isLocalSplit && (
          <TouchableOpacity
            activeOpacity={0.72}
            disabled={state.phase !== 'playing'}
            onPress={() => handlePull(oppIdx)}
            style={[styles.pullBtnOuter, { width: '100%', borderColor: '#7DD3FC', transform: [{ rotate: '180deg' }] }]}
          >
            <LinearGradient colors={['#38BDF8', '#0284C7', '#0C4A6E']} style={styles.pullBtnLarge}>
              <Text style={styles.pullBtnTxt}>TAP TO PULL!</Text>
            </LinearGradient>
          </TouchableOpacity>
        )}

        <Animated.View style={{ transform: [{ translateX: shakeAnim }] }}>
          <StadiumRopeStage width={stageW} height={stageH} ropePos={displayRopePos} />
        </Animated.View>

        <TouchableOpacity
          activeOpacity={0.7}
          disabled={state.phase !== 'playing'}
          onPress={() => handlePull(myIdx)}
          style={[styles.pullBtnOuter, { width: '100%', borderColor: '#FDA4AF' }]}
        >
          <LinearGradient colors={['#FB7185', '#E11D48', '#9F1239']} style={styles.pullBtnLarge}>
            <Ionicons name="hand-left" size={24} color="#FEF08A" />
            <Text style={styles.pullBtnTxt}>TAP TO PULL ROPE!</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* Round Over Modal */}
      <Modal visible={state.phase === 'round_over'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#172A4D', '#0C1630']} style={styles.modalCard}>
            <Text style={{ fontSize: 44 }}>🎉</Text>
            <Text style={styles.eyebrow}>PULL {state.round} COMPLETE</Text>
            <Text style={styles.modalTitle}>{state.players[state.roundWinner ?? 0].name} Won!</Text>
            <Text style={styles.modalScore}>
              <Text style={{ color: '#FB7185' }}>{myP.roundsWon}</Text>
              {'  –  '}
              <Text style={{ color: '#38BDF8' }}>{oppP.roundsWon}</Text>
            </Text>
            <TouchableOpacity
              onPress={() => {
                setState((prev) => (prev ? startNextRopeRound(prev) : prev));
                if (onlineMatchId) {
                  arcade.broadcastGameState('rope', onlineMatchId, { type: 'next_round' });
                }
              }}
              style={styles.modalBtnPrimary}
            >
              <Text style={styles.modalBtnTxt}>Next Pull</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>

      {/* Match Over Modal */}
      <Modal visible={state.phase === 'gameover'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <LinearGradient colors={['#172A4D', '#2A0E36']} style={styles.modalCard}>
            <Text style={{ fontSize: 48 }}>🏆</Text>
            <Text style={styles.eyebrow}>CHAMPION · FIRST TO 3</Text>
            <Text style={styles.modalTitle}>{state.players[state.matchWinner ?? 0].name} Wins!</Text>
            <Text style={styles.modalScore}>
              <Text style={{ color: '#FB7185' }}>{myP.roundsWon}</Text>
              {'  –  '}
              <Text style={{ color: '#38BDF8' }}>{oppP.roundsWon}</Text>
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity onPress={() => setState(null)} style={[styles.modalBtnGhost, { flex: 1 }]}>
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
          <LinearGradient colors={['#172A4D', '#0C1630']} style={styles.modalCard}>
            <Text style={styles.modalTitle}>Pull the Rope</Text>
            <TouchableOpacity onPress={() => setMenuOpen(false)} style={styles.modalBtnPrimary}>
              <Text style={styles.modalBtnTxt}>Resume</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleStart} style={styles.modalBtnGhost}>
              <Text style={styles.modalBtnTxt}>Restart</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setMenuOpen(false); setState(null); }} style={styles.modalBtnGhost}>
              <Text style={styles.modalBtnTxt}>Exit to Lobby</Text>
            </TouchableOpacity>
          </LinearGradient>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0C1630' },
  lobbyContent: { paddingHorizontal: 18, gap: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#FDE047', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', fontFamily: SERIF },
  sectionLabel: { color: '#FDE047', fontSize: 11.5, fontWeight: '900', letterSpacing: 0.9, textTransform: 'uppercase', marginTop: 4 },
  modesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  modeCard: {
    width: '48.2%',
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    gap: 3,
  },
  modeTitle: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '900' },
  modeSub: { color: '#CBD5E1', fontSize: 11 },
  row4: { flexDirection: 'row', gap: 7 },
  diffCard: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 2,
    alignItems: 'center',
  },
  diffLabel: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900' },
  ctaOuter: { borderRadius: 18, overflow: 'hidden', borderWidth: 2, borderColor: '#FFFFFF', marginTop: 10 },
  ctaBtn: { height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaTxt: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '900' },
  arenaWrap: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  topBar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roundPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.5)',
  },
  roundPillTxt: { color: '#FEF08A', fontSize: 11.5, fontWeight: '900', letterSpacing: 0.6 },
  scoreRow: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreCard: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.72)',
    borderRadius: 16,
    borderWidth: 2,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  scoreName: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  scoreBottom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  scoreBig: { fontSize: 28, fontWeight: '900', lineHeight: 32 },
  vsBadge: { paddingHorizontal: 4 },
  vsTxt: { color: '#FDE047', fontSize: 12, fontWeight: '900' },
  pullBtnOuter: { borderRadius: 22, overflow: 'hidden', borderWidth: 3 },
  pullBtnLarge: { height: 74, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  pullBtnTxt: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', letterSpacing: 1 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 310, borderRadius: 26, padding: 24, borderWidth: 2, borderColor: '#FDE047', alignItems: 'center', gap: 10 },
  modalTitle: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', fontFamily: SERIF, textAlign: 'center' },
  modalScore: { color: '#FFFFFF', fontSize: 30, fontWeight: '900' },
  modalBtnPrimary: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: '#E11D48', alignItems: 'center' },
  modalBtnGhost: { width: '100%', paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center' },
  modalBtnTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
