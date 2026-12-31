import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  Share,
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
import {
  applyRoomPaletteIfNewer,
  saveMatchPalettePrefs,
  useMatchPalette,
} from '@/services/games/gamePaletteStore';
import type { TunedPuckPaletteId } from '@/services/games/gamePuckPalettes';
import {
  extractRoomMatchPalette,
  formatRoomJoinError,
  validateRoomCodeInput,
} from '@/services/games/gameSyncGuards';
import {
  createGameRoom,
  joinGameRoom,
  leaveGameRoom,
  listActiveGameRooms,
  startGameRoom,
  syncGameRoom,
  updateGameRoomPalette,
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
  const {
    paletteId: matchPaletteId,
    swapped: matchPaletteSwapped,
    setPalette: setLocalMatchPalette,
  } = useMatchPalette(gameType);

  const refreshRooms = useCallback(async () => {
    if (!vaultId || !deviceId) return;
    try {
      const res = await listActiveGameRooms({ vaultId, deviceId });
      setResumableRooms(res.rooms.filter((r) => r.game_type === gameType));
    } catch {
      // Quietly ignore when backend edge function isn't reachable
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

  // Poll waiting room until partner joins, palette changes, or match starts
  useEffect(() => {
    if (!visible || !activeRoom || !vaultId || !deviceId) return;
    if (activeRoom.status === 'playing') return;
    let alive = true;
    const t = setInterval(() => {
      void syncGameRoom({ vaultId, deviceId, roomId: activeRoom.id })
        .then((res) => {
          if (!alive) return;
          setActiveRoom(res.room);
          const roomPalette = extractRoomMatchPalette(res.room);
          if (roomPalette) applyRoomPaletteIfNewer(roomPalette, { roomId: res.room.id, gameType });
          if (res.room.status === 'playing') {
            onEnterMatch(res.room, res.seat);
          } else if (res.room.status === 'abandoned') {
            setActiveRoom(null);
            setError('This room was closed.');
          }
        })
        .catch(() => undefined);
    }, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [activeRoom, deviceId, onEnterMatch, vaultId, visible]);

  const handleSelectPalette = useCallback(
    (nextId: TunedPuckPaletteId, nextSwapped: boolean) => {
      const rev = Date.now();
      setLocalMatchPalette(nextId, nextSwapped);
      void saveMatchPalettePrefs({ paletteId: nextId, swapped: nextSwapped, rev }, gameType);
      // Instant E2EE broadcast
      void privateSpace
        ?.broadcastCarromEvent({
          kind: 'palette_changed',
          type: 'palette_changed',
          paletteId: nextId,
          swapped: nextSwapped,
          roomId: activeRoom?.id,
          rev,
        })
        .catch(() => undefined);
      // Authoritative persistence on room row so join/heartbeat/start match identically
      if (activeRoom && vaultId && deviceId) {
        void updateGameRoomPalette({
          vaultId,
          deviceId,
          roomId: activeRoom.id,
          paletteId: nextId,
          swapped: nextSwapped,
          rev,
        })
          .then((res) => setActiveRoom(res.room))
          .catch(() => undefined);
      }
    },
    [activeRoom, deviceId, gameType, privateSpace, setLocalMatchPalette, vaultId],
  );

  const handleCreate = async () => {
    if (!vaultId || !deviceId) {
      setError('Pair your phones in the app first to create an online room.');
      return;
    }
    setBusy(true);
    setError(null);
    const paletteMeta = {
      paletteId: matchPaletteId,
      swapped: matchPaletteSwapped,
      rev: Date.now(),
    };
    try {
      const res = await createGameRoom({
        vaultId,
        deviceId,
        gameType,
        mode,
        hostName: myName,
        rules: {
          ...(rules ?? {}),
          matchPalette: paletteMeta,
        },
        initialState: {
          ...(initialState ?? {}),
          matchPalette: paletteMeta,
        },
      });
      setActiveRoom(res.room);
      setMySeat(0);
    } catch (e) {
      setError(formatRoomJoinError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (overrideCode?: string) => {
    if (!vaultId || !deviceId) {
      setError('Pair your phones in the app first to join a private room.');
      return;
    }
    const validation = validateRoomCodeInput(overrideCode ?? codeInput);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await joinGameRoom({
        vaultId,
        deviceId,
        roomCode: validation.code,
        guestName: myName,
      });
      setActiveRoom(res.room);
      setMySeat(res.seat);
      const roomPalette = extractRoomMatchPalette(res.room);
      if (roomPalette) {
        applyRoomPaletteIfNewer(roomPalette, { roomId: res.room.id, gameType });
      }
      if (res.room.status === 'playing') {
        onEnterMatch(res.room, res.seat);
      }
    } catch (e) {
      setError(formatRoomJoinError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (!activeRoom || !vaultId || !deviceId) return;
    setBusy(true);
    setError(null);
    const paletteMeta = {
      paletteId: matchPaletteId,
      swapped: matchPaletteSwapped,
      rev: Date.now(),
    };
    try {
      const res = await startGameRoom({
        vaultId,
        deviceId,
        roomId: activeRoom.id,
        initialState: {
          ...(initialState ?? {}),
          matchPalette: paletteMeta,
        },
      });
      onEnterMatch(res.room, mySeat);
    } catch (e) {
      setError(formatRoomJoinError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveLobby = async () => {
    const roomToLeave = activeRoom;
    setActiveRoom(null);
    setError(null);
    if (roomToLeave && vaultId && deviceId && roomToLeave.status === 'waiting') {
      void leaveGameRoom({ vaultId, deviceId, roomId: roomToLeave.id }).catch(() => undefined);
    }
    void refreshRooms();
  };

  const copyCode = async () => {
    if (!activeRoom) return;
    await Clipboard.setStringAsync(activeRoom.room_code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const shareCode = async () => {
    if (!activeRoom) return;
    try {
      await Share.share({
        message: `Join my ${gameLabel} room! Code: ${activeRoom.room_code}`,
      });
    } catch {
      await copyCode();
    }
  };

  const partnerJoined = Boolean(activeRoom?.guest_device_id);
  const hostLastSeenMs = activeRoom?.host_last_seen_at ? Date.parse(activeRoom.host_last_seen_at) : 0;
  const hostOfflineSec =
    activeRoom && mySeat === 1 && Number.isFinite(hostLastSeenMs) && hostLastSeenMs > 0
      ? Math.max(0, Math.round((Date.now() - hostLastSeenMs) / 1000))
      : 0;
  const hostOffline = Boolean(activeRoom && mySeat === 1 && activeRoom.status === 'waiting' && hostOfflineSec > 25);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <LinearGradient
          colors={['#1F1530', '#120B1F']}
          style={[styles.card, { borderColor: `${accent}88` }]}
        >
          <View style={styles.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.eyebrow, { color: accent }]}>PRIVATE ONLINE ROOM</Text>
              <Text style={styles.title} numberOfLines={1}>
                {gameLabel}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close room dialog"
            >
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
            <ScrollView
              style={styles.lobbyScroll}
              contentContainerStyle={styles.lobbyBox}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {/* Prominent Room Code + Copy & Share Buttons */}
              <View style={styles.codeSection}>
                <Text style={styles.codeLabel}>ROOM CODE</Text>
                <TouchableOpacity
                  onPress={() => void copyCode()}
                  style={[styles.codePill, { borderColor: `${accent}88` }]}
                  activeOpacity={0.82}
                >
                  <Text
                    style={styles.codeText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {activeRoom.room_code}
                  </Text>
                  <Ionicons
                    name={copied ? 'checkmark-circle' : 'copy-outline'}
                    size={20}
                    color={copied ? '#4ADE80' : accent}
                  />
                </TouchableOpacity>
                <View style={styles.codeActionsRow}>
                  <TouchableOpacity
                    onPress={() => void copyCode()}
                    style={styles.codeActionBtn}
                    activeOpacity={0.82}
                  >
                    <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color="#FEF3C7" />
                    <Text style={styles.codeActionTxt}>{copied ? 'Copied!' : 'Copy Code'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void shareCode()}
                    style={styles.codeActionBtn}
                    activeOpacity={0.82}
                  >
                    <Ionicons name="share-social-outline" size={14} color="#FEF3C7" />
                    <Text style={styles.codeActionTxt}>Share / Invite</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Host & Partner Connection Status */}
              <View style={styles.playersBox}>
                <View style={styles.playerRow}>
                  <View style={[styles.dot, { backgroundColor: '#4ADE80' }]} />
                  <Text style={styles.playerName} numberOfLines={1}>
                    {activeRoom.host_name}
                  </Text>
                  <Text style={styles.seatTag}>HOST · P1</Text>
                </View>
                <View style={styles.playerRow}>
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: partnerJoined ? '#4ADE80' : '#64748B' },
                    ]}
                  />
                  <Text
                    style={[styles.playerName, !partnerJoined && styles.playerWaiting]}
                    numberOfLines={1}
                  >
                    {activeRoom.guest_name ?? 'Waiting for partner to join…'}
                  </Text>
                  <Text
                    style={[
                      styles.seatTag,
                      partnerJoined ? styles.connectedTag : styles.waitingTag,
                    ]}
                  >
                    {partnerJoined ? 'CONNECTED · P2' : 'PENDING'}
                  </Text>
                </View>
              </View>

              {/* Compact Fixed-Height Style & Side Swap Picker */}
              <MatchPalettePicker
                compact
                gameType={gameType}
                paletteId={matchPaletteId}
                swapped={matchPaletteSwapped}
                p1Label={activeRoom.host_name || 'P1'}
                p2Label={activeRoom.guest_name || 'P2'}
                onSelectPalette={handleSelectPalette}
              />

              {/* Primary Start / Waiting Gate */}
              {mySeat === 0 ? (
                <TouchableOpacity
                  disabled={!partnerJoined || busy}
                  onPress={() => void handleStart()}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: partnerJoined ? accent : '#475569' },
                  ]}
                  activeOpacity={0.85}
                >
                  {busy ? (
                    <ActivityIndicator color="#0B1120" />
                  ) : (
                    <>
                      <Ionicons
                        name={partnerJoined ? 'play' : 'hourglass-outline'}
                        size={17}
                        color={partnerJoined ? '#0B1120' : '#CBD5E1'}
                      />
                      <Text
                        style={[
                          styles.primaryBtnText,
                          !partnerJoined && { color: '#E2E8F0' },
                        ]}
                      >
                        {partnerJoined ? 'Start Game' : 'Waiting for Partner…'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : (
                <View style={styles.waitHostBox}>
                  {hostOffline ? (
                    <Ionicons name="cloud-offline-outline" size={18} color="#FBBF24" />
                  ) : (
                    <ActivityIndicator color={accent} size="small" />
                  )}
                  <Text style={[styles.waitHostText, hostOffline && { color: '#FDE68A' }]}>
                    {hostOffline
                      ? `${activeRoom.host_name} appears offline (${hostOfflineSec}s) — stay here to auto-start or leave safely.`
                      : `Connected! Waiting for ${activeRoom.host_name} to start…`}
                  </Text>
                </View>
              )}

              {/* Cancel / Leave & Back Row */}
              <View style={styles.lobbyFooterRow}>
                <TouchableOpacity
                  onPress={() => void handleLeaveLobby()}
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  activeOpacity={0.82}
                >
                  <Ionicons name="exit-outline" size={15} color="#FCA5A5" />
                  <Text style={[styles.secondaryBtnText, { color: '#FCA5A5' }]}>
                    {mySeat === 0 ? 'Cancel Room' : 'Leave Room'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setActiveRoom(null)}
                  style={[styles.secondaryBtn, { flex: 0.7 }]}
                  activeOpacity={0.82}
                >
                  <Text style={styles.secondaryBtnText}>Back</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          ) : (
            <ScrollView
              style={styles.createScroll}
              contentContainerStyle={{ gap: 12 }}
              showsVerticalScrollIndicator={false}
            >
              <TouchableOpacity
                disabled={busy}
                onPress={() => void handleCreate()}
                style={[styles.primaryBtn, { backgroundColor: accent }]}
                activeOpacity={0.85}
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
                    onChangeText={(t) =>
                      setCodeInput(
                        t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6),
                      )
                    }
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
                    style={[
                      styles.joinBtn,
                      { opacity: codeInput.length === 6 ? 1 : 0.45 },
                    ]}
                    activeOpacity={0.84}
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
                      activeOpacity={0.82}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.resumeTitle} numberOfLines={1}>
                          {r.room_code} · {r.status === 'playing' ? 'In Progress' : 'Waiting'}
                        </Text>
                        <Text style={styles.resumeSub} numberOfLines={1}>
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
    backgroundColor: 'rgba(0,0,0,0.80)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 396,
    maxHeight: '88%',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1.5,
    gap: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '900',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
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
  createScroll: { flexGrow: 0, flexShrink: 1 },
  lobbyScroll: { flexGrow: 0, flexShrink: 1, width: '100%' },
  lobbyBox: { width: '100%', gap: 10, paddingBottom: 4 },
  codeSection: {
    width: '100%',
    alignItems: 'center',
    gap: 7,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  codeLabel: { color: '#94A3B8', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderWidth: 2,
  },
  codeText: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: 4 },
  codeActionsRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginTop: 2,
  },
  codeActionBtn: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  codeActionTxt: { color: '#FEF3C7', fontSize: 12, fontWeight: '800' },
  playersBox: {
    width: '100%',
    gap: 8,
    padding: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 4.5, flexShrink: 0 },
  playerName: { flex: 1, minWidth: 0, color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  playerWaiting: { color: '#94A3B8', fontWeight: '600' },
  seatTag: { color: '#FDE68A', fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5, flexShrink: 0 },
  connectedTag: { color: '#4ADE80' },
  waitingTag: { color: '#94A3B8' },
  primaryBtn: {
    width: '100%',
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { color: '#0B1120', fontSize: 15, fontWeight: '900' },
  lobbyFooterRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.10)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: { color: '#E2E8F0', fontSize: 13, fontWeight: '800' },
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
  waitHostBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  waitHostText: { color: '#E2E8F0', fontSize: 12.5, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  resumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    gap: 8,
  },
  resumeTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  resumeSub: { color: '#CBD5E1', fontSize: 11.5 },
  resumeAction: { fontSize: 12.5, fontWeight: '900', flexShrink: 0 },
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
