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
  subtitle: string;
  colors: readonly [string, string, string];
  accent: string;
  myBubbleColors: readonly [string, string, string];
  partnerBubbleColors: readonly [string, string];
  bubbleBorder: string;
  sendGradient: readonly [string, string];
  seenColor: string;
  swatch: string;
}

export const CHAT_WALLPAPERS: readonly ChatWallpaperPreset[] = [
  {
    id: 'midnight-velvet',
    label: 'Classic Plum',
    subtitle: 'Original Sanctuary',
    colors: ['#090212', '#130522', '#0B0215'],
    accent: '#FF72B6',
    myBubbleColors: ['#E11D74', '#A2166E', '#6E146B'],
    partnerBubbleColors: ['#251042', '#17092B'],
    bubbleBorder: 'rgba(255, 196, 226, 0.24)',
    sendGradient: ['#FF4B9E', '#B81D7A'],
    seenColor: '#5EEAD4',
    swatch: '#E11D74',
  },
  {
    id: 'telegram-ocean',
    label: 'Ocean Dusk',
    subtitle: 'Telegram Blue',
    colors: ['#06101E', '#0B1D34', '#071321'],
    accent: '#60A5FA',
    myBubbleColors: ['#1D4ED8', '#2563EB', '#0284C7'],
    partnerBubbleColors: ['#13243B', '#0E1C2F'],
    bubbleBorder: 'rgba(147, 197, 253, 0.24)',
    sendGradient: ['#3B82F6', '#0284C7'],
    seenColor: '#7DD3FC',
    swatch: '#2563EB',
  },
  {
    id: 'rose-dusk',
    label: 'Rose Gold',
    subtitle: 'Warm Romance',
    colors: ['#160419', '#2E092C', '#120317'],
    accent: '#FDA4AF',
    myBubbleColors: ['#E11D48', '#BE185D', '#831843'],
    partnerBubbleColors: ['#31112C', '#200A1D'],
    bubbleBorder: 'rgba(253, 164, 175, 0.24)',
    sendGradient: ['#FB7185', '#BE185D'],
    seenColor: '#FDE68A',
    swatch: '#E11D48',
  },
  {
    id: 'emerald-night',
    label: 'Emerald Forest',
    subtitle: 'Calm Pine',
    colors: ['#041411', '#092420', '#051714'],
    accent: '#5EEAD4',
    myBubbleColors: ['#0F766E', '#0D9488', '#047857'],
    partnerBubbleColors: ['#102A26', '#0B1E1B'],
    bubbleBorder: 'rgba(94, 234, 212, 0.24)',
    sendGradient: ['#14B8A6', '#059669'],
    seenColor: '#99F6E4',
    swatch: '#0D9488',
  },
  {
    id: 'deep-amethyst',
    label: 'Royal Amethyst',
    subtitle: 'Soft Violet',
    colors: ['#0C0420', '#210B42', '#0E0424'],
    accent: '#C084FC',
    myBubbleColors: ['#7E22CE', '#6D28D9', '#4C1D95'],
    partnerBubbleColors: ['#221242', '#170B2E'],
    bubbleBorder: 'rgba(216, 180, 254, 0.26)',
    sendGradient: ['#A855F7', '#6D28D9'],
    seenColor: '#E9D5FF',
    swatch: '#7E22CE',
  },
  {
    id: 'sunset-coral',
    label: 'Sunset Amber',
    subtitle: 'Golden Hour',
    colors: ['#1A0B0A', '#2D1412', '#140808'],
    accent: '#FDBA74',
    myBubbleColors: ['#EA580C', '#DC2626', '#9A3412'],
    partnerBubbleColors: ['#2E1816', '#20100F'],
    bubbleBorder: 'rgba(253, 186, 116, 0.24)',
    sendGradient: ['#F97316', '#DC2626'],
    seenColor: '#FDE68A',
    swatch: '#EA580C',
  },
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    subtitle: 'Luxury Noir',
    colors: ['#0B0712', '#1D1426', '#0D0914'],
    accent: '#F5D28A',
    myBubbleColors: ['#92400E', '#78350F', '#451A03'],
    partnerBubbleColors: ['#211A2B', '#16111D'],
    bubbleBorder: 'rgba(245, 210, 138, 0.30)',
    sendGradient: ['#F59E0B', '#B45309'],
    seenColor: '#FDE68A',
    swatch: '#D97706',
  },
  {
    id: 'crimson-noir',
    label: 'Crimson Velvet',
    subtitle: 'Deep Ruby',
    colors: ['#120309', '#240813', '#0F0207'],
    accent: '#FB7185',
    myBubbleColors: ['#9F1239', '#881337', '#4C0519'],
    partnerBubbleColors: ['#2A0F1A', '#1B0910'],
    bubbleBorder: 'rgba(251, 113, 133, 0.26)',
    sendGradient: ['#F43F5E', '#9F1239'],
    seenColor: '#FECDD3',
    swatch: '#9F1239',
  },
];

export function getChatTheme(id?: string | null): ChatWallpaperPreset {
  if (!id) return CHAT_WALLPAPERS[0];
  return CHAT_WALLPAPERS.find((t) => t.id === id) ?? CHAT_WALLPAPERS[0];
}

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
