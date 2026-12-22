import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import type { LocalChatMessage } from '@/services/sync/privateSpaceModel';

export const POPUP_QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '👍', '🔥'] as const;

const EXPANDED_EMOJIS = [
  '🥰', '😘', '😍', '🥺', '✨', '🫶', '💖', '💯',
  '🎉', '👏', '🤝', '😎', '🤩', '😇', '🤗', '💫',
  '🌸', '🌙', '🫂', '😅', '🤯', '😭', '😡', '👀',
] as const;

export interface PopupMenuAction {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
  onPress: () => void;
}

interface ReactionPopupModalProps {
  message: LocalChatMessage | null;
  isMe: boolean;
  myDeviceId: string | null;
  senderLabel: string;
  actions: PopupMenuAction[];
  onReact: (messageId: string, emoji: string) => void;
  onClose: () => void;
}

/**
 * Instagram / WhatsApp style floating emoji reaction bar + elevated message preview
 * + sleek context action sheet triggered on message long-press.
 */
export function ReactionPopupModal({
  message,
  isMe,
  myDeviceId,
  senderLabel,
  actions,
  onReact,
  onClose,
}: ReactionPopupModalProps) {
  const [showMoreEmojis, setShowMoreEmojis] = useState(false);
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const barScale = useRef(new Animated.Value(0.6)).current;
  const barTranslateY = useRef(new Animated.Value(18)).current;
  const menuTranslateY = useRef(new Animated.Value(22)).current;
  const emojiScales = useRef(POPUP_QUICK_REACTIONS.map(() => new Animated.Value(0.3))).current;

  useEffect(() => {
    if (!message) {
      setShowMoreEmojis(false);
      return;
    }
    setShowMoreEmojis(false);
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    }

    backdropOpacity.setValue(0);
    barScale.setValue(0.6);
    barTranslateY.setValue(18);
    menuTranslateY.setValue(22);
    emojiScales.forEach((s) => s.setValue(0.3));

    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.spring(barScale, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }),
      Animated.spring(barTranslateY, { toValue: 0, friction: 7, tension: 85, useNativeDriver: true }),
      Animated.spring(menuTranslateY, { toValue: 0, friction: 8, tension: 80, useNativeDriver: true }),
      Animated.stagger(
        26,
        emojiScales.map((s) =>
          Animated.spring(s, { toValue: 1, friction: 5, tension: 110, useNativeDriver: true }),
        ),
      ),
    ]).start();
  }, [backdropOpacity, barScale, barTranslateY, emojiScales, menuTranslateY, message]);

  if (!message) return null;

  const handleSelectEmoji = (emoji: string) => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    onReact(message.id, emoji);
    onClose();
  };

  const previewText = message.text?.trim()
    ? message.text
    : message.attachment
      ? `📎 ${message.attachment.fileName}`
      : 'Message';

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.anchorCol,
            isMe ? styles.alignEnd : styles.alignStart,
          ]}
          pointerEvents="box-none"
        >
          {/* Floating WhatsApp / Instagram Emoji Pill Bar */}
          <Animated.View
            style={[
              styles.reactionPillBar,
              {
                transform: [{ scale: barScale }, { translateY: barTranslateY }],
              },
            ]}
          >
            {POPUP_QUICK_REACTIONS.map((emoji, idx) => {
              const reactedByMe = Boolean(
                myDeviceId && message.reactions?.[emoji]?.includes(myDeviceId),
              );
              return (
                <Animated.View
                  key={emoji}
                  style={{ transform: [{ scale: emojiScales[idx] }] }}
                >
                  <TouchableOpacity
                    onPress={() => handleSelectEmoji(emoji)}
                    activeOpacity={0.72}
                    style={[
                      styles.emojiBtn,
                      reactedByMe && styles.emojiBtnSelected,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`React with ${emoji}`}
                  >
                    <Text style={styles.emojiTxt}>{emoji}</Text>
                  </TouchableOpacity>
                </Animated.View>
              );
            })}
            <TouchableOpacity
              onPress={() => setShowMoreEmojis((v) => !v)}
              activeOpacity={0.75}
              style={[styles.plusBtn, showMoreEmojis && styles.plusBtnActive]}
              accessibilityRole="button"
              accessibilityLabel="More emoji reactions"
            >
              <Ionicons
                name={showMoreEmojis ? 'close' : 'add'}
                size={20}
                color="#E9EDEF"
              />
            </TouchableOpacity>
          </Animated.View>

          {/* Optional Expanded Emoji Picker */}
          {showMoreEmojis && (
            <View style={styles.expandedTray}>
              <ScrollView contentContainerStyle={styles.expandedGrid} showsVerticalScrollIndicator={false}>
                {EXPANDED_EMOJIS.map((emoji) => {
                  const reactedByMe = Boolean(
                    myDeviceId && message.reactions?.[emoji]?.includes(myDeviceId),
                  );
                  return (
                    <TouchableOpacity
                      key={emoji}
                      onPress={() => handleSelectEmoji(emoji)}
                      style={[styles.expandedBtn, reactedByMe && styles.emojiBtnSelected]}
                    >
                      <Text style={styles.expandedEmoji}>{emoji}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Elevated Message Preview Bubble */}
          <View
            style={[
              styles.previewBubble,
              isMe ? styles.previewBubbleMe : styles.previewBubblePartner,
            ]}
          >
            {!isMe && <Text style={styles.previewSender}>{senderLabel}</Text>}
            <Text style={styles.previewText} numberOfLines={5}>
              {previewText}
            </Text>
          </View>

          {/* Sleek Instagram / WhatsApp Context Menu */}
          <Animated.View
            style={[
              styles.menuCard,
              { transform: [{ translateY: menuTranslateY }] },
            ]}
          >
            {actions.map((action, idx) => (
              <TouchableOpacity
                key={action.key}
                activeOpacity={0.7}
                onPress={() => {
                  onClose();
                  action.onPress();
                }}
                style={[
                  styles.menuRow,
                  idx < actions.length - 1 && styles.menuRowDivider,
                ]}
              >
                <Text
                  style={[
                    styles.menuLabel,
                    action.destructive && styles.menuLabelDestructive,
                  ]}
                >
                  {action.label}
                </Text>
                <Ionicons
                  name={action.icon}
                  size={19}
                  color={action.destructive ? '#FB7185' : '#D1D7DB'}
                />
              </TouchableOpacity>
            ))}
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 10, 14, 0.78)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  anchorCol: {
    width: '100%',
    gap: 10,
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  alignStart: {
    alignItems: 'flex-start',
  },
  reactionPillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#251042',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 3,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.34)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.48,
    shadowRadius: 18,
    elevation: 18,
  },
  emojiBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiBtnSelected: {
    backgroundColor: 'rgba(255, 20, 147, 0.28)',
  },
  emojiTxt: {
    fontSize: 23,
  },
  plusBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  plusBtnActive: {
    backgroundColor: 'rgba(255, 20, 147, 0.38)',
  },
  expandedTray: {
    maxHeight: 158,
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#1A082E',
    borderRadius: 20,
    padding: 8,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.28)',
  },
  expandedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 4,
  },
  expandedBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedEmoji: {
    fontSize: 22,
  },
  previewBubble: {
    maxWidth: '86%',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 226, 0.24)',
  },
  previewBubbleMe: {
    backgroundColor: '#A2166E',
    borderBottomRightRadius: 5,
  },
  previewBubblePartner: {
    backgroundColor: '#251042',
    borderBottomLeftRadius: 5,
  },
  previewSender: {
    color: '#FF9CD0',
    fontSize: 11.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  previewText: {
    color: '#FFF2FA',
    fontSize: 15,
    lineHeight: 21,
  },
  menuCard: {
    width: 248,
    backgroundColor: '#1A082E',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.28)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 16,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12.5,
  },
  menuRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.09)',
  },
  menuLabel: {
    color: '#E9EDEF',
    fontSize: 14.5,
    fontWeight: '500',
  },
  menuLabelDestructive: {
    color: '#FB7185',
    fontWeight: '600',
  },
});
