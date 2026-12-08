export type PairRole = 'primary' | 'paired';

export const DIARY_MOODS = [
  { id: 'warm', label: 'Warm', color: '#F5D28A' },
  { id: 'grateful', label: 'Grateful', color: '#5EEAD4' },
  { id: 'missing', label: 'Missing You', color: '#FF8CCB' },
  { id: 'joyful', label: 'Joyful', color: '#FBBF24' },
  { id: 'night', label: 'Late Night', color: '#A78BFA' },
  { id: 'milestone', label: 'Milestone', color: '#FF5FA5' },
] as const;

export type DiaryMoodId = (typeof DIARY_MOODS)[number]['id'];

export interface DiaryPlaintextPayload {
  title: string;
  body: string;
  mood: DiaryMoodId | null;
  entryDate: string;
}

export type DiarySyncStatus = 'local' | 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed';

export interface LocalDiaryEntry {
  id: string;
  authorDeviceId: string;
  authorRole: PairRole;
  entryDate: string;
  title: string;
  body: string;
  mood: DiaryMoodId | null;
  version: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  syncStatus: DiarySyncStatus;
  lastError?: string;
}

export type ChatDeliveryStatus = 'pending' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface ChatPlaintextPayload {
  text: string;
  replyToId?: string | null;
  replyToExcerpt?: string | null;
}

export interface LocalChatMessage {
  id: string;
  seq: number | null;
  senderDeviceId: string;
  senderRole: PairRole;
  clientCreatedAt: string;
  text: string;
  replyToId: string | null;
  replyToExcerpt: string | null;
  deliveredTo: Record<string, string>;
  readBy: Record<string, string>;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  localStatus: ChatDeliveryStatus;
  lastError?: string;
}

export interface PairAuthorInfo {
  deviceId: string;
  role: PairRole;
  fingerprint: string;
  displayName: string | null;
}

export interface PrivateSpaceLocalSnapshot {
  version: 1;
  diaryEntries: LocalDiaryEntry[];
  diaryOutboxIds: string[];
  diaryLastSyncAt: string | null;
  diaryDraft: {
    id: string | null;
    title: string;
    body: string;
    mood: DiaryMoodId | null;
    entryDate: string;
  } | null;
  chatMessages: LocalChatMessage[];
  chatOutboxIds: string[];
  chatLastSyncAt: string | null;
  hideHomePreview: boolean;
  myDisplayName: string | null;
}

export function createEmptyPrivateSpaceSnapshot(): PrivateSpaceLocalSnapshot {
  return {
    version: 1,
    diaryEntries: [],
    diaryOutboxIds: [],
    diaryLastSyncAt: null,
    diaryDraft: null,
    chatMessages: [],
    chatOutboxIds: [],
    chatLastSyncAt: null,
    hideHomePreview: false,
    myDisplayName: null,
  };
}

