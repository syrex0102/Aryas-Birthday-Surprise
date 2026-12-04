import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as SecureStore from 'expo-secure-store';
import { useLikes } from '@/context/LikesContext';
import { useBookmarks } from '@/context/BookmarksContext';
import { PrivateVault } from './src';
import {
  downloadEncryptedVaultStates,
  isVaultSyncConfigured,
  uploadEncryptedVaultState,
  type VaultSyncRow,
} from './VaultSyncService';
import { usePrivateAccess } from './PrivateAccessContext';

type SyncKind = 'like:letter' | 'like:shayari' | 'like:photo' | 'bookmark:letter' | 'bookmark:shayari';
type Register = { value: boolean; updatedAt: number; deviceId: string };
type Registers = Record<string, Register>;
type Snapshot = {
  'like:letter': number[];
  'like:shayari': number[];
  'like:photo': number[];
  'bookmark:letter': number[];
  'bookmark:shayari': number[];
};
type DeviceSyncPayload = { version: 1; deviceId: string; registers: Registers };
type LocalSyncState = { version: 1; deviceId: string; registers: Registers; snapshot: Snapshot };
type SyncStatus = { state: 'not_configured' | 'idle' | 'syncing' | 'synced' | 'error'; message: string };

const LOCAL_SYNC_STATE_KEY = 'arya-private-vault-sync-state-v1';
const SYNC_AAD = 'vault-sync-state-v1';
const EMPTY_SNAPSHOT: Snapshot = {
  'like:letter': [],
  'like:shayari': [],
  'like:photo': [],
  'bookmark:letter': [],
  'bookmark:shayari': [],
};
const VALID_REGISTER_KEY = /^(like:letter|like:shayari|like:photo|bookmark:letter|bookmark:shayari):[1-9]\d*$/;

const SyncStatusContext = createContext<SyncStatus | null>(null);

function isRegisterKey(key: string): key is `${SyncKind}:${number}` {
  return VALID_REGISTER_KEY.test(key);
}

function parseRegisters(value: unknown): Registers {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Encrypted sync state has an invalid register map.');
  }
  const registers: Registers = {};
  for (const [key, register] of Object.entries(value)) {
    if (
      !isRegisterKey(key) ||
      !register ||
      typeof register !== 'object' ||
      typeof register.value !== 'boolean' ||
      typeof register.updatedAt !== 'number' ||
      !Number.isFinite(register.updatedAt) ||
      typeof register.deviceId !== 'string'
    ) {
      throw new Error('Encrypted sync state contains an invalid entry.');
    }
    registers[key] = register;
  }
  return registers;
}

function mergeRegisters(target: Registers, incoming: Registers) {
  const merged = { ...target };
  for (const [key, next] of Object.entries(incoming)) {
    const current = merged[key];
    if (
      !current ||
      next.updatedAt > current.updatedAt ||
      (next.updatedAt === current.updatedAt && next.deviceId > current.deviceId)
    ) {
      merged[key] = next;
    }
  }
  return merged;
}

function snapshotForIds(
  likedIds: { letter: number[]; shayari: number[]; photo: number[] },
  bookmarkedIds: { letter: number[]; shayari: number[] },
): Snapshot {
  const normalize = (ids: number[]) => Array.from(new Set(ids)).sort((a, b) => a - b);
  return {
    'like:letter': normalize(likedIds.letter),
    'like:shayari': normalize(likedIds.shayari),
    'like:photo': normalize(likedIds.photo),
    'bookmark:letter': normalize(bookmarkedIds.letter),
    'bookmark:shayari': normalize(bookmarkedIds.shayari),
  };
}

function snapshotFromRegisters(registers: Registers): Snapshot {
  const result: Snapshot = {
    'like:letter': [],
    'like:shayari': [],
    'like:photo': [],
    'bookmark:letter': [],
    'bookmark:shayari': [],
  };
  for (const [key, register] of Object.entries(registers)) {
    if (!register.value) continue;
    const separator = key.lastIndexOf(':');
    const kind = key.slice(0, separator) as SyncKind;
    const id = Number(key.slice(separator + 1));
    result[kind].push(id);
  }
  for (const ids of Object.values(result)) ids.sort((a, b) => a - b);
  return result;
}

function snapshotsEqual(left: Snapshot, right: Snapshot) {
  return Object.keys(EMPTY_SNAPSHOT).every((key) => {
    const a = left[key as keyof Snapshot];
    const b = right[key as keyof Snapshot];
    return a.length === b.length && a.every((value, index) => value === b[index]);
  });
}

