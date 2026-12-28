import React, { useCallback, useState } from 'react';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { Alert, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Line, Path, Polygon, Rect } from 'react-native-svg';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAppThemeMode } from '@/context/ThemePreferenceContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { GameInviteStatusBar } from '@/components/games/GameInviteStatusBar';
import { DailyChallengeCard } from '@/components/games/DailyChallengeCard';
import {
  createEmptyArcadeStats,
  getOverallTotals,
  loadArcadeStats,
  resetArcadeStats,
  type ArcadeGameId,
  type ArcadeStatsSnapshot,
} from '@/services/games/gameStatsStore';
import {
  isGameSfxMuted,
  loadGameSfxMuted,
  playGameSfx,
  setGameSfxMuted,
} from '@/services/games/gameSfx';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

/** Original crisp inline SVG illustrations — zero copyrighted assets */
const LudoIllustration = React.memo(function LudoIllustration() {
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#FFFFFF" stroke="#E2E8F0" strokeWidth={2} />
      <Rect x={10} y={10} width={34} height={34} rx={6} fill="#16A34A" />
      <Rect x={56} y={10} width={34} height={34} rx={6} fill="#FACC15" />
      <Rect x={10} y={56} width={34} height={34} rx={6} fill="#E11D25" />
      <Rect x={56} y={56} width={34} height={34} rx={6} fill="#2563EB" />
      <Polygon points="44,44 56,44 50,50" fill="#FACC15" />
      <Polygon points="56,44 56,56 50,50" fill="#2563EB" />
      <Polygon points="44,56 56,56 50,50" fill="#E11D25" />
      <Polygon points="44,44 44,56 50,50" fill="#16A34A" />
      <Circle cx={27} cy={27} r={8} fill="#FFFFFF" />
      <Circle cx={73} cy={27} r={8} fill="#FFFFFF" />
      <Circle cx={27} cy={73} r={8} fill="#FFFFFF" />
      <Circle cx={73} cy={73} r={8} fill="#FFFFFF" />
    </Svg>
  );
});

const CarromIllustration = React.memo(function CarromIllustration() {
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#4A1E0A" stroke="#F4C97A" strokeWidth={3} />
      <Rect x={12} y={12} width={76} height={76} rx={10} fill="#E8C796" />
      <Circle cx={20} cy={20} r={6} fill="#0A0A0A" />
      <Circle cx={80} cy={20} r={6} fill="#0A0A0A" />
      <Circle cx={20} cy={80} r={6} fill="#0A0A0A" />
      <Circle cx={80} cy={80} r={6} fill="#0A0A0A" />
      <Circle cx={50} cy={50} r={19} fill="none" stroke="#881337" strokeWidth={2.5} />
      <Circle cx={50} cy={50} r={8} fill="#C81E32" stroke="#FEF08A" strokeWidth={2} />
      <Circle cx={39} cy={43} r={6} fill="#FBF3E2" stroke="#8B6235" strokeWidth={1.5} />
      <Circle cx={61} cy={57} r={6} fill="#1F2329" stroke="#9CA3AF" strokeWidth={1.5} />
    </Svg>
  );
});

const SnakesIllustration = React.memo(function SnakesIllustration() {
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#0F5132" stroke="#4ADE80" strokeWidth={2.5} />
      <G opacity={0.9}>
        <Rect x={14} y={14} width={24} height={24} rx={4} fill="#FEF08A" />
        <Rect x={38} y={14} width={24} height={24} rx={4} fill="#BAE6FD" />
        <Rect x={62} y={14} width={24} height={24} rx={4} fill="#BBF7D0" />
        <Rect x={14} y={38} width={24} height={24} rx={4} fill="#FDE68A" />
        <Rect x={38} y={38} width={24} height={24} rx={4} fill="#FFFBEB" />
        <Rect x={62} y={38} width={24} height={24} rx={4} fill="#BAE6FD" />
        <Rect x={14} y={62} width={24} height={24} rx={4} fill="#4ADE80" />
        <Rect x={38} y={62} width={24} height={24} rx={4} fill="#FEF08A" />
        <Rect x={62} y={62} width={24} height={24} rx={4} fill="#FDE68A" />
      </G>
      <Line x1={26} y1={74} x2={42} y2={26} stroke="#92400E" strokeWidth={4} strokeLinecap="round" />
      <Line x1={38} y1={78} x2={54} y2={30} stroke="#92400E" strokeWidth={4} strokeLinecap="round" />
      <Line x1={30} y1={62} x2={42} y2={66} stroke="#FDE68A" strokeWidth={3} />
      <Line x1={35} y1={46} x2={47} y2={50} stroke="#FDE68A" strokeWidth={3} />
      <Path d="M 74 26 C 58 38, 86 56, 68 74" fill="none" stroke="#DC2626" strokeWidth={7} strokeLinecap="round" />
      <Circle cx={74} cy={24} r={6} fill="#DC2626" stroke="#7F1D1D" strokeWidth={2} />
    </Svg>
  );
});

