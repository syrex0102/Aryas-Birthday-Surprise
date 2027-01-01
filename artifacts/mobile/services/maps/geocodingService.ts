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
  source: 'Google Maps Platform' | 'OpenStreetMap Nominatim';
}

export interface ReverseGeocodeOutcome {
  status: 'ok' | 'unavailable' | 'offline';
  shortLabel: string;
  fullDisplayName: string | null;
  source: 'Google Maps Platform' | 'OpenStreetMap Nominatim' | 'Coordinates Only';
}

export interface GoogleGeocodingOptions {
  googleMapsApiKey?: string;
  packageName?: string;
  certSha1?: string | null;
}

export function parseGoogleGeocodeSearchPayload(raw: unknown): GeocodedPlaceResult[] {
  if (!raw || typeof raw !== 'object') return [];
  const rec = raw as { status?: unknown; results?: unknown };
  if (rec.status !== 'OK' || !Array.isArray(rec.results)) return [];
  const out: GeocodedPlaceResult[] = [];
  for (const item of rec.results) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const geom = entry.geometry as { location?: { lat?: unknown; lng?: unknown } } | undefined;
    const lat = Number(geom?.location?.lat);
    const lng = Number(geom?.location?.lng);
    const formattedAddress =
      typeof entry.formatted_address === 'string' ? entry.formatted_address.trim() : '';
    const placeName = typeof entry.name === 'string' ? entry.name.trim() : '';
    const displayName =
      placeName && formattedAddress && !formattedAddress.startsWith(placeName)
        ? `${placeName}, ${formattedAddress}`
        : formattedAddress || placeName;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !displayName) continue;

    const parts = displayName.split(',').map((s) => s.trim()).filter(Boolean);
    const shortLabel = placeName || parts.slice(0, 2).join(', ') || displayName;
    const types = Array.isArray(entry.types) ? entry.types : [];

    out.push({
      placeId: typeof entry.place_id === 'string' ? entry.place_id : `${lat}:${lng}`,
      displayName,
      shortLabel,
      roadOrFeature: parts[0] || null,
      cityOrTown: parts[1] || null,
      stateOrCountry: parts.slice(-2).join(', ') || null,
      latitude: lat,
      longitude: lng,
      category: typeof types[0] === 'string' ? types[0] : 'place',
      source: 'Google Maps Platform',
    });
  }
  return out;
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

export interface SelectedMapFeatureSummary {
  kind: 'building' | 'poi' | 'road' | 'coordinate';
  title: string | null;
  categoryLabel: string;
  heightMeters: number | null;
  heightEstimated: boolean;
  latitude: number;
  longitude: number;
  highlightFeatureCollection: GeoJSON.FeatureCollection | null;
}

/**
 * Inspects rendered MapLibre features from a map tap (`queryRenderedFeatures`).
 * Extracts ONLY real vector tile properties (`name:en`, `name`, `class`, `render_height`)
 * and never invents a missing building or street name.
 */
export function extractSelectedFeatureInfo(
  features: unknown[],
  latitude: number,
  longitude: number,
): SelectedMapFeatureSummary | null {
  if (!Array.isArray(features) || features.length === 0) return null;

  const pickName = (props: Record<string, unknown>): string | null => {
    for (const k of ['name:en', 'name_en', 'name:latin', 'name']) {
      const v = props[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return null;
  };

  for (const raw of features) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as Record<string, unknown>;
    const props = (f.properties && typeof f.properties === 'object'
      ? f.properties
      : {}) as Record<string, unknown>;
    const geom = f.geometry as { type?: string; coordinates?: unknown } | undefined;
    const layerId =
      typeof (f.layer as { id?: unknown } | undefined)?.id === 'string'
        ? ((f.layer as { id: string }).id)
        : '';
    const sourceLayer =
      typeof f['source-layer'] === 'string' ? (f['source-layer'] as string) : '';

    const isBuilding =
      sourceLayer === 'building' ||
      layerId.includes('building') ||
      typeof props.render_height === 'number' ||
      geom?.type === 'Polygon' ||
      geom?.type === 'MultiPolygon';

    if (isBuilding) {
      const rawH = props.render_height;
      const heightMeters =
        typeof rawH === 'number' && Number.isFinite(rawH) && rawH > 0 ? Math.round(rawH) : null;
      const highlightFeatureCollection: GeoJSON.FeatureCollection | null =
        geom && (geom.type === 'Polygon' || geom.type === 'MultiPolygon')
          ? {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: geom as GeoJSON.Geometry,
                },
              ],
            }
          : null;
      return {
        kind: 'building',
        title: pickName(props),
        categoryLabel: heightMeters != null ? `3D Building · ${heightMeters}m` : 'Building Footprint',
        heightMeters,
        heightEstimated: heightMeters === null,
        latitude,
        longitude,
        highlightFeatureCollection,
      };
    }

    const title = pickName(props);
    if (title) {
      const cls =
        (typeof props.subclass === 'string' && props.subclass) ||
        (typeof props.class === 'string' && props.class) ||
        'Place';
      const isRoad =
        sourceLayer === 'transportation_name' ||
        sourceLayer === 'transportation' ||
        layerId.includes('highway');
      return {
        kind: isRoad ? 'road' : 'poi',
        title,
        categoryLabel: isRoad ? `Road (${cls})` : `Landmark (${cls})`,
        heightMeters: null,
        heightEstimated: false,
        latitude,
        longitude,
        highlightFeatureCollection: null,
      };
    }
  }

  return null;
}

