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
  Animated,
  AppState,
  Alert,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Asset } from 'expo-asset';
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import * as Sharing from 'expo-sharing';
import * as SecureStore from 'expo-secure-store';
import QRCode from 'react-native-qrcode-svg';
import {
  approvePairingRequest,
  checkDeviceAccessStatus,
  confirmPairing,
  createPairingInvitation,
  createSessionRecoveryNonce,
  getCurrentSyncAuthUserId,
  getPairingResult,
  isVaultSyncConfigured,
  listPairingRequests,
  listVaultDevices,
  PairingInvitation,
  PairingRequest,
  PairingResult,
  rebindDeviceSession,
  registerPrimaryDevice,
  registerSessionRecoveryHandler,
  rejectPairingRequest,
  resetVaultAuthSession,
  revokeVaultDevice,
  requestPairing,
  VaultDevice,
} from './VaultSyncService';
import { clearSessionNavigationMemory } from '@/services/navigation/lastSectionNavigation';
import { encryptedImageModules, encryptedManifestModule } from './generatedAssets';
import {
  extractQrDataFromScanResults,
  formatPrivateVaultError,
  hasReachedDeviceLimit,
  hasValidPairingInvitationShape,
  MAX_PAIRED_DEVICES,
  MAX_VAULT_DEVICES,
  PAIRING_PREFIX,
  parseBootstrapCode,
  parsePairingCode,
  parseProvisioningOrPairingCode,
} from './pairingProtocol';
import { PrivateVault, type BiometricAvailability, type DeviceIdentity } from './src';
import {
  evaluateBackgroundTransition,
  shouldLockImmediatelyWhenCallEnds,
  shouldLockOnInactivityTick,
  type ActiveCallSessionClaim,
} from './callBiometricPolicy';
import type { PrivateContentData } from './types';
import { sanitizePrivateContentForDisplay } from '@/services/letters/displaySanitizer';
import {
  PRIMARY_PERMANENT_DISPLAY_NAME,
  validatePermanentDisplayName,
} from '@/services/sync/privateSpaceModel';

type StatusTone = 'info' | 'success' | 'error';

type ImageLoadPriority = 'low' | 'normal' | 'high';

type QueuedDecryptJob = {
  loadKey: string;
  priorityRank: number;
  session: number;
  run: () => Promise<string>;
  resolve: (uri: string) => void;
  reject: (error: unknown) => void;
};

const PRIORITY_RANK: Record<ImageLoadPriority, number> = {
  low: 0,
  normal: 1,
  high: 2,
};
const MAX_CONCURRENT_IMAGE_DECRYPTS = Platform.OS === 'android' ? 2 : 3;

type PrivateAccessContextValue = {
  unlocked: boolean;
  audioAuthorized: boolean;
  ready: boolean;
  isPrimaryDevice: boolean;
  availability: BiometricAvailability | null;
  privateContent: PrivateContentData | null;
  authStatusMessage: string;
  authStatusTone: StatusTone;
  activateHiddenAccess(): Promise<void>;
  unlockForActiveCall(): Promise<boolean>;
  openDeviceManagement(): Promise<void>;
  handleRemoteDeviceRevoked(options?: { openProvisioning?: boolean }): Promise<void>;
  rePairCurrentDevice(): Promise<void>;
  loadPrivateImage(assetId: string, priority?: ImageLoadPriority): Promise<string>;
  getCachedPrivateImageUri(assetId: string): string | null;
  registerActiveCallSession(claim: ActiveCallSessionClaim | null): void;
  runWithSystemPermissionPrompt<T>(operation: () => Promise<T>): Promise<T>;
  runWithExternalActivity<T>(
    kind: 'picker' | 'share' | 'permission',
    operation: () => Promise<T>,
  ): Promise<T>;
};

const PrivateAccessContext = createContext<PrivateAccessContextValue | null>(null);
const EMPTY_CONTENT: PrivateContentData = {
  gallery: [],
  letters: [],
  shayari: [],
  homeMessage: { title: '', body: '', signature: '' },
};
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
const PENDING_PAIRING_CONFIRMATION_KEY = 'arya-private-vault-pairing-confirmation-v1';
const PENDING_PAIRING_STATE_KEY = 'arya-private-vault-pending-state-v1';
export const PENDING_PAIRED_DISPLAY_NAME_KEY = 'arya-private-vault-pending-display-name-v1';

type PersistedPendingPairingState = {
  deviceId: string;
  requestId: string;
  invitation: PairingInvitation;
};

async function persistPendingPairingState(state: PersistedPendingPairingState) {
  await SecureStore.setItemAsync(PENDING_PAIRING_STATE_KEY, JSON.stringify(state));
}

async function clearPendingPairingState() {
  await SecureStore.deleteItemAsync(PENDING_PAIRING_STATE_KEY).catch((error) => {
    console.warn('Persisted pending pairing state could not be cleared:', error);
  });
}

async function loadPendingPairingState(expectedDeviceId: string): Promise<PersistedPendingPairingState | null> {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_PAIRING_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPendingPairingState>;
    if (
      parsed.deviceId !== expectedDeviceId ||
      typeof parsed.requestId !== 'string' ||
      parsed.requestId.trim().length === 0 ||
      !hasValidPairingInvitationShape(parsed.invitation)
    ) {
      return null;
    }
    return {
      deviceId: parsed.deviceId,
      requestId: parsed.requestId,
      invitation: parsed.invitation,
    };
  } catch {
    return null;
  }
}

function pairingCodeValue(invitation: PairingInvitation) {
  return `${PAIRING_PREFIX}${encodeURIComponent(JSON.stringify(invitation))}`;
}

function errorMessage(error: unknown, fallback: string) {
  return formatPrivateVaultError(error, fallback);
}

