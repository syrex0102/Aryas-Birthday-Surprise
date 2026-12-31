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

export interface ChatAttachmentMeta {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  fileExtension: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  attachmentKeyBase64: string;
  ciphertextSha256: string;
  plaintextSha256: string;
  localUri?: string | null;
  chunked?: boolean;
  chunkCount?: number;
  chunkPlainBytes?: number;
}

export type ChatMessageKind =
  | 'text'
  | 'media'
  | 'file'
  | 'system'
  | 'voice'
  | 'video'
  | 'poll'
  | 'contact'
  | 'postcard'
  | 'sticker'
  | 'capsule';

export type ChatMessageEffectId = 'hearts' | 'sparkles' | 'glow' | 'confetti' | 'anniversary';

export type DiaryVisibility = 'private' | 'shared';

export interface DiaryVersionSnapshot {
  version: number;
  title: string;
  body: string;
  savedAt: string;
  editorName: string;
}

export interface DiaryVoiceNoteMeta {
  id: string;
  localUri?: string | null;
  durationSec: number;
  createdAt: string;
  encryptedAttachment?: ChatAttachmentMeta | null;
}

export interface DiaryMediaAttachmentMeta {
  id: string;
  kind: 'photo' | 'video' | 'handwriting';
  localUri?: string | null;
  width?: number;
  height?: number;
  durationSec?: number;
  encryptedAttachment?: ChatAttachmentMeta | null;
}

export interface DiaryPartnerAddition {
  authorName: string;
  authorRole: PairRole;
  body: string;
  updatedAt: string;
}

export interface DiaryCommentItem {
  id: string;
  authorName: string;
  authorRole: PairRole;
  text: string;
  createdAt: string;
}

export interface DiaryLocationTag {
  label: string;
  latitude?: number;
  longitude?: number;
}

export interface DiaryPlaintextPayload {
  title: string;
  body: string;
  mood: DiaryMoodId | null;
  entryDate: string;
  visibility?: DiaryVisibility;
  tags?: string[];
  templateId?: string | null;
  coverId?: string | null;
  versions?: DiaryVersionSnapshot[];
  voiceNotes?: DiaryVoiceNoteMeta[];
  mediaAttachments?: DiaryMediaAttachmentMeta[];
  partnerAddition?: DiaryPartnerAddition | null;
  comments?: DiaryCommentItem[];
  locationTag?: DiaryLocationTag | null;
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
  visibility?: DiaryVisibility;
  tags?: string[];
  templateId?: string | null;
  coverId?: string | null;
  versions?: DiaryVersionSnapshot[];
  voiceNotes?: DiaryVoiceNoteMeta[];
  mediaAttachments?: DiaryMediaAttachmentMeta[];
  partnerAddition?: DiaryPartnerAddition | null;
  comments?: DiaryCommentItem[];
  locationTag?: DiaryLocationTag | null;
  keyVersion?: 1 | 2;
  dekBase64?: string | null;
  sharedDeviceIds?: string[];
  isBookmarked?: boolean;
  lastOpenedAt?: string | null;
  readingProgress?: number;
  version: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  syncStatus: DiarySyncStatus;
  lastError?: string;
}

export type ChatDeliveryStatus = 'pending' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface ChatSystemEventPayload {
  systemType: 'reaction';
  targetMessageId: string;
  emoji: string;
  action: 'add' | 'remove';
}

export interface ChatPollPayload {
  id: string;
  question: string;
  options: string[];
  allowMultiple: boolean;
  closedAt?: string | null;
}

export interface ChatContactCardPayload {
  name: string;
  phone?: string;
  note?: string;
}

export interface ChatPostcardPayload {
  templateId: string;
  title: string;
  body: string;
  attachmentId?: string;
}

export interface ChatPlaintextPayload {
  text: string;
  replyToId?: string | null;
  replyToExcerpt?: string | null;
  attachment?: ChatAttachmentMeta | null;
  systemEvent?: ChatSystemEventPayload | null;
  forwardedFrom?: { senderName: string; originalDate: string } | null;
  poll?: ChatPollPayload | null;
  contactCard?: ChatContactCardPayload | null;
  postcard?: ChatPostcardPayload | null;
  capsuleUnlockAt?: string | null;
  effect?: ChatMessageEffectId | null;
}