export async function searchVerifiedPlaces(
  query: string,
  countryCodes?: string,
  externalSignal?: AbortSignal,
  googleOpts?: GoogleGeocodingOptions,
): Promise<{ status: 'ok' | 'empty' | 'offline' | 'aborted'; results: GeocodedPlaceResult[] }> {
  const q = query.trim();
  if (q.length < 2) return { status: 'empty', results: [] };

  const googleKey = googleOpts?.googleMapsApiKey?.trim() || '';
  if (googleKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        return { status: 'aborted', results: [] };
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (googleOpts?.packageName) headers['X-Android-Package'] = googleOpts.packageName;
      if (googleOpts?.certSha1) headers['X-Android-Cert'] = googleOpts.certSha1;

      const gp = new URLSearchParams({
        query: q,
        key: googleKey,
        language: 'en',
      });
      if (countryCodes === 'in') gp.set('region', 'in');

      const res = await fetch(
        `https://maps.googleapis.com/maps/api/place/textsearch/json?${gp.toString()}`,
        { headers, signal: controller.signal },
      );
      clearTimeout(timer);
      if (res.ok) {
        const gJson = (await res.json()) as { status?: string };
        if (gJson?.status === 'OK') {
          const parsed = parseGoogleGeocodeSearchPayload(gJson);
          if (parsed.length > 0) return { status: 'ok', results: parsed };
        } else if (gJson?.status === 'ZERO_RESULTS') {
          return { status: 'empty', results: [] };
        }
      }
    } catch {
      clearTimeout(timer);
      if (externalSignal?.aborted) return { status: 'aborted', results: [] };
    } finally {
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '6',
    'accept-language': 'en',
  });
  if (countryCodes) params.set('countrycodes', countryCodes);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      return { status: 'aborted', results: [] };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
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
    clearTimeout(timer);
    if (externalSignal?.aborted) return { status: 'aborted', results: [] };
    return { status: 'offline', results: [] };
  } finally {
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function reverseGeocodeCoordinate(
  latitude: number,
  longitude: number,
  googleOpts?: GoogleGeocodingOptions,
): Promise<ReverseGeocodeOutcome> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return {
      status: 'unavailable',
      shortLabel: 'Selected Map Coordinates',
      fullDisplayName: null,
      source: 'Coordinates Only',
    };
  }

  const googleKey = googleOpts?.googleMapsApiKey?.trim() || '';
  if (googleKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (googleOpts?.packageName) headers['X-Android-Package'] = googleOpts.packageName;
      if (googleOpts?.certSha1) headers['X-Android-Cert'] = googleOpts.certSha1;

      const gp = new URLSearchParams({
        latlng: `${latitude.toFixed(6)},${longitude.toFixed(6)}`,
        key: googleKey,
        language: 'en',
      });
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?${gp.toString()}`,
        { headers, signal: controller.signal },
      );
      clearTimeout(timer);
      if (res.ok) {
        const gJson = (await res.json()) as {
          status?: string;
          results?: Array<{ formatted_address?: string }>;
        };
        const firstAddr = gJson?.results?.[0]?.formatted_address?.trim();
        if (gJson?.status === 'OK' && firstAddr) {
          const parts = firstAddr.split(',').map((s) => s.trim()).filter(Boolean);
          return {
            status: 'ok',
            shortLabel: parts.slice(0, 2).join(', ') || firstAddr,
            fullDisplayName: firstAddr,
            source: 'Google Maps Platform',
          };
        }
      }
    } catch {
      clearTimeout(timer);
    }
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