export function PrivateAccessProvider({ children }: { children: React.ReactNode }) {
  const [unlocked, setUnlocked] = useState(false);
  const [audioAuthorized, setAudioAuthorized] = useState(false);
  const [ready, setReady] = useState(false);
  const [availability, setAvailability] = useState<BiometricAvailability | null>(null);
  const [privateContent, setPrivateContent] = useState<PrivateContentData | null>(null);
  const [provisioned, setProvisioned] = useState(false);
  const [provisioningVisible, setProvisioningVisible] = useState(false);
  const [setupSaved, setSetupSaved] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusTone, setStatusTone] = useState<StatusTone>('info');
  const setStatus = useCallback((message: string, tone: StatusTone = 'info') => {
    setStatusMessage(message);
    setStatusTone(message ? tone : 'info');
  }, []);
  const [deviceRole, setDeviceRole] = useState<DeviceIdentity['role'] | null>(null);
  const [pairingVisible, setPairingVisible] = useState(false);
  const [pairingInvitation, setPairingInvitation] = useState<PairingInvitation | null>(null);
  const [pairingIdentity, setPairingIdentity] = useState<DeviceIdentity | null>(null);
  const [pairingRequests, setPairingRequests] = useState<PairingRequest[]>([]);
  const [authorizedDevices, setAuthorizedDevices] = useState<VaultDevice[]>([]);
  const [pairingRequestId, setPairingRequestId] = useState<string | null>(null);
  const [pairingApproval, setPairingApproval] = useState<PairingResult | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [primarySyncReady, setPrimarySyncReady] = useState(false);
  const handlingCode = useRef(false);
  const activatingAccessRef = useRef(false);
  const completingPairingRef = useRef(false);
  const revokingLocalRef = useRef(false);
  const nativeAuthenticationActive = useRef(false);
  const externalActivityRef = useRef<'picker' | 'share' | 'permission' | null>(null);
  const externalActivityDepthRef = useRef(0);
  const externalResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const externalPendingClearRef = useRef(false);
  const externalBackgroundedAtRef = useRef<number | null>(null);
  const activeCallSessionRef = useRef<ActiveCallSessionClaim | null>(null);
  const callBackgroundedAtRef = useRef<number | null>(null);
  const restorePairingOnActiveRef = useRef(false);
  const unlockedRef = useRef(false);
  const provisioningVisibleRef = useRef(false);
  const pairingVisibleRef = useRef(false);
  const appStateRef = useRef(AppState.currentState);
  const sessionVersion = useRef(0);
  const backgroundedAt = useRef<number | null>(null);
  const resumeSessionAfterBackground = useRef(false);
  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastInactivityResetAt = useRef(0);
  const imageLoads = useRef(new Map<string, Promise<string>>());
  const cachedImageUris = useRef(new Map<string, string>());
  const privateCacheClearPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const decryptQueue = useRef<QueuedDecryptJob[]>([]);
  const activeDecryptCount = useRef(0);
  const privateCachePath = `${FileSystem.cacheDirectory ?? ''}private-vault/`;
  const pairingSharePath = `${FileSystem.cacheDirectory ?? ''}pairing-share/`;
  const runWithBiometricPrompt = useCallback(async <T,>(operation: () => Promise<T>) => {
    nativeAuthenticationActive.current = true;
    try {
      return await operation();
    } finally {
      nativeAuthenticationActive.current = false;
    }
  }, []);
  const scheduleExternalActivityClear = useCallback((delayMs = 950) => {
    if (externalResetTimerRef.current) {
      clearTimeout(externalResetTimerRef.current);
      externalResetTimerRef.current = null;
    }
    externalPendingClearRef.current = true;
    // Wait until Android has returned to active foreground before clearing so
    // an early Sharing/DocumentPicker resolve in background never drops the lock guard.
    if (appStateRef.current !== 'active') return;
    externalResetTimerRef.current = setTimeout(() => {
      externalResetTimerRef.current = null;
      if (externalActivityDepthRef.current === 0 && appStateRef.current === 'active') {
        externalPendingClearRef.current = false;
        externalActivityRef.current = null;
      }
    }, delayMs);
  }, []);

  const setExternalActivity = useCallback((kind: 'picker' | 'share' | 'permission' | null) => {
    if (kind !== null) {
      if (externalResetTimerRef.current) {
        clearTimeout(externalResetTimerRef.current);
        externalResetTimerRef.current = null;
      }
      externalPendingClearRef.current = false;
      externalActivityRef.current = kind;
    } else if (externalActivityDepthRef.current === 0) {
      scheduleExternalActivityClear(950);
    }
  }, [scheduleExternalActivityClear]);

  const runWithExternalActivity = useCallback(
    async <T,>(kind: 'picker' | 'share' | 'permission', operation: () => Promise<T>) => {
      if (externalResetTimerRef.current) {
        clearTimeout(externalResetTimerRef.current);
        externalResetTimerRef.current = null;
      }
      externalPendingClearRef.current = false;
      const prevKind = externalActivityRef.current;
      externalActivityDepthRef.current += 1;
      externalActivityRef.current = kind;
      try {
        return await operation();
      } finally {
        externalActivityDepthRef.current = Math.max(0, externalActivityDepthRef.current - 1);
        if (externalActivityDepthRef.current === 0) {
          scheduleExternalActivityClear(950);
        } else {
          externalActivityRef.current = prevKind ?? kind;
        }
      }
    },
    [scheduleExternalActivityClear],
  );
  const runWithSystemPermissionPrompt = useCallback(
    <T,>(operation: () => Promise<T>) => runWithExternalActivity('permission', operation),
    [runWithExternalActivity],
  );
  const waitForActiveForeground = useCallback(async () => {
    if (AppState.currentState === 'active') {
      appStateRef.current = 'active';
      return;
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        subscription.remove();
        clearTimeout(timer);
        if (AppState.currentState === 'active') {
          appStateRef.current = 'active';
        }
        resolve();
      };
      const subscription = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          appStateRef.current = 'active';
          done();
        }
      });
      const timer = setTimeout(done, 1500);
    });
  }, []);

  unlockedRef.current = unlocked;
  provisioningVisibleRef.current = provisioningVisible;
  pairingVisibleRef.current = pairingVisible;

  useEffect(() => {
    if (unlocked) {
      setAudioAuthorized(true);
    }
  }, [unlocked]);

  const clearPrivateCache = useCallback(() => {
    const task = (async () => {
      try {
        if (!FileSystem.cacheDirectory) throw new Error('Private image cache directory is unavailable.');
        await FileSystem.deleteAsync(privateCachePath, { idempotent: true });
        await Image.clearMemoryCache();
      } catch (error) {
        console.warn('Private image cache could not be cleared:', error);
      }
    })();
    privateCacheClearPromiseRef.current = task;
    return task;
  }, [privateCachePath]);

  const clearPairingShareCache = useCallback(async () => {
    try {
      if (!FileSystem.cacheDirectory) return;
      await FileSystem.deleteAsync(pairingSharePath, { idempotent: true });
    } catch (error) {
      console.warn('Temporary pairing share cache could not be cleared:', error);
    }
  }, [pairingSharePath]);

  const clearPrivateContent = useCallback(() => {
    unlockedRef.current = false;
    sessionVersion.current += 1;
    imageLoads.current.clear();
    cachedImageUris.current.clear();
    setUnlocked(false);
    setPrivateContent(null);
    void clearPrivateCache();
  }, [clearPrivateCache]);

  const lockPrivateSession = useCallback(() => {
    backgroundedAt.current = null;
    resumeSessionAfterBackground.current = false;
    activeCallSessionRef.current = null;
    callBackgroundedAtRef.current = null;
    setPrimarySyncReady(false);
    clearPrivateContent();
    if (externalActivityRef.current !== 'share') {
      void clearPairingShareCache();
    }
  }, [clearPairingShareCache, clearPrivateContent]);

  const assertActiveSession = useCallback((sessionAtStart: number) => {
    if (sessionAtStart !== sessionVersion.current || appStateRef.current !== 'active') {
      throw new Error('Private access was interrupted when the app left the foreground.');
    }
  }, []);

  const resetInactivityTimer = useCallback(() => {
    if (!unlockedRef.current) return;
    const now = Date.now();
    if (inactivityTimer.current && now - lastInactivityResetAt.current < 5000) return;
    lastInactivityResetAt.current = now;
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    inactivityTimer.current = setTimeout(() => {
      inactivityTimer.current = null;
      if (!shouldLockOnInactivityTick(activeCallSessionRef.current)) {
        resetInactivityTimer();
        return;
      }
      lockPrivateSession();
      setProvisioningVisible(false);
      setPairingVisible(false);
      setPairingInvitation(null);
      setPairingRequests([]);
      setAuthorizedDevices([]);
      setPairingRequestId(null);
      setPairingApproval(null);
      setCameraReady(false);
      setStatus('Private session expired. Authenticate again to continue.', 'info');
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

  const getCachedPrivateImageUri = useCallback((assetId: string) => {
    if (!unlockedRef.current) return null;
    return cachedImageUris.current.get(`${sessionVersion.current}:${assetId}`) ?? null;
  }, []);

  const pumpDecryptQueue = useCallback(() => {
    while (activeDecryptCount.current < MAX_CONCURRENT_IMAGE_DECRYPTS && decryptQueue.current.length > 0) {
      let bestIndex = 0;
      for (let i = 1; i < decryptQueue.current.length; i += 1) {
        if (decryptQueue.current[i].priorityRank > decryptQueue.current[bestIndex].priorityRank) {
          bestIndex = i;
        }
      }
      const [job] = decryptQueue.current.splice(bestIndex, 1);
      if (!unlockedRef.current || job.session !== sessionVersion.current) {
        job.reject(new Error('Private content was locked while the image was loading.'));
        continue;
      }

      activeDecryptCount.current += 1;
      void job
        .run()
        .then(job.resolve, job.reject)
        .finally(() => {
          activeDecryptCount.current = Math.max(0, activeDecryptCount.current - 1);
          pumpDecryptQueue();
        });
    }
  }, []);

  const loadPrivateImage = useCallback(
    (assetId: string, priority: ImageLoadPriority = 'normal') => {
      if (!unlockedRef.current) return Promise.reject(new Error('Private content is locked.'));
      const sessionAtStart = sessionVersion.current;
      const loadKey = `${sessionAtStart}:${assetId}`;
      const alreadyCachedUri = cachedImageUris.current.get(loadKey);
      if (alreadyCachedUri) return Promise.resolve(alreadyCachedUri);

      const priorityRank = PRIORITY_RANK[priority];
      const queuedJob = decryptQueue.current.find((entry) => entry.loadKey === loadKey);
      if (queuedJob && priorityRank > queuedJob.priorityRank) {
        queuedJob.priorityRank = priorityRank;
      }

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
        if (existing.exists) {
          cachedImageUris.current.set(loadKey, targetUri);
          return targetUri;
        }

        // Queue heavy Base64 + AES-GCM decryption & disk writes so large grids don't freeze low-end devices.
        return await new Promise<string>((resolve, reject) => {
          decryptQueue.current.push({
            loadKey,
            priorityRank,
            session: sessionAtStart,
            resolve,
            reject,
            run: async () => {
              const cachedAfterWait = cachedImageUris.current.get(loadKey);
              if (cachedAfterWait) return cachedAfterWait;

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
              cachedImageUris.current.set(loadKey, targetUri);
              return targetUri;
            },
          });
          pumpDecryptQueue();
        });
      })();

      imageLoads.current.set(loadKey, load);
      void load.finally(() => imageLoads.current.delete(loadKey)).catch(() => undefined);
      return load;
    },
    [privateCachePath, pumpDecryptQueue],
  );

  useEffect(() => {
    let active = true;
    void clearPrivateCache();
    void clearPairingShareCache();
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
      if (hasKey) {
        void clearPendingPairingState();
      } else if (hasPending && identity?.role === 'pending') {
        const storedPending = await loadPendingPairingState(identity.deviceId);
        if (!active) return;
        if (storedPending) {
          setPairingInvitation(storedPending.invitation);
          setPairingRequestId(storedPending.requestId);
        } else {
          await PrivateVault.discardPendingIdentity().catch((discardError) => {
            console.warn('Orphaned pending identity could not be cleared:', discardError);
          });
          await clearPendingPairingState();
          if (!active) return;
          setAvailability(nextAvailability);
          setProvisioned(false);
          setDeviceRole(null);
          setPairingIdentity(null);
          setReady(true);
          return;
        }
      }
      setAvailability(nextAvailability);
      setProvisioned(hasKey);
      setDeviceRole(identity?.role ?? null);
      setPairingIdentity(identity?.role === 'pending' ? identity : null);
      setReady(true);
    }).catch((error: unknown) => {
      if (!active) return;
      setAvailability({ available: false, reason: 'unsupported' });
      setStatus(errorMessage(error, 'Private access could not be initialized.'), 'error');
      setReady(true);
    });

    const nativeSubscription = PrivateVault.addListener('onLocked', (payload: unknown) => {
      const reason =
        payload && typeof payload === 'object' && 'reason' in payload
          ? String((payload as { reason?: unknown }).reason ?? '')
          : '';
      if (!reason || reason === 'destroy') {
        // Activity was closed/destroyed from background/Recents: start next fresh unlock at Home.
        clearSessionNavigationMemory();
      }
      lockPrivateSession();
      setAudioAuthorized(false);
      restorePairingOnActiveRef.current = false;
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
        const decision = evaluateBackgroundTransition({
          unlocked: unlockedRef.current,
          provisioningVisible: provisioningVisibleRef.current,
          pairingVisible: pairingVisibleRef.current,
          externalActivity: externalActivityRef.current,
          activeCall: activeCallSessionRef.current,
        });
        if (decision.preserveUnlockInMemory) {
          if (activeCallSessionRef.current) {
            callBackgroundedAtRef.current = Date.now();
          } else if (externalActivityRef.current) {
            externalBackgroundedAtRef.current = Date.now();
          } else if (backgroundedAt.current === null) {
            backgroundedAt.current = Date.now();
          }
          restorePairingOnActiveRef.current = decision.restorePairingOnActive;
          return;
        }
        if (
          !decision.shouldClearPrivateContent &&
          !decision.shouldLockVault &&
          externalActivityRef.current === 'picker'
        ) {
          return;
        }
        if (backgroundedAt.current === null) {
          backgroundedAt.current = Date.now();
          resumeSessionAfterBackground.current = decision.shouldClearPrivateContent;
          restorePairingOnActiveRef.current = decision.restorePairingOnActive;
        }
        if (unlockedRef.current || provisioningVisibleRef.current || pairingVisibleRef.current) {
          void PrivateVault.setScreenSecure(false).catch((error) => {
            console.warn('Screen privacy could not be updated in the background:', error);
          });
        }
        if (decision.shouldClearPrivateContent) {
          clearPrivateContent();
        } else if (decision.shouldLockVault) {
          lockPrivateSession();
          void PrivateVault.lock().catch((error) => {
            console.warn('Private session could not be locked while backgrounding:', error);
          });
        }
        setCameraReady(false);
        if (!decision.restorePairingOnActive) {
          setProvisioningVisible(false);
          setPairingVisible(false);
          setPairingInvitation(null);
          setPairingRequests([]);
          setAuthorizedDevices([]);
          setPairingRequestId(null);
          setPairingApproval(null);
        }
        return;
      }
      const preservedAwayAt = callBackgroundedAtRef.current;
      const externalAwayAt = externalBackgroundedAtRef.current;
      const quickAwayAt = backgroundedAt.current;
      callBackgroundedAtRef.current = null;
      externalBackgroundedAtRef.current = null;
      if (externalPendingClearRef.current && externalActivityDepthRef.current === 0) {
        scheduleExternalActivityClear(950);
      }
      if (
        preservedAwayAt !== null &&
        Date.now() - preservedAwayAt > INACTIVITY_TIMEOUT_MS &&
        shouldLockOnInactivityTick(activeCallSessionRef.current)
      ) {
        lockPrivateSession();
        setPairingVisible(false);
        setPairingInvitation(null);
        setPairingRequests([]);
        setAuthorizedDevices([]);
        void PrivateVault.lock().catch(() => undefined);
        setStatus('Private session expired. Authenticate again to continue.', 'info');
        void PrivateVault.setScreenSecure(false).catch(() => undefined);
        return;
      }
      if (
        unlockedRef.current &&
        quickAwayAt !== null &&
        !resumeSessionAfterBackground.current &&
        !activeCallSessionRef.current &&
        !externalActivityRef.current &&
        Date.now() - quickAwayAt > INACTIVITY_TIMEOUT_MS
      ) {
        lockPrivateSession();
        setPairingVisible(false);
        setPairingInvitation(null);
        setPairingRequests([]);
        setAuthorizedDevices([]);
        void PrivateVault.lock().catch(() => undefined);
        setStatus('Private session expired. Authenticate again to continue.', 'info');
        void PrivateVault.setScreenSecure(false).catch(() => undefined);
        return;
      }
      if (
        unlockedRef.current &&
        (activeCallSessionRef.current ||
          preservedAwayAt !== null ||
          externalAwayAt !== null ||
          (quickAwayAt !== null && !resumeSessionAfterBackground.current))
      ) {
        backgroundedAt.current = null;
        resumeSessionAfterBackground.current = false;
        const shouldRestorePairing = restorePairingOnActiveRef.current;
        restorePairingOnActiveRef.current = false;
        if (shouldRestorePairing) {
          void PrivateVault.setScreenSecure(false).catch(() => undefined);
          setPairingVisible(true);
        }
        resetInactivityTimer();
        return;
      }
      if (!unlockedRef.current) {
        void PrivateVault.getBiometricAvailability().then((nextAvailability) => {
          if (active) setAvailability(nextAvailability);
        }).catch(() => undefined);
      }
      const awaySince = backgroundedAt.current;
      const canResume = resumeSessionAfterBackground.current;
      const restorePairing = restorePairingOnActiveRef.current;
      backgroundedAt.current = null;
      resumeSessionAfterBackground.current = false;
      restorePairingOnActiveRef.current = false;
      if (awaySince !== null && canResume) {
        if (Date.now() - awaySince <= INACTIVITY_TIMEOUT_MS) {
          const sessionAtStart = sessionVersion.current;
          void (async () => {
            try {
              // The background clear was already started; wait for it instead
              // of deleting the cache a second time before decrypting content.
              await privateCacheClearPromiseRef.current;
              await loadContentPackage();
              assertActiveSession(sessionAtStart);
              unlockedRef.current = true;
              setUnlocked(true);
              if (restorePairing) {
                await PrivateVault.setScreenSecure(false).catch(() => undefined);
                setPairingVisible(true);
              }
              setStatus('');
            } catch (error) {
              lockPrivateSession();
              setPairingVisible(false);
              setPairingInvitation(null);
              setPairingRequests([]);
              setAuthorizedDevices([]);
              await PrivateVault.lock().catch((lockError) => {
                console.warn('Private session could not be locked after resume failed:', lockError);
              });
              setStatus(errorMessage(error, 'Authenticate again to continue.'), 'error');
              await PrivateVault.setScreenSecure(false).catch((screenError) => {
                console.warn('Screen privacy state could not be restored:', screenError);
              });
            }
          })();
        } else {
          lockPrivateSession();
          setPairingVisible(false);
          setPairingInvitation(null);
          setPairingRequests([]);
          setAuthorizedDevices([]);
          void PrivateVault.lock().catch((error) => {
            console.warn('Expired private session could not be locked:', error);
          });
          setStatus('Private session expired. Authenticate again to continue.', 'info');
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
      if (externalResetTimerRef.current) {
        clearTimeout(externalResetTimerRef.current);
        externalResetTimerRef.current = null;
      }
      nativeSubscription.remove();
      appStateSubscription.remove();
    };
  }, [assertActiveSession, clearPairingShareCache, clearPrivateCache, clearPrivateContent, lockPrivateSession, loadContentPackage]);

  useEffect(() => {
    if (Platform.OS !== 'android' || appStateRef.current !== 'active') return;
    void PrivateVault.setScreenSecure(false).catch((error) => {
      console.warn('Screen privacy state could not be updated:', error);
    });
  }, [deviceRole, pairingInvitation, pairingVisible, provisioningVisible, unlocked]);

  const startPairing = useCallback(async () => {
    const sessionAtStart = sessionVersion.current;
    setPrimarySyncReady(false);
    setPairingInvitation(null);
    setPairingRequests([]);
    setAuthorizedDevices([]);
    setPairingApproval(null);
    setStatus('');
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      assertActiveSession(sessionAtStart);
      setDeviceRole(identity.role);
      if (appStateRef.current === 'active') {
        await PrivateVault.setScreenSecure(false).catch(() => undefined);
      }
      assertActiveSession(sessionAtStart);
      setPairingVisible(true);
      if (identity.role !== 'primary') {
        setStatus('Only the primary device can authorize another phone.', 'info');
        return;
      }
      if (!isVaultSyncConfigured()) {
        setStatus('Pairing requires the private sync service. Local access remains available offline.', 'info');
        return;
      }
      const vaultVerifier = await PrivateVault.getPrimaryVerifier().catch(() => null);
      // Register and list in parallel so the pairing screen opens one round trip sooner.
      const [, devices] = await Promise.all([
        registerPrimaryDevice(identity, vaultVerifier),
        listVaultDevices(identity.vaultId, identity.deviceId),
      ]);
      assertActiveSession(sessionAtStart);
      setPrimarySyncReady(true);
      setAuthorizedDevices(devices);
      if (hasReachedDeviceLimit(devices)) {
        setStatus('Five devices are already linked to this vault. Revoke a paired device below before adding another phone.', 'info');
        return;
      }
      const invitation = await createPairingInvitation(identity);
      assertActiveSession(sessionAtStart);
      setPairingInvitation(invitation);
      const totalLinked = 1 + devices.length;
      setStatus(
        `Show or share this code with another phone (${totalLinked} of ${MAX_VAULT_DEVICES} devices linked), then tap Approve once it requests access.`,
        'info',
      );
    } catch (error) {
      setStatus(errorMessage(error, 'A pairing invitation could not be created.'), 'error');
    }
  }, [assertActiveSession, setStatus]);

  const rePairCurrentDevice = useCallback(async () => {
    const identity = await PrivateVault.getDeviceIdentity().catch(() => null);
    if (identity?.role === 'primary') {
      Alert.alert(
        'Primary Phone Active',
        'Only paired secondary devices use QR re-pairing. Manage paired devices inside Linked Devices.',
      );
      return;
    }
    Alert.alert(
      'Re-Pair This Phone?',
      'This clears your old local pairing credentials and opens the QR scanner so Anup can approve a fresh pairing connection.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear & Scan New QR',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await PrivateVault.discardProvisioning().catch(() => undefined);
              await PrivateVault.discardPendingIdentity().catch(() => undefined);
              await resetVaultAuthSession().catch(() => undefined);
              await clearPendingPairingState();
              await SecureStore.deleteItemAsync(PENDING_PAIRING_CONFIRMATION_KEY).catch(() => undefined);
              await SecureStore.deleteItemAsync('arya-private-vault-sync-state-v1').catch(() => undefined);
              clearSessionNavigationMemory();
              lockPrivateSession();
              setAudioAuthorized(false);
              setProvisioned(false);
              setDeviceRole(null);
              setPairingIdentity(null);
              setPairingInvitation(null);
              setPairingRequests([]);
              setAuthorizedDevices([]);
              setPairingRequestId(null);
              setPairingApproval(null);
              setPairingVisible(false);
              setCameraReady(false);
              setStatus('Scan a fresh Invitation QR from the primary phone to pair again.', 'info');
              setProvisioningVisible(true);
              if (appStateRef.current === 'active') {
                void PrivateVault.setScreenSecure(false).catch(() => undefined);
              }
            })();
          },
        },
      ],
    );
  }, [lockPrivateSession, setStatus]);

  const openDeviceManagement = useCallback(async () => {
    if (!ready || !unlockedRef.current) return;
    if (deviceRole === 'paired') {
      Alert.alert(
        'Linked Device Security',
        'Only the primary phone (Anup) can create invitations or revoke devices. If this phone was revoked or needs a fresh key, you can re-pair it with a new Invitation QR.',
        [
          { text: 'Close', style: 'cancel' },
          { text: 'Re-Pair With New QR', onPress: () => void rePairCurrentDevice() },
        ],
      );
      return;
    }
    if (deviceRole !== 'primary') return;
    try {
      await startPairing();
    } catch (error) {
      setStatus(errorMessage(error, 'Device management could not be opened.'), 'error');
    }
  }, [deviceRole, rePairCurrentDevice, ready, setStatus, startPairing]);

  const handleRemoteDeviceRevoked = useCallback(async (options?: { openProvisioning?: boolean }) => {
    if (revokingLocalRef.current) return;
    revokingLocalRef.current = true;
    try {
      const identity = await PrivateVault.getDeviceIdentity().catch(() => null);
      if (identity?.role === 'primary') return;
      await PrivateVault.discardProvisioning().catch((error) => {
        console.warn('Revoked device provisioning could not be cleared:', error);
      });
      await PrivateVault.discardPendingIdentity().catch(() => undefined);
      await resetVaultAuthSession().catch(() => undefined);
      await clearPendingPairingState();
      await SecureStore.deleteItemAsync(PENDING_PAIRING_CONFIRMATION_KEY).catch(() => undefined);
      await SecureStore.deleteItemAsync('arya-private-vault-sync-state-v1').catch(() => undefined);
      clearSessionNavigationMemory();
      lockPrivateSession();
      setAudioAuthorized(false);
      setProvisioned(false);
      setDeviceRole(null);
      setPairingIdentity(null);
      setPairingInvitation(null);
      setPairingRequests([]);
      setAuthorizedDevices([]);
      setPairingRequestId(null);
      setPairingApproval(null);
      setPairingVisible(false);
      setCameraReady(false);
      if (options?.openProvisioning) {
        setStatus('This device was revoked. Scan a new Invitation QR from the primary phone to pair again.', 'info');
        setProvisioningVisible(true);
      } else {
        setProvisioningVisible(false);
      }
      if (appStateRef.current === 'active') {
        void PrivateVault.setScreenSecure(false).catch(() => undefined);
      }
      if (Platform.OS !== 'web' && !options?.openProvisioning) {
        Alert.alert(
          'Access Revoked',
          'Access for this shared device was removed by the primary phone. You can pair again with a fresh Invitation QR.',
          [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Scan New QR',
              onPress: () => {
                setStatus('Scan a fresh Invitation QR from the primary phone to pair again.', 'info');
                setProvisioningVisible(true);
              },
            },
          ],
        );
      }
    } finally {
      revokingLocalRef.current = false;
    }
  }, [lockPrivateSession, setStatus]);

  const activateHiddenAccess = useCallback(async () => {
    if (!ready || activatingAccessRef.current) return;
    activatingAccessRef.current = true;
    try {
      if (unlockedRef.current) {
        try {
          await startPairing();
        } catch (error) {
          setStatus(errorMessage(error, 'Pairing could not be started.'), 'error');
        }
        return;
      }
      let currentAvailability = availability;
      if (Platform.OS === 'android' && !currentAvailability?.available) {
        currentAvailability = await PrivateVault.getBiometricAvailability().catch(
          () => currentAvailability,
        );
        if (currentAvailability) setAvailability(currentAvailability);
      }
      if (Platform.OS !== 'android' || !currentAvailability?.available) {
        setStatus(
          currentAvailability?.available === false && currentAvailability.reason === 'not_enrolled'
            ? 'Enroll a strong fingerprint in Android Settings before continuing.'
            : 'Strong biometric authentication is not available on this device.',
          'error',
        );
        setProvisioningVisible(true);
        await PrivateVault.setScreenSecure(false).catch(() => undefined);
        return;
      }
      if (!provisioned) {
        if (deviceRole === 'pending' && pairingIdentity && pairingRequestId && pairingInvitation) {
          setStatus('Waiting for the primary device to approve this phone.', 'info');
          setPairingVisible(true);
          await PrivateVault.setScreenSecure(false).catch(() => undefined);
          return;
        }
        setStatus('');
        setCameraReady(false);
        setProvisioningVisible(true);
        await PrivateVault.setScreenSecure(false).catch(() => undefined);
        return;
      }

      try {
        const sessionAtStart = sessionVersion.current;
        await PrivateVault.setScreenSecure(false).catch(() => undefined);
        assertActiveSession(sessionAtStart);
        await runWithBiometricPrompt(() => PrivateVault.unlock());
        assertActiveSession(sessionAtStart);
        await loadContentPackage();
        assertActiveSession(sessionAtStart);
        const identity = await PrivateVault.getDeviceIdentity();
        assertActiveSession(sessionAtStart);
        backgroundedAt.current = null;
        resumeSessionAfterBackground.current = false;
        unlockedRef.current = true;
        setDeviceRole(identity.role);
        setUnlocked(true);
        setStatus('');
        if (identity.role === 'primary' && isVaultSyncConfigured()) {
          void PrivateVault.getPrimaryVerifier()
            .catch(() => null)
            .then((vaultVerifier) => registerPrimaryDevice(identity, vaultVerifier))
            .catch(() => undefined);
        }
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
        setStatus(
          code === 'BIOMETRIC_ENROLLMENT_CHANGED'
            ? 'Biometric enrollment changed. Set up this phone again with the saved bootstrap code or an authorized device invitation.'
            : error instanceof Error && error.message.includes('has not been generated')
              ? 'The encrypted content package is not included in this build.'
              : errorMessage(error, 'Authentication was not completed.'),
          'error',
        );
        if (code === 'BIOMETRIC_ENROLLMENT_CHANGED') {
          setProvisioned(false);
          setDeviceRole(null);
          setPairingIdentity(null);
          setPairingRequestId(null);
          setPairingInvitation(null);
          void clearPendingPairingState();
          setProvisioningVisible(true);
          await PrivateVault.setScreenSecure(false).catch(() => undefined);
        }
      }
    } finally {
      activatingAccessRef.current = false;
    }
  }, [
    assertActiveSession,
    availability,
    clearPrivateCache,
    deviceRole,
    loadContentPackage,
    pairingIdentity,
    pairingInvitation,
    pairingRequestId,
    provisioned,
    ready,
    runWithBiometricPrompt,
    setStatus,
    startPairing,
  ]);

  // Unlock the vault for an incoming call that the user answered from the
  // notification or the native call screen. This opens the biometric prompt
  // directly (no hidden 7-tap lock) and keeps real E2EE intact.
  const unlockForActiveCall = useCallback(async () => {
    if (!ready) return false;
    if (unlockedRef.current) return true;
    if (Platform.OS !== 'android') return false;
    await waitForActiveForeground();
    let currentAvailability = availability;
    if (!currentAvailability?.available) {
      currentAvailability = await PrivateVault.getBiometricAvailability().catch(
        () => currentAvailability,
      );
      if (currentAvailability) setAvailability(currentAvailability);
    }
    if (!currentAvailability?.available) return false;
    if (!provisioned) return false;
    try {
      const sessionAtStart = sessionVersion.current;
      await PrivateVault.setScreenSecure(false).catch(() => undefined);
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
      setStatus('');
      return true;
    } catch (_error) {
      await PrivateVault.lock().catch(() => undefined);
      await clearPrivateCache();
      setPrivateContent(null);
      if (appStateRef.current === 'active') {
        await PrivateVault.setScreenSecure(false).catch(() => undefined);
      }
      return false;
    }
  }, [
    assertActiveSession,
    availability,
    clearPrivateCache,
    loadContentPackage,
    provisioned,
    ready,
    runWithBiometricPrompt,
    setStatus,
    waitForActiveForeground,
  ]);

  const handleProvisioningCode = useCallback(async (data: string) => {
    if (handlingCode.current) return;
    await waitForActiveForeground();
    const sessionAtStart = sessionVersion.current;
    const bootstrapMatch = parseBootstrapCode(data);
    handlingCode.current = true;
    setSetupSaved(false);
    setCameraReady(false);
    setStatus('');
    let initializedPrimaryInCall = false;
    let loadingPackageInCall = false;
    let createdPendingInCall = false;
    try {
      if (bootstrapMatch) {
        const identity = await runWithBiometricPrompt(() =>
          PrivateVault.initializePrimaryVault(bootstrapMatch.vaultId, bootstrapMatch.contentKeyBase64),
        );
        initializedPrimaryInCall = true;
        setProvisioned(true);
        setDeviceRole(identity.role);
        assertActiveSession(sessionAtStart);
        loadingPackageInCall = true;
        await loadContentPackage();
        assertActiveSession(sessionAtStart);
        unlockedRef.current = true;
        setUnlocked(true);
        setProvisioningVisible(false);
        void clearPendingPairingState();
        if (isVaultSyncConfigured()) {
          void PrivateVault.getPrimaryVerifier()
            .catch(() => null)
            .then((vaultVerifier) => registerPrimaryDevice(identity, vaultVerifier))
            .catch((error: unknown) => {
              setStatus(errorMessage(error, 'The device is ready locally, but could not register with the sync service.'), 'info');
            });
        }
        return;
      }

      const invitation = parsePairingCode(data);
      const identity = await runWithBiometricPrompt(() => PrivateVault.createPairingIdentity());
      createdPendingInCall = true;
      assertActiveSession(sessionAtStart);
      setPairingIdentity(identity);
      setDeviceRole('pending');
      setPairingInvitation(invitation);
      const request = await requestPairing(invitation, identity);
      assertActiveSession(sessionAtStart);
      await persistPendingPairingState({
        deviceId: identity.deviceId,
        requestId: request.requestId,
        invitation,
      });
      setPairingRequestId(request.requestId);
      setPairingApproval(null);
      setProvisioningVisible(false);
      setPairingVisible(true);
      setStatus('Fingerprint verified once. Now tap Approve on the primary phone to unlock automatically.', 'info');
    } catch (error) {
      unlockedRef.current = false;
      setUnlocked(false);
      setPrivateContent(null);
      await PrivateVault.lock().catch((lockError) => {
        console.warn('Private session could not be locked after provisioning failure:', lockError);
      });
      await clearPrivateCache();
      const interruptedByBackground =
        sessionAtStart !== sessionVersion.current || appStateRef.current !== 'active';

      if (initializedPrimaryInCall && loadingPackageInCall && !interruptedByBackground) {
        await PrivateVault.discardProvisioning().catch((discardError) => {
          console.warn('Invalid bootstrap provisioning could not be rolled back:', discardError);
        });
        setProvisioned(false);
        setDeviceRole(null);
        setStatus(
          error instanceof Error && error.message.includes('has not been generated')
            ? error.message
            : 'This setup QR code does not match the encrypted vault content in this build.',
          'error',
        );
        setCameraReady(appStateRef.current === 'active');
        return;
      }

      if (createdPendingInCall) {
        await PrivateVault.discardPendingIdentity().catch((discardError) => {
          console.warn('Unfinished pending pairing identity could not be discarded:', discardError);
        });
        await clearPendingPairingState();
        setPairingIdentity(null);
        setPairingInvitation(null);
        setPairingRequestId(null);
        setDeviceRole(null);
      }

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
        setStatus(
          'Setup was saved. Close this screen, then tap Arya seven times to authenticate. Do not scan the setup QR again.',
          'success',
        );
      } else {
        setStatus(errorMessage(error, 'The QR code could not be accepted.'), 'error');
        setCameraReady(appStateRef.current === 'active');
      }
    } finally {
      handlingCode.current = false;
    }
  }, [assertActiveSession, clearPrivateCache, loadContentPackage, runWithBiometricPrompt, setStatus, waitForActiveForeground]);

  const refreshPairingInvitation = useCallback(async () => {
    setPairingBusy(true);
    setStatus('');
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      const vaultVerifier = await PrivateVault.getPrimaryVerifier().catch(() => null);
      const [, devices] = await Promise.all([
        registerPrimaryDevice(identity, vaultVerifier),
        listVaultDevices(identity.vaultId, identity.deviceId),
      ]);
      setPrimarySyncReady(true);
      setAuthorizedDevices(devices);
      if (hasReachedDeviceLimit(devices)) {
        setPairingInvitation(null);
        setStatus('Five devices are already linked to this vault. Revoke a paired device below first.', 'info');
        return;
      }
      const invitation = await createPairingInvitation(identity);
      setPairingInvitation(invitation);
      setPairingRequests([]);
      const totalLinked = 1 + devices.length;
      setStatus(
        `Show or share this code with another phone (${totalLinked} of ${MAX_VAULT_DEVICES} devices linked), then tap Approve once it requests access.`,
        'info',
      );
    } catch (error) {
      setStatus(errorMessage(error, 'A new pairing invitation could not be created.'), 'error');
    } finally {
      setPairingBusy(false);
    }
  }, [setStatus]);

  const approveDevice = useCallback(async (request: PairingRequest) => {
    setPairingBusy(true);
    setStatus('');
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      const existingDevices = await listVaultDevices(identity.vaultId, identity.deviceId);
      setAuthorizedDevices(existingDevices);
      if (hasReachedDeviceLimit(existingDevices)) {
        setStatus(`Up to ${MAX_PAIRED_DEVICES} paired devices (${MAX_VAULT_DEVICES} total) can be active at a time. Revoke an existing device first.`, 'info');
        return;
      }
      const envelope = await PrivateVault.encryptVaultKeyForDevice(
        request.hpkePublicKeyset,
        identity.vaultId,
        request.deviceId,
      );
      const signature = await PrivateVault.signPairingEnvelope(identity.vaultId, request.deviceId, envelope);
      await approvePairingRequest(request.requestId, envelope, signature);
      setPairingRequests((current) => current.filter((entry) => entry.requestId !== request.requestId));
      const updatedDevices = await listVaultDevices(identity.vaultId, identity.deviceId);
      setAuthorizedDevices(updatedDevices);
      const totalLinked = 1 + updatedDevices.length;
      if (hasReachedDeviceLimit(updatedDevices)) {
        setPairingInvitation(null);
        setStatus(`Device approved! All ${MAX_VAULT_DEVICES} of ${MAX_VAULT_DEVICES} device slots are now linked.`, 'success');
      } else {
        try {
          const nextInvitation = await createPairingInvitation(identity);
          setPairingInvitation(nextInvitation);
          setStatus(
            `Device approved (${totalLinked} of ${MAX_VAULT_DEVICES} devices linked)! A fresh invitation code is ready for the next phone.`,
            'success',
          );
        } catch {
          setPairingInvitation(null);
          setStatus(
            `Device approved (${totalLinked} of ${MAX_VAULT_DEVICES} devices linked)! Tap New invitation to invite another phone.`,
            'success',
          );
        }
      }
    } catch (error) {
      setStatus(errorMessage(error, 'The device could not be approved.'), 'error');
    } finally {
      setPairingBusy(false);
    }
  }, [setStatus]);

  const confirmDeviceRevocation = useCallback(async (deviceId: string) => {
    setPairingBusy(true);
    setStatus('');
    let revokedOnServer = false;
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      await revokeVaultDevice(identity.vaultId, identity.deviceId, deviceId);
      revokedOnServer = true;
      setAuthorizedDevices((current) => current.filter((entry) => entry.deviceId !== deviceId));
      setPairingRequests((current) => current.filter((entry) => entry.deviceId !== deviceId));
      try {
        const devices = await listVaultDevices(identity.vaultId, identity.deviceId);
        setAuthorizedDevices(devices);
        if (!hasReachedDeviceLimit(devices) && !pairingInvitation) {
          const invitation = await createPairingInvitation(identity);
          setPairingInvitation(invitation);
        }
      } catch {
        // Server-side revocation already succeeded; list/invitation will refresh on the next poll.
      }
      setStatus(
        'Device access revoked. That phone can no longer sync and will be deactivated next time it connects online.',
        'info',
      );
    } catch (error) {
      if (!revokedOnServer) {
        setStatus(errorMessage(error, 'The device could not be revoked.'), 'error');
      }
    } finally {
      setPairingBusy(false);
    }
  }, [pairingInvitation, setStatus]);

  const declineDevice = useCallback(async (requestId: string) => {
    setPairingBusy(true);
    setStatus('');
    try {
      await rejectPairingRequest(requestId);
      setPairingRequests((current) => current.filter((entry) => entry.requestId !== requestId));
      setStatus('The pairing request was declined.', 'info');
    } catch (error) {
      setStatus(errorMessage(error, 'The pairing request could not be declined.'), 'error');
    } finally {
      setPairingBusy(false);
    }
  }, [setStatus]);

  const cancelPendingPairing = useCallback(async () => {
    setPairingBusy(true);
    setStatus('');
    try {
      await clearPendingPairingState();
      await SecureStore.deleteItemAsync(PENDING_PAIRING_CONFIRMATION_KEY).catch(() => undefined);
      await PrivateVault.discardPendingIdentity();
      setDeviceRole(null);
      setPairingIdentity(null);
      setPairingInvitation(null);
      setPairingRequestId(null);
      setPairingApproval(null);
      setPairingVisible(false);
      if (appStateRef.current === 'active' && !unlockedRef.current && !provisioningVisibleRef.current) {
        await PrivateVault.setScreenSecure(false).catch(() => undefined);
      }
    } catch (error) {
      setStatus(errorMessage(error, 'Pending pairing could not be reset.'), 'error');
    } finally {
      setPairingBusy(false);
    }
  }, [setStatus]);

  const acceptPairingApproval = useCallback(async (overrideApproval?: PairingResult) => {
    const targetApproval = overrideApproval ?? pairingApproval;
    if (
      completingPairingRef.current ||
      !targetApproval ||
      targetApproval.status !== 'approved' ||
      !pairingRequestId ||
      !pairingInvitation ||
      !pairingIdentity
    ) {
      return;
    }
    completingPairingRef.current = true;
    setPairingBusy(true);
    setStatus('');
    const sessionAtStart = sessionVersion.current;
    try {
      await SecureStore.setItemAsync(PENDING_PAIRING_CONFIRMATION_KEY, pairingRequestId);
      assertActiveSession(sessionAtStart);
      const identity = await runWithBiometricPrompt(() =>
        PrivateVault.completePairing(
          pairingInvitation.vaultId,
          pairingIdentity.deviceId,
          targetApproval.envelope,
          targetApproval.signature,
          pairingInvitation.primarySigningPublicKeyset,
        ),
      );
      if (isVaultSyncConfigured()) {
        try {
          const confirmationSig = await PrivateVault.signPairingConfirmation(
            pairingRequestId,
            identity.vaultId,
            identity.deviceId,
          );
          await confirmPairing(
            pairingRequestId,
            identity.vaultId,
            identity.deviceId,
            confirmationSig,
          );
          await SecureStore.deleteItemAsync(PENDING_PAIRING_CONFIRMATION_KEY).catch(() => undefined);
        } catch {
          // Keeps PENDING_PAIRING_CONFIRMATION_KEY so confirmPairing retries cleanly once online
        }
      }
      setProvisioned(true);
      setDeviceRole(identity.role);
      setPairingIdentity(null);
      await clearPendingPairingState();
      assertActiveSession(sessionAtStart);
      await loadContentPackage();
      assertActiveSession(sessionAtStart);
      unlockedRef.current = true;
      setUnlocked(true);
      setPairingVisible(false);
      setPairingRequestId(null);
      setPairingApproval(null);
      setStatus('');
    } catch (error) {
      unlockedRef.current = false;
      setUnlocked(false);
      setPrivateContent(null);
      await PrivateVault.lock().catch((lockError) => {
        console.warn('Private session could not be locked after pairing failure:', lockError);
      });
      await clearPrivateCache();
      const code = (error as { code?: string } | null)?.code;
      if (code === 'BIOMETRIC_ENROLLMENT_CHANGED') {
        await clearPendingPairingState();
        setDeviceRole(null);
        setPairingIdentity(null);
        setPairingInvitation(null);
        setPairingRequestId(null);
        setPairingApproval(null);
      }
      setStatus(errorMessage(error, 'The pairing approval could not be verified.'), 'error');
    } finally {
      completingPairingRef.current = false;
      setPairingBusy(false);
    }
  }, [assertActiveSession, clearPrivateCache, loadContentPackage, pairingApproval, pairingIdentity, pairingInvitation, pairingRequestId, runWithBiometricPrompt, setStatus]);

  useEffect(() => {
    if (
      !pairingVisible ||
      !unlocked ||
      deviceRole !== 'primary' ||
      !primarySyncReady ||
      !isVaultSyncConfigured()
    ) {
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      try {
        const identity = await PrivateVault.getDeviceIdentity();
        if (!active || identity.role !== 'primary') return;
        const [requests, devices] = await Promise.all([
          pairingInvitation
            ? listPairingRequests(identity.vaultId, identity.deviceId)
            : Promise.resolve<PairingRequest[]>([]),
          listVaultDevices(identity.vaultId, identity.deviceId),
        ]);
        if (active) {
          setPairingRequests(requests);
          setAuthorizedDevices(devices);
        }
      } catch (error) {
        if (active) setStatus(errorMessage(error, 'Pending device requests could not be loaded.'), 'error');
      } finally {
        if (active) timer = setTimeout(() => void poll(), 1200);
      }
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [deviceRole, pairingInvitation, pairingVisible, primarySyncReady, setStatus, unlocked]);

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
          const hasOneTapSession = await PrivateVault.hasActivePairingSession().catch(() => false);
          if (!active) return;
          if (hasOneTapSession) {
            setStatus('Approved by primary device. Unlocking vault automatically…', 'success');
            void acceptPairingApproval(result);
          } else {
            setStatus('The primary device approved this phone. Tap Finish pairing below and confirm your fingerprint once.', 'success');
          }
          return;
        }
        if (result.status === 'rejected' || result.status === 'expired') {
          await clearPendingPairingState();
          await PrivateVault.discardPendingIdentity().catch((discardError) => {
            console.warn('Rejected/expired pending identity could not be discarded:', discardError);
          });
          if (!active) return;
          setDeviceRole(null);
          setPairingIdentity(null);
          setPairingInvitation(null);
          setPairingRequestId(null);
          setPairingApproval(null);
          setStatus(
            result.status === 'expired'
              ? 'The pairing request expired. Close and scan a new invitation.'
              : 'The primary device declined this request. Close and scan a new invitation if needed.',
            'error',
          );
          return;
        }
      } catch (error) {
        if (active) setStatus(errorMessage(error, 'Pairing approval could not be checked.'), 'error');
      }
      if (active) timer = setTimeout(() => void poll(), 1200);
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [acceptPairingApproval, pairingInvitation, pairingRequestId, pairingVisible, setStatus]);

  const recoverDeviceSyncSession = useCallback(async (): Promise<boolean> => {
    if (!unlockedRef.current || !isVaultSyncConfigured()) return false;
    try {
      const identity = await PrivateVault.getDeviceIdentity();
      if (identity.role !== 'primary' && identity.role !== 'paired') return false;
      const authUserId = await getCurrentSyncAuthUserId();
      if (!authUserId) return false;
      const nonce = createSessionRecoveryNonce();
      const signature = await PrivateVault.signDeviceSessionRebind(
        identity.vaultId,
        identity.deviceId,
        authUserId,
        nonce,
      );
      try {
        await rebindDeviceSession(identity.vaultId, identity.deviceId, signature, nonce);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('device_revoked')) {
          void handleRemoteDeviceRevoked();
          return false;
        }
        if (identity.role === 'primary' && msg.includes('not authorized for the vault')) {
          const verifier = await PrivateVault.getPrimaryVerifier().catch(() => null);
          await registerPrimaryDevice(identity, verifier);
          return true;
        }
        return false;
      }
    } catch {
      return false;
    }
  }, [handleRemoteDeviceRevoked]);

  useEffect(() => {
    if (unlocked && (deviceRole === 'primary' || deviceRole === 'paired') && isVaultSyncConfigured()) {
      registerSessionRecoveryHandler(recoverDeviceSyncSession);
      return () => registerSessionRecoveryHandler(null);
    }
    registerSessionRecoveryHandler(null);
    return undefined;
  }, [deviceRole, recoverDeviceSyncSession, unlocked]);

  useEffect(() => {
    if (!unlocked || deviceRole !== 'paired' || !isVaultSyncConfigured()) return;
    let active = true;
    void (async () => {
      const identity = await PrivateVault.getDeviceIdentity();
      if (!active) return;

      const access = await checkDeviceAccessStatus(identity.vaultId, identity.deviceId).catch(() => null);
      if (!active) return;
      if (access?.status === 'revoked') {
        void handleRemoteDeviceRevoked();
        return;
      }

      const requestId = await SecureStore.getItemAsync(PENDING_PAIRING_CONFIRMATION_KEY);
      if (!requestId) {
        if (access?.status === 'unknown') {
          await recoverDeviceSyncSession();
        }
        return;
      }
      if (!active) return;
      const signature = await PrivateVault.signPairingConfirmation(
        requestId,
        identity.vaultId,
        identity.deviceId,
      );
      await confirmPairing(requestId, identity.vaultId, identity.deviceId, signature);
      await SecureStore.deleteItemAsync(PENDING_PAIRING_CONFIRMATION_KEY);
      if (active) setStatus('');
    })().catch((error: unknown) => {
      if (active) {
        setStatus(
          errorMessage(
            error,
            'This phone is unlocked locally, but server authorization is still pending.',
          ),
          'info',
        );
      }
    });
    return () => {
      active = false;
    };
  }, [deviceRole, handleRemoteDeviceRevoked, recoverDeviceSyncSession, setStatus, unlocked]);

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
    setPrimarySyncReady(false);
    setPairingInvitation(null);
    setPairingRequests([]);
    setAuthorizedDevices([]);
    void clearPairingShareCache();
    if (deviceRole !== 'pending') {
      setPairingRequestId(null);
      setPairingApproval(null);
    }
    if (appStateRef.current === 'active') {
      void PrivateVault.setScreenSecure(false);
    }
  }, [clearPairingShareCache, deviceRole]);

  const registerActiveCallSession = useCallback(
    (claim: ActiveCallSessionClaim | null) => {
      if (claim && unlockedRef.current) {
        activeCallSessionRef.current = claim;
        lastInactivityResetAt.current = Date.now();
        resetInactivityTimer();
        return;
      }
      const hadActiveCall = activeCallSessionRef.current !== null;
      activeCallSessionRef.current = null;
      callBackgroundedAtRef.current = null;
      if (!hadActiveCall) return;

      if (shouldLockImmediatelyWhenCallEnds(appStateRef.current ?? 'unknown')) {
        lockPrivateSession();
        void PrivateVault.lock().catch((error) => {
          console.warn('Private session could not be locked after call ended in background:', error);
        });
        setStatus('Call ended. Authenticate again to continue.', 'info');
      } else {
        lastInactivityResetAt.current = Date.now();
        resetInactivityTimer();
      }
    },
    [lockPrivateSession, resetInactivityTimer, setStatus],
  );

  const isPrimaryDevice = unlocked && deviceRole === 'primary';

  const contextValue = useMemo(
    () => ({
      unlocked,
      audioAuthorized,
      ready,
      isPrimaryDevice,
      availability,
      privateContent,
      authStatusMessage: statusMessage,
      authStatusTone: statusTone,
      loadPrivateImage,
      getCachedPrivateImageUri,
      activateHiddenAccess,
      unlockForActiveCall,
      openDeviceManagement,
      handleRemoteDeviceRevoked,
      rePairCurrentDevice,
      registerActiveCallSession,
      runWithSystemPermissionPrompt,
      runWithExternalActivity,
    }),
    [
      unlocked,
      audioAuthorized,
      ready,
      isPrimaryDevice,
      availability,
      privateContent,
      statusMessage,
      statusTone,
      loadPrivateImage,
      getCachedPrivateImageUri,
      activateHiddenAccess,
      unlockForActiveCall,
      openDeviceManagement,
      handleRemoteDeviceRevoked,
      rePairCurrentDevice,
      registerActiveCallSession,
      runWithSystemPermissionPrompt,
      runWithExternalActivity,
    ],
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
            statusTone={statusTone}
            onRequestPermission={() => void runWithExternalActivity('permission', () => requestCameraPermission())}
            onCameraReady={() => setCameraReady(true)}
            onExternalPickerChange={(active) => setExternalActivity(active ? 'picker' : null)}
            onCode={handleProvisioningCode}
            onClose={closeProvisioning}
          />
        )}
        {pairingVisible && (
          <PairingModal
            visible
            role={deviceRole}
            invitation={pairingInvitation}
            identity={pairingIdentity}
            requests={pairingRequests}
            devices={authorizedDevices}
            approval={pairingApproval}
            busy={pairingBusy}
            statusMessage={statusMessage}
            statusTone={statusTone}
            onExternalShareChange={(active) => setExternalActivity(active ? 'share' : null)}
            onRefresh={() => void refreshPairingInvitation()}
            onApprove={(request) => void approveDevice(request)}
            onDecline={(requestId) => void declineDevice(requestId)}
            onRevoke={(deviceId) => void confirmDeviceRevocation(deviceId)}
            onFinish={() => void acceptPairingApproval()}
            onCancelPending={() => void cancelPendingPairing()}
            onClose={closePairing}
          />
        )}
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
  const displayContent = useMemo(
    () => (privateContent ? sanitizePrivateContentForDisplay(privateContent) : EMPTY_CONTENT),
    [privateContent],
  );
  return {
    galleryItems: displayContent.gallery,
    loveLetters: displayContent.letters,
    shayariList: displayContent.shayari,
    homeMessage: displayContent.homeMessage,
  };
}

