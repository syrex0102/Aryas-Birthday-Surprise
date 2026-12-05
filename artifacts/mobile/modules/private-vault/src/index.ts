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
  encryptData(plaintextBase64: string, associatedData: string): Promise<string>;
  decryptData(ciphertextBase64: string, associatedData: string): Promise<string>;
  decryptText(ciphertextBase64: string, associatedData: string): Promise<string>;
  encryptText(plaintext: string, associatedData: string): Promise<string>;
  scanQrFromImageUri(imageUri: string): Promise<string | null>;
  generateQrPngBase64(content: string, sizePx?: number): Promise<string>;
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
  addListener: () => ({ remove: () => undefined }),
};

export const PrivateVault =
  requireOptionalNativeModule<PrivateVaultNativeModule>('PrivateVault') ?? unavailable;
