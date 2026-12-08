import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  APP_DISGUISE_PRESETS,
  getAppDisguisePreset,
  isValidAppDisguiseId,
  type AppDisguiseId,
  type AppDisguisePreset,
} from './disguiseCatalog';
import { createSerializedDisguiseApplier } from './disguiseQueue';

export {
  APP_DISGUISE_PRESETS,
  createSerializedDisguiseApplier,
  getAppDisguisePreset,
  isValidAppDisguiseId,
  type AppDisguiseId,
  type AppDisguisePreset,
};

export interface AppDisguiseState {
  supported: boolean;
  activeId: AppDisguiseId;
}

export interface ApplyAppDisguiseResult {
  success: boolean;
  activeId: AppDisguiseId;
  changed: boolean;
  message: string;
}

interface NativeAppDisguiseModule {
  getDisguiseState(): Promise<{ supported: boolean; activeId: string }>;
  applyDisguise(presetId: string): Promise<{
    success: boolean;
    activeId: string;
    changed: boolean;
    message: string;
  }>;
  syncTaskDescription(): Promise<void>;
}

function getNativeModule(): NativeAppDisguiseModule | null {
  if (Platform.OS !== 'android') return null;
  try {
    return requireOptionalNativeModule<NativeAppDisguiseModule>('AppDisguise');
  } catch {
    return null;
  }
}

const serializedApplyPreset = createSerializedDisguiseApplier<AppDisguiseId, ApplyAppDisguiseResult>(
  async (presetId) => {
    if (!isValidAppDisguiseId(presetId)) {
      const current = await AppDisguise.getState();
      return {
        success: false,
        activeId: current.activeId,
        changed: false,
        message: 'Selected icon option is not valid.',
      };
    }
    const preset = getAppDisguisePreset(presetId);
    const mod = getNativeModule();
    if (!mod) {
      return {
        success: false,
        activeId: 'default',
        changed: false,
        message: 'App icon and name switching requires an installed Android APK build.',
      };
    }
    try {
      const result = await mod.applyDisguise(presetId);
      const resolvedId = isValidAppDisguiseId(result?.activeId) ? result.activeId : 'default';
      return {
        success: Boolean(result?.success),
        activeId: resolvedId,
        changed: Boolean(result?.changed),
        message:
          result?.message ||
          (result?.success
            ? `App icon and name switched to "${preset.appName}".`
            : 'Could not switch app icon. Previous icon kept.'),
      };
    } catch (error) {
      const current = await AppDisguise.getState();
      return {
        success: false,
        activeId: current.activeId,
        changed: false,
        message:
          error instanceof Error
            ? error.message
            : 'Unable to update the launcher icon and app name on this device.',
      };
    }
  },
);

export const AppDisguise = {
  isPlatformSupported(): boolean {
    return Platform.OS === 'android' && getNativeModule() !== null;
  },

  async getState(): Promise<AppDisguiseState> {
    const mod = getNativeModule();
    if (!mod) {
      return { supported: false, activeId: 'default' };
    }
    try {
      const result = await mod.getDisguiseState();
      return {
        supported: Boolean(result?.supported),
        activeId: isValidAppDisguiseId(result?.activeId) ? result.activeId : 'default',
      };
    } catch {
      return { supported: false, activeId: 'default' };
    }
  },

  applyPreset(presetId: AppDisguiseId): Promise<ApplyAppDisguiseResult> {
    return serializedApplyPreset(presetId);
  },

  async syncTaskDescription(): Promise<void> {
    const mod = getNativeModule();
    if (!mod) return;
    try {
      await mod.syncTaskDescription();
    } catch {
      // Non-fatal: Android Recents falls back to default activity metadata
    }
  },
};