const Connect4Illustration = React.memo(function Connect4Illustration() {
  const cells = [
    [26, 28, '#1E293B'], [42, 28, '#EF4444'], [58, 28, '#1E293B'], [74, 28, '#1E293B'],
    [26, 44, '#1E293B'], [42, 44, '#FACC15'], [58, 44, '#EF4444'], [74, 44, '#1E293B'],
    [26, 60, '#EF4444'], [42, 60, '#EF4444'], [58, 60, '#FACC15'], [74, 60, '#EF4444'],
    [26, 76, '#FACC15'], [42, 76, '#FACC15'], [58, 76, '#EF4444'], [74, 76, '#FACC15'],
  ] as const;
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#1D4ED8" stroke="#F59E0B" strokeWidth={3} />
      <Rect x={12} y={16} width={76} height={72} rx={10} fill="#1E40AF" />
      {cells.map(([cx, cy, fill], i) => (
        <Circle key={i} cx={cx} cy={cy} r={6.2} fill={fill} stroke="#0F172A" strokeWidth={1.2} />
      ))}
      <Line x1={26} y1={76} x2={74} y2={28} stroke="#FEF08A" strokeWidth={2.2} strokeLinecap="round" opacity={0.45} />
    </Svg>
  );
});

const CardMatchIllustration = React.memo(function CardMatchIllustration() {
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#4C1D95" stroke="#E879F9" strokeWidth={2.5} />
      <G transform="rotate(-12 36 52)">
        <Rect x={16} y={24} width={38} height={52} rx={8} fill="#FDF2F8" stroke="#F472B6" strokeWidth={2.5} />
        <Path d="M35 58 C24 49 23 39 30 37 C33 36 35 39 35 41 C35 39 37 36 40 37 C47 39 46 49 35 58 Z" fill="#EC4899" />
      </G>
      <G transform="rotate(10 64 48)">
        <Rect x={44} y={22} width={38} height={52} rx={8} fill="#2E1065" stroke="#E879F9" strokeWidth={2.5} />
        <Polygon points="63,36 66,44 74,44 68,49 70,57 63,52 56,57 58,49 52,44 60,44" fill="#FDE047" />
      </G>
    </Svg>
  );
});

const TicTacToeIllustration = React.memo(function TicTacToeIllustration() {
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#0F2E33" stroke="#2DD4BF" strokeWidth={2.5} />
      <Line x1={38} y1={16} x2={38} y2={84} stroke="#5EEAD4" strokeWidth={4} strokeLinecap="round" opacity={0.7} />
      <Line x1={62} y1={16} x2={62} y2={84} stroke="#5EEAD4" strokeWidth={4} strokeLinecap="round" opacity={0.7} />
      <Line x1={16} y1={38} x2={84} y2={38} stroke="#5EEAD4" strokeWidth={4} strokeLinecap="round" opacity={0.7} />
      <Line x1={16} y1={62} x2={84} y2={62} stroke="#5EEAD4" strokeWidth={4} strokeLinecap="round" opacity={0.7} />
      <Path d="M20 20 L31 31 M31 20 L20 31" stroke="#F472B6" strokeWidth={4.5} strokeLinecap="round" />
      <Path d="M44.5 44.5 L55.5 55.5 M55.5 44.5 L44.5 55.5" stroke="#F472B6" strokeWidth={4.5} strokeLinecap="round" />
      <Path d="M69 69 L80 80 M80 69 L69 80" stroke="#F472B6" strokeWidth={4.5} strokeLinecap="round" />
      <Circle cx={74.5} cy={25.5} r={7.5} fill="none" stroke="#FDE047" strokeWidth={4} />
      <Circle cx={25.5} cy={74.5} r={7.5} fill="none" stroke="#FDE047" strokeWidth={4} />
    </Svg>
  );
});

