/**
 * Pure TypeScript catalog of bundled notification sound presets & dedicated
 * immutable Android 8+ channel IDs for Messages and Special Romantic Events.
 *
 * Resource names map directly to the bundled `.wav` files under Android `res/raw/`.
 */
export type NotificationSoundPresetId =
  | 'default'
  | 'chime-soft'
  | 'velvet-bell'
  | 'soft-romantic'
  | 'minimal-pulse'
  | 'silent';

export interface NotificationSoundPreset {
  id: NotificationSoundPresetId;
  label: string;
  description: string;
  androidRawSound: string | null;
  messageChannelId: string;
  eventChannelId: string;
}

export const DEFAULT_MESSAGE_SOUND_ID: NotificationSoundPresetId = 'chime-soft';
export const DEFAULT_EVENT_SOUND_ID: NotificationSoundPresetId = 'soft-romantic';

export const NOTIFICATION_SOUND_PRESETS: readonly NotificationSoundPreset[] = [
  {
    id: 'default',
    label: 'System Default Sound',
    description: 'Uses your phone’s default Android notification chime',
    androidRawSound: 'default',
    messageChannelId: 'private-messages',
    eventChannelId: 'romantic-events',
  },
  {
    id: 'chime-soft',
    label: 'Soft Sanctuary Chime',
    description: 'Gentle warm chime (Messages default)',
    androidRawSound: 'ringtone_gentle_chime',
    messageChannelId: 'private-messages-chime',
    eventChannelId: 'romantic-events-chime',
  },
  {
    id: 'velvet-bell',
    label: 'Velvet Evening Bell',
    description: 'Crisp delicate bell accent',
    androidRawSound: 'aryas_ringtone_elegant_bell',
    messageChannelId: 'private-messages-velvet',
    eventChannelId: 'romantic-events-velvet',
  },
  {
    id: 'soft-romantic',
    label: 'Soft Romantic Note',
    description: 'Warm tender tone for special moments',
    androidRawSound: 'aryas_ringtone_soft_romantic',
    messageChannelId: 'private-messages-romantic',
    eventChannelId: 'romantic-events-romantic',
  },
  {
    id: 'minimal-pulse',
    label: 'Minimal Crystal Pulse',
    description: 'Clean understated double pulse',
    androidRawSound: 'aryas_ringtone_minimal_pulse',
    messageChannelId: 'private-messages-pulse',
    eventChannelId: 'romantic-events-pulse',
  },
  {
    id: 'silent',
    label: 'Silent Only',
    description: 'Visual banner and vibration without audio',
    androidRawSound: null,
    messageChannelId: 'private-messages-silent',
    eventChannelId: 'romantic-events-silent',
  },
];

export function resolveNotificationSoundPreset(soundId?: string | null): NotificationSoundPreset {
  return (
    NOTIFICATION_SOUND_PRESETS.find((p) => p.id === soundId) ??
    NOTIFICATION_SOUND_PRESETS.find((p) => p.id === DEFAULT_MESSAGE_SOUND_ID)!
  );
}

export const ANDROID_NOTIFICATION_CHANNEL_NOTE =
  'Android 8+ locks each channel’s sound once created. Selecting a preset routes notifications through its own preconfigured Android channel; you can also fine-tune channels in Android System Settings.';
