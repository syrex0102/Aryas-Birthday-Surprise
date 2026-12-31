export type SoundtrackSectionId =
  | 'home'
  | 'home_extra'
  | 'gallery'
  | 'letters'
  | 'shayari'
  | 'slideshow'
  | 'ending'
  | 'liked'
  | 'bookmarks'
  | 'special';

export type TrackId =
  | 'sab-tere'
  | 'tum-se-hi'
  | 'hawayein'
  | 'apna-bana-le'
  | 'o-maahi'
  | 'raatan-lambiyan'
  | 'phir-aur-kya-chahiye'
  | 'heeriye'
  | 'tera_ban_jaunga'
  | 'aakhri_saans_ho'
  | 'alfaaz'
  | 'romantic_mashup'
  | 'duniya_bhula_de'
  | 'teri_aahatein'
  | 'jvke_her'
  | 'reflections'
  | 'khat'
  | 'perfect'
  | 'soch_na_sake'
  | 'tenu_sang_rakhna'
  | 'sweater_weather'
  | 'those_eyes_sped_up'
  | 'dandelions';

export type TrackCollectionId = 'soundtrack' | 'special' | 'library';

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
  readonly collection: TrackCollectionId;
  readonly section: SoundtrackSectionId;
  readonly sectionLabel: string;
  readonly title: string;
  readonly artist: string;
  readonly album: string;
  readonly bundledAudioFilename: string;
  readonly artworkFilename: string;
  readonly expectedDurationSec: number;
  readonly dedicatedNote: string;
  readonly subtitleQuote?: string;
  readonly accentColor: string;
  readonly isOriginalHomeSong?: boolean;
  readonly isFeaturedSpecial?: boolean;
}

