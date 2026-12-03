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
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Asset } from 'expo-asset';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'expo-image';
import { encryptedImageModules, encryptedManifestModule } from './generatedAssets';
import { PrivateVault, type BiometricAvailability } from './src';
import type { PrivateContentData } from './types';

type PrivateAccessContextValue = {
  unlocked: boolean;
  ready: boolean;
  availability: BiometricAvailability | null;
  privateContent: PrivateContentData | null;
  loadPrivateImage(assetId: string): Promise<string>;
  activateHiddenAccess(): Promise<void>;
};

const PrivateAccessContext = createContext<PrivateAccessContextValue | null>(null);
const EMPTY_CONTENT: PrivateContentData = { gallery: [], letters: [], shayari: [] };

export function PrivateAccessProvider({ children }: { children: React.ReactNode }) {
  const [unlocked, setUnlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [availability, setAvailability] = useState<BiometricAvailability | null>(null);
  const [privateContent, setPrivateContent] = useState<PrivateContentData | null>(null);
  const [provisioned, setProvisioned] = useState(false);
  const [provisioningVisible, setProvisioningVisible] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const handlingCode = useRef(false);
  const unlockedRef = useRef(false);
  const sessionVersion = useRef(0);
  const imageLoads = useRef(new Map<string, Promise<string>>());
  const privateCachePath = `${FileSystem.cacheDirectory ?? ''}private-vault/`;

  const clearPrivateCache = useCallback(async () => {
    try {
      await FileSystem.deleteAsync(privateCachePath, { idempotent: true });
      await Image.clearMemoryCache();
    } catch (error) {
      console.warn('Private image cache could not be cleared:', error);
    }
  }, [privateCachePath]);

  const lockPrivateSession = useCallback(() => {
    unlockedRef.current = false;
    sessionVersion.current += 1;
    imageLoads.current.clear();
    setUnlocked(false);
    setPrivateContent(null);
    void clearPrivateCache();
  }, [clearPrivateCache]);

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
    const content = JSON.parse(plaintext) as PrivateContentData;
    if (
      !content ||
      !Array.isArray(content.gallery) ||
      !Array.isArray(content.letters) ||
      !Array.isArray(content.shayari)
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
    ]).then(([nextAvailability, hasKey]) => {
      if (!active) return;
      setAvailability(nextAvailability);
      setProvisioned(hasKey);
      setReady(true);
    }).catch(() => {
      if (!active) return;
      setAvailability({ available: false, reason: 'unsupported' });
      setStatusMessage('Private access could not be initialized.');
      setReady(true);
    });

    const subscription = PrivateVault.addListener('onLocked', () => {
      lockPrivateSession();
      setCameraReady(false);
      setProvisioningVisible(false);
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        lockPrivateSession();
        setCameraReady(false);
        setProvisioningVisible(false);
      }
    });

    return () => {
      active = false;
      subscription.remove();
      appStateSubscription.remove();
    };
  }, [lockPrivateSession]);

  useEffect(() => {
    if (!unlocked && !provisioningVisible && Platform.OS === 'android') {
      void PrivateVault.setScreenSecure(false).catch(() => undefined);
    }
  }, [unlocked, provisioningVisible]);

  const activateHiddenAccess = useCallback(async () => {
    if (!ready) return;

    if (Platform.OS !== 'android' || !availability?.available) {
      setStatusMessage('Strong biometric authentication is not available on this device.');
      setProvisioningVisible(true);
      return;
    }

    if (!provisioned) {
      await PrivateVault.setScreenSecure(true);
      setStatusMessage('');
      setCameraReady(false);
      setProvisioningVisible(true);
      return;
    }

    try {
      await PrivateVault.unlock();
      await loadContentPackage();
      unlockedRef.current = true;
      setUnlocked(true);
      setStatusMessage('');
    } catch (error) {
      await PrivateVault.lock().catch((lockError) => {
        console.warn('Private session could not be locked after an unlock error:', lockError);
      });
      await PrivateVault.setScreenSecure(false);
      setPrivateContent(null);
      const code = (error as { code?: string } | null)?.code;
      if (code === 'BIOMETRIC_ENROLLMENT_CHANGED') {
        await PrivateVault.discardProvisioning();
        setProvisioned(false);
        setProvisioningVisible(true);
        await PrivateVault.setScreenSecure(true);
      }
      setStatusMessage(
        code === 'BIOMETRIC_ENROLLMENT_CHANGED'
          ? 'Biometric enrollment changed. This device must be paired again.'
          : error instanceof Error && error.message.includes('has not been generated')
            ? 'The encrypted content package is not included in this build.'
            : 'Authentication was not completed.',
      );
    }
  }, [availability, loadContentPackage, provisioned, ready]);

  const handleProvisioningCode = useCallback(async (data: string) => {
    if (handlingCode.current) return;
    const match = /^arya-vault:v1:([A-Za-z0-9+/=]+)$/.exec(data.trim());
    if (!match) {
      setStatusMessage('This QR code is not a valid private-access invitation.');
      return;
    }

    handlingCode.current = true;
    setCameraReady(false);
    setStatusMessage('');
    try {
      await PrivateVault.enrollContentKey(match[1]);
      setProvisioned(true);
      await loadContentPackage();
      unlockedRef.current = true;
      setUnlocked(true);
      setProvisioningVisible(false);
    } catch (error) {
      await PrivateVault.lock().catch((lockError) => {
        console.warn('Private session could not be locked after a pairing error:', lockError);
      });
      await PrivateVault.setScreenSecure(true);
      setPrivateContent(null);
      if (!(error instanceof Error && error.message.includes('has not been generated'))) {
        await PrivateVault.discardProvisioning();
        setProvisioned(false);
      }
      setStatusMessage(
        error instanceof Error && error.message.includes('has not been generated')
          ? 'The encrypted content package is not included in this build.'
          : 'Pairing could not be completed. Try scanning the invitation again.',
      );
      setCameraReady(true);
    } finally {
      handlingCode.current = false;
    }
  }, [loadContentPackage]);

  const closeProvisioning = useCallback(() => {
    setProvisioningVisible(false);
    setCameraReady(false);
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
      {children}
      {provisioningVisible && (
        <ProvisioningModal
          availability={availability}
          cameraPermission={cameraPermission}
          cameraReady={cameraReady}
          statusMessage={statusMessage}
          onRequestPermission={() => void requestCameraPermission()}
          onCameraReady={() => setCameraReady(true)}
          onCode={handleProvisioningCode}
          onClose={closeProvisioning}
        />
      )}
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
  };
}