type VaultIconName =
  | 'qr'
  | 'shield'
  | 'fingerprint'
  | 'close'
  | 'camera'
  | 'images'
  | 'flash'
  | 'flash-off'
  | 'scan'
  | 'settings'
  | 'alert'
  | 'info'
  | 'link'
  | 'share'
  | 'key'
  | 'trash'
  | 'refresh'
  | 'phone'
  | 'x-circle'
  | 'check';

function VaultIcon({
  name,
  size = 18,
  color = '#FFE5F1',
  style,
}: {
  name: VaultIconName;
  size?: number;
  color?: string;
  style?: object;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      {name === 'qr' && (
        <>
          <Rect x={3} y={3} width={7} height={7} rx={1.5} />
          <Rect x={14} y={3} width={7} height={7} rx={1.5} />
          <Rect x={3} y={14} width={7} height={7} rx={1.5} />
          <Path d="M14 14h3v3h-3zM20 14v3M14 20h7M20 20v.01" />
        </>
      )}
      {name === 'shield' && (
        <Path d="M12 3 4 6.5v5.2c0 5.1 3.4 8.8 8 10.3 4.6-1.5 8-5.2 8-10.3V6.5L12 3Z" />
      )}
      {name === 'fingerprint' && (
        <>
          <Path d="M12 10a2 2 0 0 0-2 2c0 1.4-.2 3-.8 4.4" />
          <Path d="M14 13.1c0 2-.3 3.7-1.1 5.4" />
          <Path d="M7.5 8.5A6.5 6.5 0 0 1 18.5 12v1" />
          <Path d="M5.2 11A7 7 0 0 0 5 12.5c0 1.7-.3 3-.8 4" />
          <Path d="M9.5 6.5A6.5 6.5 0 0 1 16 12v2.5" />
          <Path d="M2 12a10 10 0 0 1 18-6" />
        </>
      )}
      {name === 'close' && <Path d="M18 6 6 18M6 6l12 12" />}
      {name === 'camera' && (
        <>
          <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <Circle cx={12} cy={13} r={4} />
        </>
      )}
      {name === 'images' && (
        <>
          <Rect x={3} y={3} width={18} height={18} rx={3} />
          <Circle cx={8.5} cy={8.5} r={1.5} />
          <Path d="m21 15-5-5L5 21" />
        </>
      )}
      {name === 'flash' && (
        <Path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" fill={color} />
      )}
      {name === 'flash-off' && <Path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />}
      {name === 'scan' && (
        <>
          <Path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
          <Line x1={7} y1={12} x2={17} y2={12} />
        </>
      )}
      {name === 'settings' && (
        <>
          <Circle cx={12} cy={12} r={3} />
          <Path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.2a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.2a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1Z" />
        </>
      )}
      {name === 'alert' && (
        <>
          <Circle cx={12} cy={12} r={9.5} />
          <Path d="M12 8v4m0 4h.01" />
        </>
      )}
      {name === 'info' && (
        <>
          <Circle cx={12} cy={12} r={9.5} />
          <Path d="M12 16v-4m0-4h.01" />
        </>
      )}
      {name === 'link' && (
        <Path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7.1 7.1l1.1-1" />
      )}
      {name === 'share' && (
        <>
          <Circle cx={18} cy={5} r={2.5} />
          <Circle cx={6} cy={12} r={2.5} />
          <Circle cx={18} cy={19} r={2.5} />
          <Line x1={8.3} y1={13.2} x2={15.7} y2={17.8} />
          <Line x1={15.7} y1={6.2} x2={8.3} y2={10.8} />
        </>
      )}
      {name === 'key' && (
        <>
          <Circle cx={7.5} cy={15.5} r={3.5} />
          <Path d="m21 2-9.6 9.6M15.5 7.5l3 3L21 8l-3-3" />
        </>
      )}
      {name === 'trash' && (
        <Path d="M3 6h18M8 6V4h8v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6" />
      )}
      {name === 'refresh' && (
        <Path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />
      )}
      {name === 'phone' && (
        <>
          <Rect x={6} y={2} width={12} height={20} rx={2.5} />
          <Line x1={11} y1={18} x2={13} y2={18} />
        </>
      )}
      {name === 'x-circle' && (
        <>
          <Circle cx={12} cy={12} r={9.5} />
          <Path d="m15 9-6 6m0-6 6 6" />
        </>
      )}
      {name === 'check' && <Path d="m5 12 5 5L20 7" />}
    </Svg>
  );
}

