import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { PRIMARY_PERMANENT_DISPLAY_NAME } from '@/services/sync/privateSpaceModel';
import { isVaultSyncConfigured } from '@/modules/private-vault/VaultSyncService';
import {
  acceptGameInvite,
  ackGameInvite,
  cancelGameInvite,
  confirmGameRoomReady,
  createGameInvite,
  declineGameInvite,
  listGameInvites,
  makeIdempotencyKey,
  syncGameRoom,
  type GameInviteRow,
  type GameRoomRow,
} from '@/services/games/gameRoomService';
import {
  buildInviteEventFingerprint,
  describeMatchStage,
  isActiveMatchHandshake,
  shouldEnterGameScreen,
  type MatchLifecycleState,
} from '@/services/games/matchStateMachine';
import { applyRoomPaletteIfNewer } from '@/services/games/gamePaletteStore';
import {
  parseMatchPalettePayload,
  type TunedPuckPaletteId,
} from '@/services/games/gamePuckPalettes';
import {
  CARROM_MODES,
  type CarromGameState,
  type CarromMode,
  type CarromSeat,
} from '@/services/carrom/carromEngine';

export type ArcadeInviteGame =
  | 'carrom'
  | 'ludo'
  | 'snakes'
  | 'rope'
  | 'dots'
  | 'connect4'
  | 'cardmatch'
  | 'tictactoe'
  | 'airhockey'
  | 'chess';
type NonCarromArcadeGame = Exclude<ArcadeInviteGame, 'carrom'>;

export const GAME_LABELS: Record<ArcadeInviteGame, string> = {
  carrom: 'Carrom',
  ludo: 'Ludo',
  snakes: 'Snakes & Ladders',
  rope: 'Pull the Rope',
  dots: 'Dots & Boxes',
  connect4: 'Connect 4',
  cardmatch: 'Memory Cards',
  tictactoe: 'Tic-Tac-Toe',
  airhockey: 'Air Hockey',
  chess: 'Chess',
};

const NON_CARROM_GAMES: NonCarromArcadeGame[] = [
  'ludo',
  'snakes',
  'rope',
  'dots',
  'connect4',
  'cardmatch',
  'tictactoe',
  'airhockey',
  'chess',
];

function isNonCarromGame(v: unknown): v is NonCarromArcadeGame {
  return typeof v === 'string' && NON_CARROM_GAMES.includes(v as NonCarromArcadeGame);
}

function isArcadeGame(v: unknown): v is ArcadeInviteGame {
  return v === 'carrom' || isNonCarromGame(v);
}

export interface CarromInvite {
  inviteId?: string;
  matchId: string;
  game?: ArcadeInviteGame;
  mode: CarromMode;
  subMode?: string;
  label?: string;
  status?: MatchLifecycleState;
  fromDeviceId: string;
  fromName: string;
  sentAtMs: number;
}

export interface CarromOnlineMatch {
  matchId: string;
  inviteId?: string;
  roomCode?: string;
  mode: CarromMode;
  localSeat: CarromSeat;
  hostDeviceId: string;
  hostName: string;
  guestDeviceId: string;
  guestName: string;
  authoritativeRoom?: GameRoomRow;
}

export interface CarromEmoteEvent {
  id: string;
  matchId: string;
  emoji: string;
  fromName: string;
  fromSeat: CarromSeat;
  atMs: number;
}

export interface CarromShotEvent {
  matchId: string;
  shotId?: string;
  seq: number;
  seat: CarromSeat;
  strikerX: number;
  vx: number;
  vy: number;
  sentAtMs?: number;
  strikerId?: string;
  puckId?: string;
}

export interface CarromCosmeticsEvent {
  matchId: string;
  seat: CarromSeat;
  strikerId: string;
  puckId: string;
  arenaId?: string;
  rev: number;
}

export interface CarromBoardSyncEvent {
  matchId: string;
  state: CarromGameState;
}

export interface CarromStrikerMoveEvent {
  matchId: string;
  seat: CarromSeat;
  strikerX: number;
}

export interface CarromAimPreviewEvent {
  matchId: string;
  seat: CarromSeat;
  aimDx: number;
  aimDy: number;
  powerRatio: number;
  active: boolean;
  strikerX?: number;
}

export interface CarromPaletteEvent {
  type: 'palette_changed';
  paletteId: TunedPuckPaletteId;
  swapped: boolean;
  matchId?: string;
  roomId?: string;
  rev?: number;
}

const INVITE_PREFIX = '[CARROM_INVITE:';

export function formatCarromInviteMessage(
  matchId: string,
  mode: CarromMode,
  game: ArcadeInviteGame = 'carrom',
  subModeLabel?: string,
  subMode?: string,
): string {
  const label =
    subModeLabel ||
    (game === 'carrom'
      ? CARROM_MODES.find((m) => m.id === mode)?.title ?? 'Carrom'
      : GAME_LABELS[game]);
  const encodedSub = subMode ? `:${subMode}` : '';
  return `${INVITE_PREFIX}${matchId}:${mode}:${game}${encodedSub}] Let's play ${label}! Tap Accept to join my match.`;
}

export function parseCarromInviteMessage(
  text: string,
): { matchId: string; mode: CarromMode; game: ArcadeInviteGame; subMode?: string; label: string } | null {
  if (!text || !text.startsWith(INVITE_PREFIX)) return null;
  const endIdx = text.indexOf(']');
  if (endIdx === -1) return null;
  const inner = text.slice(INVITE_PREFIX.length, endIdx);
  const parts = inner.split(':');
  if (parts.length < 2) return null;
  const matchId = parts[0]?.trim();
  const modeRaw = parts[1]?.trim();
  const gameRaw = parts[2]?.trim();
  const subModeRaw = parts[3]?.trim() || undefined;
  if (!matchId) return null;
  const game: ArcadeInviteGame = isNonCarromGame(gameRaw) ? gameRaw : 'carrom';
  const mode: CarromMode =
    modeRaw === 'carrom' || modeRaw === 'freestyle' || modeRaw === 'disc_pool'
      ? modeRaw
      : 'disc_pool';
  const label =
    game === 'carrom'
      ? CARROM_MODES.find((m) => m.id === mode)?.title ?? 'Carrom'
      : GAME_LABELS[game];
  return { matchId, mode, game, subMode: subModeRaw, label };
}