export interface LocalChatMessage {
  id: string;
  seq: number | null;
  senderDeviceId: string;
  senderRole: PairRole;
  /** Device this message was encrypted for. Only used for messages I sent. */
  recipientDeviceId?: string | null;
  clientCreatedAt: string;
  protocolVersion?: 1 | 2;
  messageKind?: ChatMessageKind;
  text: string;
  replyToId: string | null;
  replyToExcerpt: string | null;
  attachment?: ChatAttachmentMeta | null;
  systemEvent?: ChatSystemEventPayload | null;
  forwardedFrom?: { senderName: string; originalDate: string } | null;
  poll?: ChatPollPayload | null;
  contactCard?: ChatContactCardPayload | null;
  postcard?: ChatPostcardPayload | null;
  capsuleUnlockAt?: string | null;
  effect?: ChatMessageEffectId | null;
  reactions?: Record<string, string[]>;
  pinnedAt?: string | null;
  editedAt?: string | null;
  decryptionError?: string | null;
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
  signalIdentityKey?: string | null;
  signalFingerprint?: string | null;
  signalLastSeenAt?: string | null;
  liveLastSeenAt?: string | null;
  isOnline?: boolean;
  identityChanged?: boolean;
}

export function isTransientSyncError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  if (!msg) return false;
  return (
    msg.includes('network request failed') ||
    msg.includes('failed to send a request to the edge function') ||
    msg.includes('unknownhostexception') ||
    msg.includes('unable to resolve host') ||
    msg.includes('eai_again') ||
    msg.includes('name resolution') ||
    msg.includes('dns') ||
    msg.includes('sockettimeoutexception') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline') ||
    msg.includes('network error') ||
    msg.includes('econnreset') ||
    msg.includes('enotfound') ||
    msg.includes('service unavailable') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504')
  );
}

export type NotificationPrivacyMode = 'generic' | 'sender_only' | 'preview';

export interface DraftAttachmentItem {
  id: string;
  uri: string;
  fileName: string;
  mimeType: string;
  isImage: boolean;
  messageKind: 'media' | 'video' | 'file' | 'voice' | 'sticker';
  width?: number;
  height?: number;
}

export function sanitizeDraftAttachments(raw: unknown): DraftAttachmentItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is DraftAttachmentItem =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as DraftAttachmentItem).id === 'string' &&
      typeof (item as DraftAttachmentItem).uri === 'string' &&
      typeof (item as DraftAttachmentItem).fileName === 'string' &&
      typeof (item as DraftAttachmentItem).mimeType === 'string',
  );
}

export interface PrivateSpaceLocalSnapshot {
  version: 2;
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
  chatDraft: string;
  chatDraftAttachments: DraftAttachmentItem[];
  conversationMuted: boolean;
  conversationPinned: boolean;
  conversationArchived: boolean;
  notificationPrivacyMode: NotificationPrivacyMode;
  hideHomePreview: boolean;
  myDisplayName: string | null;
  myPermanentNameLocked?: boolean;
  savedMessageIds?: string[];
  chatWallpaperId?: string;
  customWallpaperUri?: string | null;
  notificationSoundId?: string;
  eventSoundId?: string;
  sendConfirmationEnabled?: boolean;
  presenceVisible?: boolean;
  readReceiptsEnabled?: boolean;
  quietHours?: { enabled: boolean; startHour: number; endHour: number };
  momentsHidden?: boolean;
  personalStickers?: Array<{ id: string; uri: string; createdAt: string }>;
  verifiedSafetyNumbers: Record<string, string>;
}

