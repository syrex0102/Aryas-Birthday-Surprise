import type { LocalChatMessage } from '../../services/sync/privateSpaceModel';

export type ChatFilterKind =
  | 'all'
  | 'media'
  | 'voice'
  | 'files'
  | 'links'
  | 'pinned'
  | 'saved';

export interface FormattedSegment {
  type: 'text' | 'bold' | 'italic' | 'strike' | 'code' | 'link';
  value: string;
}

export interface ChatWallpaperPreset {
  id: string;
  label: string;
  colors: readonly [string, string, string];
  accent: string;
}

export const CHAT_WALLPAPERS: readonly ChatWallpaperPreset[] = [
  {
    id: 'midnight-velvet',
    label: 'Midnight Velvet',
    colors: ['#090212', '#130522', '#0B0215'],
    accent: '#FF72B6',
  },
  {
    id: 'rose-dusk',
    label: 'Rose Dusk',
    colors: ['#160419', '#2E092C', '#120317'],
    accent: '#FF8CCB',
  },
  {
    id: 'deep-amethyst',
    label: 'Deep Amethyst',
    colors: ['#0C0420', '#210B42', '#0E0424'],
    accent: '#C084FC',
  },
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    colors: ['#0B0712', '#1D1426', '#0D0914'],
    accent: '#F5D28A',
  },
];

export const NOTIFICATION_SOUNDS = [
  { id: 'chime-soft', label: 'Soft Sanctuary Chime', description: 'Gentle warm tone (system channel default)' },
  { id: 'velvet-bell', label: 'Velvet Evening Bell', description: 'Subtle crystalline chime' },
  { id: 'silent', label: 'Silent Only', description: 'Vibrate or visual banner without sound' },
] as const;

export const HONEST_VOICE_TRANSCRIPTION_NOTE =
  'Uses Android 13+ on-device speech recognition over decrypted sandbox PCM audio with zero cloud speech APIs. Requires the free Android Offline Speech pack in System Settings.';

export const HONEST_TRANSLATION_NOTE =
  'On-device ML Kit offline translation (English, Hindi, Marathi) translates locally on your phone with zero messages sent to external servers.';

export function parseFormattedSegments(input: string): FormattedSegment[] {
  if (!input) return [];
  const tokenRegex =
    /(https?:\/\/[^\s]+|`[^`]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|_[^_\n]+_|\*[^*\n]+\*)/g;
  const segments: FormattedSegment[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > cursor) {
      segments.push({ type: 'text', value: input.slice(cursor, match.index) });
    }
    const raw = match[0];
    if (/^https?:\/\//i.test(raw)) {
      segments.push({ type: 'link', value: raw });
    } else if (raw.startsWith('`') && raw.endsWith('`') && raw.length >= 2) {
      segments.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**') && raw.length >= 4) {
      segments.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('~~') && raw.endsWith('~~') && raw.length >= 4) {
      segments.push({ type: 'strike', value: raw.slice(2, -2) });
    } else if (
      ((raw.startsWith('_') && raw.endsWith('_')) ||
        (raw.startsWith('*') && raw.endsWith('*'))) &&
      raw.length >= 2
    ) {
      segments.push({ type: 'italic', value: raw.slice(1, -1) });
    } else {
      segments.push({ type: 'text', value: raw });
    }
    cursor = match.index + raw.length;
  }

  if (cursor < input.length) {
    segments.push({ type: 'text', value: input.slice(cursor) });
  }
  return segments;
}

export function isCapsuleUnlockedForViewer(
  capsuleUnlockAt: string | null | undefined,
  isSender: boolean,
  nowMs = Date.now(),
): boolean {
  if (!capsuleUnlockAt) return true;
  if (isSender) return true;
  const ts = Date.parse(capsuleUnlockAt);
  if (!Number.isFinite(ts)) return true;
  return nowMs >= ts;
}

export function filterMessagesLocally(
  messages: LocalChatMessage[],
  options: {
    query?: string;
    filterKind?: ChatFilterKind;
    dateYmd?: string | null;
    savedIds?: ReadonlySet<string>;
  },
): LocalChatMessage[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const kind = options.filterKind ?? 'all';
  const dateFilter = (options.dateYmd ?? '').trim();

  return messages.filter((m) => {
    if (m.messageKind === 'system' || m.systemEvent) return false;
    if (m.deletedAt) return !q && kind === 'all' && !dateFilter;

    if (dateFilter) {
      const msgDay = m.clientCreatedAt.slice(0, 10);
      if (msgDay !== dateFilter) return false;
    }

    if (kind === 'pinned' && !m.pinnedAt) return false;
    if (kind === 'saved' && (!options.savedIds || !options.savedIds.has(m.id))) return false;
    if (kind === 'media') {
      const hasMedia =
        m.messageKind === 'media' ||
        m.messageKind === 'video' ||
        Boolean(
          m.attachment &&
            (m.attachment.mimeType.startsWith('image/') ||
              m.attachment.mimeType.startsWith('video/')),
        );
      if (!hasMedia) return false;
    }
    if (kind === 'voice') {
      const hasVoice =
        m.messageKind === 'voice' || Boolean(m.attachment?.mimeType.startsWith('audio/'));
      if (!hasVoice) return false;
    }
    if (kind === 'files') {
      const hasDoc =
        m.messageKind === 'file' ||
        Boolean(
          m.attachment &&
            !m.attachment.mimeType.startsWith('image/') &&
            !m.attachment.mimeType.startsWith('video/') &&
            !m.attachment.mimeType.startsWith('audio/'),
        );
      if (!hasDoc) return false;
    }
    if (kind === 'links') {
      if (!/https?:\/\/[^\s]+/i.test(m.text)) return false;
    }

    if (q) {
      const matchesText =
        m.text.toLowerCase().includes(q) ||
        (m.attachment?.fileName.toLowerCase().includes(q) ?? false) ||
        (m.contactCard?.name.toLowerCase().includes(q) ?? false) ||
        (m.poll?.question.toLowerCase().includes(q) ?? false) ||
        (m.postcard?.title.toLowerCase().includes(q) ?? false);
      if (!matchesText) return false;
    }

    return true;
  });
}

export function extractDistinctMessageDates(messages: LocalChatMessage[]): string[] {
  const days = new Set<string>();
  for (const m of messages) {
    if (m.deletedAt || m.messageKind === 'system') continue;
    const ymd = m.clientCreatedAt.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
      days.add(ymd);
    }
  }
  return Array.from(days).sort((a, b) => (a > b ? -1 : 1));
}