interface CarromMatchHandlers {
  onRemoteStrikerMove?: (ev: CarromStrikerMoveEvent) => void;
  onRemoteAimPreview?: (ev: CarromAimPreviewEvent) => void;
  onRemoteShot?: (ev: CarromShotEvent) => void;
  onRemoteBoardSync?: (ev: CarromBoardSyncEvent) => void;
  onRemoteCosmetics?: (ev: CarromCosmeticsEvent) => void;
  onRemotePaletteChange?: (ev: CarromPaletteEvent) => void;
  onRemoteEmote?: (ev: CarromEmoteEvent) => void;
  onRemoteRematch?: (matchId: string, mode: CarromMode) => void;
  onRemoteLeave?: (matchId: string, fromName: string) => void;
}

interface CarromContextValue {
  incomingInvite: CarromInvite | null;
  outgoingInvite: CarromInvite | null;
  activeOnlineMatch: CarromOnlineMatch | null;
  getEnteredRoom: (roomId: string) => GameRoomRow | null;
  matchStage: MatchLifecycleState;
  inviteBusy: boolean;
  inviteFeedback: string | null;
  refreshAuthoritativeInvites: () => Promise<void>;
  sendInvite: (mode: CarromMode, alsoSendChat?: boolean) => Promise<boolean>;
  sendGameInvite: (game: ArcadeInviteGame, subMode: string, label: string) => Promise<boolean>;
  broadcastGameState: (game: NonCarromArcadeGame, matchId: string, state: Record<string, unknown>) => void;
  registerGameStateListener: (
    game: NonCarromArcadeGame,
    listener: (matchId: string, state: Record<string, unknown>) => void,
  ) => () => void;
  cancelOutgoingInvite: () => void;
  acceptIncomingInvite: (overrideInvite?: CarromInvite) => void;
  declineIncomingInvite: () => void;
  clearActiveOnlineMatch: (notifyPartner?: boolean) => void;
  sendStrikerMove: (matchId: string, seat: CarromSeat, strikerX: number) => void;
  sendAimPreview: (ev: CarromAimPreviewEvent) => void;
  sendShot: (ev: CarromShotEvent) => void;
  sendBoardSync: (ev: CarromBoardSyncEvent) => void;
  sendCosmetics: (ev: CarromCosmeticsEvent) => void;
  sendPaletteChange: (ev: Omit<CarromPaletteEvent, 'type'> & { type?: 'palette_changed' }) => void;
  sendEmote: (matchId: string, seat: CarromSeat, emoji: string) => void;
  sendRematch: (matchId: string, mode: CarromMode) => void;
  registerMatchHandlers: (handlers: CarromMatchHandlers) => () => void;
}

const CarromContext = createContext<CarromContextValue | null>(null);

const INVITE_TTL_MS = 90_000;
const HANDSHAKE_POLL_MS = 900;
const READY_RETRY_COOLDOWN_MS = 2500;
const HANDSHAKE_STUCK_TIMEOUT_MS = 20_000;

function toCarromMode(raw: string): CarromMode {
  return raw === 'carrom' || raw === 'freestyle' || raw === 'disc_pool' ? raw : 'disc_pool';
}

