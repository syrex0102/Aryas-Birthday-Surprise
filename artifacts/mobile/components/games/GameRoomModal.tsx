import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { PRIMARY_PERMANENT_DISPLAY_NAME } from '@/services/sync/privateSpaceModel';
import { MatchPalettePicker } from '@/components/games/MatchPalettePicker';
import { saveMatchPalettePrefs, useMatchPalette } from '@/services/games/gamePaletteStore';
import { parseMatchPalettePayload, type TunedPuckPaletteId } from '@/services/games/gamePuckPalettes';
import {
  createGameRoom,
  joinGameRoom,
  listActiveGameRooms,
  startGameRoom,
  syncGameRoom,
  type GameRoomRow,
  type MultiplayerGameType,
} from '@/services/games/gameRoomService';

interface GameRoomModalProps {
  visible: boolean;
  gameType: MultiplayerGameType;
  mode: string;
  gameLabel: string;
  initialState?: Record<string, unknown>;
  rules?: Record<string, unknown>;
  onClose: () => void;
  onEnterMatch: (room: GameRoomRow, seat: 0 | 1) => void;
}

const GAME_ACCENT: Record<MultiplayerGameType, string> = {
  ludo: '#4ADE80',
  carrom: '#F4C97A',
  snakes: '#38BDF8',
  rope: '#FB7185',
  dots: '#FACC15',
  connect4: '#F59E0B',
  cardmatch: '#E879F9',
  tictactoe: '#2DD4BF',
  airhockey: '#38BDF8',
  chess: '#D4AF37',
};