export function createEmptyPrivateSpaceSnapshot(): PrivateSpaceLocalSnapshot {
  return {
    version: 2,
    diaryEntries: [],
    diaryOutboxIds: [],
    diaryLastSyncAt: null,
    diaryDraft: null,
    chatMessages: [],
    chatOutboxIds: [],
    chatLastSyncAt: null,
    chatDraft: '',
    chatDraftAttachments: [],
    conversationMuted: false,
    conversationPinned: true,
    conversationArchived: false,
    notificationPrivacyMode: 'generic',
    hideHomePreview: false,
    myDisplayName: null,
    myPermanentNameLocked: false,
    savedMessageIds: [],
    chatWallpaperId: 'midnight-velvet',
    customWallpaperUri: null,
    notificationSoundId: 'chime-soft',
    eventSoundId: 'soft-romantic',
    sendConfirmationEnabled: false,
    presenceVisible: true,
    readReceiptsEnabled: true,
    quietHours: { enabled: false, startHour: 23, endHour: 7 },
    momentsHidden: false,
    personalStickers: [],
    verifiedSafetyNumbers: {},
  };
}

export const PRIMARY_PERMANENT_DISPLAY_NAME = 'Anup';

/**
 * Validates one-time permanent display name rules:
 * - Primary device is always assigned permanent 'Anup' and cannot change it.
 * - Paired device enters once and can never claim any whitespace/case variation of 'anup'.
 */
