import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import type { SpaceSyncConnectionState } from '@/context/PrivateSpaceContext';
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';
import { useProfilePhoto } from '@/services/profile/profilePhotoStore';
import { usePartnerAvatar } from '@/services/profile/profileAvatarSync';
import {
  PRIMARY_PERMANENT_DISPLAY_NAME,
  resolveChatPartnerDeviceId,
  validatePermanentDisplayName,
  type LocalChatMessage,
  type PairAuthorInfo,
  type PairRole,
} from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

export interface InboxConversation {
  deviceId: string;
  name: string;
  slotIndex?: number;
  slotLabel?: string;
  fingerprintSuffix?: string;
  author: PairAuthorInfo;
  latestMessage: LocalChatMessage | null;
  unreadCount: number;
  isLegacyPartner: boolean;
  canCall: boolean;
}

function buildPreviewLine(
  latestMessage: LocalChatMessage | null,
  myDeviceId: string | null,
  draft: string,
  typing: boolean,
  hidePreview: boolean,
): { prefix: string; text: string; isDraft: boolean } {
  if (draft.trim().length > 0) {
    return { prefix: 'Draft: ', text: draft.trim(), isDraft: true };
  }
  if (typing) {
    return { prefix: '', text: 'typing securely…', isDraft: false };
  }
  if (!latestMessage) {
    return {
      prefix: '',
      text: 'Start your Signal end-to-end encrypted conversation.',
      isDraft: false,
    };
  }
  if (hidePreview) {
    return {
      prefix: '',
      text: 'Encrypted message · Open to read privately',
      isDraft: false,
    };
  }
  if (latestMessage.decryptionError) {
    return { prefix: '', text: 'Verify security key to view message', isDraft: false };
  }
  const mine = Boolean(myDeviceId && latestMessage.senderDeviceId === myDeviceId);
  const prefix = mine ? 'You: ' : '';
  if (latestMessage.attachment && !latestMessage.text) {
    return {
      prefix,
      text: `Encrypted ${(latestMessage.attachment.mimeType ?? '').startsWith('image/') ? 'photo' : 'file'} · ${latestMessage.attachment.fileName ?? 'attachment'}`,
      isDraft: false,
    };
  }
  return { prefix, text: latestMessage.text, isDraft: false };
}

interface MessengerInboxViewProps {
  topInset: number;
  bottomInset: number;
  myDeviceId: string | null;
  myRole?: PairRole | null;
  myDisplayName: string | null;
  myPermanentNameLocked?: boolean;
  partnerAuthor: PairAuthorInfo | null;
  remoteAuthors?: PairAuthorInfo[];
  conversations: InboxConversation[];
  legacyPartnerDeviceId?: string | null;
  activeDeviceCount: number;
  unreadCount: number;
  partnerTyping: boolean;
  latestMessage: LocalChatMessage | null;
  allMessages: LocalChatMessage[];
  chatDraft: string;
  connectionState: SpaceSyncConnectionState;
  connectionLabel: string;
  hidePreview: boolean;
  conversationPinned: boolean;
  conversationMuted: boolean;
  conversationArchived: boolean;
  hasIdentityWarning: boolean;
  isLoaded: boolean;
  partnerMood?: { emoji: string; label: string; note?: string } | null;
  onBack: () => void;
  onOpenChat: (deviceId?: string, scrollToMessageId?: string) => void;
  onOpenSecurity: () => void;
  onOpenDevices: () => Promise<void>;
  onOpenWorld?: () => void;
  onOpenCalls?: () => void;
  onOpenExtraPanel?: () => void;
  onOpenProfilePhoto?: () => void;
  onStartVoiceCall?: () => void;
  onStartVideoCall?: () => void;
  onSaveMyName: (name: string) => Promise<{ ok: boolean; error?: string }>;
  onRetrySync: () => Promise<void>;
  onToggleArchived: (archived: boolean) => void;
}

function formatInboxTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date();
  if (dt.toDateString() === now.toDateString()) {
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function isPartnerRecentlyActive(lastSeenIso?: string | null): boolean {
  if (!lastSeenIso) return false;
  const ts = Date.parse(lastSeenIso);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= 75_000;
}

export function MessengerInboxView({
  topInset,
  bottomInset,
  myDeviceId,
  myRole,
  myDisplayName,
  myPermanentNameLocked,
  partnerAuthor,
  remoteAuthors = [],
  conversations,
  legacyPartnerDeviceId,
  activeDeviceCount,
  unreadCount,
  partnerTyping,
  latestMessage,
  allMessages,
  chatDraft,
  connectionState,
  connectionLabel,
  hidePreview,
  conversationPinned,
  conversationMuted,
  conversationArchived,
  hasIdentityWarning,
  isLoaded,
  partnerMood,
  onBack,
  onOpenChat,
  onOpenSecurity,
  onOpenDevices,
  onOpenWorld,
  onOpenCalls,
  onOpenExtraPanel,
  onOpenProfilePhoto,
  onStartVoiceCall,
  onStartVideoCall,
  onSaveMyName,
  onRetrySync,
  onToggleArchived,
}: MessengerInboxViewProps) {
  const myPhoto = useProfilePhoto();
  const partnerPhoto = usePartnerAvatar();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'unread' | 'archived'>('all');
  const [nameInput, setNameInput] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  const partnerName =
    partnerAuthor?.role === 'primary'
      ? PRIMARY_PERMANENT_DISPLAY_NAME
      : partnerAuthor?.displayName?.trim() ||
        (partnerAuthor ? 'Paired Partner' : 'Arya & Anup Sanctuary');

  const extraLinkedCount = Math.max(0, remoteAuthors.length - 1);
  const partnerSubtitle = useMemo(() => {
    const anyOnline =
      Boolean(partnerAuthor?.isOnline) ||
      isPartnerRecentlyActive(partnerAuthor?.signalLastSeenAt) ||
      remoteAuthors.some((a) => Boolean(a.isOnline) || isPartnerRecentlyActive(a.signalLastSeenAt));
    if (anyOnline) return extraLinkedCount > 0 ? `Active now · ${remoteAuthors.length} synced` : 'Active now';
    if (partnerAuthor?.signalLastSeenAt) {
      const dt = new Date(partnerAuthor.signalLastSeenAt);
      if (!Number.isNaN(dt.getTime())) {
        return `Last active ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      }
    }
    return null;
  }, [extraLinkedCount, partnerAuthor?.isOnline, partnerAuthor?.signalLastSeenAt, remoteAuthors]);

  const resolvedMyName =
    myRole === 'primary'
      ? PRIMARY_PERMANENT_DISPLAY_NAME
      : myDisplayName?.trim() || null;

  const canRegisterPairedName =
    myRole === 'paired' && !myPermanentNameLocked && !resolvedMyName;

  const partnerInitials = partnerName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'AA';

  const onlineNow =
    Boolean(partnerAuthor?.isOnline) ||
    isPartnerRecentlyActive(partnerAuthor?.signalLastSeenAt) ||
    remoteAuthors.some((a) => Boolean(a.isOnline) || isPartnerRecentlyActive(a.signalLastSeenAt));

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allMessages
      .filter((m) => !m.deletedAt && m.messageKind !== 'system')
      .filter(
        (m) =>
          (m.text ?? '').toLowerCase().includes(q) ||
          (m.attachment?.fileName ?? '').toLowerCase().includes(q),
      )
      .slice(-30)
      .reverse();
  }, [allMessages, searchQuery]);

  const previewLine = useMemo(() => {
    if (chatDraft.trim().length > 0) {
      return { prefix: 'Draft: ', text: chatDraft.trim(), isDraft: true };
    }
    if (partnerTyping) {
      return { prefix: '', text: 'typing securely…', isDraft: false };
    }
    if (!latestMessage) {
      return {
        prefix: '',
        text: 'Start your Signal end-to-end encrypted conversation.',
        isDraft: false,
      };
    }
    if (hidePreview) {
      return {
        prefix: '',
        text: 'Encrypted message · Open to read privately',
        isDraft: false,
      };
    }
    if (latestMessage.decryptionError) {
      return { prefix: '', text: 'Verify security key to view message', isDraft: false };
    }
    const mine = Boolean(myDeviceId && latestMessage.senderDeviceId === myDeviceId);
    const prefix = mine ? 'You: ' : '';
    if (latestMessage.attachment && !latestMessage.text) {
      return {
        prefix,
        text: `Encrypted ${(latestMessage.attachment.mimeType ?? '').startsWith('image/') ? 'photo' : 'file'} · ${latestMessage.attachment.fileName ?? 'attachment'}`,
        isDraft: false,
      };
    }
    return { prefix, text: latestMessage.text, isDraft: false };
  }, [chatDraft, hidePreview, latestMessage, myDeviceId, partnerTyping]);

  const handleSaveInitialName = async () => {
    const check = validatePermanentDisplayName(myRole === 'primary' ? 'primary' : 'paired', nameInput);
    if (!check.valid) {
      setNameError(check.error);
      return;
    }
    setNameError(null);
    setSavingName(true);
    try {
      const result = await onSaveMyName(check.normalized);
      if (!result.ok) {
        setNameError(result.error || 'Could not save your permanent display name.');
      }
    } finally {
      setSavingName(false);
    }
  };

  const unreadConversationsCount = useMemo(
    () => conversations.filter((c) => c.unreadCount > 0).length,
    [conversations],
  );
  const visibleConversations = useMemo(() => {
    if (activeTab === 'archived') return conversationArchived ? conversations : [];
    if (conversationArchived) return [];
    if (activeTab === 'unread') return conversations.filter((c) => c.unreadCount > 0);
    return conversations;
  }, [activeTab, conversationArchived, conversations]);
  const showConversationCard =
    activeTab === 'archived' ? conversationArchived : !conversationArchived;

  return (
    <LinearGradient colors={['#090212', '#140624', '#0D0318']} style={styles.root}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(topInset, 12) + 6 }]}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to Sanctuary"
        >
          <Ionicons name="chevron-back" size={22} color="#FFEBF6" />
        </TouchableOpacity>
        <View style={styles.titleBlock}>
          <Text style={styles.inboxTitle} numberOfLines={1}>Private Messenger</Text>
          <View style={styles.statusSubRow}>
            <Ionicons
              name={connectionState === 'offline' ? 'cloud-offline-outline' : 'shield-checkmark'}
              size={12}
              color={connectionState === 'offline' ? '#FDE68A' : '#5EEAD4'}
            />
            <Text style={styles.statusSubText} numberOfLines={1}>
              {connectionLabel}
            </Text>
          </View>
        </View>
        {onOpenProfilePhoto ? (
          <TouchableOpacity
            onPress={onOpenProfilePhoto}
            style={styles.avatarIconBtn}
            accessibilityRole="button"
            accessibilityLabel="Open my profile photo"
          >
            {myPhoto ? (
              <Image
                source={{ uri: myPhoto.uri }}
                style={styles.avatarIconImg}
                contentFit="cover"
              />
            ) : (
              <Ionicons name="person-outline" size={17} color="#FF9CD0" />
            )}
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          onPress={() => void onOpenDevices()}
          style={styles.devicesChip}
          accessibilityLabel="Manage linked devices"
        >
          <Ionicons name="phone-portrait-outline" size={13.5} color="#E9D5FF" />
          <Text style={styles.devicesChipText}>{Math.max(1, activeDeviceCount)}/5</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onOpenSecurity}
          style={[styles.iconBtn, hasIdentityWarning && styles.warningRing]}
          accessibilityRole="button"
          accessibilityLabel="Open security and safety settings"
        >
          <Ionicons
            name={hasIdentityWarning ? 'warning' : 'shield-checkmark-outline'}
            size={19}
            color={hasIdentityWarning ? '#FCD34D' : '#FF9CD0'}
          />
        </TouchableOpacity>
      </View>

      {/* Clean Search Bar & Capsule Switcher */}
      <View style={styles.searchWrap}>
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={15} color="#B58CB2" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search messages locally…"
              placeholderTextColor="#956F92"
              style={styles.searchInput}
              returnKeyType="search"
            />
            {searchQuery.length > 0 ? (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={16} color="#B58CB2" />
              </TouchableOpacity>
            ) : null}
          </View>
          {connectionState === 'offline' ? (
            <TouchableOpacity onPress={() => void onRetrySync()} style={styles.retryPill}>
              <Ionicons name="refresh" size={13} color="#FDE68A" />
              <Text style={styles.retryPillText}>Sync</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <PillSegmentedTabs
          value={activeTab}
          onChange={setActiveTab}
          palette={SECTION_TAB_PALETTES.messenger}
          height={40}
          accessibilityLabel="Messenger filter tabs"
          items={[
            { id: 'all', label: 'All', count: conversationArchived ? 0 : conversations.length },
            { id: 'unread', label: 'Unread', count: unreadConversationsCount },
            { id: 'archived', label: 'Archived', count: conversationArchived ? 1 : 0 },
          ]}
        />
      </View>

      <FlatList
        data={searchQuery.trim() ? searchResults : []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottomInset + 24, gap: 14 }}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            {/* Clean 4-Tile Sanctuary Shortcut Strip (zero duplicate buttons, zero truncation) */}
            {(onOpenWorld || onOpenCalls || onOpenExtraPanel) ? (
              <View style={styles.quickDock}>
                {onOpenWorld ? (
                  <TouchableOpacity
                    onPress={onOpenWorld}
                    activeOpacity={0.84}
                    style={styles.quickTile}
                  >
                    <View style={[styles.quickBadge, { backgroundColor: 'rgba(244, 114, 182, 0.18)', borderColor: 'rgba(244, 114, 182, 0.42)' }]}>
                      {partnerMood ? (
                        <Text style={{ fontSize: 15 }}>{partnerMood.emoji}</Text>
                      ) : (
                        <Ionicons name="sparkles-outline" size={16} color="#FF9CD0" />
                      )}
                    </View>
                    <Text style={styles.quickTileLabel} numberOfLines={1}>World</Text>
                  </TouchableOpacity>
                ) : null}
                {onOpenCalls ? (
                  <TouchableOpacity
                    onPress={onOpenCalls}
                    activeOpacity={0.84}
                    style={styles.quickTile}
                  >
                    <View style={[styles.quickBadge, { backgroundColor: 'rgba(94, 234, 212, 0.16)', borderColor: 'rgba(94, 234, 212, 0.38)' }]}>
                      <Ionicons name="call-outline" size={16} color="#5EEAD4" />
                    </View>
                    <Text style={styles.quickTileLabel} numberOfLines={1}>Calls</Text>
                  </TouchableOpacity>
                ) : null}
                {onOpenExtraPanel ? (
                  <TouchableOpacity
                    onPress={onOpenExtraPanel}
                    activeOpacity={0.84}
                    style={styles.quickTile}
                  >
                    <View style={[styles.quickBadge, { backgroundColor: 'rgba(192, 132, 252, 0.18)', borderColor: 'rgba(192, 132, 252, 0.42)' }]}>
                      <Ionicons name="color-palette-outline" size={16} color="#D8B4FE" />
                    </View>
                    <Text style={styles.quickTileLabel} numberOfLines={1}>Tools</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  onPress={() => router.push('/games' as never)}
                  activeOpacity={0.84}
                  style={styles.quickTile}
                >
                  <View style={[styles.quickBadge, { backgroundColor: 'rgba(250, 204, 21, 0.16)', borderColor: 'rgba(250, 204, 21, 0.42)' }]}>
                    <Ionicons name="game-controller-outline" size={16} color="#FDE68A" />
                  </View>
                  <Text style={styles.quickTileLabel} numberOfLines={1}>Games</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* One-Time Personal Display Name Prompt for Paired Device */}
            {canRegisterPairedName ? (
              <LinearGradient
                colors={['rgba(217, 45, 138, 0.22)', 'rgba(88, 28, 135, 0.25)']}
                style={styles.namePromptCard}
              >
                <View style={styles.rowGap}>
                  <Ionicons name="person-circle-outline" size={22} color="#FF9CD0" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.namePromptTitle}>Choose Your Device Name</Text>
                    <Text style={styles.namePromptDesc}>
                      This name shows on your messages and in the linked devices list. You can change it later in Security settings. “Anup” is reserved for the primary device.
                    </Text>
                  </View>
                </View>
                <View style={styles.nameInputRow}>
                  <TextInput
                    value={nameInput}
                    onChangeText={(t) => {
                      setNameInput(t);
                      if (nameError) setNameError(null);
                    }}
                    placeholder="Enter your name (e.g. Arya)"
                    placeholderTextColor="#A67FA2"
                    maxLength={32}
                    style={styles.namePromptInput}
                  />
                  <TouchableOpacity
                    disabled={savingName || !nameInput.trim()}
                    onPress={() => void handleSaveInitialName()}
                    style={[
                      styles.namePromptSave,
                      (!nameInput.trim() || savingName) && { opacity: 0.5 },
                    ]}
                  >
                    <Text style={styles.namePromptSaveText}>
                      {savingName ? 'Saving…' : 'Save Name'}
                    </Text>
                  </TouchableOpacity>
                </View>
                {nameError ? (
                  <Text style={{ color: '#FCA5A5', fontSize: 12, lineHeight: 16 }}>
                    {nameError}
                  </Text>
                ) : null}
              </LinearGradient>
            ) : null}

            {/* Identity Key Change Banner */}
            {hasIdentityWarning ? (
              <TouchableOpacity onPress={onOpenSecurity} style={styles.identityWarnBanner}>
                <Ionicons name="warning" size={18} color="#FDE68A" />
                <Text style={styles.identityWarnText}>
                  Partner’s Signal safety number changed. Tap here to verify keys before messaging.
                </Text>
              </TouchableOpacity>
            ) : null}

            {/* Paired-Device Stacked Chat List (only active paired devices shown) */}
            {!isLoaded ? (
              <View style={styles.emptyCard}>
                <ActivityIndicator color="#FF72B6" />
                <Text style={styles.emptyText}>Decrypting private vault inbox…</Text>
              </View>
            ) : !searchQuery.trim() && showConversationCard ? (
              visibleConversations.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name={activeTab === 'unread' ? 'checkmark-done-circle-outline' : 'chatbubbles-outline'}
                    size={28}
                    color="#9F789B"
                  />
                  <Text style={styles.emptyTitle}>
                    {activeTab === 'unread' ? 'All caught up' : 'No paired devices yet'}
                  </Text>
                  <Text style={styles.emptyText}>
                    {activeTab === 'unread'
                      ? 'No unread messages from your paired devices right now.'
                      : 'Open the device chip above to pair another phone. Only active paired devices appear here.'}
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  <View style={styles.pairedSectionHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Ionicons name="shield-checkmark" size={12} color="#5EEAD4" />
                      <Text style={styles.pairedSectionTitle}>
                        PAIRED DEVICES ONLY ({conversations.length})
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => void onOpenDevices()}>
                      <Text style={styles.pairedSectionManage}>Manage {Math.max(1, activeDeviceCount)}/5</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.chatListContainer}>
                    {visibleConversations.map((conv, rowIdx) => {
                      const convOnline =
                        Boolean(conv.author.isOnline) || isPartnerRecentlyActive(conv.author.signalLastSeenAt);
                      const convInitials =
                        conv.name
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((p) => p[0]?.toUpperCase() ?? '')
                          .join('') || 'AA';
                      const convPreview = buildPreviewLine(
                        conv.latestMessage,
                        myDeviceId,
                        conv.isLegacyPartner ? chatDraft : '',
                        conv.isLegacyPartner && partnerTyping,
                        hidePreview,
                      );
                      const isLastRow = rowIdx === visibleConversations.length - 1;
                      const badgeText = conv.slotLabel || (conv.author.role === 'primary' ? 'Primary' : 'Paired');
                      return (
                        <TouchableOpacity
                          key={conv.deviceId}
                          activeOpacity={0.82}
                          onPress={() => onOpenChat(conv.deviceId)}
                          style={[styles.chatRow, !isLastRow && styles.chatRowDivider]}
                          accessibilityRole="button"
                          accessibilityLabel={`Open conversation with ${conv.name} (${badgeText})`}
                        >
                          <View style={styles.avatarWrap}>
                            <View style={[styles.avatarRing, convOnline && styles.avatarRingOnline]}>
                              <LinearGradient
                                colors={
                                  conv.isLegacyPartner
                                    ? ['#FF4B9E', '#A855F7']
                                    : ['#7E22CE', '#3B0764']
                                }
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={styles.avatarCircle}
                              >
                                {conv.isLegacyPartner && partnerPhoto ? (
                                  <Image
                                    source={{ uri: partnerPhoto }}
                                    style={{ width: '100%', height: '100%', borderRadius: 999 }}
                                    contentFit="cover"
                                  />
                                ) : (
                                  <Text style={styles.avatarText}>{convInitials}</Text>
                                )}
                              </LinearGradient>
                            </View>
                            <View
                              style={[
                                styles.presenceDot,
                                { backgroundColor: convOnline ? '#5EEAD4' : '#7E5A82' },
                              ]}
                            />
                          </View>

                          <View style={styles.chatRowBody}>
                            <View style={styles.cardTopRow}>
                              <View style={styles.nameBadgeRow}>
                                <Text numberOfLines={1} style={styles.partnerName}>
                                  {conv.name}
                                </Text>
                                <View style={styles.deviceSlotBadge}>
                                  <Text style={styles.deviceSlotBadgeText}>{badgeText}</Text>
                                </View>
                                {conversationPinned && conv.isLegacyPartner ? (
                                  <Ionicons name="pin" size={12} color="#FDE68A" />
                                ) : null}
                                {conversationMuted && conv.isLegacyPartner ? (
                                  <Ionicons name="notifications-off-outline" size={12} color="#A67FA2" />
                                ) : null}
                              </View>
                              <Text
                                style={[
                                  styles.timestampText,
                                  conv.unreadCount > 0 && { color: '#FF69B4', fontWeight: '700' },
                                ]}
                              >
                                {conv.latestMessage ? formatInboxTime(conv.latestMessage.clientCreatedAt) : 'New'}
                              </Text>
                            </View>

                            <View style={styles.cardBottomRow}>
                              <Text numberOfLines={1} style={styles.previewText}>
                                {convPreview.isDraft ? (
                                  <Text style={styles.draftTag}>{convPreview.prefix}</Text>
                                ) : convPreview.prefix ? (
                                  <Text style={styles.youTag}>{convPreview.prefix}</Text>
                                ) : null}
                                {convPreview.text}
                              </Text>
                              {conv.unreadCount > 0 ? (
                                <View
                                  style={[
                                    styles.unreadBadge,
                                    conversationMuted && conv.isLegacyPartner && { backgroundColor: '#5B3D6B' },
                                  ]}
                                >
                                  <Text style={styles.unreadText}>
                                    {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                                  </Text>
                                </View>
                              ) : null}
                            </View>

                            <View style={styles.cardFooterRow}>
                              <View style={styles.e2eeTag}>
                                <Ionicons name="lock-closed" size={9.5} color="#5EEAD4" />
                                <Text style={styles.e2eeTagText}>
                                  {conv.isLegacyPartner && partnerSubtitle
                                    ? partnerSubtitle
                                    : convOnline
                                      ? 'Active now · Signal E2EE'
                                      : 'Signal E2EE'}
                                  {conv.fingerprintSuffix ? ` · #${conv.fingerprintSuffix}` : ''}
                                </Text>
                              </View>
                              <View style={styles.cardActionsRow}>
                                {conv.canCall && onStartVoiceCall ? (
                                  <TouchableOpacity
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      onStartVoiceCall();
                                    }}
                                    style={styles.quickCallBtn}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Voice call ${conv.name}`}
                                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                  >
                                    <Ionicons name="call" size={12.5} color="#5EEAD4" />
                                  </TouchableOpacity>
                                ) : null}
                                {conv.canCall && onStartVideoCall ? (
                                  <TouchableOpacity
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      onStartVideoCall();
                                    }}
                                    style={styles.quickCallBtn}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Video call ${conv.name}`}
                                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                  >
                                    <Ionicons name="videocam" size={12.5} color="#FF9CD0" />
                                  </TouchableOpacity>
                                ) : null}
                                {conversationArchived && conv.isLegacyPartner ? (
                                  <TouchableOpacity
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      onToggleArchived(false);
                                    }}
                                    style={styles.unarchiveLink}
                                  >
                                    <Text style={styles.unarchiveText}>Unarchive</Text>
                                  </TouchableOpacity>
                                ) : null}
                              </View>
                            </View>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )
            ) : !searchQuery.trim() ? (
              <View style={styles.emptyCard}>
                <Ionicons
                  name={activeTab === 'archived' ? 'archive-outline' : 'chatbubbles-outline'}
                  size={28}
                  color="#9F789B"
                />
                <Text style={styles.emptyTitle}>
                  {activeTab === 'archived' ? 'No Archived Chats' : 'Conversation Archived'}
                </Text>
                <Text style={styles.emptyText}>
                  {activeTab === 'archived'
                    ? 'Muted or archived conversations stay hidden here while remaining encrypted.'
                    : 'Your private conversation is currently inside Archived.'}
                </Text>
                {activeTab !== 'archived' && conversationArchived ? (
                  <TouchableOpacity
                    onPress={() => setActiveTab('archived')}
                    style={styles.openArchivedBtn}
                  >
                    <Text style={styles.openArchivedText}>View Archived</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {searchQuery.trim() ? (
              <Text style={styles.searchHeading}>
                {searchResults.length} encrypted local match{searchResults.length === 1 ? '' : 'es'}
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const mine = Boolean(myDeviceId && item.senderDeviceId === myDeviceId);
          const partnerDeviceId = resolveChatPartnerDeviceId(item, myDeviceId, legacyPartnerDeviceId);
          const partnerLabel = partnerDeviceId
            ? conversations.find((c) => c.deviceId === partnerDeviceId)?.name ?? partnerName
            : partnerName;
          return (
            <TouchableOpacity
              onPress={() => onOpenChat(partnerDeviceId ?? undefined, item.id)}
              style={styles.searchHitCard}
            >
              <View style={styles.cardTopRow}>
                <Text style={styles.searchHitAuthor}>
                  {mine ? resolvedMyName || 'You' : partnerLabel}
                </Text>
                <Text style={styles.timestampText}>{formatInboxTime(item.clientCreatedAt)}</Text>
              </View>
              <Text numberOfLines={2} style={styles.searchHitBody}>
                {item.text || item.attachment?.fileName}
              </Text>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          searchQuery.trim() ? (
            <View style={styles.emptyCard}>
              <Ionicons name="search-outline" size={24} color="#9F789B" />
              <Text style={styles.emptyText}>No matching messages found locally.</Text>
            </View>
          ) : undefined
        }
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 10,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.18)',
  },
  warningRing: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  inboxTitle: {
    fontFamily: SERIF,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: '#FFF8FB',
  },
  avatarIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,156,208,0.35)',
  },
  avatarIconImg: {
    width: 36,
    height: 36,
  },
  statusSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  statusSubText: {
    fontSize: 11,
    color: '#A5E8D8',
  },
  devicesChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(192, 132, 252, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.28)',
  },
  devicesChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#E9D5FF',
  },
  searchWrap: {
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 14,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 10 : 7,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.22)',
  },
  searchInput: {
    flex: 1,
    color: '#FFF4FA',
    fontSize: 13.5,
  },
  quickDock: {
    flexDirection: 'row',
    gap: 8,
  },
  quickTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: 18,
    backgroundColor: 'rgba(28, 10, 48, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.22)',
  },
  quickBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTileLabel: {
    color: '#F3E3F8',
    fontSize: 11.5,
    fontWeight: '700',
  },
  retryPill: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
  },
  retryPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FDE68A',
  },
  namePromptCard: {
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: 'rgba(255, 114, 182, 0.35)',
    gap: 10,
  },
  rowGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  namePromptTitle: {
    color: '#FFF2FA',
    fontSize: 14.5,
    fontWeight: '700',
  },
  namePromptDesc: {
    color: '#DFBEDC',
    fontSize: 12,
    lineHeight: 16,
  },
  nameInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  namePromptInput: {
    flex: 1,
    backgroundColor: 'rgba(13, 3, 24, 0.75)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#FFFFFF',
    fontSize: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  namePromptSave: {
    backgroundColor: '#FF4B9E',
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  namePromptSaveText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
  },
  identityWarnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    borderRadius: 14,
    padding: 12,
  },
  identityWarnText: {
    flex: 1,
    fontSize: 12.5,
    color: '#FDE68A',
    fontWeight: '600',
  },
  pairedSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: 2,
  },
  pairedSectionTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: '#D8B4D8',
  },
  pairedSectionManage: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFD700',
  },
  chatListContainer: {
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#19082E',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.28)',
  },
  chatRow: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  chatRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 182, 222, 0.14)',
  },
  chatRowBody: {
    flex: 1,
    gap: 3,
  },
  deviceSlotBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 215, 0, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.34)',
  },
  deviceSlotBadgeText: {
    color: '#FFD700',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  chatCardGradient: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.34)',
    shadowColor: '#D92D8A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 4,
  },
  chatCard: {
    flexDirection: 'row',
    gap: 14,
    padding: 16,
  },
  avatarWrap: {
    position: 'relative',
    alignSelf: 'flex-start',
  },
  avatarRing: {
    padding: 2,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: 'rgba(244, 114, 182, 0.4)',
  },
  avatarRingOnline: {
    borderColor: 'rgba(94, 234, 212, 0.72)',
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: SERIF,
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  presenceDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#1B092E',
  },
  chatCardBody: {
    flex: 1,
    gap: 5,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  partnerName: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#FFF4FA',
  },
  timestampText: {
    fontSize: 11.5,
    color: '#BA96B7',
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  previewText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#DBC0D8',
  },
  draftTag: {
    color: '#FDE68A',
    fontWeight: '700',
  },
  youTag: {
    color: '#FF9CD0',
    fontWeight: '600',
  },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FF2D8D',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  unreadText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    gap: 8,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickCallBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.24)',
  },
  e2eeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(94, 234, 212, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  e2eeTagText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#8AF0D8',
  },
  signedInAs: {
    fontSize: 11,
    color: '#A784A5',
  },
  unarchiveLink: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: 'rgba(255, 114, 182, 0.18)',
    borderRadius: 8,
  },
  unarchiveText: {
    color: '#FFB2DA',
    fontSize: 11.5,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#160727',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  emptyTitle: {
    color: '#FFEAF5',
    fontSize: 16,
    fontWeight: '700',
  },
  emptyText: {
    color: '#B18CB0',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  openArchivedBtn: {
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 114, 182, 0.2)',
  },
  openArchivedText: {
    color: '#FF9CD0',
    fontWeight: '700',
    fontSize: 13,
  },
  searchHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C7A3C4',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginTop: 4,
  },
  searchHitCard: {
    backgroundColor: '#18082B',
    borderRadius: 16,
    padding: 13,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.16)',
  },
  searchHitAuthor: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FF9CD0',
  },
  searchHitBody: {
    fontSize: 13.5,
    color: '#F5E6F3',
  },
});
