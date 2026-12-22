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

import type { ChatPatternKind } from './ChatWallpaperPattern';

export interface ChatWallpaperPreset {
  id: string;
  label: string;
  subtitle: string;
  badge: string;
  pattern: ChatPatternKind;
  patternColor: string;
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
    badge: '💜',
    pattern: 'hearts',
    patternColor: '#F472B6',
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
    subtitle: 'Deep Sapphire',
    badge: '🌊',
    pattern: 'waves',
    patternColor: '#60A5FA',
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
    badge: '🌷',
    pattern: 'garden',
    patternColor: '#FDA4AF',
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
    id: 'cozy-home',
    label: 'Cozy Home',
    subtitle: 'Evening Calm',
    badge: '🏠',
    pattern: 'home',
    patternColor: '#93C5FD',
    colors: ['#0B0F1A', '#171E30', '#0A0D16'],
    accent: '#818CF8',
    myBubbleColors: ['#4F46E5', '#6366F1', '#4338CA'],
    partnerBubbleColors: ['#1E2436', '#161B29'],
    bubbleBorder: 'rgba(165, 180, 252, 0.24)',
    sendGradient: ['#6366F1', '#4F46E5'],
    seenColor: '#A5B4FC',
    swatch: '#6366F1',
  },
  {
    id: 'spring-meadow',
    label: 'Spring Bloom',
    subtitle: 'Fresh Sage',
    badge: '🐣',
    pattern: 'garden',
    patternColor: '#86EFAC',
    colors: ['#08140C', '#0F2417', '#07110B'],
    accent: '#4ADE80',
    myBubbleColors: ['#15803D', '#16A34A', '#166534'],
    partnerBubbleColors: ['#14281C', '#0D1C13'],
    bubbleBorder: 'rgba(134, 239, 172, 0.24)',
    sendGradient: ['#4ADE80', '#15803D'],
    seenColor: '#BBF7D0',
    swatch: '#16A34A',
  },
  {
    id: 'frost-snow',
    label: 'Winter Frost',
    subtitle: 'Crisp Sky',
    badge: '☃️',
    pattern: 'frost',
    patternColor: '#7DD3FC',
    colors: ['#071219', '#0E2432', '#060E14'],
    accent: '#7DD3FC',
    myBubbleColors: ['#0284C7', '#0369A1', '#075985'],
    partnerBubbleColors: ['#132936', '#0D1E28'],
    bubbleBorder: 'rgba(186, 230, 253, 0.24)',
    sendGradient: ['#38BDF8', '#0369A1'],
    seenColor: '#BAE6FD',
    swatch: '#38BDF8',
  },
  {
    id: 'diamond-night',
    label: 'Diamond Sky',
    subtitle: 'Arctic Teal',
    badge: '💎',
    pattern: 'frost',
    patternColor: '#5EEAD4',
    colors: ['#041319', '#082630', '#041015'],
    accent: '#2DD4BF',
    myBubbleColors: ['#0E7490', '#0D9488', '#115E59'],
    partnerBubbleColors: ['#0E2A33', '#091E24'],
    bubbleBorder: 'rgba(94, 234, 212, 0.26)',
    sendGradient: ['#2DD4BF', '#0E7490'],
    seenColor: '#99F6E4',
    swatch: '#0D9488',
  },
  {
    id: 'emerald-night',
    label: 'Emerald Pine',
    subtitle: 'Deep Forest',
    badge: '🌿',
    pattern: 'garden',
    patternColor: '#34D399',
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
    label: 'Royal Violet',
    subtitle: 'Soft Amethyst',
    badge: '🔮',
    pattern: 'cosmic',
    patternColor: '#C084FC',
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
    badge: '🌅',
    pattern: 'festive',
    patternColor: '#FDBA74',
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
    id: 'festive-glow',
    label: 'Festive Glow',
    subtitle: 'Warm Copper',
    badge: '🎄',
    pattern: 'festive',
    patternColor: '#F59E0B',
    colors: ['#140C08', '#29170E', '#110906'],
    accent: '#FBBF24',
    myBubbleColors: ['#B45309', '#9A3412', '#7C2D12'],
    partnerBubbleColors: ['#2B1B12', '#1D120C'],
    bubbleBorder: 'rgba(251, 191, 36, 0.26)',
    sendGradient: ['#F59E0B', '#B45309'],
    seenColor: '#FDE68A',
    swatch: '#B45309',
  },
  {
    id: 'retro-arcade',
    label: 'Arcade Neon',
    subtitle: 'Twilight Pop',
    badge: '🎮',
    pattern: 'arcade',
    patternColor: '#FB923C',
    colors: ['#0C0A1D', '#1B1638', '#090717'],
    accent: '#FB923C',
    myBubbleColors: ['#C026D3', '#DB2777', '#EA580C'],
    partnerBubbleColors: ['#1F1B3B', '#151229'],
    bubbleBorder: 'rgba(251, 146, 60, 0.28)',
    sendGradient: ['#F97316', '#C026D3'],
    seenColor: '#FDE047',
    swatch: '#DB2777',
  },
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    subtitle: 'Luxury Noir',
    badge: '✨',
    pattern: 'cosmic',
    patternColor: '#F5D28A',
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
    badge: '🌹',
    pattern: 'hearts',
    patternColor: '#FB7185',
    colors: ['#120309', '#240813', '#0F0207'],
    accent: '#FB7185',
    myBubbleColors: ['#9F1239', '#881337', '#4C0519'],
    partnerBubbleColors: ['#2A0F1A', '#1B0910'],
    bubbleBorder: 'rgba(251, 113, 133, 0.26)',
    sendGradient: ['#F43F5E', '#9F1239'],
    seenColor: '#FECDD3',
    swatch: '#9F1239',
  },
  {
    id: 'starlight-study',
    label: 'Starlight Note',
    subtitle: 'Midnight Slate',
    badge: '🌙',
    pattern: 'cosmic',
    patternColor: '#7DD3FC',
    colors: ['#0A1019', '#142030', '#080D14'],
    accent: '#67E8F9',
    myBubbleColors: ['#0F766E', '#1D4ED8', '#0E7490'],
    partnerBubbleColors: ['#162436', '#101A28'],
    bubbleBorder: 'rgba(103, 232, 249, 0.24)',
    sendGradient: ['#22D3EE', '#2563EB'],
    seenColor: '#A5F3FC',
    swatch: '#0E7490',
  },
  {
    id: 'sakura-blush',
    label: 'Sakura Blush',
    subtitle: 'Spring Petals',
    badge: '🌸',
    pattern: 'sakura',
    patternColor: '#F9A8D4',
    colors: ['#1A0614', '#330E26', '#140510'],
    accent: '#F9A8D4',
    myBubbleColors: ['#DB2777', '#EC4899', '#9D174D'],
    partnerBubbleColors: ['#2E1225', '#1F0B18'],
    bubbleBorder: 'rgba(249, 168, 212, 0.28)',
    sendGradient: ['#F472B6', '#DB2777'],
    seenColor: '#FBCFE8',
    swatch: '#EC4899',
  },
  {
    id: 'floating-lanterns',
    label: 'Sky Lanterns',
    subtitle: 'Warm Wishes',
    badge: '🏮',
    pattern: 'lanterns',
    patternColor: '#FCD34D',
    colors: ['#120810', '#2B1418', '#0D050B'],
    accent: '#FBBF24',
    myBubbleColors: ['#D97706', '#B45309', '#9A3412'],
    partnerBubbleColors: ['#291619', '#1B0E11'],
    bubbleBorder: 'rgba(252, 211, 77, 0.28)',
    sendGradient: ['#F59E0B', '#D97706'],
    seenColor: '#FDE68A',
    swatch: '#F59E0B',
  },
  {
    id: 'butterfly-garden',
    label: 'Butterfly Dusk',
    subtitle: 'Soft Lilac',
    badge: '🦋',
    pattern: 'butterflies',
    patternColor: '#D8B4FE',
    colors: ['#10061F', '#22103B', '#0B0416'],
    accent: '#D8B4FE',
    myBubbleColors: ['#9333EA', '#7E22CE', '#6B21A8'],
    partnerBubbleColors: ['#241538', '#170C26'],
    bubbleBorder: 'rgba(216, 180, 254, 0.28)',
    sendGradient: ['#C084FC', '#7E22CE'],
    seenColor: '#E9D5FF',
    swatch: '#9333EA',
  },
  {
    id: 'midnight-melody',
    label: 'Night Melody',
    subtitle: 'Velvet Indigo',
    badge: '🎵',
    pattern: 'music',
    patternColor: '#A5B4FC',
    colors: ['#07071E', '#131340', '#060618'],
    accent: '#818CF8',
    myBubbleColors: ['#4338CA', '#5B21B6', '#3730A3'],
    partnerBubbleColors: ['#18183D', '#101029'],
    bubbleBorder: 'rgba(165, 180, 252, 0.26)',
    sendGradient: ['#818CF8', '#6D28D9'],
    seenColor: '#C7D2FE',
    swatch: '#4F46E5',
  },
  {
    id: 'monsoon-rain',
    label: 'Monsoon Rain',
    subtitle: 'Cozy Window',
    badge: '🌧️',
    pattern: 'rain',
    patternColor: '#93C5FD',
    colors: ['#071018', '#112233', '#060D14'],
    accent: '#60A5FA',
    myBubbleColors: ['#0369A1', '#1D4ED8', '#0C4A6E'],
    partnerBubbleColors: ['#152536', '#0E1926'],
    bubbleBorder: 'rgba(147, 197, 253, 0.25)',
    sendGradient: ['#38BDF8', '#1D4ED8'],
    seenColor: '#BAE6FD',
    swatch: '#0284C7',
  },
  {
    id: 'cloud-nine',
    label: 'Cloud Nine',
    subtitle: 'Dreamy Dusk',
    badge: '☁️',
    pattern: 'clouds',
    patternColor: '#E2E8F0',
    colors: ['#100C1E', '#211938', '#0D0919'],
    accent: '#F5D0FE',
    myBubbleColors: ['#6366F1', '#8B5CF6', '#7C3AED'],
    partnerBubbleColors: ['#211C36', '#161226'],
    bubbleBorder: 'rgba(226, 232, 240, 0.24)',
    sendGradient: ['#A78BFA', '#6366F1'],
    seenColor: '#F5D0FE',
    swatch: '#8B5CF6',
  },
  {
    id: 'art-deco-champagne',
    label: 'Champagne',
    subtitle: 'Art-Deco Luxe',
    badge: '🥂',
    pattern: 'diamonds',
    patternColor: '#F3D59B',
    colors: ['#100B06', '#261A0E', '#0B0704'],
    accent: '#F3D59B',
    myBubbleColors: ['#A16207', '#854D0E', '#713F12'],
    partnerBubbleColors: ['#241C13', '#17110C'],
    bubbleBorder: 'rgba(243, 213, 155, 0.30)',
    sendGradient: ['#FACC15', '#B45309'],
    seenColor: '#FEF08A',
    swatch: '#CA8A04',
  },
  {
    id: 'botanical-sage',
    label: 'Sage Leaves',
    subtitle: 'Calm Botanical',
    badge: '🍃',
    pattern: 'leaves',
    patternColor: '#86EFAC',
    colors: ['#06130E', '#0F261D', '#050F0B'],
    accent: '#6EE7B7',
    myBubbleColors: ['#047857', '#059669', '#065F46'],
    partnerBubbleColors: ['#132920', '#0C1C16'],
    bubbleBorder: 'rgba(134, 239, 172, 0.24)',
    sendGradient: ['#34D399', '#047857'],
    seenColor: '#A7F3D0',
    swatch: '#059669',
  },
  {
    id: 'paper-planes',
    label: 'Paper Planes',
    subtitle: 'Love Letters',
    badge: '✈️',
    pattern: 'origami',
    patternColor: '#7DD3FC',
    colors: ['#0B0D1D', '#191E3C', '#080A16'],
    accent: '#38BDF8',
    myBubbleColors: ['#0284C7', '#2563EB', '#1E40AF'],
    partnerBubbleColors: ['#1C223D', '#13172B'],
    bubbleBorder: 'rgba(125, 211, 252, 0.25)',
    sendGradient: ['#38BDF8', '#2563EB'],
    seenColor: '#BAE6FD',
    swatch: '#0EA5E9',
  },
  {
    id: 'northern-aurora',
    label: 'Aurora Sky',
    subtitle: 'Polar Lights',
    badge: '🌌',
    pattern: 'aurora',
    patternColor: '#5EEAD4',
    colors: ['#030D17', '#092431', '#040F1C'],
    accent: '#2DD4BF',
    myBubbleColors: ['#0D9488', '#0284C7', '#4F46E5'],
    partnerBubbleColors: ['#0D2633', '#081822'],
    bubbleBorder: 'rgba(94, 234, 212, 0.28)',
    sendGradient: ['#2DD4BF', '#6366F1'],
    seenColor: '#99F6E4',
    swatch: '#14B8A6',
  },
  {
    id: 'honey-peach',
    label: 'Honey Peach',
    subtitle: 'Soft Warmth',
    badge: '🍑',
    pattern: 'sakura',
    patternColor: '#FDBA74',
    colors: ['#1C0A0C', '#331518', '#140709'],
    accent: '#FDBA74',
    myBubbleColors: ['#EA580C', '#E11D48', '#C2410C'],
    partnerBubbleColors: ['#30181A', '#201012'],
    bubbleBorder: 'rgba(253, 186, 116, 0.26)',
    sendGradient: ['#FB923C', '#F43F5E'],
    seenColor: '#FED7AA',
    swatch: '#FB923C',
  },
  {
    id: 'cyber-orchid',
    label: 'Cyber Orchid',
    subtitle: 'Electric Plum',
    badge: '🪻',
    pattern: 'diamonds',
    patternColor: '#E879F9',
    colors: ['#11031F', '#290744', '#0B0214'],
    accent: '#E879F9',
    myBubbleColors: ['#A21CAF', '#C026D3', '#7E22CE'],
    partnerBubbleColors: ['#260D3D', '#190829'],
    bubbleBorder: 'rgba(232, 121, 249, 0.30)',
    sendGradient: ['#E879F9', '#9333EA'],
    seenColor: '#F5D0FE',
    swatch: '#C026D3',
  },
  {
    id: 'espresso-latte',
    label: 'Mocha Velvet',
    subtitle: 'Late-Night Café',
    badge: '☕',
    pattern: 'home',
    patternColor: '#D6B18F',
    colors: ['#140C08', '#261710', '#0F0906'],
    accent: '#D6B18F',
    myBubbleColors: ['#78350F', '#92400E', '#5C2D0C'],
    partnerBubbleColors: ['#261B15', '#19110D'],
    bubbleBorder: 'rgba(214, 177, 143, 0.26)',
    sendGradient: ['#D97706', '#78350F'],
    seenColor: '#FDE68A',
    swatch: '#92400E',
  },
  {
    id: 'ocean-pearl',
    label: 'Ocean Pearl',
    subtitle: 'Soft Seafoam',
    badge: '🐚',
    pattern: 'waves',
    patternColor: '#67E8F9',
    colors: ['#04141B', '#0A2936', '#030E14'],
    accent: '#67E8F9',
    myBubbleColors: ['#0891B2', '#0E7490', '#155E75'],
    partnerBubbleColors: ['#0D2B36', '#081C24'],
    bubbleBorder: 'rgba(103, 232, 249, 0.26)',
    sendGradient: ['#22D3EE', '#0891B2'],
    seenColor: '#CFFAFE',
    swatch: '#06B6D4',
  },
  {
    id: 'ruby-champagne',
    label: 'Ruby Royale',
    subtitle: 'Jewel Tone',
    badge: '❤️‍🔥',
    pattern: 'diamonds',
    patternColor: '#FDA4AF',
    colors: ['#17030A', '#300816', '#100207'],
    accent: '#FB7185',
    myBubbleColors: ['#BE123C', '#9F1239', '#881337'],
    partnerBubbleColors: ['#2E101B', '#1C0910'],
    bubbleBorder: 'rgba(253, 164, 175, 0.28)',
    sendGradient: ['#FB7185', '#BE123C'],
    seenColor: '#FECDD3',
    swatch: '#BE123C',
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
      const mime = (m.attachment?.mimeType ?? '').toLowerCase();
      const hasMedia =
        m.messageKind === 'media' ||
        m.messageKind === 'video' ||
        Boolean(m.attachment && (mime.startsWith('image/') || mime.startsWith('video/')));
      if (!hasMedia) return false;
    }
    if (kind === 'voice') {
      const mime = (m.attachment?.mimeType ?? '').toLowerCase();
      const hasVoice = m.messageKind === 'voice' || Boolean(m.attachment && mime.startsWith('audio/'));
      if (!hasVoice) return false;
    }
    if (kind === 'files') {
      const mime = (m.attachment?.mimeType ?? '').toLowerCase();
      const hasDoc =
        m.messageKind === 'file' ||
        Boolean(
          m.attachment &&
            !mime.startsWith('image/') &&
            !mime.startsWith('video/') &&
            !mime.startsWith('audio/'),
        );
      if (!hasDoc) return false;
    }
    if (kind === 'links') {
      if (!/https?:\/\/[^\s]+/i.test(m.text ?? '')) return false;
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
