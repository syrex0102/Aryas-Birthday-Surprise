export type SoundtrackSectionId =
  | 'home'
  | 'home_extra'
  | 'gallery'
  | 'letters'
  | 'shayari'
  | 'slideshow'
  | 'ending';

export type TrackId =
  | 'sab-tere'
  | 'tum-se-hi'
  | 'hawayein'
  | 'apna-bana-le'
  | 'o-maahi'
  | 'raatan-lambiyan'
  | 'phir-aur-kya-chahiye';

export type RepeatMode = 'off' | 'all' | 'one';

export type TrackAssetAvailability =
  | 'ready-bundled'
  | 'ready-imported'
  | 'missing'
  | 'corrupt'
  | 'unsupported';

export interface SoundtrackTrackMetadata {
  readonly id: TrackId;
  readonly order: number;
  readonly section: SoundtrackSectionId;
  readonly sectionLabel: string;
  readonly title: string;
  readonly artist: string;
  readonly album: string;
  readonly bundledAudioFilename: string;
  readonly artworkFilename: string;
  readonly expectedDurationSec: number;
  readonly dedicatedNote: string;
  readonly accentColor: string;
  readonly isOriginalHomeSong?: boolean;
}

export const SOUNDTRACK_TRACKS: readonly SoundtrackTrackMetadata[] = [
  {
    id: 'sab-tere',
    order: 1,
    section: 'home',
    sectionLabel: 'Birthday Home · Original',
    title: 'Sab Tere',
    artist: 'Armaan Malik & Shraddha Kapoor · Amaal Mallik',
    album: 'Baaghi',
    bundledAudioFilename: 'music.m4a',
    artworkFilename: 'sab-tere.png',
    expectedDurationSec: 145.9,
    dedicatedNote: 'Your original home song — every heartbeat here stays yours.',
    accentColor: '#FF1493',
    isOriginalHomeSong: true,
  },
  {
    id: 'tum-se-hi',
    order: 2,
    section: 'home_extra',
    sectionLabel: 'Home Extra Recommendation',
    title: 'Tum Se Hi',
    artist: 'Mohit Chauhan · Pritam',
    album: 'Jab We Met',
    bundledAudioFilename: 'tum-se-hi.m4a',
    artworkFilename: 'tum-se-hi.png',
    expectedDurationSec: 323.6,
    dedicatedNote: 'Every quiet morning and evening gently finds its way back to you.',
    accentColor: '#FF5AA5',
  },
  {
    id: 'hawayein',
    order: 3,
    section: 'gallery',
    sectionLabel: 'Photo Gallery',
    title: 'Hawayein',
    artist: 'Arijit Singh · Pritam',
    album: 'Jab Harry Met Sejal',
    bundledAudioFilename: 'hawayein.m4a',
    artworkFilename: 'hawayein.png',
    expectedDurationSec: 291.1,
    dedicatedNote: 'Soft breezes carrying the warmth of every smile we captured.',
    accentColor: '#C878FF',
  },
  {
    id: 'apna-bana-le',
    order: 4,
    section: 'letters',
    sectionLabel: 'Love Letters',
    title: 'Apna Bana Le',
    artist: 'Arijit Singh · Sachin-Jigar',
    album: 'Bhediya',
    bundledAudioFilename: 'apna-bana-le.m4a',
    artworkFilename: 'apna-bana-le.png',
    expectedDurationSec: 204.5,
    dedicatedNote: 'A tender melody behind every word written with all my love.',
    accentColor: '#FF4081',
  },
  {
    id: 'o-maahi',
    order: 5,
    section: 'shayari',
    sectionLabel: 'Shayari Section',
    title: 'O Maahi',
    artist: 'Arijit Singh · Pritam',
    album: 'Dunki',
    bundledAudioFilename: 'o-maahi.m4a',
    artworkFilename: 'o-maahi.png',
    expectedDurationSec: 233.5,
    dedicatedNote: 'Soft verses and lifelong promises tucked inside each shayari.',
    accentColor: '#E066FF',
  },
  {
    id: 'raatan-lambiyan',
    order: 6,
    section: 'slideshow',
    sectionLabel: 'Memories Slideshow',
    title: 'Raatan Lambiyan',
    artist: 'Jubin Nautiyal, Asees Kaur · Tanishk Bagchi',
    album: 'Shershaah',
    bundledAudioFilename: 'raatan-lambiyan.m4a',
    artworkFilename: 'raatan-lambiyan.png',
    expectedDurationSec: 233.7,
    dedicatedNote: 'Every frame of our story softly glowing through starlit nights.',
    accentColor: '#A87BFF',
  },
  {
    id: 'phir-aur-kya-chahiye',
    order: 7,
    section: 'ending',
    sectionLabel: 'Special Birthday Ending',
    title: 'Phir Aur Kya Chahiye',
    artist: 'Arijit Singh · Sachin-Jigar',
    album: 'Zara Hatke Zara Bachke',
    bundledAudioFilename: 'phir-aur-kya-chahiye.m4a',
    artworkFilename: 'phir-aur-kya-chahiye.png',
    expectedDurationSec: 191.9,
    dedicatedNote: 'With you beside me, what else could I ever ask life for?',
    accentColor: '#FF70A6',
  },
] as const;