function preserveChangesMadeDuringSync(
  snapshotAtStart: Snapshot,
  latestSnapshot: Snapshot,
  mergedSnapshot: Snapshot,
): Snapshot {
  const preserved = { ...mergedSnapshot } as Snapshot;
  for (const kind of Object.keys(EMPTY_SNAPSHOT) as (keyof Snapshot)[]) {
    const atStart = new Set(snapshotAtStart[kind]);
    const latest = new Set(latestSnapshot[kind]);
    const merged = new Set(mergedSnapshot[kind]);
    for (const id of new Set([...atStart, ...latest])) {
      if (atStart.has(id) === latest.has(id)) continue;
      if (latest.has(id)) merged.add(id);
      else merged.delete(id);
    }
    preserved[kind] = Array.from(merged).sort((a, b) => a - b);
  }
  return preserved;
}

function parseSnapshot(value: unknown): Snapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return EMPTY_SNAPSHOT;
  const parsed = value as Partial<Snapshot>;
  const result = { ...EMPTY_SNAPSHOT } as Snapshot;
  for (const key of Object.keys(EMPTY_SNAPSHOT) as (keyof Snapshot)[]) {
    const ids = parsed[key];
    if (Array.isArray(ids) && ids.every((id) => Number.isSafeInteger(id) && id > 0)) {
      result[key] = Array.from(new Set(ids)).sort((a, b) => a - b);
    }
  }
  return result;
}

async function loadLocalSyncState(deviceId: string): Promise<LocalSyncState> {
  const serialized = await SecureStore.getItemAsync(LOCAL_SYNC_STATE_KEY);
  if (!serialized) {
    return { version: 1, deviceId, registers: {}, snapshot: { ...EMPTY_SNAPSHOT } };
  }
  const isLegacyPlaintext = serialized.trimStart().startsWith('{');
  const plaintext = isLegacyPlaintext
    ? serialized
    : await PrivateVault.decryptText(serialized, SYNC_AAD);
  const parsed = JSON.parse(plaintext) as Partial<LocalSyncState>;
  if (parsed.version !== 1 || parsed.deviceId !== deviceId) {
    throw new Error('Saved encrypted-sync metadata is invalid for this device.');
  }
  const state: LocalSyncState = {
    version: 1,
    deviceId,
    registers: parseRegisters(parsed.registers),
    snapshot: parseSnapshot(parsed.snapshot),
  };
  if (isLegacyPlaintext) await saveLocalSyncState(state);
  return state;
}

async function saveLocalSyncState(state: LocalSyncState) {
  const ciphertext = await PrivateVault.encryptText(JSON.stringify(state), SYNC_AAD);
  await SecureStore.setItemAsync(LOCAL_SYNC_STATE_KEY, ciphertext);
}

async function decodeRemoteRows(rows: VaultSyncRow[]) {
  let registers: Registers = {};
  for (const row of rows) {
    const plaintext = await PrivateVault.decryptText(row.ciphertext, SYNC_AAD);
    const payload = JSON.parse(plaintext) as Partial<DeviceSyncPayload>;
    if (
      payload.version !== 1 ||
      payload.deviceId !== row.device_id ||
      !payload.deviceId
    ) {
      throw new Error('A paired device returned malformed sync data.');
    }
    registers = mergeRegisters(registers, parseRegisters(payload.registers));
  }
  return registers;
}

function applySnapshot(
  snapshot: Snapshot,
  replaceLikedIds: ReturnType<typeof useLikes>['replaceLikedIds'],
  replaceBookmarkedIds: ReturnType<typeof useBookmarks>['replaceBookmarkedIds'],
) {
  replaceLikedIds({
    letter: snapshot['like:letter'],
    shayari: snapshot['like:shayari'],
    photo: snapshot['like:photo'],
  });
  replaceBookmarkedIds({
    letter: snapshot['bookmark:letter'],
    shayari: snapshot['bookmark:shayari'],
  });
}

