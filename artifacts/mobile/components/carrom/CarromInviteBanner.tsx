import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useOptionalCarrom, type ArcadeInviteGame } from '@/context/CarromContext';
import { CARROM_MODES } from '@/services/carrom/carromEngine';
import { isActiveMatchHandshake } from '@/services/games/matchStateMachine';

const GAME_META: Record<
  ArcadeInviteGame,
  {
    title: string;
    color: string;
    icon: keyof typeof Ionicons.glyphMap;
    gradient: [string, string, string];
  }
> = {
  carrom: {
    title: 'CARROM INVITE',
    color: '#F4C97A',
    icon: 'disc',
    gradient: ['#3E1F10', '#1E0E14', '#140724'],
  },
  ludo: {
    title: 'LUDO INVITE',
    color: '#25D366',
    icon: 'cube',
    gradient: ['#123524', '#0F1B33', '#090D16'],
  },
  snakes: {
    title: 'SNAKES & LADDERS',
    color: '#38BDF8',
    icon: 'trending-up',
    gradient: ['#3B0764', '#0F294E', '#090D16'],
  },
  rope: {
    title: 'PULL THE ROPE',
    color: '#FB7185',
    icon: 'flash',
    gradient: ['#9F1239', '#1E1B4B', '#090D16'],
  },
  dots: {
    title: 'DOTS & BOXES',
    color: '#FACC15',
    icon: 'grid',
    gradient: ['#0C4A6E', '#1E293B', '#090D16'],
  },
  connect4: {
    title: 'CONNECT 4',
    color: '#F59E0B',
    icon: 'apps',
    gradient: ['#1E3A8A', '#312E81', '#090D16'],
  },
  cardmatch: {
    title: 'MEMORY CARDS',
    color: '#E879F9',
    icon: 'albums',
    gradient: ['#6B21A8', '#831843', '#140724'],
  },
  tictactoe: {
    title: 'TIC-TAC-TOE',
    color: '#2DD4BF',
    icon: 'close-circle',
    gradient: ['#0F766E', '#134E4A', '#071F21'],
  },
  airhockey: {
    title: 'AIR HOCKEY',
    color: '#38BDF8',
    icon: 'disc-outline',
    gradient: ['#0C4A6E', '#1E1B4B', '#090D16'],
  },
  chess: {
    title: 'CHESS',
    color: '#FDE68A',
    icon: 'grid-outline',
    gradient: ['#451A03', '#1C1917', '#090D16'],
  },
};

/**
 * Global floating game invitation banner shown anywhere in the app when your
 * partner invites you to play ANY of the 8 authoritative multiplayer games.
 */
export function CarromInviteBanner() {
  const insets = useSafeAreaInsets();
  const carrom = useOptionalCarrom();
  const invite = carrom?.incomingInvite ?? null;
  const slideAnim = useRef(new Animated.Value(-160)).current;

  useEffect(() => {
    Animated.spring(slideAnim, {
      toValue: invite ? 0 : -200,
      friction: 8,
      tension: 70,
      useNativeDriver: true,
    }).start();
  }, [invite, slideAnim]);

  if (!invite || !carrom) return null;

  const game: ArcadeInviteGame = invite.game ?? 'carrom';
  const meta = GAME_META[game];
  const modeInfo = CARROM_MODES.find((m) => m.id === invite.mode) ?? CARROM_MODES[0];
  const waitingForSync =
    carrom.inviteBusy ||
    (isActiveMatchHandshake(carrom.matchStage) &&
      carrom.matchStage !== 'INVITATION_SENT' &&
      carrom.matchStage !== 'INVITATION_RECEIVED');

  const pillText =
    game === 'ludo'
      ? invite.subMode === 'team_couples'
        ? 'TEAM 2V2'
        : invite.subMode === 'team_mixed'
          ? 'MIXED 2V2'
          : invite.subMode === 'ffa4'
            ? '4-PLAYER'
            : 'DUEL 1V1'
      : game === 'snakes'
        ? invite.subMode === 'ffa4'
          ? '4-PLAYER'
          : 'DUEL 1V1'
        : game === 'rope'
          ? 'ONLINE 1V1'
          : game === 'dots'
            ? `${Math.max(3, (Number(invite.subMode) || 6) - 1)}×${Math.max(3, (Number(invite.subMode) || 6) - 1)} GRID`
            : game === 'carrom'
              ? modeInfo.title.toUpperCase()
              : (invite.subMode?.toUpperCase() || 'ONLINE 1V1');

  const pillColor = game === 'carrom' ? modeInfo.accent : meta.color;

  return (
    <Animated.View
      style={[
        styles.wrap,
        {
          top: Math.max(insets.top, 12) + 6,
          transform: [{ translateY: slideAnim }],
        },
      ]}
      pointerEvents="box-none"
    >
      <LinearGradient colors={meta.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.iconBadge}>
            {game === 'carrom' ? (
              <View style={styles.miniQueen} />
            ) : (
              <Ionicons name={meta.icon} size={22} color="#1E293B" />
            )}
          </View>
          <View style={styles.textCol}>
            <View style={styles.badgeRow}>
              <Text style={styles.eyebrow}>{meta.title}</Text>
              <View style={[styles.modePill, { borderColor: pillColor }]}>
                <Text style={[styles.modePillText, { color: pillColor }]}>{pillText}</Text>
              </View>
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {waitingForSync
                ? 'Syncing match with partner…'
                : `${invite.fromName} invited you to play!`}
            </Text>
          </View>
        </View>

        <View style={styles.btnRow}>
          <TouchableOpacity
            disabled={waitingForSync}
            onPress={() => carrom.declineIncomingInvite()}
            style={[styles.declineBtn, waitingForSync && { opacity: 0.45 }]}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel={`Decline ${meta.title}`}
          >
            <Ionicons name="close" size={16} color="#FCA5A5" />
            <Text style={styles.declineText}>Decline</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={waitingForSync}
            onPress={() => carrom.acceptIncomingInvite(invite)}
            style={styles.acceptBtnOuter}
            activeOpacity={0.86}
            accessibilityRole="button"
            accessibilityLabel={`Accept ${meta.title} and join game`}
          >
            <LinearGradient
              colors={['#25D366', '#128C4A']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.acceptBtn}
            >
              {waitingForSync ? (
                <>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.acceptText}>Waiting Ready…</Text>
                </>
              ) : (
                <>
                  <Ionicons name="game-controller" size={15} color="#FFFFFF" />
                  <Text style={styles.acceptText}>Accept &amp; Play</Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 9999,
    elevation: 28,
  },
  card: {
    borderRadius: 22,
    padding: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(244, 201, 122, 0.58)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.48,
    shadowRadius: 22,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#F3D6A4',
    borderWidth: 2,
    borderColor: '#5B2E16',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniQueen: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#DC2626',
    borderWidth: 2,
    borderColor: '#FDE68A',
  },
  textCol: {
    flex: 1,
    gap: 3,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrow: {
    color: '#F4C97A',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1,
  },
  modePill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  modePillText: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  title: {
    color: '#FFF9F0',
    fontSize: 15,
    fontWeight: '800',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  declineBtn: {
    flex: 1,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(252,165,165,0.34)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  declineText: {
    color: '#FECACA',
    fontSize: 13,
    fontWeight: '700',
  },
  acceptBtnOuter: {
    flex: 1.5,
    borderRadius: 13,
    overflow: 'hidden',
  },
  acceptBtn: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  acceptText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});