function StatusBanner({ message, tone }: { message: string; tone: StatusTone }) {
  if (!message) return null;
  const isError = tone === 'error';
  const isSuccess = tone === 'success';
  const iconName: VaultIconName = isError ? 'alert' : isSuccess ? 'check' : 'info';
  const iconColor = isError ? '#FFB7C7' : isSuccess ? '#86EFAC' : '#FFB3DC';
  const containerStyle = isError
    ? styles.errorBanner
    : isSuccess
      ? styles.successBanner
      : styles.infoBanner;
  const textStyle = isError
    ? styles.error
    : isSuccess
      ? styles.successText
      : styles.infoText;

  return (
    <View style={containerStyle}>
      <VaultIcon name={iconName} size={17} color={iconColor} style={styles.errorIcon} />
      <Text style={textStyle}>{message}</Text>
    </View>
  );
}

function VaultModalShell({
  visible,
  opaqueBackdrop = false,
  title = 'Continue',
  badgeIcon,
  subtitleIcon,
  subtitle,
  closeLabel,
  onClose,
  children,
}: {
  visible?: boolean;
  opaqueBackdrop?: boolean;
  title?: string;
  badgeIcon: VaultIconName;
  subtitleIcon: VaultIconName;
  subtitle: string;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={[styles.overlay, opaqueBackdrop ? styles.opaqueOverlay : null]}>
        <LinearGradient
          colors={['#2E074F', '#18032D', '#0D001A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.card}
        >
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0)', 'rgba(255,196,232,0.72)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.cardTopHighlight}
          />
          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={styles.cardScroll}>
            <View style={styles.headerRow}>
              <View style={styles.headerTitleGroup}>
                <View style={styles.headerBadgeIcon}>
                  <VaultIcon name={badgeIcon} size={20} color="#FF96D2" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{title}</Text>
                  <View style={styles.pillRow}>
                    <VaultIcon name={subtitleIcon} size={12} color="#FF96D2" />
                    <Text style={styles.pillText}>{subtitle}</Text>
                  </View>
                </View>
              </View>
              <Pressable onPress={onClose} accessibilityLabel={closeLabel} style={styles.closeIconBtn}>
                <VaultIcon name="close" size={18} color="#FFEBF5" />
              </Pressable>
            </View>
            {children}
            <Pressable onPress={onClose} style={styles.cancel}>
              <Text style={styles.cancelText}>Close</Text>
            </Pressable>
          </ScrollView>
        </LinearGradient>
      </View>
    </Modal>
  );
}

