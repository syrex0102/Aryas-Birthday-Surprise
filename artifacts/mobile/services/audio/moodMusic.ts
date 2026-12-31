/**
 * Mood-Based Music discovery grounded strictly in real bundled SOUNDTRACK_TRACKS
 * metadata plus user-curated tags. Feeds the single existing MusicPlayerContext queue.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SOUNDTRACK_TRACKS, type TrackId } from './soundtrackCatalog.ts';

export type MoodCategoryId = 'all' | 'late_night' | 'heartbeats' | 'sunset_drive' | 'poetic';

export interface MoodCategoryDef {
  id: MoodCategoryId;
  label: string;
  subtitle: string;
  accent: string;
  trackIds: readonly TrackId[];
}

export const MOOD_CATEGORIES: readonly MoodCategoryDef[] = [
  {
    id: 'late_night',
    label: 'Late Night',
    subtitle: 'Soft whispers after midnight',
    accent: '#C084FC',
    trackIds: ['romantic_mashup', 'raatan-lambiyan', 'teri_aahatein', 'alfaaz', 'reflections', 'soch_na_sake', 'sweater_weather', 'those_eyes_sped_up', 'dandelions'],
  },
  {
    id: 'heartbeats',
    label: 'Heartbeats',
    subtitle: 'Our signature love themes',
    accent: '#FF4B9E',
    trackIds: ['sab-tere', 'aakhri_saans_ho', 'heeriye', 'apna-bana-le', 'jvke_her', 'perfect', 'those_eyes_sped_up', 'dandelions'],
  },
  {
    id: 'sunset_drive',
    label: 'Golden Hour',
    subtitle: 'Warm dusk & long roads',
    accent: '#F59E0B',
    trackIds: ['tum-se-hi', 'hawayein', 'duniya_bhula_de', 'tenu_sang_rakhna'],
  },
  {
    id: 'poetic',
    label: 'Shayari Mood',
    subtitle: 'Deep verses & promises',
    accent: '#38BDF8',
    trackIds: ['o-maahi', 'tera_ban_jaunga', 'phir-aur-kya-chahiye', 'alfaaz', 'khat', 'soch_na_sake'],
  },
] as const;

export const CUSTOM_MOOD_STORAGE_KEY = 'arya_custom_mood_tags_v1';

export type CustomMoodTagMap = Partial<Record<TrackId, MoodCategoryId[]>>;

export function getTracksForMood(
  moodId: MoodCategoryId,
  customTags: CustomMoodTagMap = {},
  availableTrackIds?: ReadonlySet<TrackId>,
) {
  if (moodId === 'all') {
    return availableTrackIds
      ? SOUNDTRACK_TRACKS.filter((t) => availableTrackIds.has(t.id))
      : [...SOUNDTRACK_TRACKS];
  }
  const cat = MOOD_CATEGORIES.find((m) => m.id === moodId);
  const presetSet = new Set<TrackId>(cat?.trackIds ?? []);
  return SOUNDTRACK_TRACKS.filter((t) => {
    const taggedByUser = (customTags[t.id] ?? []).includes(moodId);
    const inMood = presetSet.has(t.id) || taggedByUser;
    if (!inMood) return false;
    return availableTrackIds ? availableTrackIds.has(t.id) : true;
  });
}

export async function loadCustomMoodTags(): Promise<CustomMoodTagMap> {
  try {
    const raw = await AsyncStorage.getItem(CUSTOM_MOOD_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: CustomMoodTagMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v)) {
        out[k as TrackId] = v.filter((x): x is MoodCategoryId => typeof x === 'string');
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function saveCustomMoodTags(tags: CustomMoodTagMap): Promise<void> {
  await AsyncStorage.setItem(CUSTOM_MOOD_STORAGE_KEY, JSON.stringify(tags)).catch(() => undefined);
}
