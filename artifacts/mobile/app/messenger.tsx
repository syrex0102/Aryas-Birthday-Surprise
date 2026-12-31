import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';
import { VideoView, useVideoPlayer } from 'expo-video';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { MessengerBubble } from '@/components/messenger/MessengerBubble';
import { MessengerInboxView } from '@/components/messenger/MessengerInboxView';
import { ReactionPopupModal, type PopupMenuAction } from '@/components/messenger/ReactionPopupModal';
import { usePartnerAvatar } from '@/services/profile/profileAvatarSync';
import { MessengerSecurityModal } from '@/components/messenger/MessengerSecurityModal';
import { CallStatsBar } from '@/components/messenger/CallStatsBar';
import { CallHistoryModal } from '@/components/messenger/CallHistoryModal';
import { OurLittleWorldModal } from '@/components/messenger/OurLittleWorldModal';
import { MemoryCinemaModal, type CinemaSlideItem } from '@/components/messenger/MemoryCinemaModal';
import { MessengerExtraPanelModal } from '@/components/messenger/MessengerExtraPanelModal';
import {
  MessengerComposerExtrasModal,
  type StagedAttachmentDraft,
} from '@/components/messenger/MessengerComposerExtrasModal';
import { ChatWallpaperPattern } from '@/components/messenger/ChatWallpaperPattern';
import {
  CHAT_WALLPAPERS,
  filterMessagesLocally,
  getChatTheme,
  HONEST_TRANSLATION_NOTE,
  type ChatFilterKind,
} from '@/components/messenger/MessengerHelpers';
import { beginForegroundAudio } from '@/context/AudioCoordinator';
import { useCallManager } from '@/services/calls/CallManagerContext';
import { useSanctuaryPrefs } from '@/services/privacy/SanctuaryVaultAndPrefs';
import {
  computeUnreadChatCountForPartner,
  filterChatMessagesForPartner,
  resolveChatPartnerDeviceId,
  type LocalChatMessage,
  type PairAuthorInfo,
} from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const QUICK_EMOJIS = ['❤️', '🥰', '✨', '🌙', '🫂', '😘', '🥺', '💫', '🌸', '💖'] as const;
const FILTER_PILLS: readonly ChatFilterKind[] = ['all', 'media', 'voice', 'files', 'links', 'pinned', 'saved'];

function PreviewVideoSurface({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    beginForegroundAudio(() => {
      try {
        p.pause();
      } catch {
        // Ignore pause error on cleanup
      }
    });
    p.play();
  });
  return <VideoView player={player} style={{ width: '100%', height: '72%' }} nativeControls />;
}

type ChatRowItem =
  | { type: 'day'; key: string; label: string }
  | { type: 'unread-divider'; key: string; count: number }
  | { type: 'message'; key: string; message: LocalChatMessage; showSenderHeader: boolean };

