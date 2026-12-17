import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RemoteCallSessionRow, RemoteCallStats } from '@/modules/private-vault/VaultSyncService';
import type { PairAuthorInfo } from '@/services/sync/privateSpaceModel';
import type { IceReachabilityResult } from '@/services/calls/CallManagerContext';
import {
  formatCallDurationClock,
  formatCallTotalSummary,
  resolveCallParticipantName,
} from '@/services/calls/callHelpers';

interface CallHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  calls: RemoteCallSessionRow[];
  stats: RemoteCallStats;
  myDeviceId: string | null;
  pairIdentity: { primaryPermanentName: string; pairedPermanentName: string | null };
  authorsByDeviceId: Record<string, PairAuthorInfo>;
  onStartVoiceCall: () => void;
  onStartVideoCall: () => void;
  onOpenCallSettings?: () => void;
  onTestIceReachability?: () => Promise<IceReachabilityResult>;
}

export function CallHistoryModal({
  visible,
  onClose,
  calls,
  stats,
  myDeviceId,
  pairIdentity,
  authorsByDeviceId,
  onStartVoiceCall,
  onStartVideoCall,
  onOpenCallSettings,
  onTestIceReachability,
}: CallHistoryModalProps) {
  const [iceTesting, setIceTesting] = useState(false);
  const [iceResult, setIceResult] = useState<IceReachabilityResult | null>(null);

  const handleRunIceTest = () => {
    if (!onTestIceReachability || iceTesting) return;
    setIceTesting(true);
    void onTestIceReachability()
      .then((res) => setIceResult(res))
      .finally(() => setIceTesting(false));
  };
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Private Call Log & Stats</Text>
              <Text style={styles.subtitle}>
                Connected talk durations only · Calls are never recorded
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {onOpenCallSettings ? (
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onOpenCallSettings();
                  }}
                  style={styles.closeBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Call Settings"
                >
                  <Ionicons name="settings-outline" size={20} color="#FFEBF6" />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color="#FFEBF6" />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryVal}>
                {stats.voiceCount} · {formatCallTotalSummary(stats.voiceTotalSec)}
              </Text>
              <Text style={styles.summaryLbl}>Voice Calls</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryVal}>
                {stats.videoCount} · {formatCallTotalSummary(stats.videoTotalSec)}
              </Text>
              <Text style={styles.summaryLbl}>Video Calls</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryVal}>{formatCallTotalSummary(stats.combinedTotalSec)}</Text>
              <Text style={styles.summaryLbl}>Total Talked</Text>
            </View>
          </View>

          <View style={styles.quickRow}>
            <TouchableOpacity
              onPress={() => {
                onClose();
                onStartVoiceCall();
              }}
              style={styles.quickBtn}
            >
              <Ionicons name="call" size={16} color="#FFFFFF" />
              <Text style={styles.quickTxt}>New Voice Call</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                onClose();
                onStartVideoCall();
              }}
              style={[styles.quickBtn, { backgroundColor: '#7E22CE' }]}
            >
              <Ionicons name="videocam" size={16} color="#FFFFFF" />
              <Text style={styles.quickTxt}>New Video Call</Text>
            </TouchableOpacity>
          </View>

          {onTestIceReachability ? (
            <View style={styles.iceBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text style={styles.iceTitle}>STUN / TURN NAT Reachability</Text>
                <TouchableOpacity onPress={handleRunIceTest} disabled={iceTesting} style={styles.iceBtn}>
                  {iceTesting ? (
                    <ActivityIndicator size="small" color="#5EEAD4" />
                  ) : (
                    <Text style={styles.iceBtnTxt}>Test Network</Text>
                  )}
                </TouchableOpacity>
              </View>
              {iceResult ? (
                <Text style={styles.iceMeta}>
                  {iceResult.turnConfigured ? 'TURN Active' : 'STUN-Only'} · host:{iceResult.hostCount} · srflx:{iceResult.srflxCount} · relay:{iceResult.relayCount}
                  {iceResult.relayProtocols && iceResult.relayProtocols.length > 0
                    ? ` (${iceResult.relayProtocols.join('/')})`
                    : ''}{' '}
                  ({iceResult.latencyMs}ms){'\n'}
                  {iceResult.note}
                </Text>
              ) : (
                <Text style={styles.iceMeta}>
                  Verify live ICE candidates before placing calls across restrictive mobile data NATs.
                </Text>
              )}
            </View>
          ) : null}

          <FlatList
            data={calls}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="call-outline" size={28} color="#9F789B" />
                <Text style={styles.emptyText}>No private call history yet.</Text>
              </View>
            }
            renderItem={({ item }) => {
              const outgoing = Boolean(myDeviceId && item.caller_device_id === myDeviceId);
              const peerRole = outgoing
                ? item.caller_role === 'primary'
                  ? 'paired'
                  : 'primary'
                : item.caller_role;
              const peerName = resolveCallParticipantName(
                peerRole,
                pairIdentity,
                authorsByDeviceId,
                outgoing ? item.callee_device_id : item.caller_device_id,
              );
              const missedOrFailed =
                item.status === 'missed' ||
                item.status === 'rejected' ||
                item.status === 'failed' ||
                item.status === 'cancelled';

              const when = new Date(item.started_at).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <View style={styles.rowCard}>
                  <View style={styles.rowIcon}>
                    <Ionicons
                      name={item.call_type === 'video' ? 'videocam' : 'call'}
                      size={18}
                      color={missedOrFailed ? '#FDA4AF' : '#5EEAD4'}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName}>
                      {peerName} · {outgoing ? 'Outgoing' : 'Incoming'}{' '}
                      {item.call_type === 'video' ? 'Video' : 'Voice'}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {when} · {item.status}
                    </Text>
                  </View>
                  <Text style={styles.rowDuration}>
                    {item.connected_at
                      ? formatCallDurationClock(item.duration_seconds)
                      : '—'}
                  </Text>
                </View>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 2, 14, 0.85)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '85%',
    backgroundColor: '#16062A',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 14,
    borderTopWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.28)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: '#FFF4FA',
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    color: '#C79EC4',
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.18)',
  },
  summaryVal: {
    color: '#F5D28A',
    fontSize: 13,
    fontWeight: '800',
  },
  summaryLbl: {
    color: '#CFA7CB',
    fontSize: 11,
    marginTop: 2,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: '#D92D8A',
  },
  quickTxt: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowName: {
    color: '#FFF2FA',
    fontSize: 13.5,
    fontWeight: '700',
  },
  rowMeta: {
    color: '#B88EB4',
    fontSize: 11.5,
    marginTop: 2,
    textTransform: 'capitalize',
  },
  rowDuration: {
    color: '#5EEAD4',
    fontSize: 13,
    fontWeight: '800',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 8,
  },
  emptyText: {
    color: '#B88EB4',
    fontSize: 13,
  },
  iceBox: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.22)',
  },
  iceTitle: { color: '#E2E8F0', fontSize: 12.5, fontWeight: '700' },
  iceMeta: { color: '#C79EC4', fontSize: 11.5, lineHeight: 16 },
  iceBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(94, 234, 212, 0.16)',
  },
  iceBtnTxt: { color: '#5EEAD4', fontSize: 11.5, fontWeight: '800' },
});
