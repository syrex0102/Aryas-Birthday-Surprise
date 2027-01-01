/**
 * Keyless, legally compliant street-level photographic exploration powered by
 * Panoramax GeoVisio open STAC imagery (`https://api.panoramax.xyz`).
 *
 * Rules:
 * - Never invents fake Street View imagery or placeholder photographs.
 * - Reports explicit `unavailable` state when Panoramax has no street coverage nearby.
 * - Preserves photographer & license attribution.
 */

export interface StreetLevelPhoto {
  id: string;
  collectionId: string;
  imageUrl: string;
  hdImageUrl: string;
  thumbUrl: string | null;
  latitude: number;
  longitude: number;
  azimuthDeg: number | null;
  capturedAtIso: string | null;
  producer: string | null;
  license: string | null;
  prevItemUrl: string | null;
  nextItemUrl: string | null;
  distanceMeters: number;
  source: 'Panoramax Open Street Imagery';
}

export interface StreetLevelLookupResult {
  status: 'available' | 'unavailable' | 'offline';
  photos: StreetLevelPhoto[];
  selected: StreetLevelPhoto | null;
  message: string;
}

const PANORAMAX_BASE = 'https://api.panoramax.xyz/api';

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildSearchBbox(
  latitude: number,
  longitude: number,
  radiusMeters: number,
): string {
  const latDelta = radiusMeters / 111320;
  const cosLat = Math.max(0.2, Math.cos((latitude * Math.PI) / 180));
  const lngDelta = radiusMeters / (111320 * cosLat);
  const minLng = (longitude - lngDelta).toFixed(6);
  const minLat = (latitude - latDelta).toFixed(6);
  const maxLng = (longitude + lngDelta).toFixed(6);
  const maxLat = (latitude + latDelta).toFixed(6);
  return `${minLng},${minLat},${maxLng},${maxLat}`;
}

export function parsePanoramaxFeature(
  raw: unknown,
  originLat?: number,
  originLng?: number,
): StreetLevelPhoto | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const geom = rec.geometry as Record<string, unknown> | undefined;
  const coords = Array.isArray(geom?.coordinates) ? geom.coordinates : null;
  if (!coords || coords.length < 2) return null;

  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const assets = (rec.assets && typeof rec.assets === 'object' ? rec.assets : {}) as Record<
    string,
    { href?: unknown } | undefined
  >;
  const sdHref = typeof assets.sd?.href === 'string' ? assets.sd.href.trim() : '';
  const hdHref = typeof assets.hd?.href === 'string' ? assets.hd.href.trim() : '';
  const thumbHref = typeof assets.thumb?.href === 'string' ? assets.thumb.href.trim() : null;
  const imageUrl = sdHref || hdHref;
  if (!imageUrl || !imageUrl.startsWith('https://')) return null;

  const props = (rec.properties && typeof rec.properties === 'object'
    ? rec.properties
    : {}) as Record<string, unknown>;
  const rawAzimuth = props['view:azimuth'];
  const azimuthDeg =
    typeof rawAzimuth === 'number' && Number.isFinite(rawAzimuth)
      ? ((rawAzimuth % 360) + 360) % 360
      : null;

  const capturedAtIso = typeof props.datetime === 'string' ? props.datetime : null;
  const producer =
    typeof props['geovisio:producer'] === 'string' && props['geovisio:producer'].trim()
      ? props['geovisio:producer'].trim()
      : null;
  const license =
    typeof props.license === 'string' && props.license.trim() ? props.license.trim() : null;

  const links = Array.isArray(rec.links) ? rec.links : [];
  let prevItemUrl: string | null = null;
  let nextItemUrl: string | null = null;
  for (const link of links) {
    if (!link || typeof link !== 'object') continue;
    const l = link as Record<string, unknown>;
    if (l.rel === 'prev' && typeof l.href === 'string' && l.href.startsWith('https://')) {
      prevItemUrl = l.href;
    } else if (l.rel === 'next' && typeof l.href === 'string' && l.href.startsWith('https://')) {
      nextItemUrl = l.href;
    }
  }

  const distanceMeters =
    typeof originLat === 'number' && typeof originLng === 'number'
      ? Math.round(haversineMeters(originLat, originLng, lat, lng))
      : 0;

  return {
    id: typeof rec.id === 'string' ? rec.id : `${lat}:${lng}`,
    collectionId: typeof rec.collection === 'string' ? rec.collection : '',
    imageUrl,
    hdImageUrl: hdHref || imageUrl,
    thumbUrl: thumbHref,
    latitude: lat,
    longitude: lng,
    azimuthDeg,
    capturedAtIso,
    producer,
    license,
    prevItemUrl,
    nextItemUrl,
    distanceMeters,
    source: 'Panoramax Open Street Imagery',
  };
}

