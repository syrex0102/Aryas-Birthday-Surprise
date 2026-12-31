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
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';
import { triggerCelebration } from '@/services/features/celebrationBus';
import {
  DEFAULT_EVENT_SOUND_ID,
  resolveNotificationSoundPreset,
} from '@/services/notifications/notificationSoundCatalog';
import {
  ensureAndroidNotificationChannels,
  isPushRegistrationInFlight,
  registerDevicePushToken,
  syncNativeCallActionAuth,
  type PushNotificationPrefs,
} from '@/services/notifications/pushRegistration';
import {
  PENDING_PAIRED_DISPLAY_NAME_KEY,
  usePrivateAccess,
} from '@/modules/private-vault/PrivateAccessContext';
import {
  PrivateVault,
  type DeviceIdentity,
  type SignalRecipientTarget,
  type SignalSafetyNumber,
} from '@/modules/private-vault/src';
import type { ListenSyncKind } from '@/services/audio/sharedMusicModel';
import {
  acknowledgeChatMessages,
  checkDeviceAccessStatus,
  deleteDiaryEntry as remoteDeleteDiaryEntry,
  deleteEncryptedChatMessage,
  deleteSharedRecord,
  downloadEncryptedChatAttachment,
  downloadEncryptedChatAttachmentChunk,
  editEncryptedChatMessage,
  fetchCallHistory,
  fetchChatMessages,
  fetchDiaryEntries,
  fetchPairProfiles,
  fetchSignalPreKeyBundle,
  isVaultSyncConfigured,
  listSharedRecords,
  notifyPartnerEvent,
  pinEncryptedChatMessage,
  pingPresence,
  registerSignalDeviceKeys,
  sendEncryptedChatMessage,
  shareDiaryEntryEnvelopes,
  subscribePrivateSpaceChannel,
  updatePairProfile,
  uploadEncryptedChatAttachment,
  uploadEncryptedChatAttachmentChunk,
  uploadEncryptedChatAttachmentManifest,
  upsertDiaryEntry as remoteUpsertDiaryEntry,
  upsertSharedRecord,
  type RemoteCallSessionRow,
  type RemoteCallStats,
  type RemoteChatMessageRow,
  type RemoteDiaryEntryRow,
  type RemotePairDevice,
  type RemoteSignalDevice,
  type SharedRecordType,
} from '@/modules/private-vault/VaultSyncService';
import {
  base64ToUtf8,
  buildChatAad,
  buildDiaryAad,
  buildProfileAad,
  buildRetryBackoffMs,
  computeUnreadChatCount,
  createConflictCopyFromLocal,
  createEmptyPrivateSpaceSnapshot,
  filterAndGroupDiaryEntries,
  isTransientSyncError,
  mergeChatMessages,
  mergeRemoteDiaryEntries,
  PRIMARY_PERMANENT_DISPLAY_NAME,
  resolveAuthorAttribution,
  selectIncomingChatNotifications,
  utf8ToBase64,
  validatePermanentDisplayName,
  type ChatAttachmentMeta,
  type ChatContactCardPayload,
  type ChatMessageEffectId,
  type ChatMessageKind,
  type ChatPlaintextPayload,
  type ChatPollPayload,
  type ChatPostcardPayload,
  type ChatSystemEventPayload,
  type DiaryCommentItem,
  type DiaryLocationTag,
  type DiaryMediaAttachmentMeta,
  type DiaryMoodId,
  type DiaryPartnerAddition,
  type DiaryPlaintextPayload,
  type DiaryVisibility,
  type DiaryVoiceNoteMeta,
  type LocalChatMessage,
  type LocalDiaryEntry,
  type NotificationPrivacyMode,
  type PairAuthorInfo,
  type DraftAttachmentItem,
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

type PendingAttachmentCipher =
  | {
      attachmentId: string;
      chunked?: undefined;
      ciphertextBase64: string;
      ciphertextSha256: string;
    }
  | {
      attachmentId: string;
      chunked: true;
      chunkCount: number;
      chunkPlainBytes: number;
      ciphertextSha256: string;
      plaintextSha256: string;
      sizeBytes: number;
    };

export interface DecryptedSharedFeatureRecord<T = Record<string, unknown>> {
  id: string;
  recordType: SharedRecordType;
  ownerDeviceId: string;
  ownerRole: PairRole;
  unlockAt: string | null;
  timeLocked: boolean;
  data: T | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LiveListenSyncPayload {
  sessionId: string;
  seq: number;
  /** Unique command identifier for idempotent deduplication across retries/echoes. */
  actionId?: string;
  /** Lamport monotonic command epoch shared across both paired devices (supersedes stale track pulses). */
  epoch?: number;
  trackId: string;
  trackTitle: string;
  isPlaying: boolean;
  positionSec: number;
  senderName: string;
  senderDeviceId: string;
  senderRole: PairRole;
  sentAtMs: number;
  /** Optional scheduled execution timestamp (ms in sender's clock). */
  executeAtMs?: number;
  /** NTP clock-offset calibration ping/pong fields. */
  pingId?: string;
  t0Ms?: number;
  t1Ms?: number;
  active: boolean;
  /** 'seek' jumps cleanly; 'stop' resets both devices to 0:00 and pauses; 'ping'/'pong' calibrate clock offset. Defaults to 'state'. */
  kind?: ListenSyncKind;
  /** Set by the receive layer. Live messages come from the realtime socket. */
  origin?: 'live' | 'persisted';
}

export interface PartnerPulsePayload {
  senderId: string;
  kind: 'heartbeat' | 'hug' | 'date_night';
  timestamp?: number;
  note?: string;
}

interface PrivateSpaceContextValue {
  isLoaded: boolean;
  identity: DeviceIdentity | null;
  connectionState: SpaceSyncConnectionState;
  connectionLabel: string;
  signalReady: boolean;
  changedIdentityDevices: PairAuthorInfo[];
  diaryEntries: LocalDiaryEntry[];
  diaryDraft: PrivateSpaceLocalSnapshot['diaryDraft'];
  chatMessages: LocalChatMessage[];
  hasMoreOlderChat: boolean;
  unreadChatCount: number;
  partnerTyping: boolean;
  chatDraft: string;
  chatDraftAttachments: DraftAttachmentItem[];
  conversationMuted: boolean;
  conversationPinned: boolean;
  conversationArchived: boolean;
  notificationPrivacyMode: NotificationPrivacyMode;
  authorsByDeviceId: Record<string, PairAuthorInfo>;
  myDisplayName: string | null;
  myPermanentNameLocked: boolean;
  pairIdentity: { primaryPermanentName: string; pairedPermanentName: string | null };
  privacyHideHomePreview: boolean;
  verifiedSafetyNumbers: Record<string, string>;
  savedMessageIds: string[];
  chatWallpaperId: string;
  customWallpaperUri: string | null;
  notificationSoundId: string;
  eventSoundId: string;
  sendConfirmationEnabled: boolean;
  presenceVisible: boolean;
  readReceiptsEnabled: boolean;
  quietHours: { enabled: boolean; startHour: number; endHour: number };
  momentsHidden: boolean;
  personalStickers: Array<{ id: string; uri: string; createdAt: string }>;
  callHistory: RemoteCallSessionRow[];
  callStats: RemoteCallStats;
  sharedRecords: DecryptedSharedFeatureRecord[];
  syncNow: (options?: { silent?: boolean }) => Promise<void>;
  refreshCallHistory: () => Promise<void>;
  saveDiaryEntry: (params: {
    id?: string;
    title: string;
    body: string;
    mood: DiaryMoodId | null;
    entryDate: string;
    visibility?: DiaryVisibility;
    tags?: string[];
    templateId?: string | null;
    coverId?: string | null;
    voiceNotes?: DiaryVoiceNoteMeta[];
    mediaAttachments?: DiaryMediaAttachmentMeta[];
    locationTag?: DiaryLocationTag | null;
  }) => Promise<LocalDiaryEntry | null>;
  updateDiaryVisibility: (entryId: string, visibility: DiaryVisibility) => Promise<void>;
  addDiaryPartnerAddition: (entryId: string, bodyText: string) => Promise<void>;
  addDiaryComment: (entryId: string, commentText: string) => Promise<void>;
  restoreDiaryVersion: (entryId: string, versionNumber: number) => Promise<void>;
  deleteDiaryEntry: (entryId: string) => Promise<void>;
  resolveDiaryConflictKeepBoth: (entryId: string) => Promise<void>;
  setDiaryDraft: (draft: PrivateSpaceLocalSnapshot['diaryDraft']) => void;
  toggleDiaryBookmark: (entryId: string) => void;
  markDiaryOpened: (entryId: string, readingProgress?: number) => void;
  sendChatMessage: (
    text: string,
    replyTo?: { id: string; excerpt: string } | null,
    extras?: {
      messageKind?: ChatMessageKind;
      forwardedFrom?: { senderName: string; originalDate: string } | null;
      poll?: ChatPollPayload | null;
      contactCard?: ChatContactCardPayload | null;
      postcard?: ChatPostcardPayload | null;
      capsuleUnlockAt?: string | null;
      effect?: ChatMessageEffectId | null;
      /** Encrypt only for this remote device (plus this device). */
      targetDeviceId?: string | null;
    },
  ) => Promise<void>;
  sendAttachmentMessage: (params: {
    uri: string;
    fileName: string;
    mimeType: string;
    isImage: boolean;
    messageKind?: 'media' | 'file' | 'voice' | 'video' | 'sticker';
    width?: number;
    height?: number;
    caption?: string;
    replyTo?: { id: string; excerpt: string } | null;
    targetDeviceId?: string | null;
  }) => Promise<void>;
  downloadAttachmentMedia: (messageId: string) => Promise<string | null>;
  downloadDiaryMediaAttachment: (
    entryId: string,
    kind: 'media' | 'voice',
    itemId: string,
  ) => Promise<string | null>;
  editChatMessage: (messageId: string, newText: string) => Promise<void>;
  pinChatMessage: (messageId: string, pinned: boolean) => Promise<void>;
  toggleSavedMessage: (messageId: string) => void;
  deleteChatMessageForSelf: (messageId: string) => void;
  sendReaction: (targetMessageId: string, emoji: string) => Promise<void>;
  retryChatMessage: (messageId: string) => Promise<void>;
  deleteChatMessage: (messageId: string) => Promise<void>;
  loadEarlierChat: () => Promise<void>;
  markMessengerActive: (active: boolean) => void;
  notifyTyping: (typing: boolean) => void;
  setChatDraft: (draft: string) => void;
  setChatDraftAttachments: (items: DraftAttachmentItem[]) => void;
  setConversationPrefs: (prefs: {
    muted?: boolean;
    pinned?: boolean;
    archived?: boolean;
  }) => void;
  setNotificationPrivacyMode: (mode: NotificationPrivacyMode) => void;
  setMyDisplayName: (name: string) => Promise<{ ok: boolean; error?: string }>;
  setPrivacyHideHomePreview: (hidden: boolean) => void;
  setChatWallpaper: (wallpaperId: string, customUri?: string | null) => void;
  setNotificationSound: (soundId: string) => void;
  setEventSound: (soundId: string) => void;
  setSendConfirmationEnabled: (enabled: boolean) => void;
  setPresenceVisible: (visible: boolean) => void;
  setReadReceiptsEnabled: (enabled: boolean) => void;
  setQuietHours: (hours: { enabled: boolean; startHour: number; endHour: number }) => void;
  setMomentsHidden: (hidden: boolean) => void;
  savePersonalSticker: (uri: string) => void;
  deletePersonalSticker: (stickerId: string) => void;
  upsertSharedFeature: (
    recordType: SharedRecordType,
    id: string,
    payload: Record<string, unknown>,
    unlockAt?: string | null,
  ) => Promise<void>;
  deleteSharedFeature: (recordType: SharedRecordType, id: string) => Promise<void>;
  uploadEncryptedAttachmentFile: (params: {
    localUri: string;
    fileName: string;
    mimeType: string;
    isImage?: boolean;
  }) => Promise<ChatAttachmentMeta>;
  downloadEncryptedAttachmentFile: (attachment: ChatAttachmentMeta) => Promise<string>;
  importChatBackupMessages: (restored: LocalChatMessage[]) => Promise<number>;
  clearLocalSpaceCache: () => Promise<void>;
  getAuthorInfo: (deviceId: string, role: PairRole) => { label: string; badge: string; isMe: boolean };
  getSafetyNumberForDevice: (remoteDeviceId: string) => Promise<SignalSafetyNumber | null>;
  verifySafetyNumberQrForDevice: (remoteDeviceId: string, scannedBase64: string) => Promise<boolean>;
  markSafetyNumberVerified: (remoteDeviceId: string, fingerprintDisplay: string) => void;
  trustChangedDeviceIdentity: (remoteDeviceId: string) => Promise<boolean>;
  rotateSignalPreKeys: () => Promise<boolean>;
  wrapSignalPayloadForDevices: (
    plaintextBase64: string,
    associatedData: string,
    onlyRole?: PairRole,
    options?: { onlyDeviceIds?: string[]; tolerateMissingPartner?: boolean },
  ) => Promise<Array<{ recipientDeviceId: string; ciphertextType: number; ciphertext: string }>>;
  registerCallSignalListener: (listener: () => void) => () => void;
  registerCallEndedListener: (
    listener: (payload: { callId: string; senderId: string; reason?: string; timestamp?: number }) => void,
  ) => () => void;
  broadcastInstantCallEnded: (payload: { callId: string; reason?: string }) => void;
  registerSpaceTableListener: (listener: (table: string) => void) => () => void;
  livePresenceByDeviceId: Record<string, { online: boolean; atMs: number; iso: string }>;
  registerListenSyncListener: (listener: (payload: LiveListenSyncPayload) => void) => () => void;
  broadcastListenSync: (payload: LiveListenSyncPayload, persist?: boolean) => Promise<void>;
  registerCarromEventListener: (listener: (payload: Record<string, unknown>) => void) => () => void;
  broadcastCarromEvent: (payload: Record<string, unknown>) => Promise<void>;
  peerSyncSchemaVersion: number | null;
  registerBridgeSignalListener: (listener: (payload: Record<string, unknown>) => void) => () => void;
  broadcastBridgeSignal: (payload: Record<string, unknown>) => Promise<void>;
  getTrustedNowMs: () => number;
  sendPartnerPulse: (kind: 'heartbeat' | 'hug' | 'date_night', note?: string) => void;
  registerPartnerPulseListener: (listener: (payload: PartnerPulsePayload) => void) => () => void;
  broadcastCanvasStroke: (payload: Record<string, unknown>) => Promise<void>;
  registerCanvasStrokeListener: (listener: (payload: Record<string, unknown>) => void) => () => void;
  sendPartnerFeatureNotification: (
    eventId: string,
    eventKind: 'surprise_unlocked' | 'heartbeat_hug' | 'date_night',
    route: string,
  ) => Promise<void>;
}

const PrivateSpaceContext = createContext<PrivateSpaceContextValue | undefined>(undefined);

function extractExtension(fileName: string, mimeType: string): string {
  const match = /\.([a-z0-9]{1,8})$/i.exec(fileName.trim());
  if (match) return match[1].toLowerCase();
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('pdf')) return 'pdf';
  if (mimeType.includes('audio') || mimeType.includes('m4a')) return 'm4a';
  return 'bin';
}

function getPendingAttachmentDir(): string {
  return `${FileSystem.documentDirectory ?? ''}vault-pending-attachments/`;
}

async function persistPendingAttachmentCipher(
  messageId: string,
  item: PendingAttachmentCipher,
): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  try {
    const dir = getPendingAttachmentDir();
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    await FileSystem.writeAsStringAsync(`${dir}${messageId}.json`, JSON.stringify(item));
  } catch {
    // RAM map still holds the cipher for the current session
  }
}

async function loadPendingAttachmentCipher(
  messageId: string,
): Promise<PendingAttachmentCipher | null> {
  if (!FileSystem.documentDirectory) return null;
  try {
    const path = `${getPendingAttachmentDir()}${messageId}.json`;
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists) return null;
    const raw = await FileSystem.readAsStringAsync(path);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed?.attachmentId === 'string' && parsed.attachmentId) {
      if (parsed.chunked === true) {
        return {
          attachmentId: parsed.attachmentId,
          chunked: true,
          chunkCount: Number(parsed.chunkCount),
          chunkPlainBytes: Number(parsed.chunkPlainBytes),
          ciphertextSha256: String(parsed.ciphertextSha256 ?? ''),
          plaintextSha256: String(parsed.plaintextSha256 ?? ''),
          sizeBytes: Number(parsed.sizeBytes ?? 0),
        };
      }
      if (typeof parsed.ciphertextBase64 === 'string' && typeof parsed.ciphertextSha256 === 'string') {
        return {
          attachmentId: parsed.attachmentId,
          ciphertextBase64: parsed.ciphertextBase64,
          ciphertextSha256: parsed.ciphertextSha256,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getChunkProgressPath(messageId: string): string {
  return `${getPendingAttachmentDir()}${messageId}.progress.json`;
}

async function loadChunkUploadProgress(
  messageId: string,
): Promise<{ uploaded: number[] }> {
  try {
    const path = getChunkProgressPath(messageId);
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists) return { uploaded: [] };
    const raw = await FileSystem.readAsStringAsync(path);
    const parsed = JSON.parse(raw) as { uploaded?: unknown };
    const uploaded = Array.isArray(parsed?.uploaded)
      ? parsed.uploaded.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0)
      : [];
    return { uploaded };
  } catch {
    return { uploaded: [] };
  }
}

async function saveChunkUploadProgress(messageId: string, uploaded: number[]): Promise<void> {
  try {
    if (!FileSystem.documentDirectory) return;
    await FileSystem.writeAsStringAsync(
      getChunkProgressPath(messageId),
      JSON.stringify({ uploaded }),
    );
  } catch {
    // Progress file is best-effort; worst case the upload restarts from chunk 0.
  }
}

async function deleteChunkUploadProgress(messageId: string): Promise<void> {
  try {
    const path = getChunkProgressPath(messageId);
    const info = await FileSystem.getInfoAsync(path);
    if (info.exists) await FileSystem.deleteAsync(path, { idempotent: true });
  } catch {
    // ignore
  }
}

async function deletePendingAttachmentCipher(messageId: string): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  try {
    await FileSystem.deleteAsync(`${getPendingAttachmentDir()}${messageId}.json`, { idempotent: true });
    await deleteChunkUploadProgress(messageId);
  } catch {
    // Ignore cleanup errors
  }
}

