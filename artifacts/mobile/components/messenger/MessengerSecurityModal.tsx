import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import type { DeviceIdentity, SignalSafetyNumber } from '@/modules/private-vault/src';
import {
  PRIMARY_PERMANENT_DISPLAY_NAME,
  validatePermanentDisplayName,
  type NotificationPrivacyMode,
  type PairAuthorInfo,
} from '@/services/sync/privateSpaceModel';
import { SanctuaryTrustAndVaultModal } from './SanctuaryTrustAndVaultModal';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const SN_QR_PREFIX = 'ARYA_SN_V2:';

interface MessengerSecurityModalProps {
  visible: boolean;
  onClose: () => void;
  identity: DeviceIdentity | null;
  authorsByDeviceId: Record<string, PairAuthorInfo>;
  myDisplayName: string | null;
  myPermanentNameLocked?: boolean;
  verifiedSafetyNumbers: Record<string, string>;
  privacyHideHomePreview: boolean;
  conversationMuted: boolean;
  conversationPinned: boolean;
  conversationArchived: boolean;
  notificationPrivacyMode: NotificationPrivacyMode;
  signalReady: boolean;
  onSaveDisplayName: (name: string) => Promise<{ ok: boolean; error?: string }>;
  onGetSafetyNumber: (remoteDeviceId: string) => Promise<SignalSafetyNumber | null>;
  onVerifySafetyNumberQr: (remoteDeviceId: string, scannedBase64: string) => Promise<boolean>;
  onMarkSafetyNumberVerified: (remoteDeviceId: string, displayNumber: string) => void;
  onTrustChangedIdentity: (remoteDeviceId: string) => Promise<boolean>;
  onToggleHomePreview: (hidden: boolean) => void;
  onUpdateConversationPrefs: (prefs: {
    muted?: boolean;
    pinned?: boolean;
    archived?: boolean;
  }) => void;
  onUpdateNotificationMode: (mode: NotificationPrivacyMode) => void;
  onOpenDeviceManagement: () => Promise<void>;
  onClearLocalCache: () => Promise<void>;
  onRotateSignalKeys?: () => Promise<boolean>;
}