export function VaultSyncProvider({ children }: { children: React.ReactNode }) {
  const { unlocked, handleRemoteDeviceRevoked } = usePrivateAccess();
  const { likedIds, replaceLikedIds, isLoaded: likesLoaded } = useLikes();
  const { bookmarkedIds, replaceBookmarkedIds, isLoaded: bookmarksLoaded } = useBookmarks();
  const [status, setStatus] = useState<SyncStatus>({
    state: isVaultSyncConfigured() ? 'idle' : 'not_configured',
    message: isVaultSyncConfigured() ? 'Encrypted sync is ready.' : 'Encrypted sync is not configured.',
  });
  const inFlight = useRef(false);
  const runAgain = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestSnapshot = useRef(snapshotForIds(likedIds, bookmarkedIds));
  const lastSnapshot = useRef<Snapshot | null>(null);
  latestSnapshot.current = snapshotForIds(likedIds, bookmarkedIds);

  const syncNow = useCallback(async () => {
    if (!unlocked || !likesLoaded || !bookmarksLoaded || !isVaultSyncConfigured()) return;
    if (inFlight.current) {
      runAgain.current = true;
      return;
    }

    inFlight.current = true;
    setStatus({ state: 'syncing', message: 'Syncing encrypted favorites…' });
    let identityRole: string | null = null;
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      identityRole = identity.role;
      if (identity.role !== 'primary' && identity.role !== 'paired') {
        throw new Error('This device is not authorized to synchronize the vault.');
      }
      const deviceId = identity.deviceId;
      const local = await loadLocalSyncState(deviceId);
      let ownRegisters = { ...local.registers };
      const currentSnapshot = latestSnapshot.current;
      const priorSnapshot = lastSnapshot.current ?? local.snapshot;
      let latestClock = Object.values(ownRegisters).reduce(
        (clock, register) => Math.max(clock, register.updatedAt),
        0,
      );

      for (const kind of Object.keys(EMPTY_SNAPSHOT) as (keyof Snapshot)[]) {
        const previous = new Set(priorSnapshot[kind]);
        const current = new Set(currentSnapshot[kind]);
        for (const id of new Set([...previous, ...current])) {
          const value = current.has(id);
          if (previous.has(id) === value) continue;
          latestClock = Math.max(Date.now(), latestClock + 1);
          ownRegisters[`${kind}:${id}`] = { value, updatedAt: latestClock, deviceId };
        }
      }

      await saveLocalSyncState({
        version: 1,
        deviceId,
        registers: ownRegisters,
        snapshot: currentSnapshot,
      });

      const rows = await downloadEncryptedVaultStates(identity.vaultId, deviceId);
      const mergedRegisters = mergeRegisters(await decodeRemoteRows(rows), ownRegisters);
      const mergedSnapshot = snapshotFromRegisters(mergedRegisters);
      lastSnapshot.current = mergedSnapshot;
      const visibleSnapshot = preserveChangesMadeDuringSync(
        currentSnapshot,
        latestSnapshot.current,
        mergedSnapshot,
      );
      if (!snapshotsEqual(latestSnapshot.current, visibleSnapshot)) {
        applySnapshot(visibleSnapshot, replaceLikedIds, replaceBookmarkedIds);
      }

      ownRegisters = Object.fromEntries(
        Object.entries(mergedRegisters).filter(([, register]) => register.deviceId === deviceId),
      );
      await saveLocalSyncState({
        version: 1,
        deviceId,
        registers: ownRegisters,
        snapshot: mergedSnapshot,
      });

      const payload: DeviceSyncPayload = { version: 1, deviceId, registers: ownRegisters };
      const ciphertext = await PrivateVault.encryptText(JSON.stringify(payload), SYNC_AAD);
      await uploadEncryptedVaultState(identity.vaultId, deviceId, ciphertext);
      setStatus({ state: 'synced', message: 'Encrypted favorites are up to date.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Encrypted sync failed.';
      if (identityRole === 'paired' && message.toLowerCase().includes('device_revoked')) {
        void SecureStore.deleteItemAsync(LOCAL_SYNC_STATE_KEY).catch(() => undefined);
        void handleRemoteDeviceRevoked();
        setStatus({ state: 'error', message: 'Access for this device was revoked by the primary phone.' });
        return;
      }
      console.warn('Private-vault sync failed:', error);
      setStatus({ state: 'error', message });
    } finally {
      inFlight.current = false;
      if (runAgain.current) {
        runAgain.current = false;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void syncNow(), 250);
      }
    }
  }, [
    unlocked,
    likesLoaded,
    bookmarksLoaded,
    handleRemoteDeviceRevoked,
    replaceLikedIds,
    replaceBookmarkedIds,
  ]);

  useEffect(() => {
    if (!unlocked || !likesLoaded || !bookmarksLoaded) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void syncNow(), 300);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [unlocked, likesLoaded, bookmarksLoaded, likedIds, bookmarkedIds, syncNow]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const value = useMemo(() => status, [status]);
  return <SyncStatusContext.Provider value={value}>{children}</SyncStatusContext.Provider>;
}

export function useVaultSyncStatus() {
  const context = useContext(SyncStatusContext);
  if (!context) throw new Error('useVaultSyncStatus must be used within VaultSyncProvider.');
  return context;
}