export function GameRoomModal({
  visible,
  gameType,
  mode,
  gameLabel,
  initialState,
  rules,
  onClose,
  onEnterMatch,
}: GameRoomModalProps) {
  const privateSpace = useOptionalPrivateSpace();
  const vaultId = privateSpace?.identity?.vaultId ?? null;
  const deviceId = privateSpace?.identity?.deviceId ?? null;
  const myName =
    privateSpace?.identity?.role === 'primary'
      ? PRIMARY_PERMANENT_DISPLAY_NAME
      : privateSpace?.myDisplayName?.trim() ||
        privateSpace?.pairIdentity?.pairedPermanentName ||
        'Player';

  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [activeRoom, setActiveRoom] = useState<GameRoomRow | null>(null);
  const [mySeat, setMySeat] = useState<0 | 1>(0);
  const [resumableRooms, setResumableRooms] = useState<GameRoomRow[]>([]);

  const accent = GAME_ACCENT[gameType];

  const refreshRooms = useCallback(async () => {
    if (!vaultId || !deviceId) return;
    try {
      const res = await listActiveGameRooms({ vaultId, deviceId });
      setResumableRooms(res.rooms.filter((r) => r.game_type === gameType));
    } catch {
      // Quietly ignore when backend edge function isn't deployed yet
    }
  }, [deviceId, gameType, vaultId]);

  useEffect(() => {
    if (!visible) {
      setError(null);
      setCopied(false);
      return;
    }
    void refreshRooms();
  }, [refreshRooms, visible]);

  // Poll waiting room until partner joins or match starts
  useEffect(() => {
    if (!visible || !activeRoom || !vaultId || !deviceId) return;
    if (activeRoom.status === 'playing') return;
    const t = setInterval(() => {
      void syncGameRoom({ vaultId, deviceId, roomId: activeRoom.id })
        .then((res) => {
          setActiveRoom(res.room);
          if (res.room.status === 'playing') {
            onEnterMatch(res.room, res.seat);
          }
        })
        .catch(() => undefined);
    }, 2400);
    return () => clearInterval(t);
  }, [activeRoom, deviceId, onEnterMatch, vaultId, visible]);

  const { paletteId: matchPaletteId, swapped: matchPaletteSwapped, setPalette: setLocalMatchPalette } = useMatchPalette();
  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      setLocalMatchPalette(nextId, nextSwapped);
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'palette_changed',
          type: 'palette_changed',
          paletteId: nextId,
          swapped: nextSwapped,
          roomId: activeRoom?.id,
          rev: Date.now(),
        })
        .catch(() => undefined);
    },
    [activeRoom?.id, privateSpace, setLocalMatchPalette],
  );

  const handleCreate = async () => {
    if (!vaultId || !deviceId) {
      setError('Pair your phones in the app first to create an online room.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await createGameRoom({
        vaultId,
        deviceId,
        gameType,
        mode,
        hostName: myName,
        rules: {
          ...(rules ?? {}),
          matchPalette: { paletteId: matchPaletteId, swapped: matchPaletteSwapped },
        },
        initialState: {
          ...(initialState ?? {}),
          matchPalette: { paletteId: matchPaletteId, swapped: matchPaletteSwapped },
        },
      });
      setActiveRoom(res.room);
      setMySeat(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (overrideCode?: string) => {
    if (!vaultId || !deviceId) {
      setError('Pair your phones in the app first to join a private room.');
      return;
    }
    const clean = (overrideCode ?? codeInput).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) {
      setError('Enter a valid 6-character room code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await joinGameRoom({
        vaultId,
        deviceId,
        roomCode: clean,
        guestName: myName,
      });
      setActiveRoom(res.room);
      setMySeat(res.seat);
      const roomPalette =
        parseMatchPalettePayload(res.room.state_json?.matchPalette) ??
        parseMatchPalettePayload(res.room.rules_json?.matchPalette);
      if (roomPalette) {
        void saveMatchPalettePrefs(roomPalette);
      }
      if (res.room.status === 'playing') {
        onEnterMatch(res.room, res.seat);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join room.');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (!activeRoom || !vaultId || !deviceId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await startGameRoom({
        vaultId,
        deviceId,
        roomId: activeRoom.id,
        initialState: {
          ...(initialState ?? {}),
          matchPalette: { paletteId: matchPaletteId, swapped: matchPaletteSwapped },
        },
      });
      onEnterMatch(res.room, mySeat);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start match.');
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!activeRoom) return;
    await Clipboard.setStringAsync(activeRoom.room_code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <LinearGradient colors={['#1F1530', '#120B1F']} style={[styles.card, { borderColor: `${accent}88` }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: accent }]}>PRIVATE ONLINE ROOM</Text>
              <Text style={styles.title}>{gameLabel}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#E2E8F0" />
            </TouchableOpacity>
          </View>

          {!vaultId || !deviceId ? (
            <View style={styles.noticeBox}>
              <Ionicons name="link-outline" size={22} color="#FDE047" />
              <Text style={styles.noticeText}>
                Connect &amp; pair both phones in your private space first. Then you can create rooms, share codes, and play live from anywhere!
              </Text>
            </View>
          ) : activeRoom ? (
            <View style={styles.lobbyBox}>
              <Text style={styles.codeLabel}>ROOM CODE</Text>
              <TouchableOpacity onPress={() => void copyCode()} style={styles.codePill} activeOpacity={0.8}>
                <Text style={styles.codeText}>{activeRoom.room_code}</Text>
                <Ionicons name={copied ? 'checkmark-circle' : 'copy-outline'} size={20} color={accent} />
              </TouchableOpacity>
              <Text style={styles.copyHint}>{copied ? 'Copied! Share with your partner.' : 'Tap code to copy & share'}</Text>

              <View style={styles.playersBox}>
                <View style={styles.playerRow}>
                  <View style={[styles.dot, { backgroundColor: '#4ADE80' }]} />
                  <Text style={styles.playerName}>{activeRoom.host_name}</Text>
                  <Text style={styles.seatTag}>HOST · SEAT 1 (P1)</Text>
                </View>
                <View style={styles.playerRow}>
                  <View style={[styles.dot, { backgroundColor: activeRoom.guest_device_id ? '#4ADE80' : '#64748B' }]} />
                  <Text style={styles.playerName}>
                    {activeRoom.guest_name ?? 'Waiting for partner to join…'}
                  </Text>
                  {activeRoom.guest_device_id && (
                    <Text style={styles.seatTag}>GUEST · SEAT 2 (P2)</Text>
                  )}
                </View>
              </View>

              <MatchPalettePicker
                compact
                paletteId={matchPaletteId}
                swapped={matchPaletteSwapped}
                p1Label={activeRoom.host_name || 'P1'}
                p2Label={activeRoom.guest_name || 'P2'}
                onSelectPalette={handleSelectPalette}
              />

              {mySeat === 0 ? (
                <TouchableOpacity
                  disabled={!activeRoom.guest_device_id || busy}
                  onPress={() => void handleStart()}
                  style={[styles.primaryBtn, { backgroundColor: activeRoom.guest_device_id ? accent : '#475569' }]}
                >
                  {busy ? (
                    <ActivityIndicator color="#0B1120" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {activeRoom.guest_device_id ? 'Start Online Match' : 'Waiting for Partner…'}
                    </Text>
                  )}
                </TouchableOpacity>
              ) : (
                <View style={styles.waitHostBox}>
                  <ActivityIndicator color={accent} size="small" />
                  <Text style={styles.waitHostText}>Joined! Waiting for {activeRoom.host_name} to start…</Text>
                </View>
              )}

              <TouchableOpacity onPress={() => setActiveRoom(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>Back</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 400 }} contentContainerStyle={{ gap: 12 }}>
              <TouchableOpacity
                disabled={busy}
                onPress={() => void handleCreate()}
                style={[styles.primaryBtn, { backgroundColor: accent }]}
              >
                {busy ? (
                  <ActivityIndicator color="#0B1120" />
                ) : (
                  <>
                    <Ionicons name="add-circle" size={18} color="#0B1120" />
                    <Text style={styles.primaryBtnText}>Create Private Room</Text>
                  </>
                )}
              </TouchableOpacity>

              <View style={styles.joinSection}>
                <Text style={styles.joinLabel}>Join with 6-character code</Text>
                <View style={styles.joinRow}>
                  <TextInput
                    value={codeInput}
                    onChangeText={(t) => setCodeInput(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                    placeholder="ABC234"
                    placeholderTextColor="#64748B"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={6}
                    style={styles.codeInput}
                  />
                  <TouchableOpacity
                    disabled={busy || codeInput.length < 6}
                    onPress={() => void handleJoin()}
                    style={[styles.joinBtn, { opacity: codeInput.length === 6 ? 1 : 0.45 }]}
                  >
                    <Text style={styles.joinBtnText}>Join</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {resumableRooms.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={styles.joinLabel}>Active / Resumable Matches</Text>
                  {resumableRooms.map((r) => (
                    <TouchableOpacity
                      key={r.id}
                      onPress={() => void handleJoin(r.room_code)}
                      style={styles.resumeRow}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.resumeTitle}>
                          {r.room_code} · {r.status === 'playing' ? 'In Progress' : 'Waiting'}
                        </Text>
                        <Text style={styles.resumeSub}>
                          {r.host_name} {r.guest_name ? `vs ${r.guest_name}` : ''}
                        </Text>
                      </View>
                      <Text style={[styles.resumeAction, { color: accent }]}>
                        {r.status === 'playing' ? 'Resume' : 'Open'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </ScrollView>
          )}

          {error && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color="#FCA5A5" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
        </LinearGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1.5,
    gap: 14,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeBox: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(250,204,21,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(250,204,21,0.35)',
    alignItems: 'center',
  },
  noticeText: { flex: 1, color: '#FEF3C7', fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
  primaryBtn: {
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { color: '#0B1120', fontSize: 15, fontWeight: '900' },
  secondaryBtn: {
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: '#E2E8F0', fontSize: 13.5, fontWeight: '800' },
  joinSection: {
    gap: 7,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  joinLabel: { color: '#CBD5E1', fontSize: 11.5, fontWeight: '800', letterSpacing: 0.4 },
  joinRow: { flexDirection: 'row', gap: 8 },
  codeInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#0B0F1A',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 3,
    textAlign: 'center',
  },
  joinBtn: {
    paddingHorizontal: 20,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinBtnText: { color: '#082F49', fontSize: 14.5, fontWeight: '900' },
  lobbyBox: { gap: 10, alignItems: 'center' },
  codeLabel: { color: '#94A3B8', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  codeText: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', letterSpacing: 4 },
  copyHint: { color: '#94A3B8', fontSize: 11, fontWeight: '700' },
  playersBox: {
    width: '100%',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 4.5 },
  playerName: { flex: 1, color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  seatTag: { color: '#FDE68A', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  waitHostBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  waitHostText: { color: '#E2E8F0', fontSize: 12.5, fontWeight: '700' },
  resumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  resumeTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  resumeSub: { color: '#CBD5E1', fontSize: 11.5 },
  resumeAction: { fontSize: 12.5, fontWeight: '900' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(239,68,68,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.4)',
  },
  errorText: { flex: 1, color: '#FECACA', fontSize: 11.5, lineHeight: 16, fontWeight: '700' },
});