export const SOUNDTRACK_TRACKS: readonly SoundtrackTrackMetadata[] = [
  {
    id: 'sab-tere',
    order: 1,
    collection: 'soundtrack',
    section: 'home',
    sectionLabel: 'Birthday Home',
    title: 'Sab Tere',
    artist: 'Armaan Malik & Shraddha Kapoor · Amaal Mallik',
    album: 'Baaghi',
    bundledAudioFilename: 'music.m4a',
    artworkFilename: 'sab-tere.png',
    expectedDurationSec: 145.9,
    dedicatedNote: 'Our home song, always close to my heart ♡',
    accentColor: '#FF1493',
    isOriginalHomeSong: true,
  },
  {
    id: 'tum-se-hi',
    order: 2,
    collection: 'soundtrack',
    section: 'home_extra',
    sectionLabel: 'Birthday Home',
    title: 'Tum Se Hi',
    artist: 'Mohit Chauhan · Pritam',
    album: 'Jab We Met',
    bundledAudioFilename: 'tum-se-hi.m4a',
    artworkFilename: 'tum-se-hi.png',
    expectedDurationSec: 323.6,
    dedicatedNote: 'Every morning and evening feels better with you.',
    accentColor: '#FF5AA5',
  },
  {
    id: 'hawayein',
    order: 3,
    collection: 'soundtrack',
    section: 'gallery',
    sectionLabel: 'Photo Gallery',
    title: 'Hawayein',
    artist: 'Arijit Singh · Pritam',
    album: 'Jab Harry Met Sejal',
    bundledAudioFilename: 'hawayein.m4a',
    artworkFilename: 'hawayein.png',
    expectedDurationSec: 291.1,
    dedicatedNote: 'Every smile and every memory saved right here.',
    accentColor: '#C878FF',
  },
  {
    id: 'apna-bana-le',
    order: 4,
    collection: 'soundtrack',
    section: 'letters',
    sectionLabel: 'Love Letters',
    title: 'Apna Bana Le',
    artist: 'Arijit Singh · Sachin-Jigar',
    album: 'Bhediya',
    bundledAudioFilename: 'apna-bana-le.m4a',
    artworkFilename: 'apna-bana-le.png',
    expectedDurationSec: 204.5,
    dedicatedNote: 'Behind every word I wrote for you.',
    accentColor: '#FF4081',
  },
  {
    id: 'o-maahi',
    order: 5,
    collection: 'soundtrack',
    section: 'shayari',
    sectionLabel: 'Shayari',
    title: 'O Maahi',
    artist: 'Arijit Singh · Pritam',
    album: 'Dunki',
    bundledAudioFilename: 'o-maahi.m4a',
    artworkFilename: 'o-maahi.png',
    expectedDurationSec: 233.5,
    dedicatedNote: 'Every shayari line feels just like us.',
    accentColor: '#E066FF',
  },
  {
    id: 'raatan-lambiyan',
    order: 6,
    collection: 'soundtrack',
    section: 'slideshow',
    sectionLabel: 'Memories Slideshow',
    title: 'Raatan Lambiyan',
    artist: 'Jubin Nautiyal, Asees Kaur · Tanishk Bagchi',
    album: 'Shershaah',
    bundledAudioFilename: 'raatan-lambiyan.m4a',
    artworkFilename: 'raatan-lambiyan.png',
    expectedDurationSec: 233.7,
    dedicatedNote: 'Late nights and favorite memories together.',
    accentColor: '#A87BFF',
  },
  {
    id: 'phir-aur-kya-chahiye',
    order: 7,
    collection: 'soundtrack',
    section: 'ending',
    sectionLabel: 'Birthday Ending',
    title: 'Phir Aur Kya Chahiye',
    artist: 'Arijit Singh · Sachin-Jigar',
    album: 'Zara Hatke Zara Bachke',
    bundledAudioFilename: 'phir-aur-kya-chahiye.m4a',
    artworkFilename: 'phir-aur-kya-chahiye.png',
    expectedDurationSec: 191.9,
    dedicatedNote: 'With you beside me, I have everything.',
    accentColor: '#FF70A6',
  },
  {
    id: 'heeriye',
    order: 8,
    collection: 'special',
    section: 'liked',
    sectionLabel: 'Liked',
    title: 'Heeriye',
    artist: 'Jasleen Royal & Arijit Singh',
    album: 'Heeriye (Single)',
    bundledAudioFilename: 'heeriye.m4a',
    artworkFilename: 'heeriye.png',
    expectedDurationSec: 199.06,
    dedicatedNote: 'Every little thing I love reminds me of you ♡',
    accentColor: '#FF85B8',
  },
  {
    id: 'tera_ban_jaunga',
    order: 9,
    collection: 'special',
    section: 'bookmarks',
    sectionLabel: 'Bookmarks',
    title: 'Tera Ban Jaunga',
    artist: 'Akhil Sachdeva & Tulsi Kumar',
    album: 'Kabir Singh',
    bundledAudioFilename: 'tera_ban_jaunga.m4a',
    artworkFilename: 'tera-ban-jaunga.png',
    expectedDurationSec: 236.59,
    dedicatedNote: 'Every promise kept safe with you.',
    accentColor: '#F3B27A',
  },
  {
    id: 'aakhri_saans_ho',
    order: 10,
    collection: 'special',
    section: 'special',
    sectionLabel: 'Special Song',
    title: 'Aakhri Saans Ho',
    artist: 'Iqlipse Nova & Aditya A',
    album: 'Aakhri Saans (Single)',
    bundledAudioFilename: 'aakhri_saans_ho.m4a',
    artworkFilename: 'aakhri-saans-ho.png',
    expectedDurationSec: 200.71,
    dedicatedNote: 'Even my last breath would whisper your name. ♡',
    subtitleQuote: 'Even my last breath would whisper your name. ♡',
    accentColor: '#E84A7F',
    isFeaturedSpecial: true,
  },
  {
    id: 'alfaaz',
    order: 11,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Alfaaz',
    artist: 'Hamza Malik & Zain Zohaib',
    album: 'Alfaaz (Single)',
    bundledAudioFilename: 'alfaaz.m4a',
    artworkFilename: 'alfaaz.png',
    expectedDurationSec: 184.48,
    dedicatedNote: 'Every unspoken word held gently in this melody. ♡',
    accentColor: '#F472B6',
  },
  {
    id: 'romantic_mashup',
    order: 12,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Ik Vaari Aa',
    artist: 'Jo Tum Ho To · Nadaan Parinde · Ik Vaari Aa',
    album: 'Our Late Night Mix',
    bundledAudioFilename: 'romantic_mashup.m4a',
    artworkFilename: 'romantic-mashup.png',
    expectedDurationSec: 274.0,
    dedicatedNote: 'Every favorite line woven together just for us. ♡',
    accentColor: '#FB7185',
  },
  {
    id: 'duniya_bhula_de',
    order: 13,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Duniya Bhula De',
    artist: 'Baahon Mein · Ajab Si Mashup',
    album: 'Our Late Night Mix',
    bundledAudioFilename: 'duniya_bhula_de.m4a',
    artworkFilename: 'duniya-bhula-de.png',
    expectedDurationSec: 229.0,
    dedicatedNote: 'Hold me close and let the whole world fade away. ♡',
    accentColor: '#F59E0B',
  },
  {
    id: 'teri_aahatein',
    order: 14,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Teri Aahatein',
    artist: 'Kahin To Hogi · Meri Jaan Mashup',
    album: 'Our Late Night Mix',
    bundledAudioFilename: 'teri_aahatein.m4a',
    artworkFilename: 'teri-aahatein.png',
    expectedDurationSec: 322.99,
    dedicatedNote: 'Every quiet heartbeat still calls your name. ♡',
    accentColor: '#C084FC',
  },
  {
    id: 'jvke_her',
    order: 15,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'her (feat. Annika Wells)',
    artist: 'JVKE',
    album: 'JVKE - her (feat. Annika Wells)',
    bundledAudioFilename: 'jvke_her.m4a',
    artworkFilename: 'jvke-her.png',
    expectedDurationSec: 167.63,
    dedicatedNote: 'A warm melody held inside our private library. ♡',
    accentColor: '#6EE7B7',
  },
  {
    id: 'reflections',
    order: 16,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Reflections',
    artist: 'The Neighbourhood',
    album: 'The Neighbourhood - Reflections',
    bundledAudioFilename: 'reflections.m4a',
    artworkFilename: 'reflections.png',
    expectedDurationSec: 245.71,
    dedicatedNote: 'Late-night echo saved in our library. ♡',
    accentColor: '#94A3B8',
  },
  {
    id: 'khat',
    order: 17,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Khat',
    artist: 'Navjot Ahuja',
    album: 'Khat',
    bundledAudioFilename: 'khat.ogg',
    artworkFilename: 'khat.png',
    expectedDurationSec: 296.24,
    dedicatedNote: 'An acoustic letter pressed straight into melody. ♡',
    accentColor: '#60A5FA',
  },
  {
    id: 'perfect',
    order: 18,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Perfect',
    artist: 'Ed Sheeran (TikTok Version)',
    album: 'Perfect by Ed Sheeran (TikTok Version)',
    bundledAudioFilename: 'perfect.m4a',
    artworkFilename: 'perfect.png',
    expectedDurationSec: 270.19,
    dedicatedNote: 'Dancing in the dark, with you between my arms. ♡',
    accentColor: '#F472B6',
  },
  {
    id: 'soch_na_sake',
    order: 19,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Soch Na Sake',
    artist: 'Arijit Singh',
    album: 'Soch Na Sake (Kuch Bhi Nahi Hai Ye Jahaan)',
    bundledAudioFilename: 'soch_na_sake.m4a',
    artworkFilename: 'soch-na-sake.png',
    expectedDurationSec: 281.8,
    dedicatedNote: 'Tu hai to hai isme zindagi. ♡',
    accentColor: '#FB923C',
  },
  {
    id: 'tenu_sang_rakhna',
    order: 20,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Tenu Sang Rakhna',
    artist: 'Achint, Anumita Nadesan & Arijit Singh',
    album: 'Jigra',
    bundledAudioFilename: 'tenu_sang_rakhna.ogg',
    artworkFilename: 'tenu-sang-rakhna.png',
    expectedDurationSec: 249.99,
    dedicatedNote: 'Taara na disse ya chann kho jaave, tenu sang rakhna. ♡',
    accentColor: '#FBBF24',
  },
  {
    id: 'sweater_weather',
    order: 21,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Sweater Weather',
    artist: 'The Neighbourhood',
    album: 'Sweater Weather (Lyrics)',
    bundledAudioFilename: 'sweater_weather.mp3',
    artworkFilename: 'sweater-weather.png',
    expectedDurationSec: 236.21,
    dedicatedNote: 'Hold both your hands in the holes of my sweater. ♡',
    accentColor: '#38BDF8',
  },
  {
    id: 'those_eyes_sped_up',
    order: 22,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Those Eyes (Sped Up)',
    artist: 'New West',
    album: 'Those Eyes',
    bundledAudioFilename: 'those_eyes_sped_up.m4a',
    artworkFilename: 'those-eyes-sped-up.png',
    expectedDurationSec: 167.69,
    dedicatedNote: 'All of the small things that you do remind me why I fell for you. ♡',
    accentColor: '#FB7185',
  },
  {
    id: 'dandelions',
    order: 23,
    collection: 'library',
    section: 'ending',
    sectionLabel: 'Melody Library',
    title: 'Dandelions',
    artist: 'Ruth B.',
    album: 'Dandelions (Single)',
    bundledAudioFilename: 'dandelions.m4a',
    artworkFilename: 'dandelions.png',
    expectedDurationSec: 228.88,
    dedicatedNote: 'Wishing on every dandelion that you will always be mine. ♡',
    accentColor: '#FBBF24',
  },
] as const;

