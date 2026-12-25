import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useOptionalCarrom } from '@/context/CarromContext';
import { describeMatchStage } from '@/services/games/matchStateMachine';

/**
 * Shared lobby banner showing live authoritative outgoing invite state
 * (Sending → Delivered → Accepted → Launching) across all 8 multiplayer games,
 * with a live elapsed timer and Retry button so it never looks frozen.
 */
export function GameInviteStatusBar() {
  const arcade = useOptionalCarrom();
  const out = arcade?.outgoingInvite ?? null;
  const matchStage = arcade?.matchStage ?? 'IDLE';
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!out) {
      setElapsedSec(0);
      return;
    }
    const started = out.sentAtMs || Date.now();
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [out]);

  if (!arcade) return null;

  const isLaunching =
    matchStage === 'BOTH_PLAYERS_JOINED' ||
    matchStage === 'BOTH_PLAYERS_READY' ||
    matchStage === 'ACCEPTED' ||
    matchStage === 'MATCH_CREATED';

  const stageText = out
    ? describeMatchStage(matchStage, true) || 'Waiting for partner to accept…'
    : null;

  return (
    <View style={styles.stack}>
      {out && (
        <View style={styles.waitingCard}>
          {isLaunching ? (
            <ActivityIndicator size="small" color="#4ADE80" />
          ) : (
            <Ionicons name="radio" size={16} color="#FDE047" />
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.waitingTitle} numberOfLines={1}>{stageText}</Text>
            <Text style={styles.waitingSub} numberOfLines={1}>
              {out.label ?? out.game?.toUpperCase() ?? 'GAME'} · {elapsedSec}s
            </Text>
          </View>
          {isLaunching && elapsedSec >= 4 && (
            <TouchableOpacity
              onPress={() => void arcade.refreshAuthoritativeInvites()}
              style={styles.retryBtn}
            >
              <Ionicons name="refresh" size={13} color="#052E16" />
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => arcade.cancelOutgoingInvite()} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}
      {arcade.inviteFeedback && !out && (
        <View style={styles.feedbackBar}>
          <Ionicons name="sparkles" size={14} color="#FDE047" />
          <Text style={styles.feedbackText}>{arcade.inviteFeedback}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  waitingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
    borderWidth: 1.5,
    borderColor: '#FDE047',
  },
  waitingTitle: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' },
  waitingSub: { color: '#FEF08A', fontSize: 10.5, fontWeight: '700' },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#4ADE80',
  },
  retryText: { color: '#052E16', fontSize: 11, fontWeight: '900' },
  cancelBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#991B1B',
  },
  cancelText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  feedbackBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1,
    borderColor: 'rgba(253,224,71,0.5)',
  },
  feedbackText: { color: '#FEF3C7', fontSize: 12, fontWeight: '700', flex: 1 },
});
