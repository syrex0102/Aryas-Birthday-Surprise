import React, { memo, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import type { ChatDeliveryStatus, LocalChatMessage } from '@/services/sync/privateSpaceModel';
import { isCapsuleUnlockedForViewer, parseFormattedSegments } from './MessengerHelpers';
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

const URL_REGEX = /(https?:\/\/[^\s]+)/gi;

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

function StatusIndicator({ status }: { status: ChatDeliveryStatus }) {
  switch (status) {
    case 'read':
      return (
        <View style={styles.statusRow} accessibilityLabel="Message seen">
          <Ionicons name="checkmark-done" size={14} color="#5EEAD4" />
          <Text style={[styles.statusText, { color: '#5EEAD4' }]}>Seen</Text>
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

function MessengerBubbleInner({
  message,
  isMe,
  senderLabel,
  showSenderHeader,
  isSaved,
  selectionMode,
  isSelected,
  pollVotesByOption,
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
  const { runWithExternalActivity } = usePrivateAccess();
  const [downloadingMedia, setDownloadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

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
  const isImageAttachment =
    attachment &&
    (attachment.mimeType.startsWith('image/') ||
      ['jpg', 'jpeg', 'png', 'webp'].includes(attachment.fileExtension.toLowerCase()));
  const isVideoAttachment =
    attachment &&
    (message.messageKind === 'video' || attachment.mimeType.startsWith('video/'));
  const isVoiceAttachment =
    attachment &&
    (message.messageKind === 'voice' || attachment.mimeType.startsWith('audio/'));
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

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(Boolean(onSwipeReply) && !selectionMode)
        .activeOffsetX([24, 999])
        .failOffsetY([-12, 12])
        .onEnd((e) => {
          if (e.translationX > 42 && onSwipeReply) {
            runOnJS(onSwipeReply)(message);
          }
        }),
    [message, onSwipeReply, selectionMode],
  );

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
          <View style={styles.replyAccentBar} />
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
          ) : null}

          {message.decryptionError ? (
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
            <StatusIndicator status={message.localStatus} />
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
            }
          }}
          onLongPress={() => onLongPress(message)}
          delayLongPress={240}
          style={({ pressed }) => [
            styles.bubbleShell,
            isMe ? styles.bubbleShellMe : styles.bubbleShellPartner,
            pressed && { opacity: 0.92 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${senderLabel} at ${formatTimeShort(message.clientCreatedAt)}: ${message.text || 'Attachment'}`}
          accessibilityHint="Swipe right to reply, or long press for reactions, save, forward, edit, or pin"
        >
          {isStickerMessage && attachment?.localUri ? (
            <View style={{ padding: 4 }}>{innerContent}</View>
          ) : isMe ? (
            <LinearGradient
              colors={['#E11D74', '#A2166E', '#6E146B']}
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.gradientFill}
            >
              {innerContent}
            </LinearGradient>
          ) : (
            <LinearGradient
              colors={['#251042', '#17092B']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.partnerSurface}
            >
              {innerContent}
            </LinearGradient>
          )}
        </Pressable>

        {reactionEntries.length > 0 ? (
          <View style={[styles.reactionBar, isMe ? styles.reactionBarMe : styles.reactionBarPartner]}>
            {reactionEntries.map(([emoji, senders]) => (
              <TouchableOpacity
                key={emoji}
                onPress={() => onReactQuick(message.id, emoji)}
                style={styles.reactionPill}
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
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 2,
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
