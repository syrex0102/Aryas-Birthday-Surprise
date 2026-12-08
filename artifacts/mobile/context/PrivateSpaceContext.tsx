import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import * as Crypto from 'expo-crypto';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { PrivateVault, type DeviceIdentity } from '@/modules/private-vault/src';
import {
  acknowledgeChatMessages,
  deleteDiaryEntry as remoteDeleteDiaryEntry,
  deleteEncryptedChatMessage,
  fetchChatMessages,
  fetchDiaryEntries,
  fetchPairProfiles,
  isVaultSyncConfigured,
  sendEncryptedChatMessage,
  subscribePrivateSpaceChannel,
  updatePairProfile,
  upsertDiaryEntry as remoteUpsertDiaryEntry,
  type RemoteChatMessageRow,
  type RemoteDiaryEntryRow,
} from '@/modules/private-vault/VaultSyncService';
import {
  buildChatAad,
  buildDiaryAad,
  buildProfileAad,
  buildRetryBackoffMs,
  computeUnreadChatCount,
  createConflictCopyFromLocal,
  createEmptyPrivateSpaceSnapshot,
  filterAndGroupDiaryEntries,
  mergeChatMessages,
  mergeRemoteDiaryEntries,
  resolveAuthorAttribution,
  type ChatPlaintextPayload,
  type DiaryMoodId,
  type DiaryPlaintextPayload,
  type LocalChatMessage,
  type LocalDiaryEntry,
  type PairAuthorInfo,
  type PairRole,
  type PrivateSpaceLocalSnapshot,
} from '@/services/sync/privateSpaceModel';
import {
  clearPrivateSpaceSnapshot,
  loadPrivateSpaceSnapshot,
  savePrivateSpaceSnapshot,
} from '@/services/sync/PrivateSpaceStorage';

export type SpaceSyncConnectionState =
  | 'local-only'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'revoked';

interface PrivateSpaceContextValue {
  isLoaded: boolean;
  identity: DeviceIdentity | null;
  connectionState: SpaceSyncConnectionState;
  connectionLabel: string;
  diaryEntries: LocalDiaryEntry[];
  diaryDraft: PrivateSpaceLocalSnapshot['diaryDraft'];
  chatMessages: LocalChatMessage[];
  hasMoreOlderChat: boolean;
  unreadChatCount: number;
  partnerTyping: boolean;
  authorsByDeviceId: Record<string, PairAuthorInfo>;
  myDisplayName: string | null;
  privacyHideHomePreview: boolean;
  syncNow: (options?: { silent?: boolean }) => Promise<void>;
  saveDiaryEntry: (params: {
    id?: string;
    title: string;
    body: string;
    mood: DiaryMoodId | null;
    entryDate: string;
  }) => Promise<LocalDiaryEntry | null>;
  deleteDiaryEntry: (entryId: string) => Promise<void>;
  resolveDiaryConflictKeepBoth: (entryId: string) => Promise<void>;
  setDiaryDraft: (draft: PrivateSpaceLocalSnapshot['diaryDraft']) => void;
  sendChatMessage: (
    text: string,
    replyTo?: { id: string; excerpt: string } | null,
  ) => Promise<void>;
  retryChatMessage: (messageId: string) => Promise<void>;
  deleteChatMessage: (messageId: string) => Promise<void>;
  loadEarlierChat: () => Promise<void>;
  markMessengerActive: (active: boolean) => void;
  notifyTyping: (typing: boolean) => void;
  setMyDisplayName: (name: string) => Promise<void>;
  setPrivacyHideHomePreview: (hidden: boolean) => void;
  clearLocalSpaceCache: () => Promise<void>;
  getAuthorInfo: (deviceId: string, role: PairRole) => { label: string; badge: string; isMe: boolean };
}

const PrivateSpaceContext = createContext<PrivateSpaceContextValue | undefined>(undefined);