function ProvisioningModal({
  availability,
  cameraPermission,
  cameraReady,
  setupSaved,
  statusMessage,
  statusTone,
  onRequestPermission,
  onCameraReady,
  onExternalPickerChange,
  onCode,
  onClose,
}: {
  availability: BiometricAvailability | null;
  cameraPermission: ReturnType<typeof useCameraPermissions>[0];
  cameraReady: boolean;
  setupSaved: boolean;
  statusMessage: string;
  statusTone: StatusTone;
  onRequestPermission: () => void;
  onCameraReady: () => void;
  onExternalPickerChange: (active: boolean) => void;
  onCode: (data: string) => void;
  onClose: () => void;
}) {
  const [importingQr, setImportingQr] = useState(false);
  const [importError, setImportError] = useState('');
  const [torchEnabled, setTorchEnabled] = useState(false);
  const scanLineAnim = useRef(new Animated.Value(0)).current;
  const biometricUnavailable = !availability?.available;
  const permissionGranted = cameraPermission?.granted === true;
  const canAskPermission = cameraPermission?.canAskAgain !== false;
  const showCameraViewfinder = !setupSaved && !biometricUnavailable && permissionGranted;

  useEffect(() => {
    if (!showCameraViewfinder || !cameraReady) {
      scanLineAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 1850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(scanLineAnim, {
          toValue: 0,
          duration: 1850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [cameraReady, scanLineAnim, showCameraViewfinder]);

  useEffect(() => {
    if (!showCameraViewfinder) {
      setTorchEnabled(false);
    }
  }, [showCameraViewfinder]);

  const scanLineTranslateY = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 178],
  });

  const importPairingQr = async () => {
    setImportError('');
    setImportingQr(true);
    onExternalPickerChange(true);
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });
      if (selection.canceled) return;
      const imageUri = selection.assets[0]?.uri;
      if (!imageUri) throw new Error('The selected image could not be opened.');

      // Prefer the multi-pass native scanner (handles full-screen screenshots, low-res PNGs,
      // rotated photos, and transparent PNGs); fall back to Expo Camera URL scanner if needed.
      let data = await PrivateVault.scanQrFromImageUri(imageUri).catch(() => null);
      if (!data) {
        const codes = await scanFromURLAsync(imageUri, ['qr']).catch(() => []);
        data = extractQrDataFromScanResults(codes);
      }
      if (!data) {
        throw new Error('No QR code was found in that image.');
      }
      const parsed = parseProvisioningOrPairingCode(data);
      onCode(parsed.data);
    } catch (error) {
      setImportError(errorMessage(error, 'The invitation QR could not be read.'));
    } finally {
      onExternalPickerChange(false);
      setImportingQr(false);
    }
  };

  return (
    <VaultModalShell
      visible
      title={biometricUnavailable ? 'Fingerprint Needed' : 'Unlock & Pair Vault'}
      badgeIcon={biometricUnavailable ? 'shield' : 'qr'}
      subtitleIcon="fingerprint"
      subtitle="Encrypted Biometric Access"
      closeLabel="Close scanner"
      onClose={onClose}
    >
      {!setupSaved && !biometricUnavailable ? (
        <View style={styles.guideCard}>
          <View style={styles.guideRow}>
            <View style={styles.stepNumBadge}>
              <Text style={styles.stepNumText}>1</Text>
            </View>
            <View style={styles.guideTextWrap}>
              <Text style={styles.guideTitle}>Scan Setup or Invitation QR</Text>
              <Text style={styles.guideDesc}>
                Point camera at Device 1&apos;s Setup QR or a 5-minute Invitation QR, or import a QR photo below.
              </Text>
            </View>
          </View>
          <View style={styles.guideDivider} />
          <View style={styles.guideRow}>
            <View style={styles.stepNumBadge}>
              <Text style={styles.stepNumText}>2</Text>
            </View>
            <View style={styles.guideTextWrap}>
              <Text style={styles.guideTitle}>Verify Fingerprint</Text>
              <Text style={styles.guideDesc}>
                Required on fresh launches or after 30 minutes away. Quick app switching stays unlocked.
              </Text>
            </View>
          </View>
        </View>
      ) : null}

      {setupSaved ? null : biometricUnavailable ? (
        <View style={styles.permissionBox}>
          <View style={styles.permissionIconRing}>
            <VaultIcon name="fingerprint" size={28} color="#FF96D2" />
          </View>
          <Text style={styles.permissionTitle}>Fingerprint Setup Required</Text>
          <Text style={styles.permissionSubtext}>
            Add a strong fingerprint in Android Settings → Security, then return here to continue.
          </Text>
        </View>
      ) : permissionGranted ? (
        <View style={styles.cameraFrame}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torchEnabled}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onCameraReady={onCameraReady}
            onBarcodeScanned={cameraReady ? ({ data }) => onCode(data) : undefined}
          />
          <View pointerEvents="none" style={styles.scannerMask}>
            <View style={styles.maskBand} />
            <View style={styles.maskMiddleRow}>
              <View style={styles.maskSide} />
              <View style={styles.reticleBox}>
                <View style={styles.reticleInnerBorder} />
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
                {cameraReady ? (
                  <Animated.View
                    style={[
                      styles.scanBeamWrap,
                      { transform: [{ translateY: scanLineTranslateY }] },
                    ]}
                  >
                    <LinearGradient
                      colors={[
                        'rgba(255,20,147,0)',
                        'rgba(255,112,188,0.92)',
                        '#FFFFFF',
                        'rgba(255,112,188,0.92)',
                        'rgba(255,20,147,0)',
                      ]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.scanBeam}
                    />
                    <LinearGradient
                      colors={['rgba(255, 105, 180, 0.34)', 'rgba(255, 105, 180, 0)']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 0, y: 1 }}
                      style={styles.scanBeamAura}
                    />
                  </Animated.View>
                ) : null}
              </View>
              <View style={styles.maskSide} />
            </View>
            <View style={styles.maskBand} />
          </View>

          <View style={styles.cameraTopHud}>
            <View style={styles.hudChip}>
              <View style={[styles.statusDot, { backgroundColor: cameraReady ? '#4ADE80' : '#FF8CCB' }]} />
              <Text style={styles.hudChipText}>{cameraReady ? 'Camera Ready' : 'Starting Lens…'}</Text>
            </View>
            <Pressable
              onPress={() => setTorchEnabled((value) => !value)}
              accessibilityLabel={torchEnabled ? 'Turn off flashlight' : 'Turn on flashlight'}
              style={[styles.torchPillBtn, torchEnabled ? styles.torchButtonActive : null]}
            >
              <VaultIcon
                name={torchEnabled ? 'flash' : 'flash-off'}
                size={14}
                color={torchEnabled ? '#120022' : '#FFEBF5'}
              />
              <Text style={[styles.torchText, torchEnabled ? styles.torchTextActive : null]}>
                {torchEnabled ? 'Flash On' : 'Flash'}
              </Text>
            </Pressable>
          </View>

          <View pointerEvents="none" style={styles.cameraBottomHud}>
            <View style={styles.hintPill}>
              <VaultIcon name="scan" size={14} color="#FF96D2" />
              <Text style={styles.hintPillText}>Center the QR code inside the pink frame</Text>
            </View>
          </View>

          {!cameraReady ? (
            <View style={styles.cameraLoadingOverlay}>
              <ActivityIndicator size="large" color="#FF8CCB" />
              <Text style={styles.cameraLoadingText}>Preparing QR scanner…</Text>
            </View>
          ) : null}
        </View>
      ) : canAskPermission ? (
        <View style={styles.permissionBox}>
          <View style={styles.permissionIconRing}>
            <VaultIcon name="camera" size={28} color="#FF96D2" />
          </View>
          <Text style={styles.permissionTitle}>Camera Permission Needed</Text>
          <Text style={styles.permissionSubtext}>
            Allow camera access so this phone can scan your setup or invitation QR code directly.
          </Text>
          <Pressable onPress={onRequestPermission} style={styles.gradientBtnWrap}>
            <LinearGradient
              colors={['#EC0B84', '#A2005E']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.gradientBtn}
            >
              <VaultIcon name="camera" size={16} color="#FFFFFF" />
              <Text style={styles.actionText}>Allow Camera to Scan QR</Text>
            </LinearGradient>
          </Pressable>
        </View>
      ) : (
        <View style={styles.permissionBox}>
          <View style={styles.permissionIconRing}>
            <VaultIcon name="settings" size={26} color="#FF96D2" />
          </View>
          <Text style={styles.permissionTitle}>Camera Access Disabled</Text>
          <Text style={styles.permissionSubtext}>
            Enable Camera permission for this app in Android Settings, or choose a QR image below.
          </Text>
        </View>
      )}

      {!setupSaved && !biometricUnavailable ? (
        <View style={styles.importGroup}>
          <Pressable
            disabled={importingQr}
            onPress={() => void importPairingQr()}
            style={[styles.secondaryAction, importingQr ? styles.buttonDisabled : null]}
          >
            <VaultIcon name="images" size={17} color="#FFEBF5" />
            <Text style={styles.actionText}>
              {importingQr ? 'Reading QR Image…' : 'Choose Saved QR Image'}
            </Text>
          </Pressable>
          <Text style={styles.helperCaption}>
            Select a saved Setup QR image or a shared Invitation QR screenshot from your gallery.
          </Text>
        </View>
      ) : null}

      <StatusBanner message={importError} tone="error" />
      <StatusBanner message={statusMessage} tone={statusTone} />
    </VaultModalShell>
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
  statusTone,
  onExternalShareChange,
  onRefresh,
  onApprove,
  onDecline,
  onRevoke,
  onFinish,
  onCancelPending,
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
  statusTone: StatusTone;
  onExternalShareChange: (active: boolean) => void;
  onRefresh: () => void;
  onApprove: (request: PairingRequest) => void;
  onDecline: (requestId: string) => void;
  onRevoke: (deviceId: string) => void;
  onFinish: () => void;
  onCancelPending: () => void;
  onClose: () => void;
}) {
  const qrCodeRef = useRef<{ toDataURL(callback: (base64: string) => void): void } | null>(null);
  const [sharingInvitation, setSharingInvitation] = useState(false);
  const [shareError, setShareError] = useState('');
  const [confirmingRevokeId, setConfirmingRevokeId] = useState<string | null>(null);
  const [pendingName, setPendingName] = useState('');
  const [pendingNameError, setPendingNameError] = useState('');
  const [pendingNameSaved, setPendingNameSaved] = useState(false);
  const isPrimary = role === 'primary';
  const isPendingDevice = role === 'pending';

  useEffect(() => {
    if (!visible) setConfirmingRevokeId(null);
  }, [visible]);

  useEffect(() => {
    if (!visible || !isPendingDevice) return;
    void SecureStore.getItemAsync(PENDING_PAIRED_DISPLAY_NAME_KEY)
      .then((saved) => {
        if (saved && saved.trim()) {
          setPendingName(saved.trim());
          setPendingNameSaved(true);
          setPendingNameError('');
        }
      })
      .catch(() => undefined);
  }, [isPendingDevice, visible]);

  const handleSavePendingDisplayName = () => {
    const check = validatePermanentDisplayName('paired', pendingName);
    if (!check.valid) {
      setPendingNameError(check.error);
      setPendingNameSaved(false);
      return;
    }
    setPendingNameError('');
    setPendingName(check.normalized);
    setPendingNameSaved(true);
    void SecureStore.setItemAsync(PENDING_PAIRED_DISPLAY_NAME_KEY, check.normalized).catch(() => undefined);
  };

  useEffect(() => {
    if (confirmingRevokeId && !devices.some((entry) => entry.deviceId === confirmingRevokeId)) {
      setConfirmingRevokeId(null);
    }
  }, [confirmingRevokeId, devices]);

  const shareInvitationQr = async () => {
    setShareError('');
    setSharingInvitation(true);
    onExternalShareChange(true);
    try {
      if (!invitation) throw new Error('The invitation QR is not ready yet.');
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is unavailable on this device.');
      if (!FileSystem.cacheDirectory) throw new Error('Temporary file storage is unavailable.');

      let rawBase64 = await PrivateVault.generateQrPngBase64(pairingCodeValue(invitation), 1024).catch(
        () => '',
      );
      if (!rawBase64) {
        if (!qrCodeRef.current) throw new Error('The invitation QR is not ready yet.');
        rawBase64 = await new Promise<string>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new Error('QR image rendering timed out.'));
          }, 5000);
          try {
            qrCodeRef.current?.toDataURL((result: string) => {
              clearTimeout(timeout);
              resolve(result);
            });
          } catch (renderError) {
            clearTimeout(timeout);
            reject(renderError);
          }
        });
      }
      const base64 = rawBase64.replace(/^data:image\/[^;]+;base64,/i, '').replace(/\s+/g, '');
      if (!base64) {
        throw new Error('The pairing QR image could not be generated.');
      }

      const shareDirectory = `${FileSystem.cacheDirectory}pairing-share/`;
      await FileSystem.deleteAsync(shareDirectory, { idempotent: true }).catch(() => undefined);
      await FileSystem.makeDirectoryAsync(shareDirectory, { intermediates: true });
      const imageUri = `${shareDirectory}pairing-invitation-${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(imageUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const info = await FileSystem.getInfoAsync(imageUri);
      if (!info.exists) {
        throw new Error('The pairing QR image file could not be created.');
      }

      await Sharing.shareAsync(imageUri, {
        mimeType: 'image/png',
        dialogTitle: 'Share pairing invitation',
        UTI: 'public.png',
      });
    } catch (error) {
      setShareError(errorMessage(error, 'The pairing QR could not be shared.'));
    } finally {
      onExternalShareChange(false);
      setSharingInvitation(false);
    }
  };

  return (
    <VaultModalShell
      visible={visible}
      opaqueBackdrop={isPrimary && Boolean(invitation)}
      title={isPrimary ? 'Share & Pair Devices' : isPendingDevice ? 'Waiting for Approval' : 'Device Pairing'}
      badgeIcon="shield"
      subtitleIcon="link"
      subtitle="5-Device Vault Security"
      closeLabel="Close pairing"
      onClose={onClose}
    >
      {isPrimary ? (
        <>
          <View style={styles.fingerprintCard}>
            <VaultIcon name="phone" size={15} color="#FF96D2" />
            <Text style={styles.fingerprint}>
              {1 + devices.length} of {MAX_VAULT_DEVICES} devices linked ({PRIMARY_PERMANENT_DISPLAY_NAME} primary + {devices.length} paired)
            </Text>
          </View>
          {!invitation && !hasReachedDeviceLimit(devices) ? (
            <Pressable
              disabled={busy}
              onPress={onRefresh}
              style={[styles.secondaryAction, busy ? styles.buttonDisabled : null]}
            >
              <VaultIcon name="refresh" size={16} color="#FFEBF5" />
              <Text style={styles.actionText}>
                {busy ? 'Connecting to Sync…' : 'Create Pairing Invitation'}
              </Text>
            </Pressable>
          ) : null}
          {invitation ? (
            <>
              <View style={styles.guideCard}>
                <Text style={styles.guideHeader}>How to connect another device</Text>
                <Text style={styles.guideDesc}>
                  1. Scan with another phone, take a screenshot, or tap Share below (each code works once for 5 minutes).
                </Text>
                <Text style={styles.guideDesc}>
                  2. Compare fingerprints, then tap Approve when the request appears (up to {MAX_VAULT_DEVICES} devices total).
                </Text>
              </View>
              <View style={styles.qrOuterHalo}>
                <View style={styles.qrFrame}>
                  <QRCode
                    value={pairingCodeValue(invitation)}
                    size={232}
                    quietZone={18}
                    ecl="L"
                    color="#000000"
                    backgroundColor="#FFFFFF"
                    getRef={(ref) => {
                      qrCodeRef.current = ref;
                    }}
                  />
                </View>
              </View>
              <Pressable
                disabled={sharingInvitation || busy}
                onPress={() => void shareInvitationQr()}
                style={[styles.gradientBtnWrap, (sharingInvitation || busy) ? styles.buttonDisabled : null]}
              >
                <LinearGradient
                  colors={['#EC0B84', '#A2005E']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.gradientBtn}
                >
                  <VaultIcon name="share" size={16} color="#FFFFFF" />
                  <Text style={styles.actionText}>
                    {sharingInvitation ? 'Preparing QR Image…' : 'Share Invitation QR'}
                  </Text>
                </LinearGradient>
              </Pressable>
              <StatusBanner message={shareError} tone="error" />
              <View style={styles.fingerprintCard}>
                <VaultIcon name="key" size={15} color="#FF96D2" />
                <Text style={styles.fingerprint}>Primary fingerprint: {invitation.primaryFingerprint}</Text>
              </View>
            </>
          ) : null}
          {devices.length === 0 ? (
            <View style={styles.emptyDevicesCard}>
              <Text style={styles.emptyDevicesText}>No other devices are paired with this vault yet.</Text>
            </View>
          ) : (
            devices.map((device, index) => {
              const isConfirmingRevoke = confirmingRevokeId === device.deviceId;
              const deviceLabel = device.displayName?.trim()
                ? `${device.displayName.trim()} (Device #${index + 2})`
                : `Device #${index + 2}`;
              return (
                <View key={device.deviceId} style={styles.requestCard}>
                  <Text style={styles.requestTitle}>
                    {deviceLabel} • {device.active ? 'Authorized' : 'Pairing not completed'}
                  </Text>
                  <Text style={styles.fingerprint}>Fingerprint: {device.fingerprint}</Text>
                  {isConfirmingRevoke ? (
                    <View style={styles.revokeConfirmBox}>
                      <Text style={styles.revokeConfirmText}>
                        Revoke access for Device #{index + 2}? It will lose sync access and be deactivated next time it connects online.
                      </Text>
                      <View style={styles.buttonRow}>
                        <Pressable
                          disabled={busy}
                          onPress={() => setConfirmingRevokeId(null)}
                          style={[styles.rowSecondaryAction, busy ? styles.buttonDisabled : null]}
                        >
                          <Text style={styles.actionText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          disabled={busy}
                          onPress={() => {
                            setConfirmingRevokeId(null);
                            onRevoke(device.deviceId);
                          }}
                          style={[styles.rowDestructiveAction, busy ? styles.buttonDisabled : null]}
                        >
                          <VaultIcon name="trash" size={14} color="#FFFFFF" />
                          <Text style={styles.actionText}>{busy ? 'Revoking…' : 'Confirm Revoke'}</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Pressable
                      disabled={busy}
                      onPress={() => setConfirmingRevokeId(device.deviceId)}
                      style={[styles.secondaryAction, busy ? styles.buttonDisabled : null]}
                    >
                      <VaultIcon name="trash" size={15} color="#FFB7C7" />
                      <Text style={styles.actionText}>Revoke device</Text>
                    </Pressable>
                  )}
                </View>
              );
            })
          )}
          {requests.map((request) => (
            <View key={request.requestId} style={styles.requestCard}>
              <Text style={styles.requestTitle}>New device request</Text>
              <Text style={styles.fingerprint}>Fingerprint: {request.fingerprint}</Text>
              <View style={styles.buttonRow}>
                <Pressable
                  disabled={busy}
                  onPress={() => onDecline(request.requestId)}
                  style={[styles.rowSecondaryAction, busy ? styles.buttonDisabled : null]}
                >
                  <Text style={styles.actionText}>Decline</Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  onPress={() => onApprove(request)}
                  style={[styles.rowAction, busy ? styles.buttonDisabled : null]}
                >
                  <LinearGradient
                    colors={['#EC0B84', '#A2005E']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.rowGradientInner}
                  >
                    <Text style={styles.actionText}>Approve</Text>
                  </LinearGradient>
                </Pressable>
              </View>
            </View>
          ))}
          {!hasReachedDeviceLimit(devices) ? (
            <Pressable
              disabled={busy}
              onPress={onRefresh}
              style={[styles.secondaryAction, busy ? styles.buttonDisabled : null]}
            >
              <VaultIcon name="refresh" size={16} color="#FFEBF5" />
              <Text style={styles.actionText}>{busy ? 'Please wait…' : 'New invitation'}</Text>
            </Pressable>
          ) : null}
        </>
      ) : isPendingDevice && identity ? (
        <>
          <View style={styles.guideCard}>
            <Text style={styles.guideHeader}>
              {approval?.status === 'approved'
                ? 'Approved by Primary Device'
                : 'Waiting for Primary Device'}
            </Text>
            <Text style={styles.guideDesc}>
              {approval?.status === 'approved'
                ? 'Finishing setup now. If this device was reopened, tap Finish Pairing and scan your fingerprint once.'
                : 'Your fingerprint is verified. Keep this screen open and tap Approve on Device 1 to unlock automatically.'}
            </Text>
          </View>
          {invitation ? (
            <View style={styles.fingerprintCard}>
              <VaultIcon name="shield" size={15} color="#FF96D2" />
              <Text style={styles.fingerprint}>Primary fingerprint: {invitation.primaryFingerprint}</Text>
            </View>
          ) : null}
          <View style={styles.fingerprintCard}>
            <VaultIcon name="phone" size={15} color="#FF96D2" />
            <Text style={styles.fingerprint}>This phone fingerprint: {identity.fingerprint}</Text>
          </View>
          <View style={styles.guideCard}>
            <Text style={styles.guideHeader}>Choose Your Permanent Display Name</Text>
            <Text style={styles.guideDesc}>
              Set your name once for Messenger, Diary, and calls (e.g. Arya). “{PRIMARY_PERMANENT_DISPLAY_NAME}” is reserved for the primary phone.
            </Text>
            <View style={styles.buttonRow}>
              <TextInput
                value={pendingName}
                onChangeText={(val) => {
                  setPendingName(val);
                  setPendingNameSaved(false);
                  if (pendingNameError) setPendingNameError('');
                }}
                placeholder="Enter your name (e.g. Arya)"
                placeholderTextColor="#B087A8"
                maxLength={32}
                style={{
                  flex: 1,
                  minHeight: 42,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  backgroundColor: 'rgba(9, 2, 18, 0.72)',
                  borderWidth: 1,
                  borderColor: 'rgba(255, 160, 212, 0.35)',
                  color: '#FFF6FA',
                  fontSize: 14,
                }}
              />
              <Pressable
                onPress={handleSavePendingDisplayName}
                style={[styles.secondaryAction, { width: 'auto', minHeight: 42, paddingHorizontal: 14 }]}
              >
                <Text style={styles.actionText}>{pendingNameSaved ? 'Saved' : 'Save'}</Text>
              </Pressable>
            </View>
            {pendingNameError ? (
              <Text style={styles.error}>{pendingNameError}</Text>
            ) : pendingNameSaved ? (
              <Text style={styles.successText}>
                Name “{pendingName}” saved for automatic activation on approval.
              </Text>
            ) : null}
          </View>
          {approval?.status === 'approved' ? (
            <Pressable
              disabled={busy}
              onPress={onFinish}
              style={[styles.gradientBtnWrap, busy ? styles.buttonDisabled : null]}
            >
              <LinearGradient
                colors={['#EC0B84', '#A2005E']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.gradientBtn}
              >
                <VaultIcon name="fingerprint" size={17} color="#FFFFFF" />
                <Text style={styles.actionText}>{busy ? 'Unlocking Vault…' : 'Finish Pairing'}</Text>
              </LinearGradient>
            </Pressable>
          ) : null}
          <Pressable
            disabled={busy}
            onPress={onCancelPending}
            style={[styles.secondaryAction, busy ? styles.buttonDisabled : null]}
          >
            <VaultIcon name="x-circle" size={16} color="#FFB7C7" />
            <Text style={styles.actionText}>Cancel pairing</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.body}>Pairing is unavailable until this device is set up and connected.</Text>
      )}

      <StatusBanner message={statusMessage} tone={statusTone} />
    </VaultModalShell>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(6, 0, 14, 0.88)',
  },
  opaqueOverlay: {
    backgroundColor: '#06000E',
  },
  card: {
    maxHeight: '90%',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(255, 132, 200, 0.34)',
    overflow: 'hidden',
    shadowColor: '#FF1493',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 16,
  },
  cardTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1.5,
    zIndex: 2,
  },
  cardScroll: {
    padding: 20,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  headerBadgeIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 20, 147, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.35)',
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  pillText: {
    color: '#FF94D1',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  closeIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.24)',
  },
  title: { color: '#FFF6FA', fontSize: 20, fontWeight: '800', letterSpacing: 0.2 },
  body: { color: '#F2DCEB', fontSize: 14, lineHeight: 21 },
  guideCard: {
    gap: 10,
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.28)',
  },
  guideHeader: {
    color: '#FFF6FA',
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: 0.15,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  stepNumBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 64, 160, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.6)',
    marginTop: 1,
  },
  stepNumText: {
    color: '#FFF6FA',
    fontSize: 12,
    fontWeight: '800',
  },
  guideTextWrap: {
    flex: 1,
    gap: 2,
  },
  guideTitle: {
    color: '#FFF6FA',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 19,
  },
  guideDesc: {
    color: '#EDD4E5',
    fontSize: 13,
    lineHeight: 19,
  },
  guideDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 180, 224, 0.16)',
  },
  cameraFrame: {
    height: 296,
    overflow: 'hidden',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 148, 209, 0.56)',
    backgroundColor: '#090014',
    position: 'relative',
  },
  scannerMask: {
    ...StyleSheet.absoluteFill,
  },
  maskBand: {
    flex: 1,
    backgroundColor: 'rgba(6, 0, 14, 0.54)',
  },
  maskMiddleRow: {
    height: 196,
    flexDirection: 'row',
  },
  maskSide: {
    flex: 1,
    backgroundColor: 'rgba(6, 0, 14, 0.54)',
  },
  reticleBox: {
    width: 196,
    height: 196,
    position: 'relative',
  },
  reticleInnerBorder: {
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 224, 242, 0.22)',
  },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: '#FF6EC4',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 14,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 14,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 14,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 14,
  },
  scanBeamWrap: {
    position: 'absolute',
    left: 10,
    right: 10,
    top: 0,
  },
  scanBeam: {
    height: 2.5,
    borderRadius: 2,
    shadowColor: '#FF69B4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 8,
  },
  scanBeamAura: {
    height: 16,
  },
  cameraTopHud: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hudChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(10, 0, 22, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.34)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  hudChipText: {
    color: '#FFF6FA',
    fontSize: 12,
    fontWeight: '700',
  },
  torchPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(10, 0, 22, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.34)',
  },
  torchButtonActive: {
    backgroundColor: '#FF96D2',
    borderColor: '#FFF6FA',
  },
  torchText: {
    color: '#FFEBF5',
    fontSize: 12,
    fontWeight: '700',
  },
  torchTextActive: {
    color: '#120022',
  },
  cameraBottomHud: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  hintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(10, 0, 22, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.32)',
  },
  hintPillText: {
    color: '#FFF6FA',
    fontSize: 12.5,
    fontWeight: '700',
  },
  cameraLoadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: 'rgba(10, 0, 22, 0.72)',
  },
  cameraLoadingText: {
    color: '#FFEBF5',
    fontSize: 13,
    fontWeight: '600',
  },
  importGroup: {
    gap: 6,
  },
  helperCaption: {
    color: '#E0C4D8',
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  permissionBox: {
    alignItems: 'center',
    gap: 10,
    padding: 20,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.26)',
  },
  permissionIconRing: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 105, 180, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.38)',
  },
  permissionTitle: {
    color: '#FFF6FA',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  permissionSubtext: {
    color: '#EAD0E1',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  qrOuterHalo: {
    alignSelf: 'center',
    padding: 6,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 105, 180, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.35)',
  },
  qrFrame: {
    padding: 6,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
  },
  gradientBtnWrap: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
  },
  gradientBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  secondaryAction: {
    minHeight: 46,
    width: '100%',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255, 140, 203, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.28)',
  },
  rowSecondaryAction: {
    minHeight: 44,
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255, 140, 203, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.28)',
  },
  rowAction: {
    minHeight: 44,
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  rowDestructiveAction: {
    minHeight: 44,
    flex: 1,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(225, 29, 72, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 138, 168, 0.55)',
  },
  revokeConfirmBox: {
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(225, 29, 72, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 138, 168, 0.35)',
  },
  revokeConfirmText: {
    color: '#FFE5EC',
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '600',
  },
  emptyDevicesCard: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,140,203,0.16)',
  },
  emptyDevicesText: {
    color: '#E9C9DA',
    fontSize: 12.5,
    textAlign: 'center',
    fontWeight: '500',
  },
  rowGradientInner: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  actionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    padding: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 72, 118, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 138, 168, 0.42)',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    padding: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 140, 203, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 160, 212, 0.34)',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    padding: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(74, 222, 128, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(134, 239, 172, 0.4)',
  },
  errorIcon: {
    marginTop: 2,
  },
  error: { flex: 1, color: '#FFD4DF', fontSize: 13.5, lineHeight: 19, fontWeight: '500' },
  infoText: { flex: 1, color: '#FFF0F7', fontSize: 13.5, lineHeight: 19, fontWeight: '500' },
  successText: { flex: 1, color: '#DCFCE7', fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
  fingerprintCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 140, 203, 0.18)',
  },
  fingerprint: { flex: 1, color: '#FFE5F1', fontSize: 12, lineHeight: 17, fontWeight: '700' },
  requestCard: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,140,203,0.22)',
  },
  requestTitle: { color: '#FFE5F1', fontSize: 14, fontWeight: '800' },
  buttonRow: { flexDirection: 'row', gap: 10 },
  cancel: { alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 10 },
  cancelText: { color: '#FFB3D9', fontSize: 14, fontWeight: '700' },
});