function formatDayLabel(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dt.toDateString() === today.toDateString()) return 'Today';
  if (dt.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function isPartnerOnline(lastSeenIso?: string | null, liveOnline?: boolean): boolean {
  if (liveOnline) return true;
  if (!lastSeenIso) return false;
  const ts = Date.parse(lastSeenIso);
  return Number.isFinite(ts) && Date.now() - ts <= 75_000;
}

function formatLastSeen(lastSeenIso?: string | null, liveOnline?: boolean): string | null {
  if (liveOnline) return 'Active now';
  if (!lastSeenIso) return null;
  const dt = new Date(lastSeenIso);
  if (Number.isNaN(dt.getTime())) return null;
  if (Date.now() - dt.getTime() <= 75_000) return 'Active now';
  return `Last active ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function MessengerWorkspace() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { openDeviceManagement, runWithSystemPermissionPrompt } = usePrivateAccess();
  const {
    isLoaded,
    identity,
    connectionState,
    connectionLabel,
    signalReady,
    changedIdentityDevices,
    chatMessages,
    hasMoreOlderChat,
    unreadChatCount,
    partnerTyping,
    chatDraft,
    chatDraftAttachments,
    conversationMuted,
    conversationPinned,
    conversationArchived,
    notificationPrivacyMode,
    authorsByDeviceId,
    myDisplayName,
    myPermanentNameLocked,
    pairIdentity,
    privacyHideHomePreview,
    verifiedSafetyNumbers,
    savedMessageIds,
    chatWallpaperId,
    customWallpaperUri,
    notificationSoundId,
    eventSoundId,
    sendConfirmationEnabled,
    presenceVisible,
    readReceiptsEnabled,
    quietHours,
    momentsHidden,
    personalStickers,
    callHistory,
    callStats,
    sharedRecords,
    syncNow,
    sendChatMessage,
    sendAttachmentMessage,
    sendPartnerPulse,
    sendPartnerFeatureNotification,
    downloadAttachmentMedia,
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
    importChatBackupMessages,
    clearLocalSpaceCache,
    getAuthorInfo,
    getSafetyNumberForDevice,
    verifySafetyNumberQrForDevice,
    markSafetyNumberVerified,
    trustChangedDeviceIdentity,
    rotateSignalPreKeys,
  } = usePrivateSpace();

  const { callState, startCall, dismissRejoinCandidate, testIceReachability } = useCallManager();
  const partnerAvatarUri = usePartnerAvatar();
  const sanctuaryPrefs = useSanctuaryPrefs();
  const [callHistoryOpen, setCallHistoryOpen] = useState(false);

  const handleLaunchCall = useCallback(
    async (callType: 'voice' | 'video') => {
      const res = await startCall(callType);
      if (!res.ok && res.error) {
        Alert.alert(
          callType === 'video' ? 'Video Call Unavailable' : 'Voice Call Unavailable',
          res.error,
        );
      }
    },
    [startCall],
  );

  const [viewMode, setViewMode] = useState<'inbox' | 'conversation'>('inbox');
  const [activeChatDeviceId, setActiveChatDeviceId] = useState<string | null>(null);
  const [composerText, setComposerText] = useState(chatDraft);
  const [stagedAttachments, setStagedAttachments] = useState<StagedAttachmentDraft[]>(chatDraftAttachments);
  const [replyTarget, setReplyTarget] = useState<{ id: string; excerpt: string } | null>(null);
  const [editingTarget, setEditingTarget] = useState<{ id: string; original: string } | null>(null);
  const [actionMessage, setActionMessage] = useState<LocalChatMessage | null>(null);
  const [dictating, setDictating] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [worldModalOpen, setWorldModalOpen] = useState(false);
  const [cinemaModalOpen, setCinemaModalOpen] = useState(false);
  const [extraPanelOpen, setExtraPanelOpen] = useState(false);
  const [extraPanelInitialTab, setExtraPanelInitialTab] = useState<'gallery' | 'saved' | 'timeline' | 'customize' | 'backup'>('gallery');
  const [emojiStripOpen, setEmojiStripOpen] = useState(false);
  const [effectStripOpen, setEffectStripOpen] = useState(false);
  const [selectedEffect, setSelectedEffect] = useState<
    import('@/services/sync/privateSpaceModel').ChatMessageEffectId | null
  >(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [searchFilterKind, setSearchFilterKind] = useState<ChatFilterKind>('all');
  const [sendingAttachment, setSendingAttachment] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<{ uri: string; caption: string; isVideo?: boolean } | null>(null);
  const [unreadBannerAnchorId, setUnreadBannerAnchorId] = useState<string | null>(null);
  const [unreadSnapshotCount, setUnreadSnapshotCount] = useState(0);
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);
  const [showJumpBottom, setShowJumpBottom] = useState(false);
  const [newArrivedWhileScrolledUp, setNewArrivedWhileScrolledUp] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [, setPresenceTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setPresenceTick((t) => (t + 1) % 10000), 15_000);
    return () => clearInterval(id);
  }, []);

  const flatListRef = useRef<FlatList<ChatRowItem>>(null);
  const isNearBottomRef = useRef(true);
  const showJumpBottomRef = useRef(false);
  const sendingLockRef = useRef(false);
  const prevVisibleCountRef = useRef(0);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync draft into local state on initial load without overwriting active edits
  useEffect(() => {
    if (isLoaded && !editingTarget && composerText === '' && chatDraft) {
      setComposerText(chatDraft);
    }
    if (isLoaded && stagedAttachments.length === 0 && chatDraftAttachments.length > 0) {
      setStagedAttachments(chatDraftAttachments);
    }
  }, [chatDraft, chatDraftAttachments, composerText, editingTarget, isLoaded, stagedAttachments.length]);

  useEffect(() => {
    if (!dictating) return;
    const unsub = AaruAudioSystem.subscribeSpeechDictation({
      onResult: (text, isFinal) => {
        if (isFinal && text.trim()) {
          setComposerText((prev) => {
            const combined = `${prev}${prev.trim() ? ' ' : ''}${text.trim()}`;
            if (!editingTarget) setChatDraft(combined);
            return combined;
          });
          setDictating(false);
        }
      },
      onError: (msg) => {
        setDictating(false);
        Alert.alert('Offline Dictation', msg);
      },
      onEnd: () => setDictating(false),
    });
    return () => unsub();
  }, [dictating, editingTarget, setChatDraft]);

  const handleToggleDictation = useCallback(async () => {
    if (dictating) {
      await AaruAudioSystem.stopVoiceDictation();
      setDictating(false);
      return;
    }
    const granted = await runWithSystemPermissionPrompt(() =>
      requestWithPremiumPrompt(
        'microphone',
        async () => (await getRecordingPermissionsAsync()).granted,
        async () => (await requestRecordingPermissionsAsync()).granted,
      ),
    );
    if (!granted) {
      Alert.alert('Microphone Permission', 'Allow microphone access to dictate messages.');
      return;
    }
    setDictating(true);
    const res = await AaruAudioSystem.startVoiceDictation('en-IN');
    if (!res.started) {
      setDictating(false);
      Alert.alert('Offline Dictation', res.error || 'Android speech recognition is unavailable.');
    }
  }, [dictating, runWithSystemPermissionPrompt]);

  const handleOfflineTranslate = useCallback(
    async (text: string, src: 'en' | 'hi' | 'mr', dst: 'en' | 'hi' | 'mr') => {
      if (translating) return;
      setTranslating(true);
      try {
        const res = await AaruAudioSystem.translateOnDevice(text, src, dst, true);
        if (res.ok && res.translatedText) {
          Alert.alert(
            `On-Device Translation (${src.toUpperCase()} → ${dst.toUpperCase()})`,
            `${res.translatedText}\n\nProcessed 100% locally via ML Kit (zero network upload).`,
            [
              {
                text: 'Copy',
                onPress: () => void Clipboard.setStringAsync(res.translatedText!),
              },
              { text: 'Done', style: 'cancel' },
            ],
          );
        } else {
          Alert.alert(
            'On-Device Translation',
            res.error || 'Connect briefly once to cache the free offline ML Kit pack (~30 MB).',
          );
        }
      } finally {
        setTranslating(false);
      }
    },
    [translating],
  );

  useFocusEffect(
    useCallback(() => {
      const activeInThread = viewMode === 'conversation';
      markMessengerActive(activeInThread);
      return () => {
        markMessengerActive(false);
      };
    }, [markMessengerActive, viewMode]),
  );

  // Strictly show ONLY verified, active paired devices (exclude self, pending, or revoked).
  const remoteAuthors = useMemo(
    () =>
      Object.values(authorsByDeviceId)
        .filter(
          (a) =>
            (a.role === 'primary' || a.role === 'paired') &&
            a.deviceId.toLowerCase() !== (identity?.deviceId ?? '').toLowerCase(),
        )
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === 'primary' ? -1 : 1;
          return a.fingerprint.localeCompare(b.fingerprint);
        }),
    [authorsByDeviceId, identity?.deviceId],
  );

  const legacyPartnerDeviceId = useMemo(() => {
    if (identity?.role === 'paired') {
      return (remoteAuthors.find((a) => a.role === 'primary') ?? remoteAuthors[0])?.deviceId ?? null;
    }
    return remoteAuthors[0]?.deviceId ?? null;
  }, [identity?.role, remoteAuthors]);

  const partnerAuthor = useMemo(() => {
    if (activeChatDeviceId) {
      const hit = remoteAuthors.find(
        (a) => a.deviceId.toLowerCase() === activeChatDeviceId.toLowerCase(),
      );
      if (hit) return hit;
    }
    return (
      remoteAuthors.find((a) => a.deviceId === legacyPartnerDeviceId) ?? remoteAuthors[0] ?? null
    );
  }, [activeChatDeviceId, legacyPartnerDeviceId, remoteAuthors]);

  const formatOrdinalDevice = useCallback((num: number) => {
    if (num === 2) return '2nd Device';
    if (num === 3) return '3rd Device';
    if (num === 4) return '4th Device';
    if (num === 5) return '5th Device';
    return `${num}th Device`;
  }, []);

  const deviceSlotMetaFor = useCallback(
    (author: PairAuthorInfo): { slotIndex: number; slotLabel: string } => {
      if (author.role === 'primary') {
        return { slotIndex: 0, slotLabel: 'Primary' };
      }
      const pairedOthers = remoteAuthors.filter((a) => a.role === 'paired');
      const idx = pairedOthers.findIndex((a) => a.deviceId === author.deviceId);
      const pairedPos = idx >= 0 ? idx + 1 : 1;
      if (identity?.role === 'primary') {
        // Primary sees paired devices as 1st (Arya), 2nd Device, 3rd Device, 4th Device...
        return {
          slotIndex: pairedPos,
          slotLabel: pairedPos === 1 ? 'Paired #1' : formatOrdinalDevice(pairedPos),
        };
      }
      // Paired phone sees other paired phones numbered clearly alongside Primary.
      return {
        slotIndex: pairedPos + 1,
        slotLabel: formatOrdinalDevice(pairedPos + 1),
      };
    },
    [formatOrdinalDevice, identity?.role, remoteAuthors],
  );

  const partnerNameFor = useCallback(
    (author: PairAuthorInfo | null | undefined) => {
      if (!author) return 'Arya & Anup Sanctuary';
      if (author.role === 'primary') return 'Anup';
      const pairedOthers = remoteAuthors.filter((a) => a.role === 'paired');
      const slot = deviceSlotMetaFor(author);
      const base = author.displayName?.trim() || null;
      if (!base) {
        if (slot.slotIndex === 1 && pairIdentity?.pairedPermanentName?.trim()) {
          return pairIdentity.pairedPermanentName.trim();
        }
        return pairedOthers.length <= 1 ? 'Paired Partner' : slot.slotLabel;
      }
      const sameNameCount = pairedOthers.filter(
        (a) => a.displayName?.trim().toLowerCase() === base.toLowerCase(),
      ).length;
      return sameNameCount > 1 ? `${base} (${slot.slotLabel})` : base;
    },
    [deviceSlotMetaFor, pairIdentity?.pairedPermanentName, remoteAuthors],
  );

  const partnerTitle = partnerNameFor(partnerAuthor);
  const canCallActivePartner = Boolean(
    partnerAuthor && partnerAuthor.deviceId === legacyPartnerDeviceId,
  );

  const conversationMessages = useMemo(
    () =>
      filterChatMessagesForPartner(
        chatMessages,
        identity?.deviceId ?? null,
        partnerAuthor?.deviceId ?? null,
        legacyPartnerDeviceId,
      ),
    [chatMessages, identity?.deviceId, legacyPartnerDeviceId, partnerAuthor?.deviceId],
  );

  const activeChatTargetId = partnerAuthor?.deviceId ?? legacyPartnerDeviceId ?? null;

  const inboxConversations = useMemo(() => {
    const myId = identity?.deviceId ?? null;
    return remoteAuthors
      .map((author) => {
        const messages = filterChatMessagesForPartner(
          chatMessages,
          myId,
          author.deviceId,
          legacyPartnerDeviceId,
        );
        let latest: LocalChatMessage | null = null;
        for (let i = messages.length - 1; i >= 0; i -= 1) {
          const candidate = messages[i];
          if (!candidate.deletedAt && candidate.messageKind !== 'system') {
            latest = candidate;
            break;
          }
        }
        const slot = deviceSlotMetaFor(author);
        return {
          deviceId: author.deviceId,
          name: partnerNameFor(author),
          slotIndex: slot.slotIndex,
          slotLabel: slot.slotLabel,
          fingerprintSuffix: author.fingerprint ? author.fingerprint.slice(-4).toUpperCase() : '',
          author,
          latestMessage: latest,
          unreadCount: computeUnreadChatCountForPartner(
            chatMessages,
            myId,
            author.deviceId,
            legacyPartnerDeviceId,
          ),
          isLegacyPartner: author.deviceId === legacyPartnerDeviceId,
          canCall: author.deviceId === legacyPartnerDeviceId,
        };
      })
      .sort((a, b) => {
        const at = a.latestMessage ? Date.parse(a.latestMessage.clientCreatedAt) : 0;
        const bt = b.latestMessage ? Date.parse(b.latestMessage.clientCreatedAt) : 0;
        if (bt !== at) return bt - at;
        return a.slotIndex - b.slotIndex;
      });
  }, [chatMessages, deviceSlotMetaFor, identity?.deviceId, legacyPartnerDeviceId, partnerNameFor, remoteAuthors]);

  // Cleanly identify first unread message once when opening the conversation
  const openConversation = useCallback(
    (deviceId?: string, scrollToId?: string) => {
      const myId = identity?.deviceId ?? null;
      const targetId = deviceId ?? legacyPartnerDeviceId;
      const targetMessages =
        myId && targetId
          ? filterChatMessagesForPartner(chatMessages, myId, targetId, legacyPartnerDeviceId)
          : chatMessages;
      const unreadIncoming = myId
        ? targetMessages.filter(
            (m) =>
              !m.deletedAt &&
              m.messageKind !== 'system' &&
              m.senderDeviceId.toLowerCase() !== myId.toLowerCase() &&
              !(myId in m.readBy),
          )
        : [];
      if (targetId) setActiveChatDeviceId(targetId);
      setUnreadBannerAnchorId(unreadIncoming[0]?.id ?? null);
      setUnreadSnapshotCount(unreadIncoming.length);
      setPendingScrollId(scrollToId ?? null);
      setShowJumpBottom(false);
      setNewArrivedWhileScrolledUp(0);
      setViewMode('conversation');
    },
    [chatMessages, identity?.deviceId, legacyPartnerDeviceId],
  );

  const visibleMessages = useMemo(
    () =>
      conversationMessages.filter(
        (m) => m.messageKind !== 'system' && m.systemEvent?.systemType !== 'reaction',
      ),
    [conversationMessages],
  );

  const savedSet = useMemo(() => new Set(savedMessageIds), [savedMessageIds]);

  const filteredMessages = useMemo(
    () =>
      filterMessagesLocally(visibleMessages, {
        query: searchOpen ? inChatQuery : '',
        filterKind: searchOpen ? searchFilterKind : 'all',
        savedIds: savedSet,
      }),
    [inChatQuery, savedSet, searchFilterKind, searchOpen, visibleMessages],
  );

  const pollVotesMap = useMemo(() => {
    const votes: Record<string, Record<number, string[]>> = {};
    for (const rec of sharedRecords) {
      if (rec.deletedAt || rec.recordType !== 'poll' || !rec.data) continue;
      const pollId = typeof rec.data.pollId === 'string' ? rec.data.pollId : '';
      const optionIndices = Array.isArray(rec.data.options)
        ? rec.data.options.filter((v): v is number => typeof v === 'number')
        : [];
      if (!pollId) continue;
      if (!votes[pollId]) votes[pollId] = {};
      for (const idx of optionIndices) {
        if (!votes[pollId][idx]) votes[pollId][idx] = [];
        votes[pollId][idx].push(rec.ownerRole);
      }
    }
    return votes;
  }, [sharedRecords]);

  const partnerMood = useMemo(() => {
    if (!identity) return null;
    const hit = sharedRecords.find(
      (r) =>
        r.recordType === 'mood_status' &&
        !r.deletedAt &&
        r.ownerRole !== identity.role &&
        r.data &&
        (!r.data.expiresAt || Date.parse(String(r.data.expiresAt)) > Date.now()),
    );
    if (!hit?.data) return null;
    return {
      emoji: String(hit.data.emoji ?? '✨'),
      label: String(hit.data.label ?? ''),
      note: typeof hit.data.note === 'string' ? hit.data.note : undefined,
    };
  }, [identity, sharedRecords]);

  const cinemaSlides = useMemo<CinemaSlideItem[]>(() => {
    const items: CinemaSlideItem[] = [];
    for (const m of visibleMessages) {
      if (!m.deletedAt && m.attachment?.localUri && m.attachment.mimeType.startsWith('image/')) {
        items.push({
          id: m.id,
          uri: m.attachment.localUri,
          title: m.senderRole === 'primary' ? 'Anup' : pairIdentity.pairedPermanentName || 'Arya',
          caption: m.text || 'Encrypted shared memory',
          dateLabel: new Date(m.clientCreatedAt).toLocaleDateString(),
        });
      }
    }
    return items.reverse();
  }, [pairIdentity.pairedPermanentName, visibleMessages]);

  const activeChatTheme = useMemo(
    () => getChatTheme(chatWallpaperId),
    [chatWallpaperId],
  );
  const wallpaperColors = activeChatTheme.colors;

  const pinnedMessages = useMemo(
    () => visibleMessages.filter((m) => !m.deletedAt && Boolean(m.pinnedAt)),
    [visibleMessages],
  );
  const latestPinned = pinnedMessages[pinnedMessages.length - 1] ?? null;

  const latestInboxMessage = useMemo(() => {
    const myId = identity?.deviceId ?? null;
    const legacyMessages = filterChatMessagesForPartner(
      chatMessages,
      myId,
      legacyPartnerDeviceId,
      legacyPartnerDeviceId,
    );
    for (let i = legacyMessages.length - 1; i >= 0; i -= 1) {
      const candidate = legacyMessages[i];
      if (!candidate.deletedAt && candidate.messageKind !== 'system') return candidate;
    }
    return null;
  }, [chatMessages, identity?.deviceId, legacyPartnerDeviceId]);

  const rows = useMemo<ChatRowItem[]>(() => {
    const out: ChatRowItem[] = [];
    let lastDay = '';
    let lastSender = '';
    for (const msg of filteredMessages) {
      const dayLabel = formatDayLabel(msg.clientCreatedAt);
      if (dayLabel && dayLabel !== lastDay) {
        out.push({ type: 'day', key: `day:${dayLabel}`, label: dayLabel });
        lastDay = dayLabel;
        lastSender = '';
      }
      if (unreadBannerAnchorId && msg.id === unreadBannerAnchorId && unreadSnapshotCount > 0) {
        out.push({
          type: 'unread-divider',
          key: `unread:${msg.id}`,
          count: unreadSnapshotCount,
        });
        lastSender = '';
      }
      const showSenderHeader = msg.senderDeviceId !== lastSender;
      out.push({ type: 'message', key: msg.id, message: msg, showSenderHeader });
      lastSender = msg.deletedAt ? '' : msg.senderDeviceId;
    }
    return out;
  }, [filteredMessages, unreadBannerAnchorId, unreadSnapshotCount]);

  // Preserve reading scroll position unless near bottom or user requested a specific message jump
  useEffect(() => {
    if (viewMode !== 'conversation') return;
    if (pendingScrollId && rows.length > 0) {
      const idx = rows.findIndex((r) => r.type === 'message' && r.message.id === pendingScrollId);
      if (idx >= 0) {
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.4 });
        }, 120);
      }
      setPendingScrollId(null);
      prevVisibleCountRef.current = visibleMessages.length;
      return;
    }

    const delta = visibleMessages.length - prevVisibleCountRef.current;
    prevVisibleCountRef.current = visibleMessages.length;
    if (delta > 0) {
      if (isNearBottomRef.current) {
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 80);
      } else {
        setNewArrivedWhileScrolledUp((n) => n + delta);
      }
    }
  }, [pendingScrollId, rows, viewMode, visibleMessages.length]);

  const scrollToMessage = useCallback(
    (messageId: string) => {
      const idx = rows.findIndex((r) => r.type === 'message' && r.message.id === messageId);
      if (idx >= 0) {
        flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.4 });
      }
    },
    [rows],
  );

  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const nearBottom = distanceFromBottom < 90;
    isNearBottomRef.current = nearBottom;
    const nextShow = !nearBottom && contentSize.height > layoutMeasurement.height + 120;
    if (nextShow !== showJumpBottomRef.current) {
      showJumpBottomRef.current = nextShow;
      setShowJumpBottom(nextShow);
    }
    if (nearBottom) {
      setNewArrivedWhileScrolledUp((prev) => (prev === 0 ? prev : 0));
    }
  }, []);

  const handleComposerChange = useCallback(
    (value: string) => {
      setComposerText(value);
      if (!editingTarget) {
        setChatDraft(value);
      }
      notifyTyping(value.trim().length > 0);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (value.trim().length > 0) {
        typingTimerRef.current = setTimeout(() => notifyTyping(false), 3000);
      }
    },
    [editingTarget, notifyTyping, setChatDraft],
  );

  const performSendAction = useCallback(async () => {
    const trimmed = composerText.trim();
    if ((!trimmed && stagedAttachments.length === 0) || sendingLockRef.current) return;
    sendingLockRef.current = true;
    try {
      if (sanctuaryPrefs.hapticsEnabled) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
      if (editingTarget) {
        await editChatMessage(editingTarget.id, trimmed);
        setEditingTarget(null);
        setComposerText(chatDraft);
      } else {
        if (stagedAttachments.length > 0) {
          setSendingAttachment(true);
          for (let i = 0; i < stagedAttachments.length; i += 1) {
            const att = stagedAttachments[i];
            await sendAttachmentMessage({
              uri: att.uri,
              fileName: att.fileName,
              mimeType: att.mimeType,
              isImage: att.isImage,
              messageKind: att.messageKind,
              width: att.width,
              height: att.height,
              caption: i === 0 ? trimmed || undefined : undefined,
              replyTo: i === 0 ? replyTarget : null,
              targetDeviceId: activeChatTargetId,
            });
          }
          setStagedAttachments([]);
          setChatDraftAttachments([]);
          setSendingAttachment(false);
        } else {
          await sendChatMessage(trimmed, replyTarget, {
            effect: selectedEffect,
            targetDeviceId: activeChatTargetId,
          });
        }
        setComposerText('');
        setSelectedEffect(null);
        setEffectStripOpen(false);
        setChatDraft('');
        setReplyTarget(null);
        isNearBottomRef.current = true;
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 80);
      }
    } catch (err) {
      setSendingAttachment(false);
      Alert.alert(
        'Encrypted Delivery Blocked',
        err instanceof Error ? err.message : 'Message remained safely queued offline.',
      );
    } finally {
      sendingLockRef.current = false;
    }
  }, [
    chatDraft,
    composerText,
    editChatMessage,
    editingTarget,
    replyTarget,
    sendAttachmentMessage,
    sanctuaryPrefs.hapticsEnabled,
    activeChatTargetId,
    sendChatMessage,
    setChatDraft,
    setChatDraftAttachments,
    stagedAttachments,
  ]);

  const handleSend = useCallback(() => {
    if (sendConfirmationEnabled && !editingTarget) {
      Alert.alert('Confirm Send', 'Send this encrypted message?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Send', onPress: () => void performSendAction() },
      ]);
      return;
    }
    void performSendAction();
  }, [editingTarget, performSendAction, sendConfirmationEnabled]);

  const handleVotePoll = useCallback(
    (pollId: string, optionIdx: number, allowMulti: boolean) => {
      if (!identity) return;
      const recId = `vote-${pollId}-${identity.role}`;
      const existing = sharedRecords.find(
        (r) => r.recordType === 'poll' && r.id === recId && !r.deletedAt,
      );
      const currentOptions = Array.isArray(existing?.data?.options)
        ? existing.data.options.filter((v): v is number => typeof v === 'number')
        : [];
      let nextOptions: number[];
      if (allowMulti) {
        nextOptions = currentOptions.includes(optionIdx)
          ? currentOptions.filter((o) => o !== optionIdx)
          : [...currentOptions, optionIdx];
      } else {
        nextOptions = currentOptions.includes(optionIdx) ? [] : [optionIdx];
      }
      void upsertSharedFeature('poll', recId, { pollId, options: nextOptions });
    },
    [identity, sharedRecords, upsertSharedFeature],
  );

  const handleForwardMessageIds = useCallback(
    async (ids: string[]) => {
      const targets = visibleMessages.filter((m) => ids.includes(m.id) && !m.deletedAt);
      for (const orig of targets) {
        const sender = getAuthorInfo(orig.senderDeviceId, orig.senderRole).label;
        await sendChatMessage(orig.text || orig.attachment?.fileName || 'Shared item', null, {
          forwardedFrom: {
            senderName: sender,
            originalDate: new Date(orig.clientCreatedAt).toLocaleDateString(),
          },
          targetDeviceId: activeChatTargetId,
        });
      }
      setSelectedMessageIds([]);
    },
    [activeChatTargetId, getAuthorInfo, sendChatMessage, visibleMessages],
  );

  const handleLoadOlder = useCallback(async () => {
    if (loadingOlder) return;
    setLoadingOlder(true);
    try {
      await loadEarlierChat();
    } finally {
      setLoadingOlder(false);
    }
  }, [loadEarlierChat, loadingOlder]);

  const activeDeviceCount = Object.keys(authorsByDeviceId).length || 1;
  const queuedOrFailedCount = useMemo(
    () => visibleMessages.filter((m) => m.localStatus === 'pending' || m.localStatus === 'failed').length,
    [visibleMessages],
  );
  const firstPendingError = useMemo(
    () =>
      visibleMessages.find(
        (m) => (m.localStatus === 'pending' || m.localStatus === 'failed') && Boolean(m.lastError),
      )?.lastError ?? null,
    [visibleMessages],
  );
  const partnerOnlineNow =
    isPartnerOnline(partnerAuthor?.signalLastSeenAt, partnerAuthor?.isOnline) ||
    remoteAuthors.some((a) => isPartnerOnline(a.signalLastSeenAt, a.isOnline));

  const presenceSubtext = partnerTyping
    ? 'typing securely…'
    : formatLastSeen(partnerAuthor?.signalLastSeenAt, partnerOnlineNow) || connectionLabel;

  return (
    <View style={styles.container}>
      {viewMode === 'inbox' ? (
        <MessengerInboxView
          topInset={insets.top}
          bottomInset={insets.bottom}
          myDeviceId={identity?.deviceId ?? null}
          myRole={identity?.role === 'primary' || identity?.role === 'paired' ? identity.role : null}
          myDisplayName={myDisplayName}
          myPermanentNameLocked={myPermanentNameLocked}
          partnerAuthor={partnerAuthor}
          remoteAuthors={remoteAuthors}
          conversations={inboxConversations}
          legacyPartnerDeviceId={legacyPartnerDeviceId}
          activeDeviceCount={activeDeviceCount}
          unreadCount={unreadChatCount}
          partnerTyping={partnerTyping}
          latestMessage={latestInboxMessage}
          allMessages={chatMessages}
          chatDraft={chatDraft}
          connectionState={connectionState}
          connectionLabel={connectionLabel}
          hidePreview={privacyHideHomePreview}
          conversationPinned={conversationPinned}
          conversationMuted={conversationMuted}
          conversationArchived={conversationArchived}
          hasIdentityWarning={changedIdentityDevices.length > 0}
          isLoaded={isLoaded}
          partnerMood={partnerMood}
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          onOpenChat={openConversation}
          onOpenSecurity={() => setSecurityModalOpen(true)}
          onOpenDevices={openDeviceManagement}
          onOpenWorld={() => setWorldModalOpen(true)}
          onOpenCalls={() => setCallHistoryOpen(true)}
          onOpenExtraPanel={() => {
            setExtraPanelInitialTab('customize');
            setExtraPanelOpen(true);
          }}
          onOpenProfilePhoto={() => router.push('/profile-photo')}
          onStartVoiceCall={() => void handleLaunchCall('voice')}
          onStartVideoCall={() => void handleLaunchCall('video')}
          onSaveMyName={setMyDisplayName}
          onRetrySync={() => syncNow({ silent: false })}
          onToggleArchived={(arch) => setConversationPrefs({ archived: arch })}
        />
      ) : (
        <LinearGradient colors={wallpaperColors} style={styles.container}>
          {chatWallpaperId === 'custom' && customWallpaperUri ? (
            <Image
              source={{ uri: customWallpaperUri }}
              style={[StyleSheet.absoluteFill, { opacity: 0.24 }]}
              contentFit="cover"
            />
          ) : (
            <ChatWallpaperPattern
              pattern={activeChatTheme.pattern}
              color={activeChatTheme.patternColor}
              opacity={0.22}
            />
          )}
          {/* Conversation Header */}
          <LinearGradient
            colors={['#1E0838', '#150528', '#10031E']}
            style={[styles.headerContainer, { paddingTop: Math.max(insets.top, 10) + 6 }]}
          >
            <View style={styles.headerBar}>
              <TouchableOpacity
                onPress={() => setViewMode('inbox')}
                style={styles.headerBtn}
                accessibilityRole="button"
                accessibilityLabel="Back to Messenger Inbox"
              >
                <Ionicons name="chevron-back" size={20} color="#FFEBF6" />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.headerProfile}
                onPress={() => setSecurityModalOpen(true)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Chat with ${partnerTitle}, open safety details`}
              >
                <View style={styles.headerAvatarWrap}>
                  <View
                    style={[
                      styles.headerAvatarRing,
                      partnerOnlineNow && styles.headerAvatarRingOnline,
                    ]}
                  >
                    <LinearGradient colors={['#FF4B9E', '#9333EA']} style={styles.headerAvatar}>
                      {partnerAvatarUri ? (
                        <Image
                          source={{ uri: partnerAvatarUri }}
                          style={{ width: '100%', height: '100%', borderRadius: 999 }}
                          contentFit="cover"
                        />
                      ) : (
                        <Text style={styles.headerAvatarText}>
                          {partnerTitle
                            .split(/\s+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((s) => s[0]?.toUpperCase() ?? '')
                            .join('') || 'AA'}
                        </Text>
                      )}
                    </LinearGradient>
                  </View>
                  <View
                    style={[
                      styles.headerPresenceDot,
                      {
                        backgroundColor: partnerOnlineNow ? '#5EEAD4' : '#7E5A82',
                      },
                    ]}
                  />
                </View>
                <View style={styles.headerIdentityCol}>
                  <Text numberOfLines={1} ellipsizeMode="tail" style={styles.headerTitle}>
                    {partnerTitle}
                  </Text>
                  <View style={styles.headerSubRow}>
                    <Ionicons
                      name={connectionState === 'offline' ? 'cloud-offline-outline' : 'lock-closed'}
                      size={11}
                      color={
                        connectionState === 'offline'
                          ? '#FDE68A'
                          : partnerTyping
                            ? '#FF9CD0'
                            : '#5EEAD4'
                      }
                      style={{ flexShrink: 0 }}
                    />
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={[
                        styles.headerSubtitle,
                        connectionState === 'offline' && { color: '#FDE68A' },
                        partnerTyping && { color: '#FF9CD0', fontWeight: '600' },
                      ]}
                    >
                      {presenceSubtext}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>

              {canCallActivePartner ? (
                <>
                  <TouchableOpacity
                    onPress={() => void handleLaunchCall('voice')}
                    style={[styles.headerBtn, styles.headerCallBtn]}
                    accessibilityRole="button"
                    accessibilityLabel={`Start private voice call with ${partnerTitle}`}
                  >
                    <Ionicons name="call" size={16} color="#5EEAD4" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void handleLaunchCall('video')}
                    style={[styles.headerBtn, styles.headerVideoBtn]}
                    accessibilityRole="button"
                    accessibilityLabel={`Start private video call with ${partnerTitle}`}
                  >
                    <Ionicons name="videocam" size={17} color="#FF9CD0" />
                  </TouchableOpacity>
                </>
              ) : null}
              <TouchableOpacity
                onPress={() => router.push('/games' as never)}
                style={styles.headerBtn}
                accessibilityRole="button"
                accessibilityLabel="Open Games Lounge"
              >
                <Ionicons name="game-controller" size={17} color="#FDE68A" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSecurityModalOpen(true)}
                style={[
                  styles.headerBtn,
                  changedIdentityDevices.length > 0 && styles.warnBtn,
                ]}
                accessibilityLabel="Signal E2EE safety info and linked devices"
              >
                <Ionicons
                  name={changedIdentityDevices.length > 0 ? 'warning' : 'shield-checkmark'}
                  size={16}
                  color={changedIdentityDevices.length > 0 ? '#FCD34D' : '#5EEAD4'}
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.utilityRow}
            >
              <TouchableOpacity
                onPress={() => setWorldModalOpen(true)}
                style={styles.utilityPill}
                accessibilityRole="button"
                accessibilityLabel="Open Our Little World hub"
              >
                <Ionicons name="sparkles-outline" size={13} color="#FDE68A" />
                <Text numberOfLines={1} style={styles.utilityPillText}>World</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setExtraPanelInitialTab('customize');
                  setExtraPanelOpen(true);
                }}
                style={styles.utilityPill}
                accessibilityRole="button"
                accessibilityLabel="Choose chat theme"
              >
                <Ionicons name="color-palette-outline" size={13} color={activeChatTheme.accent} />
                <Text numberOfLines={1} style={styles.utilityPillText}>Theme</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setExtraPanelInitialTab('gallery');
                  setExtraPanelOpen(true);
                }}
                style={styles.utilityPill}
                accessibilityRole="button"
                accessibilityLabel="Open Shared Gallery, Saved Messages & Backup"
              >
                <Ionicons name="images-outline" size={13} color="#FF9CD0" />
                <Text numberOfLines={1} style={styles.utilityPillText}>Media</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setSearchOpen((prev) => !prev);
                  setInChatQuery('');
                  setSearchFilterKind('all');
                }}
                style={[styles.utilityPill, searchOpen && styles.utilityPillActive]}
                accessibilityLabel="Search conversation locally"
              >
                <Ionicons name={searchOpen ? 'close' : 'search'} size={13} color="#FF9CD0" />
                <Text numberOfLines={1} style={styles.utilityPillText}>{searchOpen ? 'Close' : 'Search'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setCallHistoryOpen(true)}
                style={styles.utilityPill}
                accessibilityRole="button"
                accessibilityLabel="Open call history"
              >
                <Ionicons name="time-outline" size={13} color="#5EEAD4" />
                <Text numberOfLines={1} style={styles.utilityPillText}>
                  Calls{callHistory.length > 0 ? ` (${callHistory.length})` : ''}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </LinearGradient>

          <CallStatsBar stats={callStats} onOpenHistory={() => setCallHistoryOpen(true)} />
          {callState.phase === 'idle' && callState.rejoinCandidate ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginHorizontal: 12,
                marginTop: 6,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: 'rgba(245, 210, 138, 0.14)',
                borderWidth: 1,
                borderColor: 'rgba(245, 210, 138, 0.35)',
              }}
            >
              <Text style={{ flex: 1, color: '#FDE68A', fontSize: 11.5, fontWeight: '700' }}>
                Previous {callState.rejoinCandidate.call_type} call was interrupted by app reload.
              </Text>
              <TouchableOpacity onPress={() => void dismissRejoinCandidate(true)}>
                <Text style={{ color: '#FF8CCB', fontSize: 11.5, fontWeight: '800' }}>End Cleanly</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Search Bar & Local Media Filters */}
          {searchOpen ? (
            <View style={{ backgroundColor: '#1A082C', borderBottomWidth: 1, borderBottomColor: 'rgba(244, 114, 182, 0.15)' }}>
              <View style={styles.inChatSearchBar}>
                <Ionicons name="search" size={16} color="#B58CB2" />
                <TextInput
                  value={inChatQuery}
                  onChangeText={setInChatQuery}
                  placeholder="Search encrypted messages on this device…"
                  placeholderTextColor="#956F92"
                  autoFocus
                  style={styles.inChatSearchInput}
                />
                {inChatQuery ? (
                  <TouchableOpacity onPress={() => setInChatQuery('')}>
                    <Ionicons name="close-circle" size={17} color="#B58CB2" />
                  </TouchableOpacity>
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12, paddingBottom: 8 }}>
                {FILTER_PILLS.map((fk) => (
                  <TouchableOpacity
                    key={fk}
                    onPress={() => setSearchFilterKind(fk)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 10,
                      backgroundColor: searchFilterKind === fk ? 'rgba(217, 45, 138, 0.35)' : 'rgba(255,255,255,0.06)',
                    }}
                  >
                    <Text style={{ color: '#FFE5F4', fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }}>
                      {fk}
                    </Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert(
                      'Offline On-Device EN / HI / MR Translation',
                      HONEST_TRANSLATION_NOTE,
                      [
                        { text: 'Close', style: 'cancel' },
                        {
                          text: 'Prepare Offline Packs',
                          onPress: () => {
                            void Promise.all([
                              AaruAudioSystem.prepareOfflineTranslationPair('en', 'hi'),
                              AaruAudioSystem.prepareOfflineTranslationPair('en', 'mr'),
                            ]).then(([hiRes, mrRes]) => {
                              Alert.alert(
                                'Offline ML Kit Status',
                                `Hindi: ${hiRes.message}\nMarathi: ${mrRes.message}`,
                              );
                            });
                          },
                        },
                      ],
                    )
                  }
                  style={{ paddingHorizontal: 8, paddingVertical: 4 }}
                >
                  <Text style={{ color: '#5EEAD4', fontSize: 11, fontWeight: '600' }}>EN/HI/MR Offline ⓘ</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {selectedMessageIds.length > 0 ? (
            <View style={styles.pinnedStrip}>
              <Text style={{ flex: 1, color: '#FFEBF6', fontSize: 13, fontWeight: '700' }}>
                {selectedMessageIds.length} selected
              </Text>
              <TouchableOpacity
                onPress={() => void handleForwardMessageIds(selectedMessageIds)}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: '#D92D8A' }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Forward</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  selectedMessageIds.forEach((id) => {
                    if (!savedSet.has(id)) toggleSavedMessage(id);
                  });
                  setSelectedMessageIds([]);
                }}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)' }}
              >
                <Text style={{ color: '#FDE68A', fontSize: 12, fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSelectedMessageIds([])}>
                <Ionicons name="close" size={18} color="#C7A3C4" />
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Signal Identity Change Alert Banner */}
          {changedIdentityDevices.length > 0 ? (
            <TouchableOpacity
              onPress={() => setSecurityModalOpen(true)}
              style={styles.keyChangeBanner}
            >
              <Ionicons name="warning" size={16} color="#FDE68A" />
              <Text style={styles.keyChangeBannerText} numberOfLines={2}>
                Safety number changed for a partner device. Tap to verify before sending.
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Pinned Message Banner */}
          {latestPinned && !searchOpen ? (
            <View style={styles.pinnedStrip}>
              <TouchableOpacity
                style={styles.pinnedStripTouch}
                onPress={() => scrollToMessage(latestPinned.id)}
              >
                <Ionicons name="pin" size={14} color="#FDE68A" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.pinnedTitle}>Pinned Memory</Text>
                  <Text numberOfLines={1} style={styles.pinnedBody}>
                    {latestPinned.text || latestPinned.attachment?.fileName || 'Encrypted attachment'}
                  </Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void pinChatMessage(latestPinned.id, false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={16} color="#C7A3C4" />
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Offline / Queued Delivery Status Strip */}
          {connectionState === 'offline' || queuedOrFailedCount > 0 ? (
            <TouchableOpacity
              onPress={() => void syncNow({ silent: false })}
              style={styles.syncStatusStrip}
              accessibilityRole="button"
              accessibilityLabel="Retry synchronizing queued messages"
            >
              <Ionicons name="cloud-upload-outline" size={15} color="#FDE68A" />
              <View style={{ flex: 1 }}>
                <Text style={styles.syncStatusText} numberOfLines={2}>
                  {queuedOrFailedCount > 0
                    ? `${queuedOrFailedCount} encrypted message${queuedOrFailedCount === 1 ? '' : 's'} waiting to deliver · Tap to retry now`
                    : 'Connection paused · Messages queue safely offline · Tap to reconnect'}
                </Text>
                {queuedOrFailedCount > 0 && firstPendingError ? (
                  <Text
                    style={{ color: '#FDE68A', opacity: 0.85, fontSize: 11, marginTop: 2 }}
                    numberOfLines={2}
                  >
                    {firstPendingError}
                  </Text>
                ) : null}
              </View>
              <Ionicons name="refresh" size={14} color="#FDE68A" />
            </TouchableOpacity>
          ) : null}

          <KeyboardAvoidingView
            behavior="padding"
            keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
            style={{ flex: 1 }}
          >
            <View style={{ flex: 1 }}>
              <FlatList
                ref={flatListRef}
                data={rows}
                keyExtractor={(item) => item.key}
                onScroll={handleListScroll}
                scrollEventThrottle={16}
                windowSize={11}
                maxToRenderPerBatch={14}
                initialNumToRender={18}
                removeClippedSubviews={Platform.OS === 'android'}
                keyboardDismissMode="interactive"
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[
                  styles.listContent,
                  rows.length === 0 && { flexGrow: 1, justifyContent: 'center' },
                ]}
                onScrollToIndexFailed={({ index }) => {
                  flatListRef.current?.scrollToOffset({
                    offset: Math.max(0, index * 64),
                    animated: true,
                  });
                }}
                ListHeaderComponent={
                  hasMoreOlderChat && !searchOpen ? (
                    <TouchableOpacity
                      disabled={loadingOlder}
                      onPress={() => void handleLoadOlder()}
                      style={styles.loadEarlierBtn}
                    >
                      {loadingOlder ? (
                        <ActivityIndicator size="small" color="#FF9CD0" />
                      ) : (
                        <Text style={styles.loadEarlierText}>Load earlier encrypted messages</Text>
                      )}
                    </TouchableOpacity>
                  ) : undefined
                }
                ListEmptyComponent={
                  <View style={styles.emptyThread}>
                    <LinearGradient
                      colors={['rgba(44, 15, 76, 0.72)', 'rgba(20, 6, 36, 0.92)']}
                      style={styles.emptyThreadCard}
                    >
                      <LinearGradient
                        colors={['#FF4B9E', '#9333EA']}
                        style={styles.emptyIconCircle}
                      >
                        <Ionicons
                          name={searchOpen ? 'search-outline' : 'lock-closed'}
                          size={26}
                          color="#FFFFFF"
                        />
                      </LinearGradient>
                      <Text style={styles.emptyThreadTitle}>
                        {searchOpen ? 'No Matches Here' : 'Signal PQXDH Sanctuary'}
                      </Text>
                      <Text style={styles.emptyThreadBody}>
                        {searchOpen
                          ? 'Try another word or clear the local filter.'
                          : 'Messages, voice notes & photos are encrypted right on your device with Signal keys before crossing the network.'}
                      </Text>
                      {!searchOpen ? (
                        <View style={styles.emptyTrustRow}>
                          <View style={styles.emptyTrustPill}>
                            <Ionicons name="shield-checkmark" size={12} color="#5EEAD4" />
                            <Text style={styles.emptyTrustText}>Double Ratchet E2EE</Text>
                          </View>
                          <View style={styles.emptyTrustPill}>
                            <Ionicons name="heart" size={12} color="#FF9CD0" />
                            <Text style={styles.emptyTrustText}>Private to Linked Phones</Text>
                          </View>
                        </View>
                      ) : null}
                    </LinearGradient>
                  </View>
                }
                renderItem={({ item }) => {
                  if (item.type === 'day') {
                    return (
                      <View style={styles.dayDivider}>
                        <View style={styles.dayLine} />
                        <Text style={styles.dayLabel}>{item.label}</Text>
                        <View style={styles.dayLine} />
                      </View>
                    );
                  }
                  if (item.type === 'unread-divider') {
                    return (
                      <View style={styles.unreadDivider}>
                        <Text style={styles.unreadDividerText}>
                          {item.count} Unread Message{item.count === 1 ? '' : 's'}
                        </Text>
                      </View>
                    );
                  }
                  const msg = item.message;
                  const author = getAuthorInfo(msg.senderDeviceId, msg.senderRole);
                  return (
                    <MessengerBubble
                      message={msg}
                      isMe={author.isMe}
                      senderLabel={author.label}
                      showSenderHeader={item.showSenderHeader}
                      isSaved={savedSet.has(msg.id)}
                      selectionMode={selectedMessageIds.length > 0}
                      isSelected={selectedMessageIds.includes(msg.id)}
                      pollVotesByOption={msg.poll ? pollVotesMap[msg.poll.id] : undefined}
                      theme={activeChatTheme}
                      onLongPress={(m) => {
                        if (sanctuaryPrefs.hapticsEnabled) void Haptics.selectionAsync();
                        setActionMessage(m);
                      }}
                      onSwipeReply={(m) => {
                        if (sanctuaryPrefs.hapticsEnabled) void Haptics.selectionAsync();
                        setEditingTarget(null);
                        setReplyTarget({
                          id: m.id,
                          excerpt: m.text || m.attachment?.fileName || 'Encrypted attachment',
                        });
                      }}
                      onToggleSelect={(id) =>
                        setSelectedMessageIds((prev) =>
                          prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                        )
                      }
                      onRetry={(id) => void retryChatMessage(id)}
                      onPressReplyQuote={scrollToMessage}
                      onLoadAttachment={downloadAttachmentMedia}
                      onOpenImagePreview={(uri, caption) => setPreviewMedia({ uri, caption, isVideo: false })}
                      onOpenVideoPreview={(uri, caption) => setPreviewMedia({ uri, caption, isVideo: true })}
                      onReactQuick={(msgId, emoji) => void sendReaction(msgId, emoji)}
                      onVotePoll={handleVotePoll}
                    />
                  );
                }}
              />

              {showJumpBottom ? (
                <TouchableOpacity
                  onPress={() => {
                    isNearBottomRef.current = true;
                    setNewArrivedWhileScrolledUp(0);
                    flatListRef.current?.scrollToEnd({ animated: true });
                  }}
                  style={styles.jumpBottomBtn}
                >
                  <Ionicons name="arrow-down" size={16} color="#FFFFFF" />
                  {newArrivedWhileScrolledUp > 0 ? (
                    <Text style={styles.jumpBottomBadge}>{newArrivedWhileScrolledUp} new</Text>
                  ) : null}
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Reply / Edit Strip */}
            {editingTarget ? (
              <View style={styles.composerBanner}>
                <Ionicons name="pencil" size={15} color="#FF9CD0" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.composerBannerTitle}>Editing encrypted message</Text>
                  <Text numberOfLines={1} style={styles.composerBannerExcerpt}>
                    {editingTarget.original}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setEditingTarget(null);
                    setComposerText(chatDraft);
                  }}
                >
                  <Ionicons name="close-circle" size={19} color="#BA96B7" />
                </TouchableOpacity>
              </View>
            ) : replyTarget ? (
              <View style={styles.composerBanner}>
                <Ionicons name="return-down-forward" size={15} color="#5EEAD4" />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.composerBannerTitle, { color: '#5EEAD4' }]}>
                    Replying to message
                  </Text>
                  <Text numberOfLines={1} style={styles.composerBannerExcerpt}>
                    {replyTarget.excerpt}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setReplyTarget(null)}>
                  <Ionicons name="close-circle" size={19} color="#BA96B7" />
                </TouchableOpacity>
              </View>
            ) : null}

            {emojiStripOpen ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-around', backgroundColor: '#150626', paddingVertical: 8, borderTopWidth: 1, borderTopColor: 'rgba(244, 114, 182, 0.14)' }}>
                {QUICK_EMOJIS.map((em) => (
                  <TouchableOpacity key={em} onPress={() => handleComposerChange(`${composerText}${em}`)}>
                    <Text style={{ fontSize: 22 }}>{em}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {stagedAttachments.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, backgroundColor: '#17062A', paddingHorizontal: 12, paddingVertical: 8 }}>
                {stagedAttachments.map((att) => (
                  <View key={att.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 }}>
                    <Text style={{ color: '#FFE5F4', fontSize: 12 }} numberOfLines={1}>
                      {att.fileName.slice(0, 18)}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        setStagedAttachments((p) => {
                          const next = p.filter((x) => x.id !== att.id);
                          setChatDraftAttachments(next);
                          return next;
                        });
                      }}
                    >
                      <Ionicons name="close-circle" size={16} color="#FCA5A5" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Optional Visual Message Effect Picker (no extra latency or body mutation) */}
            {effectStripOpen ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingBottom: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    { id: null, label: 'None' },
                    { id: 'hearts', label: '❤️ Hearts' },
                    { id: 'sparkles', label: '✨ Sparkles' },
                    { id: 'glow', label: '🌟 Glow' },
                    { id: 'confetti', label: '🎉 Confetti' },
                    { id: 'anniversary', label: '💍 Anniversary' },
                  ] as const
                ).map((ef) => {
                  const active = selectedEffect === ef.id;
                  return (
                    <TouchableOpacity
                      key={ef.label}
                      onPress={() => setSelectedEffect(ef.id)}
                      style={{
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 10,
                        backgroundColor: active ? 'rgba(255,107,181,0.28)' : 'rgba(255,255,255,0.08)',
                        borderWidth: 1,
                        borderColor: active ? '#FF6BB5' : 'rgba(255,255,255,0.14)',
                      }}
                    >
                      <Text style={{ color: '#FFEBF6', fontSize: 11, fontWeight: '800' }}>{ef.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            {/* Composer */}
            <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, 8) + 6 }]}>
              <TouchableOpacity
                disabled={sendingAttachment}
                onPress={() => setAttachMenuOpen(true)}
                style={styles.attachBtn}
                accessibilityLabel="Open private attachments, voice recorder, poll, postcard & stickers"
              >
                {sendingAttachment ? (
                  <ActivityIndicator size="small" color="#FF8EC9" />
                ) : (
                  <Ionicons name="add" size={22} color="#FFB2DA" />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setEmojiStripOpen((v) => !v)}
                style={styles.attachBtn}
                accessibilityLabel="Quick emojis"
              >
                <Ionicons name="happy-outline" size={20} color="#FF9CD0" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setEffectStripOpen((v) => !v)}
                style={[
                  styles.attachBtn,
                  selectedEffect && { backgroundColor: 'rgba(255, 107, 181, 0.25)', borderColor: '#FF6BB5' },
                ]}
                accessibilityLabel="Message visual effects"
              >
                <Ionicons name="sparkles-outline" size={19} color={selectedEffect ? '#FDE68A' : '#FF9CD0'} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void handleToggleDictation()}
                style={[
                  styles.attachBtn,
                  dictating && { backgroundColor: '#D92D8A', borderColor: '#FF8EC9' },
                ]}
                accessibilityLabel={dictating ? 'Stop voice dictation' : 'Dictate text hands-free'}
              >
                <Ionicons
                  name={dictating ? 'radio' : 'mic-outline'}
                  size={19}
                  color={dictating ? '#FFFFFF' : '#FF9CD0'}
                />
              </TouchableOpacity>

              <TextInput
                value={composerText}
                onChangeText={handleComposerChange}
                placeholder={
                  editingTarget
                    ? 'Edit message…'
                    : changedIdentityDevices.length > 0
                      ? 'Verify safety number before sending…'
                      : 'Write a private message…'
                }
                placeholderTextColor="#956F92"
                multiline
                maxLength={4000}
                style={styles.composerInput}
              />

              <TouchableOpacity
                disabled={!composerText.trim() && stagedAttachments.length === 0}
                onPress={handleSend}
                style={[
                  styles.sendBtn,
                  !composerText.trim() && stagedAttachments.length === 0 && styles.sendBtnDisabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel={editingTarget ? 'Save edit' : 'Send encrypted message'}
              >
                <LinearGradient
                  colors={
                    composerText.trim() || stagedAttachments.length > 0
                      ? activeChatTheme.sendGradient
                      : ['rgba(255,255,255,0.08)', 'rgba(255,255,255,0.08)']
                  }
                  style={styles.sendBtnGrad}
                >
                  <Ionicons
                    name={editingTarget ? 'checkmark' : 'send'}
                    size={17}
                    color={composerText.trim() || stagedAttachments.length > 0 ? '#FFFFFF' : '#7E5A82'}
                  />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </LinearGradient>
      )}

      {/* Instagram / WhatsApp Floating Emoji Reaction Popup + Context Menu */}
      <ReactionPopupModal
        message={actionMessage && !actionMessage.deletedAt ? actionMessage : null}
        isMe={Boolean(actionMessage && identity && actionMessage.senderDeviceId === identity.deviceId)}
        myDeviceId={identity?.deviceId ?? null}
        senderLabel={
          actionMessage
            ? getAuthorInfo(actionMessage.senderDeviceId, actionMessage.senderRole).label
            : ''
        }
        onReact={(targetId, emoji) => {
          void sendReaction(targetId, emoji);
        }}
        onClose={() => setActionMessage(null)}
        actions={
          actionMessage && !actionMessage.deletedAt
            ? ([
                {
                  key: 'reply',
                  label: 'Reply',
                  icon: 'return-down-forward-outline',
                  onPress: () => {
                    setEditingTarget(null);
                    setReplyTarget({
                      id: actionMessage.id,
                      excerpt:
                        actionMessage.text ||
                        actionMessage.attachment?.fileName ||
                        'Encrypted attachment',
                    });
                  },
                },
                ...(actionMessage.text
                  ? [
                      {
                        key: 'copy',
                        label: 'Copy Text',
                        icon: 'copy-outline' as const,
                        onPress: () => {
                          void Clipboard.setStringAsync(actionMessage.text);
                        },
                      },
                      {
                        key: 'translate',
                        label: 'Translate Offline (EN/HI/MR)',
                        icon: 'language-outline' as const,
                        onPress: () => {
                          const txt = actionMessage.text;
                          Alert.alert('Translate Locally (ML Kit Offline)', 'Choose target translation:', [
                            { text: 'English → Hindi', onPress: () => void handleOfflineTranslate(txt, 'en', 'hi') },
                            { text: 'English → Marathi', onPress: () => void handleOfflineTranslate(txt, 'en', 'mr') },
                            { text: 'Hindi → English', onPress: () => void handleOfflineTranslate(txt, 'hi', 'en') },
                            { text: 'Marathi → English', onPress: () => void handleOfflineTranslate(txt, 'mr', 'en') },
                            { text: 'Cancel', style: 'cancel' },
                          ]);
                        },
                      },
                    ]
                  : []),
                {
                  key: 'pin',
                  label: actionMessage.pinnedAt ? 'Unpin Message' : 'Pin Message',
                  icon: 'pin-outline',
                  onPress: () => void pinChatMessage(actionMessage.id, !actionMessage.pinnedAt),
                },
                {
                  key: 'save',
                  label: savedSet.has(actionMessage.id) ? 'Unsave Message' : 'Star / Save Message',
                  icon: savedSet.has(actionMessage.id) ? 'bookmark' : 'bookmark-outline',
                  onPress: () => toggleSavedMessage(actionMessage.id),
                },
                {
                  key: 'forward',
                  label: 'Forward',
                  icon: 'arrow-redo-outline',
                  onPress: () => void handleForwardMessageIds([actionMessage.id]),
                },
                {
                  key: 'select',
                  label: 'Select Multiple',
                  icon: 'checkbox-outline',
                  onPress: () => setSelectedMessageIds([actionMessage.id]),
                },
                ...(identity &&
                actionMessage.senderDeviceId === identity.deviceId &&
                actionMessage.seq !== null
                  ? [
                      {
                        key: 'edit',
                        label: 'Edit Message',
                        icon: 'pencil-outline' as const,
                        onPress: () => {
                          setReplyTarget(null);
                          setEditingTarget({ id: actionMessage.id, original: actionMessage.text });
                          setComposerText(actionMessage.text);
                        },
                      },
                    ]
                  : []),
                {
                  key: 'delete-me',
                  label: 'Delete for Me',
                  icon: 'eye-off-outline',
                  destructive: true,
                  onPress: () => {
                    const targetId = actionMessage.id;
                    deleteChatMessageForSelf(targetId);
                  },
                },
                ...(identity && actionMessage.senderDeviceId === identity.deviceId
                  ? [
                      {
                        key: 'delete-all',
                        label: 'Unsend for Everyone',
                        icon: 'trash-outline' as const,
                        destructive: true,
                        onPress: () => {
                          const targetId = actionMessage.id;
                          void deleteChatMessage(targetId);
                        },
                      },
                    ]
                  : []),
              ] as PopupMenuAction[])
            : []
        }
      />

      <MessengerComposerExtrasModal
        visible={attachMenuOpen}
        onClose={() => setAttachMenuOpen(false)}
        personalStickers={personalStickers}
        onStageAttachments={(items) => {
          setStagedAttachments((prev) => {
            const next = [...prev, ...items];
            setChatDraftAttachments(next);
            return next;
          });
        }}
        onSendVoiceNoteNow={async (uri, durationSec) => {
          setSendingAttachment(true);
          try {
            await sendAttachmentMessage({
              uri,
              fileName: `voice-note-${durationSec}s.m4a`,
              mimeType: 'audio/m4a',
              isImage: false,
              messageKind: 'voice',
              caption: composerText.trim() || undefined,
              replyTo: replyTarget,
              targetDeviceId: activeChatTargetId,
            });
            setComposerText('');
            setReplyTarget(null);
          } finally {
            setSendingAttachment(false);
          }
        }}
        onSendPoll={(poll) =>
          sendChatMessage(poll.question, replyTarget, {
            messageKind: 'poll',
            poll,
            targetDeviceId: activeChatTargetId,
          })
        }
        onSendContactCard={(contactCard) =>
          sendChatMessage(contactCard.name, replyTarget, {
            messageKind: 'contact',
            contactCard,
            targetDeviceId: activeChatTargetId,
          })
        }
        onSendPostcard={(postcard) =>
          sendChatMessage(postcard.title, replyTarget, {
            messageKind: 'postcard',
            postcard,
            targetDeviceId: activeChatTargetId,
          })
        }
        onSendSticker={async (uri) => {
          setSendingAttachment(true);
          try {
            await sendAttachmentMessage({
              uri,
              fileName: `sticker-${Date.now()}.jpg`,
              mimeType: 'image/jpeg',
              isImage: true,
              messageKind: 'sticker',
              targetDeviceId: activeChatTargetId,
            });
          } finally {
            setSendingAttachment(false);
          }
        }}
        onSaveSticker={savePersonalSticker}
        onDeleteSticker={deletePersonalSticker}
        onSendTimeCapsule={(text, unlockAtIso) =>
          sendChatMessage(text, null, {
            messageKind: 'capsule',
            capsuleUnlockAt: unlockAtIso,
            targetDeviceId: activeChatTargetId,
          })
        }
        onSendVirtualHug={() => {
          sendPartnerPulse?.('hug', 'Sent from Private Chat');
          void sendPartnerFeatureNotification?.(
            `hug-chat-${Date.now()}`,
            'heartbeat_hug',
            '/heartbeat',
          );
          void sendChatMessage('🫂 Sent you a warm Virtual Hug', replyTarget, {
            effect: 'hearts',
            targetDeviceId: activeChatTargetId,
          });
        }}
        onOpenSharedCanvas={() => router.push('/shared-canvas' as never)}
        onOpenVoiceVideoKeepsakes={() => router.push('/keepsakes' as never)}
      />

      {/* Fullscreen Private Image & Video Preview Modal */}
      <Modal
        visible={Boolean(previewMedia)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewMedia(null)}
      >
        <View style={styles.previewOverlay}>
          <TouchableOpacity
            onPress={() => setPreviewMedia(null)}
            style={[styles.previewClose, { top: Math.max(insets.top, 16) + 8 }]}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          {previewMedia ? (
            <>
              {previewMedia.isVideo ? (
                <PreviewVideoSurface uri={previewMedia.uri} />
              ) : (
                <Image
                  source={{ uri: previewMedia.uri }}
                  style={styles.previewFullImage}
                  contentFit="contain"
                />
              )}
              {previewMedia.caption ? (
                <Text style={styles.previewCaption}>{previewMedia.caption}</Text>
              ) : null}
            </>
          ) : null}
        </View>
      </Modal>

      {/* Security, Identity & Privacy Modal */}
      <MessengerSecurityModal
        visible={securityModalOpen}
        onClose={() => setSecurityModalOpen(false)}
        identity={identity}
        authorsByDeviceId={authorsByDeviceId}
        myDisplayName={myDisplayName}
        myPermanentNameLocked={myPermanentNameLocked}
        verifiedSafetyNumbers={verifiedSafetyNumbers}
        privacyHideHomePreview={privacyHideHomePreview}
        conversationMuted={conversationMuted}
        conversationPinned={conversationPinned}
        conversationArchived={conversationArchived}
        notificationPrivacyMode={notificationPrivacyMode}
        sendConfirmationEnabled={sendConfirmationEnabled}
        presenceVisible={presenceVisible}
        readReceiptsEnabled={readReceiptsEnabled}
        signalReady={signalReady}
        onSaveDisplayName={setMyDisplayName}
        onGetSafetyNumber={getSafetyNumberForDevice}
        onVerifySafetyNumberQr={verifySafetyNumberQrForDevice}
        onMarkSafetyNumberVerified={markSafetyNumberVerified}
        onTrustChangedIdentity={trustChangedDeviceIdentity}
        onToggleHomePreview={setPrivacyHideHomePreview}
        onUpdateConversationPrefs={setConversationPrefs}
        onUpdateNotificationMode={setNotificationPrivacyMode}
        onToggleSendConfirmation={setSendConfirmationEnabled}
        onTogglePresenceVisible={setPresenceVisible}
        onToggleReadReceipts={setReadReceiptsEnabled}
        onOpenDeviceManagement={openDeviceManagement}
        onClearLocalCache={clearLocalSpaceCache}
        onRotateSignalKeys={rotateSignalPreKeys}
      />

      <CallHistoryModal
        visible={callHistoryOpen}
        onClose={() => setCallHistoryOpen(false)}
        calls={callHistory}
        stats={callStats}
        myDeviceId={identity?.deviceId ?? null}
        pairIdentity={pairIdentity}
        authorsByDeviceId={authorsByDeviceId}
        onStartVoiceCall={() => void handleLaunchCall('voice')}
        onStartVideoCall={() => void handleLaunchCall('video')}
        onOpenCallSettings={() => router.push('/call-settings')}
        onTestIceReachability={testIceReachability}
      />

      <OurLittleWorldModal
        visible={worldModalOpen}
        onClose={() => setWorldModalOpen(false)}
        myRole={identity?.role === 'primary' || identity?.role === 'paired' ? identity.role : null}
        myDisplayName={myDisplayName}
        pairIdentity={pairIdentity}
        sharedRecords={sharedRecords}
        chatMessages={visibleMessages}
        momentsHidden={momentsHidden}
        onSetMomentsHidden={setMomentsHidden}
        onUpsertShared={upsertSharedFeature}
        onDeleteShared={deleteSharedFeature}
        onOpenCinema={() => {
          setWorldModalOpen(false);
          setCinemaModalOpen(true);
        }}
        onLoadMessageAttachment={downloadAttachmentMedia}
      />

      <MemoryCinemaModal
        visible={cinemaModalOpen}
        onClose={() => setCinemaModalOpen(false)}
        slides={cinemaSlides}
      />

      <MessengerExtraPanelModal
        visible={extraPanelOpen}
        initialTab={extraPanelInitialTab}
        onClose={() => setExtraPanelOpen(false)}
        vaultId={identity?.vaultId ?? null}
        messages={visibleMessages}
        savedMessageIds={savedMessageIds}
        chatWallpaperId={chatWallpaperId}
        customWallpaperUri={customWallpaperUri}
        notificationSoundId={notificationSoundId}
        eventSoundId={eventSoundId}
        notificationPrivacyMode={notificationPrivacyMode}
        sendConfirmationEnabled={sendConfirmationEnabled}
        presenceVisible={presenceVisible}
        readReceiptsEnabled={readReceiptsEnabled}
        quietHours={quietHours}
        onSetWallpaper={setChatWallpaper}
        onSetNotificationSound={setNotificationSound}
        onSetEventSound={setEventSound}
        onOpenCallRingtones={() => {
          setExtraPanelOpen(false);
          router.push('/call-settings' as never);
        }}
        onSetNotificationPrivacyMode={setNotificationPrivacyMode}
        onSetSendConfirmation={setSendConfirmationEnabled}
        onSetPresenceVisible={setPresenceVisible}
        onSetReadReceipts={setReadReceiptsEnabled}
        onSetQuietHours={setQuietHours}
        onJumpToMessage={(id) => {
          setViewMode('conversation');
          setPendingScrollId(id);
        }}
        onDecryptAttachment={downloadAttachmentMedia}
        onOpenImagePreview={(uri, caption) => setPreviewMedia({ uri, caption, isVideo: false })}
        onImportBackupMessages={async (restored) => {
          await importChatBackupMessages(restored);
        }}
      />
    </View>
  );
}