export function parsePanoramaxSearchPayload(
  raw: unknown,
  originLat: number,
  originLng: number,
): StreetLevelPhoto[] {
  if (!raw || typeof raw !== 'object') return [];
  const features = (raw as Record<string, unknown>).features;
  if (!Array.isArray(features)) return [];

  const list: StreetLevelPhoto[] = [];
  for (const f of features) {
    const parsed = parsePanoramaxFeature(f, originLat, originLng);
    if (parsed) list.push(parsed);
  }
  return list.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

async function queryPanoramaxRadius(
  latitude: number,
  longitude: number,
  radiusMeters: number,
): Promise<{ ok: boolean; photos: StreetLevelPhoto[] }> {
  const bbox = buildSearchBbox(latitude, longitude, radiusMeters);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await fetch(
      `${PANORAMAX_BASE}/search?bbox=${encodeURIComponent(bbox)}&limit=12`,
      {
        headers: { Accept: 'application/geo+json, application/json' },
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!res.ok) return { ok: false, photos: [] };
    const data = (await res.json()) as unknown;
    return { ok: true, photos: parsePanoramaxSearchPayload(data, latitude, longitude) };
  } catch {
    clearTimeout(timer);
    return { ok: false, photos: [] };
  }
}

export async function fetchNearbyStreetLevelImagery(
  latitude: number,
  longitude: number,
): Promise<StreetLevelLookupResult> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return {
      status: 'unavailable',
      photos: [],
      selected: null,
      message: 'Valid map coordinates are required for street-level lookup.',
    };
  }

  const near = await queryPanoramaxRadius(latitude, longitude, 250);
  if (!near.ok) {
    return {
      status: 'offline',
      photos: [],
      selected: null,
      message: 'Street-level photo lookup is unreachable right now (check connection).',
    };
  }
  if (near.photos.length > 0) {
    return {
      status: 'available',
      photos: near.photos,
      selected: near.photos[0],
      message: `${near.photos.length} open street-level photo(s) found nearby.`,
    };
  }

  const wider = await queryPanoramaxRadius(latitude, longitude, 900);
  if (!wider.ok) {
    return {
      status: 'offline',
      photos: [],
      selected: null,
      message: 'Street-level photo lookup is unreachable right now.',
    };
  }
  if (wider.photos.length > 0) {
    return {
      status: 'available',
      photos: wider.photos,
      selected: wider.photos[0],
      message: `${wider.photos.length} street-level photo(s) found within 900m.`,
    };
  }

  return {
    status: 'unavailable',
    photos: [],
    selected: null,
    message:
      'No open street-level photography is available near this spot yet (Panoramax open catalog coverage is regional).',
  };
}

export async function fetchStreetLevelStep(
  itemUrl: string,
  originLat?: number,
  originLng?: number,
): Promise<StreetLevelPhoto | null> {
  if (!itemUrl || !itemUrl.startsWith('https://')) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(itemUrl, {
      headers: { Accept: 'application/geo+json, application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const raw = (await res.json()) as unknown;
    return parsePanoramaxFeature(raw, originLat, originLng);
  } catch {
    clearTimeout(timer);
    return null;
  }
}