const RopeIllustration = React.memo(function RopeIllustration() {
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#4C0519" stroke="#FB7185" strokeWidth={2.5} />
      <Line x1={50} y1={16} x2={50} y2={84} stroke="#FFFFFF" strokeWidth={2} strokeDasharray="5 5" opacity={0.5} />
      <Line x1={12} y1={50} x2={88} y2={50} stroke="#D97706" strokeWidth={9} strokeLinecap="round" />
      <Line x1={12} y1={50} x2={88} y2={50} stroke="#FDE68A" strokeWidth={3} strokeDasharray="7 7" strokeLinecap="round" />
      <Polygon points="50,28 50,48 68,38" fill="#FB7185" stroke="#FFF1F2" strokeWidth={1.5} />
      <Circle cx={18} cy={50} r={9} fill="#38BDF8" stroke="#E0F2FE" strokeWidth={2} />
      <Circle cx={82} cy={50} r={9} fill="#F43F5E" stroke="#FFE4E6" strokeWidth={2} />
    </Svg>
  );
});

const DotsIllustration = React.memo(function DotsIllustration() {
  const dots = [22, 50, 78];
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#1E1B4B" stroke="#FACC15" strokeWidth={2.5} />
      <Rect x={22} y={22} width={28} height={28} fill="rgba(250,204,21,0.34)" />
      <Rect x={50} y={50} width={28} height={28} fill="rgba(244,114,182,0.36)" />
      <Line x1={22} y1={22} x2={50} y2={22} stroke="#FACC15" strokeWidth={5} strokeLinecap="round" />
      <Line x1={22} y1={22} x2={22} y2={50} stroke="#FACC15" strokeWidth={5} strokeLinecap="round" />
      <Line x1={50} y1={22} x2={50} y2={50} stroke="#FACC15" strokeWidth={5} strokeLinecap="round" />
      <Line x1={22} y1={50} x2={50} y2={50} stroke="#FACC15" strokeWidth={5} strokeLinecap="round" />
      <Line x1={50} y1={50} x2={78} y2={50} stroke="#F472B6" strokeWidth={5} strokeLinecap="round" />
      <Line x1={50} y1={50} x2={50} y2={78} stroke="#F472B6" strokeWidth={5} strokeLinecap="round" />
      <Line x1={78} y1={50} x2={78} y2={78} stroke="#F472B6" strokeWidth={5} strokeLinecap="round" />
      <Line x1={50} y1={78} x2={78} y2={78} stroke="#F472B6" strokeWidth={5} strokeLinecap="round" />
      {dots.map((x) =>
        dots.map((y) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={5.5} fill="#FFFBEB" stroke="#1E1B4B" strokeWidth={1.5} />),
      )}
    </Svg>
  );
});

const AirHockeyIllustration = React.memo(function AirHockeyIllustration() {
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#081C38" stroke="#38BDF8" strokeWidth={2.5} />
      <Line x1={12} y1={50} x2={88} y2={50} stroke="#38BDF8" strokeWidth={2} strokeDasharray="5 4" opacity={0.75} />
      <Circle cx={50} cy={50} r={14} fill="none" stroke="#F472B6" strokeWidth={2} opacity={0.85} />
      <Rect x={30} y={4} width={40} height={8} rx={3} fill="#FB7185" />
      <Rect x={30} y={88} width={40} height={8} rx={3} fill="#38BDF8" />
      <Circle cx={34} cy={28} r={9} fill="#E11D48" stroke="#FFE4E6" strokeWidth={2} />
      <Circle cx={66} cy={72} r={9} fill="#0284C7" stroke="#E0F2FE" strokeWidth={2} />
      <Circle cx={50} cy={46} r={6} fill="#FACC15" stroke="#FEF9C3" strokeWidth={1.5} />
    </Svg>
  );
});

