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
      setAvatars((prev) => {
        const merged = { ...prev, [slot]: cleaned };
        void AsyncStorage.setItem(AVATAR_CACHE_KEY, JSON.stringify(merged)).catch(() => undefined);
        return merged;
      });
      if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
      await saveCoupleAvatar({
        vaultId,
        deviceId,
        avatarSlot: slot,
        ownerName: cleaned.displayName,
        config: cleaned as unknown as Record<string, unknown>,
        pose: cleaned.pose,
        expression: cleaned.expression,
      }).catch(() => undefined);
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

  const partnerOnline = useMemo(() => {
    const map = privateSpace?.livePresenceByDeviceId;
    if (!map || !deviceId) return false;
    const now = Date.now();
    return Object.entries(map).some(
      ([dev, info]) =>
        dev.toLowerCase() !== deviceId.toLowerCase() &&
        info.online &&
        now - info.atMs < 90_000,
    );
  }, [deviceId, privateSpace?.livePresenceByDeviceId]);

  const partnerActivity = useMemo(() => {
    if (!deviceId) return null;
    return (
      activities.find(
        (a) => a.status === 'active' && a.device_id.toLowerCase() !== deviceId.toLowerCase(),
      ) ?? null
    );
  }, [activities, deviceId]);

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
