import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GAMES, GAME_CATEGORIES, getGame } from '@/services/games/registry';
import { getGameEngine } from '@/services/games/engines';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import {
  GAME_INVITE_RECORD_TYPE,
  GAME_MATCH_RECORD_TYPE,
  advanceMatch,
  buildGameInvitePayload,
  buildGameMatchPayload,
  buildInviteId,
  listIncomingInvites,
  markMatchAccepted,
  markMatchDeclined,
  matchIdFromInvite,
  parseGameMatchPayload,
  respondToInvite,
  seatIdForRole,
  shouldAdoptRemoteMatch,
  type GameMatchPayload,
} from '@/services/games/onlineModel';
import {
  GAME_MODE_INFO,
  type BotDifficulty,
  type EngineAction,
  type GameCategory,
  type GameDefinition,
  type GameEngine,
  type GameView,
  type PlayerSeat,
} from '@/services/games/types';

const STORE_KEY = 'arya-games-local-v1';

interface HistoryEntry {
  gameId: string;
  gameName: string;
  result: string;
  at: string;
}

interface LocalStore {
  favorites: string[];
  recent: string[];
  history: HistoryEntry[];
  stats: Record<string, { played: number; won: number }>;
}

const DEFAULT_STORE: LocalStore = { favorites: [], recent: [], history: [], stats: {} };
const DIFFICULTIES: BotDifficulty[] = ['easy', 'medium', 'hard', 'expert'];
const DIFFICULTY_LABEL: Record<BotDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

interface OnlineSessionInfo {
  inviteId: string;
  matchId: string;
  myRole: 'primary' | 'paired';
  hostRole: 'primary' | 'paired';
  seq: number;
  rematchSeq: number;
  acceptedBy: string | null;
}

interface Session {
  gameId: string;
  engine: GameEngine;
  seats: PlayerSeat[];
  difficulty: BotDifficulty;
  state: unknown;
  practice: boolean;
  startedAt: number;
  online?: OnlineSessionInfo;
}

const TONE_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  p0: { bg: 'rgba(255,75,158,0.30)', border: 'rgba(255,120,180,0.85)', text: '#FFF4FA' },
  p1: { bg: 'rgba(147,51,234,0.32)', border: 'rgba(192,132,252,0.85)', text: '#FFF4FA' },
  p2: { bg: 'rgba(56,189,248,0.26)', border: 'rgba(125,211,252,0.8)', text: '#FFF4FA' },
  p3: { bg: 'rgba(250,204,21,0.24)', border: 'rgba(253,224,71,0.8)', text: '#FFF4FA' },
  win: { bg: 'rgba(94,234,212,0.32)', border: '#5EEAD4', text: '#FFFFFF' },
  accent: { bg: 'rgba(255,143,199,0.22)', border: 'rgba(255,143,199,0.8)', text: '#FFF4FA' },
  hidden: { bg: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.12)', text: '#E8D5EC' },
  muted: { bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.14)', text: '#E8D5EC' },
};

