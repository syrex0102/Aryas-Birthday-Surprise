import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  AppState,
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Asset } from 'expo-asset';
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import * as SecureStore from 'expo-secure-store';
import QRCode from 'react-native-qrcode-svg';
import {
  approvePairingRequest,
  confirmPairing,
  createPairingInvitation,
  getPairingResult,
  isVaultSyncConfigured,
  listPairingRequests,
  listVaultDevices,
  PairingInvitation,
  PairingRequest,
  PairingResult,
  registerPrimaryDevice,
  rejectPairingRequest,
  revokeVaultDevice,
  requestPairing,
  VaultDevice,
} from './VaultSyncService';
import { encryptedImageModules, encryptedManifestModule } from './generatedAssets';
import { PrivateVault, type BiometricAvailability, type DeviceIdentity } from './src';
import type { PrivateContentData } from './types';

type PrivateAccessContextValue = {
  unlocked: boolean;
  ready: boolean;
  availability: BiometricAvailability | null;
  privateContent: PrivateContentData | null;
  activateHiddenAccess(): Promise<void>;
  loadPrivateImage(assetId: string): Promise<string>;
};

const PrivateAccessContext = createContext<PrivateAccessContextValue | null>(null);
const EMPTY_CONTENT: PrivateContentData = {
  gallery: [],
  letters: [],
  shayari: [],
  homeMessage: { title: '', body: '', signature: '' },
};
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
const PAIRING_PREFIX = 'arya-vault-pair:v1:';
const PENDING_PAIRING_CONFIRMATION_KEY = 'arya-private-vault-pairing-confirmation-v1';

function isPairingInvitation(value: unknown): value is PairingInvitation {
  if (!value || typeof value !== 'object') return false;
  const invitation = value as Partial<PairingInvitation>;
  return (
    invitation.version === 1 &&
    typeof invitation.vaultId === 'string' &&
    typeof invitation.invitationId === 'string' &&
    typeof invitation.token === 'string' &&
    typeof invitation.primaryDeviceId === 'string' &&
    typeof invitation.primarySigningPublicKeyset === 'string' &&
    typeof invitation.primaryFingerprint === 'string' &&
    typeof invitation.expiresAt === 'string' &&
    Number.isFinite(Date.parse(invitation.expiresAt)) &&
    Date.parse(invitation.expiresAt) > Date.now()
  );
}

function parsePairingCode(data: string): PairingInvitation {
  if (!data.startsWith(PAIRING_PREFIX)) {
    throw new Error('This QR code is not a private-vault pairing invitation.');
  }
  let invitation: unknown;
  try {
    invitation = JSON.parse(decodeURIComponent(data.slice(PAIRING_PREFIX.length)));
  } catch {
    throw new Error('The pairing invitation is malformed.');
  }
  if (!isPairingInvitation(invitation)) {
    throw new Error('The pairing invitation is invalid or has expired.');
  }
  return invitation;
}