function makeLegacyMatchId(): string {
  return `cm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function CarromProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const privateSpace = useOptionalPrivateSpace();

  const [incomingInvite, setIncomingInvite] = useState<CarromInvite | null>(null);
  const [outgoingInvite, setOutgoingInvite] = useState<CarromInvite | null>(null);
  const [activeOnlineMatch, setActiveOnlineMatch] = useState<CarromOnlineMatch | null>(null);
  const [matchStage, setMatchStage] = useState<MatchLifecycleState>('IDLE');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);

  const handlersRef = useRef<Set<CarromMatchHandlers>>(new Set());
  const gameStateListenersRef = useRef<
    Record<NonCarromArcadeGame, Set<(matchId: string, state: Record<string, unknown>) => void>>
  >({
    ludo: new Set(),
    snakes: new Set(),
    rope: new Set(),
    dots: new Set(),
    connect4: new Set(),
    cardmatch: new Set(),
    tictactoe: new Set(),
    airhockey: new Set(),
    chess: new Set(),
  });
  const outgoingRef = useRef<CarromInvite | null>(null);
  outgoingRef.current = outgoingInvite;
  const incomingRef = useRef<CarromInvite | null>(null);
  incomingRef.current = incomingInvite;
  const activeMatchRef = useRef<CarromOnlineMatch | null>(null);
  activeMatchRef.current = activeOnlineMatch;
  const matchStageRef = useRef<MatchLifecycleState>(matchStage);
  matchStageRef.current = matchStage;

  // Deduplication guards so both devices enter each match_id EXACTLY ONCE
  const enteredRoomIdsRef = useRef<Set<string>>(new Set());
  const enteredRoomsByIdRef = useRef<Map<string, GameRoomRow>>(new Map());
  const ackedInviteIdsRef = useRef<Set<string>>(new Set());
  const readiedRoomAtRef = useRef<Map<string, number>>(new Map());
  const seenEventFpRef = useRef<Set<string>>(new Set());
  const pollingBusyRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const sendBusyRef = useRef(false);

  const vaultId = privateSpace?.identity?.vaultId ?? null;
  const deviceId = privateSpace?.identity?.deviceId ?? null;

  const myDisplayName = useMemo(() => {
    const id = privateSpace?.identity;
    if (id?.role === 'primary') return PRIMARY_PERMANENT_DISPLAY_NAME;
    return (
      privateSpace?.myDisplayName?.trim() ||
      privateSpace?.pairIdentity?.pairedPermanentName ||
      'Arya'
    );
  }, [privateSpace?.identity, privateSpace?.myDisplayName, privateSpace?.pairIdentity?.pairedPermanentName]);

  const enterAuthoritativeMatch = useCallback(
    (room: GameRoomRow, myId: string) => {
      enteredRoomsByIdRef.current.set(room.id, room);
      if (enteredRoomIdsRef.current.has(room.id)) return;
      enteredRoomIdsRef.current.add(room.id);

      const localSeat: CarromSeat = room.host_device_id.toLowerCase() === myId.toLowerCase() ? 0 : 1;
      const game: ArcadeInviteGame = isArcadeGame(room.game_type) ? room.game_type : 'carrom';
      const mode = toCarromMode(room.mode);

      setIncomingInvite(null);
      setOutgoingInvite(null);
      setInviteBusy(false);
      setMatchStage('GAME_STARTED');
      setInviteFeedback(`Match ready! Launching ${GAME_LABELS[game]}…`);

      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }

      if (game !== 'carrom') {
        router.push({
          pathname: `/${game}`,
          params: {
            matchId: room.id,
            roomCode: room.room_code,
            mode: room.mode || (game === 'dots' ? '6' : 'duel'),
            seat: String(localSeat),
          },
        } as never);
        return;
      }

      setActiveOnlineMatch({
        matchId: room.id,
        inviteId: room.invite_id ?? undefined,
        roomCode: room.room_code,
        mode,
        localSeat,
        hostDeviceId: room.host_device_id,
        hostName: room.host_name,
        guestDeviceId: room.guest_device_id ?? 'partner',
        guestName: room.guest_name ?? 'Partner',
        authoritativeRoom: room,
      });
      router.push('/carrom' as never);
    },
    [router],
  );

  const confirmReadyForRoom = useCallback(
    async (room: GameRoomRow, vId: string, dId: string) => {
      if (shouldEnterGameScreen({
        roomStatus: room.status,
        matchStage: room.match_stage,
        hostReady: room.host_ready,
        guestReady: room.guest_ready,
        hostDeviceId: room.host_device_id,
        guestDeviceId: room.guest_device_id,
      })) {
        enterAuthoritativeMatch(room, dId);
        return;
      }

      const lastReadyAt = readiedRoomAtRef.current.get(room.id) ?? 0;
      if (Date.now() - lastReadyAt < READY_RETRY_COOLDOWN_MS) return;
      readiedRoomAtRef.current.set(room.id, Date.now());
      setMatchStage('BOTH_PLAYERS_JOINED');
      setInviteFeedback('Both joined! Launching match…');
      try {
        const res = await confirmGameRoomReady({
          vaultId: vId,
          deviceId: dId,
          roomId: room.id,
        });
        if (res.started || shouldEnterGameScreen({
          roomStatus: res.room.status,
          matchStage: res.room.match_stage,
          hostReady: res.room.host_ready,
          guestReady: res.room.guest_ready,
          hostDeviceId: res.room.host_device_id,
          guestDeviceId: res.room.guest_device_id,
        })) {
          enterAuthoritativeMatch(res.room, dId);
        } else {
          setMatchStage('BOTH_PLAYERS_READY');
          setInviteFeedback('Waiting for partner device to confirm ready…');
        }
      } catch {
        readiedRoomAtRef.current.delete(room.id);
      }
    },
    [enterAuthoritativeMatch],
  );

  const reconcileInviteRow = useCallback(
    async (inv: GameInviteRow, roomsById: Map<string, GameRoomRow>, vId: string, dId: string) => {
      const fp = buildInviteEventFingerprint(inv);
      const isHost = inv.host_device_id.toLowerCase() === dId.toLowerCase();
      const game: ArcadeInviteGame = isArcadeGame(inv.game_type) ? inv.game_type : 'carrom';
      const mode = toCarromMode(inv.mode);

      // Matched room exists -> enter immediately if started, else drive ready handshake!
      if (inv.match_id) {
        const room = roomsById.get(inv.match_id);
        if (room && (room.status === 'waiting' || room.status === 'playing')) {
          if (shouldEnterGameScreen({
            roomStatus: room.status,
            matchStage: room.match_stage,
            hostReady: room.host_ready,
            guestReady: room.guest_ready,
            hostDeviceId: room.host_device_id,
            guestDeviceId: room.guest_device_id,
          })) {
            // Only enter a GAME_STARTED room if this device belongs to it
            const isMember =
              room.host_device_id.toLowerCase() === dId.toLowerCase() ||
              room.guest_device_id?.toLowerCase() === dId.toLowerCase();
            if (isMember) {
              enterAuthoritativeMatch(room, dId);
              return;
            }
          }
          if (isHost) {
            setOutgoingInvite({
              inviteId: inv.id,
              matchId: room.id,
              game,
              mode,
              subMode: inv.mode,
              label: inv.label ?? GAME_LABELS[game],
              status: inv.status,
              fromDeviceId: inv.host_device_id,
              fromName: inv.host_name,
              sentAtMs: Date.parse(inv.created_at) || Date.now(),
            });
          } else {
            setIncomingInvite((cur) => cur && cur.inviteId === inv.id ? { ...cur, matchId: room.id, status: inv.status } : cur);
          }
          await confirmReadyForRoom(room, vId, dId);
          return;
        }
        // Room was missing from listGameInvites room map -> pull room directly so Host never misses match start
        if (!enteredRoomIdsRef.current.has(inv.match_id)) {
          try {
            const pulled = await syncGameRoom({ vaultId: vId, deviceId: dId, roomId: inv.match_id });
            if (
              pulled?.room &&
              (pulled.room.status === 'playing' || pulled.room.status === 'waiting') &&
              shouldEnterGameScreen({
                roomStatus: pulled.room.status,
                matchStage: pulled.room.match_stage,
                hostReady: pulled.room.host_ready,
                guestReady: pulled.room.guest_ready,
                hostDeviceId: pulled.room.host_device_id,
                guestDeviceId: pulled.room.guest_device_id,
              })
            ) {
              enterAuthoritativeMatch(pulled.room, dId);
              return;
            }
          } catch {
            // Fall through cleanly
          }
        }
      }

      if (inv.status === 'GAME_STARTED') {
        if (isHost && outgoingRef.current?.inviteId === inv.id) {
          setOutgoingInvite(null);
          setMatchStage('IDLE');
        }
        return;
      }

      if (seenEventFpRef.current.has(fp)) return;
      seenEventFpRef.current.add(fp);

      if (isHost) {
        if (inv.status === 'INVITATION_SENT' || inv.status === 'INVITATION_RECEIVED') {
          setOutgoingInvite({
            inviteId: inv.id,
            matchId: inv.match_id ?? inv.id,
            game,
            mode,
            subMode: inv.mode,
            label: inv.label ?? GAME_LABELS[game],
            status: inv.status,
            fromDeviceId: inv.host_device_id,
            fromName: inv.host_name,
            sentAtMs: Date.parse(inv.created_at) || Date.now(),
          });
          setMatchStage(inv.status);
          setInviteFeedback(describeMatchStage(inv.status, true));
        } else if (inv.status === 'ACCEPTED' || inv.status === 'MATCH_CREATED' || inv.status === 'BOTH_PLAYERS_JOINED' || inv.status === 'BOTH_PLAYERS_READY') {
          // Ensure outgoingInvite is populated only for fresh handshakes (never zombie invites)
          const ageMs = Date.now() - (Date.parse(inv.updated_at || inv.created_at) || 0);
          if (ageMs < HANDSHAKE_STUCK_TIMEOUT_MS * 2) {
            setOutgoingInvite({
              inviteId: inv.id,
              matchId: inv.match_id ?? inv.id,
              game,
              mode,
              subMode: inv.mode,
              label: inv.label ?? GAME_LABELS[game],
              status: inv.status,
              fromDeviceId: inv.host_device_id,
              fromName: inv.host_name,
              sentAtMs: Date.parse(inv.updated_at || inv.created_at) || Date.now(),
            });
            setMatchStage(inv.status);
            setInviteFeedback(describeMatchStage(inv.status, true));
          } else {
            setOutgoingInvite(null);
            setMatchStage('IDLE');
            setInviteFeedback('Previous invite timed out. Tap to start a new match!');
          }
        } else if (inv.status === 'DECLINED' || inv.status === 'CANCELLED' || inv.status === 'EXPIRED') {
          setOutgoingInvite(null);
          setMatchStage('IDLE');
          setInviteFeedback(describeMatchStage(inv.status, true));
        }
        return;
      }

      // Receiver (Player B)
      if (inv.status === 'INVITATION_SENT' || inv.status === 'INVITATION_RECEIVED') {
        const isFresh = !incomingRef.current || incomingRef.current.inviteId !== inv.id;
        setIncomingInvite({
          inviteId: inv.id,
          matchId: inv.match_id ?? inv.id,
          game,
          mode,
          subMode: inv.mode,
          label: inv.label ?? GAME_LABELS[game],
          status: inv.status,
          fromDeviceId: inv.host_device_id,
          fromName: inv.host_name,
          sentAtMs: Date.parse(inv.created_at) || Date.now(),
        });
        setMatchStage('INVITATION_RECEIVED');
        if (isFresh && Platform.OS !== 'web') {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        }
        // Acknowledge delivery once so sender immediately sees "Delivered!"
        if (inv.status === 'INVITATION_SENT' && !ackedInviteIdsRef.current.has(inv.id)) {
          ackedInviteIdsRef.current.add(inv.id);
          void ackGameInvite({ vaultId: vId, deviceId: dId, inviteId: inv.id }).catch(() => {
            ackedInviteIdsRef.current.delete(inv.id);
          });
        }
      }
    },
    [confirmReadyForRoom, enterAuthoritativeMatch],
  );

  const refreshAuthoritativeInvites = useCallback(async () => {
    if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
    if (pollingBusyRef.current) {
      pendingRefreshRef.current = true;
      return;
    }
    pollingBusyRef.current = true;
    try {
      const { invites, rooms } = await listGameInvites({ vaultId, deviceId });
      const roomsById = new Map<string, GameRoomRow>(rooms.map((r) => [r.id, r]));

      // Clear stale local invites that are no longer active on backend
      const activeIds = new Set(invites.map((i) => i.id));
      if (outgoingRef.current?.inviteId && !activeIds.has(outgoingRef.current.inviteId)) {
        const curStage = matchStageRef.current;
        if (curStage !== 'GAME_STARTED') {
          setOutgoingInvite(null);
          setMatchStage('IDLE');
        }
      }
      if (incomingRef.current?.inviteId && !activeIds.has(incomingRef.current.inviteId)) {
        setIncomingInvite(null);
        setInviteBusy(false);
        if (matchStageRef.current === 'INVITATION_RECEIVED') setMatchStage('IDLE');
      }

      for (const inv of invites) {
        if (inv.match_id && enteredRoomIdsRef.current.has(inv.match_id)) continue;
        await reconcileInviteRow(inv, roomsById, vaultId, deviceId);
      }
    } catch {
      // Quietly tolerate transient offline state
    } finally {
      pollingBusyRef.current = false;
      if (pendingRefreshRef.current) {
        pendingRefreshRef.current = false;
        void refreshAuthoritativeInvites();
      }
    }
  }, [deviceId, reconcileInviteRow, vaultId]);

  // Initial sync on unlock/mount + foreground resume
  useEffect(() => {
    if (!vaultId || !deviceId) return;
    void refreshAuthoritativeInvites();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshAuthoritativeInvites();
      }
    });
    return () => sub.remove();
  }, [deviceId, refreshAuthoritativeInvites, vaultId]);

  // Subscribe to sub-second Postgres realtime broadcasts for game_invites & game_rooms
  useEffect(() => {
    const registerTable = privateSpace?.registerSpaceTableListener;
    if (!registerTable) return;
    return registerTable((table) => {
      if (table === 'game_invites' || table === 'game_rooms') {
        void refreshAuthoritativeInvites();
      }
    });
  }, [privateSpace?.registerSpaceTableListener, refreshAuthoritativeInvites]);

  // Safety-net polling: rapid 900ms while a handshake/invite is open, plus gentle 10s
  // background check while paired so Host still auto-enters if Partner accepts late in Chat.
  useEffect(() => {
    if (!vaultId || !deviceId) return;
    const needsRapidPoll = Boolean(
      outgoingInvite ||
      incomingInvite ||
      isActiveMatchHandshake(matchStage),
    );
    const intervalMs = needsRapidPoll ? HANDSHAKE_POLL_MS : 10_000;
    const t = setInterval(() => {
      void refreshAuthoritativeInvites();
    }, intervalMs);
    return () => clearInterval(t);
  }, [deviceId, incomingInvite, matchStage, outgoingInvite, refreshAuthoritativeInvites, vaultId]);

  // Auto-expire local UI invites if backend expiry passes
  useEffect(() => {
    if (!incomingInvite) return;
    const remaining = Math.max(0, INVITE_TTL_MS - (Date.now() - incomingInvite.sentAtMs));
    const timer = setTimeout(() => {
      setIncomingInvite((cur) => (cur?.matchId === incomingInvite.matchId ? null : cur));
      if (!outgoingRef.current) setMatchStage('IDLE');
    }, remaining);
    return () => clearTimeout(timer);
  }, [incomingInvite]);

  // Watchdog: never stay stuck in "Accepted! Creating shared match..." for minutes
  useEffect(() => {
    const isHandshakePhase =
      matchStage === 'ACCEPTED' ||
      matchStage === 'MATCH_CREATED' ||
      matchStage === 'BOTH_PLAYERS_JOINED' ||
      matchStage === 'BOTH_PLAYERS_READY';
    if (!isHandshakePhase) return;
    const timer = setTimeout(() => {
      const curStage = matchStageRef.current;
      if (
        curStage === 'ACCEPTED' ||
        curStage === 'MATCH_CREATED' ||
        curStage === 'BOTH_PLAYERS_JOINED' ||
        curStage === 'BOTH_PLAYERS_READY'
      ) {
        const stuckOut = outgoingRef.current;
        setOutgoingInvite(null);
        setIncomingInvite(null);
        setInviteBusy(false);
        setMatchStage('IDLE');
        setInviteFeedback('Match took too long to start. Tap to invite again.');
        if (stuckOut?.inviteId && vaultId && deviceId) {
          void cancelGameInvite({ vaultId, deviceId, inviteId: stuckOut.inviteId }).catch(() => undefined);
        }
      }
    }, HANDSHAKE_STUCK_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [deviceId, matchStage, vaultId]);

  useEffect(() => {
    if (!outgoingInvite) return;
    const remaining = Math.max(0, INVITE_TTL_MS - (Date.now() - outgoingInvite.sentAtMs));
    const timer = setTimeout(() => {
      setOutgoingInvite((cur) => {
        if (cur?.matchId === outgoingInvite.matchId) {
          setMatchStage('IDLE');
          setInviteFeedback('Invite expired. Tap to invite again!');
          return null;
        }
        return cur;
      });
    }, remaining);
    return () => clearTimeout(timer);
  }, [outgoingInvite]);

  // Clear transient feedback after 4s
  useEffect(() => {
    if (!inviteFeedback || outgoingInvite || isActiveMatchHandshake(matchStage)) return;
    const t = setTimeout(() => setInviteFeedback(null), 4000);
    return () => clearTimeout(t);
  }, [inviteFeedback, matchStage, outgoingInvite]);

  // Subscribe to fast E2EE realtime events (in-game moves, shots, emotes, invite nudges)
  useEffect(() => {
    const register = privateSpace?.registerCarromEventListener;
    if (!register) return;
    return register((raw) => {
      const kind = typeof raw.kind === 'string' ? raw.kind : '';
      const fromDeviceId = typeof raw.senderDeviceId === 'string' ? raw.senderDeviceId : '';
      const fromName = typeof raw.fromName === 'string' && raw.fromName.trim() ? raw.fromName : 'Partner';
      const matchId = typeof raw.matchId === 'string' ? raw.matchId : '';
      const mode = toCarromMode(typeof raw.mode === 'string' ? raw.mode : 'disc_pool');

      // Invite lifecycle nudges trigger instant launch (when room included) or authoritative pull
      if (
        kind === 'invite' ||
        kind === 'invite_accept' ||
        kind === 'invite_decline' ||
        kind === 'invite_cancel' ||
        kind === 'match_ready'
      ) {
        if (kind === 'invite_accept' && raw.room && typeof raw.room === 'object' && deviceId) {
          const roomObj = raw.room as GameRoomRow;
          const isMember =
            typeof roomObj.id === 'string' &&
            typeof roomObj.host_device_id === 'string' &&
            (roomObj.host_device_id.toLowerCase() === deviceId.toLowerCase() ||
              roomObj.guest_device_id?.toLowerCase() === deviceId.toLowerCase());
          if (
            isMember &&
            shouldEnterGameScreen({
              roomStatus: roomObj.status,
              matchStage: roomObj.match_stage,
              hostReady: roomObj.host_ready,
              guestReady: roomObj.guest_ready,
              hostDeviceId: roomObj.host_device_id,
              guestDeviceId: roomObj.guest_device_id,
            })
          ) {
            enterAuthoritativeMatch(roomObj, deviceId);
            return;
          }
        }
        if (raw.authoritative === true) {
          void refreshAuthoritativeInvites();
          return;
        }
        // Fallback for older chat/broadcast clients
        if (kind === 'invite' && matchId) {
          void refreshAuthoritativeInvites();
        }
        return;
      }

      if (kind.endsWith('_state') && matchId && raw.state && typeof raw.state === 'object') {
        const keyCandidate = kind.slice(0, -6);
        if (isNonCarromGame(keyCandidate)) {
          gameStateListenersRef.current[keyCandidate].forEach((cb) => cb(matchId, raw.state as Record<string, unknown>));
          return;
        }
      }

      if (raw.type === 'palette_changed' || kind === 'palette_changed') {
        const parsed = parseMatchPalettePayload(raw);
        if (parsed) {
          const rev = typeof raw.rev === 'number' && Number.isFinite(raw.rev) ? raw.rev : undefined;
          const evRoomId = typeof raw.roomId === 'string' ? raw.roomId : matchId || undefined;
          applyRoomPaletteIfNewer({ ...parsed, rev }, evRoomId ? { roomId: evRoomId } : undefined);
          const ev: CarromPaletteEvent = {
            type: 'palette_changed',
            paletteId: parsed.paletteId,
            swapped: parsed.swapped,
            matchId: matchId || undefined,
            roomId: typeof raw.roomId === 'string' ? raw.roomId : undefined,
            rev,
          };
          handlersRef.current.forEach((h) => h.onRemotePaletteChange?.(ev));
        }
        return;
      }

      if (kind === 'striker_move' && matchId) {
        const ev: CarromStrikerMoveEvent = {
          matchId,
          seat: raw.seat === 1 ? 1 : 0,
          strikerX: typeof raw.strikerX === 'number' ? raw.strikerX : 500,
        };
        handlersRef.current.forEach((h) => h.onRemoteStrikerMove?.(ev));
        return;
      }

      if (kind === 'aim_preview' && matchId) {
        const ev: CarromAimPreviewEvent = {
          matchId,
          seat: raw.seat === 1 ? 1 : 0,
          aimDx: typeof raw.aimDx === 'number' ? raw.aimDx : 0,
          aimDy: typeof raw.aimDy === 'number' ? raw.aimDy : 0,
          powerRatio: typeof raw.powerRatio === 'number' ? raw.powerRatio : 0,
          active: raw.active === true,
          strikerX:
            typeof raw.strikerX === 'number' && Number.isFinite(raw.strikerX)
              ? raw.strikerX
              : undefined,
        };
        handlersRef.current.forEach((h) => h.onRemoteAimPreview?.(ev));
        return;
      }

      if (kind === 'shot' && matchId) {
        const ev: CarromShotEvent = {
          matchId,
          shotId: typeof raw.shotId === 'string' ? raw.shotId : undefined,
          seq: typeof raw.seq === 'number' ? raw.seq : 0,
          seat: raw.seat === 1 ? 1 : 0,
          strikerX: typeof raw.strikerX === 'number' ? raw.strikerX : 500,
          vx: typeof raw.vx === 'number' ? raw.vx : 0,
          vy: typeof raw.vy === 'number' ? raw.vy : 0,
          sentAtMs: typeof raw.sentAtMs === 'number' ? raw.sentAtMs : undefined,
          strikerId: typeof raw.strikerId === 'string' ? raw.strikerId : undefined,
          puckId: typeof raw.puckId === 'string' ? raw.puckId : undefined,
        };
        handlersRef.current.forEach((h) => h.onRemoteShot?.(ev));
        return;
      }

      if (kind === 'board_cosmetics' && matchId) {
        const ev: CarromCosmeticsEvent = {
          matchId,
          seat: raw.seat === 1 ? 1 : 0,
          strikerId: typeof raw.strikerId === 'string' ? raw.strikerId : 'spirit',
          puckId: typeof raw.puckId === 'string' ? raw.puckId : 'classic',
          arenaId: typeof raw.arenaId === 'string' ? raw.arenaId : undefined,
          rev: typeof raw.rev === 'number' ? raw.rev : 0,
        };
        handlersRef.current.forEach((h) => h.onRemoteCosmetics?.(ev));
        return;
      }

      if (kind === 'board_sync' && matchId && raw.state && typeof raw.state === 'object') {
        const ev: CarromBoardSyncEvent = {
          matchId,
          state: raw.state as CarromGameState,
        };
        handlersRef.current.forEach((h) => h.onRemoteBoardSync?.(ev));
        return;
      }

      if (kind === 'emote' && matchId && typeof raw.emoji === 'string') {
        const ev: CarromEmoteEvent = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          matchId,
          emoji: raw.emoji,
          fromName,
          fromSeat: raw.seat === 1 ? 1 : 0,
          atMs: Date.now(),
        };
        handlersRef.current.forEach((h) => h.onRemoteEmote?.(ev));
        return;
      }

      if (kind === 'rematch' && matchId) {
        handlersRef.current.forEach((h) => h.onRemoteRematch?.(matchId, mode));
        return;
      }

      if (kind === 'leave' && matchId) {
        handlersRef.current.forEach((h) => h.onRemoteLeave?.(matchId, fromName));
        if (activeMatchRef.current?.matchId === matchId) {
          setActiveOnlineMatch(null);
          setMatchStage('IDLE');
        }
      }
      void fromDeviceId;
    });
  }, [deviceId, enterAuthoritativeMatch, privateSpace?.registerCarromEventListener, refreshAuthoritativeInvites]);

  const sendAuthoritativeInvite = useCallback(
    async (
      game: ArcadeInviteGame,
      subMode: string,
      label: string,
      alsoSendChat = true,
    ): Promise<boolean> => {
      if (sendBusyRef.current) return false;
      if (!vaultId || !deviceId || !isVaultSyncConfigured()) {
        setInviteFeedback('Pair & connect your phones first to play online!');
        return false;
      }
      sendBusyRef.current = true;
      setInviteBusy(true);
      setMatchStage('INVITATION_SENT');
      setInviteFeedback(`Sending ${label} invitation…`);

      const carromMode = toCarromMode(subMode);
      try {
        const { invite } = await createGameInvite({
          vaultId,
          deviceId,
          gameType: game,
          mode: game === 'carrom' ? carromMode : subMode,
          label,
          hostName: myDisplayName,
          idempotencyKey: makeIdempotencyKey(`inv-${game}`),
        });

        setOutgoingInvite({
          inviteId: invite.id,
          matchId: invite.id,
          game,
          mode: carromMode,
          subMode,
          label,
          status: invite.status,
          fromDeviceId: deviceId,
          fromName: myDisplayName,
          sentAtMs: Date.parse(invite.created_at) || Date.now(),
        });
        setMatchStage(invite.status);
        setInviteFeedback(describeMatchStage(invite.status, true));

        // Fast-path E2EE nudge (backend realtime trigger & push notification also fire!)
        void privateSpace?.broadcastCarromEvent?.({
          kind: 'invite',
          authoritative: true,
          inviteId: invite.id,
          game,
          matchId: invite.id,
          mode: carromMode,
          subMode,
          fromName: myDisplayName,
        }).catch(() => undefined);

        // Record in encrypted chat thread so partner sees history even after waking offline
        if (alsoSendChat && privateSpace?.sendChatMessage) {
          void privateSpace
            .sendChatMessage(formatCarromInviteMessage(invite.id, carromMode, game, label, subMode))
            .catch(() => undefined);
        }

        if (Platform.OS !== 'web') {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
        }
        return true;
      } catch (err) {
        setMatchStage('IDLE');
        setOutgoingInvite(null);
        setInviteFeedback(
          err instanceof Error ? err.message : 'Could not send game invite. Please check connection.',
        );
        return false;
      } finally {
        sendBusyRef.current = false;
        setInviteBusy(false);
      }
    },
    [deviceId, myDisplayName, privateSpace, vaultId],
  );

  const sendInvite = useCallback(
    (mode: CarromMode, alsoSendChat = true) =>
      sendAuthoritativeInvite(
        'carrom',
        mode,
        CARROM_MODES.find((m) => m.id === mode)?.title ?? 'Carrom',
        alsoSendChat,
      ),
    [sendAuthoritativeInvite],
  );

  const sendGameInvite = useCallback(
    (game: ArcadeInviteGame, subMode: string, label: string) =>
      sendAuthoritativeInvite(game, subMode, label, true),
    [sendAuthoritativeInvite],
  );

  const broadcastGameState = useCallback(
    (game: NonCarromArcadeGame, matchId: string, state: Record<string, unknown>) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: `${game}_state`,
          matchId,
          state,
        })
        .catch(() => undefined);
    },
    [privateSpace],
  );

  const registerGameStateListener = useCallback(
    (game: NonCarromArcadeGame, listener: (matchId: string, state: Record<string, unknown>) => void) => {
      gameStateListenersRef.current[game].add(listener);
      return () => {
        gameStateListenersRef.current[game].delete(listener);
      };
    },
    [],
  );

  const cancelOutgoingInvite = useCallback(() => {
    const out = outgoingRef.current;
    setOutgoingInvite(null);
    setMatchStage('IDLE');
    if (out?.inviteId && vaultId && deviceId) {
      void cancelGameInvite({ vaultId, deviceId, inviteId: out.inviteId }).catch(() => undefined);
    }
    if (out && privateSpace?.broadcastCarromEvent) {
      void privateSpace
        .broadcastCarromEvent({ kind: 'invite_cancel', authoritative: true, matchId: out.matchId })
        .catch(() => undefined);
    }
  }, [deviceId, privateSpace, vaultId]);

  const acceptIncomingInvite = useCallback(
    (overrideInvite?: CarromInvite) => {
      const inv = overrideInvite ?? incomingRef.current;
      if (!inv || inviteBusy) return;

      const targetInviteId = inv.inviteId ?? inv.matchId;
      if (!vaultId || !deviceId || !targetInviteId || targetInviteId.startsWith('cm-')) {
        // Fallback safety message instead of entering a broken split match
        setInviteFeedback('Syncing invitation from server… please wait a moment.');
        void refreshAuthoritativeInvites();
        return;
      }

      setInviteBusy(true);
      setMatchStage('ACCEPTED');
      setInviteFeedback('Accepting & syncing shared match with partner…');

      void (async () => {
        try {
          const accepted = await acceptGameInvite({
            vaultId,
            deviceId,
            inviteId: targetInviteId,
            guestName: myDisplayName,
          });
          // Fast-path nudge carrying the room snapshot so host launches in <100ms!
          void privateSpace?.broadcastCarromEvent?.({
            kind: 'invite_accept',
            authoritative: true,
            inviteId: targetInviteId,
            matchId: accepted.room.id,
            game: accepted.room.game_type,
            mode: accepted.room.mode,
            fromName: myDisplayName,
            room: accepted.room,
          }).catch(() => undefined);

          // If backend already created the room in GAME_STARTED state, launch IMMEDIATELY!
          if (shouldEnterGameScreen({
            roomStatus: accepted.room.status,
            matchStage: accepted.room.match_stage,
            hostReady: accepted.room.host_ready,
            guestReady: accepted.room.guest_ready,
            hostDeviceId: accepted.room.host_device_id,
            guestDeviceId: accepted.room.guest_device_id,
          })) {
            enterAuthoritativeMatch(accepted.room, deviceId);
            return;
          }

          // Fallback for older edge function deployments: confirm MATCH_READY
          await confirmReadyForRoom(accepted.room, vaultId, deviceId);
        } catch (err) {
          setIncomingInvite(null);
          setMatchStage('IDLE');
          setInviteFeedback(
            err instanceof Error ? err.message : 'Could not join match. The invite may have expired.',
          );
        } finally {
          setInviteBusy(false);
        }
      })();
    },
    [confirmReadyForRoom, deviceId, enterAuthoritativeMatch, inviteBusy, myDisplayName, privateSpace, refreshAuthoritativeInvites, vaultId],
  );

  const declineIncomingInvite = useCallback(() => {
    const inv = incomingRef.current;
    setIncomingInvite(null);
    setMatchStage('IDLE');
    if (inv?.inviteId && vaultId && deviceId) {
      void declineGameInvite({ vaultId, deviceId, inviteId: inv.inviteId }).catch(() => undefined);
    }
    if (inv && privateSpace?.broadcastCarromEvent) {
      void privateSpace
        .broadcastCarromEvent({
          kind: 'invite_decline',
          authoritative: true,
          matchId: inv.matchId,
          fromName: myDisplayName,
        })
        .catch(() => undefined);
    }
  }, [deviceId, myDisplayName, privateSpace, vaultId]);

  const clearActiveOnlineMatch = useCallback(
    (notifyPartner = true) => {
      const cur = activeMatchRef.current;
      setActiveOnlineMatch(null);
      setMatchStage('IDLE');
      if (notifyPartner && cur && privateSpace?.broadcastCarromEvent) {
        void privateSpace
          .broadcastCarromEvent({
            kind: 'leave',
            matchId: cur.matchId,
            fromName: myDisplayName,
          })
          .catch(() => undefined);
      }
    },
    [myDisplayName, privateSpace],
  );

  const sendStrikerMove = useCallback(
    (matchId: string, seat: CarromSeat, strikerX: number) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'striker_move',
          matchId,
          seat,
          strikerX,
        })
        .catch(() => undefined);
    },
    [privateSpace],
  );

  const sendShot = useCallback(
    (ev: CarromShotEvent) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'shot',
          ...ev,
        })
        .catch(() => undefined);
    },
    [privateSpace],
  );

  const sendAimPreview = useCallback(
    (ev: CarromAimPreviewEvent) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'aim_preview',
          ...ev,
        })
        .catch(() => undefined);
    },
    [privateSpace],
  );

  const sendBoardSync = useCallback(
    (ev: CarromBoardSyncEvent) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'board_sync',
          ...ev,
        })
        .catch(() => undefined);
    },
    [privateSpace],
  );

  const sendCosmetics = useCallback(
    (ev: CarromCosmeticsEvent) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'board_cosmetics',
          ...ev,
        })
        .catch(() => undefined);
    },
    [privateSpace],
  );

  const sendPaletteChange = useCallback(
    (ev: Omit<CarromPaletteEvent, 'type'> & { type?: 'palette_changed' }) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'palette_changed',
          type: 'palette_changed',
          paletteId: ev.paletteId,
          swapped: ev.swapped,
          matchId: ev.matchId,
          roomId: ev.roomId,
          rev: ev.rev ?? Date.now(),
        })
        .catch(() => undefined);
    },
    [privateSpace],
  );

  const sendEmote = useCallback(
    (matchId: string, seat: CarromSeat, emoji: string) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'emote',
          matchId,
          seat,
          emoji,
          fromName: myDisplayName,
        })
        .catch(() => undefined);
    },
    [myDisplayName, privateSpace],
  );

  const sendRematch = useCallback(
    (matchId: string, mode: CarromMode) => {
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'rematch',
          matchId,
          mode,
          fromName: myDisplayName,
        })
        .catch(() => undefined);
    },
    [myDisplayName, privateSpace],
  );

  const registerMatchHandlers = useCallback((handlers: CarromMatchHandlers) => {
    handlersRef.current.add(handlers);
    return () => {
      handlersRef.current.delete(handlers);
    };
  }, []);

  void makeLegacyMatchId;

  const getEnteredRoom = useCallback(
    (roomId: string): GameRoomRow | null => enteredRoomsByIdRef.current.get(roomId) ?? null,
    [],
  );

  const value = useMemo<CarromContextValue>(
    () => ({
      incomingInvite,
      outgoingInvite,
      activeOnlineMatch,
      getEnteredRoom,
      matchStage,
      inviteBusy,
      inviteFeedback,
      refreshAuthoritativeInvites,
      sendInvite,
      sendGameInvite,
      broadcastGameState,
      registerGameStateListener,
      cancelOutgoingInvite,
      acceptIncomingInvite,
      declineIncomingInvite,
      clearActiveOnlineMatch,
      sendStrikerMove,
      sendAimPreview,
      sendShot,
      sendBoardSync,
      sendCosmetics,
      sendPaletteChange,
      sendEmote,
      sendRematch,
      registerMatchHandlers,
    }),
    [
      acceptIncomingInvite,
      activeOnlineMatch,
      getEnteredRoom,
      broadcastGameState,
      cancelOutgoingInvite,
      clearActiveOnlineMatch,
      declineIncomingInvite,
      incomingInvite,
      inviteBusy,
      inviteFeedback,
      matchStage,
      outgoingInvite,
      refreshAuthoritativeInvites,
      registerGameStateListener,
      registerMatchHandlers,
      sendAimPreview,
      sendBoardSync,
      sendCosmetics,
      sendEmote,
      sendGameInvite,
      sendInvite,
      sendPaletteChange,
      sendRematch,
      sendShot,
      sendStrikerMove,
    ],
  );

  return <CarromContext.Provider value={value}>{children}</CarromContext.Provider>;
}

export function useCarrom(): CarromContextValue {
  const ctx = useContext(CarromContext);
  if (!ctx) throw new Error('useCarrom must be used inside CarromProvider');
  return ctx;
}

export function useOptionalCarrom(): CarromContextValue | null {
  return useContext(CarromContext);
}