export const TRACK_ORDER: readonly TrackId[] = SOUNDTRACK_TRACKS.map((track) => track.id);

const TRACK_MAP: Record<TrackId, SoundtrackTrackMetadata> = SOUNDTRACK_TRACKS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<TrackId, SoundtrackTrackMetadata>,
);

const SECTION_RECOMMENDED_TRACK: Record<SoundtrackSectionId, TrackId> = {
  home: 'sab-tere',
  home_extra: 'tum-se-hi',
  gallery: 'hawayein',
  letters: 'apna-bana-le',
  shayari: 'o-maahi',
  slideshow: 'raatan-lambiyan',
  ending: 'phir-aur-kya-chahiye',
};

export function isTrackId(value: unknown): value is TrackId {
  return typeof value === 'string' && value in TRACK_MAP;
}

export function getTrackById(id: TrackId): SoundtrackTrackMetadata {
  return TRACK_MAP[id] ?? TRACK_MAP['sab-tere'];
}

export function getRecommendedTrackIdForSection(section: SoundtrackSectionId): TrackId {
  // Home section always preserves Sab Tere as the primary song.
  return SECTION_RECOMMENDED_TRACK[section] ?? 'sab-tere';
}

export function getRecommendedTrackForSection(section: SoundtrackSectionId): SoundtrackTrackMetadata {
  return getTrackById(getRecommendedTrackIdForSection(section));
}

export function getHomeRecommendationTracks(): {
  existing: SoundtrackTrackMetadata;
  additional: SoundtrackTrackMetadata;
} {
  return {
    existing: getTrackById('sab-tere'),
    additional: getTrackById('tum-se-hi'),
  };
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function clampSeekPosition(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  if (!Number.isFinite(duration) || duration <= 0) return seconds;
  return Math.min(Math.max(0, seconds), Math.max(0, duration - 0.1));
}

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 1;
  return Math.min(1, Math.max(0, Math.round(volume * 100) / 100));
}

export function nextRepeatMode(current: RepeatMode): RepeatMode {
  if (current === 'off') return 'all';
  if (current === 'all') return 'one';
  return 'off';
}

export interface NextTrackResolutionInput {
  currentTrackId: TrackId;
  queueIds?: readonly TrackId[];
  shuffle: boolean;
  repeatMode: RepeatMode;
  direction: 'next' | 'previous';
  autoAdvance?: boolean;
  randomFn?: () => number;
}

export function resolveAdjacentTrackId({
  currentTrackId,
  queueIds = TRACK_ORDER,
  shuffle,
  repeatMode,
  direction,
  autoAdvance = false,
  randomFn = Math.random,
}: NextTrackResolutionInput): { nextTrackId: TrackId; shouldPlay: boolean } {
  const safeQueue = queueIds.length > 0 ? queueIds : TRACK_ORDER;
  const currentIdx = Math.max(0, safeQueue.indexOf(currentTrackId));

  if (autoAdvance && repeatMode === 'one') {
    return { nextTrackId: currentTrackId, shouldPlay: true };
  }

  if (shuffle && safeQueue.length > 1) {
    const candidates = safeQueue.filter((id) => id !== currentTrackId);
    const rawRoll = randomFn();
    const boundedRoll = Number.isFinite(rawRoll) ? Math.min(0.999999, Math.max(0, rawRoll)) : 0;
    const picked = candidates[Math.floor(boundedRoll * candidates.length)] ?? safeQueue[0];
    return { nextTrackId: picked, shouldPlay: true };
  }

  if (direction === 'previous') {
    const prevIdx = currentIdx === 0 ? safeQueue.length - 1 : currentIdx - 1;
    return { nextTrackId: safeQueue[prevIdx], shouldPlay: true };
  }

  const isAtEnd = currentIdx >= safeQueue.length - 1;
  if (autoAdvance && repeatMode === 'off' && isAtEnd) {
    return { nextTrackId: safeQueue[currentIdx], shouldPlay: false };
  }

  const nextIdx = (currentIdx + 1) % safeQueue.length;
  return { nextTrackId: safeQueue[nextIdx], shouldPlay: true };
}

export interface SectionChangeDecision {
  recommendedTrackId: TrackId;
  shouldInterruptPlayback: false;
  shouldUpdateIdleSelection: boolean;
}

/**
 * Pure policy rule for Section 5:
 * Changing sections updates the recommended track context, never forces autoplay,
 * and never interrupts an already playing or paused explicit track choice.
 */
export function evaluateSectionChange({
  section,
  hasActivePlayback,
  userExplicitlySelectedTrack,
}: {
  section: SoundtrackSectionId;
  hasActivePlayback: boolean;
  userExplicitlySelectedTrack: boolean;
}): SectionChangeDecision {
  return {
    recommendedTrackId: getRecommendedTrackIdForSection(section),
    shouldInterruptPlayback: false,
    shouldUpdateIdleSelection: !hasActivePlayback && !userExplicitlySelectedTrack,
  };
}