async function decryptV2OrLegacySharedPayload(
  rawCiphertext: string,
  myDeviceId: string,
  aad: string,
): Promise<string> {
  const trimmed = rawCiphertext.trim();
  const tryParseJsonWrapper = async (jsonStr: string): Promise<string | null> => {
    if (!jsonStr.trim().startsWith('{')) return null;
    const wrapped = JSON.parse(jsonStr) as {
      v?: number;
      senderDeviceId?: string;
      ct?: string;
      envelopes?: Array<{ recipientDeviceId: string; ciphertextType: number; ciphertext: string }>;
    };
    if (wrapped.v === 2 && wrapped.ct && wrapped.senderDeviceId && Array.isArray(wrapped.envelopes)) {
      const myEnv = wrapped.envelopes.find(
        (e) => e.recipientDeviceId.toLowerCase() === myDeviceId.toLowerCase(),
      );
      if (!myEnv) throw new Error('Shared record not addressed to this device.');
      const dekBase64 = await PrivateVault.decryptSignalEnvelope(
        wrapped.senderDeviceId,
        myEnv.ciphertextType,
        myEnv.ciphertext,
        aad,
      );
      return await PrivateVault.decryptTextWithKey(wrapped.ct, dekBase64, aad);
    }
    return null;
  };

  if (trimmed.startsWith('{')) {
    const parsed = await tryParseJsonWrapper(trimmed);
    if (parsed !== null) return parsed;
  } else {
    try {
      const decoded = base64ToUtf8(trimmed);
      if (decoded.trim().startsWith('{')) {
        const parsed = await tryParseJsonWrapper(decoded);
        if (parsed !== null) return parsed;
      }
    } catch {
      // Fall through to legacy vault AES decryption
    }
  }
  return await PrivateVault.decryptText(rawCiphertext, aad);
}

async function decryptAndCacheVaultAttachment(
  vaultId: string,
  deviceId: string,
  att: ChatAttachmentMeta,
): Promise<string> {
  if (att.chunked && att.chunkCount && att.chunkPlainBytes) {
    for (let i = 0; i < att.chunkCount; i++) {
      const chunk = await downloadEncryptedChatAttachmentChunk(vaultId, deviceId, att.attachmentId, i);
      await PrivateVault.writeAttachmentChunkFile(att.attachmentId, i, chunk.ciphertextBase64);
    }
    return PrivateVault.decryptAttachmentChunkedToPrivateFile(
      att.attachmentId,
      att.attachmentKeyBase64,
      att.chunkPlainBytes,
      att.chunkCount,
      att.ciphertextSha256,
      att.plaintextSha256 ?? null,
      att.fileExtension || 'bin',
    );
  }
  const downloaded = await downloadEncryptedChatAttachment(vaultId, deviceId, att.attachmentId);
  if (downloaded.chunked) {
    throw new Error('This attachment requires the chunked downloader.');
  }
  return PrivateVault.decryptAttachmentToPrivateFile(
    att.attachmentId,
    att.attachmentKeyBase64,
    downloaded.ciphertextBase64 ?? '',
    att.ciphertextSha256,
    att.plaintextSha256 ?? null,
    att.fileExtension || 'bin',
  );
}

async function encryptAndUploadSingleDiaryAttachment(
  vaultId: string,
  deviceId: string,
  localUri: string,
  fileName: string,
  mimeType: string,
  isImage: boolean,
): Promise<ChatAttachmentMeta> {
  const attachmentId = Crypto.randomUUID();
  const fileExtension = extractExtension(fileName, mimeType);
  const encrypted = await PrivateVault.encryptAttachmentFile(attachmentId, localUri, isImage);
  await uploadEncryptedChatAttachment(vaultId, deviceId, {
    attachmentId: encrypted.attachmentId,
    ciphertextBase64: encrypted.ciphertextBase64,
    ciphertextSha256: encrypted.ciphertextSha256,
  });
  return {
    attachmentId: encrypted.attachmentId,
    fileName,
    mimeType,
    fileExtension,
    sizeBytes: encrypted.sizeBytes,
    attachmentKeyBase64: encrypted.attachmentKeyBase64,
    ciphertextSha256: encrypted.ciphertextSha256,
    plaintextSha256: encrypted.plaintextSha256,
    localUri,
  };
}