export function PrivateSpaceProvider({ children }: { children: React.ReactNode }) {
  const { unlocked, handleRemoteDeviceRevoked } = usePrivateAccess();
  const [identity, setIdentity] = useState<DeviceIdentity | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [snapshot, setSnapshot] = useState<PrivateSpaceLocalSnapshot>(createEmptyPrivateSpaceSnapshot);
  const [authorsByDeviceId, setAuthorsByDeviceId] = useState<Record<string, PairAuthorInfo>>({});
  const [connectionState, setConnectionState] = useState<SpaceSyncConnectionState>('local-only');
  const [hasMoreOlderChat, setHasMoreOlderChat] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const messengerActiveRef = useRef(false);
  const syncingRef = useRef(false);
  const retryAttemptsRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<{ sendTyping: (deviceId: string, typing: boolean) => void; unsubscribe: () => void } | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistSnapshot = useCallback((next: PrivateSpaceLocalSnapshot, vaultId?: string) => {
    const vid = vaultId ?? identityRef.current?.vaultId;
    if (!vid) return;
    void savePrivateSpaceSnapshot(vid, next).catch((err) => {
      console.warn('Could not persist private space cache:', err);
    });
  }, []);

  const updateSnapshot = useCallback(
    (updater: (prev: PrivateSpaceLocalSnapshot) => PrivateSpaceLocalSnapshot, shouldPersist = true) => {
      const next = updater(snapshotRef.current);
      if (next === snapshotRef.current) return;
      snapshotRef.current = next;
      setSnapshot(next);
      if (shouldPersist) {
        persistSnapshot(next);
      }
    },
    [persistSnapshot],
  );

  const decryptDiaryRow = useCallback(
    async (vaultId: string, row: RemoteDiaryEntryRow): Promise<LocalDiaryEntry | null> => {
      try {
        const plaintext = await PrivateVault.decryptText(
          row.ciphertext,
          buildDiaryAad(vaultId, row.id),
        );
        const parsed = JSON.parse(plaintext) as Partial<DiaryPlaintextPayload>;
        return {
          id: row.id,
          authorDeviceId: row.author_device_id,
          authorRole: row.author_role,
          entryDate: typeof parsed.entryDate === 'string' ? parsed.entryDate : row.entry_date,
          title: typeof parsed.title === 'string' ? parsed.title : '',
          body: typeof parsed.body === 'string' ? parsed.body : '',
          mood: (parsed.mood as DiaryMoodId | null) ?? null,
          version: Number(row.version),
          deletedAt: row.deleted_at,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          syncStatus: 'synced',
        };
      } catch (err) {
        console.warn('Failed to decrypt paired diary entry:', err);
        return null;
      }
    },
    [],
  );

  const decryptChatRow = useCallback(
    async (
      vaultId: string,
      row: RemoteChatMessageRow,
      myDeviceId: string | null,
    ): Promise<LocalChatMessage | null> => {
      try {
        const plaintext = await PrivateVault.decryptText(
          row.ciphertext,
          buildChatAad(vaultId, row.id),
        );
        const parsed = JSON.parse(plaintext) as Partial<ChatPlaintextPayload>;
        const msg: LocalChatMessage = {
          id: row.id,
          seq: Number(row.seq),
          senderDeviceId: row.sender_device_id,
          senderRole: row.sender_role,
          clientCreatedAt: row.client_created_at,
          text: typeof parsed.text === 'string' ? parsed.text : '',
          replyToId: typeof parsed.replyToId === 'string' ? parsed.replyToId : null,
          replyToExcerpt: typeof parsed.replyToExcerpt === 'string' ? parsed.replyToExcerpt : null,
          deliveredTo: row.delivered_to ?? {},
          readBy: row.read_by ?? {},
          deletedAt: row.deleted_at,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          localStatus: 'sent',
        };
        msg.localStatus =
          msg.senderDeviceId === myDeviceId
            ? Object.keys(msg.readBy).some((id) => id !== myDeviceId)
              ? 'read'
              : Object.keys(msg.deliveredTo).some((id) => id !== myDeviceId)
                ? 'delivered'
                : 'sent'
            : 'read';
        return msg;
      } catch (err) {
        console.warn('Failed to decrypt private message:', err);
        return null;
      }
    },
    [],
  );

  const isRevokedError = (err: unknown): boolean =>
    err instanceof Error && err.message.toLowerCase().includes('device_revoked');

  const acknowledgeVisibleMessages = useCallback(
    async (vaultId: string, deviceId: string, messages: LocalChatMessage[]) => {
      if (!isVaultSyncConfigured()) return;
      const deliveredIds: string[] = [];
      const readIds: string[] = [];

      for (const m of messages) {
        if (m.senderDeviceId === deviceId || m.deletedAt) continue;
        if (!(deviceId in m.deliveredTo)) {
          deliveredIds.push(m.id);
        }
        if (messengerActiveRef.current && !(deviceId in m.readBy)) {
          readIds.push(m.id);
        }
      }
      if (deliveredIds.length === 0 && readIds.length === 0) return;

      try {
        await acknowledgeChatMessages(vaultId, deviceId, deliveredIds.slice(0, 100), readIds.slice(0, 100));
        const nowIso = new Date().toISOString();
        const deliveredSet = new Set(deliveredIds);
        const readSet = new Set(readIds);
        updateSnapshot((prev) => ({
          ...prev,
          chatMessages: prev.chatMessages.map((msg) => {
            if (!deliveredSet.has(msg.id) && !readSet.has(msg.id)) return msg;
            return {
              ...msg,
              deliveredTo: deliveredSet.has(msg.id)
                ? { ...msg.deliveredTo, [deviceId]: nowIso }
                : msg.deliveredTo,
              readBy: readSet.has(msg.id)
                ? { ...msg.readBy, [deviceId]: nowIso }
                : msg.readBy,
            };
          }),
        }));
      } catch {
        // Non-fatal; will retry on next sync
      }
    },
    [updateSnapshot],
  );

  const syncNow = useCallback(
    async (options?: { silent?: boolean }) => {
      const id = identityRef.current;
      if (!unlocked || !id || (id.role !== 'primary' && id.role !== 'paired')) {
        setConnectionState('local-only');
        return;
      }
      if (!isVaultSyncConfigured()) {
        setConnectionState('local-only');
        return;
      }
      if (syncingRef.current) return;
      syncingRef.current = true;
      if (!options?.silent) {
        setConnectionState('syncing');
      }

      try {
        // 1. Sync pair profiles
        const { devices, profiles } = await fetchPairProfiles(id.vaultId, id.deviceId);
        const profileMap = new Map(profiles.map((p) => [p.device_id, p]));
        const nextAuthors: Record<string, PairAuthorInfo> = {};
        for (const dev of devices) {
          const p = profileMap.get(dev.device_id);
          let displayName: string | null = null;
          if (p) {
            try {
              const raw = await PrivateVault.decryptText(
                p.display_name_ciphertext,
                buildProfileAad(id.vaultId, dev.device_id),
              );
              const parsed = JSON.parse(raw) as { displayName?: string };
              displayName = typeof parsed.displayName === 'string' ? parsed.displayName : null;
            } catch {
              displayName = null;
            }
          }
          nextAuthors[dev.device_id] = {
            deviceId: dev.device_id,
            role: dev.role,
            fingerprint: dev.fingerprint,
            displayName,
          };
        }
        setAuthorsByDeviceId(nextAuthors);

        // 2. Flush pending Diary outbox idempotently
        let currentSnap = snapshotRef.current;
        for (const outboxId of [...currentSnap.diaryOutboxIds]) {
          const entry = currentSnap.diaryEntries.find((item) => item.id === outboxId);
          if (!entry) {
            updateSnapshot((prev) => ({
              ...prev,
              diaryOutboxIds: prev.diaryOutboxIds.filter((x) => x !== outboxId),
            }));
            continue;
          }
          try {
            if (entry.deletedAt) {
              const res = await remoteDeleteDiaryEntry(
                id.vaultId,
                id.deviceId,
                entry.id,
                entry.version > 0 ? entry.version : undefined,
              );
              if (res.deleted) {
                updateSnapshot((prev) => ({
                  ...prev,
                  diaryOutboxIds: prev.diaryOutboxIds.filter((x) => x !== outboxId),
                  diaryEntries: prev.diaryEntries.map((item) =>
                    item.id === outboxId
                      ? {
                          ...item,
                          version: res.entry?.version ?? item.version,
                          syncStatus: 'synced',
                          lastError: undefined,
                        }
                      : item,
                  ),
                }));
              } else {
                const remoteDec = await decryptDiaryRow(id.vaultId, res.serverEntry);
                updateSnapshot((prev) => ({
                  ...prev,
                  diaryOutboxIds: prev.diaryOutboxIds.filter((x) => x !== outboxId),
                  diaryEntries: prev.diaryEntries.map((item) =>
                    item.id === outboxId
                      ? {
                          ...(remoteDec ?? item),
                          deletedAt: item.deletedAt,
                          syncStatus: 'conflict',
                          lastError: 'Remote diary entry was edited before your delete synced.',
                        }
                      : item,
                  ),
                }));
              }
            } else {
              const payload: DiaryPlaintextPayload = {
                title: entry.title,
                body: entry.body,
                mood: entry.mood,
                entryDate: entry.entryDate,
              };
              const ciphertext = await PrivateVault.encryptText(
                JSON.stringify(payload),
                buildDiaryAad(id.vaultId, entry.id),
              );
              const res = await remoteUpsertDiaryEntry(id.vaultId, id.deviceId, {
                entryId: entry.id,
                entryDate: entry.entryDate,
                ciphertext,
                expectedVersion: entry.version,
              });
              if (!res.conflict) {
                updateSnapshot((prev) => ({
                  ...prev,
                  diaryOutboxIds: prev.diaryOutboxIds.filter((x) => x !== outboxId),
                  diaryEntries: prev.diaryEntries.map((item) =>
                    item.id === outboxId
                      ? {
                          ...item,
                          version: Number(res.entry.version),
                          updatedAt: res.entry.updated_at,
                          syncStatus: 'synced',
                          lastError: undefined,
                        }
                      : item,
                  ),
                }));
              } else {
                updateSnapshot((prev) => ({
                  ...prev,
                  diaryOutboxIds: prev.diaryOutboxIds.filter((x) => x !== outboxId),
                  diaryEntries: prev.diaryEntries.map((item) =>
                    item.id === outboxId
                      ? {
                          ...item,
                          syncStatus: 'conflict',
                          lastError: 'Updated simultaneously on another paired device.',
                        }
                      : item,
                  ),
                }));
              }
            }
          } catch (itemErr) {
            if (isRevokedError(itemErr)) throw itemErr;
            updateSnapshot((prev) => ({
              ...prev,
              diaryEntries: prev.diaryEntries.map((item) =>
                item.id === outboxId
                  ? {
                      ...item,
                      syncStatus: 'failed',
                      lastError: itemErr instanceof Error ? itemErr.message : 'Sync paused.',
                    }
                  : item,
              ),
            }));
          }
          currentSnap = snapshotRef.current;
        }

        // 3. Flush pending Chat outbox idempotently
        for (const chatId of [...snapshotRef.current.chatOutboxIds]) {
          const msg = snapshotRef.current.chatMessages.find((item) => item.id === chatId);
          if (!msg) {
            updateSnapshot((prev) => ({
              ...prev,
              chatOutboxIds: prev.chatOutboxIds.filter((x) => x !== chatId),
            }));
            continue;
          }
          try {
            const chatPayload: ChatPlaintextPayload = {
              text: msg.text,
              replyToId: msg.replyToId,
              replyToExcerpt: msg.replyToExcerpt,
            };
            const ciphertext = await PrivateVault.encryptText(
              JSON.stringify(chatPayload),
              buildChatAad(id.vaultId, msg.id),
            );
            const res = await sendEncryptedChatMessage(id.vaultId, id.deviceId, {
              messageId: msg.id,
              clientCreatedAt: msg.clientCreatedAt,
              ciphertext,
            });
            const confirmed = await decryptChatRow(id.vaultId, res.message, id.deviceId);
            updateSnapshot((prev) => ({
              ...prev,
              chatOutboxIds: prev.chatOutboxIds.filter((x) => x !== chatId),
              chatMessages: confirmed
                ? mergeChatMessages(prev.chatMessages, [confirmed], id.deviceId)
                : prev.chatMessages,
            }));
          } catch (chatErr) {
            if (isRevokedError(chatErr)) throw chatErr;
            updateSnapshot((prev) => ({
              ...prev,
              chatMessages: prev.chatMessages.map((item) =>
                item.id === chatId
                  ? {
                      ...item,
                      localStatus: 'failed',
                      lastError: chatErr instanceof Error ? chatErr.message : 'Message delivery queued.',
                    }
                  : item,
              ),
            }));
          }
        }

        // 4. Pull remote Diary deltas
        const diaryResp = await fetchDiaryEntries(
          id.vaultId,
          id.deviceId,
          snapshotRef.current.diaryLastSyncAt,
        );
        if (diaryResp.entries.length > 0) {
          const decryptedDiary: LocalDiaryEntry[] = [];
          for (const row of diaryResp.entries) {
            const dec = await decryptDiaryRow(id.vaultId, row);
            if (dec) decryptedDiary.push(dec);
          }
          if (decryptedDiary.length > 0) {
            updateSnapshot((prev) => ({
              ...prev,
              diaryLastSyncAt: diaryResp.serverTime,
              diaryEntries: mergeRemoteDiaryEntries(
                prev.diaryEntries,
                decryptedDiary,
                new Set(prev.diaryOutboxIds),
              ),
            }));
          }
        } else {
          updateSnapshot((prev) => ({ ...prev, diaryLastSyncAt: diaryResp.serverTime }));
        }

        // 5. Pull remote Chat messages (incremental or initial latest 50)
        const chatCursor = snapshotRef.current.chatLastSyncAt;
        const chatResp = await fetchChatMessages(
          id.vaultId,
          id.deviceId,
          chatCursor ? { updatedSince: chatCursor, limit: 100 } : { limit: 50 },
        );
        if (!chatCursor) {
          setHasMoreOlderChat(chatResp.hasMoreOlder);
        }
        const decryptedChat: LocalChatMessage[] = [];
        for (const row of chatResp.messages) {
          const dec = await decryptChatRow(id.vaultId, row, id.deviceId);
          if (dec) decryptedChat.push(dec);
        }
        let latestMessages = snapshotRef.current.chatMessages;
        if (decryptedChat.length > 0) {
          latestMessages = mergeChatMessages(snapshotRef.current.chatMessages, decryptedChat, id.deviceId);
          updateSnapshot((prev) => ({
            ...prev,
            chatLastSyncAt: chatResp.serverTime,
            chatMessages: latestMessages,
          }));
        } else {
          updateSnapshot((prev) => ({ ...prev, chatLastSyncAt: chatResp.serverTime }));
        }

        await acknowledgeVisibleMessages(id.vaultId, id.deviceId, latestMessages);
        retryAttemptsRef.current = 0;
        setConnectionState('synced');
      } catch (err) {
        if (isRevokedError(err)) {
          setConnectionState('revoked');
          void handleRemoteDeviceRevoked();
        } else {
          setConnectionState('offline');
          const delay = buildRetryBackoffMs(retryAttemptsRef.current);
          retryAttemptsRef.current += 1;
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            void syncNow({ silent: true });
          }, delay);
        }
      } finally {
        syncingRef.current = false;
      }
    },
    [
      acknowledgeVisibleMessages,
      decryptChatRow,
      decryptDiaryRow,
      handleRemoteDeviceRevoked,
      unlocked,
      updateSnapshot,
    ],
  );

  // Hydrate identity + encrypted local space snapshot on unlock
  useEffect(() => {
    let cancelled = false;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    if (!unlocked) {
      setIdentity(null);
      setIsLoaded(false);
      setSnapshot(createEmptyPrivateSpaceSnapshot());
      setAuthorsByDeviceId({});
      setConnectionState('local-only');
      channelRef.current?.unsubscribe();
      channelRef.current = null;
      return () => {
        cancelled = true;
      };
    }

    void (async () => {
      const devIdentity = await PrivateVault.getDeviceIdentity().catch(() => null);
      if (cancelled || !devIdentity) return;
      identityRef.current = devIdentity;
      setIdentity(devIdentity);

      const loaded = await loadPrivateSpaceSnapshot(devIdentity.vaultId);
      if (cancelled) return;
      snapshotRef.current = loaded;
      setSnapshot(loaded);
      setIsLoaded(true);

      await syncNow({ silent: false });

      if (cancelled || !isVaultSyncConfigured() || (devIdentity.role !== 'primary' && devIdentity.role !== 'paired')) {
        return;
      }
      const sub = await subscribePrivateSpaceChannel(devIdentity.vaultId, {
        onSpaceUpdate: () => {
          void syncNow({ silent: true });
        },
        onTyping: (senderId, typing) => {
          if (senderId === devIdentity.deviceId) return;
          setPartnerTyping(typing);
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          if (typing) {
            typingTimeoutRef.current = setTimeout(() => setPartnerTyping(false), 4000);
          }
        },
      }).catch(() => null);
      if (cancelled) {
        sub?.unsubscribe();
        return;
      }
      channelRef.current = sub;
    })();

    return () => {
      cancelled = true;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      channelRef.current?.unsubscribe();
      channelRef.current = null;
    };
  }, [syncNow, unlocked]);

  //Foreground resume sync
  useEffect(() => {
    if (!unlocked) return;
    const sub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        void syncNow({ silent: true });
      }
    });
    return () => sub.remove();
  }, [syncNow, unlocked]);

  const saveDiaryEntry = useCallback(
    async (params: {
      id?: string;
      title: string;
      body: string;
      mood: DiaryMoodId | null;
      entryDate: string;
    }): Promise<LocalDiaryEntry | null> => {
      const id = identityRef.current;
      if (!unlocked || !id) return null;

      const entryId = params.id ?? Crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const existing = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);

      const nextEntry: LocalDiaryEntry = existing
        ? {
            ...existing,
            title: params.title.trim(),
            body: params.body,
            mood: params.mood,
            entryDate: params.entryDate,
            deletedAt: null,
            updatedAt: nowIso,
            syncStatus: 'pending',
            lastError: undefined,
          }
        : {
            id: entryId,
            authorDeviceId: id.deviceId,
            authorRole: id.role === 'paired' ? 'paired' : 'primary',
            entryDate: params.entryDate,
            title: params.title.trim(),
            body: params.body,
            mood: params.mood,
            version: 0,
            deletedAt: null,
            createdAt: nowIso,
            updatedAt: nowIso,
            syncStatus: 'pending',
          };

      updateSnapshot((prev) => ({
        ...prev,
        diaryEntries: [
          nextEntry,
          ...prev.diaryEntries.filter((item) => item.id !== entryId),
        ],
        diaryOutboxIds: prev.diaryOutboxIds.includes(entryId)
          ? prev.diaryOutboxIds
          : [...prev.diaryOutboxIds, entryId],
        diaryDraft: null,
      }));

      void syncNow({ silent: true });
      return nextEntry;
    },
    [syncNow, unlocked, updateSnapshot],
  );

  const deleteDiaryEntry = useCallback(
    async (entryId: string) => {
      const existing = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);
      if (!existing) return;

      if (existing.version === 0) {
        updateSnapshot((prev) => ({
          ...prev,
          diaryEntries: prev.diaryEntries.filter((e) => e.id !== entryId),
          diaryOutboxIds: prev.diaryOutboxIds.filter((x) => x !== entryId),
        }));
        return;
      }

      const nowIso = new Date().toISOString();
      updateSnapshot((prev) => ({
        ...prev,
        diaryEntries: prev.diaryEntries.map((item) =>
          item.id === entryId
            ? { ...item, deletedAt: nowIso, updatedAt: nowIso, syncStatus: 'pending' }
            : item,
        ),
        diaryOutboxIds: prev.diaryOutboxIds.includes(entryId)
          ? prev.diaryOutboxIds
          : [...prev.diaryOutboxIds, entryId],
      }));
      void syncNow({ silent: true });
    },
    [syncNow, updateSnapshot],
  );

  const resolveDiaryConflictKeepBoth = useCallback(
    async (entryId: string) => {
      const conflicting = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);
      if (!conflicting) return;
      const nowIso = new Date().toISOString();
      const fork = createConflictCopyFromLocal(conflicting, Crypto.randomUUID(), nowIso);

      updateSnapshot((prev) => ({
        ...prev,
        diaryLastSyncAt: null,
        diaryEntries: [
          fork,
          ...prev.diaryEntries.filter((e) => e.id !== entryId),
        ],
        diaryOutboxIds: [...prev.diaryOutboxIds.filter((x) => x !== entryId), fork.id],
      }));
      await syncNow({ silent: false });
    },
    [syncNow, updateSnapshot],
  );

  const setDiaryDraft = useCallback(
    (draft: PrivateSpaceLocalSnapshot['diaryDraft']) => {
      updateSnapshot((prev) => ({ ...prev, diaryDraft: draft }));
    },
    [updateSnapshot],
  );

  const sendChatMessage = useCallback(
    async (text: string, replyTo?: { id: string; excerpt: string } | null) => {
      const trimmed = text.trim();
      const id = identityRef.current;
      if (!trimmed || !unlocked || !id) return;

      const messageId = Crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const localMsg: LocalChatMessage = {
        id: messageId,
        seq: null,
        senderDeviceId: id.deviceId,
        senderRole: id.role === 'paired' ? 'paired' : 'primary',
        clientCreatedAt: nowIso,
        text: trimmed,
        replyToId: replyTo?.id ?? null,
        replyToExcerpt: replyTo?.excerpt ?? null,
        deliveredTo: {},
        readBy: {},
        deletedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        localStatus: 'sending',
      };

      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: mergeChatMessages(prev.chatMessages, [localMsg], id.deviceId),
        chatOutboxIds: [...prev.chatOutboxIds, messageId],
      }));

      channelRef.current?.sendTyping(id.deviceId, false);
      void syncNow({ silent: true });
    },
    [syncNow, unlocked, updateSnapshot],
  );

  const retryChatMessage = useCallback(
    async (messageId: string) => {
      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: prev.chatMessages.map((m) =>
          m.id === messageId ? { ...m, localStatus: 'pending', lastError: undefined } : m,
        ),
        chatOutboxIds: prev.chatOutboxIds.includes(messageId)
          ? prev.chatOutboxIds
          : [...prev.chatOutboxIds, messageId],
      }));
      await syncNow({ silent: true });
    },
    [syncNow, updateSnapshot],
  );

  const deleteChatMessage = useCallback(
    async (messageId: string) => {
      const id = identityRef.current;
      if (!id) return;
      const msg = snapshotRef.current.chatMessages.find((m) => m.id === messageId);
      if (!msg) return;

      if (msg.seq === null) {
        updateSnapshot((prev) => ({
          ...prev,
          chatMessages: prev.chatMessages.filter((m) => m.id !== messageId),
          chatOutboxIds: prev.chatOutboxIds.filter((x) => x !== messageId),
        }));
        return;
      }

      const nowIso = new Date().toISOString();
      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: prev.chatMessages.map((m) =>
          m.id === messageId ? { ...m, deletedAt: nowIso, updatedAt: nowIso } : m,
        ),
      }));

      if (isVaultSyncConfigured()) {
        try {
          await deleteEncryptedChatMessage(id.vaultId, id.deviceId, messageId);
        } catch {
          // Will re-sync
        }
      }
    },
    [updateSnapshot],
  );

  const loadEarlierChat = useCallback(async () => {
    const id = identityRef.current;
    if (!id || !isVaultSyncConfigured()) return;
    const seqs = snapshotRef.current.chatMessages
      .map((m) => m.seq)
      .filter((s): s is number => typeof s === 'number' && s > 0);
    if (seqs.length === 0) return;
    const oldestSeq = Math.min(...seqs);

    try {
      const res = await fetchChatMessages(id.vaultId, id.deviceId, {
        beforeSeq: oldestSeq,
        limit: 40,
      });
      setHasMoreOlderChat(res.hasMoreOlder);
      const dec: LocalChatMessage[] = [];
      for (const row of res.messages) {
        const msg = await decryptChatRow(id.vaultId, row, id.deviceId);
        if (msg) dec.push(msg);
      }
      if (dec.length > 0) {
        updateSnapshot((prev) => ({
          ...prev,
          chatMessages: mergeChatMessages(prev.chatMessages, dec, id.deviceId),
        }));
      }
    } catch {
      // Non-fatal pagination error
    }
  }, [decryptChatRow, updateSnapshot]);

  const markMessengerActive = useCallback(
    (active: boolean) => {
      messengerActiveRef.current = active;
      const id = identityRef.current;
      if (active && id) {
        void acknowledgeVisibleMessages(id.vaultId, id.deviceId, snapshotRef.current.chatMessages);
      }
    },
    [acknowledgeVisibleMessages],
  );

  const notifyTyping = useCallback((typing: boolean) => {
    const id = identityRef.current;
    if (!id || !channelRef.current) return;
    channelRef.current.sendTyping(id.deviceId, typing);
  }, []);

  const setMyDisplayName = useCallback(
    async (name: string) => {
      const cleaned = name.trim().slice(0, 32);
      const id = identityRef.current;
      updateSnapshot((prev) => ({ ...prev, myDisplayName: cleaned || null }));
      if (!id || !cleaned || !isVaultSyncConfigured()) return;
      try {
        const ciphertext = await PrivateVault.encryptText(
          JSON.stringify({ displayName: cleaned }),
          buildProfileAad(id.vaultId, id.deviceId),
        );
        await updatePairProfile(id.vaultId, id.deviceId, ciphertext);
        await syncNow({ silent: true });
      } catch {
        // Retry on next profile sync
      }
    },
    [syncNow, updateSnapshot],
  );

  const setPrivacyHideHomePreview = useCallback(
    (hidden: boolean) => {
      updateSnapshot((prev) => ({ ...prev, hideHomePreview: hidden }));
    },
    [updateSnapshot],
  );

  const clearLocalSpaceCache = useCallback(async () => {
    const id = identityRef.current;
    if (!id) return;
    await clearPrivateSpaceSnapshot(id.vaultId);
    const fresh: PrivateSpaceLocalSnapshot = {
      ...createEmptyPrivateSpaceSnapshot(),
      hideHomePreview: snapshotRef.current.hideHomePreview,
      myDisplayName: snapshotRef.current.myDisplayName,
    };
    snapshotRef.current = fresh;
    setSnapshot(fresh);
    void syncNow({ silent: true });
  }, [syncNow]);

  const getAuthorInfo = useCallback(
    (deviceId: string, role: PairRole) =>
      resolveAuthorAttribution(deviceId, role, authorsByDeviceId, identity?.deviceId ?? null),
    [authorsByDeviceId, identity?.deviceId],
  );

  const visibleDiaryEntries = useMemo(
    () => filterAndGroupDiaryEntries(snapshot.diaryEntries, {}),
    [snapshot.diaryEntries],
  );

  const unreadChatCount = useMemo(
    () => computeUnreadChatCount(snapshot.chatMessages, identity?.deviceId ?? null),
    [identity?.deviceId, snapshot.chatMessages],
  );

  const connectionLabel = useMemo(() => {
    if (connectionState === 'revoked') return 'Access revoked';
    if (connectionState === 'syncing') return 'Syncing E2EE…';
    if (connectionState === 'synced') return 'End-to-End Encrypted';
    if (connectionState === 'offline') return 'Offline · Queued safely';
    return 'Local E2EE Vault';
  }, [connectionState]);

  const value = useMemo<PrivateSpaceContextValue>(
    () => ({
      isLoaded,
      identity,
      connectionState,
      connectionLabel,
      diaryEntries: visibleDiaryEntries,
      diaryDraft: snapshot.diaryDraft,
      chatMessages: snapshot.chatMessages,
      hasMoreOlderChat,
      unreadChatCount,
      partnerTyping,
      authorsByDeviceId,
      myDisplayName: snapshot.myDisplayName,
      privacyHideHomePreview: snapshot.hideHomePreview,
      syncNow,
      saveDiaryEntry,
      deleteDiaryEntry,
      resolveDiaryConflictKeepBoth,
      setDiaryDraft,
      sendChatMessage,
      retryChatMessage,
      deleteChatMessage,
      loadEarlierChat,
      markMessengerActive,
      notifyTyping,
      setMyDisplayName,
      setPrivacyHideHomePreview,
      clearLocalSpaceCache,
      getAuthorInfo,
    }),
    [
      authorsByDeviceId,
      clearLocalSpaceCache,
      connectionLabel,
      connectionState,
      deleteChatMessage,
      deleteDiaryEntry,
      getAuthorInfo,
      hasMoreOlderChat,
      identity,
      isLoaded,
      loadEarlierChat,
      markMessengerActive,
      notifyTyping,
      partnerTyping,
      resolveDiaryConflictKeepBoth,
      retryChatMessage,
      saveDiaryEntry,
      sendChatMessage,
      setDiaryDraft,
      setMyDisplayName,
      setPrivacyHideHomePreview,
      snapshot.chatMessages,
      snapshot.diaryDraft,
      snapshot.hideHomePreview,
      snapshot.myDisplayName,
      syncNow,
      unreadChatCount,
      visibleDiaryEntries,
    ],
  );

  return (
    <PrivateSpaceContext.Provider value={value}>
      {children}
    </PrivateSpaceContext.Provider>
  );
}

export function usePrivateSpace(): PrivateSpaceContextValue {
  const ctx = useContext(PrivateSpaceContext);
  if (!ctx) {
    throw new Error('usePrivateSpace must be used within PrivateSpaceProvider');
  }
  return ctx;
}