export default function MessengerScreen() {
  return (
    <PrivateContentGate sectionLabel="Private Messenger">
      <ErrorBoundary>
        <MessengerWorkspace />
      </ErrorBoundary>
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090212',
  },
  headerContainer: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(244, 114, 182, 0.16)',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingBottom: 8,
    gap: 6,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.18)',
  },
  headerCallBtn: {
    backgroundColor: 'rgba(94, 234, 212, 0.11)',
    borderColor: 'rgba(94, 234, 212, 0.3)',
  },
  headerVideoBtn: {
    backgroundColor: 'rgba(255, 75, 158, 0.15)',
    borderColor: 'rgba(255, 114, 182, 0.34)',
  },
  warnBtn: {
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  headerProfile: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIdentityCol: {
    flex: 1,
    minWidth: 0,
  },
  headerAvatarWrap: {
    position: 'relative',
    flexShrink: 0,
  },
  headerAvatarRing: {
    padding: 1.5,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(244, 114, 182, 0.45)',
  },
  headerAvatarRingOnline: {
    borderColor: 'rgba(94, 234, 212, 0.78)',
  },
  headerAvatar: {
    width: 35,
    height: 35,
    borderRadius: 17.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingBottom: 9,
    gap: 6,
  },
  utilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.18)',
  },
  utilityPillActive: {
    backgroundColor: 'rgba(217, 45, 138, 0.28)',
    borderColor: '#FF72B6',
  },
  utilityPillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#F5DCF2',
  },
  syncStatusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(251, 191, 36, 0.3)',
  },
  syncStatusText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#FDE68A',
  },
  headerAvatarText: {
    fontFamily: SERIF,
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  headerPresenceDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#10031D',
  },
  headerTitle: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.1,
    color: '#FFF8FB',
  },
  headerSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
    minWidth: 0,
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#8AF0D8',
    flexShrink: 1,
  },
  inChatSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1A082C',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(244, 114, 182, 0.15)',
  },
  inChatSearchInput: {
    flex: 1,
    color: '#FFF4FA',
    fontSize: 14,
    paddingVertical: 4,
  },
  keyChangeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(251, 191, 36, 0.3)',
  },
  keyChangeBannerText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '600',
  },
  pinnedStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#170629',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(244, 114, 182, 0.12)',
    gap: 10,
  },
  pinnedStripTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pinnedTitle: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FDE68A',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  pinnedBody: {
    fontSize: 12.5,
    color: '#F2DDF0',
  },
  listContent: {
    paddingVertical: 12,
    paddingBottom: 20,
  },
  loadEarlierBtn: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginBottom: 10,
  },
  loadEarlierText: {
    color: '#FF9CD0',
    fontSize: 12.5,
    fontWeight: '600',
  },
  emptyThread: {
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  emptyThreadCard: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 26,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.28)',
    gap: 11,
    shadowColor: '#D92D8A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 6,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF4B9E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 5,
  },
  emptyThreadTitle: {
    fontFamily: SERIF,
    fontSize: 18.5,
    fontWeight: '700',
    color: '#FFF3FA',
    textAlign: 'center',
  },
  emptyThreadBody: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    color: '#CEACC9',
  },
  emptyTrustRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  emptyTrustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  emptyTrustText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#EBD4E8',
  },
  dayDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 10,
    paddingHorizontal: 20,
  },
  dayLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(244, 114, 182, 0.22)',
  },
  dayLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B58CB2',
    letterSpacing: 0.4,
  },
  unreadDivider: {
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 75, 158, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255, 114, 182, 0.4)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginVertical: 8,
  },
  unreadDividerText: {
    color: '#FFB2DA',
    fontSize: 11.5,
    fontWeight: '700',
  },
  jumpBottomBtn: {
    position: 'absolute',
    right: 16,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#C9277E',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  jumpBottomBadge: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  composerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#19072C',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(244, 114, 182, 0.16)',
  },
  composerBannerTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FF9CD0',
  },
  composerBannerExcerpt: {
    fontSize: 12.5,
    color: '#DFBEDC',
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 12,
    backgroundColor: 'rgba(16, 5, 30, 0.97)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 196, 228, 0.16)',
  },
  attachBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.18)',
    marginBottom: 2,
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 11,
    color: '#FFF8FB',
    fontSize: 15,
    lineHeight: 20,
    textAlignVertical: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.20)',
  },
  sendBtn: {
    marginBottom: 2,
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  sendBtnGrad: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 2, 14, 0.72)',
    justifyContent: 'flex-end',
    padding: 14,
  },
  actionSheet: {
    backgroundColor: '#1A082E',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.28)',
    gap: 8,
  },
  sheetHeaderTitle: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: '700',
    color: '#FFF4FA',
  },
  sheetHeaderSub: {
    fontSize: 12,
    lineHeight: 17,
    color: '#C7A3C4',
    marginBottom: 4,
  },
  reactionRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    marginBottom: 4,
  },
  reactionPickerItem: {
    padding: 6,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  sheetOptionText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFF2FA',
  },
  previewOverlay: {
    flex: 1,
    backgroundColor: '#05010A',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  previewClose: {
    position: 'absolute',
    right: 18,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewFullImage: {
    width: '100%',
    height: '75%',
  },
  previewCaption: {
    marginTop: 14,
    fontSize: 15,
    color: '#FFEBF6',
    textAlign: 'center',
  },
});