function pairingCodeValue(invitation: PairingInvitation) {
  return `${PAIRING_PREFIX}${encodeURIComponent(JSON.stringify(invitation))}`;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function PrivateAccessProvider({ children }: { children: React.ReactNode }) {
  const [unlocked, setUnlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [availability, setAvailability] = useState<BiometricAvailability | null>(null);
  const [privateContent, setPrivateContent] = useState<PrivateContentData | null>(null);
  const [provisioned, setProvisioned] = useState(false);
  const [provisioningVisible, setProvisioningVisible] = useState(false);
  const [setupSaved, setSetupSaved] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [deviceRole, setDeviceRole] = useState<DeviceIdentity['role'] | null>(null);
  const [pairingVisible, setPairingVisible] = useState(false);
  const [pairingInvitation, setPairingInvitation] = useState<PairingInvitation | null>(null);
  const [pairingIdentity, setPairingIdentity] = useState<DeviceIdentity | null>(null);
  const [pairingRequests, setPairingRequests] = useState<PairingRequest[]>([]);
  const [authorizedDevices, setAuthorizedDevices] = useState<VaultDevice[]>([]);
  const [pairingRequestId, setPairingRequestId] = useState<string | null>(null);
  const [pairingApproval, setPairingApproval] = useState<PairingResult | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const handlingCode = useRef(false);
  const nativeAuthenticationActive = useRef(false);
  const unlockedRef = useRef(false);
  const provisioningVisibleRef = useRef(false);
  const pairingVisibleRef = useRef(false);
  const appStateRef = useRef(AppState.currentState);
  const sessionVersion = useRef(0);
  const backgroundedAt = useRef<number | null>(null);
  const resumeSessionAfterBackground = useRef(false);
  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imageLoads = useRef(new Map<string, Promise<string>>());
  const privateCachePath = `${FileSystem.cacheDirectory ?? ''}private-vault/`;
  const runWithBiometricPrompt = useCallback(async <T,>(operation: () => Promise<T>) => {
    nativeAuthenticationActive.current = true;
    try {
      return await operation();
    } finally {
      nativeAuthenticationActive.current = false;
    }
  }, []);

  unlockedRef.current = unlocked;
  provisioningVisibleRef.current = provisioningVisible;
  pairingVisibleRef.current = pairingVisible;

  const clearPrivateCache = useCallback(async () => {
    try {
      if (!FileSystem.cacheDirectory) throw new Error('Private image cache directory is unavailable.');
      await FileSystem.deleteAsync(privateCachePath, { idempotent: true });
      await Image.clearMemoryCache();
    } catch (error) {
      console.warn('Private image cache could not be cleared:', error);
    }
  }, [privateCachePath]);

  const clearPrivateContent = useCallback(() => {
    unlockedRef.current = false;
    sessionVersion.current += 1;
    imageLoads.current.clear();
    setUnlocked(false);
    setPrivateContent(null);
    void clearPrivateCache();
  }, [clearPrivateCache]);

  const lockPrivateSession = useCallback(() => {
    backgroundedAt.current = null;
    resumeSessionAfterBackground.current = false;
    clearPrivateContent();
  }, [clearPrivateContent]);

  const assertActiveSession = useCallback((sessionAtStart: number) => {
    if (sessionAtStart !== sessionVersion.current || appStateRef.current !== 'active') {
      throw new Error('Private access was interrupted when the app left the foreground.');
    }
  }, []);

  const resetInactivityTimer = useCallback(() => {
    if (!unlockedRef.current) return;
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    inactivityTimer.current = setTimeout(() => {
      inactivityTimer.current = null;
      lockPrivateSession();
      setProvisioningVisible(false);
      setPairingVisible(false);
      setPairingInvitation(null);
      setPairingRequests([]);
      setAuthorizedDevices([]);
      setPairingRequestId(null);
      setPairingApproval(null);
      setCameraReady(false);
      setStatusMessage('Private session expired. Authenticate again to continue.');
      void PrivateVault.lock().catch((error) => {
        console.warn('Private session could not be locked after inactivity:', error);
      });
      if (appStateRef.current === 'active') {
        void PrivateVault.setScreenSecure(false).catch((error) => {
          console.warn('Screen privacy state could not be restored after inactivity:', error);
        });
      }
    }, INACTIVITY_TIMEOUT_MS);
  }, [lockPrivateSession]);

  useEffect(() => {
    if (!unlocked) {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      inactivityTimer.current = null;
      return;
    }
    resetInactivityTimer();
    return () => {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      inactivityTimer.current = null;
    };
  }, [resetInactivityTimer, unlocked]);

  const loadContentPackage = useCallback(async () => {
    if (encryptedManifestModule === null) {
      throw new Error('Encrypted private content has not been generated for this build.');
    }
    const sessionAtStart = sessionVersion.current;
    const asset = Asset.fromModule(encryptedManifestModule);
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error('The encrypted private-content package is unavailable.');

    const encryptedManifest = await FileSystem.readAsStringAsync(asset.localUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const plaintext = await PrivateVault.decryptText(encryptedManifest, 'manifest-v1');
    let content: PrivateContentData;
    try {
      content = JSON.parse(plaintext) as PrivateContentData;
    } catch {
      throw new Error('The encrypted private-content package is malformed.');
    }
    if (
      !content ||
      !Array.isArray(content.gallery) ||
      !Array.isArray(content.letters) ||
      !Array.isArray(content.shayari) ||
      !content.homeMessage ||
      typeof content.homeMessage.body !== 'string'
    ) {
      throw new Error('The encrypted private-content package has an invalid format.');
    }
    if (sessionAtStart !== sessionVersion.current) {
      throw new Error('Private content was locked while it was loading.');
    }
    setPrivateContent(content);
  }, []);

  const loadPrivateImage = useCallback((assetId: string) => {
    if (!unlockedRef.current) return Promise.reject(new Error('Private content is locked.'));
    const sessionAtStart = sessionVersion.current;
    const loadKey = `${sessionAtStart}:${assetId}`;
    const currentLoad = imageLoads.current.get(loadKey);
    if (currentLoad) return currentLoad;

    const load = (async () => {
      const assetModule = encryptedImageModules[assetId];
      if (assetModule === undefined) throw new Error(`Encrypted image ${assetId} is missing.`);
      const targetUri = `${privateCachePath}${assetId}.img`;
      const existing = await FileSystem.getInfoAsync(targetUri);
      if (!unlockedRef.current || sessionAtStart !== sessionVersion.current) {
        throw new Error('Private content was locked while the image was loading.');
      }
      if (existing.exists) return targetUri;

      const asset = Asset.fromModule(assetModule);
      await asset.downloadAsync();
      if (!asset.localUri) throw new Error(`Encrypted image ${assetId} is unavailable.`);
      const ciphertext = await FileSystem.readAsStringAsync(asset.localUri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const plaintext = await PrivateVault.decryptData(ciphertext, `image:${assetId}`);
      if (!unlockedRef.current || sessionAtStart !== sessionVersion.current) {
        throw new Error('Private content was locked while the image was loading.');
      }

      await FileSystem.makeDirectoryAsync(privateCachePath, { intermediates: true });
      await FileSystem.writeAsStringAsync(targetUri, plaintext, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (!unlockedRef.current || sessionAtStart !== sessionVersion.current) {
        await FileSystem.deleteAsync(targetUri, { idempotent: true });
        throw new Error('Private content was locked while the image was loading.');
      }
      return targetUri;
    })();

    imageLoads.current.set(loadKey, load);
    void load.finally(() => imageLoads.current.delete(loadKey)).catch(() => undefined);
    return load;
  }, [privateCachePath]);

  useEffect(() => {
    let active = true;
    void clearPrivateCache();
    if (Platform.OS !== 'android') {
      setAvailability({ available: false, reason: 'unsupported' });
      setReady(true);
      return () => {
        active = false;
      };
    }

    void Promise.all([
      PrivateVault.getBiometricAvailability(),
      PrivateVault.hasProvisionedKey(),
      PrivateVault.hasPendingIdentity(),
    ]).then(async ([nextAvailability, hasKey, hasPending]) => {
      const identity = hasKey || hasPending ? await PrivateVault.getDeviceIdentity() : null;
      if (!active) return;
      setAvailability(nextAvailability);
      setProvisioned(hasKey);
      setDeviceRole(identity?.role ?? null);
      setPairingIdentity(identity?.role === 'pending' ? identity : null);
      setReady(true);
    }).catch((error: unknown) => {
      if (!active) return;
      setAvailability({ available: false, reason: 'unsupported' });
      setStatusMessage(errorMessage(error, 'Private access could not be initialized.'));
      setReady(true);
    });

    const nativeSubscription = PrivateVault.addListener('onLocked', () => {
      lockPrivateSession();
      setCameraReady(false);
      setProvisioningVisible(false);
      setPairingVisible(false);
      setPairingInvitation(null);
      setPairingRequests([]);
      setAuthorizedDevices([]);
      setPairingRequestId(null);
      setPairingApproval(null);
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (nativeAuthenticationActive.current) {
        if (state === 'active') appStateRef.current = state;
        return;
      }
      appStateRef.current = state;
      if (state !== 'active') {
        if (backgroundedAt.current === null) {
          backgroundedAt.current = Date.now();
          resumeSessionAfterBackground.current =
            unlockedRef.current &&
            !provisioningVisibleRef.current &&
            !pairingVisibleRef.current;
        }
        if (unlockedRef.current || provisioningVisibleRef.current || pairingVisibleRef.current) {
          void PrivateVault.setScreenSecure(true).catch((error) => {
            console.warn('Screen privacy could not be maintained in the background:', error);
          });
        }
        if (resumeSessionAfterBackground.current) {
          clearPrivateContent();
        } else {
          lockPrivateSession();
          void PrivateVault.lock().catch((error) => {
            console.warn('Private session could not be locked while backgrounding:', error);
          });
        }
        setCameraReady(false);
        setProvisioningVisible(false);
        setPairingVisible(false);
        setPairingInvitation(null);
        setPairingRequests([]);
        setAuthorizedDevices([]);
        setPairingRequestId(null);
        setPairingApproval(null);
        return;
      }
      const awaySince = backgroundedAt.current;
      const canResume = resumeSessionAfterBackground.current;
      backgroundedAt.current = null;
      resumeSessionAfterBackground.current = false;
      if (awaySince !== null && canResume) {
        if (Date.now() - awaySince <= INACTIVITY_TIMEOUT_MS) {
          const sessionAtStart = sessionVersion.current;
          void (async () => {
            try {
              await clearPrivateCache();
              await loadContentPackage();
              assertActiveSession(sessionAtStart);
              unlockedRef.current = true;
              setUnlocked(true);
              setStatusMessage('');
            } catch (error) {
              lockPrivateSession();
              await PrivateVault.lock().catch((lockError) => {
                console.warn('Private session could not be locked after resume failed:', lockError);
              });
              setStatusMessage(errorMessage(error, 'Authenticate again to continue.'));
              await PrivateVault.setScreenSecure(false).catch((screenError) => {
                console.warn('Screen privacy state could not be restored:', screenError);
              });
            }
          })();
        } else {
          lockPrivateSession();
          void PrivateVault.lock().catch((error) => {
            console.warn('Expired private session could not be locked:', error);
          });
          setStatusMessage('Private session expired. Authenticate again to continue.');
          void PrivateVault.setScreenSecure(false).catch((error) => {
            console.warn('Screen privacy state could not be restored:', error);
          });
        }
        return;
      }
      if (!unlockedRef.current && !provisioningVisibleRef.current && !pairingVisibleRef.current) {
        void PrivateVault.setScreenSecure(false).catch((error) => {
          console.warn('Screen privacy state could not be restored:', error);
        });
      }
    });

    return () => {
      active = false;
      nativeSubscription.remove();
      appStateSubscription.remove();
    };
  }, [assertActiveSession, clearPrivateCache, clearPrivateContent, lockPrivateSession, loadContentPackage]);

  const startPairing = useCallback(async () => {
    const sessionAtStart = sessionVersion.current;
    setPairingInvitation(null);
    setPairingRequests([]);
    setAuthorizedDevices([]);
    setPairingApproval(null);
    setStatusMessage('');
    setPairingVisible(true);
    try {
      await PrivateVault.setScreenSecure(true);
      assertActiveSession(sessionAtStart);
      const identity = await PrivateVault.getDeviceIdentity();
      assertActiveSession(sessionAtStart);
      setDeviceRole(identity.role);
      if (identity.role !== 'primary') {
        setStatusMessage('Only the primary device can authorize another phone.');
        return;
      }
      if (!isVaultSyncConfigured()) {
        setStatusMessage('Pairing requires the private sync service. Local access remains available offline.');
        return;
      }
      await registerPrimaryDevice(identity);
      assertActiveSession(sessionAtStart);
      const invitation = await createPairingInvitation(identity);
      assertActiveSession(sessionAtStart);
      setPairingInvitation(invitation);
      const devices = await listVaultDevices(identity.vaultId, identity.deviceId);
      assertActiveSession(sessionAtStart);
      setAuthorizedDevices(devices);
      setStatusMessage('Show this code to the second device. Confirm its fingerprint before approving it.');
    } catch (error) {
      setStatusMessage(errorMessage(error, 'A pairing invitation could not be created.'));
    }
  }, [assertActiveSession]);

  const activateHiddenAccess = useCallback(async () => {
    if (!ready) return;
    if (unlockedRef.current) {
      try {
        await startPairing();
      } catch (error) {
        setStatusMessage(errorMessage(error, 'Pairing could not be started.'));
      }
      return;
    }
    if (Platform.OS !== 'android' || !availability?.available) {
      setStatusMessage('Strong biometric authentication is not available on this device.');
      setProvisioningVisible(true);
      await PrivateVault.setScreenSecure(true);
      return;
    }
    if (!provisioned) {
      setStatusMessage('');
      setCameraReady(false);
      setProvisioningVisible(true);
      await PrivateVault.setScreenSecure(true);
      return;
    }

    try {
      const sessionAtStart = sessionVersion.current;
      await PrivateVault.setScreenSecure(true);
      assertActiveSession(sessionAtStart);
      await runWithBiometricPrompt(() => PrivateVault.unlock());
      assertActiveSession(sessionAtStart);
      await loadContentPackage();
      assertActiveSession(sessionAtStart);
      const identity = await PrivateVault.getDeviceIdentity();
      assertActiveSession(sessionAtStart);
      unlockedRef.current = true;
      setDeviceRole(identity.role);
      setUnlocked(true);
      setStatusMessage('');
    } catch (error) {
      await PrivateVault.lock().catch((lockError) => {
        console.warn('Private session could not be locked after an unlock error:', lockError);
      });
      await clearPrivateCache();
      setPrivateContent(null);
      if (appStateRef.current === 'active') {
        await PrivateVault.setScreenSecure(false).catch((screenError) => {
          console.warn('Screen privacy state could not be restored:', screenError);
        });
      }
      const code = (error as { code?: string } | null)?.code;
      setStatusMessage(
        code === 'BIOMETRIC_ENROLLMENT_CHANGED'
          ? 'Biometric enrollment changed. Set up this phone again with the saved bootstrap code or an authorized device invitation.'
          : error instanceof Error && error.message.includes('has not been generated')
            ? 'The encrypted content package is not included in this build.'
            : 'Authentication was not completed.',
      );
      if (code === 'BIOMETRIC_ENROLLMENT_CHANGED') {
        setProvisioned(false);
        setDeviceRole(null);
        setPairingIdentity(null);
        setProvisioningVisible(true);
        await PrivateVault.setScreenSecure(true);
      }
    }
  }, [assertActiveSession, availability, clearPrivateCache, loadContentPackage, provisioned, ready, runWithBiometricPrompt, startPairing]);

  const handleProvisioningCode = useCallback(async (data: string) => {
    if (handlingCode.current) return;
    const sessionAtStart = sessionVersion.current;
    const bootstrapMatch = /^arya-vault-bootstrap:v2:([0-9a-f-]{36}):([A-Za-z0-9+/=]{43,44})$/i.exec(data.trim());
    handlingCode.current = true;
    setSetupSaved(false);
    setCameraReady(false);
    setStatusMessage('');
    try {
      if (bootstrapMatch) {
        const identity = await runWithBiometricPrompt(() =>
          PrivateVault.initializePrimaryVault(bootstrapMatch[1], bootstrapMatch[2]),
        );
        setProvisioned(true);
        setDeviceRole(identity.role);
        assertActiveSession(sessionAtStart);
        await loadContentPackage();
        assertActiveSession(sessionAtStart);
        unlockedRef.current = true;
        setUnlocked(true);
        setProvisioningVisible(false);
        if (isVaultSyncConfigured()) {
          void registerPrimaryDevice(identity).catch((error: unknown) => {
            setStatusMessage(errorMessage(error, 'The device is ready locally, but could not register with the sync service.'));
          });
        }
        return;
      }

      const invitation = parsePairingCode(data.trim());
      const identity = await runWithBiometricPrompt(() => PrivateVault.createPairingIdentity());
      assertActiveSession(sessionAtStart);
      setPairingIdentity(identity);
      setDeviceRole('pending');
      setPairingInvitation(invitation);
      const request = await requestPairing(invitation, identity);
      assertActiveSession(sessionAtStart);
      setPairingRequestId(request.requestId);
      setPairingApproval(null);
      setProvisioningVisible(false);
      setPairingVisible(true);
      setStatusMessage('Verify the primary-device fingerprint with your partner while approval is pending.');
    } catch (error) {
      unlockedRef.current = false;
      setUnlocked(false);
      setPrivateContent(null);
      await PrivateVault.lock().catch((lockError) => {
        console.warn('Private session could not be locked after provisioning failure:', lockError);
      });
      await clearPrivateCache();
      let hasProvisionedKey = false;
      try {
        hasProvisionedKey = await PrivateVault.hasProvisionedKey();
      } catch (stateError) {
        console.warn('Provisioning state could not be checked after setup failed:', stateError);
      }
      if (hasProvisionedKey) {
        setProvisioned(true);
        setSetupSaved(true);
        setCameraReady(false);
        setStatusMessage(
          'Setup was saved. Close this screen, then tap Arya seven times to authenticate. Do not scan the setup QR again.',
        );
      } else {
        setStatusMessage(errorMessage(error, 'The QR code could not be accepted.'));
        setCameraReady(appStateRef.current === 'active');
      }
    } finally {
      handlingCode.current = false;
    }
  }, [assertActiveSession, clearPrivateCache, loadContentPackage, runWithBiometricPrompt]);

  const refreshPairingInvitation = useCallback(async () => {
    setPairingBusy(true);
    setStatusMessage('');
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      await registerPrimaryDevice(identity);
      const invitation = await createPairingInvitation(identity);
      setPairingInvitation(invitation);
      setPairingRequests([]);
      setAuthorizedDevices(await listVaultDevices(identity.vaultId, identity.deviceId));
    } catch (error) {
      setStatusMessage(errorMessage(error, 'A new pairing invitation could not be created.'));
    } finally {
      setPairingBusy(false);
    }
  }, []);

  const approveDevice = useCallback(async (request: PairingRequest) => {
    setPairingBusy(true);
    setStatusMessage('');
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      const envelope = await PrivateVault.encryptVaultKeyForDevice(
        request.hpkePublicKeyset,
        identity.vaultId,
        request.deviceId,
      );
      const signature = await PrivateVault.signPairingEnvelope(identity.vaultId, request.deviceId, envelope);
      await approvePairingRequest(request.requestId, envelope, signature);
      setPairingRequests((current) => current.filter((entry) => entry.requestId !== request.requestId));
      setAuthorizedDevices(await listVaultDevices(identity.vaultId, identity.deviceId));
      setStatusMessage('The authorized device can now finish pairing.');
    } catch (error) {
      setStatusMessage(errorMessage(error, 'The device could not be approved.'));
    } finally {
      setPairingBusy(false);
    }
  }, []);

  const confirmDeviceRevocation = useCallback(async (deviceId: string) => {
    setPairingBusy(true);
    setStatusMessage('');
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      await revokeVaultDevice(identity.vaultId, identity.deviceId, deviceId);
      setAuthorizedDevices((current) => current.filter((device) => device.deviceId !== deviceId));
      setStatusMessage('The device was revoked from future pairing and sync access. Data already on that phone cannot be erased remotely.');
    } catch (error) {
      setStatusMessage(errorMessage(error, 'The device could not be revoked.'));
    } finally {
      setPairingBusy(false);
    }
  }, []);

  const revokeDevice = useCallback((deviceId: string) => {
    Alert.alert(
      'Revoke this device?',
      'It will lose future pairing and sync access. Data already on that phone cannot be erased remotely.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: () => void confirmDeviceRevocation(deviceId),
        },
      ],
    );
  }, [confirmDeviceRevocation]);

  const declineDevice = useCallback(async (requestId: string) => {
    setPairingBusy(true);
    setStatusMessage('');
    try {
      await rejectPairingRequest(requestId);
      setPairingRequests((current) => current.filter((entry) => entry.requestId !== requestId));
      setStatusMessage('The pairing request was declined.');
    } catch (error) {
      setStatusMessage(errorMessage(error, 'The pairing request could not be declined.'));
    } finally {
      setPairingBusy(false);
    }
  }, []);

  const acceptPairingApproval = useCallback(async () => {
    if (
      !pairingApproval ||
      pairingApproval.status !== 'approved' ||
      !pairingRequestId ||
      !pairingInvitation ||
      !pairingIdentity
    ) {
      return;
    }
    setPairingBusy(true);
    setStatusMessage('');
    const sessionAtStart = sessionVersion.current;
    try {
      await SecureStore.setItemAsync(PENDING_PAIRING_CONFIRMATION_KEY, pairingRequestId);
      assertActiveSession(sessionAtStart);
      const identity = await runWithBiometricPrompt(() =>
        PrivateVault.completePairing(
          pairingInvitation.vaultId,
          pairingIdentity.deviceId,
          pairingApproval.envelope,
          pairingApproval.signature,
          pairingInvitation.primarySigningPublicKeyset,
        ),
      );
      setProvisioned(true);
      setDeviceRole(identity.role);
      assertActiveSession(sessionAtStart);
      await loadContentPackage();
      assertActiveSession(sessionAtStart);
      unlockedRef.current = true;
      setUnlocked(true);
      setPairingVisible(false);
      setPairingRequestId(null);
      setPairingApproval(null);
      setStatusMessage('');
    } catch (error) {
      unlockedRef.current = false;
      setUnlocked(false);
      setPrivateContent(null);
      await PrivateVault.lock().catch((lockError) => {
        console.warn('Private session could not be locked after pairing failure:', lockError);
      });
      await clearPrivateCache();
      setStatusMessage(errorMessage(error, 'The pairing approval could not be verified.'));
    } finally {
      setPairingBusy(false);
    }
  }, [assertActiveSession, clearPrivateCache, loadContentPackage, pairingApproval, pairingIdentity, pairingInvitation, pairingRequestId, runWithBiometricPrompt]);

  useEffect(() => {
    if (
      !pairingVisible ||
      !unlocked ||
      deviceRole !== 'primary' ||
      !pairingInvitation ||
      !isVaultSyncConfigured()
    ) {
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      try {
        const [requests, devices] = await Promise.all([
          listPairingRequests(pairingInvitation.vaultId, pairingInvitation.primaryDeviceId),
          listVaultDevices(pairingInvitation.vaultId, pairingInvitation.primaryDeviceId),
        ]);
        if (active) {
          setPairingRequests(requests);
          setAuthorizedDevices(devices);
        }
      } catch (error) {
        if (active) setStatusMessage(errorMessage(error, 'Pending device requests could not be loaded.'));
      } finally {
        if (active) timer = setTimeout(() => void poll(), 2500);
      }
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [deviceRole, pairingInvitation?.vaultId, pairingVisible, unlocked]);

  useEffect(() => {
    if (!pairingVisible || !pairingRequestId || !pairingInvitation) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      try {
        const result = await getPairingResult(pairingRequestId);
        if (!active) return;
        if (result.status === 'approved') {
          setPairingApproval(result);
          setStatusMessage('The primary device approved this phone. Finish setup to unlock the vault.');
          return;
        }
        if (result.status === 'rejected' || result.status === 'expired') {
          setPairingRequestId(null);
          setStatusMessage(result.status === 'expired' ? 'The pairing request expired.' : 'The primary device declined this request.');
          return;
        }
      } catch (error) {
        if (active) setStatusMessage(errorMessage(error, 'Pairing approval could not be checked.'));
      }
      if (active) timer = setTimeout(() => void poll(), 2500);
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [pairingInvitation, pairingRequestId, pairingVisible]);

  useEffect(() => {
    if (!unlocked || deviceRole !== 'paired' || !isVaultSyncConfigured()) return;
    let active = true;
    void (async () => {
      const requestId = await SecureStore.getItemAsync(PENDING_PAIRING_CONFIRMATION_KEY);
      if (!requestId || !active) return;
      const identity = await PrivateVault.getDeviceIdentity();
      const signature = await PrivateVault.signPairingConfirmation(
        requestId,
        identity.vaultId,
        identity.deviceId,
      );
      await confirmPairing(requestId, identity.vaultId, identity.deviceId, signature);
      await SecureStore.deleteItemAsync(PENDING_PAIRING_CONFIRMATION_KEY);
      if (active) setStatusMessage('');
    })().catch((error: unknown) => {
      if (active) {
        setStatusMessage(errorMessage(
          error,
          'This phone is unlocked locally, but server authorization is still pending.',
        ));
      }
    });
    return () => {
      active = false;
    };
  }, [deviceRole, unlocked]);

  const closeProvisioning = useCallback(() => {
    setProvisioningVisible(false);
    setSetupSaved(false);
    setCameraReady(false);
    if (appStateRef.current === 'active' && !unlockedRef.current && !pairingVisibleRef.current) {
      void PrivateVault.setScreenSecure(false);
    }
  }, []);

  const closePairing = useCallback(() => {
    setPairingVisible(false);
    setPairingInvitation(null);
    setPairingRequests([]);
    setAuthorizedDevices([]);
    setPairingRequestId(null);
    setPairingApproval(null);
    if (appStateRef.current === 'active' && !unlockedRef.current && !provisioningVisibleRef.current) {
      void PrivateVault.setScreenSecure(false);
    }
  }, []);

  const contextValue = useMemo(
    () => ({
      unlocked,
      ready,
      availability,
      privateContent,
      loadPrivateImage,
      activateHiddenAccess,
    }),
    [unlocked, ready, availability, privateContent, loadPrivateImage, activateHiddenAccess],
  );

  return (
    <PrivateAccessContext.Provider value={contextValue}>
      <View style={{ flex: 1 }} onTouchStart={resetInactivityTimer}>
        {children}
        {provisioningVisible && (
          <ProvisioningModal
            availability={availability}
            cameraPermission={cameraPermission}
            cameraReady={cameraReady}
            setupSaved={setupSaved}
            statusMessage={statusMessage}
            onRequestPermission={() => void requestCameraPermission()}
            onCameraReady={() => setCameraReady(true)}
            onCode={handleProvisioningCode}
            onClose={closeProvisioning}
          />
        )}
        <PairingModal
          visible={pairingVisible}
          role={deviceRole}
          invitation={pairingInvitation}
          identity={pairingIdentity}
          requests={pairingRequests}
          devices={authorizedDevices}
          approval={pairingApproval}
          busy={pairingBusy}
          statusMessage={statusMessage}
          onRefresh={() => void refreshPairingInvitation()}
          onApprove={(request) => void approveDevice(request)}
          onDecline={(requestId) => void declineDevice(requestId)}
          onRevoke={(deviceId) => void revokeDevice(deviceId)}
          onFinish={() => void acceptPairingApproval()}
          onClose={closePairing}
        />
      </View>
    </PrivateAccessContext.Provider>
  );
}

export function usePrivateAccess() {
  const context = useContext(PrivateAccessContext);
  if (!context) throw new Error('usePrivateAccess must be used within PrivateAccessProvider.');
  return context;
}

export function usePrivateContent() {
  const { privateContent } = usePrivateAccess();
  const content = privateContent ?? EMPTY_CONTENT;
  return {
    galleryItems: content.gallery,
    loveLetters: content.letters,
    shayariList: content.shayari,
    homeMessage: content.homeMessage,
  };
}

function ProvisioningModal({
  availability,
  cameraPermission,
  cameraReady,
  setupSaved,
  statusMessage,
  onRequestPermission,
  onCameraReady,
  onCode,
  onClose,
}: {
  availability: BiometricAvailability | null;
  cameraPermission: ReturnType<typeof useCameraPermissions>[0];
  cameraReady: boolean;
  setupSaved: boolean;
  statusMessage: string;
  onRequestPermission: () => void;
  onCameraReady: () => void;
  onCode: (data: string) => void;
  onClose: () => void;
}) {
  const [importingQr, setImportingQr] = useState(false);
  const [importError, setImportError] = useState('');
  const biometricUnavailable = !availability?.available;
  const permissionGranted = cameraPermission?.granted === true;
  const canAskPermission = cameraPermission?.canAskAgain !== false;

  const importPairingQr = async () => {
    setImportError('');
    setImportingQr(true);
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });
      if (selection.canceled) return;
      const imageUri = selection.assets[0]?.uri;
      if (!imageUri) throw new Error('The selected image could not be opened.');

      const codes = await scanFromURLAsync(imageUri, ['qr']);
      const data = codes.find((code) => code.type === 'qr')?.data;
      if (!data) throw new Error('No QR code was found in that image.');
      if (!data.startsWith(PAIRING_PREFIX)) {
        throw new Error('Choose a pairing invitation QR. The primary setup QR must stay on Device A.');
      }
      onCode(data);
    } catch (error) {
      setImportError(errorMessage(error, 'The invitation QR could not be read.'));
    } finally {
      setImportingQr(false);
    }
  };

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Continue</Text>
          <Text style={styles.body}>
            {biometricUnavailable
              ? 'Strong biometric authentication is required on this device.'
              : 'Scan the one-time setup code or an approved device invitation.'}
          </Text>

          {setupSaved ? null : biometricUnavailable ? null : permissionGranted ? (
            <View style={styles.cameraFrame}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onCameraReady={onCameraReady}
                onBarcodeScanned={cameraReady ? ({ data }) => onCode(data) : undefined}
              />
              {!cameraReady && <ActivityIndicator style={StyleSheet.absoluteFill} color="#FF8CCB" />}
            </View>
          ) : canAskPermission ? (
            <Pressable onPress={onRequestPermission} style={styles.action}>
              <Text style={styles.actionText}>Allow camera to scan QR</Text>
            </Pressable>
          ) : (
            <Text style={styles.body}>Camera permission is disabled. Enable it in Android Settings to continue.</Text>
          )}

          {!setupSaved && !biometricUnavailable ? (
            <Pressable disabled={importingQr} onPress={() => void importPairingQr()} style={styles.secondaryAction}>
              <Text style={styles.actionText}>{importingQr ? 'Reading QR…' : 'Choose pairing QR image'}</Text>
            </Pressable>
          ) : null}
          {importError ? <Text style={styles.error}>{importError}</Text> : null}
          {statusMessage ? <Text style={styles.error}>{statusMessage}</Text> : null}
          <Pressable onPress={onClose} style={styles.cancel}>
            <Text style={styles.cancelText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function PairingModal({
  visible,
  role,
  invitation,
  identity,
  requests,
  devices,
  approval,
  busy,
  statusMessage,
  onRefresh,
  onApprove,
  onDecline,
  onRevoke,
  onFinish,
  onClose,
}: {
  visible: boolean;
  role: DeviceIdentity['role'] | null;
  invitation: PairingInvitation | null;
  identity: DeviceIdentity | null;
  requests: PairingRequest[];
  devices: VaultDevice[];
  approval: PairingResult | null;
  busy: boolean;
  statusMessage: string;
  onRefresh: () => void;
  onApprove: (request: PairingRequest) => void;
  onDecline: (requestId: string) => void;
  onRevoke: (deviceId: string) => void;
  onFinish: () => void;
  onClose: () => void;
}) {
  const qrCodeRef = useRef<{ toDataURL(callback: (base64: string) => void): void } | null>(null);
  const [sharingInvitation, setSharingInvitation] = useState(false);
  const [shareError, setShareError] = useState('');
  const isPrimary = role === 'primary';
  const isPendingDevice = role === 'pending';

  const shareInvitationQr = async () => {
    setShareError('');
    setSharingInvitation(true);
    let imageUri: string | null = null;
    try {
      if (!qrCodeRef.current) throw new Error('The invitation QR is not ready yet.');
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is unavailable on this device.');
      if (!FileSystem.cacheDirectory) throw new Error('Temporary file storage is unavailable.');

      const base64 = await new Promise<string>((resolve) => {
        qrCodeRef.current?.toDataURL(resolve);
      });
      const privateCache = `${FileSystem.cacheDirectory}private-vault/`;
      await FileSystem.makeDirectoryAsync(privateCache, { intermediates: true });
      imageUri = `${privateCache}pairing-invitation.png`;
      await FileSystem.writeAsStringAsync(imageUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await Sharing.shareAsync(imageUri, {
        mimeType: 'image/png',
        dialogTitle: 'Share pairing invitation',
      });
    } catch (error) {
      setShareError(errorMessage(error, 'The pairing QR could not be shared.'));
    } finally {
      if (imageUri) {
        await FileSystem.deleteAsync(imageUri, { idempotent: true }).catch((error) => {
          console.warn('Temporary pairing QR could not be removed:', error);
        });
      }
      setSharingInvitation(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Continue</Text>
          {isPrimary && invitation ? (
            <>
              <Text style={styles.body}>Scan with the second phone. This invitation expires shortly.</Text>
              <View style={styles.qrFrame}>
                <QRCode
                  value={pairingCodeValue(invitation)}
                  size={210}
                  getRef={(ref) => {
                    qrCodeRef.current = ref;
                  }}
                />
              </View>
              <Pressable
                disabled={sharingInvitation || busy}
                onPress={() => void shareInvitationQr()}
                style={styles.action}
              >
                <Text style={styles.actionText}>
                  {sharingInvitation ? 'Preparing QR…' : 'Share invitation QR'}
                </Text>
              </Pressable>
              {shareError ? <Text style={styles.error}>{shareError}</Text> : null}
              <Text style={styles.fingerprint}>Primary fingerprint: {invitation.primaryFingerprint}</Text>
              <Text style={styles.body}>Compare the second phone&apos;s fingerprint with its owner before approving.</Text>
              {devices.map((device) => (
                <View key={device.deviceId} style={styles.requestCard}>
                  <Text style={styles.requestTitle}>
                    {device.active ? 'Authorized device' : 'Pairing not completed'}
                  </Text>
                  <Text style={styles.fingerprint}>Fingerprint: {device.fingerprint}</Text>
                  <Pressable
                    disabled={busy}
                    onPress={() => onRevoke(device.deviceId)}
                    style={styles.secondaryAction}
                  >
                    <Text style={styles.actionText}>Revoke device</Text>
                  </Pressable>
                </View>
              ))}
              {requests.map((request) => (
                <View key={request.requestId} style={styles.requestCard}>
                  <Text style={styles.requestTitle}>New device request</Text>
                  <Text style={styles.fingerprint}>Fingerprint: {request.fingerprint}</Text>
                  <View style={styles.buttonRow}>
                    <Pressable disabled={busy} onPress={() => onDecline(request.requestId)} style={styles.secondaryAction}>
                      <Text style={styles.actionText}>Decline</Text>
                    </Pressable>
                    <Pressable disabled={busy} onPress={() => onApprove(request)} style={styles.action}>
                      <Text style={styles.actionText}>Approve</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
              <Pressable disabled={busy} onPress={onRefresh} style={styles.secondaryAction}>
                <Text style={styles.actionText}>{busy ? 'Please wait…' : 'New invitation'}</Text>
              </Pressable>
            </>
          ) : isPendingDevice && identity ? (
            <>
              <Text style={styles.body}>
                {approval?.status === 'approved'
                  ? 'Approval received. Authenticate locally to finish pairing.'
                  : 'Waiting for the primary device to approve this phone.'}
              </Text>
              {invitation ? <Text style={styles.fingerprint}>Primary fingerprint: {invitation.primaryFingerprint}</Text> : null}
              <Text style={styles.fingerprint}>This phone fingerprint: {identity.fingerprint}</Text>
              {approval?.status === 'approved' ? (
                <Pressable disabled={busy} onPress={onFinish} style={styles.action}>
                  <Text style={styles.actionText}>{busy ? 'Please wait…' : 'Finish pairing'}</Text>
                </Pressable>
              ) : null}
            </>
          ) : (
            <Text style={styles.body}>Pairing is unavailable until this device is set up and connected.</Text>
          )}

          {statusMessage ? <Text style={styles.error}>{statusMessage}</Text> : null}
          <Pressable onPress={onClose} style={styles.cancel}>
            <Text style={styles.cancelText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.82)',
  },
  card: {
    gap: 14,
    maxHeight: '90%',
    padding: 20,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,140,203,0.35)',
    backgroundColor: '#1A0030',
  },
  title: { color: '#FFE5F1', fontSize: 20, fontWeight: '800' },
  body: { color: '#D5B3CA', fontSize: 14, lineHeight: 20 },
  cameraFrame: {
    height: 260,
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: '#0D0018',
  },
  qrFrame: {
    alignSelf: 'center',
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  action: {
    minHeight: 46,
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    backgroundColor: '#B00068',
  },
  secondaryAction: {
    minHeight: 46,
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    backgroundColor: '#56344C',
  },
  actionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  error: { color: '#FFB7C7', fontSize: 13, lineHeight: 18 },
  fingerprint: { color: '#FFE5F1', fontSize: 12, lineHeight: 18, fontWeight: '700' },
  requestCard: {
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  requestTitle: { color: '#FFE5F1', fontSize: 14, fontWeight: '800' },
  buttonRow: { flexDirection: 'row', gap: 10 },
  cancel: { alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 10 },
  cancelText: { color: '#FFB3D9', fontSize: 14, fontWeight: '700' },
});
