import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { isVaultSyncConfigured } from '@/modules/private-vault/VaultSyncService';
import { PRIMARY_PERMANENT_DISPLAY_NAME } from '@/services/sync/privateSpaceModel';
import {
  createDefaultAvatar,
  sanitizeAvatarConfig,
  type AvatarSlot,
  type CoupleAvatarConfig,
} from '@/services/avatars/avatarModel';
import {
  fetchCoupleAvatars,
  listSharedActivities,
  saveCoupleAvatar,
  setSharedActivity,
  type SharedActivityRow,
} from '@/services/games/gameRoomService';

const AVATAR_CACHE_KEY = 'arya_couple_avatars_v1';
const ACTIVITY_CACHE_KEY = 'arya_recent_activities_v1';

interface CouplesUniverseContextValue {
  avatars: Record<AvatarSlot, CoupleAvatarConfig>;
  mySlot: AvatarSlot;
  partnerSlot: AvatarSlot;
  partnerOnline: boolean;
  activities: SharedActivityRow[];
  partnerActivity: SharedActivityRow | null;
  updateAvatar: (slot: AvatarSlot, next: CoupleAvatarConfig) => Promise<void>;
  refreshAvatars: () => Promise<void>;
  publishActivity: (
    type: SharedActivityRow['activity_type'],
    title: string,
    ref?: string,
    metadata?: Record<string, unknown>,
  ) => Promise<void>;
  refreshActivities: () => Promise<void>;
}

const CouplesUniverseContext = createContext<CouplesUniverseContextValue | null>(null);