export function validatePermanentDisplayName(
  role: PairRole,
  rawName: string,
): { valid: true; normalized: string } | { valid: false; error: string } {
  const trimmed = typeof rawName === 'string' ? rawName.trim().slice(0, 32) : '';
  if (role === 'primary') {
    if (trimmed && trimmed.toLowerCase() !== 'anup') {
      return {
        valid: false,
        error: 'The primary device display name is permanently reserved as Anup.',
      };
    }
    return { valid: true, normalized: PRIMARY_PERMANENT_DISPLAY_NAME };
  }
  if (!trimmed) {
    return { valid: false, error: 'Please enter a personal display name.' };
  }
  if (trimmed.toLowerCase() === 'anup') {
    return {
      valid: false,
      error: 'The display name "Anup" is reserved for the primary device. Please choose your own name (for example, Arya).',
    };
  }
  return { valid: true, normalized: trimmed };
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
  if (role === 'primary') {
    return {
      label: PRIMARY_PERMANENT_DISPLAY_NAME,
      badge: isMe ? 'You' : 'Primary',
      isMe,
    };
  }
  const customName = authors[deviceId]?.displayName?.trim();
  const safePaired =
    customName && customName.toLowerCase() !== 'anup' ? customName : null;
  if (safePaired) {
    return { label: safePaired, badge: isMe ? 'You' : 'Paired', isMe };
  }
  return {
    label: isMe ? 'You (Paired)' : 'Paired Partner',
    badge: 'Paired',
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

function preserveDiaryAttachmentUris<
  T extends { id: string; localUri?: string | null; encryptedAttachment?: ChatAttachmentMeta | null },
>(remoteList: T[] | undefined, localList: T[] | undefined): T[] | undefined {
  if (!remoteList) return localList;
  const localById = new Map<string, T>();
  for (const item of localList ?? []) {
    localById.set(item.id, item);
  }
  return remoteList.map((item) => {
    const prev = localById.get(item.id);
    const sameCipher =
      prev?.encryptedAttachment?.attachmentId &&
      item.encryptedAttachment?.attachmentId &&
      prev.encryptedAttachment.attachmentId === item.encryptedAttachment.attachmentId;
    const cachedUri = item.localUri ?? (sameCipher || !item.encryptedAttachment ? prev?.localUri : undefined);
    return cachedUri ? { ...item, localUri: cachedUri } : item;
  });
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
      merged.set(remote.id, {
        ...remote,
        isBookmarked: existing?.isBookmarked ?? remote.isBookmarked ?? false,
        lastOpenedAt: existing?.lastOpenedAt ?? remote.lastOpenedAt ?? null,
        readingProgress: existing?.readingProgress ?? remote.readingProgress ?? 0,
        dekBase64: remote.dekBase64 ?? existing?.dekBase64 ?? null,
        voiceNotes: preserveDiaryAttachmentUris(remote.voiceNotes, existing?.voiceNotes),
        mediaAttachments: preserveDiaryAttachmentUris(remote.mediaAttachments, existing?.mediaAttachments),
        syncStatus: 'synced',
        lastError: undefined,
      });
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
    const localUri =
      remote.attachment?.localUri ??
      (prev?.attachment &&
      remote.attachment &&
      prev.attachment.attachmentId === remote.attachment.attachmentId
        ? prev.attachment.localUri
        : undefined);
    const mergedAttachment = remote.attachment
      ? { ...remote.attachment, ...(localUri ? { localUri } : {}) }
      : prev?.attachment ?? null;

    const merged: LocalChatMessage = {
      ...remote,
      text: remote.text || prev?.text || '',
      replyToId: remote.replyToId ?? prev?.replyToId ?? null,
      replyToExcerpt: remote.replyToExcerpt ?? prev?.replyToExcerpt ?? null,
      attachment: mergedAttachment,
      systemEvent: remote.systemEvent ?? prev?.systemEvent ?? null,
      reactions: prev?.reactions ?? remote.reactions,
      localStatus: resolveOutgoingChatStatus(remote, myDeviceId),
      lastError: undefined,
    };
    byId.set(remote.id, merged);
  }

  const ordered = Array.from(byId.values()).sort((a, b) => {
    if (a.seq !== null && b.seq !== null && a.seq !== b.seq) {
      return a.seq - b.seq;
    }
    const timeDiff = Date.parse(a.clientCreatedAt) - Date.parse(b.clientCreatedAt);
    if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });

  // Fold encrypted system reaction events deterministically into target messages
  const reactionMap = new Map<string, Record<string, Set<string>>>();
  for (const msg of ordered) {
    if (msg.deletedAt || msg.messageKind !== 'system' || msg.systemEvent?.systemType !== 'reaction') {
      continue;
    }
    const { targetMessageId, emoji, action } = msg.systemEvent;
    if (!targetMessageId || !emoji) continue;
    let byEmoji = reactionMap.get(targetMessageId);
    if (!byEmoji) {
      byEmoji = {};
      reactionMap.set(targetMessageId, byEmoji);
    }
    if (!byEmoji[emoji]) byEmoji[emoji] = new Set<string>();
    if (action === 'add') {
      // Enforce single active reaction per device/user so switching reaction replaces the prior one without duplicates
      for (const senders of Object.values(byEmoji)) {
        senders.delete(msg.senderDeviceId);
      }
      byEmoji[emoji].add(msg.senderDeviceId);
    } else {
      byEmoji[emoji].delete(msg.senderDeviceId);
    }
  }

  return ordered.map((msg) => {
    const targetReactions = reactionMap.get(msg.id);
    if (!targetReactions) return msg;
    const record: Record<string, string[]> = {};
    for (const [emoji, senders] of Object.entries(targetReactions)) {
      if (senders.size > 0) record[emoji] = Array.from(senders);
    }
    return { ...msg, reactions: record };
  });
}

export function computeUnreadChatCount(
  messages: LocalChatMessage[],
  myDeviceId: string | null,
  myRole?: PairRole | null,
): number {
  if (!myDeviceId) return 0;
  let unread = 0;
  for (const msg of messages) {
    if (msg.deletedAt) continue;
    if (msg.messageKind === 'system' || msg.systemEvent) continue;
    if (msg.senderDeviceId === myDeviceId) continue;
    // A message from my own other linked phone is not a partner message.
    if (myRole && msg.senderRole === myRole) continue;
    if (!(myDeviceId in msg.readBy)) {
      unread += 1;
    }
  }
  return unread;
}

/**
 * Which remote device a message belongs to from this device's point of view.
 * Incoming messages belong to the sender. Outgoing messages belong to the
 * device they were encrypted for. Older broadcast messages without a recipient
 * stay in the legacy single-partner conversation.
 */
export function resolveChatPartnerDeviceId(
  msg: Pick<LocalChatMessage, 'senderDeviceId' | 'recipientDeviceId'>,
  myDeviceId: string | null,
  legacyPartnerDeviceId?: string | null,
): string | null {
  if (!myDeviceId) return null;
  if (msg.senderDeviceId.toLowerCase() !== myDeviceId.toLowerCase()) {
    return msg.senderDeviceId;
  }
  return msg.recipientDeviceId ?? legacyPartnerDeviceId ?? null;
}

/** Keep only the messages that belong to one private conversation. */
export function filterChatMessagesForPartner(
  messages: LocalChatMessage[],
  myDeviceId: string | null,
  partnerDeviceId: string | null,
  legacyPartnerDeviceId?: string | null,
): LocalChatMessage[] {
  if (!myDeviceId || !partnerDeviceId) return messages;
  const target = partnerDeviceId.toLowerCase();
  return messages.filter((msg) => {
    const partner = resolveChatPartnerDeviceId(msg, myDeviceId, legacyPartnerDeviceId);
    return partner?.toLowerCase() === target;
  });
}

/** Unread incoming messages for one private conversation. */
export function computeUnreadChatCountForPartner(
  messages: LocalChatMessage[],
  myDeviceId: string | null,
  partnerDeviceId: string | null,
  legacyPartnerDeviceId?: string | null,
): number {
  if (!myDeviceId || !partnerDeviceId) return 0;
  const target = partnerDeviceId.toLowerCase();
  let unread = 0;
  for (const msg of messages) {
    if (msg.deletedAt) continue;
    if (msg.messageKind === 'system' || msg.systemEvent) continue;
    if (msg.senderDeviceId.toLowerCase() === myDeviceId.toLowerCase()) continue;
    const partner = resolveChatPartnerDeviceId(msg, myDeviceId, legacyPartnerDeviceId);
    if (partner?.toLowerCase() !== target) continue;
    if (!(myDeviceId in msg.readBy)) unread += 1;
  }
  return unread;
}

/**
 * Pick decrypted chat messages that should raise a local notification.
 * Rules:
 * - never notify about my own messages (this device or my own other linked phone)
 * - never notify while I am looking at the open conversation
 * - never notify twice for the same message id
 * - never notify about messages I already read (stale rows after restart or ACK updates)
 * - skip deleted rows and encrypted system events
 */
export function selectIncomingChatNotifications(
  incoming: LocalChatMessage[],
  opts: {
    myDeviceId: string | null;
    myRole?: PairRole | null;
    alreadyNotified: Set<string> | readonly string[];
    conversationOpen: boolean;
  },
): LocalChatMessage[] {
  if (!opts.myDeviceId || opts.conversationOpen) return [];
  const see = opts.alreadyNotified;
  const isNotified = (id: string) =>
    see instanceof Set ? see.has(id) : (see as readonly string[]).includes(id);
  return incoming.filter((msg) => {
    if (msg.deletedAt != null) return false;
    if (msg.messageKind === 'system' || msg.systemEvent) return false;
    if (msg.senderDeviceId.toLowerCase() === opts.myDeviceId!.toLowerCase()) return false;
    if (opts.myRole && msg.senderRole === opts.myRole) return false;
    if (isNotified(msg.id)) return false;
    if (opts.myDeviceId! in msg.readBy) return false;
    return true;
  });
}

export function estimateReadingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    out += hasB1 ? BASE64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += hasB2 ? BASE64_CHARS[b2 & 63] : '=';
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[\r\n\s]/g, '');
  const padLen = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const byteLen = (clean.length * 3) / 4 - padLen;
  const bytes = new Uint8Array(byteLen);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);
    bytes[p++] = (c0 << 2) | (c1 >> 4);
    if (clean[i + 2] !== '=') bytes[p++] = ((c1 & 15) << 4) | (c2 >> 2);
    if (clean[i + 3] !== '=') bytes[p++] = ((c2 & 3) << 6) | c3;
  }
  return bytes;
}

export function utf8ToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

export function base64ToUtf8(b64: string): string {
  return new TextDecoder().decode(base64ToBytes(b64));
}

export function buildRetryBackoffMs(attempt: number): number {
  const clampedAttempt = Math.max(0, Math.min(6, attempt));
  return Math.min(30000, 1000 * Math.pow(2, clampedAttempt));
}
