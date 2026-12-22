import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { PRIMARY_PERMANENT_DISPLAY_NAME } from '@/services/sync/privateSpaceModel';
import {
  CARROM_MODES,
  type CarromGameState,
  type CarromMode,
  type CarromSeat,
} from '@/services/carrom/carromEngine';

export type ArcadeInviteGame = 'carrom' | 'ludo' | 'snakes' | 'rope' | 'dots';

export interface CarromInvite {
  matchId: string;
  game?: ArcadeInviteGame;
  mode: CarromMode;
  subMode?: string;
  fromDeviceId: string;
  fromName: string;
  sentAtMs: number;
}

export interface CarromOnlineMatch {
  matchId: string;
  mode: CarromMode;
  localSeat: CarromSeat;
  hostDeviceId: string;
  hostName: string;
  guestDeviceId: string;
  guestName: string;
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
  seq: number;
  seat: CarromSeat;
  strikerX: number;
  vx: number;
  vy: number;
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
    (game === 'ludo'
      ? 'Ludo King'
      : game === 'snakes'
        ? 'Snakes & Ladders'
        : game === 'rope'
          ? 'Pull the Rope'
          : game === 'dots'
            ? 'Dots & Boxes'
            : CARROM_MODES.find((m) => m.id === mode)?.title ?? 'Carrom');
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
  const game: ArcadeInviteGame =
    gameRaw === 'ludo' || gameRaw === 'snakes' || gameRaw === 'rope' || gameRaw === 'dots'
      ? gameRaw
      : 'carrom';
  const mode: CarromMode =
    modeRaw === 'carrom' || modeRaw === 'freestyle' || modeRaw === 'disc_pool'
      ? modeRaw
      : 'disc_pool';
  const label =
    game === 'ludo'
      ? 'Ludo King'
      : game === 'snakes'
        ? 'Snakes & Ladders'
        : game === 'rope'
          ? 'Pull the Rope'
          : game === 'dots'
            ? 'Dots & Boxes'
            : CARROM_MODES.find((m) => m.id === mode)?.title ?? 'Carrom';
  return { matchId, mode, game, subMode: subModeRaw, label };
}

interface CarromMatchHandlers {
  onRemoteStrikerMove?: (ev: CarromStrikerMoveEvent) => void;
  onRemoteShot?: (ev: CarromShotEvent) => void;
  onRemoteBoardSync?: (ev: CarromBoardSyncEvent) => void;
  onRemoteEmote?: (ev: CarromEmoteEvent) => void;
  onRemoteRematch?: (matchId: string, mode: CarromMode) => void;
  onRemoteLeave?: (matchId: string, fromName: string) => void;
}

interface CarromContextValue {
  incomingInvite: CarromInvite | null;
  outgoingInvite: CarromInvite | null;
  activeOnlineMatch: CarromOnlineMatch | null;
  inviteFeedback: string | null;
  sendInvite: (mode: CarromMode, alsoSendChat?: boolean) => Promise<boolean>;
  sendGameInvite: (game: ArcadeInviteGame, subMode: string, label: string) => Promise<boolean>;
  broadcastGameState: (game: 'ludo' | 'snakes' | 'rope' | 'dots', matchId: string, state: Record<string, unknown>) => void;
  registerGameStateListener: (
    game: 'ludo' | 'snakes' | 'rope' | 'dots',
    listener: (matchId: string, state: Record<string, unknown>) => void,
  ) => () => void;
  cancelOutgoingInvite: () => void;
  acceptIncomingInvite: (overrideInvite?: CarromInvite) => void;
  declineIncomingInvite: () => void;
  clearActiveOnlineMatch: (notifyPartner?: boolean) => void;
  sendStrikerMove: (matchId: string, seat: CarromSeat, strikerX: number) => void;
  sendShot: (ev: CarromShotEvent) => void;
  sendBoardSync: (ev: CarromBoardSyncEvent) => void;
  sendEmote: (matchId: string, seat: CarromSeat, emoji: string) => void;
  sendRematch: (matchId: string, mode: CarromMode) => void;
  registerMatchHandlers: (handlers: CarromMatchHandlers) => () => void;
}

const CarromContext = createContext<CarromContextValue | null>(null);

const INVITE_TTL_MS = 90_000;