export function CouplesUniverseProvider({ children }: { children: React.ReactNode }) {
  const privateSpace = useOptionalPrivateSpace();
  const vaultId = privateSpace?.identity?.vaultId ?? null;
  const deviceId = privateSpace?.identity?.deviceId ?? null;
  const myRole = privateSpace?.identity?.role ?? null;
  const mySlot: AvatarSlot = myRole === 'paired' ? 'arya' : 'anup';
  const partnerSlot: AvatarSlot = mySlot === 'anup' ? 'arya' : 'anup';

  const myDisplayName = useMemo(() => {
    if (myRole === 'primary') return PRIMARY_PERMANENT_DISPLAY_NAME;
    return (
      privateSpace?.myDisplayName?.trim() ||
      privateSpace?.pairIdentity?.pairedPermanentName ||
      'Arya'
    );
  }, [myRole, privateSpace?.myDisplayName, privateSpace?.pairIdentity?.pairedPermanentName]);

  const [avatars, setAvatars] = useState<Record<AvatarSlot, CoupleAvatarConfig>>(() => ({
    anup: createDefaultAvatar('anup'),
    arya: createDefaultAvatar('arya'),
  }));
  const [activities, setActivities] = useState<SharedActivityRow[]>([]);
  const mountedRef = useRef(true);
  const avatarSaveTimersRef = useRef<Partial<Record<AvatarSlot, ReturnType<typeof setTimeout>>>>({});
  const avatarVersionsRef = useRef<Partial<Record<AvatarSlot, number>>>({});
  const pendingAvatarRef = useRef<Partial<Record<AvatarSlot, CoupleAvatarConfig>>>({});

  useEffect(() => {
    mountedRef.current = true;
    // Hydrate cached avatars & activities immediately so offline/instant launch stays silky smooth
    void AsyncStorage.getItem(AVATAR_CACHE_KEY)
      .then((raw) => {
        if (!raw || !mountedRef.current) return;
        const parsed = JSON.parse(raw) as Partial<Record<AvatarSlot, unknown>>;
        setAvatars({
          anup: sanitizeAvatarConfig('anup', parsed.anup),
          arya: sanitizeAvatarConfig('arya', parsed.arya),
        });
      })
      .catch(() => undefined);

    void AsyncStorage.getItem(ACTIVITY_CACHE_KEY)
      .then((raw) => {
        if (!raw || !mountedRef.current) return;
        const parsed = JSON.parse(raw) as SharedActivityRow[];
        if (Array.isArray(parsed)) setActivities(parsed.slice(0, 20));
      })
      .catch(() => undefined);

    return () => {
      mountedRef.current = false;
      Object.values(avatarSaveTimersRef.current).forEach((t) => {
        if (t) clearTimeout(t);
      });
    };
  }, []);

  const refreshAvatars = useCallback(async () => {
    if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
    try {
      const res = await fetchCoupleAvatars({ vaultId, deviceId });
      if (!mountedRef.current) return;
      setAvatars((prev) => {
        const next: Record<AvatarSlot, CoupleAvatarConfig> = { ...prev };
        for (const row of res.avatars) {
          if (row.avatar_slot === 'anup' || row.avatar_slot === 'arya') {
            // Skip stale server snapshots when a newer local edit is pending sync or version is older
            if (pendingAvatarRef.current[row.avatar_slot]) continue;
            const prevVer = avatarVersionsRef.current[row.avatar_slot] ?? 0;
            if (row.version < prevVer) continue;
            avatarVersionsRef.current[row.avatar_slot] = row.version;
            next[row.avatar_slot] = sanitizeAvatarConfig(row.avatar_slot, {
              ...row.config_json,
              pose: row.pose || (row.config_json?.pose as string | undefined),
              expression: row.expression || (row.config_json?.expression as string | undefined),
            });
          }
        }
        void AsyncStorage.setItem(AVATAR_CACHE_KEY, JSON.stringify(next)).catch(() => undefined);
        return next;
      });
    } catch {
      // Quietly tolerate transient offline state
    }
  }, [deviceId, vaultId]);

  const updateAvatar = useCallback(
    async (slot: AvatarSlot, nextConfig: CoupleAvatarConfig) => {
      const cleaned = sanitizeAvatarConfig(slot, nextConfig);
      pendingAvatarRef.current[slot] = cleaned;
      setAvatars((prev) => {
        const merged = { ...prev, [slot]: cleaned };
        void AsyncStorage.setItem(AVATAR_CACHE_KEY, JSON.stringify(merged)).catch(() => undefined);
        return merged;
      });
      if (!vaultId || !deviceId || !isVaultSyncConfigured()) {
        delete pendingAvatarRef.current[slot];
        return;
      }
      // Debounce rapid customization taps so HTTP responses never race out-of-order
      const existingTimer = avatarSaveTimersRef.current[slot];
      if (existingTimer) clearTimeout(existingTimer);
      avatarSaveTimersRef.current[slot] = setTimeout(() => {
        const latest = pendingAvatarRef.current[slot];
        if (!latest) return;
        void saveCoupleAvatar({
          vaultId,
          deviceId,
          avatarSlot: slot,
          ownerName: latest.displayName,
          config: latest as unknown as Record<string, unknown>,
          pose: latest.pose,
          expression: latest.expression,
        })
          .then((res) => {
            if (res?.avatar?.version) {
              avatarVersionsRef.current[slot] = res.avatar.version;
            }
          })
          .catch(() => undefined)
          .finally(() => {
            if (pendingAvatarRef.current[slot] === latest) {
              delete pendingAvatarRef.current[slot];
            }
          });
      }, 280);
    },
    [deviceId, vaultId],
  );

  const refreshActivities = useCallback(async () => {
    if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
    try {
      const res = await listSharedActivities({ vaultId, deviceId });
      if (!mountedRef.current) return;
      setActivities(res.activities);
      void AsyncStorage.setItem(ACTIVITY_CACHE_KEY, JSON.stringify(res.activities.slice(0, 20))).catch(() => undefined);
    } catch {
      // Non-fatal
    }
  }, [deviceId, vaultId]);

  const publishActivity = useCallback(
    async (
      type: SharedActivityRow['activity_type'],
      title: string,
      ref?: string,
      metadata?: Record<string, unknown>,
    ) => {
      if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
      try {
        const { activity } = await setSharedActivity({
          vaultId,
          deviceId,
          actorName: myDisplayName,
          activityType: type,
          activityTitle: title,
          activityRef: ref,
          metadata,
        });
        if (!mountedRef.current) return;
        setActivities((prev) => [activity, ...prev.filter((a) => a.id !== activity.id)].slice(0, 20));
      } catch {
        // Non-fatal
      }
    },
    [deviceId, myDisplayName, vaultId],
  );

  // Initial sync + single reusable realtime listener for avatars & shared activities
  useEffect(() => {
    if (!vaultId || !deviceId) return;
    void refreshAvatars();
    void refreshActivities();
    const register = privateSpace?.registerSpaceTableListener;
    if (!register) return;
    return register((table) => {
      if (table === 'couple_avatars') void refreshAvatars();
      if (table === 'shared_activities') void refreshActivities();
    });
  }, [deviceId, privateSpace?.registerSpaceTableListener, refreshActivities, refreshAvatars, vaultId]);

  const partnerActivity = useMemo(() => {
    if (!deviceId) return null;
    const cutoff = Date.now() - 15 * 60_000;
    return (
      activities.find(
        (a) =>
          a.status === 'active' &&
          a.device_id.toLowerCase() !== deviceId.toLowerCase() &&
          (Date.parse(a.updated_at) || 0) >= cutoff,
      ) ?? null
    );
  }, [activities, deviceId]);

  const partnerOnline = useMemo(() => {
    if (!deviceId) return false;
    const now = Date.now();
    // 1. Live realtime channel presence (authoritative when partner sent online: true)
    const map = privateSpace?.livePresenceByDeviceId;
    if (map) {
      const liveHit = Object.entries(map).some(
        ([dev, info]) =>
          dev.toLowerCase() !== deviceId.toLowerCase() &&
          info.online === true &&
          now - info.atMs < 10 * 60_000,
      );
      if (liveHit) return true;
    }
    // 2. Fallback to author presence status / active DB ping within last 3 minutes
    const authors = privateSpace?.authorsByDeviceId;
    if (authors) {
      const dbHit = Object.values(authors).some((a) => {
        if (a.deviceId.toLowerCase() === deviceId.toLowerCase()) return false;
        if (a.isOnline) return true;
        const ts = a.liveLastSeenAt || a.signalLastSeenAt;
        const lastMs = ts ? Date.parse(ts) : 0;
        return Number.isFinite(lastMs) && now - lastMs < 3 * 60_000;
      });
      if (dbHit) return true;
    }
    // 3. Fallback to partner activity updated in last 3 minutes
    if (partnerActivity) {
      const actMs = Date.parse(partnerActivity.updated_at) || 0;
      if (now - actMs < 3 * 60_000) return true;
    }
    return false;
  }, [deviceId, partnerActivity, privateSpace?.authorsByDeviceId, privateSpace?.livePresenceByDeviceId]);

  const value = useMemo<CouplesUniverseContextValue>(
    () => ({
      avatars,
      mySlot,
      partnerSlot,
      partnerOnline,
      activities,
      partnerActivity,
      updateAvatar,
      refreshAvatars,
      publishActivity,
      refreshActivities,
    }),
    [
      activities,
      avatars,
      mySlot,
      partnerActivity,
      partnerOnline,
      partnerSlot,
      publishActivity,
      refreshActivities,
      refreshAvatars,
      updateAvatar,
    ],
  );

  return (
    <CouplesUniverseContext.Provider value={value}>
      {children}
    </CouplesUniverseContext.Provider>
  );
}

export function useCouplesUniverse(): CouplesUniverseContextValue {
  const ctx = useContext(CouplesUniverseContext);
  if (!ctx) throw new Error('useCouplesUniverse must be used inside CouplesUniverseProvider');
  return ctx;
}

export function useOptionalCouplesUniverse(): CouplesUniverseContextValue | null {
  return useContext(CouplesUniverseContext);
}
