import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppIcon, { type AppIconName } from '@/components/AppIcon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSanctuaryPrefs } from '@/services/privacy/SanctuaryVaultAndPrefs';
import { resolveAccentDef } from '@/services/privacy/sanctuaryPrefsModel';
import {
  dismissInAppNotification,
  markInAppNotificationRead,
  pushInAppNotification,
  subscribeInAppNotifications,
  type InAppNotificationPayload,
} from '@/services/notifications/inAppNotificationBus';

const AUTO_HIDE_MS = 4600;

/**
 * Custom rose-plum in-app notification banner preserving Android system push delivery
 * while giving foreground notifications, Listen Together updates, and Gallery shares
 * clear read state, icons, and instant tap-through navigation.
 */
export function InAppNotificationHost() {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const prefs = useSanctuaryPrefs();
  const accent = resolveAccentDef(prefs.accentColorId);

  const [active, setActive] = useState<InAppNotificationPayload | null>(null);
  const slideAnim = useRef(new Animated.Value(-96)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastShownIdRef = useRef<string | null>(null);

  useEffect(() => {
    const unsubBus = subscribeInAppNotifications((items) => {
      const topUnread = items.find((n) => !n.read) ?? null;
      if (!topUnread) {
        setActive(null);
        return;
      }
      if (topUnread.id !== lastShownIdRef.current) {
        lastShownIdRef.current = topUnread.id;
        setActive(topUnread);
      }
    });

    const subExpo = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as {
        type?: string;
      } | null;
      if (data?.type === 'call_dismiss') return;
      const route =
        data?.type === 'game_invite'
          ? '/games'
          : data?.type === 'chat_message' || data?.type === 'incoming_call'
            ? '/messenger'
            : undefined;
      const icon: AppIconName =
        data?.type === 'game_invite'
          ? 'grid'
          : data?.type === 'incoming_call'
            ? 'phone'
            : 'message-circle';
      pushInAppNotification({
        title: notification.request.content.title ?? 'Private Update',
        body: notification.request.content.body ?? 'Open to view securely.',
        icon,
        route,
      });
    });

    return () => {
      unsubBus();
      subExpo.remove();
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    if (timerRef.current) clearTimeout(timerRef.current);

    if (reduceMotion) {
      slideAnim.setValue(0);
      opacityAnim.setValue(1);
    } else {
      slideAnim.setValue(-76);
      opacityAnim.setValue(0);
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();
    }

    timerRef.current = setTimeout(() => {
      markInAppNotificationRead(active.id);
    }, AUTO_HIDE_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [active, opacityAnim, reduceMotion, slideAnim]);

  if (!active) return null;

  const badgeColor = active.accentColor ?? accent.primary;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        {
          top: Math.max(insets.top, 8) + 6,
          opacity: opacityAnim,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <Pressable
        onPress={() => {
          const targetRoute = active.route;
          markInAppNotificationRead(active.id);
          if (targetRoute) {
            router.push(targetRoute as never);
          }
        }}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={`${active.title}: ${active.body}`}
      >
        <LinearGradient
          colors={['rgba(38, 10, 56, 0.96)', 'rgba(18, 4, 30, 0.98)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.iconCircle, { backgroundColor: `${badgeColor}26`, borderColor: `${badgeColor}66` }]}>
          <AppIcon name={active.icon ?? 'heart-filled'} size={16} color={badgeColor} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <View style={styles.topLine}>
            <View style={[styles.unreadDot, { backgroundColor: badgeColor }]} />
            <Text numberOfLines={1} style={styles.title}>{active.title}</Text>
          </View>
          <Text numberOfLines={2} style={styles.body}>{active.body}</Text>
        </View>
        <TouchableOpacity
          onPress={() => dismissInAppNotification(active.id)}
          hitSlop={10}
          style={styles.dismissBtn}
          accessibilityLabel="Dismiss notification"
        >
          <AppIcon name="x" size={14} color="#D9B4CF" />
        </TouchableOpacity>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 999,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 228, 0.34)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 12,
    elevation: 8,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unreadDot: { width: 6, height: 6, borderRadius: 3 },
  title: { color: '#FFF6FA', fontSize: 13, fontWeight: '800', flex: 1 },
  body: { color: '#DFBED5', fontSize: 11.5, lineHeight: 15 },
  dismissBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