function ProvisioningModal({
  availability,
  cameraPermission,
  cameraReady,
  statusMessage,
  onRequestPermission,
  onCameraReady,
  onCode,
  onClose,
}: {
  availability: BiometricAvailability | null;
  cameraPermission: ReturnType<typeof useCameraPermissions>[0];
  cameraReady: boolean;
  statusMessage: string;
  onRequestPermission: () => void;
  onCameraReady: () => void;
  onCode: (data: string) => void;
  onClose: () => void;
}) {
  const biometricUnavailable = !availability?.available;
  const permissionGranted = cameraPermission?.granted === true;
  const canAskPermission = cameraPermission?.canAskAgain !== false;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Private access</Text>
          <Text style={styles.body}>
            {biometricUnavailable
              ? 'Strong biometric authentication is required to protect this content.'
              : 'Scan a private-access invitation to pair this device.'}
          </Text>

          {biometricUnavailable ? null : permissionGranted ? (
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
            <Text style={styles.body}>Camera permission is disabled. Enable it in Android Settings to pair this device.</Text>
          )}

          {statusMessage ? <Text style={styles.error}>{statusMessage}</Text> : null}
          <Pressable onPress={onClose} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = {
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.82)',
  },
  card: {
    gap: 14,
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
  action: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#B00068',
  },
  actionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  error: { color: '#FFB7C7', fontSize: 13, lineHeight: 18 },
  cancel: { alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 10 },
  cancelText: { color: '#FFB3D9', fontSize: 14, fontWeight: '700' },
} as const;