export function PrivateSpaceProvider({ children }: { children: React.ReactNode }) {
  const { unlocked, handleRemoteDeviceRevoked } = usePrivateAccess();
  const [identity, setIdentity] = useState<DeviceIdentity | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [snapshot, setSnapshot] = useState<PrivateSpaceLocalSnapshot>(createEmptyPrivateSpaceSnapshot);
  const [authorsByDeviceId, setAuthorsByDeviceId] = useState<Record<string, PairAuthorInfo>>({});
  const [connectionState, setConnectionState] = useState<SpaceSyncConnectionState>('local-only');
  const [hasMoreOlderChat, setHasMoreOlderChat] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [signalReady, setSignalReady] = useState(false);
  const [pairIdentity, setPairIdentity] = useState<{
    primaryPermanentName: string;
    pairedPermanentName: string | null;
  }>({
    primaryPermanentName: PRIMARY_PERMANENT_DISPLAY_NAME,
    pairedPermanentName: null,
  });
  const pairIdentityRef = useRef(pairIdentity);
  pairIdentityRef.current = pairIdentity;
  const [callHistory, setCallHistory] = useState<RemoteCallSessionRow[]>([]);
  const [callStats, setCallStats] = useState<RemoteCallStats>({
    voiceTotalSec: 0,
    voiceCount: 0,
    videoTotalSec: 0,
    videoCount: 0,
    combinedTotalSec: 0,
    mostRecentCall: null,
  });
  const [sharedRecords, setSharedRecords] = useState<DecryptedSharedFeatureRecord[]>([]);
  const [livePresenceByDeviceId, setLivePresenceByDeviceId] = useState<
    Record<string, { online: boolean; atMs: number; iso: string }>
  >({});

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const lastPushSyncAtRef = useRef(0);
  const lastTokenEventAtRef = useRef(0);
  const lastPushPrefsKeyRef = useRef<string | null>(null);
  const lastCallAuthSyncAtRef = useRef(0);

  useEffect(() => {
    if (!unlocked || !identity || (identity.role !== 'primary' && identity.role !== 'paired')) return;
    let cancelled = false;
    const msgPreset = resolveNotificationSoundPreset(snapshot.notificationSoundId);
    const evtPreset = resolveNotificationSoundPreset(snapshot.eventSoundId ?? DEFAULT_EVENT_SOUND_ID);
    const prefs: PushNotificationPrefs = {
      messages: !snapshot.conversationMuted,
      calls: true,
      preview: snapshot.notificationPrivacyMode,
      sound: snapshot.notificationSoundId !== 'silent',
      vibrate: true,
      messageChannelId: msgPreset.messageChannelId,
      eventChannelId: evtPreset.eventChannelId,
    };
    const prefsKey = `${identity.vaultId}:${identity.deviceId}:${prefs.messages}:${prefs.preview}:${prefs.sound}:${prefs.messageChannelId}:${prefs.eventChannelId}`;

    // Skip repeated push work across effect re-runs, foreground resumes, and listener echoes.
    const syncPushToken = (reason: 'mount' | 'prefs' | 'foreground' | 'token-event') => {
      if (cancelled || isPushRegistrationInFlight()) return;
      const now = Date.now();
      if (reason === 'token-event') {
        if (now - lastTokenEventAtRef.current < 120_000) return;
        lastTokenEventAtRef.current = now;
      }
      if (reason !== 'prefs' && now - lastPushSyncAtRef.current < 60_000) return;
      lastPushSyncAtRef.current = now;

      if (now - lastCallAuthSyncAtRef.current >= 60_000) {
        lastCallAuthSyncAtRef.current = now;
        void syncNativeCallActionAuth(identity.vaultId, identity.deviceId);
      }

      void registerDevicePushToken(identity.vaultId, identity.deviceId, prefs).then((result) => {
        if (
          !result.registered &&
          result.reason &&
          result.reason !== 'cooldown-active' &&
          result.reason !== 'backoff-active'
        ) {
          console.warn('Push registration skipped:', result.reason);
        }
      });
    };

    void ensureAndroidNotificationChannels();
    const isPrefsChange = lastPushPrefsKeyRef.current !== null && lastPushPrefsKeyRef.current !== prefsKey;
    lastPushPrefsKeyRef.current = prefsKey;
    syncPushToken(isPrefsChange ? 'prefs' : 'mount');

    const sub = Notifications.addPushTokenListener(() => {
      syncPushToken('token-event');
    });
    const appStateSub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        syncPushToken('foreground');
      }
    });
    return () => {
      cancelled = true;
      sub.remove();
      appStateSub.remove();
    };
  }, [
    identity?.deviceId,
    identity?.role,
    identity?.vaultId,
    snapshot.conversationMuted,
    snapshot.notificationPrivacyMode,
    snapshot.notificationSoundId,
    snapshot.eventSoundId,
    unlocked,
  ]);
  const activeDevicesRef = useRef<RemotePairDevice[]>([]);
  const signalDevicesRef = useRef<Map<string, RemoteSignalDevice>>(new Map());
  const authorsRef = useRef(authorsByDeviceId);
  authorsRef.current = authorsByDeviceId;
  const pendingAttachmentCipherRef = useRef<Map<string, PendingAttachmentCipher>>(new Map());
  const messengerActiveRef = useRef(false);
  const syncingRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const outboxFlushInFlightRef = useRef(false);
  const outboxFlushQueuedRef = useRef(false);
  const chatPullInFlightRef = useRef(false);
  const chatPullQueuedRef = useRef(false);
  const signalReadyRef = useRef(false);
  const mountedRef = useRef(true);
  const retryAttemptsRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<{
    sendTyping: (deviceId: string, typing: boolean) => void;
    sendPresence: (deviceId: string, online: boolean) => void;
    sendListenSync: (payloadCiphertext: string) => void;
    sendCarromEvent: (payloadCiphertext: string) => void;
    sendCallEnded: (payload: { callId: string; senderId: string; reason?: string; timestamp?: number }) => void;
    sendHeartbeat: (payload: { senderId: string; kind: 'heartbeat' | 'hug' | 'date_night'; timestamp?: number; note?: string }) => void;
    sendCanvasStroke: (payloadCiphertext: string) => void;
    unsubscribe: () => void;
  } | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callSignalListenersRef = useRef<Set<() => void>>(new Set());
  const callEndedListenersRef = useRef<
    Set<(payload: { callId: string; senderId: string; reason?: string; timestamp?: number }) => void>
  >(new Set());
  const spaceTableListenersRef = useRef<Set<(table: string) => void>>(new Set());
  const listenSyncListenersRef = useRef<Set<(payload: LiveListenSyncPayload) => void>>(new Set());
  const carromEventListenersRef = useRef<Set<(payload: Record<string, unknown>) => void>>(new Set());
  const bridgeSignalListenersRef = useRef<Set<(payload: Record<string, unknown>) => void>>(new Set());
  const [peerSyncSchemaVersion, setPeerSyncSchemaVersion] = useState<number | null>(null);
  const partnerPulseListenersRef = useRef<Set<(payload: PartnerPulsePayload) => void>>(new Set());
  const canvasStrokeListenersRef = useRef<Set<(payload: Record<string, unknown>) => void>>(new Set());
  const serverTimeOffsetMsRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (draftPersistTimerRef.current) {
        clearTimeout(draftPersistTimerRef.current);
        draftPersistTimerRef.current = null;
      }
    };
  }, []);

  const persistSnapshot = useCallback((next: PrivateSpaceLocalSnapshot, vaultId?: string) => {
    if (draftPersistTimerRef.current) {
      clearTimeout(draftPersistTimerRef.current);
      draftPersistTimerRef.current = null;
    }
    const vid = vaultId ?? identityRef.current?.vaultId;
    if (!vid) return;
    void savePrivateSpaceSnapshot(vid, next).catch((err) => {
      console.warn('Could not persist private space cache:', err);
    });
  }, []);

  const scheduleDraftPersist = useCallback(
    (next: PrivateSpaceLocalSnapshot) => {
      if (draftPersistTimerRef.current) {
        clearTimeout(draftPersistTimerRef.current);
      }
      draftPersistTimerRef.current = setTimeout(() => {
        draftPersistTimerRef.current = null;
        persistSnapshot(next);
      }, 650);
    },
    [persistSnapshot],
  );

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

  const isRevokedError = (err: unknown): boolean =>
    err instanceof Error && err.message.toLowerCase().includes('device_revoked');

  const handleRevokedIfNeeded = useCallback(
    async (vaultId: string, deviceId: string) => {
      try {
        const status = await checkDeviceAccessStatus(vaultId, deviceId);
        if (status.status !== 'revoked') {
          setConnectionState('offline');
          return;
        }
      } catch {
        // If the status check fails, keep the previous revoke handling.
      }
      setConnectionState('revoked');
      void handleRemoteDeviceRevoked();
    },
    [handleRemoteDeviceRevoked],
  );

  const buildSignalEnvelopes = useCallback(
    async (
      vaultId: string,
      selfDeviceId: string,
      plaintextBase64: string,
      associatedData: string,
      options?: {
        onlyRoles?: PairRole[];
        onlyDeviceIds?: string[];
        tolerateMissingPartner?: boolean;
      },
    ) => {
      let devices = activeDevicesRef.current;
      let sigMap = signalDevicesRef.current;
      const missingAnySig = devices.some((d) => d.device_id !== selfDeviceId && !sigMap.has(d.device_id));
      if (devices.length <= 1 || missingAnySig) {
        const fetched = await fetchPairProfiles(vaultId, selfDeviceId);
        devices = fetched.devices;
        sigMap = new Map(fetched.signalDevices.map((s) => [s.device_id, s]));
        activeDevicesRef.current = devices;
        signalDevicesRef.current = sigMap;
      }

      const targets: SignalRecipientTarget[] = [{ deviceId: selfDeviceId }];
      const onlyDeviceIds = options?.onlyDeviceIds?.map((id) => id.toLowerCase());
      const otherDevices = devices.filter(
        (d) =>
          d.device_id.toLowerCase() !== selfDeviceId.toLowerCase() &&
          (!options?.onlyRoles || options.onlyRoles.includes(d.role)) &&
          (!onlyDeviceIds || onlyDeviceIds.includes(d.device_id.toLowerCase())),
      );

      for (const dev of otherDevices) {
        const sig = sigMap.get(dev.device_id);
        if (!sig) {
          // Optional partner envelopes (private pages for the trusted primary device) are
          // backfilled on a later sync once the partner finishes Signal key setup.
          if (options?.tolerateMissingPartner) continue;
          throw new Error(
            'A linked partner device has not finished Signal key setup yet. Ask that device to unlock once.',
          );
        }
        const identityStatus = await PrivateVault.checkSignalRemoteIdentity(
          dev.device_id,
          sig.identity_key,
        );
        if (identityStatus === 'changed') {
          const authorLabel =
            authorsRef.current[dev.device_id]?.displayName || 'your paired device';
          throw new Error(
            `Safety number changed for ${authorLabel}. Verify the new Signal identity key before sending.`,
          );
        }

        const hasSession = await PrivateVault.hasSignalSession(dev.device_id);
        if (hasSession) {
          targets.push({ deviceId: dev.device_id });
        } else {
          const { bundle } = await fetchSignalPreKeyBundle(vaultId, selfDeviceId, dev.device_id);
          targets.push({ deviceId: dev.device_id, bundle });
        }
      }

      return PrivateVault.encryptSignalPayloadForDevices(
        plaintextBase64,
        associatedData,
        targets,
      );
    },
    [],
  );

  const decryptDiaryRow = useCallback(
    async (vaultId: string, row: RemoteDiaryEntryRow): Promise<LocalDiaryEntry | null> => {
      const existing = snapshotRef.current.diaryEntries.find((e) => e.id === row.id);
      if (
        existing &&
        !existing.lastError &&
        existing.version === Number(row.version) &&
        (existing.title || existing.body || existing.deletedAt)
      ) {
        return {
          ...existing,
          entryDate: row.entry_date,
          deletedAt: row.deleted_at,
          updatedAt: row.updated_at,
          syncStatus: 'synced',
        };
      }

      try {
        const keyVersion = Number(row.key_version) === 2 ? 2 : 1;
        let plaintext: string;
        let dekBase64: string | null = existing?.dekBase64 ?? null;

        if (keyVersion === 2) {
          if (!dekBase64) {
            if (!row.envelope) {
              return existing ?? null;
            }
            dekBase64 = await PrivateVault.decryptSignalEnvelope(
              row.envelope.sender_device_id,
              row.envelope.ciphertext_type,
              row.envelope.wrapped_key_ciphertext,
              buildDiaryAad(vaultId, row.id),
            );
          }
          plaintext = await PrivateVault.decryptTextWithKey(
            row.ciphertext,
            dekBase64,
            buildDiaryAad(vaultId, row.id),
          );
        } else {
          plaintext = await PrivateVault.decryptText(
            row.ciphertext,
            buildDiaryAad(vaultId, row.id),
          );
        }

        const parsed = JSON.parse(plaintext) as Partial<DiaryPlaintextPayload>;
        const visibility: DiaryVisibility =
          row.visibility === 'private' || parsed.visibility === 'private' ? 'private' : 'shared';
        return {
          id: row.id,
          authorDeviceId: row.author_device_id,
          authorRole: row.author_role,
          entryDate: typeof parsed.entryDate === 'string' ? parsed.entryDate : row.entry_date,
          title: typeof parsed.title === 'string' ? parsed.title : '',
          body: typeof parsed.body === 'string' ? parsed.body : '',
          mood: (parsed.mood as DiaryMoodId | null) ?? null,
          visibility,
          tags: Array.isArray(parsed.tags) ? parsed.tags : existing?.tags,
          templateId: parsed.templateId ?? existing?.templateId ?? null,
          coverId: parsed.coverId ?? existing?.coverId ?? null,
          versions: Array.isArray(parsed.versions) ? parsed.versions : existing?.versions,
          voiceNotes: Array.isArray(parsed.voiceNotes) ? parsed.voiceNotes : existing?.voiceNotes,
          mediaAttachments: Array.isArray(parsed.mediaAttachments)
            ? parsed.mediaAttachments
            : existing?.mediaAttachments,
          partnerAddition: parsed.partnerAddition ?? existing?.partnerAddition ?? null,
          comments: Array.isArray(parsed.comments) ? parsed.comments : existing?.comments,
          locationTag: parsed.locationTag ?? existing?.locationTag ?? null,
          keyVersion,
          dekBase64,
          isBookmarked: existing?.isBookmarked ?? false,
          lastOpenedAt: existing?.lastOpenedAt ?? null,
          readingProgress: existing?.readingProgress ?? 0,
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
      const existing = snapshotRef.current.chatMessages.find((m) => m.id === row.id);
      const remoteEdited = row.edited_at ?? null;

      if (row.deleted_at) {
        return {
          id: row.id,
          seq: Number(row.seq),
          senderDeviceId: row.sender_device_id,
          senderRole: row.sender_role,
          clientCreatedAt: row.client_created_at,
          protocolVersion: Number(row.protocol_version) === 2 ? 2 : 1,
          messageKind: row.message_kind ?? 'text',
          text: '',
          replyToId: null,
          replyToExcerpt: null,
          attachment: null,
          pinnedAt: null,
          editedAt: remoteEdited,
          deliveredTo: row.delivered_to ?? {},
          readBy: row.read_by ?? {},
          deletedAt: row.deleted_at,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          localStatus: 'read',
        };
      }

      // Preserve already-decrypted Double Ratchet message when only metadata (read_by/pinned_at) changed
      if (
        existing &&
        !existing.decryptionError &&
        (existing.editedAt ?? null) === remoteEdited &&
        (existing.text || existing.attachment || existing.systemEvent)
      ) {
        return {
          ...existing,
          seq: Number(row.seq),
          pinnedAt: row.pinned_at ?? null,
          editedAt: remoteEdited,
          deliveredTo: row.delivered_to ?? existing.deliveredTo,
          readBy: row.read_by ?? existing.readBy,
          deletedAt: row.deleted_at,
          updatedAt: row.updated_at,
        };
      }

      try {
        const protocolVersion = Number(row.protocol_version) === 2 ? 2 : 1;
        let plaintext: string;

        if (protocolVersion === 2) {
          if (!row.envelope) {
            // Messages encrypted for other devices are not part of this device's chats.
            return null;
          }
          const plainB64 = await PrivateVault.decryptSignalEnvelope(
            row.envelope.sender_device_id,
            row.envelope.ciphertext_type,
            row.envelope.ciphertext,
            buildChatAad(vaultId, row.id),
          );
          plaintext = base64ToUtf8(plainB64);
        } else {
          plaintext = await PrivateVault.decryptText(
            row.ciphertext,
            buildChatAad(vaultId, row.id),
          );
        }

        const parsed = JSON.parse(plaintext) as Partial<ChatPlaintextPayload>;
        const msg: LocalChatMessage = {
          id: row.id,
          seq: Number(row.seq),
          senderDeviceId: row.sender_device_id,
          senderRole: row.sender_role,
          clientCreatedAt: row.client_created_at,
          protocolVersion,
          messageKind: row.message_kind ?? 'text',
          text: typeof parsed.text === 'string' ? parsed.text : '',
          replyToId: typeof parsed.replyToId === 'string' ? parsed.replyToId : null,
          replyToExcerpt: typeof parsed.replyToExcerpt === 'string' ? parsed.replyToExcerpt : null,
          attachment: parsed.attachment ?? existing?.attachment ?? null,
          systemEvent: (parsed.systemEvent as ChatSystemEventPayload | null) ?? null,
          pinnedAt: row.pinned_at ?? null,
          editedAt: remoteEdited,
          forwardedFrom: parsed.forwardedFrom ?? null,
          poll: parsed.poll ?? null,
          contactCard: parsed.contactCard ?? null,
          postcard: parsed.postcard ?? null,
          capsuleUnlockAt: parsed.capsuleUnlockAt ?? null,
          effect: parsed.effect ?? null,
          decryptionError: null,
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
        const msgText = err instanceof Error ? err.message : '';
        const isIdentityChanged = msgText.includes('SIGNAL_IDENTITY_CHANGED');
        return {
          id: row.id,
          seq: Number(row.seq),
          senderDeviceId: row.sender_device_id,
          senderRole: row.sender_role,
          clientCreatedAt: row.client_created_at,
          protocolVersion: Number(row.protocol_version) === 2 ? 2 : 1,
          messageKind: row.message_kind ?? 'text',
          text: '',
          replyToId: null,
          replyToExcerpt: null,
          pinnedAt: row.pinned_at ?? null,
          editedAt: row.edited_at ?? null,
          decryptionError: isIdentityChanged
            ? 'Partner safety number changed. Open Security to verify identity before reading.'
            : 'Encrypted message could not be decrypted with current session keys.',
          deliveredTo: row.delivered_to ?? {},
          readBy: row.read_by ?? {},
          deletedAt: row.deleted_at,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          localStatus: 'read',
        };
      }
    },
    [],
  );

  const acknowledgeVisibleMessages = useCallback(
    async (vaultId: string, deviceId: string, messages: LocalChatMessage[]) => {
      if (!isVaultSyncConfigured()) return;
      const deliveredIds: string[] = [];
      const readIds: string[] = [];
      const identityRole = identityRef.current?.role;
      const myRole = identityRole === 'primary' || identityRole === 'paired' ? identityRole : null;
      // Only send Seen when the conversation is really open in the foreground.
      const conversationOpen =
        messengerActiveRef.current && AppState.currentState === 'active';

      for (const m of messages) {
        if (m.senderDeviceId === deviceId || m.deletedAt) continue;
        // Messages from my own other linked phone are not partner messages.
        // Never send partner-style delivery or read receipts for them.
        if (myRole && m.senderRole === myRole) continue;
        if (!(deviceId in m.deliveredTo)) {
          deliveredIds.push(m.id);
        }
        // Never send a Seen receipt for content this device could not decrypt.
        if (
          conversationOpen &&
          snapshotRef.current.readReceiptsEnabled !== false &&
          !m.decryptionError &&
          !(deviceId in m.readBy)
        ) {
          readIds.push(m.id);
        }
      }
      if (deliveredIds.length === 0 && readIds.length === 0) return;

      try {
        await acknowledgeChatMessages(
          vaultId,
          deviceId,
          deliveredIds.slice(0, 100),
          readIds.slice(0, 100),
        );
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
        // Retry on next sync
      }
    },
    [updateSnapshot],
  );

  const flushChatOutbox = useCallback(
    async (vaultId: string, deviceId: string) => {
      if (!isVaultSyncConfigured()) return;
      if (outboxFlushInFlightRef.current) {
        outboxFlushQueuedRef.current = true;
        return;
      }
      outboxFlushInFlightRef.current = true;
      try {
        do {
          outboxFlushQueuedRef.current = false;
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
              const pendingAtt =
                pendingAttachmentCipherRef.current.get(chatId) ??
                (await loadPendingAttachmentCipher(chatId));
              if (pendingAtt) {
                if ('chunked' in pendingAtt && pendingAtt.chunked) {
                  // Resumable upload: persist which chunk indices already
                  // reached the server so a retry after app kill / network
                  // drop skips them instead of re-sending gigabytes.
                  const progress = await loadChunkUploadProgress(chatId);
                  const uploaded = new Set(progress.uploaded);
                  for (let ci = 0; ci < pendingAtt.chunkCount; ci++) {
                    if (uploaded.has(ci)) continue;
                    const part = await PrivateVault.exportAttachmentChunkBase64(
                      pendingAtt.attachmentId,
                      ci,
                      pendingAtt.chunkPlainBytes,
                      pendingAtt.chunkCount,
                    );
                    await uploadEncryptedChatAttachmentChunk(vaultId, deviceId, {
                      attachmentId: pendingAtt.attachmentId,
                      chunkIndex: ci,
                      chunkCount: pendingAtt.chunkCount,
                      chunkPlainBytes: pendingAtt.chunkPlainBytes,
                      ciphertextBase64: part.ciphertextBase64,
                      chunkSha256: part.chunkSha256,
                    });
                    uploaded.add(ci);
                    await saveChunkUploadProgress(chatId, [...uploaded]);
                  }
                  await uploadEncryptedChatAttachmentManifest(vaultId, deviceId, {
                    attachmentId: pendingAtt.attachmentId,
                    chunkCount: pendingAtt.chunkCount,
                    chunkPlainBytes: pendingAtt.chunkPlainBytes,
                    ciphertextSha256: pendingAtt.ciphertextSha256,
                    plaintextSha256: pendingAtt.plaintextSha256,
                    sizeBytes: pendingAtt.sizeBytes,
                  });
                  await deleteChunkUploadProgress(chatId);
                  void PrivateVault.clearChunkedAttachment(pendingAtt.attachmentId).catch(() => undefined);
                } else {
                  await uploadEncryptedChatAttachment(vaultId, deviceId, pendingAtt);
                }
                pendingAttachmentCipherRef.current.delete(chatId);
                void deletePendingAttachmentCipher(chatId);
              }

              const serializedAttachment = msg.attachment
                ? {
                    ...msg.attachment,
                    localUri: undefined,
                  }
                : null;

              const chatPayload: ChatPlaintextPayload = {
                text: msg.text,
                replyToId: msg.replyToId,
                replyToExcerpt: msg.replyToExcerpt,
                attachment: serializedAttachment,
                systemEvent: msg.systemEvent ?? null,
                forwardedFrom: msg.forwardedFrom ?? null,
                poll: msg.poll ?? null,
                contactCard: msg.contactCard ?? null,
                postcard: msg.postcard ?? null,
                capsuleUnlockAt: msg.capsuleUnlockAt ?? null,
                effect: msg.effect ?? null,
              };
              const envelopes = await buildSignalEnvelopes(
                vaultId,
                deviceId,
                utf8ToBase64(JSON.stringify(chatPayload)),
                buildChatAad(vaultId, msg.id),
                msg.recipientDeviceId ? { onlyDeviceIds: [msg.recipientDeviceId] } : undefined,
              );
              const res = await sendEncryptedChatMessage(vaultId, deviceId, {
                messageId: msg.id,
                clientCreatedAt: msg.clientCreatedAt,
                protocolVersion: 2,
                messageKind: msg.messageKind ?? 'text',
                envelopes,
              });
              const confirmed: LocalChatMessage = {
                ...msg,
                seq: Number(res.message.seq),
                protocolVersion: 2,
                createdAt: res.message.created_at,
                updatedAt: res.message.updated_at,
                deliveredTo: res.message.delivered_to ?? {},
                readBy: res.message.read_by ?? {},
                localStatus: 'sent',
                lastError: undefined,
              };
              updateSnapshot((prev) => ({
                ...prev,
                chatOutboxIds: prev.chatOutboxIds.filter((x) => x !== chatId),
                chatMessages: mergeChatMessages(prev.chatMessages, [confirmed], deviceId),
              }));
            } catch (chatErr) {
              if (isRevokedError(chatErr)) throw chatErr;
              const isTransient = isTransientSyncError(chatErr);
              updateSnapshot((prev) => ({
                ...prev,
                chatMessages: prev.chatMessages.map((item) =>
                  item.id === chatId
                    ? {
                        ...item,
                        localStatus: isTransient ? 'pending' : 'failed',
                        lastError:
                          chatErr instanceof Error ? chatErr.message : 'Message encrypted delivery failed.',
                      }
                    : item,
                ),
              }));
            }
          }
        } while (outboxFlushQueuedRef.current && mountedRef.current && unlocked);
      } finally {
        outboxFlushInFlightRef.current = false;
      }
    },
    [buildSignalEnvelopes, unlocked, updateSnapshot],
  );

  const notifiedChatIdsRef = useRef<Set<string>>(new Set());

  const notifyIncomingChatMessages = useCallback(
    (incoming: LocalChatMessage[], deviceId: string) => {
      try {
        const currentRole = identityRef.current?.role;
        const fresh = selectIncomingChatNotifications(incoming, {
          myDeviceId: deviceId,
          myRole: currentRole === 'primary' || currentRole === 'paired' ? currentRole : null,
          alreadyNotified: notifiedChatIdsRef.current,
          conversationOpen:
            messengerActiveRef.current && AppState.currentState === 'active',
        });
        if (fresh.length === 0) return;
        const mode = snapshotRef.current.notificationPrivacyMode ?? 'generic';
        const pi = pairIdentityRef.current;
        const selfRole = identityRef.current?.role;
        const partnerName =
          (selfRole === 'primary' ? pi?.pairedPermanentName : pi?.primaryPermanentName) ||
          'Your partner';
        void (async () => {
          const granted = await requestWithPremiumPrompt(
            'notifications',
            async () => (await Notifications.getPermissionsAsync()).granted,
            async () => (await Notifications.requestPermissionsAsync()).granted,
            { rememberDecline: true },
          );
          if (!granted) return;
          if (Platform.OS === 'android') {
            await Notifications.setNotificationChannelAsync('private-messages', {
              name: 'Private Messages',
              importance: Notifications.AndroidImportance.HIGH,
              sound: 'default',
              vibrationPattern: [0, 250, 250, 250],
              lightColor: '#FF1493',
            }).catch(() => undefined);
          }
          for (const msg of fresh.slice(0, 5)) {
            // Mark as notified before scheduling so parallel syncs cannot double-notify.
            notifiedChatIdsRef.current.add(msg.id);
            const excerpt =
              msg.text?.trim() ||
              (msg.attachment ? `Sent ${msg.attachment.fileName || 'a file'}` : 'New message');
            const senderName =
              authorsRef.current[msg.senderDeviceId]?.displayName?.trim() ||
              (msg.senderRole === 'primary'
                ? pi?.primaryPermanentName || 'Anup'
                : partnerName);
            const body =
              mode === 'preview'
                ? excerpt.slice(0, 140)
                : mode === 'sender_only'
                  ? `New message from ${senderName}`
                  : 'You have a new private message';
            await Notifications.scheduleNotificationAsync({
              content: {
                title: mode === 'generic' ? 'Private Message' : senderName,
                body,
                sound: true,
                data: { type: 'chat_message', messageId: msg.id },
              },
              trigger: Platform.OS === 'android' ? { channelId: 'private-messages' } : null,
            }).catch(() => undefined);
          }
          if (notifiedChatIdsRef.current.size > 200) {
            notifiedChatIdsRef.current = new Set([...notifiedChatIdsRef.current].slice(-100));
          }
        })();
      } catch {
        // Notification failures must never break message sync.
      }
    },
    [],
  );

  const pullChatDeltas = useCallback(
    async (vaultId: string, deviceId: string) => {
      if (!isVaultSyncConfigured()) return;
      if (chatPullInFlightRef.current) {
        chatPullQueuedRef.current = true;
        return;
      }
      chatPullInFlightRef.current = true;
      try {
        do {
          chatPullQueuedRef.current = false;
          const chatCursor = snapshotRef.current.chatLastSyncAt;
          const chatResp = await fetchChatMessages(
            vaultId,
            deviceId,
            chatCursor ? { updatedSince: chatCursor, limit: 100 } : { limit: 50 },
          );
          if (!chatCursor) {
            setHasMoreOlderChat(chatResp.hasMoreOlder);
          }
          const decryptedChat: LocalChatMessage[] = [];
          for (const row of chatResp.messages) {
            const dec = await decryptChatRow(vaultId, row, deviceId);
            if (dec) decryptedChat.push(dec);
          }
          let latestMessages = snapshotRef.current.chatMessages;
          if (decryptedChat.length > 0) {
            latestMessages = mergeChatMessages(snapshotRef.current.chatMessages, decryptedChat, deviceId);
            if (chatCursor) {
              notifyIncomingChatMessages(decryptedChat, deviceId);
            }
            updateSnapshot((prev) => ({
              ...prev,
              chatLastSyncAt: chatResp.serverTime,
              chatMessages: latestMessages,
            }));
          } else {
            updateSnapshot((prev) => ({ ...prev, chatLastSyncAt: chatResp.serverTime }));
          }

          await acknowledgeVisibleMessages(vaultId, deviceId, latestMessages);
        } while (chatPullQueuedRef.current && mountedRef.current && unlocked);
      } finally {
        chatPullInFlightRef.current = false;
      }
    },
    [acknowledgeVisibleMessages, decryptChatRow, notifyIncomingChatMessages, unlocked, updateSnapshot],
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
        if (snapshotRef.current.chatOutboxIds.length > 0) {
          const outboxSet = new Set(snapshotRef.current.chatOutboxIds);
          updateSnapshot((prev) => ({
            ...prev,
            chatMessages: prev.chatMessages.map((m) =>
              outboxSet.has(m.id) && (m.localStatus === 'sending' || m.localStatus === 'pending')
                ? {
                    ...m,
                    localStatus: 'failed',
                    lastError: 'Private sync service is not configured for this build.',
                  }
                : m,
            ),
          }));
        }
        return;
      }
      if (syncingRef.current) {
        syncQueuedRef.current = true;
        return;
      }
      syncingRef.current = true;
      if (!options?.silent) {
        setConnectionState('syncing');
      }

      try {
        // 0. Ensure local Signal identity & prekey bundle is generated
        const sigReg = await PrivateVault.ensureSignalIdentity(25, false);
        signalReadyRef.current = true;
        setSignalReady(true);

        // 1. Sync pair profiles, permanent display names, Signal keys, and active devices (max 5)
        const fetchedProfileBundle = await fetchPairProfiles(id.vaultId, id.deviceId);
        let { devices, profiles, signalDevices, pairIdentity: remotePairIdentity } = fetchedProfileBundle;
        activeDevicesRef.current = devices;
        let sigMap = new Map(signalDevices.map((s) => [s.device_id, s]));

        // Populate device author count immediately so UI badge (e.g. 2/5) reflects linked phones even during key sync
        {
          const prelimPrimary = remotePairIdentity?.primaryPermanentName || PRIMARY_PERMANENT_DISPLAY_NAME;
          const prelimPaired = remotePairIdentity?.pairedPermanentName || null;
          setPairIdentity({ primaryPermanentName: prelimPrimary, pairedPermanentName: prelimPaired });
          const prelimProfileMap = new Map(profiles.map((p) => [p.device_id, p]));
          const prelimPairedCount = devices.filter((d) => d.role === 'paired').length;
          const prelimAuthors: Record<string, PairAuthorInfo> = {};
          for (const dev of devices) {
            const prof = prelimProfileMap.get(dev.device_id);
            const sigDev = sigMap.get(dev.device_id);
            prelimAuthors[dev.device_id] = {
              deviceId: dev.device_id,
              role: dev.role,
              fingerprint: dev.fingerprint,
              displayName:
                dev.role === 'primary'
                  ? prelimPrimary
                  : prof?.permanent_name?.trim() ||
                    (prelimPairedCount <= 1 ? prelimPaired || null : null),
              signalIdentityKey: sigDev?.identity_key ?? null,
              signalFingerprint: sigDev?.identity_fingerprint ?? null,
              signalLastSeenAt: sigDev?.last_seen_at ?? null,
              identityChanged: false,
            };
          }
          setAuthorsByDeviceId(prelimAuthors);
        }

        // Register / replenish own Signal prekey bundle if needed
        const ownRemoteSig = sigMap.get(id.deviceId);
        if (
          !ownRemoteSig ||
          ownRemoteSig.identity_key !== sigReg.identityKey ||
          ownRemoteSig.registration_id !== sigReg.registrationId ||
          sigReg.oneTimePreKeys.length > 0
        ) {
          await registerSignalDeviceKeys(id.vaultId, id.deviceId, {
            registrationId: sigReg.registrationId,
            identityKey: sigReg.identityKey,
            identityFingerprint: sigReg.identityFingerprint,
            signedPreKeyId: sigReg.signedPreKeyId,
            signedPreKeyPublic: sigReg.signedPreKeyPublic,
            signedPreKeySignature: sigReg.signedPreKeySignature,
            kyberPreKeyId: sigReg.kyberPreKeyId,
            kyberPreKeyPublic: sigReg.kyberPreKeyPublic,
            kyberPreKeySignature: sigReg.kyberPreKeySignature,
            oneTimePreKeys: sigReg.oneTimePreKeys,
          });
          const refreshed = await fetchPairProfiles(id.vaultId, id.deviceId);
          devices = refreshed.devices;
          profiles = refreshed.profiles;
          remotePairIdentity = refreshed.pairIdentity;
          activeDevicesRef.current = devices;
          sigMap = new Map(refreshed.signalDevices.map((s) => [s.device_id, s]));
        }
        signalDevicesRef.current = sigMap;

        // Purge Signal Double Ratchet sessions and identities for any device no longer active/authorized
        const activeIdSet = new Set(devices.map((d) => d.device_id.toLowerCase()));
        const staleSessionIds = (sigReg.sessionDeviceIds ?? []).filter(
          (sid) => sid.toLowerCase() !== id.deviceId.toLowerCase() && !activeIdSet.has(sid.toLowerCase()),
        );
        for (const staleId of staleSessionIds) {
          await PrivateVault.deleteSignalDeviceSession(staleId).catch(() => undefined);
        }

        const canonicalPrimaryName = remotePairIdentity?.primaryPermanentName || PRIMARY_PERMANENT_DISPLAY_NAME;
        let canonicalPairedName = remotePairIdentity?.pairedPermanentName || null;
        setPairIdentity({
          primaryPermanentName: canonicalPrimaryName,
          pairedPermanentName: canonicalPairedName,
        });

        const profileMap = new Map(profiles.map((p) => [p.device_id, p]));
        const myRemoteProfile = profileMap.get(id.deviceId);
        const pairedDeviceCount = activeDevicesRef.current.filter((d) => d.role === 'paired').length;

        if (id.role === 'primary') {
          if (
            snapshotRef.current.myDisplayName !== canonicalPrimaryName ||
            !snapshotRef.current.myPermanentNameLocked
          ) {
            updateSnapshot((prev) => ({
              ...prev,
              myDisplayName: canonicalPrimaryName,
              myPermanentNameLocked: true,
            }));
          }
          if (!myRemoteProfile?.permanent_name) {
            const ct = await PrivateVault.encryptText(
              JSON.stringify({ displayName: canonicalPrimaryName }),
              buildProfileAad(id.vaultId, id.deviceId),
            );
            await updatePairProfile(id.vaultId, id.deviceId, ct, canonicalPrimaryName).catch(() => undefined);
          }
        } else if (id.role === 'paired') {
          // Each paired phone owns its own permanent name. Only a single partnered
          // phone keeps the classic shared partner name automatically.
          const ownProfileName = myRemoteProfile?.permanent_name?.trim() || null;
          if (ownProfileName) {
            await SecureStore.deleteItemAsync(PENDING_PAIRED_DISPLAY_NAME_KEY).catch(() => undefined);
            if (
              snapshotRef.current.myDisplayName !== ownProfileName ||
              !snapshotRef.current.myPermanentNameLocked
            ) {
              updateSnapshot((prev) => ({
                ...prev,
                myDisplayName: ownProfileName,
                myPermanentNameLocked: true,
              }));
            }
          } else if (pairedDeviceCount <= 1 && canonicalPairedName) {
            await SecureStore.deleteItemAsync(PENDING_PAIRED_DISPLAY_NAME_KEY).catch(() => undefined);
            if (
              snapshotRef.current.myDisplayName !== canonicalPairedName ||
              !snapshotRef.current.myPermanentNameLocked
            ) {
              updateSnapshot((prev) => ({
                ...prev,
                myDisplayName: canonicalPairedName,
                myPermanentNameLocked: true,
              }));
            }
            const ct = await PrivateVault.encryptText(
              JSON.stringify({ displayName: canonicalPairedName }),
              buildProfileAad(id.vaultId, id.deviceId),
            );
            await updatePairProfile(id.vaultId, id.deviceId, ct, canonicalPairedName).catch(() => undefined);
          } else {
            // Extra paired phone without its own name yet: register the pending name
            // the user typed, otherwise keep the name prompt visible.
            const savedPendingName = await SecureStore.getItemAsync(PENDING_PAIRED_DISPLAY_NAME_KEY).catch(() => null);
            const candidateName =
              savedPendingName?.trim() ||
              (!snapshotRef.current.myPermanentNameLocked && snapshotRef.current.myDisplayName?.trim()) ||
              '';
            if (candidateName) {
              const nameCheck = validatePermanentDisplayName('paired', candidateName);
              if (nameCheck.valid) {
                try {
                  const ct = await PrivateVault.encryptText(
                    JSON.stringify({ displayName: nameCheck.normalized }),
                    buildProfileAad(id.vaultId, id.deviceId),
                  );
                  const reg = await updatePairProfile(id.vaultId, id.deviceId, ct, nameCheck.normalized);
                  const resolvedName = reg.permanentName || nameCheck.normalized;
                  if (!canonicalPairedName) {
                    canonicalPairedName = resolvedName;
                    setPairIdentity({
                      primaryPermanentName: canonicalPrimaryName,
                      pairedPermanentName: resolvedName,
                    });
                  }
                  await SecureStore.deleteItemAsync(PENDING_PAIRED_DISPLAY_NAME_KEY).catch(() => undefined);
                  updateSnapshot((prev) => ({
                    ...prev,
                    myDisplayName: resolvedName,
                    myPermanentNameLocked: true,
                  }));
                } catch {
                  // Retry automatically on next sync
                }
              }
            }
          }
        }

        const nextAuthors: Record<string, PairAuthorInfo> = {};
        for (const dev of activeDevicesRef.current) {
          const p = profileMap.get(dev.device_id);
          let displayName: string | null = null;
          if (dev.role === 'primary') {
            displayName = canonicalPrimaryName;
          } else {
            displayName =
              p?.permanent_name?.trim() ||
              (pairedDeviceCount <= 1 ? canonicalPairedName || null : null);
            if (!displayName && p) {
              try {
                const raw = await PrivateVault.decryptText(
                  p.display_name_ciphertext,
                  buildProfileAad(id.vaultId, dev.device_id),
                );
                const parsed = JSON.parse(raw) as { displayName?: string };
                const candidate = typeof parsed.displayName === 'string' ? parsed.displayName.trim() : null;
                displayName = candidate && candidate.toLowerCase() !== 'anup' ? candidate : null;
              } catch {
                displayName = null;
              }
            }
          }
          const sigDev = sigMap.get(dev.device_id);
          let identityChanged = false;
          if (sigDev && dev.device_id !== id.deviceId) {
            const status = await PrivateVault.checkSignalRemoteIdentity(
              dev.device_id,
              sigDev.identity_key,
            ).catch(() => 'new');
            identityChanged = status === 'changed';
          }
          nextAuthors[dev.device_id] = {
            deviceId: dev.device_id,
            role: dev.role,
            fingerprint: dev.fingerprint,
            displayName,
            signalIdentityKey: sigDev?.identity_key ?? null,
            signalFingerprint: sigDev?.identity_fingerprint ?? null,
            signalLastSeenAt: sigDev?.last_seen_at ?? null,
            identityChanged,
          };
        }
        setAuthorsByDeviceId(nextAuthors);

        // 2. Flush pending Diary outbox with per-device Signal-wrapped DEK (keyVersion = 2)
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
              const entryVisibility: DiaryVisibility = entry.visibility === 'shared' ? 'shared' : 'private';
              let uploadedVoiceNotes = entry.voiceNotes;
              if (uploadedVoiceNotes && uploadedVoiceNotes.length > 0) {
                uploadedVoiceNotes = await Promise.all(
                  uploadedVoiceNotes.map(async (vn) => {
                    if (vn.encryptedAttachment || !vn.localUri) return vn;
                    const meta = await encryptAndUploadSingleDiaryAttachment(
                      id.vaultId,
                      id.deviceId,
                      vn.localUri,
                      `diary-voice-${vn.id}.m4a`,
                      'audio/m4a',
                      false,
                    );
                    return { ...vn, encryptedAttachment: meta };
                  }),
                );
              }
              let uploadedMedia = entry.mediaAttachments;
              if (uploadedMedia && uploadedMedia.length > 0) {
                uploadedMedia = await Promise.all(
                  uploadedMedia.map(async (ma) => {
                    if (ma.encryptedAttachment || !ma.localUri) return ma;
                    const mime =
                      ma.kind === 'handwriting'
                        ? 'application/json'
                        : ma.kind === 'video'
                          ? 'video/mp4'
                          : 'image/jpeg';
                    const ext = ma.kind === 'handwriting' ? 'json' : ma.kind === 'video' ? 'mp4' : 'jpg';
                    const meta = await encryptAndUploadSingleDiaryAttachment(
                      id.vaultId,
                      id.deviceId,
                      ma.localUri,
                      `diary-${ma.kind}-${ma.id}.${ext}`,
                      mime,
                      ma.kind === 'photo',
                    );
                    return { ...ma, encryptedAttachment: meta };
                  }),
                );
              }

              const stripLocal = <T extends { localUri?: string | null; encryptedAttachment?: ChatAttachmentMeta | null }>(
                list: T[] | undefined,
              ): T[] | undefined =>
                list?.map(({ localUri: _drop, encryptedAttachment, ...rest }) => ({
                  ...rest,
                  encryptedAttachment: encryptedAttachment
                    ? { ...encryptedAttachment, localUri: undefined }
                    : encryptedAttachment,
                }) as T);

              const payload: DiaryPlaintextPayload = {
                title: entry.title,
                body: entry.body,
                mood: entry.mood,
                entryDate: entry.entryDate,
                visibility: entryVisibility,
                tags: entry.tags,
                templateId: entry.templateId ?? null,
                coverId: entry.coverId ?? null,
                versions: entry.versions,
                voiceNotes: stripLocal(uploadedVoiceNotes),
                mediaAttachments: stripLocal(uploadedMedia),
                partnerAddition: entry.partnerAddition ?? null,
                comments: entry.comments,
                locationTag: entry.locationTag ?? null,
              };
              const dekBase64 = entry.dekBase64 || (await PrivateVault.generateRandomKeyBase64());
              const ciphertext = await PrivateVault.encryptTextWithKey(
                JSON.stringify(payload),
                dekBase64,
                buildDiaryAad(id.vaultId, entry.id),
              );
              // Trusted-primary policy: private pages written on the paired device also get
              // a key envelope for the primary device (Anup). Private pages written on the
              // primary device never get an envelope for the secondary device.
              const rawEnvelopes = await buildSignalEnvelopes(
                id.vaultId,
                id.deviceId,
                dekBase64,
                buildDiaryAad(id.vaultId, entry.id),
                entryVisibility === 'private'
                  ? {
                      onlyRoles: id.role === 'paired' ? ['paired', 'primary'] : ['primary'],
                      tolerateMissingPartner: true,
                    }
                  : undefined,
              );
              const envelopes = rawEnvelopes.map((env) => ({
                recipientDeviceId: env.recipientDeviceId,
                ciphertextType: env.ciphertextType,
                wrappedKeyCiphertext: env.ciphertext,
              }));
              const res = await remoteUpsertDiaryEntry(id.vaultId, id.deviceId, {
                entryId: entry.id,
                entryDate: entry.entryDate,
                ciphertext,
                expectedVersion: entry.version,
                keyVersion: 2,
                visibility: entryVisibility,
                envelopes,
              });
              if (!res.conflict) {
                const coveredIds = activeDevicesRef.current.map((d) => d.device_id);
                updateSnapshot((prev) => ({
                  ...prev,
                  diaryOutboxIds: prev.diaryOutboxIds.filter((x) => x !== outboxId),
                  diaryEntries: prev.diaryEntries.map((item) =>
                    item.id === outboxId
                      ? {
                          ...item,
                          voiceNotes: uploadedVoiceNotes,
                          mediaAttachments: uploadedMedia,
                          keyVersion: 2,
                          dekBase64,
                          sharedDeviceIds: coveredIds,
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
            const isTransient = isTransientSyncError(itemErr);
            updateSnapshot((prev) => ({
              ...prev,
              diaryEntries: prev.diaryEntries.map((item) =>
                item.id === outboxId
                  ? {
                      ...item,
                      syncStatus: isTransient ? 'pending' : 'failed',
                      lastError: itemErr instanceof Error ? itemErr.message : 'Sync paused.',
                    }
                  : item,
              ),
            }));
          }
          currentSnap = snapshotRef.current;
        }

        // 3. Flush pending Chat outbox idempotently using Signal Protocol v2
        await flushChatOutbox(id.vaultId, id.deviceId);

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

        // 4b. Wrap shared Diary entry DEKs for newly linked authorized Signal devices.
        // Private pages written on the paired device are also wrapped for the trusted
        // primary device (Anup) so the primary device can open every diary page. Only the
        // author device holds the DEK for those private pages, so only it can wrap them.
        const readyDeviceIds = activeDevicesRef.current
          .filter((d) => signalDevicesRef.current.has(d.device_id))
          .map((d) => d.device_id);
        if (readyDeviceIds.length > 1) {
          for (const entry of snapshotRef.current.diaryEntries) {
            if (entry.deletedAt || entry.keyVersion !== 2 || !entry.dekBase64) continue;
            const privateFromPaired = entry.visibility === 'private' && entry.authorRole === 'paired';
            if (entry.visibility !== 'shared' && !privateFromPaired) continue;
            const eligibleDeviceIds =
              entry.visibility === 'shared'
                ? readyDeviceIds
                : entry.authorDeviceId === id.deviceId
                  ? readyDeviceIds.filter((did) => {
                      const role = activeDevicesRef.current.find((d) => d.device_id === did)?.role;
                      return role === 'primary' || role === 'paired';
                    })
                  : [];
            if (eligibleDeviceIds.length <= 1) continue;
            const covered = new Set<string>([...(entry.sharedDeviceIds ?? []), id.deviceId]);
            const missingAny = eligibleDeviceIds.some((did) => !covered.has(did));
            if (!missingAny) continue;
            try {
              const rawEnvelopes = await buildSignalEnvelopes(
                id.vaultId,
                id.deviceId,
                entry.dekBase64,
                buildDiaryAad(id.vaultId, entry.id),
                entry.visibility === 'shared'
                  ? undefined
                  : { onlyRoles: ['paired', 'primary'], tolerateMissingPartner: true },
              );
              await shareDiaryEntryEnvelopes(
                id.vaultId,
                id.deviceId,
                entry.id,
                rawEnvelopes.map((env) => ({
                  recipientDeviceId: env.recipientDeviceId,
                  ciphertextType: env.ciphertextType,
                  wrappedKeyCiphertext: env.ciphertext,
                })),
              );
              updateSnapshot((prev) => ({
                ...prev,
                diaryEntries: prev.diaryEntries.map((item) =>
                  item.id === entry.id ? { ...item, sharedDeviceIds: eligibleDeviceIds } : item,
                ),
              }));
            } catch {
              // Skip quietly until target device registers or verifies safety number
            }
          }
        }

        // 5. Pull remote Chat messages (incremental or initial latest 50)
        await pullChatDeltas(id.vaultId, id.deviceId);

        // 6. Refresh encrypted shared feature records and authoritative call history
        try {
          const [sharedRes, callRes] = await Promise.all([
            listSharedRecords(id.vaultId, id.deviceId),
            fetchCallHistory(id.vaultId, id.deviceId),
          ]);
          const srvMs = Date.parse(sharedRes.serverTime);
          if (Number.isFinite(srvMs)) {
            serverTimeOffsetMsRef.current = srvMs - Date.now();
          }
          const parsedRecords: DecryptedSharedFeatureRecord[] = [];
          for (const row of sharedRes.records) {
            let decData: Record<string, unknown> | null = null;
            if (row.ciphertext && !row.timeLocked) {
              try {
                const aad = `arya-shared-rec:${id.vaultId.toLowerCase()}:${row.record_type}:${row.id}`;
                const rawJson = await decryptV2OrLegacySharedPayload(row.ciphertext, id.deviceId, aad);
                decData = JSON.parse(rawJson) as Record<string, unknown>;
              } catch {
                decData = null;
              }
            }
            parsedRecords.push({
              id: row.id,
              recordType: row.record_type,
              ownerDeviceId: row.owner_device_id,
              ownerRole: row.owner_role,
              unlockAt: row.unlock_at,
              timeLocked: Boolean(row.timeLocked),
              data: decData,
              deletedAt: row.deleted_at,
              createdAt: row.created_at,
              updatedAt: row.updated_at,
            });
          }
          setSharedRecords(parsedRecords);
          const remoteListen = parsedRecords
            .filter(
              (r) =>
                r.recordType === 'listening_state' &&
                !r.deletedAt &&
                r.ownerDeviceId.toLowerCase() !== id.deviceId.toLowerCase() &&
                r.data &&
                typeof r.data.trackId === 'string',
            )
            .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
          if (remoteListen?.data) {
            const payload = remoteListen.data as unknown as Partial<LiveListenSyncPayload>;
            if (typeof payload.trackId === 'string' && typeof payload.sentAtMs === 'number') {
              const kind: ListenSyncKind =
                payload.kind === 'stop' || payload.kind === 'seek' ? payload.kind : 'state';
              listenSyncListenersRef.current.forEach((cb) => {
                cb({
                  sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : remoteListen.id,
                  seq: typeof payload.seq === 'number' ? payload.seq : 0,
                  actionId: typeof payload.actionId === 'string' ? payload.actionId : undefined,
                  epoch: typeof payload.epoch === 'number' ? payload.epoch : undefined,
                  trackId: payload.trackId!,
                  trackTitle: typeof payload.trackTitle === 'string' ? payload.trackTitle : '',
                  isPlaying: Boolean(payload.isPlaying),
                  positionSec: typeof payload.positionSec === 'number' ? payload.positionSec : 0,
                  senderName: typeof payload.senderName === 'string' ? payload.senderName : 'Partner',
                  senderDeviceId: remoteListen.ownerDeviceId,
                  senderRole: remoteListen.ownerRole,
                  sentAtMs: payload.sentAtMs!,
                  active: payload.active !== false,
                  kind,
                  origin: 'persisted',
                });
              });
            }
          }
          setCallHistory(callRes.calls);
          setCallStats(callRes.stats);
        } catch {
          // Non-fatal extension refresh; message/diary E2EE state stays intact
        }

        retryAttemptsRef.current = 0;
        setConnectionState('synced');
        if (snapshotRef.current.chatOutboxIds.length > 0) {
          const retryDelay = Math.max(8_000, buildRetryBackoffMs(retryAttemptsRef.current));
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            if (mountedRef.current) void syncNow({ silent: true });
          }, retryDelay);
        }
      } catch (err) {
        if (isRevokedError(err)) {
          void handleRevokedIfNeeded(id.vaultId, id.deviceId);
        } else {
          const errMessage =
            err instanceof Error && err.message.trim()
              ? err.message
              : 'Network unavailable. Message queued for delivery.';
          if (snapshotRef.current.chatOutboxIds.length > 0) {
            const outboxSet = new Set(snapshotRef.current.chatOutboxIds);
            updateSnapshot((prev) => ({
              ...prev,
              chatMessages: prev.chatMessages.map((item) =>
                outboxSet.has(item.id) && item.localStatus === 'sending'
                  ? {
                      ...item,
                      localStatus: 'pending',
                      lastError: errMessage,
                    }
                  : item,
              ),
            }));
          }
          setConnectionState('offline');
          const delay = buildRetryBackoffMs(retryAttemptsRef.current);
          retryAttemptsRef.current += 1;
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            if (mountedRef.current) void syncNow({ silent: true });
          }, delay);
        }
      } finally {
        syncingRef.current = false;
        if (syncQueuedRef.current && mountedRef.current && unlocked) {
          syncQueuedRef.current = false;
          void syncNow({ silent: true });
        }
      }
    },
    [
      buildSignalEnvelopes,
      decryptDiaryRow,
      flushChatOutbox,
      handleRemoteDeviceRevoked,
      pullChatDeltas,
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
        channelRef.current?.sendPresence(identityRef.current?.deviceId ?? '', false);
        setIdentity(null);
        setIsLoaded(false);
        signalReadyRef.current = false;
        setSignalReady(false);
        activeDevicesRef.current = [];
        signalDevicesRef.current = new Map();
        pendingAttachmentCipherRef.current.clear();
        setSnapshot(createEmptyPrivateSpaceSnapshot());
        setAuthorsByDeviceId({});
        setLivePresenceByDeviceId({});
        setConnectionState('local-only');
        channelRef.current?.unsubscribe();
        channelRef.current = null;
        return () => {
          cancelled = true;
        };
      }

    void (async () => {
      try {
      const devIdentity = await PrivateVault.getDeviceIdentity().catch(() => null);
      if (cancelled || !devIdentity) return;
      identityRef.current = devIdentity;
      setIdentity(devIdentity);

      const loaded = await loadPrivateSpaceSnapshot(devIdentity.vaultId);
      if (cancelled) return;
      snapshotRef.current = loaded;
      setSnapshot(loaded);
      setIsLoaded(true);

      const syncTask = syncNow({ silent: false });

      if (cancelled || !isVaultSyncConfigured() || (devIdentity.role !== 'primary' && devIdentity.role !== 'paired')) {
        await syncTask;
        return;
      }
      const sub = await subscribePrivateSpaceChannel(devIdentity.vaultId, {
        onConnected: () => {
          if (snapshotRef.current.presenceVisible !== false && AppState.currentState === 'active') {
            sub?.sendPresence(devIdentity.deviceId, true);
            void pingPresence(devIdentity.vaultId, devIdentity.deviceId).catch(() => undefined);
          }
        },
        onSpaceUpdate: (table) => {
          if (table === 'private_call_sessions' || table === 'private_call_signals') {
            callSignalListenersRef.current.forEach((cb) => cb());
            return;
          }
          if (table === 'game_invites' || table === 'game_rooms') {
            spaceTableListenersRef.current.forEach((cb) => cb(table));
            return;
          }
          if (table === 'private_chat_messages' && signalReadyRef.current) {
            void pullChatDeltas(devIdentity.vaultId, devIdentity.deviceId).catch((err) => {
              if (isRevokedError(err)) {
                void handleRevokedIfNeeded(devIdentity.vaultId, devIdentity.deviceId);
              } else {
                void syncNow({ silent: true });
              }
            });
            return;
          }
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
        onPresence: (senderDeviceId, online, lastSeenAt) => {
          if (senderDeviceId.toLowerCase() === devIdentity.deviceId.toLowerCase()) return;
          setLivePresenceByDeviceId((prev) => ({
            ...prev,
            [senderDeviceId.toLowerCase()]: { online, atMs: Date.now(), iso: lastSeenAt },
          }));
        },
        onListenSync: (payloadCiphertext) => {
          const aad = `arya-listen-sync:${devIdentity.vaultId.toLowerCase()}`;
          void decryptV2OrLegacySharedPayload(payloadCiphertext, devIdentity.deviceId, aad)
            .then((rawJson) => {
              const parsed = JSON.parse(rawJson) as Partial<LiveListenSyncPayload>;
              if (
                typeof parsed.trackId === 'string' &&
                typeof parsed.sentAtMs === 'number' &&
                parsed.senderDeviceId?.toLowerCase() !== devIdentity.deviceId.toLowerCase()
              ) {
                const kind: ListenSyncKind =
                  parsed.kind === 'stop' ||
                  parsed.kind === 'seek' ||
                  parsed.kind === 'ping' ||
                  parsed.kind === 'pong'
                    ? parsed.kind
                    : 'state';
                listenSyncListenersRef.current.forEach((cb) => {
                  cb({
                    sessionId: parsed.sessionId || 'live',
                    seq: typeof parsed.seq === 'number' ? parsed.seq : 0,
                    actionId: typeof parsed.actionId === 'string' ? parsed.actionId : undefined,
                    epoch: typeof parsed.epoch === 'number' ? parsed.epoch : undefined,
                    trackId: parsed.trackId!,
                    trackTitle: parsed.trackTitle || '',
                    isPlaying: Boolean(parsed.isPlaying),
                    positionSec: typeof parsed.positionSec === 'number' ? parsed.positionSec : 0,
                    senderName: parsed.senderName || 'Partner',
                    senderDeviceId: parsed.senderDeviceId || '',
                    senderRole: parsed.senderRole === 'primary' ? 'primary' : 'paired',
                    sentAtMs: parsed.sentAtMs!,
                    executeAtMs: typeof parsed.executeAtMs === 'number' ? parsed.executeAtMs : undefined,
                    pingId: typeof parsed.pingId === 'string' ? parsed.pingId : undefined,
                    t0Ms: typeof parsed.t0Ms === 'number' ? parsed.t0Ms : undefined,
                    t1Ms: typeof parsed.t1Ms === 'number' ? parsed.t1Ms : undefined,
                    active: parsed.active !== false,
                    kind,
                    origin: 'live',
                  });
                });
              }
            })
            .catch(() => undefined);
        },
        onCarromEvent: (payloadCiphertext) => {
          const aad = `arya-carrom-sync:${devIdentity.vaultId.toLowerCase()}`;
          void decryptV2OrLegacySharedPayload(payloadCiphertext, devIdentity.deviceId, aad)
            .then((rawJson) => {
              const parsed = JSON.parse(rawJson) as Record<string, unknown>;
              const senderDev =
                typeof parsed?.senderDeviceId === 'string' ? parsed.senderDeviceId : '';
              if (senderDev.toLowerCase() === devIdentity.deviceId.toLowerCase()) return;
              if (typeof parsed?.syncSchemaVersion === 'number') {
                setPeerSyncSchemaVersion(parsed.syncSchemaVersion);
              }
              if (parsed?.__bridge === true) {
                bridgeSignalListenersRef.current.forEach((cb) => cb(parsed));
                return;
              }
              if (parsed && typeof parsed.kind === 'string') {
                carromEventListenersRef.current.forEach((cb) => cb(parsed));
              }
            })
            .catch(() => undefined);
        },
        onHeartbeat: (payload) => {
          if (payload.senderId.toLowerCase() === devIdentity.deviceId.toLowerCase()) return;
          partnerPulseListenersRef.current.forEach((cb) => cb(payload));
          if (payload.kind === 'hug') {
            triggerCelebration({
              id: `hug-${payload.senderId}-${payload.timestamp ?? Date.now()}`,
              title: 'Warm Virtual Hug',
              subtitle: payload.note?.trim() || 'Your partner sent you a warm hug',
              accent: '#FF6BB5',
            });
          }
        },
        onCanvasStroke: (payloadCiphertext) => {
          const aad = `arya-canvas-sync:${devIdentity.vaultId.toLowerCase()}`;
          void decryptV2OrLegacySharedPayload(payloadCiphertext, devIdentity.deviceId, aad)
            .then((rawJson) => {
              const parsed = JSON.parse(rawJson) as Record<string, unknown>;
              const senderDev =
                typeof parsed?.senderDeviceId === 'string' ? parsed.senderDeviceId : '';
              if (parsed && senderDev.toLowerCase() !== devIdentity.deviceId.toLowerCase()) {
                canvasStrokeListenersRef.current.forEach((cb) => cb(parsed));
              }
            })
            .catch(() => undefined);
        },
        onCallEnded: (payload) => {
          if (payload.senderId.toLowerCase() === devIdentity.deviceId.toLowerCase()) return;
          callEndedListenersRef.current.forEach((cb) => cb(payload));
        },
      }).catch(() => null);
      if (cancelled) {
        sub?.unsubscribe();
        return;
      }
      channelRef.current = sub;
      if (snapshotRef.current.presenceVisible !== false && AppState.currentState === 'active') {
        sub?.sendPresence(devIdentity.deviceId, true);
      }
      await syncTask;
      } catch (error) {
        if (!cancelled) {
          console.warn('Private space initialization recovered from startup error:', error);
          setIsLoaded(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      channelRef.current?.sendPresence(identityRef.current?.deviceId ?? '', false);
      channelRef.current?.unsubscribe();
      channelRef.current = null;
    };
  }, [handleRemoteDeviceRevoked, pullChatDeltas, syncNow, unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    const sub = AppState.addEventListener('change', (nextAppState) => {
      const id = identityRef.current;
      if (!id) return;
      if (nextAppState === 'active') {
        if (snapshotRef.current.presenceVisible !== false) {
          channelRef.current?.sendPresence(id.deviceId, true);
          void pingPresence(id.vaultId, id.deviceId).catch(() => undefined);
        }
        void syncNow({ silent: true });
      } else if (nextAppState === 'background' || nextAppState === 'inactive') {
        channelRef.current?.sendPresence(id.deviceId, false);
      }
    });
    return () => sub.remove();
  }, [syncNow, unlocked]);

  // Keep presence alive while app is actively open in foreground
  useEffect(() => {
    if (!unlocked || !isVaultSyncConfigured()) return;
    let tickCount = 0;
    const timer = setInterval(() => {
      const id = identityRef.current;
      if (!id || AppState.currentState !== 'active') return;
      if (snapshotRef.current.presenceVisible === false) return;
      channelRef.current?.sendPresence(id.deviceId, true);
      tickCount += 1;
      if (tickCount % 2 === 1) {
        void pingPresence(id.vaultId, id.deviceId).catch(() => undefined);
      }
    }, 24_000);
    return () => clearInterval(timer);
  }, [unlocked]);

  // Backup catch-up poll ensures real-time delivery + Delivered/Seen status updates even behind strict carrier NATs
  useEffect(() => {
    if (!unlocked || !isVaultSyncConfigured()) return;
    let active = true;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => {
      if (!active) return;
      if (AppState.currentState === 'active') {
        void syncNow({ silent: true });
      }
      pollTimer = setTimeout(tick, messengerActiveRef.current ? 9_000 : 24_000);
    };
    pollTimer = setTimeout(tick, 12_000);
    return () => {
      active = false;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [syncNow, unlocked]);

  const saveDiaryEntry = useCallback(
    async (params: {
      id?: string;
      title: string;
      body: string;
      mood: DiaryMoodId | null;
      entryDate: string;
      visibility?: DiaryVisibility;
      tags?: string[];
      templateId?: string | null;
      coverId?: string | null;
      voiceNotes?: DiaryVoiceNoteMeta[];
      mediaAttachments?: DiaryMediaAttachmentMeta[];
      locationTag?: DiaryLocationTag | null;
    }): Promise<LocalDiaryEntry | null> => {
      const id = identityRef.current;
      if (!unlocked || !id) return null;

      const entryId = params.id ?? Crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const existing = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);
      const myAuthorLabel = resolveAuthorAttribution(
        id.deviceId,
        id.role === 'paired' ? 'paired' : 'primary',
        authorsRef.current,
        id.deviceId,
      ).label;
      const nextVersions = existing
        ? [
            {
              version: existing.version + 1,
              title: existing.title,
              body: existing.body,
              savedAt: nowIso,
              editorName: myAuthorLabel,
            },
            ...(existing.versions ?? []),
          ].slice(0, 15)
        : [];
      const resolvedVisibility: DiaryVisibility = existing
        ? params.visibility ?? existing.visibility ?? 'shared'
        : params.visibility ?? 'private';

      const nextEntry: LocalDiaryEntry = existing
        ? {
            ...existing,
            title: params.title.trim(),
            body: params.body,
            mood: params.mood,
            entryDate: params.entryDate,
            visibility: resolvedVisibility,
            tags: params.tags ?? existing.tags,
            templateId: params.templateId ?? existing.templateId ?? null,
            coverId: params.coverId ?? existing.coverId ?? null,
            voiceNotes: params.voiceNotes ?? existing.voiceNotes,
            mediaAttachments: params.mediaAttachments ?? existing.mediaAttachments,
            locationTag: params.locationTag !== undefined ? params.locationTag : existing.locationTag ?? null,
            versions: nextVersions,
            keyVersion: 2,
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
            visibility: resolvedVisibility,
            tags: params.tags ?? [],
            templateId: params.templateId ?? null,
            coverId: params.coverId ?? null,
            voiceNotes: params.voiceNotes ?? [],
            mediaAttachments: params.mediaAttachments ?? [],
            partnerAddition: null,
            comments: [],
            locationTag: params.locationTag ?? null,
            versions: [],
            keyVersion: 2,
            dekBase64: null,
            isBookmarked: false,
            lastOpenedAt: nowIso,
            readingProgress: 0,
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

  const updateDiaryVisibility = useCallback(
    async (entryId: string, visibility: DiaryVisibility) => {
      const existing = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);
      if (!existing || !identityRef.current) return;
      const nowIso = new Date().toISOString();
      updateSnapshot((prev) => ({
        ...prev,
        diaryEntries: prev.diaryEntries.map((item) =>
          item.id === entryId
            ? { ...item, visibility, updatedAt: nowIso, syncStatus: 'pending' }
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

  const addDiaryPartnerAddition = useCallback(
    async (entryId: string, bodyText: string) => {
      const id = identityRef.current;
      const existing = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);
      const trimmed = bodyText.trim();
      if (!id || !existing || existing.visibility !== 'shared' || !trimmed) return;
      const role: PairRole = id.role === 'paired' ? 'paired' : 'primary';
      const authorLabel = resolveAuthorAttribution(id.deviceId, role, authorsRef.current, id.deviceId).label;
      const nowIso = new Date().toISOString();
      const addition: DiaryPartnerAddition = {
        authorName: authorLabel,
        authorRole: role,
        body: trimmed,
        updatedAt: nowIso,
      };
      updateSnapshot((prev) => ({
        ...prev,
        diaryEntries: prev.diaryEntries.map((item) =>
          item.id === entryId
            ? { ...item, partnerAddition: addition, updatedAt: nowIso, syncStatus: 'pending' }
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

  const addDiaryComment = useCallback(
    async (entryId: string, commentText: string) => {
      const id = identityRef.current;
      const existing = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);
      const trimmed = commentText.trim();
      if (!id || !existing || existing.visibility !== 'shared' || !trimmed) return;
      const role: PairRole = id.role === 'paired' ? 'paired' : 'primary';
      const authorLabel = resolveAuthorAttribution(id.deviceId, role, authorsRef.current, id.deviceId).label;
      const nowIso = new Date().toISOString();
      const comment: DiaryCommentItem = {
        id: Crypto.randomUUID(),
        authorName: authorLabel,
        authorRole: role,
        text: trimmed,
        createdAt: nowIso,
      };
      updateSnapshot((prev) => ({
        ...prev,
        diaryEntries: prev.diaryEntries.map((item) =>
          item.id === entryId
            ? {
                ...item,
                comments: [...(item.comments ?? []), comment],
                updatedAt: nowIso,
                syncStatus: 'pending',
              }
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

  const restoreDiaryVersion = useCallback(
    async (entryId: string, versionNumber: number) => {
      const existing = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);
      const target = existing?.versions?.find((v) => v.version === versionNumber);
      if (!existing || !target) return;
      await saveDiaryEntry({
        id: existing.id,
        title: target.title,
        body: target.body,
        mood: existing.mood,
        entryDate: existing.entryDate,
        visibility: existing.visibility,
      });
    },
    [saveDiaryEntry],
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
      const prev = snapshotRef.current;
      const next = { ...prev, diaryDraft: draft };
      snapshotRef.current = next;
      setSnapshot(next);
      if (!draft) {
        persistSnapshot(next);
      } else {
        scheduleDraftPersist(next);
      }
    },
    [persistSnapshot, scheduleDraftPersist],
  );

  const toggleDiaryBookmark = useCallback(
    (entryId: string) => {
      updateSnapshot((prev) => ({
        ...prev,
        diaryEntries: prev.diaryEntries.map((e) =>
          e.id === entryId ? { ...e, isBookmarked: !e.isBookmarked } : e,
        ),
      }));
    },
    [updateSnapshot],
  );

  const markDiaryOpened = useCallback(
    (entryId: string, readingProgress?: number) => {
      const nowIso = new Date().toISOString();
      updateSnapshot((prev) => ({
        ...prev,
        diaryEntries: prev.diaryEntries.map((e) =>
          e.id === entryId
            ? {
                ...e,
                lastOpenedAt: nowIso,
                ...(typeof readingProgress === 'number'
                  ? { readingProgress: Math.max(e.readingProgress ?? 0, readingProgress) }
                  : {}),
              }
            : e,
        ),
      }));
    },
    [updateSnapshot],
  );

  const sendChatMessage = useCallback(
    async (
      text: string,
      replyTo?: { id: string; excerpt: string } | null,
      extras?: {
        messageKind?: ChatMessageKind;
        forwardedFrom?: { senderName: string; originalDate: string } | null;
        poll?: ChatPollPayload | null;
        contactCard?: ChatContactCardPayload | null;
        postcard?: ChatPostcardPayload | null;
        capsuleUnlockAt?: string | null;
        effect?: ChatMessageEffectId | null;
        targetDeviceId?: string | null;
      },
    ) => {
      const trimmed = text.trim();
      const id = identityRef.current;
      if (
        (!trimmed && !extras?.poll && !extras?.contactCard && !extras?.postcard) ||
        !unlocked ||
        !id
      ) {
        return;
      }

      const messageId = Crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const localMsg: LocalChatMessage = {
        id: messageId,
        seq: null,
        senderDeviceId: id.deviceId,
        senderRole: id.role === 'paired' ? 'paired' : 'primary',
        recipientDeviceId: extras?.targetDeviceId ?? null,
        clientCreatedAt: nowIso,
        protocolVersion: 2,
        messageKind: extras?.messageKind ?? 'text',
        text: trimmed,
        replyToId: replyTo?.id ?? null,
        replyToExcerpt: replyTo?.excerpt ?? null,
        forwardedFrom: extras?.forwardedFrom ?? null,
        poll: extras?.poll ?? null,
        contactCard: extras?.contactCard ?? null,
        postcard: extras?.postcard ?? null,
        capsuleUnlockAt: extras?.capsuleUnlockAt ?? null,
        effect: extras?.effect ?? null,
        deliveredTo: {},
        readBy: {},
        deletedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        localStatus: 'sending',
      };

      updateSnapshot((prev) => ({
        ...prev,
        chatDraft: '',
        chatMessages: mergeChatMessages(prev.chatMessages, [localMsg], id.deviceId),
        chatOutboxIds: [...prev.chatOutboxIds, messageId],
      }));

      channelRef.current?.sendTyping(id.deviceId, false);
      if (signalReadyRef.current && activeDevicesRef.current.length >= 1 && isVaultSyncConfigured()) {
        void flushChatOutbox(id.vaultId, id.deviceId).catch((err) => {
          if (isRevokedError(err)) {
            void handleRevokedIfNeeded(id.vaultId, id.deviceId);
          }
        });
      } else {
        void syncNow({ silent: true });
      }
    },
    [flushChatOutbox, handleRemoteDeviceRevoked, syncNow, unlocked, updateSnapshot],
  );

  const sendAttachmentMessage = useCallback(
    async (params: {
      uri: string;
      fileName: string;
      mimeType: string;
      isImage: boolean;
      messageKind?: 'media' | 'file' | 'voice' | 'video' | 'sticker';
      width?: number;
      height?: number;
      caption?: string;
      replyTo?: { id: string; excerpt: string } | null;
      targetDeviceId?: string | null;
    }) => {
      const id = identityRef.current;
      if (!unlocked || !id) return;

      const messageId = Crypto.randomUUID();
      const attachmentId = Crypto.randomUUID();
      const fileExtension = extractExtension(params.fileName, params.mimeType);

      let fileSizeBytes = 0;
      try {
        const info = await FileSystem.getInfoAsync(params.uri);
        if (info.exists && typeof info.size === 'number') fileSizeBytes = info.size;
      } catch {
        fileSizeBytes = 0;
      }
      const useChunked = fileSizeBytes > 4 * 1024 * 1024;

      const buildChunkedAttachment = async (): Promise<{
        attEntry: PendingAttachmentCipher;
        attachment: ChatAttachmentMeta;
      }> => {
        const encrypted = await PrivateVault.encryptAttachmentFileChunked(
          attachmentId,
          params.uri,
          params.isImage,
        );
        return {
          attEntry: {
            attachmentId: encrypted.attachmentId,
            chunked: true,
            chunkCount: encrypted.chunkCount,
            chunkPlainBytes: encrypted.chunkPlainBytes,
            ciphertextSha256: encrypted.ciphertextSha256,
            plaintextSha256: encrypted.plaintextSha256,
            sizeBytes: encrypted.sizeBytes,
          },
          attachment: {
            attachmentId: encrypted.attachmentId,
            fileName: params.fileName,
            mimeType: params.mimeType,
            fileExtension,
            sizeBytes: encrypted.sizeBytes,
            width: params.width,
            height: params.height,
            attachmentKeyBase64: encrypted.attachmentKeyBase64,
            ciphertextSha256: encrypted.ciphertextSha256,
            plaintextSha256: encrypted.plaintextSha256,
            localUri: params.uri,
            chunked: true,
            chunkCount: encrypted.chunkCount,
            chunkPlainBytes: encrypted.chunkPlainBytes,
          },
        };
      };

      let attEntry: PendingAttachmentCipher;
      let attachment: ChatAttachmentMeta;
      if (useChunked) {
        ({ attEntry, attachment } = await buildChunkedAttachment());
      } else {
        try {
          const encrypted = await PrivateVault.encryptAttachmentFile(
            attachmentId,
            params.uri,
            params.isImage,
          );
          attEntry = {
            attachmentId: encrypted.attachmentId,
            ciphertextBase64: encrypted.ciphertextBase64,
            ciphertextSha256: encrypted.ciphertextSha256,
          };
          attachment = {
            attachmentId: encrypted.attachmentId,
            fileName: params.fileName,
            mimeType: params.mimeType,
            fileExtension,
            sizeBytes: encrypted.sizeBytes,
            width: params.width,
            height: params.height,
            attachmentKeyBase64: encrypted.attachmentKeyBase64,
            ciphertextSha256: encrypted.ciphertextSha256,
            plaintextSha256: encrypted.plaintextSha256,
            localUri: params.uri,
          };
        } catch (legacyErr) {
          const msg = legacyErr instanceof Error ? legacyErr.message : '';
          if (/5 MB|exceed|OutOfMemory|allocation|memory/i.test(msg)) {
            ({ attEntry, attachment } = await buildChunkedAttachment());
          } else {
            throw legacyErr;
          }
        }
      }

      pendingAttachmentCipherRef.current.set(messageId, attEntry);
      void persistPendingAttachmentCipher(messageId, attEntry);

      const nowIso = new Date().toISOString();
      const localMsg: LocalChatMessage = {
        id: messageId,
        seq: null,
        senderDeviceId: id.deviceId,
        senderRole: id.role === 'paired' ? 'paired' : 'primary',
        recipientDeviceId: params.targetDeviceId ?? null,
        clientCreatedAt: nowIso,
        protocolVersion: 2,
        messageKind: params.messageKind ?? (params.isImage ? 'media' : 'file'),
        text: params.caption?.trim() ?? '',
        replyToId: params.replyTo?.id ?? null,
        replyToExcerpt: params.replyTo?.excerpt ?? null,
        attachment,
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

      if (signalReadyRef.current && activeDevicesRef.current.length >= 1 && isVaultSyncConfigured()) {
        void flushChatOutbox(id.vaultId, id.deviceId).catch((err) => {
          if (isRevokedError(err)) {
            void handleRevokedIfNeeded(id.vaultId, id.deviceId);
          }
        });
      } else {
        void syncNow({ silent: true });
      }
    },
    [flushChatOutbox, handleRemoteDeviceRevoked, syncNow, unlocked, updateSnapshot],
  );

  const downloadAttachmentMedia = useCallback(
    async (messageId: string): Promise<string | null> => {
      const id = identityRef.current;
      const msg = snapshotRef.current.chatMessages.find((m) => m.id === messageId);
      const att = msg?.attachment;
      if (!id || !att) return null;
      if (att.localUri) return att.localUri;

      const localUri = await decryptAndCacheVaultAttachment(id.vaultId, id.deviceId, att);
      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: prev.chatMessages.map((m) =>
          m.id === messageId && m.attachment
            ? { ...m, attachment: { ...m.attachment, localUri } }
            : m,
        ),
      }));
      return localUri;
    },
    [updateSnapshot],
  );

  const downloadDiaryMediaAttachment = useCallback(
    async (entryId: string, kind: 'media' | 'voice', itemId: string): Promise<string | null> => {
      const id = identityRef.current;
      const entry = snapshotRef.current.diaryEntries.find((e) => e.id === entryId);
      if (!id || !entry) return null;
      const list = kind === 'voice' ? entry.voiceNotes ?? [] : entry.mediaAttachments ?? [];
      const target = list.find((x) => x.id === itemId);
      if (!target) return null;
      if (target.localUri) return target.localUri;
      const att = target.encryptedAttachment;
      if (!att) return null;
      const localUri = await decryptAndCacheVaultAttachment(id.vaultId, id.deviceId, att);
      updateSnapshot((prev) => ({
        ...prev,
        diaryEntries: prev.diaryEntries.map((e) => {
          if (e.id !== entryId) return e;
          if (kind === 'voice') {
            return {
              ...e,
              voiceNotes: (e.voiceNotes ?? []).map((v) => (v.id === itemId ? { ...v, localUri } : v)),
            };
          }
          return {
            ...e,
            mediaAttachments: (e.mediaAttachments ?? []).map((m) => (m.id === itemId ? { ...m, localUri } : m)),
          };
        }),
      }));
      return localUri;
    },
    [updateSnapshot],
  );

  const editChatMessage = useCallback(
    async (messageId: string, newText: string) => {
      const cleaned = newText.trim();
      const id = identityRef.current;
      const existing = snapshotRef.current.chatMessages.find((m) => m.id === messageId);
      if (!id || !existing || !cleaned || existing.senderDeviceId !== id.deviceId) return;

      const payload: ChatPlaintextPayload = {
        text: cleaned,
        replyToId: existing.replyToId,
        replyToExcerpt: existing.replyToExcerpt,
        attachment: existing.attachment ? { ...existing.attachment, localUri: undefined } : null,
      };
      const envelopes = await buildSignalEnvelopes(
        id.vaultId,
        id.deviceId,
        utf8ToBase64(JSON.stringify(payload)),
        buildChatAad(id.vaultId, messageId),
        existing.recipientDeviceId ? { onlyDeviceIds: [existing.recipientDeviceId] } : undefined,
      );
      const res = await editEncryptedChatMessage(id.vaultId, id.deviceId, {
        messageId,
        envelopes,
      });
      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: prev.chatMessages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                text: cleaned,
                editedAt: res.message.edited_at ?? new Date().toISOString(),
                updatedAt: res.message.updated_at,
              }
            : m,
        ),
      }));
    },
    [buildSignalEnvelopes, updateSnapshot],
  );

  const pinChatMessage = useCallback(
    async (messageId: string, pinned: boolean) => {
      const id = identityRef.current;
      if (!id) return;
      const optimisticPinnedAt = pinned ? new Date().toISOString() : null;
      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: prev.chatMessages.map((m) =>
          m.id === messageId ? { ...m, pinnedAt: optimisticPinnedAt } : m,
        ),
      }));
      if (!isVaultSyncConfigured()) return;
      try {
        const res = await pinEncryptedChatMessage(id.vaultId, id.deviceId, messageId, pinned);
        updateSnapshot((prev) => ({
          ...prev,
          chatMessages: prev.chatMessages.map((m) =>
            m.id === messageId ? { ...m, pinnedAt: res.pinnedAt } : m,
          ),
        }));
      } catch {
        // Retry via sync
      }
    },
    [updateSnapshot],
  );

  const sendReaction = useCallback(
    async (targetMessageId: string, emoji: string) => {
      const id = identityRef.current;
      if (!unlocked || !id) return;
      const target = snapshotRef.current.chatMessages.find((m) => m.id === targetMessageId);
      if (!target || target.deletedAt) return;
      const currentSenders = target.reactions?.[emoji] ?? [];
      const action: 'add' | 'remove' = currentSenders.includes(id.deviceId) ? 'remove' : 'add';

      const eventId = Crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const sysMsg: LocalChatMessage = {
        id: eventId,
        seq: null,
        senderDeviceId: id.deviceId,
        senderRole: id.role === 'paired' ? 'paired' : 'primary',
        recipientDeviceId:
          target.senderDeviceId !== id.deviceId ? target.senderDeviceId : target.recipientDeviceId ?? null,
        clientCreatedAt: nowIso,
        protocolVersion: 2,
        messageKind: 'system',
        text: '',
        replyToId: null,
        replyToExcerpt: null,
        systemEvent: {
          systemType: 'reaction',
          targetMessageId,
          emoji,
          action,
        },
        deliveredTo: {},
        readBy: {},
        deletedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        localStatus: 'sending',
      };

      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: mergeChatMessages(prev.chatMessages, [sysMsg], id.deviceId),
        chatOutboxIds: [...prev.chatOutboxIds, eventId],
      }));
      if (signalReadyRef.current && activeDevicesRef.current.length >= 1 && isVaultSyncConfigured()) {
        void flushChatOutbox(id.vaultId, id.deviceId).catch(() => undefined);
      } else {
        void syncNow({ silent: true });
      }
    },
    [flushChatOutbox, syncNow, unlocked, updateSnapshot],
  );

  const retryChatMessage = useCallback(
    async (messageId: string) => {
      const id = identityRef.current;
      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: prev.chatMessages.map((m) =>
          m.id === messageId ? { ...m, localStatus: 'pending', lastError: undefined } : m,
        ),
        chatOutboxIds: prev.chatOutboxIds.includes(messageId)
          ? prev.chatOutboxIds
          : [...prev.chatOutboxIds, messageId],
      }));
      if (id && signalReadyRef.current && activeDevicesRef.current.length >= 1 && isVaultSyncConfigured()) {
        await flushChatOutbox(id.vaultId, id.deviceId);
        return;
      }
      await syncNow({ silent: true });
    },
    [flushChatOutbox, syncNow, updateSnapshot],
  );

  const deleteChatMessage = useCallback(
    async (messageId: string) => {
      const id = identityRef.current;
      if (!id) return;
      const msg = snapshotRef.current.chatMessages.find((m) => m.id === messageId);
      if (!msg) return;

      if (msg.seq === null) {
        pendingAttachmentCipherRef.current.delete(messageId);
        void deletePendingAttachmentCipher(messageId);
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

  const setChatDraft = useCallback(
    (draft: string) => {
      const prev = snapshotRef.current;
      if (prev.chatDraft === draft) return;
      const next = { ...prev, chatDraft: draft };
      snapshotRef.current = next;
      setSnapshot(next);
      if (!draft) {
        persistSnapshot(next);
      } else {
        scheduleDraftPersist(next);
      }
    },
    [persistSnapshot, scheduleDraftPersist],
  );

  const setChatDraftAttachments = useCallback(
    (items: DraftAttachmentItem[]) => {
      updateSnapshot((prev) => ({ ...prev, chatDraftAttachments: items }));
    },
    [updateSnapshot],
  );

  const setConversationPrefs = useCallback(
    (prefs: { muted?: boolean; pinned?: boolean; archived?: boolean }) => {
      updateSnapshot((prev) => ({
        ...prev,
        ...(prefs.muted !== undefined ? { conversationMuted: prefs.muted } : {}),
        ...(prefs.pinned !== undefined ? { conversationPinned: prefs.pinned } : {}),
        ...(prefs.archived !== undefined ? { conversationArchived: prefs.archived } : {}),
      }));
    },
    [updateSnapshot],
  );

  const setNotificationPrivacyMode = useCallback(
    (mode: NotificationPrivacyMode) => {
      updateSnapshot((prev) => ({ ...prev, notificationPrivacyMode: mode }));
    },
    [updateSnapshot],
  );

  const toggleSavedMessage = useCallback(
    (messageId: string) => {
      updateSnapshot((prev) => {
        const current = prev.savedMessageIds ?? [];
        const nextSaved = current.includes(messageId)
          ? current.filter((x) => x !== messageId)
          : [messageId, ...current];
        return { ...prev, savedMessageIds: nextSaved };
      });
    },
    [updateSnapshot],
  );

  const deleteChatMessageForSelf = useCallback(
    (messageId: string) => {
      pendingAttachmentCipherRef.current.delete(messageId);
      void deletePendingAttachmentCipher(messageId);
      updateSnapshot((prev) => ({
        ...prev,
        chatMessages: prev.chatMessages.filter((m) => m.id !== messageId),
        chatOutboxIds: prev.chatOutboxIds.filter((x) => x !== messageId),
        savedMessageIds: (prev.savedMessageIds ?? []).filter((x) => x !== messageId),
      }));
    },
    [updateSnapshot],
  );

  const setMyDisplayName = useCallback(
    async (name: string): Promise<{ ok: boolean; error?: string }> => {
      const id = identityRef.current;
      if (!id || (id.role !== 'primary' && id.role !== 'paired')) {
        return { ok: false, error: 'Device identity is not ready yet.' };
      }
      if (id.role === 'primary' && snapshotRef.current.myPermanentNameLocked) {
        return {
          ok: false,
          error: 'The primary device identity is permanently assigned as Anup.',
        };
      }
      const validation = validatePermanentDisplayName(id.role, name);
      if (!validation.valid) {
        return { ok: false, error: validation.error };
      }
      if (!isVaultSyncConfigured()) {
        updateSnapshot((prev) => ({
          ...prev,
          myDisplayName: validation.normalized,
          myPermanentNameLocked: true,
        }));
        return { ok: true };
      }
      try {
        const ciphertext = await PrivateVault.encryptText(
          JSON.stringify({ displayName: validation.normalized }),
          buildProfileAad(id.vaultId, id.deviceId),
        );
        const res = await updatePairProfile(
          id.vaultId,
          id.deviceId,
          ciphertext,
          validation.normalized,
        );
        const canonical = res.permanentName || validation.normalized;
        updateSnapshot((prev) => ({
          ...prev,
          myDisplayName: canonical,
          myPermanentNameLocked: true,
        }));
        await syncNow({ silent: true });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Display name could not be saved.';
        return { ok: false, error: msg };
      }
    },
    [syncNow, updateSnapshot],
  );

  const setChatWallpaper = useCallback(
    (wallpaperId: string, customUri?: string | null) => {
      updateSnapshot((prev) => ({
        ...prev,
        chatWallpaperId: wallpaperId,
        customWallpaperUri: customUri !== undefined ? customUri : prev.customWallpaperUri ?? null,
      }));
    },
    [updateSnapshot],
  );

  const setNotificationSound = useCallback(
    (soundId: string) => {
      updateSnapshot((prev) => ({ ...prev, notificationSoundId: soundId }));
    },
    [updateSnapshot],
  );

  const setEventSound = useCallback(
    (soundId: string) => {
      updateSnapshot((prev) => ({ ...prev, eventSoundId: soundId }));
    },
    [updateSnapshot],
  );

  const setSendConfirmationEnabled = useCallback(
    (enabled: boolean) => {
      updateSnapshot((prev) => ({ ...prev, sendConfirmationEnabled: enabled }));
    },
    [updateSnapshot],
  );

  const setPresenceVisible = useCallback(
    (visible: boolean) => {
      updateSnapshot((prev) => ({ ...prev, presenceVisible: visible }));
      const id = identityRef.current;
      if (id) {
        channelRef.current?.sendPresence(id.deviceId, visible);
        if (visible) {
          void pingPresence(id.vaultId, id.deviceId).catch(() => undefined);
        }
      }
    },
    [updateSnapshot],
  );

  const setReadReceiptsEnabled = useCallback(
    (enabled: boolean) => {
      updateSnapshot((prev) => ({ ...prev, readReceiptsEnabled: enabled }));
    },
    [updateSnapshot],
  );

  const setQuietHours = useCallback(
    (hours: { enabled: boolean; startHour: number; endHour: number }) => {
      updateSnapshot((prev) => ({ ...prev, quietHours: hours }));
    },
    [updateSnapshot],
  );

  const setMomentsHidden = useCallback(
    (hidden: boolean) => {
      updateSnapshot((prev) => ({ ...prev, momentsHidden: hidden }));
    },
    [updateSnapshot],
  );

  const savePersonalSticker = useCallback(
    (uri: string) => {
      const next = { id: Crypto.randomUUID(), uri, createdAt: new Date().toISOString() };
      updateSnapshot((prev) => ({
        ...prev,
        personalStickers: [next, ...(prev.personalStickers ?? [])].slice(0, 24),
      }));
    },
    [updateSnapshot],
  );

  const deletePersonalSticker = useCallback(
    (stickerId: string) => {
      updateSnapshot((prev) => ({
        ...prev,
        personalStickers: (prev.personalStickers ?? []).filter((s) => s.id !== stickerId),
      }));
    },
    [updateSnapshot],
  );

  const upsertSharedFeature = useCallback(
    async (
      recordType: SharedRecordType,
      id: string,
      payload: Record<string, unknown>,
      unlockAt?: string | null,
    ) => {
      const devId = identityRef.current;
      if (!devId || !isVaultSyncConfigured()) return;
      const aad = `arya-shared-rec:${devId.vaultId.toLowerCase()}:${recordType}:${id}`;
      const dekBase64 = await PrivateVault.generateRandomKeyBase64();
      const ct = await PrivateVault.encryptTextWithKey(JSON.stringify(payload), dekBase64, aad);
      const envelopes = await buildSignalEnvelopes(devId.vaultId, devId.deviceId, dekBase64, aad);
      const ciphertext = utf8ToBase64(
        JSON.stringify({
          v: 2,
          senderDeviceId: devId.deviceId,
          ct,
          envelopes,
        }),
      );
      await upsertSharedRecord(devId.vaultId, devId.deviceId, {
        recordType,
        id,
        ciphertext,
        unlockAt: unlockAt ?? null,
      });
      await syncNow({ silent: true });
    },
    [buildSignalEnvelopes, syncNow],
  );

  const registerCallSignalListener = useCallback((listener: () => void) => {
    callSignalListenersRef.current.add(listener);
    return () => {
      callSignalListenersRef.current.delete(listener);
    };
  }, []);

  const registerCallEndedListener = useCallback(
    (
      listener: (payload: { callId: string; senderId: string; reason?: string; timestamp?: number }) => void,
    ) => {
      callEndedListenersRef.current.add(listener);
      return () => {
        callEndedListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const broadcastInstantCallEnded = useCallback(
    (payload: { callId: string; reason?: string }) => {
      const devId = identityRef.current;
      if (!devId || !payload.callId) return;
      channelRef.current?.sendCallEnded({
        callId: payload.callId,
        senderId: devId.deviceId,
        reason: payload.reason ?? 'hangup',
        timestamp: Date.now(),
      });
    },
    [],
  );

  const registerSpaceTableListener = useCallback((listener: (table: string) => void) => {
    spaceTableListenersRef.current.add(listener);
    return () => {
      spaceTableListenersRef.current.delete(listener);
    };
  }, []);

  const registerListenSyncListener = useCallback(
    (listener: (payload: LiveListenSyncPayload) => void) => {
      listenSyncListenersRef.current.add(listener);
      return () => {
        listenSyncListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const broadcastListenSync = useCallback(
    async (payload: LiveListenSyncPayload, persist = true) => {
      const devId = identityRef.current;
      if (!devId || !isVaultSyncConfigured() || !unlocked) return;
      const broadcastAad = `arya-listen-sync:${devId.vaultId.toLowerCase()}`;
      const dek = await PrivateVault.generateRandomKeyBase64();
      const jsonStr = JSON.stringify(payload);
      const ctBroadcast = await PrivateVault.encryptTextWithKey(jsonStr, dek, broadcastAad);
      const envBroadcast = await buildSignalEnvelopes(devId.vaultId, devId.deviceId, dek, broadcastAad);
      const encodedBroadcast = utf8ToBase64(
        JSON.stringify({
          v: 2,
          senderDeviceId: devId.deviceId,
          ct: ctBroadcast,
          envelopes: envBroadcast,
        }),
      );
      channelRef.current?.sendListenSync(encodedBroadcast);

      if (persist) {
        if (!payload.active) {
          await deleteSharedRecord(devId.vaultId, devId.deviceId, 'listening_state', 'shared-session').catch(() => undefined);
          await deleteSharedRecord(devId.vaultId, devId.deviceId, 'listening_state', `listen-${payload.senderRole}`).catch(() => undefined);
        } else {
          const recId = 'shared-session';
          const recAad = `arya-shared-rec:${devId.vaultId.toLowerCase()}:listening_state:${recId}`;
          const ctRec = await PrivateVault.encryptTextWithKey(jsonStr, dek, recAad);
          const envRec = await buildSignalEnvelopes(devId.vaultId, devId.deviceId, dek, recAad);
          const encodedRec = utf8ToBase64(
            JSON.stringify({
              v: 2,
              senderDeviceId: devId.deviceId,
              ct: ctRec,
              envelopes: envRec,
            }),
          );
          await upsertSharedRecord(devId.vaultId, devId.deviceId, {
            recordType: 'listening_state',
            id: recId,
            ciphertext: encodedRec,
            unlockAt: null,
          });
        }
      }
    },
    [buildSignalEnvelopes, unlocked],
  );

  const registerCarromEventListener = useCallback(
    (listener: (payload: Record<string, unknown>) => void) => {
      carromEventListenersRef.current.add(listener);
      return () => {
        carromEventListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const broadcastCarromEvent = useCallback(
    async (payload: Record<string, unknown>) => {
      const devId = identityRef.current;
      if (!devId || !isVaultSyncConfigured() || !unlocked) return;
      const aad = `arya-carrom-sync:${devId.vaultId.toLowerCase()}`;
      const dek = await PrivateVault.generateRandomKeyBase64();
      const enriched = {
        ...payload,
        senderDeviceId: devId.deviceId,
        sentAtMs: Date.now(),
      };
      const ct = await PrivateVault.encryptTextWithKey(JSON.stringify(enriched), dek, aad);
      const envelopes = await buildSignalEnvelopes(devId.vaultId, devId.deviceId, dek, aad);
      const encoded = utf8ToBase64(
        JSON.stringify({
          v: 2,
          senderDeviceId: devId.deviceId,
          ct,
          envelopes,
        }),
      );
      channelRef.current?.sendCarromEvent(encoded);
    },
    [buildSignalEnvelopes, unlocked],
  );

  const registerBridgeSignalListener = useCallback(
    (listener: (payload: Record<string, unknown>) => void) => {
      bridgeSignalListenersRef.current.add(listener);
      return () => {
        bridgeSignalListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const broadcastBridgeSignal = useCallback(
    async (payload: Record<string, unknown>) => {
      const devId = identityRef.current;
      if (!devId || !isVaultSyncConfigured() || !unlocked) return;
      const aad = `arya-carrom-sync:${devId.vaultId.toLowerCase()}`;
      const dek = await PrivateVault.generateRandomKeyBase64();
      const enriched = {
        ...payload,
        __bridge: true,
        syncSchemaVersion: 1,
        senderDeviceId: devId.deviceId,
        sentAtMs: Date.now(),
      };
      const ct = await PrivateVault.encryptTextWithKey(JSON.stringify(enriched), dek, aad);
      const envelopes = await buildSignalEnvelopes(devId.vaultId, devId.deviceId, dek, aad);
      const encoded = utf8ToBase64(
        JSON.stringify({
          v: 2,
          senderDeviceId: devId.deviceId,
          ct,
          envelopes,
        }),
      );
      channelRef.current?.sendCarromEvent(encoded);
    },
    [buildSignalEnvelopes, unlocked],
  );

  const getTrustedNowMs = useCallback(() => Date.now() + serverTimeOffsetMsRef.current, []);

  const sendPartnerPulse = useCallback(
    (kind: 'heartbeat' | 'hug' | 'date_night', note?: string) => {
      const devId = identityRef.current;
      if (!devId || !unlocked) return;
      channelRef.current?.sendHeartbeat({
        senderId: devId.deviceId,
        kind,
        timestamp: Date.now(),
        note,
      });
    },
    [unlocked],
  );

  const registerPartnerPulseListener = useCallback(
    (listener: (payload: PartnerPulsePayload) => void) => {
      partnerPulseListenersRef.current.add(listener);
      return () => {
        partnerPulseListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const registerCanvasStrokeListener = useCallback(
    (listener: (payload: Record<string, unknown>) => void) => {
      canvasStrokeListenersRef.current.add(listener);
      return () => {
        canvasStrokeListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const broadcastCanvasStroke = useCallback(
    async (payload: Record<string, unknown>) => {
      const devId = identityRef.current;
      if (!devId || !isVaultSyncConfigured() || !unlocked) return;
      const aad = `arya-canvas-sync:${devId.vaultId.toLowerCase()}`;
      const dek = await PrivateVault.generateRandomKeyBase64();
      const enriched = {
        ...payload,
        senderDeviceId: devId.deviceId,
        sentAtMs: Date.now(),
      };
      const ct = await PrivateVault.encryptTextWithKey(JSON.stringify(enriched), dek, aad);
      const envelopes = await buildSignalEnvelopes(devId.vaultId, devId.deviceId, dek, aad);
      const encoded = utf8ToBase64(
        JSON.stringify({
          v: 2,
          senderDeviceId: devId.deviceId,
          ct,
          envelopes,
        }),
      );
      channelRef.current?.sendCanvasStroke(encoded);
    },
    [buildSignalEnvelopes, unlocked],
  );

  const sendPartnerFeatureNotification = useCallback(
    async (
      eventId: string,
      eventKind: 'surprise_unlocked' | 'heartbeat_hug' | 'date_night',
      route: string,
    ) => {
      const devId = identityRef.current;
      if (!devId || !isVaultSyncConfigured() || !unlocked) return;
      await notifyPartnerEvent(devId.vaultId, devId.deviceId, eventId, eventKind, route).catch(
        () => undefined,
      );
    },
    [unlocked],
  );

  const deleteSharedFeature = useCallback(
    async (recordType: SharedRecordType, id: string) => {
      const devId = identityRef.current;
      if (!devId || !isVaultSyncConfigured()) return;
      await deleteSharedRecord(devId.vaultId, devId.deviceId, recordType, id);
      await syncNow({ silent: true });
    },
    [syncNow],
  );

  const uploadEncryptedAttachmentFile = useCallback(
    async (params: {
      localUri: string;
      fileName: string;
      mimeType: string;
      isImage?: boolean;
    }): Promise<ChatAttachmentMeta> => {
      const devId = identityRef.current;
      if (!devId || !unlocked || !isVaultSyncConfigured()) {
        throw new Error('Unlock your private vault and link both phones first.');
      }
      return encryptAndUploadSingleDiaryAttachment(
        devId.vaultId,
        devId.deviceId,
        params.localUri,
        params.fileName,
        params.mimeType,
        params.isImage ?? true,
      );
    },
    [unlocked],
  );

  const downloadEncryptedAttachmentFile = useCallback(
    async (attachment: ChatAttachmentMeta): Promise<string> => {
      const devId = identityRef.current;
      if (!devId || !unlocked || !isVaultSyncConfigured()) {
        throw new Error('Unlock your private vault and sync first.');
      }
      return decryptAndCacheVaultAttachment(devId.vaultId, devId.deviceId, attachment);
    },
    [unlocked],
  );

  const refreshCallHistory = useCallback(async () => {
    const devId = identityRef.current;
    if (!devId || !isVaultSyncConfigured()) return;
    try {
      const res = await fetchCallHistory(devId.vaultId, devId.deviceId);
      setCallHistory(res.calls);
      setCallStats(res.stats);
    } catch {
      // Ignore refresh failure when offline
    }
  }, []);

  const importChatBackupMessages = useCallback(
    async (restored: LocalChatMessage[]): Promise<number> => {
      const valid = restored.filter(
        (m) =>
          m &&
          typeof m.id === 'string' &&
          typeof m.clientCreatedAt === 'string' &&
          typeof m.senderDeviceId === 'string',
      );
      if (valid.length === 0) return 0;
      let addedCount = 0;
      updateSnapshot((prev) => {
        const beforeIds = new Set(prev.chatMessages.map((m) => m.id));
        const merged = mergeChatMessages(
          prev.chatMessages,
          valid,
          identityRef.current?.deviceId ?? null,
        );
        addedCount = merged.filter((m) => !beforeIds.has(m.id)).length;
        return { ...prev, chatMessages: merged };
      });
      return addedCount;
    },
    [updateSnapshot],
  );

  const setPrivacyHideHomePreview = useCallback(
    (hidden: boolean) => {
      updateSnapshot((prev) => ({ ...prev, hideHomePreview: hidden }));
    },
    [updateSnapshot],
  );

  const getSafetyNumberForDevice = useCallback(
    async (remoteDeviceId: string): Promise<SignalSafetyNumber | null> => {
      const author = authorsRef.current[remoteDeviceId];
      if (!author?.signalIdentityKey) return null;
      return PrivateVault.getSignalSafetyNumber(remoteDeviceId, author.signalIdentityKey);
    },
    [],
  );

  const verifySafetyNumberQrForDevice = useCallback(
    async (remoteDeviceId: string, scannedBase64: string): Promise<boolean> => {
      const author = authorsRef.current[remoteDeviceId];
      if (!author?.signalIdentityKey) return false;
      const ok = await PrivateVault.verifySignalSafetyNumberQr(
        remoteDeviceId,
        author.signalIdentityKey,
        scannedBase64,
      );
      if (ok) {
        const sn = await PrivateVault.getSignalSafetyNumber(
          remoteDeviceId,
          author.signalIdentityKey,
        );
        updateSnapshot((prev) => ({
          ...prev,
          verifiedSafetyNumbers: {
            ...prev.verifiedSafetyNumbers,
            [remoteDeviceId]: sn.displayNumber,
          },
        }));
      }
      return ok;
    },
    [updateSnapshot],
  );

  const markSafetyNumberVerified = useCallback(
    (remoteDeviceId: string, fingerprintDisplay: string) => {
      updateSnapshot((prev) => ({
        ...prev,
        verifiedSafetyNumbers: {
          ...prev.verifiedSafetyNumbers,
          [remoteDeviceId]: fingerprintDisplay,
        },
      }));
    },
    [updateSnapshot],
  );

  const trustChangedDeviceIdentity = useCallback(
    async (remoteDeviceId: string): Promise<boolean> => {
      const author = authorsRef.current[remoteDeviceId];
      if (!author?.signalIdentityKey) return false;
      const accepted = await PrivateVault.trustChangedSignalIdentity(
        remoteDeviceId,
        author.signalIdentityKey,
      );
      if (accepted) {
        updateSnapshot((prev) => {
          const nextVerified = { ...prev.verifiedSafetyNumbers };
          delete nextVerified[remoteDeviceId];
          return { ...prev, verifiedSafetyNumbers: nextVerified };
        });
        await syncNow({ silent: false });
      }
      return accepted;
    },
    [syncNow, updateSnapshot],
  );

  const rotateSignalPreKeys = useCallback(async (): Promise<boolean> => {
    const id = identityRef.current;
    if (!unlocked || !id || !isVaultSyncConfigured()) return false;
    try {
      const sigReg = await PrivateVault.ensureSignalIdentity(25, true);
      await registerSignalDeviceKeys(id.vaultId, id.deviceId, {
        registrationId: sigReg.registrationId,
        identityKey: sigReg.identityKey,
        identityFingerprint: sigReg.identityFingerprint,
        signedPreKeyId: sigReg.signedPreKeyId,
        signedPreKeyPublic: sigReg.signedPreKeyPublic,
        signedPreKeySignature: sigReg.signedPreKeySignature,
        kyberPreKeyId: sigReg.kyberPreKeyId,
        kyberPreKeyPublic: sigReg.kyberPreKeyPublic,
        kyberPreKeySignature: sigReg.kyberPreKeySignature,
        oneTimePreKeys: sigReg.oneTimePreKeys,
      });
      await syncNow({ silent: true });
      return true;
    } catch {
      return false;
    }
  }, [syncNow, unlocked]);

  const wrapSignalPayloadForDevices = useCallback(
    async (
      plaintextBase64: string,
      associatedData: string,
      onlyRole?: PairRole,
      options?: { onlyDeviceIds?: string[]; tolerateMissingPartner?: boolean },
    ) => {
      const id = identityRef.current;
      if (!unlocked || !id) {
        throw new Error('Private Vault is locked.');
      }
      return buildSignalEnvelopes(id.vaultId, id.deviceId, plaintextBase64, associatedData, {
        ...(onlyRole ? { onlyRoles: [onlyRole] } : {}),
        ...(options?.onlyDeviceIds ? { onlyDeviceIds: options.onlyDeviceIds } : {}),
        ...(options?.tolerateMissingPartner ? { tolerateMissingPartner: true } : {}),
      });
    },
    [buildSignalEnvelopes, unlocked],
  );

  const clearLocalSpaceCache = useCallback(async () => {
    const id = identityRef.current;
    if (!id) return;
    await clearPrivateSpaceSnapshot(id.vaultId);
    await PrivateVault.wipePrivateMessengerMedia().catch(() => undefined);
    if (FileSystem.documentDirectory) {
      await FileSystem.deleteAsync(getPendingAttachmentDir(), { idempotent: true }).catch(() => undefined);
    }
    const fresh: PrivateSpaceLocalSnapshot = {
      ...createEmptyPrivateSpaceSnapshot(),
      hideHomePreview: snapshotRef.current.hideHomePreview,
      myDisplayName: snapshotRef.current.myDisplayName,
      notificationPrivacyMode: snapshotRef.current.notificationPrivacyMode,
    };
    snapshotRef.current = fresh;
    setSnapshot(fresh);
    void syncNow({ silent: true });
  }, [syncNow]);

  const effectiveAuthorsByDeviceId = useMemo(() => {
    const now = Date.now();
    const merged: Record<string, PairAuthorInfo> = {};
    for (const [idKey, author] of Object.entries(authorsByDeviceId)) {
      const live =
        livePresenceByDeviceId[idKey.toLowerCase()] ?? livePresenceByDeviceId[idKey];
      const dbMs = author.signalLastSeenAt ? Date.parse(author.signalLastSeenAt) : NaN;
      const liveMs = live ? Date.parse(live.iso) : NaN;
      const newestIso =
        live && Number.isFinite(liveMs) && (!Number.isFinite(dbMs) || liveMs >= dbMs)
          ? live.iso
          : author.signalLastSeenAt ?? live?.iso ?? null;
      const isLiveOnline = Boolean(live && live.online && now - live.atMs <= 75_000);
      const isDbFresh = Boolean(Number.isFinite(dbMs) && now - dbMs <= 75_000);
      const explicitlyOffline = Boolean(
        live && !live.online && (!Number.isFinite(dbMs) || liveMs >= dbMs),
      );
      merged[idKey] = {
        ...author,
        signalLastSeenAt: newestIso,
        liveLastSeenAt: live?.iso ?? null,
        isOnline: explicitlyOffline ? false : isLiveOnline || isDbFresh,
      };
    }
    authorsRef.current = merged;
    return merged;
  }, [authorsByDeviceId, livePresenceByDeviceId]);

  const getAuthorInfo = useCallback(
    (deviceId: string, role: PairRole) =>
      resolveAuthorAttribution(deviceId, role, effectiveAuthorsByDeviceId, identity?.deviceId ?? null),
    [effectiveAuthorsByDeviceId, identity?.deviceId],
  );

  const visibleDiaryEntries = useMemo(
    () => filterAndGroupDiaryEntries(snapshot.diaryEntries, {}),
    [snapshot.diaryEntries],
  );

  const changedIdentityDevices = useMemo(
    () => Object.values(effectiveAuthorsByDeviceId).filter((a) => Boolean(a.identityChanged)),
    [effectiveAuthorsByDeviceId],
  );

  const unreadChatCount = useMemo(
    () =>
      computeUnreadChatCount(
        snapshot.chatMessages,
        identity?.deviceId ?? null,
        identity?.role === 'primary' || identity?.role === 'paired' ? identity.role : null,
      ),
    [identity?.deviceId, identity?.role, snapshot.chatMessages],
  );

  const connectionLabel = useMemo(() => {
    if (connectionState === 'revoked') return 'Access revoked';
    if (connectionState === 'syncing') return 'Syncing Signal E2EE…';
    if (connectionState === 'synced') {
      const hasPartnerSignal = Object.values(effectiveAuthorsByDeviceId).some(
        (a) => a.deviceId !== identity?.deviceId && Boolean(a.signalIdentityKey),
      );
      return hasPartnerSignal ? 'Signal PQXDH E2EE Active' : 'Signal E2EE · Ready to Pair';
    }
    if (connectionState === 'offline') return 'Offline · Queued Safely';
    return 'Local E2EE Vault';
  }, [connectionState, effectiveAuthorsByDeviceId, identity?.deviceId]);

  const value = useMemo<PrivateSpaceContextValue>(
    () => ({
      isLoaded,
      identity,
      connectionState,
      connectionLabel,
      signalReady,
      changedIdentityDevices,
      diaryEntries: visibleDiaryEntries,
      diaryDraft: snapshot.diaryDraft,
      chatMessages: snapshot.chatMessages,
      hasMoreOlderChat,
      unreadChatCount,
      partnerTyping,
      chatDraft: snapshot.chatDraft,
      chatDraftAttachments: snapshot.chatDraftAttachments,
      conversationMuted: snapshot.conversationMuted,
      conversationPinned: snapshot.conversationPinned,
      conversationArchived: snapshot.conversationArchived,
      notificationPrivacyMode: snapshot.notificationPrivacyMode,
      authorsByDeviceId: effectiveAuthorsByDeviceId,
      myDisplayName: snapshot.myDisplayName,
      myPermanentNameLocked: Boolean(snapshot.myPermanentNameLocked),
      pairIdentity,
      privacyHideHomePreview: snapshot.hideHomePreview,
      verifiedSafetyNumbers: snapshot.verifiedSafetyNumbers,
      savedMessageIds: snapshot.savedMessageIds ?? [],
      chatWallpaperId: snapshot.chatWallpaperId ?? 'midnight-velvet',
      customWallpaperUri: snapshot.customWallpaperUri ?? null,
      notificationSoundId: snapshot.notificationSoundId ?? 'chime-soft',
      eventSoundId: snapshot.eventSoundId ?? DEFAULT_EVENT_SOUND_ID,
      sendConfirmationEnabled: Boolean(snapshot.sendConfirmationEnabled),
      presenceVisible: snapshot.presenceVisible ?? true,
      readReceiptsEnabled: snapshot.readReceiptsEnabled ?? true,
      quietHours: snapshot.quietHours ?? { enabled: false, startHour: 23, endHour: 7 },
      momentsHidden: Boolean(snapshot.momentsHidden),
      personalStickers: snapshot.personalStickers ?? [],
      callHistory,
      callStats,
      sharedRecords,
      syncNow,
      refreshCallHistory,
      saveDiaryEntry,
      updateDiaryVisibility,
      addDiaryPartnerAddition,
      addDiaryComment,
      restoreDiaryVersion,
      deleteDiaryEntry,
      resolveDiaryConflictKeepBoth,
      setDiaryDraft,
      toggleDiaryBookmark,
      markDiaryOpened,
      sendChatMessage,
      sendAttachmentMessage,
      downloadAttachmentMedia,
      downloadDiaryMediaAttachment,
      editChatMessage,
      pinChatMessage,
      toggleSavedMessage,
      deleteChatMessageForSelf,
      sendReaction,
      retryChatMessage,
      deleteChatMessage,
      loadEarlierChat,
      markMessengerActive,
      notifyTyping,
      setChatDraft,
      setChatDraftAttachments,
      setConversationPrefs,
      setNotificationPrivacyMode,
      setMyDisplayName,
      setPrivacyHideHomePreview,
      setChatWallpaper,
      setNotificationSound,
      setEventSound,
      setSendConfirmationEnabled,
      setPresenceVisible,
      setReadReceiptsEnabled,
      setQuietHours,
      setMomentsHidden,
      savePersonalSticker,
      deletePersonalSticker,
      upsertSharedFeature,
      deleteSharedFeature,
      uploadEncryptedAttachmentFile,
      downloadEncryptedAttachmentFile,
      importChatBackupMessages,
      clearLocalSpaceCache,
      getAuthorInfo,
      getSafetyNumberForDevice,
      verifySafetyNumberQrForDevice,
      markSafetyNumberVerified,
      trustChangedDeviceIdentity,
      rotateSignalPreKeys,
      wrapSignalPayloadForDevices,
      registerCallSignalListener,
      registerCallEndedListener,
      broadcastInstantCallEnded,
      registerSpaceTableListener,
      livePresenceByDeviceId,
      registerListenSyncListener,
      broadcastListenSync,
      registerCarromEventListener,
      broadcastCarromEvent,
      peerSyncSchemaVersion,
      registerBridgeSignalListener,
      broadcastBridgeSignal,
      getTrustedNowMs,
      sendPartnerPulse,
      registerPartnerPulseListener,
      broadcastCanvasStroke,
      registerCanvasStrokeListener,
      sendPartnerFeatureNotification,
    }),
    [
      addDiaryComment,
      addDiaryPartnerAddition,
      broadcastCanvasStroke,
      broadcastCarromEvent,
      broadcastBridgeSignal,
      peerSyncSchemaVersion,
      broadcastInstantCallEnded,
      broadcastListenSync,
      getTrustedNowMs,
      registerCanvasStrokeListener,
      registerPartnerPulseListener,
      sendPartnerFeatureNotification,
      sendPartnerPulse,
      callHistory,
      callStats,
      changedIdentityDevices,
      clearLocalSpaceCache,
      connectionLabel,
      connectionState,
      deleteChatMessage,
      deleteChatMessageForSelf,
      deleteDiaryEntry,
      deletePersonalSticker,
      deleteSharedFeature,
      downloadAttachmentMedia,
      downloadDiaryMediaAttachment,
      downloadEncryptedAttachmentFile,
      editChatMessage,
      effectiveAuthorsByDeviceId,
      getAuthorInfo,
      getSafetyNumberForDevice,
      hasMoreOlderChat,
      identity,
      importChatBackupMessages,
      isLoaded,
      loadEarlierChat,
      markDiaryOpened,
      markMessengerActive,
      markSafetyNumberVerified,
      notifyTyping,
      pairIdentity,
      partnerTyping,
      pinChatMessage,
      refreshCallHistory,
      registerCallEndedListener,
      registerCallSignalListener,
      registerSpaceTableListener,
      livePresenceByDeviceId,
      registerCarromEventListener,
      registerBridgeSignalListener,
      registerListenSyncListener,
      resolveDiaryConflictKeepBoth,
      restoreDiaryVersion,
      retryChatMessage,
      rotateSignalPreKeys,
      saveDiaryEntry,
      savePersonalSticker,
      sendAttachmentMessage,
      sendChatMessage,
      sendReaction,
      setChatDraft,
      setChatDraftAttachments,
      setChatWallpaper,
      setConversationPrefs,
      setDiaryDraft,
      setMomentsHidden,
      setMyDisplayName,
      setNotificationPrivacyMode,
      setNotificationSound,
      setEventSound,
      setPresenceVisible,
      setPrivacyHideHomePreview,
      setQuietHours,
      setReadReceiptsEnabled,
      setSendConfirmationEnabled,
      sharedRecords,
      signalReady,
      snapshot.chatDraft,
      snapshot.chatDraftAttachments,
      snapshot.chatMessages,
      snapshot.chatWallpaperId,
      snapshot.conversationArchived,
      snapshot.conversationMuted,
      snapshot.conversationPinned,
      snapshot.customWallpaperUri,
      snapshot.diaryDraft,
      snapshot.hideHomePreview,
      snapshot.momentsHidden,
      snapshot.myDisplayName,
      snapshot.myPermanentNameLocked,
      snapshot.notificationPrivacyMode,
      snapshot.notificationSoundId,
      snapshot.eventSoundId,
      snapshot.personalStickers,
      snapshot.presenceVisible,
      snapshot.quietHours,
      snapshot.readReceiptsEnabled,
      snapshot.savedMessageIds,
      snapshot.sendConfirmationEnabled,
      snapshot.verifiedSafetyNumbers,
      syncNow,
      toggleDiaryBookmark,
      toggleSavedMessage,
      trustChangedDeviceIdentity,
      unreadChatCount,
      updateDiaryVisibility,
      uploadEncryptedAttachmentFile,
      upsertSharedFeature,
      verifySafetyNumberQrForDevice,
      visibleDiaryEntries,
      wrapSignalPayloadForDevices,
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

export function useOptionalPrivateSpace(): PrivateSpaceContextValue | null {
  return useContext(PrivateSpaceContext) ?? null;
}