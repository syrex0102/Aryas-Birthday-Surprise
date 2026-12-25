import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RemoteCallStats } from '@/modules/private-vault/VaultSyncService';
import { formatCallTotalSummary } from '@/services/calls/callHelpers';

interface CallStatsBarProps {
  stats: RemoteCallStats;
  onOpenHistory: () => void;
}

export function CallStatsBar({ stats, onOpenHistory }: CallStatsBarProps) {
  const totalCount = stats.voiceCount + stats.videoCount;
  return (
    <TouchableOpacity
      onPress={onOpenHistory}
      activeOpacity={0.85}
      style={styles.bar}
      accessibilityRole="button"
      accessibilityLabel="View private call statistics and history"
    >
      <View style={styles.left}>
        <Ionicons name="call-outline" size={14} color="#FF9CD0" />
        <Text
          style={styles.mainText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {totalCount === 0
            ? 'No calls yet · Talk time only'
            : `${stats.voiceCount} Voice ${formatCallTotalSummary(stats.voiceTotalSec)} · ${stats.videoCount} Video ${formatCallTotalSummary(stats.videoTotalSec)} · ${formatCallTotalSummary(stats.combinedTotalSec)}`}
        </Text>
      </View>
      <Text style={styles.historyLink}>History ›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: 'rgba(139, 92, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.24)',
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mainText: {
    flex: 1,
    color: '#F5D6E9',
    fontSize: 11.5,
    fontWeight: '600',
  },
  historyLink: {
    color: '#FF9CD0',
    fontSize: 11.5,
    fontWeight: '700',
  },
});
