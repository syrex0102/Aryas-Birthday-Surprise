import { requireOptionalNativeModule } from 'expo-modules-core';

export type BiometricAvailability =
  | { available: true }
  | {
      available: false;
      reason:
        | 'hardware_unavailable'
        | 'not_enrolled'
        | 'device_insecure'
        | 'strong_biometrics_unavailable'
        | 'unsupported';
    };

export interface DeviceIdentity {
  vaultId: string;
  deviceId: string;
  role: 'primary' | 'paired' | 'pending';
  hpkePublicKeyset: string;
  signingPublicKeyset: string;
  fingerprint: string;
}

export interface SignalOneTimePreKey {
  preKeyId: number;
  publicKey: string;
}

export interface SignalPreKeyRegistration {
  registrationId: number;
  identityKey: string;
  identityFingerprint: string;
  signedPreKeyId: number;
  signedPreKeyPublic: string;
  signedPreKeySignature: string;
  kyberPreKeyId: number;
  kyberPreKeyPublic: string;
  kyberPreKeySignature: string;
  oneTimePreKeys: SignalOneTimePreKey[];
  localPreKeyCount: number;
  sessionDeviceIds: string[];
}

export interface SignalRemotePreKeyBundle {
  deviceId: string;
  registrationId: number;
  identityKey: string;
  identityFingerprint: string;
  signedPreKeyId: number;
  signedPreKeyPublic: string;
  signedPreKeySignature: string;
  kyberPreKeyId: number;
  kyberPreKeyPublic: string;
  kyberPreKeySignature: string;
  preKeyId?: number | null;
  preKeyPublic?: string | null;
}

export interface SignalRecipientTarget {
  deviceId: string;
  bundle?: SignalRemotePreKeyBundle | null;
}

export interface SignalEncryptedEnvelope {
  recipientDeviceId: string;
  ciphertextType: number;
  ciphertext: string;
}

export interface SignalSafetyNumber {
  displayNumber: string;
  scannableFingerprintBase64: string;
  localFingerprint: string;
  remoteFingerprint: string;
  identityChanged: boolean;
}

export interface EncryptedAttachmentPayload {
  attachmentId: string;
  attachmentKeyBase64: string;
  ciphertextBase64: string;
  ciphertextSha256: string;
  plaintextSha256: string;
  sizeBytes: number;
}

export interface ChunkedEncryptedAttachmentPayload {
  attachmentId: string;
  attachmentKeyBase64: string;
  ciphertextSha256: string;
  plaintextSha256: string;
  sizeBytes: number;
  chunked: true;
  chunkCount: number;
  chunkPlainBytes: number;
  encFilePath: string;
}

export interface PrivateVaultNativeModule {
  getBiometricAvailability(): Promise<BiometricAvailability>;
  hasProvisionedKey(): Promise<boolean>;
  hasPendingIdentity(): Promise<boolean>;
  hasActivePairingSession(): Promise<boolean>;
  getPrimaryVerifier(): Promise<string | null>;
  initializePrimaryVault(vaultId: string, contentKeyBase64: string): Promise<DeviceIdentity>;
  createPairingIdentity(): Promise<DeviceIdentity>;
  getDeviceIdentity(): Promise<DeviceIdentity>;
  completePairing(
    vaultId: string,
    deviceId: string,
    envelopeBase64: string,
    signatureBase64: string,
    primarySigningPublicKeyset: string,
  ): Promise<DeviceIdentity>;
  discardPendingIdentity(): Promise<void>;
  discardProvisioning(): Promise<void>;
  unlock(): Promise<void>;
  lock(): Promise<void>;
  setScreenSecure(enabled: boolean): Promise<void>;
  encryptVaultKeyForDevice(
    recipientPublicKeyset: string,
    vaultId: string,
    recipientDeviceId: string,
  ): Promise<string>;
  signPairingEnvelope(vaultId: string, recipientDeviceId: string, envelopeBase64: string): Promise<string>;
  signPairingConfirmation(requestId: string, vaultId: string, deviceId: string): Promise<string>;
  signDeviceSessionRebind(
    vaultId: string,
    deviceId: string,
    authUserId: string,
    nonce: string,
  ): Promise<string>;
  encryptData(plaintextBase64: string, associatedData: string): Promise<string>;
  decryptData(ciphertextBase64: string, associatedData: string): Promise<string>;
  decryptText(ciphertextBase64: string, associatedData: string): Promise<string>;
  encryptText(plaintext: string, associatedData: string): Promise<string>;
  scanQrFromImageUri(imageUri: string): Promise<string | null>;
  generateQrPngBase64(content: string, sizePx?: number): Promise<string>;
  ensureSignalIdentity(
    replenishTargetCount?: number,
    forceRotateSignedPreKeys?: boolean,
  ): Promise<SignalPreKeyRegistration>;
  hasSignalSession(targetDeviceId: string): Promise<boolean>;
  checkSignalRemoteIdentity(
    remoteDeviceId: string,
    remoteIdentityKeyBase64: string,
  ): Promise<'new' | 'trusted' | 'changed'>;
  trustChangedSignalIdentity(
    remoteDeviceId: string,
    remoteIdentityKeyBase64: string,
  ): Promise<boolean>;
  encryptSignalPayloadForDevices(
    plaintextBase64: string,
    associatedData: string,
    recipients: SignalRecipientTarget[],
  ): Promise<SignalEncryptedEnvelope[]>;
  decryptSignalEnvelope(
    senderDeviceId: string,
    ciphertextType: number,
    ciphertextBase64: string,
    associatedData: string,
  ): Promise<string>;
  getSignalSafetyNumber(
    remoteDeviceId: string,
    remoteIdentityKeyBase64: string,
  ): Promise<SignalSafetyNumber>;
  verifySignalSafetyNumberQr(
    remoteDeviceId: string,
    remoteIdentityKeyBase64: string,
    scannedScannableBase64: string,
  ): Promise<boolean>;
  encryptAttachmentFile(
    attachmentId: string,
    sourceUri: string,
    isImage?: boolean,
  ): Promise<EncryptedAttachmentPayload>;
  encryptAttachmentFileChunked(
    attachmentId: string,
    sourceUri: string,
    isImage?: boolean,
  ): Promise<ChunkedEncryptedAttachmentPayload>;
  exportAttachmentChunkBase64(
    attachmentId: string,
    chunkIndex: number,
    chunkPlainBytes: number,
    chunkCount: number,
  ): Promise<{ ciphertextBase64: string; chunkSha256: string; sizeBytes: number }>;
  writeAttachmentChunkFile(
    attachmentId: string,
    chunkIndex: number,
    ciphertextBase64: string,
  ): Promise<string>;
  decryptAttachmentChunkedToPrivateFile(
    attachmentId: string,
    attachmentKeyBase64: string,
    chunkPlainBytes: number,
    chunkCount: number,
    expectedCiphertextSha256: string,
    expectedPlaintextSha256: string | null,
    fileExtension: string,
  ): Promise<string>;
  clearChunkedAttachment(attachmentId: string): Promise<void>;
  decryptAttachmentToPrivateFile(
    attachmentId: string,
    attachmentKeyBase64: string,
    ciphertextBase64: string,
    expectedCiphertextSha256: string,
    expectedPlaintextSha256: string | null,
    fileExtension: string,
  ): Promise<string>;
  wipePrivateMessengerMedia(): Promise<void>;
  deleteSignalDeviceSession(targetDeviceId: string): Promise<boolean>;
  derivePassphraseBackupKey(passphrase: string, salt: string, iterations?: number): Promise<string>;
  generateRandomKeyBase64(): Promise<string>;
  encryptTextWithKey(plaintext: string, keyBase64: string, associatedData: string): Promise<string>;
  decryptTextWithKey(ciphertextBase64: string, keyBase64: string, associatedData: string): Promise<string>;
  addListener(eventName: 'onLocked', listener: (event: { reason: 'background' | 'destroy' }) => void): {
    remove(): void;
  };
}