export function MessengerSecurityModal({
  visible,
  onClose,
  identity,
  authorsByDeviceId,
  myDisplayName,
  myPermanentNameLocked,
  verifiedSafetyNumbers,
  privacyHideHomePreview,
  conversationMuted,
  conversationPinned,
  conversationArchived,
  notificationPrivacyMode,
  signalReady,
  onSaveDisplayName,
  onGetSafetyNumber,
  onVerifySafetyNumberQr,
  onMarkSafetyNumberVerified,
  onTrustChangedIdentity,
  onToggleHomePreview,
  onUpdateConversationPrefs,
  onUpdateNotificationMode,
  onOpenDeviceManagement,
  onClearLocalCache,
  onRotateSignalKeys,
}: MessengerSecurityModalProps) {
  const { runWithExternalActivity } = usePrivateAccess();
  const [nameInput, setNameInput] = useState(myDisplayName ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  const isNameLocked = identity?.role === 'primary' || Boolean(myPermanentNameLocked);
  const lockedIdentityLabel =
    identity?.role === 'primary'
      ? PRIMARY_PERMANENT_DISPLAY_NAME
      : myDisplayName?.trim() || '';
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [safetyNumber, setSafetyNumber] = useState<SignalSafetyNumber | null>(null);
  const [loadingSn, setLoadingSn] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanHandled, setScanHandled] = useState(false);
  const [trustCenterOpen, setTrustCenterOpen] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  useEffect(() => {
    if (visible) {
      setNameInput(myDisplayName ?? '');
      const remotes = Object.values(authorsByDeviceId).filter(
        (a) => a.deviceId !== identity?.deviceId && Boolean(a.signalIdentityKey),
      );
      if (remotes.length > 0 && (!selectedDeviceId || !authorsByDeviceId[selectedDeviceId])) {
        setSelectedDeviceId(remotes[0].deviceId);
      }
    } else {
      setScannerOpen(false);
      setScanHandled(false);
    }
  }, [authorsByDeviceId, identity?.deviceId, myDisplayName, selectedDeviceId, visible]);

  useEffect(() => {
    if (!visible || !selectedDeviceId) {
      setSafetyNumber(null);
      return;
    }
    let cancelled = false;
    setLoadingSn(true);
    void onGetSafetyNumber(selectedDeviceId)
      .then((res) => {
        if (!cancelled) setSafetyNumber(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingSn(false);
      });
    return () => {
      cancelled = true;
    };
  }, [onGetSafetyNumber, selectedDeviceId, visible]);

  const allDevices = Object.values(authorsByDeviceId);
  const remoteDevices = allDevices.filter((d) => d.deviceId !== identity?.deviceId);
  const selectedAuthor = selectedDeviceId ? authorsByDeviceId[selectedDeviceId] : null;
  const isSelectedVerified =
    Boolean(selectedDeviceId && safetyNumber) &&
    verifiedSafetyNumbers[selectedDeviceId!] === safetyNumber?.displayNumber &&
    !safetyNumber?.identityChanged;

  const handleSaveName = async () => {
    if (isNameLocked) {
      Alert.alert(
        'Identity Permanently Locked',
        'Your display name was saved once and cannot be edited.',
      );
      return;
    }
    const check = validatePermanentDisplayName(
      identity?.role === 'primary' ? 'primary' : 'paired',
      nameInput,
    );
    if (!check.valid) {
      setNameError(check.error);
      Alert.alert('Invalid Display Name', check.error);
      return;
    }
    setNameError(null);
    setSavingName(true);
    try {
      const result = await onSaveDisplayName(check.normalized);
      if (!result.ok) {
        const msg = result.error || 'Could not lock your permanent display name.';
        setNameError(msg);
        Alert.alert('Display Name Not Saved', msg);
      } else {
        Alert.alert(
          'Permanent Name Saved',
          `Your permanent Messenger, Diary & Calling identity is now locked as "${check.normalized}".`,
        );
      }
    } finally {
      setSavingName(false);
    }
  };

  const handleStartQrScan = async () => {
    if (!selectedDeviceId) return;
    const perm = cameraPermission?.granted
      ? cameraPermission
      : await runWithExternalActivity('permission', () => requestCameraPermission());
    if (!perm.granted) {
      Alert.alert('Camera Permission Needed', 'Allow camera access to scan your partner’s safety number QR.');
      return;
    }
    setScanHandled(false);
    setScannerOpen(true);
  };

  const handleQrScanned = async (rawData: string) => {
    if (scanHandled || !selectedDeviceId) return;
    setScanHandled(true);
    const cleaned = rawData.startsWith(SN_QR_PREFIX)
      ? rawData.slice(SN_QR_PREFIX.length)
      : rawData.trim();
    try {
      const matched = await onVerifySafetyNumberQr(selectedDeviceId, cleaned);
      setScannerOpen(false);
      if (matched) {
        Alert.alert('Safety Number Verified', 'Your 60-digit Signal keys match this device.');
      } else {
        Alert.alert(
          'Mismatch Warning',
          'The scanned QR does not match this device’s active Signal identity key.',
        );
      }
    } catch (err) {
      setScannerOpen(false);
      Alert.alert(
        'Verification Failed',
        err instanceof Error ? err.message : 'Could not compare QR safety number.',
      );
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Ionicons name="shield-checkmark" size={20} color="#5EEAD4" />
              <View>
                <Text style={styles.title}>Security & Safety Info</Text>
                <Text style={styles.subtitle}>
                  {signalReady
                    ? 'Signal PQXDH + Kyber-1024 · Double Ratchet Active'
                    : 'Preparing Signal device identity…'}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close">
              <Ionicons name="close" size={20} color="#FDECF6" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* Personal Identity Section */}
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Permanent Personal Identity</Text>
                <View style={styles.deviceCountPill}>
                  <Text style={styles.deviceCountText}>
                    {isNameLocked ? 'Locked Permanently' : 'Register Once'}
                  </Text>
                </View>
              </View>
              {isNameLocked ? (
                <>
                  <Text style={styles.cardDesc}>
                    {identity?.role === 'primary'
                      ? 'The primary device identity is permanently assigned as Anup across Messenger, Diary, and Calling. Editing is disabled.'
                      : 'Your personal identity is permanently saved for Messenger, Diary, Voice Calls, and Video Calls and cannot be modified.'}
                  </Text>
                  <View
                    style={[
                      styles.nameInput,
                      {
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      },
                    ]}
                  >
                    <Text style={{ color: '#FFF6FB', fontSize: 15, fontWeight: '700' }}>
                      {lockedIdentityLabel || 'Registered'}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Ionicons name="lock-closed" size={14} color="#5EEAD4" />
                      <Text style={{ color: '#5EEAD4', fontSize: 12, fontWeight: '600' }}>
                        {identity?.role === 'primary' ? 'Primary · Fixed' : 'Saved Once'}
                      </Text>
                    </View>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.cardDesc}>
                    Enter your personal name once (for example, Arya). “Anup” is reserved for the primary device. Once saved, it becomes immutable across Messenger, Diary & calls.
                  </Text>
                  <View style={styles.nameRow}>
                    <TextInput
                      value={nameInput}
                      onChangeText={(t) => {
                        setNameInput(t);
                        if (nameError) setNameError(null);
                      }}
                      placeholder="e.g. Arya"
                      placeholderTextColor="#9F789B"
                      maxLength={32}
                      style={styles.nameInput}
                    />
                    <TouchableOpacity
                      onPress={() => void handleSaveName()}
                      disabled={savingName || !nameInput.trim()}
                      style={[
                        styles.saveNameBtn,
                        (!nameInput.trim() || savingName) && { opacity: 0.5 },
                      ]}
                    >
                      <Text style={styles.saveNameText}>
                        {savingName ? 'Saving…' : 'Save Once'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  {nameError ? (
                    <Text style={{ color: '#FCA5A5', fontSize: 12, lineHeight: 16 }}>
                      {nameError}
                    </Text>
                  ) : null}
                </>
              )}
            </View>

            {/* Safety Number Verification */}
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Safety Number Verification</Text>
                <View style={styles.deviceCountPill}>
                  <Text style={styles.deviceCountText}>{allDevices.length || 1} / 5 devices</Text>
                </View>
              </View>
              <Text style={styles.cardDesc}>
                Each linked device maintains its own private Signal keys in Android Keystore. Compare the 60-digit safety number or scan your partner’s QR to prevent key substitution.
              </Text>

              {remoteDevices.length === 0 ? (
                <Text style={styles.mutedNote}>
                  No other linked Signal devices registered yet. Pair a second device to verify end-to-end safety numbers.
                </Text>
              ) : (
                <>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.deviceTabs}
                  >
                    {remoteDevices.map((dev) => {
                      const active = dev.deviceId === selectedDeviceId;
                      const label =
                        dev.role === 'primary'
                          ? PRIMARY_PERMANENT_DISPLAY_NAME
                          : dev.displayName?.trim() || 'Paired Device';
                      return (
                        <TouchableOpacity
                          key={dev.deviceId}
                          onPress={() => setSelectedDeviceId(dev.deviceId)}
                          style={[styles.deviceTab, active && styles.deviceTabActive]}
                        >
                          <Text style={[styles.deviceTabText, active && styles.deviceTabTextActive]}>
                            {label} · {dev.fingerprint.slice(0, 6)}
                          </Text>
                          {dev.identityChanged ? (
                            <Ionicons name="warning" size={13} color="#FCD34D" />
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {selectedAuthor?.identityChanged ? (
                    <View style={styles.alertBox}>
                      <Ionicons name="warning" size={18} color="#FDE68A" />
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text style={styles.alertTitle}>Identity Key Changed</Text>
                        <Text style={styles.alertBody}>
                          This device’s Signal identity key changed. Confirm out-of-band before continuing encrypted messaging.
                        </Text>
                        <TouchableOpacity
                          onPress={() => {
                            if (selectedDeviceId) {
                              void onTrustChangedIdentity(selectedDeviceId);
                            }
                          }}
                          style={styles.trustBtn}
                        >
                          <Text style={styles.trustBtnText}>Verify & Trust New Key</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}

                  {loadingSn ? (
                    <ActivityIndicator color="#FF72B6" style={{ marginVertical: 14 }} />
                  ) : safetyNumber ? (
                    <View style={styles.snBox}>
                      <View style={styles.qrFrame}>
                        <QRCode
                          value={`${SN_QR_PREFIX}${safetyNumber.scannableFingerprintBase64}`}
                          size={140}
                          backgroundColor="#FFFFFF"
                          color="#140424"
                        />
                      </View>
                      <Text selectable style={styles.digitsText}>
                        {safetyNumber.displayNumber}
                      </Text>
                      <View style={styles.snActions}>
                        <TouchableOpacity
                          onPress={() => void handleStartQrScan()}
                          style={styles.snSecondaryBtn}
                        >
                          <Ionicons name="qr-code-outline" size={16} color="#FFE5F4" />
                          <Text style={styles.snSecondaryText}>Scan QR</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            if (selectedDeviceId) {
                              onMarkSafetyNumberVerified(selectedDeviceId, safetyNumber.displayNumber);
                            }
                          }}
                          style={[
                            styles.snPrimaryBtn,
                            isSelectedVerified && styles.snVerifiedBtn,
                          ]}
                        >
                          <Ionicons
                            name={isSelectedVerified ? 'checkmark-circle' : 'shield-checkmark-outline'}
                            size={16}
                            color={isSelectedVerified ? '#064E3B' : '#FFFFFF'}
                          />
                          <Text
                            style={[
                              styles.snPrimaryText,
                              isSelectedVerified && { color: '#064E3B' },
                            ]}
                          >
                            {isSelectedVerified ? 'Verified' : 'Mark Verified'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.mutedNote}>
                      Waiting for selected device to publish Signal identity keys.
                    </Text>
                  )}
                </>
              )}
            </View>

            {/* Linked Devices & Revocation */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Linked Devices (5-Device Maximum)</Text>
              <Text style={styles.cardDesc}>
                Revoking a device invalidates its server authorization and deletes its Signal prekeys and pending envelopes immediately. Revocation cannot erase plaintext already read before revocation.
              </Text>
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  void onOpenDeviceManagement();
                }}
                style={styles.manageDevicesBtn}
              >
                <Ionicons name="phone-portrait-outline" size={17} color="#FF9CD0" />
                <Text style={styles.manageDevicesText}>Open Linked Devices &amp; Pairing</Text>
                <Ionicons name="chevron-forward" size={17} color="#FF9CD0" />
              </TouchableOpacity>
              {onRotateSignalKeys ? (
                <TouchableOpacity
                  onPress={() => {
                    void onRotateSignalKeys().then((ok) => {
                      Alert.alert(
                        ok ? 'Prekeys Rotated' : 'Rotation Skipped',
                        ok
                          ? 'Generated fresh Signal SignedPreKey, Kyber1024 post-quantum prekey, and one-time prekeys.'
                          : 'Unlock vault online to publish rotated Signal prekeys.',
                      );
                    });
                  }}
                  style={[styles.manageDevicesBtn, { marginTop: 8 }]}
                >
                  <Ionicons name="refresh-outline" size={17} color="#5EEAD4" />
                  <Text style={[styles.manageDevicesText, { color: '#5EEAD4' }]}>Rotate Signal Prekeys Now</Text>
                  <Ionicons name="chevron-forward" size={17} color="#5EEAD4" />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Privacy & Conversation Controls */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Conversation & Privacy</Text>

              <View style={styles.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleLabel}>Hide Preview on Home</Text>
                  <Text style={styles.toggleSub}>Show generic indicator instead of last message on Home tab</Text>
                </View>
                <Switch
                  value={privacyHideHomePreview}
                  onValueChange={onToggleHomePreview}
                  thumbColor="#FF72B6"
                  trackColor={{ false: '#3A1D52', true: '#7A1F5C' }}
                />
              </View>

              <View style={styles.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleLabel}>Pin Sanctuary Chat</Text>
                  <Text style={styles.toggleSub}>Keep conversation pinned at top of Inbox</Text>
                </View>
                <Switch
                  value={conversationPinned}
                  onValueChange={(v) => onUpdateConversationPrefs({ pinned: v })}
                  thumbColor="#FF72B6"
                  trackColor={{ false: '#3A1D52', true: '#7A1F5C' }}
                />
              </View>

              <View style={styles.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleLabel}>Mute Alerts</Text>
                  <Text style={styles.toggleSub}>Silence chime and visual badge emphasis</Text>
                </View>
                <Switch
                  value={conversationMuted}
                  onValueChange={(v) => onUpdateConversationPrefs({ muted: v })}
                  thumbColor="#FF72B6"
                  trackColor={{ false: '#3A1D52', true: '#7A1F5C' }}
                />
              </View>

              <View style={styles.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleLabel}>Archive Conversation</Text>
                  <Text style={styles.toggleSub}>Move chat to Archived section in Inbox</Text>
                </View>
                <Switch
                  value={conversationArchived}
                  onValueChange={(v) => onUpdateConversationPrefs({ archived: v })}
                  thumbColor="#FF72B6"
                  trackColor={{ false: '#3A1D52', true: '#7A1F5C' }}
                />
              </View>

              <Text style={[styles.cardTitle, { marginTop: 10, fontSize: 13.5 }]}>
                Lock-Screen Notification Privacy
              </Text>
              <Text style={styles.cardDesc}>
                Default stays generic ("New message"). Remote push delivery is disabled in this build, so message bodies never transit third-party push servers.
              </Text>
              <View style={styles.modeColumn}>
                {(
                  [
                    { id: 'generic', label: 'Generic ("New message") · Recommended' },
                    { id: 'sender_only', label: 'Sender name only' },
                    { id: 'preview', label: 'Show on-device decrypted preview' },
                  ] as const
                ).map((opt) => {
                  const selected = notificationPrivacyMode === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => onUpdateNotificationMode(opt.id)}
                      style={[styles.modeOption, selected && styles.modeOptionSelected]}
                    >
                      <Ionicons
                        name={selected ? 'radio-button-on' : 'radio-button-off'}
                        size={17}
                        color={selected ? '#FF72B6' : '#9F789B'}
                      />
                      <Text style={styles.modeText}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <TouchableOpacity
              onPress={() => setTrustCenterOpen(true)}
              style={[styles.modeOption, { borderColor: 'rgba(94, 234, 212, 0.35)', justifyContent: 'space-between' }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="folder-open-outline" size={18} color="#5EEAD4" />
                <Text style={styles.modeText}>Trust, Locker, Storage & Migration Center</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#9F789B" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                Alert.alert(
                  'Clear Local Encrypted Cache?',
                  'Clears locally cached chat/diary snapshots and re-syncs available encrypted envelopes from server. Messages sent purely forward-secret on other devices cannot be recovered once wiped locally.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Clear Local Cache',
                      style: 'destructive',
                      onPress: () => {
                        void onClearLocalCache();
                        onClose();
                      },
                    },
                  ],
                )
              }
              style={styles.clearBtn}
            >
              <Ionicons name="trash-outline" size={16} color="#FCA5A5" />
              <Text style={styles.clearBtnText}>Clear Local Decrypted Cache</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>

      {/* Embedded Safety Number QR Scanner */}
      <Modal visible={scannerOpen} animationType="fade" onRequestClose={() => setScannerOpen(false)}>
        <View style={styles.scannerRoot}>
          <CameraView
            style={StyleSheet.absoluteFill}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={(event) => void handleQrScanned(event.data)}
          />
          <View style={styles.scannerOverlay}>
            <Text style={styles.scannerTitle}>Scan Partner Safety Number QR</Text>
            <View style={styles.scannerReticle} />
            <TouchableOpacity onPress={() => setScannerOpen(false)} style={styles.scannerCancel}>
              <Text style={styles.scannerCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <SanctuaryTrustAndVaultModal
        visible={trustCenterOpen}
        onClose={() => setTrustCenterOpen(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 2, 16, 0.8)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    backgroundColor: '#130522',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.25)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(244, 114, 182, 0.14)',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  title: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: '700',
    color: '#FFF4FA',
  },
  subtitle: {
    fontSize: 11.5,
    color: '#8AF0D8',
    marginTop: 1,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  scrollBody: {
    padding: 16,
    gap: 14,
    paddingBottom: 34,
  },
  card: {
    backgroundColor: '#1D0B32',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.16)',
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFEBF5',
  },
  cardDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#C9A8C6',
  },
  nameRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  nameInput: {
    flex: 1,
    backgroundColor: '#110420',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.25)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFF6FB',
    fontSize: 14.5,
  },
  saveNameBtn: {
    backgroundColor: '#D92D8A',
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  saveNameText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
  },
  deviceCountPill: {
    backgroundColor: 'rgba(94, 234, 212, 0.14)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
  },
  deviceCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#5EEAD4',
  },
  mutedNote: {
    fontSize: 12.5,
    fontStyle: 'italic',
    color: '#9E799B',
    paddingVertical: 6,
  },
  deviceTabs: {
    gap: 8,
    paddingVertical: 4,
  },
  deviceTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#120421',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  deviceTabActive: {
    borderColor: '#FF72B6',
    backgroundColor: 'rgba(217, 45, 138, 0.2)',
  },
  deviceTabText: {
    fontSize: 12,
    color: '#CFAFCE',
    fontWeight: '600',
  },
  deviceTabTextActive: {
    color: '#FFFFFF',
  },
  alertBox: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    borderRadius: 14,
    padding: 12,
  },
  alertTitle: {
    color: '#FDE68A',
    fontWeight: '700',
    fontSize: 13.5,
  },
  alertBody: {
    color: '#FEF3C7',
    fontSize: 12,
    lineHeight: 17,
  },
  trustBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#F59E0B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 2,
  },
  trustBtnText: {
    color: '#1C0929',
    fontWeight: '700',
    fontSize: 12,
  },
  snBox: {
    alignItems: 'center',
    gap: 12,
    paddingTop: 6,
  },
  qrFrame: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
  },
  digitsText: {
    fontFamily: Platform.OS === 'android' ? 'monospace' : 'Courier',
    fontSize: 13.5,
    lineHeight: 22,
    color: '#FDECF6',
    textAlign: 'center',
    letterSpacing: 0.6,
  },
  snActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  snSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.3)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  snSecondaryText: {
    color: '#FFE5F4',
    fontWeight: '600',
    fontSize: 13,
  },
  snPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    paddingVertical: 10,
    backgroundColor: '#D92D8A',
  },
  snVerifiedBtn: {
    backgroundColor: '#5EEAD4',
  },
  snPrimaryText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  manageDevicesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#130522',
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 156, 208, 0.28)',
    marginTop: 4,
  },
  manageDevicesText: {
    flex: 1,
    marginLeft: 10,
    color: '#FFE6F3',
    fontWeight: '600',
    fontSize: 13.5,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  toggleLabel: {
    color: '#FFF0F8',
    fontSize: 13.5,
    fontWeight: '600',
  },
  toggleSub: {
    color: '#BA96B7',
    fontSize: 11.5,
    marginTop: 1,
  },
  modeColumn: {
    gap: 7,
    marginTop: 4,
  },
  modeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#140624',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  modeOptionSelected: {
    borderColor: '#FF72B6',
    backgroundColor: 'rgba(255, 114, 182, 0.14)',
  },
  modeText: {
    color: '#FCEEF7',
    fontSize: 13,
    flex: 1,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(252, 165, 165, 0.25)',
    backgroundColor: 'rgba(127, 29, 29, 0.18)',
  },
  clearBtnText: {
    color: '#FCA5A5',
    fontWeight: '600',
    fontSize: 13.5,
  },
  scannerRoot: {
    flex: 1,
    backgroundColor: '#000',
  },
  scannerOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 64,
    backgroundColor: 'rgba(11, 3, 20, 0.35)',
  },
  scannerTitle: {
    color: '#FFF5FA',
    fontSize: 17,
    fontWeight: '700',
    backgroundColor: 'rgba(19, 5, 34, 0.85)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
  },
  scannerReticle: {
    width: 230,
    height: 230,
    borderWidth: 2.5,
    borderColor: '#5EEAD4',
    borderRadius: 24,
  },
  scannerCancel: {
    backgroundColor: '#1E0B33',
    paddingHorizontal: 26,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.4)',
  },
  scannerCancelText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