function makeMatchId(): string {
  return `cm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function CarromProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const privateSpace = useOptionalPrivateSpace();

  const [incomingInvite, setIncomingInvite] = useState<CarromInvite | null>(null);
  const [outgoingInvite, setOutgoingInvite] = useState<CarromInvite | null>(null);
  const [activeOnlineMatch, setActiveOnlineMatch] = useState<CarromOnlineMatch | null>(null);
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);

  const handlersRef = useRef<Set<CarromMatchHandlers>>(new Set());
  const gameStateListenersRef = useRef<{
    ludo: Set<(matchId: string, state: Record<string, unknown>) => void>;
    snakes: Set<(matchId: string, state: Record<string, unknown>) => void>;
    rope: Set<(matchId: string, state: Record<string, unknown>) => void>;
    dots: Set<(matchId: string, state: Record<string, unknown>) => void>;
  }>({ ludo: new Set(), snakes: new Set(), rope: new Set(), dots: new Set() });
  const outgoingRef = useRef<CarromInvite | null>(null);
  outgoingRef.current = outgoingInvite;
  const incomingRef = useRef<CarromInvite | null>(null);
  incomingRef.current = incomingInvite;
  const activeMatchRef = useRef<CarromOnlineMatch | null>(null);
  activeMatchRef.current = activeOnlineMatch;

  const myDisplayName = useMemo(() => {
    const id = privateSpace?.identity;
    if (id?.role === 'primary') return PRIMARY_PERMANENT_DISPLAY_NAME;
    return (
      privateSpace?.myDisplayName?.trim() ||
      privateSpace?.pairIdentity?.pairedPermanentName ||
      'Arya'
    );
  }, [privateSpace?.identity, privateSpace?.myDisplayName, privateSpace?.pairIdentity?.pairedPermanentName]);

  // Auto-expire stale invites after 90s
  useEffect(() => {
    if (!incomingInvite) return;
    const remaining = Math.max(0, INVITE_TTL_MS - (Date.now() - incomingInvite.sentAtMs));
    const timer = setTimeout(() => {
      setIncomingInvite((cur) => (cur?.matchId === incomingInvite.matchId ? null : cur));
    }, remaining);
    return () => clearTimeout(timer);
  }, [incomingInvite]);

  useEffect(() => {
    if (!outgoingInvite) return;
    const timer = setTimeout(() => {
      setOutgoingInvite((cur) => {
        if (cur?.matchId === outgoingInvite.matchId) {
          setInviteFeedback('Invite expired. Tap to invite again!');
          return null;
        }
        return cur;
      });
    }, INVITE_TTL_MS);
    return () => clearTimeout(timer);
  }, [outgoingInvite]);

  // Clear transient feedback after 4s
  useEffect(() => {
    if (!inviteFeedback) return;
    const t = setTimeout(() => setInviteFeedback(null), 4000);
    return () => clearTimeout(t);
  }, [inviteFeedback]);

  // Subscribe to E2EE Carrom realtime events
  useEffect(() => {
    const register = privateSpace?.registerCarromEventListener;
    if (!register) return;
    return register((raw) => {
      const kind = typeof raw.kind === 'string' ? raw.kind : '';
      const fromDeviceId = typeof raw.senderDeviceId === 'string' ? raw.senderDeviceId : '';
      const fromName = typeof raw.fromName === 'string' && raw.fromName.trim() ? raw.fromName : 'Partner';
      const matchId = typeof raw.matchId === 'string' ? raw.matchId : '';
      const modeRaw = raw.mode;
      const mode: CarromMode =
        modeRaw === 'carrom' || modeRaw === 'freestyle' || modeRaw === 'disc_pool'
          ? modeRaw
          : 'disc_pool';

      if (kind === 'invite' && matchId) {
        const gameRaw = raw.game;
        const game: ArcadeInviteGame =
          gameRaw === 'ludo' || gameRaw === 'snakes' || gameRaw === 'rope' || gameRaw === 'dots'
            ? gameRaw
            : 'carrom';
        const subMode = typeof raw.subMode === 'string' ? raw.subMode : undefined;
        setIncomingInvite({
          matchId,
          game,
          mode,
          subMode,
          fromDeviceId,
          fromName,
          sentAtMs: typeof raw.sentAtMs === 'number' ? raw.sentAtMs : Date.now(),
        });
        if (Platform.OS !== 'web') {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        }
        return;
      }

      if (
        (kind === 'ludo_state' || kind === 'snakes_state' || kind === 'rope_state' || kind === 'dots_state') &&
        matchId &&
        raw.state &&
        typeof raw.state === 'object'
      ) {
        const key: 'ludo' | 'snakes' | 'rope' | 'dots' =
          kind === 'ludo_state'
            ? 'ludo'
            : kind === 'snakes_state'
              ? 'snakes'
              : kind === 'rope_state'
                ? 'rope'
                : 'dots';
        gameStateListenersRef.current[key].forEach((cb) => cb(matchId, raw.state as Record<string, unknown>));
        return;
      }

      if (kind === 'invite_cancel' && matchId) {
        setIncomingInvite((cur) => (cur?.matchId === matchId ? null : cur));
        return;
      }

      if (kind === 'invite_decline' && matchId) {
        if (outgoingRef.current?.matchId === matchId) {
          setOutgoingInvite(null);
          setInviteFeedback(`${fromName} declined the invite.`);
        }
        return;
      }

      if (kind === 'invite_accept' && matchId) {
        const myId = privateSpace?.identity?.deviceId ?? 'me';
        const out = outgoingRef.current;
        const rawGame = raw.game;
        const acceptedGame: ArcadeInviteGame =
          rawGame === 'ludo' || rawGame === 'snakes' || rawGame === 'rope' || rawGame === 'dots' || rawGame === 'carrom'
            ? rawGame
            : (out?.game ?? 'carrom');
        const acceptedSubMode =
          (typeof raw.subMode === 'string' && raw.subMode) || out?.subMode;
        const isMyMatch =
          (out && out.matchId === matchId) ||
          (typeof raw.targetHostDeviceId === 'string' &&
            raw.targetHostDeviceId.toLowerCase() === myId.toLowerCase());
        if (isMyMatch) {
          setOutgoingInvite(null);
          if (acceptedGame === 'ludo') {
            setInviteFeedback(`${fromName} accepted! Opening Ludo King…`);
            router.push({ pathname: '/ludo', params: { matchId, mode: acceptedSubMode ?? 'duel', seat: '0' } } as never);
            return;
          }
          if (acceptedGame === 'snakes') {
            setInviteFeedback(`${fromName} accepted! Opening Snakes & Ladders…`);
            router.push({ pathname: '/snakes', params: { matchId, mode: acceptedSubMode ?? 'duel', seat: '0' } } as never);
            return;
          }
          if (acceptedGame === 'rope') {
            setInviteFeedback(`${fromName} accepted! Opening Pull the Rope…`);
            router.push({ pathname: '/rope', params: { matchId, mode: acceptedSubMode ?? 'online', seat: '0' } } as never);
            return;
          }
          if (acceptedGame === 'dots') {
            setInviteFeedback(`${fromName} accepted! Opening Dots & Boxes…`);
            router.push({ pathname: '/dots', params: { matchId, mode: acceptedSubMode ?? '6', seat: '0' } } as never);
            return;
          }
          setActiveOnlineMatch({
            matchId,
            mode: out?.mode ?? mode,
            localSeat: 0,
            hostDeviceId: myId,
            hostName: myDisplayName,
            guestDeviceId: fromDeviceId,
            guestName: fromName,
          });
          setInviteFeedback(`${fromName} joined! Starting match…`);
          router.push('/carrom' as never);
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

      if (kind === 'shot' && matchId) {
        const ev: CarromShotEvent = {
          matchId,
          seq: typeof raw.seq === 'number' ? raw.seq : 0,
          seat: raw.seat === 1 ? 1 : 0,
          strikerX: typeof raw.strikerX === 'number' ? raw.strikerX : 500,
          vx: typeof raw.vx === 'number' ? raw.vx : 0,
          vy: typeof raw.vy === 'number' ? raw.vy : 0,
        };
        handlersRef.current.forEach((h) => h.onRemoteShot?.(ev));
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
        }
      }
    });
  }, [myDisplayName, privateSpace?.identity?.deviceId, privateSpace?.registerCarromEventListener, router]);

  const sendInvite = useCallback(
    async (mode: CarromMode, alsoSendChat = true): Promise<boolean> => {
      const broadcast = privateSpace?.broadcastCarromEvent;
      const myId = privateSpace?.identity?.deviceId;
      if (!broadcast || !myId) {
        setInviteFeedback('Pair & connect your phones first to play online!');
        return false;
      }
      const matchId = makeMatchId();
      const invite: CarromInvite = {
        matchId,
        mode,
        fromDeviceId: myId,
        fromName: myDisplayName,
        sentAtMs: Date.now(),
      };
      setOutgoingInvite(invite);
      setInviteFeedback(`Invitation sent for ${CARROM_MODES.find((m) => m.id === mode)?.title ?? 'Carrom'}!`);

      await broadcast({
        kind: 'invite',
        matchId,
        mode,
        fromName: myDisplayName,
      }).catch(() => undefined);

      // Also deliver an encrypted chat message so offline partners receive a real push notification
      if (alsoSendChat && privateSpace?.sendChatMessage) {
        await privateSpace
          .sendChatMessage(formatCarromInviteMessage(matchId, mode))
          .catch(() => undefined);
      }

      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      }
      return true;
    },
    [myDisplayName, privateSpace],
  );

  const sendGameInvite = useCallback(
    async (game: ArcadeInviteGame, subMode: string, label: string): Promise<boolean> => {
      const broadcast = privateSpace?.broadcastCarromEvent;
      const myId = privateSpace?.identity?.deviceId;
      if (!broadcast || !myId) {
        setInviteFeedback('Pair & connect your phones first to play online!');
        return false;
      }
      const matchId = makeMatchId();
      const carromMode: CarromMode =
        subMode === 'carrom' || subMode === 'freestyle' || subMode === 'disc_pool'
          ? subMode
          : 'disc_pool';
      setOutgoingInvite({
        matchId,
        game,
        mode: carromMode,
        subMode,
        fromDeviceId: myId,
        fromName: myDisplayName,
        sentAtMs: Date.now(),
      });
      setInviteFeedback(`Invite sent for ${label}! Waiting to accept…`);
      await broadcast({
        kind: 'invite',
        game,
        matchId,
        mode: carromMode,
        subMode,
        fromName: myDisplayName,
      }).catch(() => undefined);

      if (privateSpace?.sendChatMessage) {
        await privateSpace
          .sendChatMessage(formatCarromInviteMessage(matchId, carromMode, game, label, subMode))
          .catch(() => undefined);
      }
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      }
      return true;
    },
    [myDisplayName, privateSpace],
  );

  const broadcastGameState = useCallback(
    (game: 'ludo' | 'snakes' | 'rope' | 'dots', matchId: string, state: Record<string, unknown>) => {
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
    (game: 'ludo' | 'snakes' | 'rope' | 'dots', listener: (matchId: string, state: Record<string, unknown>) => void) => {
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
    if (out && privateSpace?.broadcastCarromEvent) {
      void privateSpace
        .broadcastCarromEvent({ kind: 'invite_cancel', matchId: out.matchId })
        .catch(() => undefined);
    }
  }, [privateSpace]);

  const acceptIncomingInvite = useCallback(
    (overrideInvite?: CarromInvite) => {
      const inv = overrideInvite ?? incomingRef.current;
      const myId = privateSpace?.identity?.deviceId ?? 'guest';
      if (!inv) return;
      const game = inv.game ?? 'carrom';
      setIncomingInvite(null);
      if (privateSpace?.broadcastCarromEvent) {
        void privateSpace
          .broadcastCarromEvent({
            kind: 'invite_accept',
            game,
            matchId: inv.matchId,
            mode: inv.mode,
            subMode: inv.subMode,
            targetHostDeviceId: inv.fromDeviceId,
            fromName: myDisplayName,
          })
          .catch(() => undefined);
      }
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      if (game === 'ludo') {
        router.push({ pathname: '/ludo', params: { matchId: inv.matchId, mode: inv.subMode ?? 'duel', seat: '1' } } as never);
        return;
      }
      if (game === 'snakes') {
        router.push({ pathname: '/snakes', params: { matchId: inv.matchId, mode: inv.subMode ?? 'duel', seat: '1' } } as never);
        return;
      }
      if (game === 'rope') {
        router.push({ pathname: '/rope', params: { matchId: inv.matchId, mode: inv.subMode ?? 'online', seat: '1' } } as never);
        return;
      }
      if (game === 'dots') {
        router.push({ pathname: '/dots', params: { matchId: inv.matchId, mode: inv.subMode ?? '6', seat: '1' } } as never);
        return;
      }
      setActiveOnlineMatch({
        matchId: inv.matchId,
        mode: inv.mode,
        localSeat: 1,
        hostDeviceId: inv.fromDeviceId,
        hostName: inv.fromName,
        guestDeviceId: myId,
        guestName: myDisplayName,
      });
      router.push('/carrom' as never);
    },
    [myDisplayName, privateSpace, router],
  );

  const declineIncomingInvite = useCallback(() => {
    const inv = incomingRef.current;
    setIncomingInvite(null);
    if (inv && privateSpace?.broadcastCarromEvent) {
      void privateSpace
        .broadcastCarromEvent({
          kind: 'invite_decline',
          matchId: inv.matchId,
          fromName: myDisplayName,
        })
        .catch(() => undefined);
    }
  }, [myDisplayName, privateSpace]);

  const clearActiveOnlineMatch = useCallback(
    (notifyPartner = true) => {
      const cur = activeMatchRef.current;
      setActiveOnlineMatch(null);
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

  const value = useMemo<CarromContextValue>(
    () => ({
      incomingInvite,
      outgoingInvite,
      activeOnlineMatch,
      inviteFeedback,
      sendInvite,
      sendGameInvite,
      broadcastGameState,
      registerGameStateListener,
      cancelOutgoingInvite,
      acceptIncomingInvite,
      declineIncomingInvite,
      clearActiveOnlineMatch,
      sendStrikerMove,
      sendShot,
      sendBoardSync,
      sendEmote,
      sendRematch,
      registerMatchHandlers,
    }),
    [
      acceptIncomingInvite,
      activeOnlineMatch,
      broadcastGameState,
      cancelOutgoingInvite,
      clearActiveOnlineMatch,
      declineIncomingInvite,
      incomingInvite,
      inviteFeedback,
      outgoingInvite,
      registerGameStateListener,
      registerMatchHandlers,
      sendBoardSync,
      sendEmote,
      sendGameInvite,
      sendInvite,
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
