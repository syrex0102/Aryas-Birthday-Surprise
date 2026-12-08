import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import * as Haptics from 'expo-haptics';
import AppIcon from '@/components/AppIcon';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  resolveOutgoingChatStatus,
  type ChatDeliveryStatus,
  type LocalChatMessage,
} from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function formatMessageTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDayDivider(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function getStatusDisplay(status: ChatDeliveryStatus): { label: string; color: string } {
  switch (status) {
    case 'read':
      return { label: 'Read ✓✓', color: '#5EEAD4' };
    case 'delivered':
      return { label: 'Delivered ✓✓', color: '#E2C6DE' };
    case 'sent':
      return { label: 'Sent ✓', color: '#D3AACB' };
    case 'sending':
      return { label: 'Sending…', color: '#F5D28A' };
    case 'failed':
      return { label: 'Tap to retry', color: '#FCA5A5' };
    default:
      return { label: 'Queued offline', color: '#FDE68A' };
  }
}

function MessengerContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    identity,
    connectionState,
    connectionLabel,
    chatMessages,
    hasMoreOlderChat,
    partnerTyping,
    authorsByDeviceId,
    myDisplayName,
    privacyHideHomePreview,
    sendChatMessage,
    retryChatMessage,
    deleteChatMessage,
    loadEarlierChat,
    markMessengerActive,
    notifyTyping,
    setMyDisplayName,
    setPrivacyHideHomePreview,
    clearLocalSpaceCache,
    syncNow,
    getAuthorInfo,
  } = usePrivateSpace();

  const [composerText, setComposerText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: string; excerpt: string } | null>(null);
  const [privacySheetOpen, setPrivacySheetOpen] = useState(false);
  const [penNameInput, setPenNameInput] = useState(myDisplayName ?? '');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const listRef = useRef<FlatList<LocalChatMessage> | null>(null);
  const nearBottomRef = useRef(true);
  const typingClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPenNameInput(myDisplayName ?? '');
  }, [myDisplayName]);

  useFocusEffect(
    useCallback(() => {
      markMessengerActive(true);
      void syncNow({ silent: true });
      const pollId = setInterval(() => {
        void syncNow({ silent: true });
      }, 9000);
      return () => {
        clearInterval(pollId);
        markMessengerActive(false);
        notifyTyping(false);
      };
    }, [markMessengerActive, notifyTyping, syncNow]),
  );

  useEffect(() => {
    if (nearBottomRef.current && chatMessages.length > 0) {
      const id = setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 80);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [chatMessages.length]);

  const myDeviceId = identity?.deviceId ?? null;

  const handleChangeText = useCallback(
    (value: string) => {
      setComposerText(value);
      if (typingClearTimerRef.current) {
        clearTimeout(typingClearTimerRef.current);
      }
      if (value.trim().length > 0) {
        notifyTyping(true);
        typingClearTimerRef.current = setTimeout(() => {
          notifyTyping(false);
          typingClearTimerRef.current = null;
        }, 2500);
      } else {
        notifyTyping(false);
      }
    },
    [notifyTyping],
  );

  const handleSend = useCallback(async () => {
    const trimmed = composerText.trim();
    if (!trimmed) return;
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    const targetReply = replyTarget;
    setComposerText('');
    setReplyTarget(null);
    nearBottomRef.current = true;
    await sendChatMessage(trimmed, targetReply);
  }, [composerText, replyTarget, sendChatMessage]);

  const handleLoadEarlier = useCallback(async () => {
    if (loadingOlder) return;
    setLoadingOlder(true);
    try {
      await loadEarlierChat();
    } finally {
      setLoadingOlder(false);
    }
  }, [loadEarlierChat, loadingOlder]);

  const handleBubbleLongPress = useCallback(
    (msg: LocalChatMessage) => {
      if (msg.deletedAt) return;
      const isMe = Boolean(myDeviceId && msg.senderDeviceId === myDeviceId);
      const actions: { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void }[] = [
        {
          text: 'Reply',
          onPress: () => {
            setReplyTarget({
              id: msg.id,
              excerpt: msg.text.slice(0, 72),
            });
          },
        },
      ];
      if (isMe && msg.localStatus === 'failed') {
        actions.push({
          text: 'Retry Sending',
          onPress: () => void retryChatMessage(msg.id),
        });
      }
      if (isMe) {
        actions.push({
          text: 'Unsend Message',
          style: 'destructive',
          onPress: () => void deleteChatMessage(msg.id),
        });
      }
      actions.push({ text: 'Cancel', style: 'cancel' });
      Alert.alert('Message Options', undefined, actions);
    },
    [deleteChatMessage, myDeviceId, retryChatMessage],
  );

  const renderMessageItem = useCallback(
    ({ item, index }: { item: LocalChatMessage; index: number }) => {
      const isMe = Boolean(myDeviceId && item.senderDeviceId === myDeviceId);
      const prev = index > 0 ? chatMessages[index - 1] : null;
      const currentDay = formatDayDivider(item.clientCreatedAt);
      const prevDay = prev ? formatDayDivider(prev.clientCreatedAt) : null;
      const showDayBanner = currentDay !== prevDay;
      const author = getAuthorInfo(item.senderDeviceId, item.senderRole);
      const status = resolveOutgoingChatStatus(item, myDeviceId);
      const statusMeta = getStatusDisplay(status);

      return (
        <View>
          {showDayBanner && (
            <View style={styles.dayDividerWrap}>
              <Text style={styles.dayDividerText}>{currentDay}</Text>
            </View>
          )}
          <View style={[styles.bubbleRow, isMe ? styles.bubbleRowRight : styles.bubbleRowLeft]}>
            <Pressable
              onLongPress={() => handleBubbleLongPress(item)}
              onPress={() => {
                if (isMe && item.localStatus === 'failed') {
                  void retryChatMessage(item.id);
                }
              }}
              style={[
                styles.bubbleCard,
                isMe ? styles.bubbleCardSelf : styles.bubbleCardPartner,
                item.deletedAt ? styles.bubbleCardDeleted : null,
              ]}
            >
              {isMe && !item.deletedAt && (
                <LinearGradient
                  colors={['rgba(232, 34, 134, 0.88)', 'rgba(138, 18, 124, 0.92)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              )}

              {!isMe && (
                <Text style={styles.partnerSenderLabel}>{author.label}</Text>
              )}

              {item.replyToExcerpt && !item.deletedAt && (
                <View style={styles.replyQuoteBox}>
                  <Text numberOfLines={2} style={styles.replyQuoteText}>
                    {item.replyToExcerpt}
                  </Text>
                </View>
              )}

              <Text style={[styles.bubbleText, item.deletedAt && styles.bubbleDeletedText]}>
                {item.deletedAt ? 'Message unsent' : item.text}
              </Text>

              <View style={styles.bubbleMetaRow}>
                <Text style={styles.bubbleTime}>{formatMessageTime(item.clientCreatedAt)}</Text>
                {isMe && !item.deletedAt && (
                  <Text style={[styles.bubbleStatus, { color: statusMeta.color }]}>
                    {statusMeta.label}
                  </Text>
                )}
              </View>
            </Pressable>
          </View>
        </View>
      );
    },
    [chatMessages, getAuthorInfo, handleBubbleLongPress, myDeviceId, retryChatMessage],
  );

  const pairedDevicesList = useMemo(
    () => Object.values(authorsByDeviceId),
    [authorsByDeviceId],
  );

  return (
    <LinearGradient colors={['#150223', '#0D0018', '#08000E']} style={styles.root}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to home"
        >
          <AppIcon name="chevron-left" size={22} color="#F5D28A" />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Private Sanctuary Chat</Text>
          <View style={styles.headerStatusRow}>
            <AppIcon
              name={connectionState === 'offline' ? 'wifi-off' : 'lock'}
              size={11}
              color={connectionState === 'synced' ? '#5EEAD4' : '#F5D28A'}
            />
            <Text style={styles.headerStatusText}>
              {partnerTyping ? 'Partner is typing…' : `${connectionLabel} · Tink AEAD`}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={() => setPrivacySheetOpen(true)}
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Encryption details and privacy controls"
        >
          <AppIcon name="shield" size={18} color="#F5D28A" />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior="padding"
        style={styles.flexContainer}
        keyboardVerticalOffset={0}
      >
        <FlatList
          ref={listRef}
          data={chatMessages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessageItem}
          contentContainerStyle={styles.listContent}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            nearBottomRef.current =
              contentOffset.y + layoutMeasurement.height >= contentSize.height - 90;
          }}
          scrollEventThrottle={32}
          ListHeaderComponent={
            <View style={styles.listHeaderWrap}>
              <View style={styles.e2eeInfoBanner}>
                <AppIcon name="shield" size={14} color="#5EEAD4" />
                <Text style={styles.e2eeInfoText}>
                  Messages are encrypted on your device before leaving it. Only your paired vault phones hold the decryption key.
                </Text>
              </View>
              {hasMoreOlderChat && (
                <TouchableOpacity
                  onPress={() => void handleLoadEarlier()}
                  disabled={loadingOlder}
                  style={styles.loadEarlierBtn}
                >
                  <Text style={styles.loadEarlierText}>
                    {loadingOlder ? 'Loading earlier messages…' : 'Load Earlier Messages'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={styles.emptyIconCircle}>
                <AppIcon name="message-circle" size={26} color="#F5D28A" />
              </View>
              <Text style={styles.emptyTitle}>End-to-End Encrypted Line Open</Text>
              <Text style={styles.emptySub}>
                Say hello here. Messages send right away when paired online or queue safely encrypted until connectivity returns.
              </Text>
            </View>
          }
        />

        {/* Composer */}
        <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {replyTarget && (
            <View style={styles.replyBanner}>
              <View style={styles.replyBannerAccent} />
              <View style={styles.replyBannerBody}>
                <Text style={styles.replyBannerLabel}>Replying to</Text>
                <Text numberOfLines={1} style={styles.replyBannerExcerpt}>
                  {replyTarget.excerpt}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setReplyTarget(null)} hitSlop={8}>
                <AppIcon name="x" size={16} color="#CFA1BE" />
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.inputRow}>
            <TextInput
              value={composerText}
              onChangeText={handleChangeText}
              placeholder="Write an encrypted message…"
              placeholderTextColor="#95648A"
              multiline
              maxLength={4000}
              style={styles.composerInput}
            />
            <TouchableOpacity
              onPress={() => void handleSend()}
              disabled={composerText.trim().length === 0}
              activeOpacity={0.84}
              accessibilityRole="button"
              accessibilityLabel="Send encrypted message"
              style={[
                styles.sendBtn,
                composerText.trim().length === 0 && styles.sendBtnDisabled,
              ]}
            >
              <AppIcon name="send" size={17} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Encryption Verification & Privacy Controls Modal */}
      {privacySheetOpen && (
        <Modal
          visible
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setPrivacySheetOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <LinearGradient
              colors={['#260638', '#12021C']}
              style={[styles.privacySheet, { paddingBottom: insets.bottom + 20 }]}
            >
              <View style={styles.privacyHeader}>
                <Text style={styles.privacyTitle}>Privacy & E2EE Keys</Text>
                <TouchableOpacity
                  onPress={() => setPrivacySheetOpen(false)}
                  style={styles.headerBtn}
                >
                  <AppIcon name="x" size={18} color="#F5D28A" />
                </TouchableOpacity>
              </View>

              <View style={styles.privacyCard}>
                <Text style={styles.privacyCardLabel}>Your Chat & Diary Name</Text>
                <View style={styles.penNameRow}>
                  <TextInput
                    value={penNameInput}
                    onChangeText={setPenNameInput}
                    placeholder="Display name (e.g. Arya or Anup)"
                    placeholderTextColor="#8B5A7E"
                    style={styles.penNameInput}
                    maxLength={32}
                  />
                  <TouchableOpacity
                    onPress={() => void setMyDisplayName(penNameInput)}
                    style={styles.penNameSaveBtn}
                  >
                    <Text style={styles.penNameSaveText}>Save</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.privacyToggleRow}>
                <View style={styles.privacyToggleCol}>
                  <Text style={styles.privacyToggleTitle}>Hide Previews on Home</Text>
                  <Text style={styles.privacyToggleSub}>
                    Mask message snippets on the Home screen card while keeping unread count.
                  </Text>
                </View>
                <Switch
                  value={privacyHideHomePreview}
                  onValueChange={setPrivacyHideHomePreview}
                  trackColor={{ false: '#3E1C4D', true: '#FF1493' }}
                  thumbColor="#FFF6FA"
                />
              </View>

              <View style={styles.privacyCard}>
                <Text style={styles.privacyCardLabel}>Verified Vault Key Fingerprints</Text>
                {identity && (
                  <Text style={styles.fingerprintLine}>
                    This Device ({identity.role}): {identity.fingerprint}
                  </Text>
                )}
                {pairedDevicesList
                  .filter((dev) => dev.deviceId !== myDeviceId)
                  .map((dev) => (
                    <Text key={dev.deviceId} style={styles.fingerprintLine}>
                      {dev.displayName || `${dev.role} partner`}: {dev.fingerprint}
                    </Text>
                  ))}
              </View>

              <TouchableOpacity
                onPress={() => {
                  Alert.alert(
                    'Clear Local Encrypted Cache?',
                    'This clears locally cached chat/diary items and re-fetches encrypted records cleanly from your synced vault.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Clear & Re-sync',
                        style: 'destructive',
                        onPress: () => {
                          setPrivacySheetOpen(false);
                          void clearLocalSpaceCache();
                        },
                      },
                    ],
                  );
                }}
                style={styles.clearCacheBtn}
              >
                <Text style={styles.clearCacheText}>Clear Local Message Cache & Re-sync</Text>
              </TouchableOpacity>
            </LinearGradient>
          </View>
        </Modal>
      )}
    </LinearGradient>
  );
}

export default function MessengerScreen() {
  return (
    <PrivateContentGate>
      <MessengerContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flexContainer: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(245, 210, 138, 0.22)',
    gap: 10,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    color: '#FFF6FA',
    fontSize: 16.5,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  headerStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  headerStatusText: {
    color: '#D5B0CB',
    fontSize: 11,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 6,
  },
  listHeaderWrap: {
    gap: 10,
    marginBottom: 10,
  },
  e2eeInfoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(94, 234, 212, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(94, 234, 212, 0.28)',
  },
  e2eeInfoText: {
    flex: 1,
    color: '#D5F6EE',
    fontSize: 11.5,
    lineHeight: 16,
  },
  loadEarlierBtn: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.3)',
  },
  loadEarlierText: {
    color: '#F5D28A',
    fontSize: 12,
    fontWeight: '700',
  },
  dayDividerWrap: {
    alignItems: 'center',
    marginVertical: 10,
  },
  dayDividerText: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    color: '#C8A3BF',
    fontSize: 11,
    fontWeight: '700',
  },
  bubbleRow: {
    flexDirection: 'row',
    marginVertical: 3,
  },
  bubbleRowRight: {
    justifyContent: 'flex-end',
  },
  bubbleRowLeft: {
    justifyContent: 'flex-start',
  },
  bubbleCard: {
    maxWidth: '82%',
    minWidth: 96,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 9,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  bubbleCardSelf: {
    borderColor: 'rgba(255, 190, 224, 0.42)',
    borderBottomRightRadius: 6,
  },
  bubbleCardPartner: {
    backgroundColor: 'rgba(48, 12, 68, 0.88)',
    borderColor: 'rgba(245, 210, 138, 0.30)',
    borderBottomLeftRadius: 6,
  },
  bubbleCardDeleted: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  partnerSenderLabel: {
    color: '#F5D28A',
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 3,
  },
  replyQuoteBox: {
    borderLeftWidth: 2,
    borderLeftColor: '#F5D28A',
    paddingLeft: 8,
    marginBottom: 6,
    paddingVertical: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
    borderRadius: 6,
  },
  replyQuoteText: {
    color: '#F5D8E9',
    fontSize: 11.5,
  },
  bubbleText: {
    color: '#FFF7FB',
    fontSize: 14.5,
    lineHeight: 20,
  },
  bubbleDeletedText: {
    color: '#A784A0',
    fontStyle: 'italic',
    fontSize: 13,
  },
  bubbleMetaRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
  },
  bubbleTime: {
    color: 'rgba(255, 234, 245, 0.72)',
    fontSize: 10,
    fontWeight: '600',
  },
  bubbleStatus: {
    fontSize: 10,
    fontWeight: '700',
  },
  emptyWrap: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 20, 147, 0.14)',
  },
  emptyTitle: {
    color: '#F5D28A',
    fontSize: 17,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  emptySub: {
    color: '#D5B0CB',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  composerWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(245, 210, 138, 0.22)',
    backgroundColor: 'rgba(18, 3, 28, 0.96)',
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 8,
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  replyBannerAccent: {
    width: 3,
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#F5D28A',
  },
  replyBannerBody: {
    flex: 1,
  },
  replyBannerLabel: {
    color: '#F5D28A',
    fontSize: 10.5,
    fontWeight: '800',
  },
  replyBannerExcerpt: {
    color: '#EBD3E4',
    fontSize: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 21,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.28)',
    color: '#FFFFFF',
    fontSize: 14.5,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FF1493',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 0, 14, 0.85)',
    justifyContent: 'flex-end',
  },
  privacySheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 18,
    paddingHorizontal: 20,
    gap: 14,
    borderTopWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.35)',
  },
  privacyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  privacyTitle: {
    color: '#FFF6FA',
    fontSize: 18,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  privacyCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.22)',
    gap: 8,
  },
  privacyCardLabel: {
    color: '#F5D28A',
    fontSize: 12,
    fontWeight: '800',
  },
  penNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  penNameInput: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    color: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  penNameSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#FF1493',
  },
  penNameSaveText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  privacyToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.22)',
  },
  privacyToggleCol: {
    flex: 1,
    gap: 3,
  },
  privacyToggleTitle: {
    color: '#FFF6FA',
    fontSize: 13.5,
    fontWeight: '700',
  },
  privacyToggleSub: {
    color: '#CBA2BF',
    fontSize: 11.5,
    lineHeight: 16,
  },
  fingerprintLine: {
    color: '#E5C3DA',
    fontSize: 11.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  clearCacheBtn: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(239, 68, 68, 0.42)',
  },
  clearCacheText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '700',
  },
});