export default function GamesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [store, setStore] = useState<LocalStore>(DEFAULT_STORE);
  const storeRef = useRef<LocalStore>(DEFAULT_STORE);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | GameCategory>('all');
  const [detailGame, setDetailGame] = useState<GameDefinition | null>(null);
  const [difficulty, setDifficulty] = useState<BotDifficulty>('medium');
  const [botCount, setBotCount] = useState<1 | 2>(1);
  const [session, setSession] = useState<Session | null>(null);
  const [showDetailRules, setShowDetailRules] = useState(false);
  const recordedRef = useRef(false);
  const shownAtRef = useRef(Date.now());

  const privateSpace = useOptionalPrivateSpace();
  const sharedRecords = privateSpace?.sharedRecords ?? [];
  const identity = privateSpace?.identity ?? null;
  const myDeviceId = identity?.deviceId ?? null;
  const myRole = identity?.role === 'primary' || identity?.role === 'paired' ? identity.role : null;
  const myDisplayName =
    myRole === 'primary' ? 'Anup' : privateSpace?.myDisplayName?.trim() || 'Arya';
  const partnerName = myRole === 'primary' ? 'Arya' : 'Anup';

  const matchRecordFor = useCallback(
    (matchId: string): GameMatchPayload | null => {
      const rec = sharedRecords.find(
        (r) => r.recordType === GAME_MATCH_RECORD_TYPE && r.id === matchId && !r.deletedAt && r.data,
      );
      return rec?.data ? parseGameMatchPayload(rec.data) : null;
    },
    [sharedRecords],
  );

  const incomingInvites = useMemo(() => {
    const pending = listIncomingInvites(sharedRecords, myDeviceId, myRole);
    return pending.filter((inv) => {
      const match = sharedRecords.find(
        (r) =>
          r.recordType === GAME_MATCH_RECORD_TYPE &&
          r.id === matchIdFromInvite(inv.inviteId) &&
          !r.deletedAt &&
          r.data,
      );
      const parsed = match?.data ? parseGameMatchPayload(match.data) : null;
      if (!parsed) return true;
      if (parsed.declined) return false;
      if (parsed.acceptedBy && myDeviceId && parsed.acceptedBy.toLowerCase() === myDeviceId.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [myDeviceId, myRole, sharedRecords]);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(STORE_KEY).then((raw) => {
      if (!active || !raw) return;
      try {
        const parsed = JSON.parse(raw) as Partial<LocalStore>;
        const next: LocalStore = {
          favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
          recent: Array.isArray(parsed.recent) ? parsed.recent : [],
          history: Array.isArray(parsed.history) ? parsed.history.slice(0, 40) : [],
          stats: parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {},
        };
        storeRef.current = next;
        setStore(next);
      } catch {
        // Ignore a corrupt local store.
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const updateStore = useCallback((updater: (prev: LocalStore) => LocalStore) => {
    const next = updater(storeRef.current);
    storeRef.current = next;
    setStore(next);
    void AsyncStorage.setItem(STORE_KEY, JSON.stringify(next)).catch(() => undefined);
  }, []);

  const bumpRecent = useCallback(
    (gameId: string) => {
      updateStore((prev) => ({ ...prev, recent: [gameId, ...prev.recent.filter((id) => id !== gameId)].slice(0, 8) }));
    },
    [updateStore],
  );

  const toggleFavorite = useCallback(
    (gameId: string) => {
      updateStore((prev) => ({
        ...prev,
        favorites: prev.favorites.includes(gameId)
          ? prev.favorites.filter((id) => id !== gameId)
          : [...prev.favorites, gameId],
      }));
    },
    [updateStore],
  );

  const startSession = useCallback(
    (gameId: string, diff: BotDifficulty, practice: boolean, bots: 1 | 2) => {
      const game = getGame(gameId);
      const engine = getGameEngine(gameId);
      if (!game || !engine) {
        Alert.alert(
          'Engine in development',
          `${game?.name ?? 'This game'} does not have its game engine yet. It is in the next games batch.`,
        );
        return;
      }
      const seats: PlayerSeat[] = [{ id: 'p0', name: 'Anup', isBot: false }];
      for (let i = 0; i < bots; i++) {
        seats.push({ id: `bot${i + 1}`, name: `Bot ${i + 1}`, isBot: true });
      }
      const effectiveDiff: BotDifficulty = practice ? 'easy' : diff;
      const state = engine.createInitialState(seats, {
        difficulty: effectiveDiff,
        rng: Math.random,
      });
      recordedRef.current = false;
      shownAtRef.current = Date.now();
      setSession({
        gameId,
        engine,
        seats,
        difficulty: effectiveDiff,
        state,
        practice,
        startedAt: Date.now(),
      });
      setDetailGame(null);
      setShowDetailRules(false);
      bumpRecent(gameId);
    },
    [bumpRecent],
  );

  const recordResult = useCallback(
    (s: Session, state: unknown) => {
      if (recordedRef.current) return;
      recordedRef.current = true;
      const game = getGame(s.gameId);
      const winners = s.engine.getWinners(state);
      const won = winners.includes('p0');
      const result = winners.length === 0 ? 'Draw' : won ? 'Win' : 'Lost';
      const entry: HistoryEntry = {
        gameId: s.gameId,
        gameName: game?.name ?? s.gameId,
        result,
        at: new Date().toISOString(),
      };
      updateStore((prev) => ({
        ...prev,
        history: [entry, ...prev.history].slice(0, 40),
        stats: {
          ...prev.stats,
          [s.gameId]: {
            played: (prev.stats[s.gameId]?.played ?? 0) + 1,
            won: (prev.stats[s.gameId]?.won ?? 0) + (won ? 1 : 0),
          },
        },
      }));
    },
    [updateStore],
  );

  // Online match sync: adopt a newer shared match state written by the partner phone.
  useEffect(() => {
    if (!session?.online) return;
    const online = session.online;
    const remote = matchRecordFor(online.matchId);
    if (!remote) return;
    const current: GameMatchPayload = {
      ...buildGameMatchPayload({
        matchId: online.matchId,
        gameId: session.gameId,
        inviteId: online.inviteId,
        seats: session.seats,
        hostRole: online.hostRole,
        guestRole: online.hostRole === 'primary' ? 'paired' : 'primary',
        state: session.state,
        actorRole: online.myRole,
        finished: session.engine.isFinished(session.state),
        winnerIds: session.engine.getWinners(session.state),
      }),
      seq: online.seq,
      rematchSeq: online.rematchSeq,
      acceptedBy: online.acceptedBy,
    };
    const adoptState = shouldAdoptRemoteMatch(current, remote);
    const adoptAccepted = remote.acceptedBy !== online.acceptedBy && !remote.declined;
    if (remote.declined && online.myRole === online.hostRole && !online.acceptedBy) {
      Alert.alert('Invite Declined', `${partnerName} declined the invite.`);
      setSession(null);
      return;
    }
    if (!adoptState && !adoptAccepted) return;
    if (adoptState) shownAtRef.current = Date.now();
    setSession((prev) =>
      prev && prev.online
        ? {
            ...prev,
            state: adoptState ? remote.state : prev.state,
            online: {
              ...prev.online,
              seq: adoptState ? remote.seq : prev.online.seq,
              rematchSeq: adoptState ? remote.rematchSeq : prev.online.rematchSeq,
              acceptedBy: remote.acceptedBy ?? prev.online.acceptedBy,
            },
          }
        : prev,
    );
  }, [matchRecordFor, session]);

  // Bot turns: play automatically with a short delay so humans can follow.
  useEffect(() => {
    if (!session || session.online) return;
    const { engine, state, seats, difficulty } = session;
    if (engine.isFinished(state)) {
      recordResult(session, state);
      return;
    }
    const currentId = engine.getCurrentPlayerId(state);
    const seat = seats.find((s) => s.id === currentId);
    if (!seat?.isBot) return;
    const timer = setTimeout(() => {
      const action = engine.botAction(state, seat.id, difficulty, Math.random);
      if (!action) return;
      const res = engine.applyAction(state, seat.id, action, Math.random);
      if (!res.error) {
        shownAtRef.current = Date.now();
        setSession((prev) => (prev && prev.state === state ? { ...prev, state: res.state } : prev));
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [session, recordResult]);

  const handleAction = useCallback(
    (action: EngineAction) => {
      if (!session) return;
      const { engine, state } = session;
      if (engine.isFinished(state)) return;
      const mySeatId = session.online
        ? seatIdForRole(session.online.myRole, session.online.hostRole)
        : 'p0';
      const currentId = engine.getCurrentPlayerId(state);
      if (currentId !== mySeatId) return;
      let payload = action;
      if (Object.prototype.hasOwnProperty.call(action, 'reactionMs')) {
        payload = { ...action, reactionMs: Date.now() - shownAtRef.current };
      }
      const res = engine.applyAction(state, mySeatId, payload, Math.random);
      if (res.error) {
        Alert.alert('Move not allowed', res.error);
        return;
      }
      shownAtRef.current = Date.now();
      setSession((prev) => (prev ? { ...prev, state: res.state } : prev));

      if (session.online && privateSpace?.upsertSharedFeature) {
        const online = session.online;
        const remote = matchRecordFor(online.matchId);
        const base: GameMatchPayload = remote ?? {
          ...buildGameMatchPayload({
            matchId: online.matchId,
            gameId: session.gameId,
            inviteId: online.inviteId,
            seats: session.seats.map((s) => ({ id: s.id, name: s.name, isBot: s.isBot })),
            hostRole: online.hostRole,
            guestRole: online.hostRole === 'primary' ? 'paired' : 'primary',
            state,
            actorRole: online.myRole,
            finished: false,
            winnerIds: [],
          }),
          seq: online.seq,
          rematchSeq: online.rematchSeq,
          acceptedBy: online.acceptedBy,
        };
        const next = advanceMatch(base, {
          actorRole: online.myRole,
          nextState: res.state,
          finished: engine.isFinished(res.state),
          winnerIds: engine.getWinners(res.state),
        });
        setSession((prev) =>
          prev && prev.online ? { ...prev, online: { ...prev.online, seq: next.seq } } : prev,
        );
        void privateSpace
          .upsertSharedFeature(
            GAME_MATCH_RECORD_TYPE,
            online.matchId,
            next as unknown as Record<string, unknown>,
          )
          .catch(() => {
            Alert.alert('Move Not Sent', 'Your move is on this phone only. Tap sync and try again.');
          });
      }
    },
    [matchRecordFor, privateSpace, session],
  );

  const startOnlineFromMatch = useCallback(
    (match: GameMatchPayload, inviteId: string, role: 'primary' | 'paired') => {
      const game = getGame(match.gameId);
      const engine = getGameEngine(match.gameId);
      if (!game || !engine) {
        Alert.alert('Game Unavailable', 'This game engine is not available on this phone.');
        return;
      }
      recordedRef.current = false;
      shownAtRef.current = Date.now();
      setSession({
        gameId: match.gameId,
        engine,
        seats: match.seats.map((s) => ({ ...s, isBot: false })),
        difficulty: 'medium',
        state: match.state,
        practice: false,
        startedAt: Date.now(),
        online: {
          inviteId,
          matchId: match.matchId,
          myRole: role,
          hostRole: match.hostRole,
          seq: match.seq,
          rematchSeq: match.rematchSeq,
          acceptedBy: match.acceptedBy,
        },
      });
      setDetailGame(null);
      setShowDetailRules(false);
      bumpRecent(match.gameId);
    },
    [bumpRecent],
  );

  const handleInvitePartner = useCallback(
    async (game: GameDefinition, diff: BotDifficulty) => {
      if (!identity || !myRole || !myDeviceId || !privateSpace?.upsertSharedFeature) {
        Alert.alert('Pair Phones First', 'Unlock your vault and link your partner phone to invite them to a game.');
        return;
      }
      const engine = getGameEngine(game.id);
      if (!engine) return;
      const inviteId = buildInviteId();
      const matchId = matchIdFromInvite(inviteId);
      const seats: PlayerSeat[] = [
        { id: 'p0', name: myDisplayName, isBot: false },
        { id: 'p1', name: partnerName, isBot: false },
      ];
      const state = engine.createInitialState(seats, { difficulty: diff, rng: Math.random });
      const invite = buildGameInvitePayload({
        inviteId,
        gameId: game.id,
        gameName: game.name,
        hostRole: myRole,
        hostDeviceId: myDeviceId,
        hostName: myDisplayName,
        guestName: partnerName,
        difficulty: diff,
      });
      const match = buildGameMatchPayload({
        matchId,
        gameId: game.id,
        inviteId,
        seats: seats.map((s) => ({ id: s.id, name: s.name, isBot: false })),
        hostRole: myRole,
        guestRole: myRole === 'primary' ? 'paired' : 'primary',
        state,
        actorRole: myRole,
        finished: engine.isFinished(state),
        winnerIds: engine.getWinners(state),
      });
      try {
        await privateSpace.upsertSharedFeature(
          GAME_INVITE_RECORD_TYPE,
          inviteId,
          invite as unknown as Record<string, unknown>,
        );
        await privateSpace.upsertSharedFeature(
          GAME_MATCH_RECORD_TYPE,
          matchId,
          match as unknown as Record<string, unknown>,
        );
        startOnlineFromMatch(match, inviteId, myRole);
      } catch (err) {
        Alert.alert(
          'Invite Not Sent',
          err instanceof Error ? err.message : 'Check your connection and try again.',
        );
      }
    },
    [identity, myDeviceId, myDisplayName, myRole, partnerName, privateSpace, startOnlineFromMatch],
  );

  const handleRespondInvite = useCallback(
    async (invite: ReturnType<typeof listIncomingInvites>[number], accept: boolean) => {
      if (!myRole || !privateSpace?.upsertSharedFeature) return;
      const matchId = matchIdFromInvite(invite.inviteId);
      const match = matchRecordFor(matchId);
      if (!match || !accept) {
        if (match) {
          await privateSpace
            .upsertSharedFeature(
              GAME_MATCH_RECORD_TYPE,
              matchId,
              markMatchDeclined(match) as unknown as Record<string, unknown>,
            )
            .catch(() => undefined);
        }
        return;
      }
      const accepted = markMatchAccepted(match, myDeviceId ?? '');
      await privateSpace
        .upsertSharedFeature(
          GAME_MATCH_RECORD_TYPE,
          matchId,
          accepted as unknown as Record<string, unknown>,
        )
        .catch(() => undefined);
      startOnlineFromMatch({ ...match, acceptedBy: accepted.acceptedBy }, invite.inviteId, myRole);
    },
    [matchRecordFor, myDeviceId, myRole, privateSpace, startOnlineFromMatch],
  );

  const chooseGameToInvite = useCallback(() => {
    if (!myRole) {
      Alert.alert('Pair Phones First', 'Unlock your vault and link your partner phone to send a game invite.');
      return;
    }
    const picks = GAMES.filter((g) => g.implemented && g.id !== 'carrom_practice').slice(0, 6);
    Alert.alert(
      `Invite ${partnerName}`, `Hi ${partnerName}, choose a game to invite your partner.`,
      [
        ...picks.map((g) => ({ text: `${g.emoji} ${g.name}`, onPress: () => void handleInvitePartner(g, 'medium') })),
        { text: 'Cancel', style: 'cancel' as const },
      ],
    );
  }, [handleInvitePartner, myRole, partnerName]);

  const confirmExit = useCallback(() => {
    Alert.alert('Leave this game?', 'Your current match will be lost.', [
      { text: 'Keep Playing', style: 'cancel' },
      {
        text: 'Exit',
        style: 'destructive',
        onPress: () => {
          setSession(null);
          recordedRef.current = false;
        },
      },
    ]);
  }, []);

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMES.filter((game) => {
      if (category !== 'all' && game.category !== category) return false;
      if (!q) return true;
      return game.name.toLowerCase().includes(q) || game.tagline.toLowerCase().includes(q);
    });
  }, [query, category]);

  const recentGames = useMemo(
    () => store.recent.map((id) => getGame(id)).filter((g): g is GameDefinition => Boolean(g)),
    [store.recent],
  );
  const favoriteGames = useMemo(
    () => GAMES.filter((g) => store.favorites.includes(g.id)),
    [store.favorites],
  );
  const playableCount = useMemo(() => GAMES.filter((g) => g.implemented).length, []);

  // ---------- play view ----------
  if (session) {
    const game = getGame(session.gameId);
    const mySeatId = session.online
      ? seatIdForRole(session.online.myRole, session.online.hostRole)
      : 'p0';
    const view: GameView = session.engine.getView(session.state, mySeatId);
    const finished = session.engine.isFinished(session.state);
    const winners = session.engine.getWinners(session.state);
    const winnerNames = session.seats.filter((s) => winners.includes(s.id)).map((s) => s.name);
    const currentId = session.engine.getCurrentPlayerId(session.state);
    const myTurn = !finished && currentId === mySeatId;
    const boardCols = view.board?.cols ?? 0;
    const boardGap = boardCols >= 12 ? 1 : 8;
    const boardWidth = boardCols >= 12 ? width - 16 : Math.min(width - 48, 360);
    const cellSize =
      boardCols > 0 ? Math.floor((boardWidth - (boardCols - 1) * boardGap) / boardCols) : 0;

    return (
      <LinearGradient colors={['#120422', '#1D0733', '#0B0116']} style={styles.root}>
        <ScrollView
          contentContainerStyle={[
            styles.playContent,
            { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.playHeader}>
            <TouchableOpacity onPress={confirmExit} style={styles.iconBtn} accessibilityLabel="Exit game">
              <Ionicons name="close" size={22} color="#FFEBF6" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.playTitle} numberOfLines={1}>
                {game?.emoji} {game?.name}
              </Text>
              <Text style={styles.playSub}>
                {session.online
                  ? `Online with ${partnerName} · ${session.online.acceptedBy ? 'Connected' : 'Invite sent'}`
                  : `Local practice vs ${session.seats.filter((s) => s.isBot).map((s) => s.name).join(' & ') || 'Bot'} · ${DIFFICULTY_LABEL[session.difficulty]}`}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (session.online && game) {
                  Alert.alert('New Online Match?', `This will send a new invite to ${partnerName}.`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Invite Again', onPress: () => void handleInvitePartner(game, session.difficulty) },
                  ]);
                  return;
                }
                Alert.alert('Restart match?', 'The current match will start again.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Restart',
                    onPress: () =>
                      startSession(session.gameId, session.difficulty, session.practice, session.seats.length > 2 ? 2 : 1),
                  },
                ]);
              }}
              style={styles.iconBtn}
              accessibilityLabel="Restart match"
            >
              <Ionicons name="refresh" size={20} color="#FFEBF6" />
            </TouchableOpacity>
          </View>

          <View style={styles.scoreRow}>
            {view.scores.map((score) => {
              const name = session.seats.find((s) => s.id === score.label)?.name ?? score.label;
              return (
                <View
                  key={score.label}
                  style={[
                    styles.scoreCard,
                    score.active && styles.scoreCardActive,
                    score.winner && styles.scoreCardWinner,
                  ]}
                >
                  <Text style={styles.scoreName} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={styles.scoreValue}>{score.value}</Text>
                </View>
              );
            })}
          </View>

          <View style={styles.statusCard}>
            <Text style={styles.headline}>{view.headline}</Text>
            <Text style={styles.prompt}>{view.prompt}</Text>
            {view.info ? <Text style={styles.infoText}>{view.info}</Text> : null}
          </View>

          {view.board ? (
            <View
              style={[
                styles.boardWrap,
                {
                  width: boardCols * cellSize + (boardCols - 1) * boardGap,
                  gap: boardGap,
                },
              ]}
            >
              {view.board.cells.map((cell, idx) => {
                const tone = TONE_COLORS[cell.tone ?? 'muted'] ?? TONE_COLORS.muted;
                return (
                  <Pressable
                    key={idx}
                    disabled={cell.disabled || !cell.action}
                    onPress={() => cell.action && handleAction(cell.action)}
                    style={[
                      styles.boardCell,
                      {
                        width: cellSize,
                        height: cellSize,
                        backgroundColor: tone.bg,
                        borderColor: tone.border,
                        borderRadius: boardCols >= 12 ? 4 : 14,
                        borderWidth: boardCols >= 12 ? 0.5 : 1.5,
                        opacity: cell.disabled && !cell.label ? 0.6 : 1,
                      },
                      cell.tone === 'hidden' && cell.label ? { borderColor: 'rgba(255,143,199,0.5)' } : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.boardCellText,
                        {
                          color: tone.text,
                          fontSize:
                            cellSize >= 80
                              ? 30
                              : cellSize >= 62
                                ? 22
                                : cellSize >= 40
                                  ? 16
                                  : Math.max(7, Math.floor(cellSize * 0.55)),
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {cell.label}
                    </Text>
                    {cell.sub ? <Text style={styles.boardCellSub}>{cell.sub}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {view.choices ? (
            <View style={styles.choiceGrid}>
              {view.choices.map((choice, idx) => (
                <TouchableOpacity
                  key={`${choice.label}-${idx}`}
                  disabled={choice.disabled}
                  onPress={() => handleAction(choice.action)}
                  style={[styles.choiceBtn, choice.disabled && { opacity: 0.55 }]}
                >
                  <Text style={styles.choiceText}>{choice.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {view.buttons ? (
            <View style={styles.buttonRow}>
              {view.buttons.map((btn, idx) => (
                <TouchableOpacity
                  key={`${btn.label}-${idx}`}
                  disabled={btn.disabled}
                  onPress={() => handleAction(btn.action)}
                  style={[
                    styles.actionBtn,
                    btn.kind === 'secondary' && styles.actionBtnSecondary,
                    btn.disabled && { opacity: 0.45 },
                  ]}
                >
                  <Text style={styles.actionBtnText}>{btn.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {!finished && !myTurn ? (
            <Text style={styles.waitingText}>
              {session.online
                ? session.online.acceptedBy
                  ? `Waiting for ${partnerName}'s move…`
                  : `Waiting for ${partnerName} to join…`
                : 'Bot is thinking…'}
            </Text>
          ) : null}

          {finished ? (
            <View style={styles.resultCard}>
              <Text style={styles.resultEmoji}>{winners.includes(mySeatId) ? '🏆' : winners.length ? '🎮' : '🤝'}</Text>
              <Text style={styles.resultTitle}>
                {winners.length === 0 ? "It's a draw!" : winners.includes(mySeatId) ? 'You win!' : `${winnerNames.join(' & ')} wins!`}
              </Text>
              <Text style={styles.resultSub}>
                {game?.name} · {session.online ? `Online with ${partnerName}` : session.practice ? 'Practice' : DIFFICULTY_LABEL[session.difficulty]}
              </Text>
              <View style={styles.buttonRow}>
                <TouchableOpacity
                  style={[styles.actionBtn, { flex: 1 }]}
                  onPress={() => {
                    if (session.online && game) {
                      void handleInvitePartner(game, session.difficulty);
                    } else {
                      startSession(session.gameId, session.difficulty, session.practice, session.seats.length > 2 ? 2 : 1);
                    }
                  }}
                >
                  <Text style={styles.actionBtnText}>{session.online ? 'Invite Rematch' : 'Rematch'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.actionBtnSecondary, { flex: 1 }]}
                  onPress={() => {
                    setSession(null);
                    recordedRef.current = false;
                  }}
                >
                  <Text style={styles.actionBtnText}>Back to Games</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </ScrollView>
      </LinearGradient>
    );
  }

  // ---------- home view ----------
  return (
    <LinearGradient colors={['#120422', '#1D0733', '#0B0116']} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={22} color="#FFEBF6" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Arya Games</Text>
            <Text style={styles.subtitle}>
              {playableCount} of {GAMES.length} games playable now · more engines in the next batch
            </Text>
          </View>
        </View>

        <View style={styles.playWithRow}>
          <TouchableOpacity style={styles.playWithCard} onPress={chooseGameToInvite}>
            <Text style={styles.playWithEmoji}>💌</Text>
            <Text style={styles.playWithTitle}>Play With {myRole === 'primary' ? 'Arya' : 'Anup'}</Text>
            <Text style={styles.playWithSub}>Send an encrypted invite</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.playWithCard}
            onPress={() => {
              const latest = sharedRecords
                .filter((r) => r.recordType === GAME_INVITE_RECORD_TYPE && !r.deletedAt)
                .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
              if (!latest) {
                Alert.alert('No Game Invites', 'When your partner sends an invite, it will appear here.');
                return;
              }
              Alert.alert('Game Invites', incomingInvites.length ? 'Open the invite list below to accept or decline.' : 'No new invites from your partner right now.');
            }}
          >
            <Text style={styles.playWithEmoji}>📩</Text>
            <Text style={styles.playWithTitle}>Game Invites</Text>
            <Text style={styles.playWithSub}>
              {incomingInvites.length > 0 ? `${incomingInvites.length} waiting for you` : 'None waiting'}
            </Text>
          </TouchableOpacity>
        </View>

        {incomingInvites.length > 0 ? (
          <>
            <Text style={styles.sectionLbl}>INVITES FOR YOU</Text>
            <View style={{ gap: 8, marginBottom: 8 }}>
              {incomingInvites.map((inv) => {
                const invGame = getGame(inv.gameId);
                return (
                  <View key={inv.inviteId} style={styles.inviteCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.inviteTitle} numberOfLines={1}>
                        {invGame?.emoji ?? '🎮'} {inv.gameName}
                      </Text>
                      <Text style={styles.inviteSub}>
                        From {inv.hostName} · tap Accept to play
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.inviteAccept}
                      onPress={() => void handleRespondInvite(inv, true)}
                      accessibilityLabel={`Accept ${inv.gameName} invite`}
                    >
                      <Text style={styles.inviteAcceptText}>Accept</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.inviteDecline}
                      onPress={() => void handleRespondInvite(inv, false)}
                      accessibilityLabel={`Decline ${inv.gameName} invite`}
                    >
                      <Text style={styles.inviteDeclineText}>No</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color="#B58CB2" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search games…"
            placeholderTextColor="#956F92"
            style={styles.searchInput}
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={17} color="#B58CB2" />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {GAME_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                onPress={() => setCategory(cat.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {cat.emoji} {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {recentGames.length > 0 && !query.trim() && category === 'all' ? (
          <>
            <Text style={styles.sectionLbl}>RECENTLY PLAYED</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentRow}>
              {recentGames.map((game) => (
                <TouchableOpacity key={game.id} style={styles.recentCard} onPress={() => setDetailGame(game)}>
                  <Text style={styles.recentEmoji}>{game.emoji}</Text>
                  <Text style={styles.recentName} numberOfLines={1}>
                    {game.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        ) : null}

        {favoriteGames.length > 0 && !query.trim() && category === 'all' ? (
          <>
            <Text style={styles.sectionLbl}>FAVOURITES</Text>
            <View style={styles.gameList}>
              {favoriteGames.map((game) => renderGameCard(game))}
            </View>
          </>
        ) : null}

        <Text style={styles.sectionLbl}>
          {category === 'all' ? 'ALL GAMES' : GAME_CATEGORIES.find((c) => c.id === category)?.label.toUpperCase()}
        </Text>
        {filteredGames.length === 0 ? (
          <Text style={styles.emptyText}>No game matches your search.</Text>
        ) : (
          <View style={styles.gameList}>{filteredGames.map((game) => renderGameCard(game))}</View>
        )}
      </ScrollView>

      {detailGame ? renderDetailModal(detailGame) : null}
    </LinearGradient>
  );

  function renderGameCard(game: GameDefinition) {
    const fav = store.favorites.includes(game.id);
    const stat = store.stats[game.id];
    const modeLabel = GAME_MODE_INFO[game.modes[0]]?.label ?? 'Anup vs Arya';
    return (
      <TouchableOpacity
        key={game.id}
        activeOpacity={0.88}
        style={styles.gameCard}
        onPress={() => {
          setDifficultiesReset();
          setShowDetailRules(false);
          setDetailGame(game);
        }}
      >
        <LinearGradient colors={[game.colors[0], game.colors[1]]} style={styles.gameArt}>
          <Text style={styles.gameArtEmoji}>{game.emoji}</Text>
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <Text style={styles.gameName} numberOfLines={1}>
            {game.name}
          </Text>
          <Text style={styles.gameTagline} numberOfLines={1}>
            {game.tagline}
          </Text>
          <Text style={styles.gameMeta} numberOfLines={1}>
            {game.modes.length} mode{game.modes.length > 1 ? 's' : ''} · {modeLabel}
            {stat ? ` · ${stat.won}W/${stat.played}P` : ''}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => toggleFavorite(game.id)}
          style={styles.favBtn}
          accessibilityLabel={fav ? `Remove ${game.name} from favourites` : `Add ${game.name} to favourites`}
        >
          <Ionicons name={fav ? 'star' : 'star-outline'} size={20} color={fav ? '#FDE047' : '#B58CB2'} />
        </TouchableOpacity>
        <View style={[styles.statusDot, game.implemented ? styles.statusDotPlayable : styles.statusDotSoon]} />
      </TouchableOpacity>
    );
  }

  function setDifficultiesReset() {
    setDifficulty('medium');
    setBotCount(1);
  }

  function renderDetailModal(game: GameDefinition) {
    const stat = store.stats[game.id];
    return (
      <View style={styles.modalOverlay}>
        <View style={[styles.modalCard, { marginBottom: Math.max(insets.bottom, 12) }]}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.modalHeader}>
              <LinearGradient colors={[game.colors[0], game.colors[1]]} style={styles.modalArt}>
                <Text style={{ fontSize: 30 }}>{game.emoji}</Text>
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{game.name}</Text>
                <Text style={styles.modalTagline}>{game.tagline}</Text>
              </View>
              <TouchableOpacity onPress={() => setDetailGame(null)} style={styles.iconBtn} accessibilityLabel="Close">
                <Ionicons name="close" size={20} color="#FFEBF6" />
              </TouchableOpacity>
            </View>

            <View style={styles.modeList}>
              {game.modes.map((modeId) => (
                <View key={modeId} style={styles.modePill}>
                  <Text style={styles.modeText}>{GAME_MODE_INFO[modeId].label}</Text>
                </View>
              ))}
            </View>

            <View style={styles.howCard}>
              <Text style={styles.howTitle}>How to Play</Text>
              <Text style={styles.howObjective}>{game.howToPlay.objective}</Text>
              {showDetailRules ? (
                <View style={{ gap: 6 }}>
                  {game.howToPlay.rules.map((rule, i) => (
                    <Text key={i} style={styles.howLine}>
                      {i + 1}. {rule}
                    </Text>
                  ))}
                  <Text style={styles.howLine}>Controls: {game.howToPlay.controls}</Text>
                  <Text style={styles.howLine}>Scoring: {game.howToPlay.scoring}</Text>
                  <Text style={styles.howLine}>Turn order: {game.howToPlay.turnOrder}</Text>
                  <Text style={styles.howLine}>Legal actions: {game.howToPlay.legalActions}</Text>
                  <Text style={styles.howLine}>Winning: {game.howToPlay.winning}</Text>
                  <Text style={styles.howLine}>Special mechanics: {game.howToPlay.special}</Text>
                  {game.howToPlay.steps.map((step, i) => (
                    <Text key={`s-${i}`} style={styles.howStep}>
                      Step {i + 1}: {step}
                    </Text>
                  ))}
                </View>
              ) : (
                <Text style={styles.howLine}>
                  {game.howToPlay.rules[0]} {game.howToPlay.winning}
                </Text>
              )}
              <TouchableOpacity onPress={() => setShowDetailRules((v) => !v)}>
                <Text style={styles.howToggle}>{showDetailRules ? 'Show less' : 'Show full rules & steps'}</Text>
              </TouchableOpacity>
            </View>

            {!game.implemented ? (
              <View style={styles.soonCard}>
                <Ionicons name="construct-outline" size={18} color="#FDE047" />
                <Text style={styles.soonText}>
                  {game.name} engine is in the next games batch. Its rules and modes are registered, but you cannot
                  play it yet.
                </Text>
              </View>
            ) : (
              <>
                <Text style={styles.sectionLbl}>BOT DIFFICULTY (LOCAL PRACTICE)</Text>
                <View style={styles.diffRow}>
                  {DIFFICULTIES.map((d) => (
                    <TouchableOpacity
                      key={d}
                      onPress={() => setDifficulty(d)}
                      style={[styles.diffBtn, difficulty === d && styles.diffBtnActive]}
                    >
                      <Text style={[styles.diffText, difficulty === d && styles.diffTextActive]}>
                        {DIFFICULTY_LABEL[d]}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {game.modes.includes('duo_bots2') ? (
                  <View style={styles.diffRow}>
                    <TouchableOpacity
                      onPress={() => setBotCount(1)}
                      style={[styles.diffBtn, botCount === 1 && styles.diffBtnActive]}
                    >
                      <Text style={[styles.diffText, botCount === 1 && styles.diffTextActive]}>vs Bot 1</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setBotCount(2)}
                      style={[styles.diffBtn, botCount === 2 && styles.diffBtnActive]}
                    >
                      <Text style={[styles.diffText, botCount === 2 && styles.diffTextActive]}>vs Bot 1 + Bot 2</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                <View style={styles.buttonRow}>
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.actionBtnSecondary, { flex: 1 }]}
                    onPress={() => startSession(game.id, difficulty, true, botCount)}
                  >
                    <Text style={styles.actionBtnText}>Try Practice</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionBtn, { flex: 1 }]}
                    onPress={() => startSession(game.id, difficulty, false, botCount)}
                  >
                    <Text style={styles.actionBtnText}>Got It — Play</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            <TouchableOpacity
              style={styles.inviteBtn}
              onPress={() => void handleInvitePartner(game, difficulty)}
            >
              <Ionicons name="paper-plane-outline" size={16} color="#FFB2DA" />
              <Text style={styles.inviteText}>
                {myRole ? `Invite ${partnerName} (online, encrypted)` : 'Link partner phone to invite online'}
              </Text>
            </TouchableOpacity>

            {stat ? (
              <Text style={styles.statLine}>
                Your record: {stat.played} played · {stat.won} won
              </Text>
            ) : null}

            {store.history.filter((h) => h.gameId === game.id).length > 0 ? (
              <Text style={styles.statLine}>
                Last match: {store.history.find((h) => h.gameId === game.id)?.result} ·{' '}
                {new Date(store.history.find((h) => h.gameId === game.id)?.at ?? Date.now()).toLocaleDateString()}
              </Text>
            ) : null}
          </ScrollView>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16 },
  playContent: { paddingHorizontal: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,143,199,0.25)',
  },
  title: { color: '#FFF4FA', fontSize: 22, fontWeight: '800' },
  subtitle: { color: '#C7A3C4', fontSize: 12, marginTop: 2 },
  playWithRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  playWithCard: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(217,45,138,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,143,199,0.30)',
  },
  inviteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(217,45,138,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,143,199,0.30)',
  },
  inviteTitle: { color: '#FFF4FA', fontSize: 13.5, fontWeight: '800' },
  inviteSub: { color: '#C7A3C4', fontSize: 11.5, marginTop: 2 },
  inviteAccept: {
    backgroundColor: '#D92D8A',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  inviteAcceptText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  inviteDecline: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  inviteDeclineText: { color: '#FCA5A5', fontSize: 12, fontWeight: '700' },
  playWithEmoji: { fontSize: 20 },
  playWithTitle: { color: '#FFF4FA', fontSize: 14, fontWeight: '800', marginTop: 4 },
  playWithSub: { color: '#C7A3C4', fontSize: 11.5, marginTop: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, color: '#FFF4FA', fontSize: 14, paddingVertical: 0 },
  chipRow: { gap: 8, paddingVertical: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  chipActive: { backgroundColor: '#D92D8A', borderColor: '#FF8FC7' },
  chipText: { color: '#D9BFD9', fontSize: 12.5, fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF' },
  sectionLbl: {
    color: '#C7A3C4',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginTop: 14,
    marginBottom: 8,
  },
  recentRow: { gap: 10, paddingBottom: 4 },
  recentCard: {
    width: 104,
    padding: 10,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  recentEmoji: { fontSize: 24 },
  recentName: { color: '#FFF4FA', fontSize: 11.5, fontWeight: '700', marginTop: 4 },
  gameList: { gap: 8 },
  gameCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  gameArt: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  gameArtEmoji: { fontSize: 26 },
  gameName: { color: '#FFF4FA', fontSize: 15, fontWeight: '800' },
  gameTagline: { color: '#C7A3C4', fontSize: 12, marginTop: 1 },
  gameMeta: { color: '#9E86A8', fontSize: 11, marginTop: 2 },
  favBtn: { padding: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusDotPlayable: { backgroundColor: '#5EEAD4' },
  statusDotSoon: { backgroundColor: '#7E5A82' },
  emptyText: { color: '#C7A3C4', fontSize: 13, paddingVertical: 14 },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(5,1,10,0.78)',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
  },
  modalCard: {
    maxHeight: '88%',
    borderRadius: 22,
    padding: 16,
    backgroundColor: '#190730',
    borderWidth: 1,
    borderColor: 'rgba(255,143,199,0.28)',
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  modalArt: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { color: '#FFF4FA', fontSize: 19, fontWeight: '800' },
  modalTagline: { color: '#C7A3C4', fontSize: 12.5, marginTop: 2 },
  modeList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  modePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(94,234,212,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(94,234,212,0.30)',
  },
  modeText: { color: '#A7F3E4', fontSize: 11, fontWeight: '700' },
  howCard: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    gap: 6,
    marginBottom: 6,
  },
  howTitle: { color: '#FFF4FA', fontSize: 14, fontWeight: '800' },
  howObjective: { color: '#FFD1E8', fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  howLine: { color: '#D9BFD9', fontSize: 12, lineHeight: 18 },
  howStep: { color: '#A7F3E4', fontSize: 12, lineHeight: 18 },
  howToggle: { color: '#FF8FC7', fontSize: 12.5, fontWeight: '700', marginTop: 2 },
  soonCard: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(253,224,71,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.25)',
    marginTop: 8,
    marginBottom: 6,
  },
  soonText: { flex: 1, color: '#FDE68A', fontSize: 12, lineHeight: 17 },
  diffRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  diffBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  diffBtnActive: { backgroundColor: '#D92D8A', borderColor: '#FF8FC7' },
  diffText: { color: '#D9BFD9', fontSize: 12.5, fontWeight: '700' },
  diffTextActive: { color: '#FFFFFF' },
  buttonRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  actionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: '#D92D8A',
    shadowColor: '#FF4B9E',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  actionBtnSecondary: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,143,199,0.35)',
  },
  actionBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  inviteBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(217,45,138,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,143,199,0.25)',
  },
  inviteText: { color: '#FFB2DA', fontSize: 12, fontWeight: '700', flexShrink: 1 },
  statLine: { color: '#9E86A8', fontSize: 11.5, marginTop: 8 },
  playHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  playTitle: { color: '#FFF4FA', fontSize: 18, fontWeight: '800' },
  playSub: { color: '#C7A3C4', fontSize: 11.5, marginTop: 1 },
  scoreRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  scoreCard: {
    flexGrow: 1,
    minWidth: 88,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  scoreCardActive: { borderColor: '#FF8FC7', backgroundColor: 'rgba(217,45,138,0.16)' },
  scoreCardWinner: { borderColor: '#5EEAD4', backgroundColor: 'rgba(94,234,212,0.14)' },
  scoreName: { color: '#D9BFD9', fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  scoreValue: { color: '#FFF4FA', fontSize: 14, fontWeight: '800', marginTop: 2 },
  statusCard: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    marginBottom: 12,
    gap: 4,
  },
  headline: { color: '#FFF4FA', fontSize: 16, fontWeight: '800' },
  prompt: { color: '#D9BFD9', fontSize: 12.5, lineHeight: 18 },
  infoText: { color: '#FFD1E8', fontSize: 14, fontWeight: '700', marginTop: 4, lineHeight: 21 },
  boardWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'center', marginBottom: 12 },
  boardCell: {
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  boardCellText: { fontWeight: '800' },
  boardCellSub: { color: '#E8D5EC', fontSize: 10, marginTop: 2 },
  choiceGrid: { gap: 8, marginBottom: 10 },
  choiceBtn: {
    paddingVertical: 15,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,143,199,0.45)',
    alignItems: 'center',
    shadowColor: '#FF4B9E',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  choiceText: { color: '#FFF4FA', fontSize: 14.5, fontWeight: '700' },
  waitingText: { color: '#C7A3C4', fontSize: 12, textAlign: 'center', marginTop: 8 },
  resultCard: {
    marginTop: 14,
    padding: 16,
    borderRadius: 18,
    alignItems: 'center',
    backgroundColor: 'rgba(94,234,212,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(94,234,212,0.32)',
  },
  resultEmoji: { fontSize: 34 },
  resultTitle: { color: '#FFF4FA', fontSize: 20, fontWeight: '800', marginTop: 6 },
  resultSub: { color: '#C7A3C4', fontSize: 12.5, marginTop: 3 },
});