export const TRACK_ORDER: readonly TrackId[] = SOUNDTRACK_TRACKS.map((track) => track.id);

export const OUR_SOUNDTRACK_TRACKS: readonly SoundtrackTrackMetadata[] = SOUNDTRACK_TRACKS.filter(
  (track) => track.collection === 'soundtrack',
);

export const SPECIAL_SONGS_TRACKS: readonly SoundtrackTrackMetadata[] = SOUNDTRACK_TRACKS.filter(
  (track) => track.collection === 'special',
);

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
  liked: 'heeriye',
  bookmarks: 'tera_ban_jaunga',
  special: 'aakhri_saans_ho',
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
  playableTrackIds?: ReadonlySet<TrackId>;
  shuffle: boolean;
  repeatMode: RepeatMode;
  direction: 'next' | 'previous';
  autoAdvance?: boolean;
  randomFn?: () => number;
}

export function resolveAdjacentTrackId({
  currentTrackId,
  queueIds = TRACK_ORDER,
  playableTrackIds,
  shuffle,
  repeatMode,
  direction,
  autoAdvance = false,
  randomFn = Math.random,
}: NextTrackResolutionInput): { nextTrackId: TrackId; shouldPlay: boolean } {
  const baseQueue = queueIds.length > 0 ? queueIds : TRACK_ORDER;
  // Filter to currently playable tracks while preserving currentTrackId as anchor if missing
  const safeQueue =
    playableTrackIds && playableTrackIds.size > 0
      ? baseQueue.filter((id) => playableTrackIds.has(id) || id === currentTrackId)
      : baseQueue;
  const currentIdx = Math.max(0, safeQueue.indexOf(currentTrackId));

  if (autoAdvance && repeatMode === 'one') {
    const canReplayCurrent = !playableTrackIds || playableTrackIds.size === 0 || playableTrackIds.has(currentTrackId);
    return { nextTrackId: currentTrackId, shouldPlay: canReplayCurrent };
  }

  if (shuffle && safeQueue.length > 1) {
    const candidates = safeQueue.filter(
      (id) => id !== currentTrackId && (!playableTrackIds || playableTrackIds.size === 0 || playableTrackIds.has(id)),
    );
    if (candidates.length > 0) {
      const rawRoll = randomFn();
      const boundedRoll = Number.isFinite(rawRoll) ? Math.min(0.999999, Math.max(0, rawRoll)) : 0;
      const picked = candidates[Math.floor(boundedRoll * candidates.length)] ?? safeQueue[0];
      return { nextTrackId: picked, shouldPlay: true };
    }
  }

  if (direction === 'previous') {
    const playableOnly = playableTrackIds && playableTrackIds.size > 0
      ? safeQueue.filter((id) => id !== currentTrackId ? playableTrackIds.has(id) : playableTrackIds.has(id))
      : safeQueue;
    const prevQueue = playableOnly.length > 0 ? playableOnly : safeQueue;
    const anchor = prevQueue.indexOf(currentTrackId);
    if (anchor === -1) {
      const fullIdx = safeQueue.indexOf(currentTrackId);
      const prevCandidate = safeQueue.slice(0, fullIdx).reverse().find((id) => !playableTrackIds || playableTrackIds.has(id));
      return { nextTrackId: prevCandidate ?? prevQueue[prevQueue.length - 1] ?? currentTrackId, shouldPlay: true };
    }
    const prevIdx = anchor === 0 ? prevQueue.length - 1 : anchor - 1;
    return { nextTrackId: prevQueue[prevIdx], shouldPlay: true };
  }

  const isAtEnd = currentIdx >= safeQueue.length - 1;
  if (autoAdvance && repeatMode === 'off' && isAtEnd) {
    return { nextTrackId: safeQueue[currentIdx], shouldPlay: false };
  }

  for (let offset = 1; offset <= safeQueue.length; offset += 1) {
    const candidate = safeQueue[(currentIdx + offset) % safeQueue.length];
    if (!playableTrackIds || playableTrackIds.size === 0 || playableTrackIds.has(candidate)) {
      return { nextTrackId: candidate, shouldPlay: true };
    }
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
