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

export interface PrivateVaultNativeModule {
  getBiometricAvailability(): Promise<BiometricAvailability>;
  hasProvisionedKey(): Promise<boolean>;
  enrollContentKey(contentKeyBase64: string): Promise<void>;
  discardProvisioning(): Promise<void>;
  unlock(): Promise<void>;
  lock(): Promise<void>;
  setScreenSecure(enabled: boolean): Promise<void>;
  encryptData(plaintextBase64: string, associatedData: string): Promise<string>;
  decryptData(ciphertextBase64: string, associatedData: string): Promise<string>;
  decryptText(ciphertextBase64: string, associatedData: string): Promise<string>;
  encryptText(plaintext: string, associatedData: string): Promise<string>;
  deriveSyncCredentials(): Promise<{ email: string; password: string }>;
  addListener(eventName: 'onLocked', listener: (event: { reason: 'background' | 'destroy' }) => void): {
    remove(): void;
  };
}

const unavailable: PrivateVaultNativeModule = {
  getBiometricAvailability: async () => ({ available: false, reason: 'unsupported' }),
  hasProvisionedKey: async () => false,
  enrollContentKey: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  discardProvisioning: async () => undefined,
  unlock: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  lock: async () => undefined,
  setScreenSecure: async () => undefined,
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
  deriveSyncCredentials: async () => {
    throw new Error('The Android private-vault module is unavailable.');
  },
  addListener: () => ({ remove: () => undefined }),
};

export const PrivateVault =
  requireOptionalNativeModule<PrivateVaultNativeModule>('PrivateVault') ?? unavailable;
