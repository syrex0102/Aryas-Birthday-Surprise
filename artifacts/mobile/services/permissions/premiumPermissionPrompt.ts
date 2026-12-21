import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import { showPremiumPrompt } from '@/components/AppDialogHost';

export type PermissionPromptKind = 'notifications' | 'camera' | 'microphone' | 'calls';

type PermissionPromptCopy = {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  message: string;
};

const PROMPT_COPY: Record<PermissionPromptKind, PermissionPromptCopy> = {
  notifications: {
    icon: 'notifications',
    title: 'Private Alerts',
    message:
      'Let Arya\'s Birthday send gentle reminders and private message alerts. Your content stays hidden on the lock screen and in the notification shade.',
  },
  camera: {
    icon: 'camera',
    title: 'Camera Access',
    message:
      'Use the camera to scan a pairing QR code or capture a private photo. Everything stays inside your encrypted vault.',
  },
  microphone: {
    icon: 'mic',
    title: 'Microphone Access',
    message:
      'Record voice notes, dictate messages and make private calls. Audio stays protected on your device.',
  },
  calls: {
    icon: 'call',
    title: 'Private Calls',
    message:
      'Allow microphone access for clear private calls. Video calls also need your camera. Nothing leaves your vault.',
  },
};

// Give the premium card time to fade out before Android shows its own dialog.
const SYSTEM_PROMPT_GAP_MS = 300;
const declinedThisSession = new Set<PermissionPromptKind>();

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Show the premium Arya permission card. Resolves true only when the user taps Allow. */
export async function confirmPermissionAccess(kind: PermissionPromptKind): Promise<boolean> {
  const copy = PROMPT_COPY[kind];
  const accepted = await showPremiumPrompt({
    icon: copy.icon,
    title: copy.title,
    message: `${copy.message}\n\nAndroid will show one system box next. This is required by Android. Tap "While using the app" or "Allow" to finish.`,
    confirmText: 'Allow',
    cancelText: 'Not now',
  });
  if (!accepted) {
    declinedThisSession.add(kind);
    return false;
  }
  declinedThisSession.delete(kind);
  await wait(SYSTEM_PROMPT_GAP_MS);
  return true;
}

/**
 * Ask for a runtime permission the premium way: show the Arya card first, then
 * hand off to the Android system dialog only after the user agrees.
 */
export async function requestWithPremiumPrompt(
  kind: PermissionPromptKind,
  isGranted: () => Promise<boolean>,
  systemRequest: () => Promise<boolean>,
  options?: { rememberDecline?: boolean },
): Promise<boolean> {
  if (await isGranted().catch(() => false)) return true;
  if (options?.rememberDecline && declinedThisSession.has(kind)) return false;
  if (!(await confirmPermissionAccess(kind))) return false;
  return systemRequest().catch(() => false);
}