const ChessIllustration = React.memo(function ChessIllustration() {
  return (
    <Svg width={66} height={66} viewBox="0 0 100 100">
      <Rect x={4} y={4} width={92} height={92} rx={18} fill="#3B210E" stroke="#FDE68A" strokeWidth={2.5} />
      <Rect x={14} y={14} width={36} height={36} fill="#F0D9B5" />
      <Rect x={50} y={14} width={36} height={36} fill="#B58863" />
      <Rect x={14} y={50} width={36} height={36} fill="#B58863" />
      <Rect x={50} y={50} width={36} height={36} fill="#F0D9B5" />
      <Polygon points="32,22 25,40 39,40" fill="#1F160F" />
      <Circle cx={32} cy={22} r={3.5} fill="#FACC15" />
      <Rect x={24} y={40} width={16} height={4} rx={2} fill="#1F160F" />
      <Polygon points="68,58 60,76 76,76" fill="#FFFFFF" stroke="#5B3416" strokeWidth={1.5} />
      <Circle cx={68} cy={58} r={4} fill="#FFFFFF" stroke="#5B3416" strokeWidth={1.5} />
      <Rect x={59} y={76} width={18} height={4} rx={2} fill="#FFFFFF" stroke="#5B3416" strokeWidth={1.2} />
    </Svg>
  );
});

const ALL_GAMES: ReadonlyArray<{
  id: ArcadeGameId;
  route: string;
  title: string;
  subtitle: string;
  tags: readonly string[];
  accent: string;
  colors: readonly [string, string, string];
}> = [
  {
    id: 'ludo',
    route: '/ludo',
    title: 'Ludo',
    subtitle: 'Classic 4-colour board with step-by-step hops, safe zones, captures, Team 2v2, smart AI & live online rooms.',
    tags: ['Online 1v1', 'Team 2v2', 'Easy / Med / Hard'],
    accent: '#4ADE80',
    colors: ['#166534', '#1E3A8A', '#0F172A'],
  },
  {
    id: 'carrom',
    route: '/carrom',
    title: 'Carrom',
    subtitle: 'Smooth wooden board with power & equipment system (100% free), realistic collisions, Red Queen cover & 3 modes.',
    tags: ['Classic', 'Disc Pool', 'Freestyle'],
    accent: '#F4C97A',
    colors: ['#7C2D12', '#451A03', '#1C0B04'],
  },
  {
    id: 'snakes',
    route: '/snakes',
    title: 'Snake & Ladders',
    subtitle: 'Illustrated 1–100 serpentine board with smooth cell hopping, ladder climbs, snake slides & optional 6-to-start.',
    tags: ['Online 1v1', '4-Player', 'Exact 100'],
    accent: '#38BDF8',
    colors: ['#065F46', '#0F3460', '#091526'],
  },
  {
    id: 'connect4',
    route: '/connect4',
    title: 'Connect 4',
    subtitle: 'Drop glowing discs and line up four in a row horizontally, vertically or diagonally before your opponent does.',
    tags: ['Online 1v1', 'vs Bot', '4 in a Row'],
    accent: '#F59E0B',
    colors: ['#1D4ED8', '#312E81', '#0F172A'],
  },
  {
    id: 'cardmatch',
    route: '/cardmatch',
    title: 'Memory Cards',
    subtitle: 'Flip, remember and match pairs across grid sizes up to 48 cards in solo, pass & play or live online duels.',
    tags: ['Match Pairs', 'Up to 48', 'Online 1v1'],
    accent: '#E879F9',
    colors: ['#6B21A8', '#831843', '#1F072E'],
  },
  {
    id: 'tictactoe',
    route: '/tictactoe',
    title: 'Tic-Tac-Toe',
    subtitle: 'Quick classic 3×3 showdowns or deep strategic Ultimate 9-board battles against AI, locally or online.',
    tags: ['Classic', 'Ultimate', 'Online 1v1'],
    accent: '#2DD4BF',
    colors: ['#0F766E', '#134E4A', '#071F21'],
  },
  {
    id: 'rope',
    route: '/rope',
    title: 'Pull the Rope',
    subtitle: 'Fast-paced tug-of-war duel! Tap quicker to drag the center flag onto your side and claim the victory.',
    tags: ['Speed Duel', 'Best of 3', 'Online 1v1'],
    accent: '#FB7185',
    colors: ['#9F1239', '#581C32', '#1F0510'],
  },
  {
    id: 'dots',
    route: '/dots',
    title: 'Dots & Boxes',
    subtitle: 'Claim edges one by one, complete glowing boxes for bonus turns and outscore your rival on the grid.',
    tags: ['Grid Classic', 'Strategy', 'Online 1v1'],
    accent: '#FACC15',
    colors: ['#3730A3', '#4C1D95', '#130D2E'],
  },
  {
    id: 'airhockey',
    route: '/airhockey',
    title: 'Air Hockey',
    subtitle: 'Fast real-time 1v1 neon table duel with responsive mallets, wall bank shots, match clock & online rooms.',
    tags: ['Real-Time', 'Same Phone', 'Online 1v1'],
    accent: '#38BDF8',
    colors: ['#0C4A6E', '#1E1B4B', '#090D16'],
  },
  {
    id: 'chess',
    route: '/chess',
    title: 'Chess',
    subtitle: 'Full legal rules with castling, en passant, promotion, chess clocks, draw offers, checkmate & online 1v1.',
    tags: ['Full Rules', 'Clocks', 'Online 1v1'],
    accent: '#FDE68A',
    colors: ['#5B3416', '#291709', '#0D0805'],
  },
];

function GamesHubScreenContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { mode: appThemeMode } = useAppThemeMode();
  const [stats, setStats] = useState<ArcadeStatsSnapshot>(() => createEmptyArcadeStats());
  const [muted, setMuted] = useState(() => isGameSfxMuted());

  useFocusEffect(
    useCallback(() => {
      void loadArcadeStats().then(setStats);
      void loadGameSfxMuted().then(setMuted);
    }, []),
  );

  const totals = getOverallTotals(stats);

  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    void setGameSfxMuted(next);
    if (!next) playGameSfx('ui_tap', 0.5, 40);
  };

  const handleResetRecord = () => {
    Alert.alert(
      'Reset match record?',
      'This clears all saved match counts back to 0 – 0.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            void resetArcadeStats().then(setStats);
          },
        },
      ],
    );
  };

  const renderArt = (id: ArcadeGameId) => {
    switch (id) {
      case 'ludo': return <LudoIllustration />;
      case 'carrom': return <CarromIllustration />;
      case 'snakes': return <SnakesIllustration />;
      case 'connect4': return <Connect4Illustration />;
      case 'cardmatch': return <CardMatchIllustration />;
      case 'tictactoe': return <TicTacToeIllustration />;
      case 'rope': return <RopeIllustration />;
      case 'dots': return <DotsIllustration />;
      case 'airhockey': return <AirHockeyIllustration />;
      case 'chess': return <ChessIllustration />;
    }
  };

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={appThemeMode === 'light' ? ['#3B1D5E', '#2A1447', '#160B28'] : ['#1B0F2E', '#0D0819', '#07040F']}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 14) + 8, paddingBottom: Math.max(insets.bottom, 22) + 20 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Clean Header — zero diamonds, zero coins, zero shop clutter */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={22} color="#FFF8ED" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>BOARD &amp; MULTIPLAYER</Text>
            <Text style={styles.title}>Game Lounge</Text>
          </View>
          <TouchableOpacity onPress={toggleSound} style={styles.iconBtn} accessibilityLabel="Toggle game sound">
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color="#FDE68A" />
          </TouchableOpacity>
        </View>

        <GameInviteStatusBar />

        {/* Subtle head-to-head match record */}
        <View style={styles.recordCard}>
          <View style={styles.recordCol}>
            <Text style={styles.recordName}>Anup</Text>
            <Text style={styles.recordNum}>{totals.anup}</Text>
          </View>
          <View style={styles.recordMid}>
            <Text style={styles.recordVs}>VS</Text>
            <Text style={styles.recordTotal}>{totals.totalMatches} matches</Text>
            {totals.totalMatches > 0 && (
              <TouchableOpacity onPress={handleResetRecord} style={styles.resetPill} accessibilityLabel="Reset match record">
                <Text style={styles.resetPillText}>Reset</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.recordCol}>
            <Text style={[styles.recordName, { color: '#FDE68A' }]}>Arya</Text>
            <Text style={[styles.recordNum, { color: '#FDE68A' }]}>{totals.arya}</Text>
          </View>
        </View>

        <DailyChallengeCard compact />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <TouchableOpacity
            onPress={() => router.push('/tournaments' as never)}
            style={{
              width: '48.6%',
              height: 40,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              borderRadius: 12,
              backgroundColor: 'rgba(244,201,122,0.12)',
              borderWidth: 1,
              borderColor: 'rgba(244,201,122,0.34)',
            }}
          >
            <Ionicons name="trophy" size={15} color="#F4C97A" />
            <Text style={{ color: '#FDE68A', fontSize: 12, fontWeight: '800' }}>Tournaments</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/collection' as never)}
            style={{
              width: '48.6%',
              height: 40,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              borderRadius: 12,
              backgroundColor: 'rgba(255,140,203,0.12)',
              borderWidth: 1,
              borderColor: 'rgba(255,140,203,0.34)',
            }}
          >
            <Ionicons name="sparkles" size={15} color="#FF8CCB" />
            <Text style={{ color: '#FFD6EA', fontSize: 12, fontWeight: '800' }}>Collection</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/player-profile' as never)}
            style={{
              width: '48.6%',
              height: 40,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              borderRadius: 12,
              backgroundColor: 'rgba(56,189,248,0.12)',
              borderWidth: 1,
              borderColor: 'rgba(56,189,248,0.34)',
            }}
          >
            <Ionicons name="person-circle" size={16} color="#38BDF8" />
            <Text style={{ color: '#BAE6FD', fontSize: 12, fontWeight: '800' }}>Profile</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/achievements' as never)}
            style={{
              width: '48.6%',
              height: 40,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              borderRadius: 12,
              backgroundColor: 'rgba(192,132,252,0.14)',
              borderWidth: 1,
              borderColor: 'rgba(192,132,252,0.36)',
            }}
          >
            <Ionicons name="ribbon" size={15} color="#C084FC" />
            <Text style={{ color: '#E9D5FF', fontSize: 12, fontWeight: '800' }}>Achievements</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionLabel}>All Games ({ALL_GAMES.length})</Text>

        {ALL_GAMES.map((g) => {
          const gs = stats[g.id];
          return (
            <TouchableOpacity
              key={g.id}
              activeOpacity={0.86}
              onPress={() => {
                playGameSfx('ui_tap', 0.45, 40);
                router.push(g.route as never);
              }}
              style={styles.cardOuter}
            >
              <LinearGradient
                colors={g.colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.card}
              >
                <View style={styles.cardRow}>
                  {renderArt(g.id)}
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.cardTitleRow}>
                      <Text style={styles.cardTitle}>{g.title}</Text>
                      <View style={[styles.playPill, { backgroundColor: g.accent }]}>
                        <Text style={styles.playPillTxt}>PLAY</Text>
                      </View>
                    </View>
                    <Text style={styles.cardDesc}>{g.subtitle}</Text>
                  </View>
                </View>

                <View style={styles.cardFooter}>
                  <View style={styles.tagRow}>
                    {g.tags.map((t) => (
                      <View key={t} style={styles.tag}>
                        <Text style={styles.tagText}>{t}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={styles.miniScore}>
                    {gs.anup} – {gs.arya}
                  </Text>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

export default function GamesHubScreen() {
  return (
    <PrivateContentGate sectionLabel="Couple Games">
      <GamesHubScreenContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07040F' },
  content: { paddingHorizontal: 16, gap: 13 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: '#F4C97A', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: '#FFF8ED', fontSize: 30, fontWeight: '800', fontFamily: SERIF },
  recordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.28)',
  },
  recordCol: { alignItems: 'center', minWidth: 68 },
  recordName: { color: '#FF8BC2', fontSize: 12, fontWeight: '800' },
  recordNum: { color: '#FFF8ED', fontSize: 28, fontWeight: '900', lineHeight: 32 },
  recordMid: { alignItems: 'center', gap: 3 },
  recordVs: { color: '#F4C97A', fontSize: 12.5, fontWeight: '900', letterSpacing: 1.4 },
  recordTotal: { color: '#B8A8C4', fontSize: 10.5, fontWeight: '700' },
  resetPill: {
    marginTop: 2,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  resetPillText: { color: '#E2D4EE', fontSize: 9.5, fontWeight: '700' },
  sectionLabel: { color: '#D8CAE6', fontSize: 11, fontWeight: '900', letterSpacing: 1.1, textTransform: 'uppercase' },
  cardOuter: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1.2,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  card: { padding: 15, gap: 12 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { color: '#FFF8ED', fontSize: 21, fontWeight: '900', fontFamily: SERIF },
  playPill: { paddingHorizontal: 13, paddingVertical: 4, borderRadius: 999 },
  playPillTxt: { color: '#090D16', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7 },
  cardDesc: { color: 'rgba(255,248,237,0.84)', fontSize: 12, lineHeight: 17 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  tagText: { color: '#FFF8ED', fontSize: 10, fontWeight: '700' },
  miniScore: { color: '#FDE68A', fontSize: 12, fontWeight: '900' },
});
