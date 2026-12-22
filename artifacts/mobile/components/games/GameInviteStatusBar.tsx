import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useOptionalCarrom } from '@/context/CarromContext';
import { describeMatchStage } from '@/services/games/matchStateMachine';

/**
 * Shared lobby banner showing live authoritative outgoing invite state
 * (Sending → Delivered → Accepted → Match Created → Both Ready → Launching)
 * across all 8 multiplayer games.
 */
export function GameInviteStatusBar() {
  const arcade = useOptionalCarrom();
  if (!arcade) return null;

  const out = arcade.outgoingInvite;
  const stageText = out
    ? describeMatchStage(arcade.matchStage, true) || 'Waiting for partner to accept…'
    : null;

  return (
    <View style={styles.stack}>
      {out && (
        <View style={styles.waitingCard}>
          {arcade.matchStage === 'BOTH_PLAYERS_JOINED' ||
          arcade.matchStage === 'BOTH_PLAYERS_READY' ||
          arcade.matchStage === 'ACCEPTED' ||
          arcade.matchStage === 'MATCH_CREATED' ? (
            <ActivityIndicator size="small" color="#4ADE80" />
          ) : (
            <Ionicons name="radio" size={16} color="#FDE047" />
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.waitingTitle}>{stageText}</Text>
            <Text style={styles.waitingSub} numberOfLines={1}>
              {out.label ?? out.game?.toUpperCase() ?? 'GAME'} · {arcade.matchStage.replace(/_/g, ' ')}
            </Text>
          </View>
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
    backgroundColor: 'rgba(250, 204, 21, 0.18)',
    borderWidth: 1.5,
    borderColor: '#FDE047',
  },
  waitingTitle: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' },
  waitingSub: { color: '#FEF08A', fontSize: 10.5, fontWeight: '700' },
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