const unavailable: PrivateVaultNativeModule = {
  getBiometricAvailability: async () => ({ available: false, reason: 'unsupported' }),
  hasProvisionedKey: async () => false,
  hasPendingIdentity: async () => false,
  hasActivePairingSession: async () => false,
  getPrimaryVerifier: async () => null,
  initializePrimaryVault: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  createPairingIdentity: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  getDeviceIdentity: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  completePairing: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  discardPendingIdentity: async () => undefined,
  discardProvisioning: async () => undefined,
  unlock: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  lock: async () => undefined,
  setScreenSecure: async () => undefined,
  encryptVaultKeyForDevice: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  signPairingEnvelope: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  signPairingConfirmation: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  signDeviceSessionRebind: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  encryptData: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  decryptData: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  decryptText: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  encryptText: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  scanQrFromImageUri: async () => null,
  generateQrPngBase64: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  ensureSignalIdentity: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  hasSignalSession: async () => false,
  checkSignalRemoteIdentity: async () => 'new',
  trustChangedSignalIdentity: async () => false,
  encryptSignalPayloadForDevices: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  decryptSignalEnvelope: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  getSignalSafetyNumber: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  verifySignalSafetyNumberQr: async () => false,
  encryptAttachmentFile: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  encryptAttachmentFileChunked: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  exportAttachmentChunkBase64: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  writeAttachmentChunkFile: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  decryptAttachmentChunkedToPrivateFile: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  clearChunkedAttachment: async () => undefined,
  decryptAttachmentToPrivateFile: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  wipePrivateMessengerMedia: async () => undefined,
  deleteSignalDeviceSession: async () => false,
  derivePassphraseBackupKey: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  generateRandomKeyBase64: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  encryptTextWithKey: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  decryptTextWithKey: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  addListener: () => ({ remove: () => undefined }),
};

const rawModule =
  requireOptionalNativeModule<
    Omit<PrivateVaultNativeModule, 'encryptSignalPayloadForDevices'> & {
      encryptSignalPayloadForDevices(
        plaintextBase64: string,
        associatedData: string,
        recipientsJson: string,
      ): Promise<string | SignalEncryptedEnvelope[]>;
    }
  >('PrivateVault');

export const PrivateVault: PrivateVaultNativeModule = rawModule
  ? new Proxy(rawModule as unknown as Record<string, unknown>, {
      get(target, prop) {
        if (prop === 'encryptSignalPayloadForDevices') {
          return async (
            plaintextBase64: string,
            associatedData: string,
            recipients: SignalRecipientTarget[],
          ): Promise<SignalEncryptedEnvelope[]> => {
            const res = await rawModule.encryptSignalPayloadForDevices(
              plaintextBase64,
              associatedData,
              JSON.stringify(recipients),
            );
            if (typeof res === 'string') {
              return JSON.parse(res) as SignalEncryptedEnvelope[];
            }
            return res;
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }) as unknown as PrivateVaultNativeModule
  : unavailable;