export function formatIsoDateYmd(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function resolveAuthorAttribution(
  deviceId: string,
  role: PairRole,
  authors: Record<string, PairAuthorInfo>,
  myDeviceId: string | null,
): { label: string; badge: string; isMe: boolean } {
  const isMe = Boolean(myDeviceId && deviceId === myDeviceId);
  const customName = authors[deviceId]?.displayName?.trim();
  const badge = role === 'primary' ? 'Primary' : 'Paired';
  if (customName) {
    return { label: customName, badge: isMe ? 'You' : badge, isMe };
  }
  return {
    label: isMe ? 'You (This Device)' : role === 'primary' ? 'Primary Partner' : 'Paired Partner',
    badge,
    isMe,
  };
}

export function buildDiaryAad(vaultId: string, entryId: string): string {
  return `arya-private-diary-v1:${vaultId.toLowerCase()}:${entryId.toLowerCase()}`;
}

export function buildChatAad(vaultId: string, messageId: string): string {
  return `arya-private-chat-v1:${vaultId.toLowerCase()}:${messageId.toLowerCase()}`;
}

export function buildProfileAad(vaultId: string, deviceId: string): string {
  return `arya-private-profile-v1:${vaultId.toLowerCase()}:${deviceId.toLowerCase()}`;
}

export function mergeRemoteDiaryEntries(
  localEntries: LocalDiaryEntry[],
  remoteEntries: LocalDiaryEntry[],
  outboxIds: Set<string>,
): LocalDiaryEntry[] {
  const merged = new Map<string, LocalDiaryEntry>();
  for (const local of localEntries) {
    merged.set(local.id, local);
  }
  for (const remote of remoteEntries) {
    const existing = merged.get(remote.id);
    if (existing && outboxIds.has(remote.id)) {
      // Keep local queued draft unless server moved beyond expected base version -> mark conflict
      if (remote.version > existing.version) {
        merged.set(remote.id, {
          ...existing,
          syncStatus: 'conflict',
          lastError: 'This entry was also updated on a paired device.',
        });
      }
      continue;
    }
    if (!existing || remote.version >= existing.version || existing.syncStatus === 'synced') {
      merged.set(remote.id, { ...remote, syncStatus: 'synced', lastError: undefined });
    }
  }
  return Array.from(merged.values()).sort((a, b) => {
    if (a.entryDate !== b.entryDate) return b.entryDate.localeCompare(a.entryDate);
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function createConflictCopyFromLocal(
  local: LocalDiaryEntry,
  newId: string,
  nowIso: string,
): LocalDiaryEntry {
  return {
    ...local,
    id: newId,
    title: local.title.includes('(Your Copy)') ? local.title : `${local.title || 'Untitled Note'} (Your Copy)`,
    version: 0,
    deletedAt: null,
    syncStatus: 'pending',
    lastError: undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function filterAndGroupDiaryEntries(
  entries: LocalDiaryEntry[],
  filters: {
    query?: string;
    selectedDate?: string | null;
    selectedMonth?: string | null;
    selectedMood?: DiaryMoodId | null;
  },
): LocalDiaryEntry[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  return entries
    .filter((entry) => {
      if (entry.deletedAt) return false;
      if (filters.selectedDate && entry.entryDate !== filters.selectedDate) return false;
      if (filters.selectedMonth && !entry.entryDate.startsWith(filters.selectedMonth)) return false;
      if (filters.selectedMood && entry.mood !== filters.selectedMood) return false;
      if (q) {
        const hay = `${entry.title}\n${entry.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.entryDate !== b.entryDate) return b.entryDate.localeCompare(a.entryDate);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

export function resolveOutgoingChatStatus(
  msg: LocalChatMessage,
  myDeviceId: string | null,
): ChatDeliveryStatus {
  if (!myDeviceId || msg.senderDeviceId !== myDeviceId) {
    return 'read';
  }
  if (msg.localStatus === 'pending' || msg.localStatus === 'sending' || msg.localStatus === 'failed') {
    return msg.localStatus;
  }
  const hasOtherRead = Object.keys(msg.readBy).some((id) => id !== myDeviceId);
  if (hasOtherRead) return 'read';
  const hasOtherDelivered = Object.keys(msg.deliveredTo).some((id) => id !== myDeviceId);
  if (hasOtherDelivered) return 'delivered';
  return 'sent';
}

export function mergeChatMessages(
  existing: LocalChatMessage[],
  incoming: LocalChatMessage[],
  myDeviceId: string | null,
): LocalChatMessage[] {
  const byId = new Map<string, LocalChatMessage>();
  for (const msg of existing) {
    byId.set(msg.id, msg);
  }
  for (const remote of incoming) {
    const prev = byId.get(remote.id);
    const merged: LocalChatMessage = {
      ...remote,
      text: remote.text || prev?.text || '',
      localStatus: resolveOutgoingChatStatus(remote, myDeviceId),
      lastError: undefined,
    };
    byId.set(remote.id, merged);
  }
  return Array.from(byId.values()).sort((a, b) => {
    if (a.seq !== null && b.seq !== null && a.seq !== b.seq) {
      return a.seq - b.seq;
    }
    const timeDiff = Date.parse(a.clientCreatedAt) - Date.parse(b.clientCreatedAt);
    if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
}

export function computeUnreadChatCount(
  messages: LocalChatMessage[],
  myDeviceId: string | null,
): number {
  if (!myDeviceId) return 0;
  let unread = 0;
  for (const msg of messages) {
    if (msg.deletedAt) continue;
    if (msg.senderDeviceId === myDeviceId) continue;
    if (!(myDeviceId in msg.readBy)) {
      unread += 1;
    }
  }
  return unread;
}

export function buildRetryBackoffMs(attempt: number): number {
  const clampedAttempt = Math.max(0, Math.min(6, attempt));
  return Math.min(30000, 1000 * Math.pow(2, clampedAttempt));
}
