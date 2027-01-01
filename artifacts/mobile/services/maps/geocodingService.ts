/**
 * Verified Geocoding & Reverse Geocoding via OpenStreetMap Nominatim.
 *
 * Rules:
 * - Never invents road, building, or place names when provider data is unavailable.
 * - Attaches explicit source & offline/unavailable handling.
 * - Never records or sends location automatically in the background.
 */

export interface GeocodedPlaceResult {
  placeId: string;
  displayName: string;
  shortLabel: string;
  roadOrFeature: string | null;
  cityOrTown: string | null;
  stateOrCountry: string | null;
  latitude: number;
  longitude: number;
  category: string;
  source: 'OpenStreetMap Nominatim';
}

export interface ReverseGeocodeOutcome {
  status: 'ok' | 'unavailable' | 'offline';
  shortLabel: string;
  fullDisplayName: string | null;
  source: 'OpenStreetMap Nominatim' | 'Coordinates Only';
}

const NOMINATIM_HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'AryasBirthdaySurpriseApp/1.0 (private two-person memory map)',
};

export function parseNominatimSearchPayload(raw: unknown): GeocodedPlaceResult[] {
  if (!Array.isArray(raw)) return [];
  const results: GeocodedPlaceResult[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const lat = Number(rec.lat);
    const lng = Number(rec.lon);
    const displayName = typeof rec.display_name === 'string' ? rec.display_name.trim() : '';
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !displayName) continue;

    const addr = (rec.address && typeof rec.address === 'object' ? rec.address : {}) as Record<string, unknown>;
    const roadOrFeature =
      (typeof rec.name === 'string' && rec.name.trim()) ||
      (typeof addr.road === 'string' && addr.road.trim()) ||
      (typeof addr.neighbourhood === 'string' && addr.neighbourhood.trim()) ||
      null;
    const cityOrTown =
      (typeof addr.city === 'string' && addr.city.trim()) ||
      (typeof addr.town === 'string' && addr.town.trim()) ||
      (typeof addr.village === 'string' && addr.village.trim()) ||
      (typeof addr.state_district === 'string' && addr.state_district.trim()) ||
      null;
    const stateOrCountry =
      [addr.state, addr.country].filter((v) => typeof v === 'string' && v.trim()).join(', ') || null;

    const parts = displayName.split(',').map((s) => s.trim()).filter(Boolean);
    const shortLabel = roadOrFeature && cityOrTown
      ? `${roadOrFeature}, ${cityOrTown}`
      : parts.slice(0, 2).join(', ') || displayName;

    results.push({
      placeId: String(rec.place_id ?? `${lat}:${lng}`),
      displayName,
      shortLabel,
      roadOrFeature,
      cityOrTown,
      stateOrCountry,
      latitude: lat,
      longitude: lng,
      category: typeof rec.type === 'string' ? rec.type : 'place',
      source: 'OpenStreetMap Nominatim',
    });
  }
  return results;
}

export function parseNominatimReversePayload(raw: unknown): ReverseGeocodeOutcome {
  if (!raw || typeof raw !== 'object') {
    return {
      status: 'unavailable',
      shortLabel: 'Selected Map Coordinates',
      fullDisplayName: null,
      source: 'Coordinates Only',
    };
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec.error === 'string' || typeof rec.display_name !== 'string' || !rec.display_name.trim()) {
    return {
      status: 'unavailable',
      shortLabel: 'Selected Map Coordinates',
      fullDisplayName: null,
      source: 'Coordinates Only',
    };
  }
  const addr = (rec.address && typeof rec.address === 'object' ? rec.address : {}) as Record<string, unknown>;
  const primary =
    (typeof rec.name === 'string' && rec.name.trim()) ||
    (typeof addr.road === 'string' && addr.road.trim()) ||
    (typeof addr.suburb === 'string' && addr.suburb.trim()) ||
    (typeof addr.neighbourhood === 'string' && addr.neighbourhood.trim()) ||
    null;
  const locality =
    (typeof addr.city === 'string' && addr.city.trim()) ||
    (typeof addr.town === 'string' && addr.town.trim()) ||
    (typeof addr.village === 'string' && addr.village.trim()) ||
    (typeof addr.state === 'string' && addr.state.trim()) ||
    null;
  const fallbackParts = rec.display_name.split(',').map((s) => s.trim()).filter(Boolean);
  const shortLabel =
    primary && locality && primary !== locality
      ? `${primary}, ${locality}`
      : primary || locality || fallbackParts.slice(0, 2).join(', ') || rec.display_name.trim();

  return {
    status: 'ok',
    shortLabel,
    fullDisplayName: rec.display_name.trim(),
    source: 'OpenStreetMap Nominatim',
  };
}

export async function searchVerifiedPlaces(
  query: string,
  countryCodes?: string,
): Promise<{ status: 'ok' | 'empty' | 'offline'; results: GeocodedPlaceResult[] }> {
  const q = query.trim();
  if (q.length < 2) return { status: 'empty', results: [] };
  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '6',
    'accept-language': 'en',
  });
  if (countryCodes) params.set('countrycodes', countryCodes);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: NOMINATIM_HEADERS,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { status: 'offline', results: [] };
    const data = (await res.json()) as unknown;
    const parsed = parseNominatimSearchPayload(data);
    return { status: parsed.length > 0 ? 'ok' : 'empty', results: parsed };
  } catch {
    return { status: 'offline', results: [] };
  }
}

export async function reverseGeocodeCoordinate(
  latitude: number,
  longitude: number,
): Promise<ReverseGeocodeOutcome> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return {
      status: 'unavailable',
      shortLabel: 'Selected Map Coordinates',
      fullDisplayName: null,
      source: 'Coordinates Only',
    };
  }
  const params = new URLSearchParams({
    lat: latitude.toFixed(6),
    lon: longitude.toFixed(6),
    format: 'jsonv2',
    addressdetails: '1',
    zoom: '17',
    'accept-language': 'en',
  });
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
      headers: NOMINATIM_HEADERS,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return {
        status: 'offline',
        shortLabel: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
        fullDisplayName: null,
        source: 'Coordinates Only',
      };
    }
    const json = (await res.json()) as unknown;
    return parseNominatimReversePayload(json);
  } catch {
    return {
      status: 'offline',
      shortLabel: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
      fullDisplayName: null,
      source: 'Coordinates Only',
    };
  }
}
