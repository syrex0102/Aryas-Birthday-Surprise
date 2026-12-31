import type { NotificationSoundPresetId } from './notificationSoundCatalog';

const PREVIEW_ASSETS: Partial<Record<NotificationSoundPresetId, number>> = {
  'chime-soft': require('../../assets/audio/ringtone-gentle-chime.wav') as number,
  'velvet-bell': require('../../assets/audio/ringtones/elegant-bell.wav') as number,
  'soft-romantic': require('../../assets/audio/ringtones/soft-romantic.wav') as number,
  'minimal-pulse': require('../../assets/audio/ringtones/minimal-pulse.wav') as number,
  default: require('../../assets/audio/ringtone-gentle-chime.wav') as number,
};

export function getNotificationPreviewSource(soundId: string): number | null {
  return PREVIEW_ASSETS[soundId as NotificationSoundPresetId] ?? null;
}
