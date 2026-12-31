import React, { memo, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { parseCarromInviteMessage, useOptionalCarrom } from '@/context/CarromContext';
import type { ChatDeliveryStatus, ChatMessageEffectId, LocalChatMessage } from '@/services/sync/privateSpaceModel';
import {
  getChatTheme,
  isCapsuleUnlockedForViewer,
  parseFormattedSegments,
  type ChatWallpaperPreset,
} from './MessengerHelpers';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';

interface MessengerBubbleProps {
  message: LocalChatMessage;
  isMe: boolean;
  senderLabel: string;
  showSenderHeader: boolean;
  isSaved?: boolean;
  selectionMode?: boolean;
  isSelected?: boolean;
  pollVotesByOption?: Record<number, string[]>;
  theme?: ChatWallpaperPreset;
  onLongPress: (message: LocalChatMessage) => void;
  onSwipeReply?: (message: LocalChatMessage) => void;
  onToggleSelect?: (messageId: string) => void;
  onRetry: (messageId: string) => void;
  onPressReplyQuote: (replyToId: string) => void;
  onLoadAttachment: (messageId: string) => Promise<string | null>;
  onOpenImagePreview: (uri: string, caption: string) => void;
  onOpenVideoPreview?: (uri: string, caption: string) => void;
  onReactQuick: (messageId: string, emoji: string) => void;
  onVotePoll?: (pollId: string, optionIdx: number, allowMulti: boolean) => void;
}

function formatTimeShort(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatFileBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function StatusIndicator({ status, seenColor = '#5EEAD4' }: { status: ChatDeliveryStatus; seenColor?: string }) {
  switch (status) {
    case 'read':
      return (
        <View style={styles.statusRow} accessibilityLabel="Message seen">
          <Ionicons name="checkmark-done" size={14} color={seenColor} />
          <Text style={[styles.statusText, { color: seenColor }]}>Seen</Text>
        </View>
      );
    case 'delivered':
      return (
        <View style={styles.statusRow} accessibilityLabel="Message delivered">
          <Ionicons name="checkmark-done" size={14} color="#F2D7EC" />
          <Text style={[styles.statusText, { color: '#F2D7EC' }]}>Delivered</Text>
        </View>
      );
    case 'sent':
      return (
        <View style={styles.statusRow} accessibilityLabel="Message sent to server">
          <Ionicons name="checkmark" size={14} color="#E6C2DE" />
          <Text style={[styles.statusText, { color: '#E6C2DE' }]}>Sent</Text>
        </View>
      );
    case 'sending':
      return (
        <View style={styles.statusRow} accessibilityLabel="Sending encrypted message">
          <Ionicons name="time-outline" size={13} color="#FDE68A" />
          <Text style={[styles.statusText, { color: '#FDE68A' }]}>Sending</Text>
        </View>
      );
    case 'pending':
      return (
        <View style={styles.statusRow} accessibilityLabel="Queued offline">
          <Ionicons name="cloud-offline-outline" size={13} color="#FDE68A" />
          <Text style={[styles.statusText, { color: '#FDE68A' }]}>Queued</Text>
        </View>
      );
    case 'failed':
      return (
        <View style={styles.statusRow} accessibilityLabel="Send failed, tap to retry">
          <Ionicons name="warning-outline" size={13} color="#FCA5A5" />
          <Text style={[styles.statusText, { color: '#FCA5A5', fontWeight: '700' }]}>Failed · Retry</Text>
        </View>
      );
  }
}

function LinkedMessageText({ text, isMe }: { text: string; isMe: boolean }) {
  const segments = useMemo(() => parseFormattedSegments(text), [text]);
  return (
    <Text selectable style={[styles.bodyText, isMe ? styles.bodyTextMe : styles.bodyTextPartner]}>
      {segments.map((seg, idx) => {
        if (seg.type === 'link') {
          return (
            <Text
              key={`${idx}-link`}
              style={styles.linkText}
              onPress={() => {
                void Linking.openURL(seg.value).catch(() => undefined);
              }}
            >
              {seg.value}
            </Text>
          );
        }
        if (seg.type === 'bold') {
          return (
            <Text key={`${idx}-b`} style={{ fontWeight: '800' }}>
              {seg.value}
            </Text>
          );
        }
        if (seg.type === 'italic') {
          return (
            <Text key={`${idx}-i`} style={{ fontStyle: 'italic' }}>
              {seg.value}
            </Text>
          );
        }
        if (seg.type === 'strike') {
          return (
            <Text key={`${idx}-s`} style={{ textDecorationLine: 'line-through', opacity: 0.78 }}>
              {seg.value}
            </Text>
          );
        }
        if (seg.type === 'code') {
          return (
            <Text
              key={`${idx}-c`}
              style={{
                fontFamily: 'monospace',
                backgroundColor: 'rgba(13, 3, 24, 0.45)',
                color: '#FDE68A',
              }}
            >
              {` ${seg.value} `}
            </Text>
          );
        }
        return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
      })}
    </Text>
  );
}

const MESSAGE_EFFECT_META: Record<
  ChatMessageEffectId,
  { badge: string; border: string }
> = {
  hearts: { badge: '❤️ Hearts', border: '#FF6BB5' },
  sparkles: { badge: '✨ Sparkles', border: '#F5D28A' },
  glow: { badge: '🌟 Warm Glow', border: '#FDE047' },
  confetti: { badge: '🎉 Confetti', border: '#38BDF8' },
  anniversary: { badge: '💍 Anniversary', border: '#C084FC' },
};

function MessengerBubbleInner({
  message,
  isMe,
  senderLabel,
  showSenderHeader,
  isSaved,
  selectionMode,
  isSelected,
  pollVotesByOption,
  theme: themeProp,
  onLongPress,
  onSwipeReply,
  onToggleSelect,
  onRetry,
  onPressReplyQuote,
  onLoadAttachment,
  onOpenImagePreview,
  onOpenVideoPreview,
  onReactQuick,
  onVotePoll,
}: MessengerBubbleProps) {
  const theme = themeProp ?? getChatTheme(null);
  const { runWithExternalActivity } = usePrivateAccess();
  const carrom = useOptionalCarrom();
  const [downloadingMedia, setDownloadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const router = useRouter();
  const lastTapRef = useRef(0);
  const heartBurst = useRef(new Animated.Value(0)).current;
  const [showHeartBurst, setShowHeartBurst] = useState(false);

  const carromInvite = useMemo(
    () => (message.text ? parseCarromInviteMessage(message.text) : null),
    [message.text],
  );

  // MUST stay above the `if (message.deletedAt)` early return so React hook order
  // never changes when a message is unsent for everyone (otherwise React throws
  // "Rendered fewer hooks than expected", crashing the root ErrorBoundary and
  // resetting the vault back to the disguised start screen).
  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(Boolean(onSwipeReply) && !selectionMode && !message.deletedAt)
        .activeOffsetX([24, 999])
        .failOffsetY([-12, 12])
        .onEnd((e) => {
          if (e.translationX > 42 && onSwipeReply) {
            runOnJS(onSwipeReply)(message);
          }
        }),
    [message, onSwipeReply, selectionMode],
  );

  const triggerDoubleTapHeart = () => {
    setShowHeartBurst(true);
    heartBurst.setValue(0);
    Animated.sequence([
      Animated.spring(heartBurst, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
      Animated.timing(heartBurst, { toValue: 0, duration: 240, useNativeDriver: true }),
    ]).start(() => setShowHeartBurst(false));
    onReactQuick(message.id, '❤️');
  };

  if (message.deletedAt) {
    return (
      <View style={[styles.row, isMe ? styles.rowMe : styles.rowPartner]}>
        <View style={styles.deletedBubble}>
          <Ionicons name="ban-outline" size={13} color="#A67FA0" />
          <Text style={styles.deletedText}>
            {isMe ? 'You unsent this message' : `${senderLabel} unsent a message`}
          </Text>
        </View>
      </View>
    );
  }

  const attachment = message.attachment;
  const safeMime = (attachment?.mimeType ?? '').toLowerCase();
  const safeExt = (attachment?.fileExtension ?? '').toLowerCase();
  const isImageAttachment =
    attachment &&
    (safeMime.startsWith('image/') ||
      ['jpg', 'jpeg', 'png', 'webp'].includes(safeExt));
  const isVideoAttachment =
    attachment &&
    (message.messageKind === 'video' || safeMime.startsWith('video/'));
  const isVoiceAttachment =
    attachment &&
    (message.messageKind === 'voice' || safeMime.startsWith('audio/'));
  const isStickerMessage = message.messageKind === 'sticker' && isImageAttachment;

  const capsuleUnlocked = isCapsuleUnlockedForViewer(message.capsuleUnlockAt, isMe);

  const handleAttachmentPress = async () => {
    if (!attachment) return;
    setMediaError(null);
    let uri = attachment.localUri ?? null;
    if (!uri) {
      try {
        setDownloadingMedia(true);
        uri = await onLoadAttachment(message.id);
        if (!uri) {
          setMediaError('Could not decrypt attachment.');
          return;
        }
      } catch (err) {
        setMediaError(err instanceof Error ? err.message : 'Attachment decryption failed.');
        return;
      } finally {
        setDownloadingMedia(false);
      }
    }
    if (isImageAttachment) {
      onOpenImagePreview(uri, message.text);
    } else if (isVideoAttachment && onOpenVideoPreview) {
      onOpenVideoPreview(uri, message.text);
    } else {
      await runWithExternalActivity('share', () =>
        Sharing.shareAsync(uri, { mimeType: attachment.mimeType }),
      ).catch(() => {
        Alert.alert('Encrypted File Ready', `Decrypted privately (${attachment.fileName}).`);
      });
    }
  };

  const reactionEntries = Object.entries(message.reactions ?? {}).filter(
    ([, senders]) => senders.length > 0,
  );

  const innerContent = (
    <View style={styles.bubbleInner}>
      {showSenderHeader ? (
        <View style={styles.senderRow}>
          <Text style={[styles.senderName, isMe ? styles.senderNameMe : styles.senderNamePartner]}>
            {senderLabel}
          </Text>
          {message.pinnedAt ? (
            <View style={styles.pinTag}>
              <Ionicons name="pin" size={10} color="#FDE68A" />
              <Text style={styles.pinTagText}>Pinned</Text>
            </View>
          ) : null}
          {isSaved ? (
            <View style={styles.pinTag}>
              <Ionicons name="bookmark" size={10} color="#FDE68A" />
              <Text style={styles.pinTagText}>Saved</Text>
            </View>
          ) : null}
          {message.protocolVersion === 1 ? (
            <Text style={styles.legacyBadge}>Legacy v1</Text>
          ) : null}
        </View>
      ) : null}

      {message.forwardedFrom ? (
        <View style={styles.forwardBadge}>
          <Ionicons name="arrow-redo-outline" size={11} color="#F5D6EA" />
          <Text style={styles.forwardText}>
            Forwarded · {message.forwardedFrom.senderName}
          </Text>
        </View>
      ) : null}

      {message.replyToExcerpt ? (
        <TouchableOpacity
          activeOpacity={0.75}
          disabled={!message.replyToId}
          onPress={() => message.replyToId && onPressReplyQuote(message.replyToId)}
          style={[styles.replyCard, isMe ? styles.replyCardMe : styles.replyCardPartner]}
        >
          <View style={[styles.replyAccentBar, { backgroundColor: theme.accent }]} />
          <Text numberOfLines={2} style={styles.replyExcerpt}>
            {message.replyToExcerpt}
          </Text>
        </TouchableOpacity>
      ) : null}

      {!capsuleUnlocked ? (
        <View style={styles.capsuleLockedBox}>
          <Ionicons name="hourglass-outline" size={18} color="#FDE68A" />
          <Text style={styles.capsuleLockedTxt}>
            Time Capsule · Unlocks on{' '}
            {message.capsuleUnlockAt
              ? new Date(message.capsuleUnlockAt).toLocaleString()
              : 'scheduled date'}
          </Text>
        </View>
      ) : (
        <>
          {attachment && isVoiceAttachment ? (
            <VoiceMessagePlayer
              messageId={message.id}
              localUri={attachment.localUri}
              fileName={attachment.fileName}
              sizeBytes={attachment.sizeBytes}
              isMe={isMe}
              onDecryptAudio={onLoadAttachment}
            />
          ) : attachment ? (
            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => void handleAttachmentPress()}
              style={styles.attachmentWrap}
              accessibilityRole="button"
              accessibilityLabel={
                attachment.localUri
                  ? `Open encrypted ${isVideoAttachment ? 'video' : 'attachment'} ${attachment.fileName}`
                  : `Decrypt attachment ${attachment.fileName}`
              }
            >
              {isImageAttachment && attachment.localUri ? (
                <Image
                  source={{ uri: attachment.localUri }}
                  style={isStickerMessage ? styles.stickerPreview : styles.imagePreview}
                  contentFit={isStickerMessage ? 'contain' : 'cover'}
                  transition={180}
                />
              ) : (
                <View style={styles.encryptedMediaPlaceholder}>
                  {downloadingMedia ? (
                    <ActivityIndicator size="small" color="#FF8EC9" />
                  ) : (
                    <Ionicons
                      name={
                        isVideoAttachment
                          ? 'videocam-outline'
                          : isImageAttachment
                            ? 'image-outline'
                            : 'document-lock-outline'
                      }
                      size={24}
                      color="#FF8EC9"
                    />
                  )}
                  <View style={styles.mediaMetaCol}>
                    <Text numberOfLines={1} style={styles.mediaTitle}>
                      {attachment.fileName}
                    </Text>
                    <Text style={styles.mediaSub}>
                      {downloadingMedia
                        ? 'Decrypting locally & verifying SHA-256…'
                        : `${formatFileBytes(attachment.sizeBytes)} · Tap to decrypt & open`}
                    </Text>
                  </View>
                </View>
              )}
              {mediaError ? <Text style={styles.errorDetailText}>{mediaError}</Text> : null}
            </TouchableOpacity>
          ) : null}

          {message.poll ? (
            <View style={styles.pollBox}>
              <Text style={styles.pollQuestion}>{message.poll.question}</Text>
              {message.poll.options.map((opt, idx) => {
                const voters = pollVotesByOption?.[idx] ?? [];
                const totalVotes = Object.values(pollVotesByOption ?? {}).reduce(
                  (acc, list) => acc + list.length,
                  0,
                );
                const pct = totalVotes > 0 ? Math.round((voters.length / totalVotes) * 100) : 0;
                return (
                  <TouchableOpacity
                    key={`${idx}-${opt}`}
                    onPress={() =>
                      onVotePoll?.(message.poll!.id, idx, Boolean(message.poll?.allowMultiple))
                    }
                    style={styles.pollOption}
                  >
                    <View style={[styles.pollBar, { width: `${pct}%` }]} />
                    <Text style={styles.pollOptionTxt}>{opt}</Text>
                    <Text style={styles.pollVoteCount}>
                      {voters.length} ({pct}%)
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {message.contactCard ? (
            <TouchableOpacity
              onPress={() => {
                const target = message.contactCard?.phone || message.contactCard?.name || '';
                if (target) {
                  void Clipboard.setStringAsync(target);
                  Alert.alert('Copied Contact Info', target);
                }
              }}
              style={styles.contactCard}
            >
              <Ionicons name="person-circle-outline" size={26} color="#FF9CD0" />
              <View style={{ flex: 1 }}>
                <Text style={styles.contactName}>{message.contactCard.name}</Text>
                {message.contactCard.phone ? (
                  <Text style={styles.contactMeta}>{message.contactCard.phone}</Text>
                ) : null}
                {message.contactCard.note ? (
                  <Text style={styles.contactMeta}>{message.contactCard.note}</Text>
                ) : null}
              </View>
              <Ionicons name="copy-outline" size={16} color="#E5CBE3" />
            </TouchableOpacity>
          ) : null}

          {message.postcard ? (
            message.postcard.templateId?.startsWith('flower-gift:') ? (
              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => {
                  const giftId = message.postcard?.templateId.slice('flower-gift:'.length);
                  if (giftId && /^[a-zA-Z0-9_-]{3,40}$/.test(giftId)) {
                    router.push({ pathname: '/flower-studio', params: { giftId } } as unknown as Href);
                  } else {
                    router.push('/flower-studio' as Href);
                  }
                }}
              >
                <LinearGradient colors={['#391538', '#7E1752']} style={styles.postcardBox}>
                  <Text style={styles.postcardEyebrow}>🌸 BLOOMING BOUQUET GIFT</Text>
                  <Text style={styles.postcardTitle}>{message.postcard.title}</Text>
                  <Text style={styles.postcardBody}>{message.postcard.body}</Text>
                  <Text style={[styles.postcardEyebrow, { marginTop: 6, color: '#FFD6EB' }]}>
                    Tap to Watch Bloom & Save →
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            ) : (
              <LinearGradient
                colors={
                  message.postcard.templateId === 'velvet-gold'
                    ? ['#3B1B10', '#6B3410']
                    : message.postcard.templateId === 'lavender-mist'
                      ? ['#241447', '#3E1C6A']
                      : ['#460B2F', '#7E1752']
                }
                style={styles.postcardBox}
              >
                <Text style={styles.postcardEyebrow}>DIGITAL POSTCARD</Text>
                <Text style={styles.postcardTitle}>{message.postcard.title}</Text>
                <Text style={styles.postcardBody}>{message.postcard.body}</Text>
              </LinearGradient>
            )
          ) : null}

          {carromInvite ? (
            <View style={styles.carromInviteBox}>
              <View style={styles.carromInviteHeader}>
                <View style={styles.carromMiniCoin} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.carromInviteEyebrow}>
                    {carromInvite.game === 'ludo'
                      ? 'LUDO KING INVITE'
                      : carromInvite.game === 'snakes'
                        ? 'SNAKES & LADDERS INVITE'
                        : carromInvite.game === 'rope'
                          ? 'PULL THE ROPE INVITE'
                          : carromInvite.game === 'dots'
                            ? 'DOTS & BOXES INVITE'
                            : carromInvite.game === 'connect4'
                              ? 'CONNECT 4 INVITE'
                              : carromInvite.game === 'cardmatch'
                                ? 'MEMORY CARDS INVITE'
                                : carromInvite.game === 'tictactoe'
                                  ? 'TIC-TAC-TOE INVITE'
                                  : carromInvite.game === 'airhockey'
                                    ? 'AIR HOCKEY INVITE'
                                    : carromInvite.game === 'chess'
                                      ? 'CHESS INVITE'
                                      : 'CARROM INVITATION'}
                  </Text>
                  <Text style={styles.carromInviteTitle}>{carromInvite.label}</Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  if (carrom && !isMe && !carrom.inviteBusy) {
                    carrom.acceptIncomingInvite({
                      inviteId: carromInvite.matchId,
                      matchId: carromInvite.matchId,
                      game: carromInvite.game,
                      mode: carromInvite.mode,
                      subMode: carromInvite.subMode,
                      label: carromInvite.label,
                      fromDeviceId: message.senderDeviceId,
                      fromName: senderLabel,
                      sentAtMs: Date.now(),
                    });
                  }
                }}
                disabled={isMe || Boolean(carrom?.inviteBusy)}
                style={[styles.carromJoinBtn, (isMe || carrom?.inviteBusy) && { opacity: 0.65 }]}
              >
                {carrom?.inviteBusy && !isMe ? (
                  <>
                    <ActivityIndicator size="small" color="#062012" />
                    <Text style={[styles.carromJoinBtnText, { color: '#062012' }]}>Joining…</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="game-controller" size={14} color={isMe ? '#E9EDEF' : '#062012'} />
                    <Text style={[styles.carromJoinBtnText, isMe && { color: '#E9EDEF' }]}>
                      {isMe ? 'Invite Sent' : 'Accept & Play'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : message.decryptionError ? (
            <View style={styles.decryptWarningBox}>
              <Ionicons name="lock-closed-outline" size={14} color="#FDE68A" />
              <Text style={styles.decryptWarningText}>{message.decryptionError}</Text>
            </View>
          ) : message.text && !message.poll && !message.contactCard && !message.postcard ? (
            <LinkedMessageText text={message.text} isMe={isMe} />
          ) : null}
        </>
      )}

      <View style={styles.metaFooter}>
        <View style={styles.metaLeft}>
          <Text style={[styles.timeText, isMe ? styles.timeTextMe : styles.timeTextPartner]}>
            {formatTimeShort(message.clientCreatedAt)}
          </Text>
          {message.effect && MESSAGE_EFFECT_META[message.effect] ? (
            <Text style={[styles.editedLabel, { color: MESSAGE_EFFECT_META[message.effect].border, fontWeight: '800' }]}>
              · {MESSAGE_EFFECT_META[message.effect].badge}
            </Text>
          ) : null}
          {message.editedAt ? (
            <Text style={[styles.editedLabel, isMe ? styles.timeTextMe : styles.timeTextPartner]}>
              · Edited
            </Text>
          ) : null}
        </View>
        {isMe ? (
          <TouchableOpacity
            disabled={message.localStatus !== 'failed'}
            onPress={() => onRetry(message.id)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <StatusIndicator status={message.localStatus} seenColor={theme.seenColor} />
          </TouchableOpacity>
        ) : (
          <Ionicons
            name={message.protocolVersion === 2 ? 'shield-checkmark' : 'lock-closed-outline'}
            size={11}
            color={message.protocolVersion === 2 ? '#8AF0D8' : '#B992B5'}
          />
        )}
      </View>

      {isMe && message.localStatus === 'failed' ? (
        <TouchableOpacity
          onPress={() => onRetry(message.id)}
          style={[styles.retryBanner, { flexDirection: 'row', alignItems: 'center', gap: 5 }]}
          accessibilityRole="button"
          accessibilityLabel="Retry sending message"
        >
          <Ionicons name="refresh-circle" size={14} color="#FDE68A" />
          <Text style={styles.retryBannerText}>
            {message.lastError ? `${message.lastError} · Tap to retry` : 'Failed to send · Tap to retry'}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <GestureDetector gesture={panGesture}>
      <View
        style={[
          styles.row,
          isMe ? styles.rowMe : styles.rowPartner,
          isSelected && styles.rowSelected,
        ]}
      >
        <Pressable
          onPress={() => {
            if (selectionMode && onToggleSelect) {
              onToggleSelect(message.id);
              return;
            }
            const now = Date.now();
            if (now - lastTapRef.current < 280) {
              lastTapRef.current = 0;
              triggerDoubleTapHeart();
            } else {
              lastTapRef.current = now;
            }
          }}
          onLongPress={() => onLongPress(message)}
          delayLongPress={240}
          style={({ pressed }) => [
            styles.bubbleShell,
            isMe ? styles.bubbleShellMe : styles.bubbleShellPartner,
            {
              borderColor:
                message.effect && MESSAGE_EFFECT_META[message.effect]
                  ? MESSAGE_EFFECT_META[message.effect].border
                  : theme.bubbleBorder,
              borderWidth: message.effect ? 1.5 : undefined,
            },
            pressed && { opacity: 0.92 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${senderLabel} at ${formatTimeShort(message.clientCreatedAt)}: ${message.text || 'Attachment'}`}
          accessibilityHint="Double tap to heart, swipe right to reply, or long press for reactions"
        >
          {isStickerMessage && attachment?.localUri ? (
            <View style={{ padding: 4 }}>{innerContent}</View>
          ) : isMe ? (
            <LinearGradient
              colors={theme.myBubbleColors}
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.gradientFill}
            >
              {innerContent}
            </LinearGradient>
          ) : (
            <LinearGradient
              colors={theme.partnerBubbleColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.partnerSurface}
            >
              {innerContent}
            </LinearGradient>
          )}
          {showHeartBurst && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.heartBurstWrap,
                {
                  opacity: heartBurst,
                  transform: [
                    { scale: heartBurst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.35] }) },
                  ],
                },
              ]}
            >
              <Text style={styles.heartBurstText}>❤️</Text>
            </Animated.View>
          )}
        </Pressable>

        {reactionEntries.length > 0 ? (
          <View style={[styles.reactionBar, isMe ? styles.reactionBarMe : styles.reactionBarPartner]}>
            {reactionEntries.map(([emoji, senders]) => (
              <TouchableOpacity
                key={emoji}
                onPress={() => onReactQuick(message.id, emoji)}
                style={[styles.reactionPill, { borderColor: theme.bubbleBorder }]}
                accessibilityLabel={`Reaction ${emoji}, ${senders.length}`}
              >
                <Text style={styles.reactionEmoji}>{emoji}</Text>
                {senders.length > 1 ? (
                  <Text style={styles.reactionCount}>{senders.length}</Text>
                ) : null}
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

export const MessengerBubble = memo(MessengerBubbleInner);

const styles = StyleSheet.create({
  row: {
    marginVertical: 4,
    paddingHorizontal: 14,
    width: '100%',
  },
  rowMe: {
    alignItems: 'flex-end',
  },
  rowPartner: {
    alignItems: 'flex-start',
  },
  heartBurstWrap: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginLeft: -18,
    marginTop: -18,
  },
  heartBurstText: {
    fontSize: 34,
  },
  carromInviteBox: {
    minWidth: 215,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.24)',
    borderWidth: 1,
    borderColor: 'rgba(244, 201, 122, 0.42)',
    gap: 9,
  },
  carromInviteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  carromMiniCoin: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#DC2626',
    borderWidth: 2.5,
    borderColor: '#FDE68A',
  },
  carromInviteEyebrow: {
    color: '#F4C97A',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  carromInviteTitle: {
    color: '#FFF8ED',
    fontSize: 14.5,
    fontWeight: '800',
  },
  carromJoinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#10B981',
  },
  carromJoinBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '900',
  },
  bubbleShell: {
    maxWidth: '86%',
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 0,
  },
  bubbleShellMe: {
    borderBottomRightRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.22)',
  },
  bubbleShellPartner: {
    borderBottomLeftRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.20)',
  },
  gradientFill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  partnerSurface: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleInner: {
    gap: 5,
  },
  senderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  senderName: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.25,
  },
  senderNameMe: {
    color: '#FFE0F1',
  },
  senderNamePartner: {
    color: '#FF9CD0',
  },
  pinTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(253, 230, 138, 0.14)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 8,
  },
  pinTagText: {
    fontSize: 10,
    color: '#FDE68A',
    fontWeight: '600',
  },
  legacyBadge: {
    fontSize: 10,
    color: '#D5B2D2',
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
  },
  replyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 11,
  },
  replyCardMe: {
    backgroundColor: 'rgba(13, 0, 24, 0.26)',
  },
  replyCardPartner: {
    backgroundColor: 'rgba(255, 114, 182, 0.1)',
  },
  replyAccentBar: {
    width: 2.5,
    alignSelf: 'stretch',
    borderRadius: 2,
    backgroundColor: '#FF8EC9',
  },
  replyExcerpt: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    color: '#F8DDF0',
  },
  attachmentWrap: {
    marginTop: 2,
  },
  imagePreview: {
    width: 224,
    height: 224,
    borderRadius: 14,
    backgroundColor: '#130522',
  },
  encryptedMediaPlaceholder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(12, 2, 24, 0.35)',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 142, 201, 0.22)',
  },
  mediaMetaCol: {
    flex: 1,
    gap: 2,
  },
  mediaTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFF2FA',
  },
  mediaSub: {
    fontSize: 11,
    color: '#D8B7D4',
  },
  decryptWarningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderRadius: 10,
    padding: 8,
  },
  decryptWarningText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
    color: '#FDE68A',
  },
  bodyText: {
    fontSize: 15.5,
    lineHeight: 22,
  },
  bodyTextMe: {
    color: '#FFFFFF',
  },
  bodyTextPartner: {
    color: '#FCEEF7',
  },
  linkText: {
    color: '#93E6FF',
    textDecorationLine: 'underline',
  },
  metaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeText: {
    fontSize: 10.5,
  },
  timeTextMe: {
    color: 'rgba(255, 224, 241, 0.78)',
  },
  timeTextPartner: {
    color: '#B58EB0',
  },
  editedLabel: {
    fontSize: 10.5,
    fontStyle: 'italic',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  statusText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  retryBanner: {
    marginTop: 4,
    backgroundColor: 'rgba(127, 29, 29, 0.45)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  retryBannerText: {
    fontSize: 11,
    color: '#FECACA',
  },
  errorDetailText: {
    marginTop: 4,
    fontSize: 11,
    color: '#FCA5A5',
  },
  deletedBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.14)',
    backgroundColor: 'rgba(22, 8, 38, 0.85)',
  },
  deletedText: {
    fontSize: 12.5,
    fontStyle: 'italic',
    color: '#A67FA0',
  },
  reactionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: -6,
    paddingHorizontal: 4,
  },
  reactionBarMe: {
    justifyContent: 'flex-end',
  },
  reactionBarPartner: {
    justifyContent: 'flex-start',
  },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#25113D',
    borderWidth: 1,
    borderColor: 'rgba(255, 142, 201, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  reactionEmoji: {
    fontSize: 12.5,
  },
  reactionCount: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFE3F2',
  },
  rowSelected: {
    backgroundColor: 'rgba(217, 45, 138, 0.16)',
    borderRadius: 14,
  },
  forwardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    opacity: 0.85,
  },
  forwardText: {
    fontSize: 10.5,
    fontStyle: 'italic',
    color: '#F5D6EA',
  },
  stickerPreview: {
    width: 150,
    height: 150,
    borderRadius: 16,
  },
  capsuleLockedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
  },
  capsuleLockedTxt: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '600',
  },
  pollBox: {
    gap: 6,
    minWidth: 215,
    paddingVertical: 4,
  },
  pollQuestion: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  pollOption: {
    position: 'relative',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  pollBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(94, 234, 212, 0.25)',
  },
  pollOptionTxt: {
    color: '#FFF4FA',
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  pollVoteCount: {
    color: '#5EEAD4',
    fontSize: 11.5,
    fontWeight: '700',
    marginLeft: 8,
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 205,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(13, 3, 24, 0.32)',
  },
  contactName: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  contactMeta: {
    color: '#E5CBE3',
    fontSize: 11.5,
  },
  postcardBox: {
    minWidth: 215,
    padding: 14,
    borderRadius: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 224, 241, 0.3)',
  },
  postcardEyebrow: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  postcardTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  postcardBody: {
    color: '#FFEBF6',
    fontSize: 13.5,
    lineHeight: 19,
  },
});
