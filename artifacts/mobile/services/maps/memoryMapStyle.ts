import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';

export const MEMORY_MAP_ATTRIBUTION =
  '© OpenFreeMap · © OpenMapTiles · Data © OpenStreetMap contributors';

export interface MapCameraPreset {
  id: 'india' | 'world';
  label: string;
  center: [number, number];
  zoom: number;
  bounds: [[number, number], [number, number]];
}

export const MEMORY_MAP_PRESETS: Record<'india' | 'world', MapCameraPreset> = {
  india: {
    id: 'india',
    label: 'India View',
    center: [78.9629, 21.5937],
    zoom: 4.2,
    bounds: [
      [68.1, 6.7],
      [97.4, 35.6],
    ],
  },
  world: {
    id: 'world',
    label: 'World View',
    center: [20, 20],
    zoom: 1.4,
    bounds: [
      [-150, -55],
      [160, 72],
    ],
  },
};

export function formatMapScaleLabel(zoom: number, latitudeDeg = 20): {
  scaleText: string;
  detailText: string;
} {
  const safeZoom = Math.max(0, Math.min(20, Number.isFinite(zoom) ? zoom : 4));
  const cosLat = Math.max(0.2, Math.cos((latitudeDeg * Math.PI) / 180));
  const metersPerPixel = (156543.03392 * cosLat) / Math.pow(2, safeZoom);
  const barMeters = metersPerPixel * 90;

  let scaleText: string;
  if (barMeters >= 1000) {
    const km = barMeters / 1000;
    scaleText = km >= 100 ? `~${Math.round(km / 50) * 50} km` : km >= 10 ? `~${Math.round(km)} km` : `~${km.toFixed(1)} km`;
  } else {
    scaleText = `~${Math.max(10, Math.round(barMeters / 10) * 10)} m`;
  }

  let detailText = 'Continents & Oceans';
  if (safeZoom >= 15.5) detailText = 'Streets, Paths & Buildings';
  else if (safeZoom >= 12.5) detailText = 'Local Streets & Landmarks';
  else if (safeZoom >= 9) detailText = 'Cities & Highways';
  else if (safeZoom >= 4) detailText = 'States & Major Routes';

  return { scaleText, detailText };
}

const NAME_EXPRESSION = [
  'coalesce',
  ['get', 'name:en'],
  ['get', 'name_en'],
  ['get', 'name:latin'],
  ['get', 'name'],
] as unknown[];

/**
 * Romantic Midnight-Purple & Rose-Pink MapLibre Style Specification backed by
 * OpenFreeMap / OpenMapTiles open vector tiles (`https://tiles.openfreemap.org/planet`).
 * Zero API key, zero tracking, full road/building/place hierarchy.
 */
export function buildRomanticMapStyle(variant: 'midnight' | 'moonlight' = 'midnight'): StyleSpecification {
  const isLight = variant === 'moonlight';

  const landBg = isLight ? '#F8F1FA' : '#120624';
  const waterFill = isLight ? '#D9CEF2' : '#090318';
  const parkFill = isLight ? '#E7F0EA' : '#1A1432';
  const woodFill = isLight ? '#DFECE4' : '#16112C';
  const residentialFill = isLight ? '#F2E7F7' : '#170B2D';
  const buildingFill = isLight ? '#E6D6F0' : '#261346';
  const buildingLine = isLight ? '#C9B0DD' : '#4C2D82';
  const motorwayCasing = isLight ? '#BE185D' : '#4A1047';
  const motorwayInner = isLight ? '#EC4899' : '#F43F8C';
  const mainRoadCasing = isLight ? '#6D28D9' : '#271147';
  const mainRoadInner = isLight ? '#8B5CF6' : '#A855F7';
  const minorRoad = isLight ? '#C4B5FD' : '#6A4BA3';
  const pathLine = isLight ? '#A78BFA' : '#8A6FC7';
  const railLine = isLight ? '#A78BFA' : '#4B3273';
  const borderState = isLight ? 'rgba(109, 40, 217, 0.35)' : 'rgba(192, 132, 252, 0.38)';
  const borderCountry = isLight ? 'rgba(190, 24, 93, 0.55)' : 'rgba(244, 114, 182, 0.55)';
  const textMain = isLight ? '#2B124C' : '#F8EBFF';
  const textMuted = isLight ? '#5B3788' : '#E2C9FA';
  const textHalo = isLight ? '#FDF7FF' : '#0F041F';
  const waterText = isLight ? '#4338CA' : '#93C5FD';

  return {
    version: 8,
    name: isLight ? 'Arya Moonlight Lavender' : 'Arya Midnight Velvet',
    sources: {
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
      },
    },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': landBg },
      },
      {
        id: 'landuse_residential',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        maxzoom: 12,
        filter: ['all', ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], ['==', ['get', 'class'], 'residential']],
        paint: { 'fill-color': residentialFill, 'fill-opacity': 0.55 },
      },
      {
        id: 'landcover_wood',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        minzoom: 9,
        filter: ['all', ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], ['==', ['get', 'class'], 'wood']],
        paint: { 'fill-color': woodFill, 'fill-opacity': 0.85 },
      },
      {
        id: 'landuse_park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        filter: ['all', ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], ['in', ['get', 'class'], ['literal', ['park', 'cemetery', 'stadium', 'pitch']]]],
        paint: { 'fill-color': parkFill, 'fill-opacity': 0.9 },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        filter: ['all', ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], ['!=', ['get', 'brunnel'], 'tunnel']],
        paint: { 'fill-color': waterFill },
      },
      {
        id: 'waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
        paint: {
          'line-color': waterFill,
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.7, 13, 2.5, 16, 4.5],
        },
      },
      {
        id: 'building',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 12.5,
        filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false],
        paint: {
          'fill-color': buildingFill,
          'fill-outline-color': buildingLine,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12.5, 0.25, 14.5, 0.88],
        },
      },
      {
        id: 'highway_path',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 13.5,
        filter: ['all', ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], ['==', ['get', 'class'], 'path']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': pathLine,
          'line-width': ['interpolate', ['linear'], ['zoom'], 13.5, 0.7, 17, 2.0],
          'line-dasharray': [2, 2],
          'line-opacity': 0.8,
        },
      },
      {
        id: 'highway_minor',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11.5,
        filter: ['all', ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track']]]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': minorRoad,
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 11.5, 0.6, 14, 2.2, 17, 6.5],
          'line-opacity': 0.9,
        },
      },
      {
        id: 'highway_major_casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 7,
        filter: ['all', ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk']]]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': mainRoadCasing,
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 7, 1.4, 12, 3.6, 16, 9.5],
        },
      },
      {
        id: 'highway_major_inner',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 7,
        filter: ['all', ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk']]]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': mainRoadInner,
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 7, 0.8, 12, 2.2, 16, 6.8],
        },
      },
      {
        id: 'highway_motorway_casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 4.5,
        filter: ['all', ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], ['==', ['get', 'class'], 'motorway']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': motorwayCasing,
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 4.5, 1.4, 10, 3.8, 16, 11.5],
        },
      },
      {
        id: 'highway_motorway_inner',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 4.5,
        filter: ['all', ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], ['==', ['get', 'class'], 'motorway']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': motorwayInner,
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 4.5, 0.8, 10, 2.4, 16, 8.0],
        },
      },
      {
        id: 'railway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['all', ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], ['==', ['get', 'class'], 'rail']],
        paint: {
          'line-color': railLine,
          'line-width': 1.2,
          'line-dasharray': [3, 3],
        },
      },
      {
        id: 'boundary_state',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        minzoom: 3,
        filter: ['==', ['get', 'admin_level'], 4],
        paint: {
          'line-color': borderState,
          'line-width': 1.1,
          'line-dasharray': [3, 2],
        },
      },
      {
        id: 'boundary_country',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        filter: ['==', ['get', 'admin_level'], 2],
        paint: {
          'line-color': borderCountry,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.8, 5, 1.5, 10, 2.2],
        },
      },
      {
        id: 'water_name',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'water_name',
        filter: ['match', ['geometry-type'], ['Point', 'LineString', 'MultiLineString'], true, false],
        layout: {
          'text-field': NAME_EXPRESSION as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'symbol-placement': 'line',
        },
        paint: { 'text-color': waterText, 'text-halo-color': textHalo, 'text-halo-width': 1.2 },
      },
      {
        id: 'highway_name_other',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 12.5,
        filter: ['all', ['!=', ['get', 'class'], 'motorway'], ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false]],
        layout: {
          'text-field': NAME_EXPRESSION as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 9.5, 16, 12],
          'symbol-placement': 'line',
          'text-rotation-alignment': 'map',
        },
        paint: { 'text-color': textMain, 'text-halo-color': textHalo, 'text-halo-width': 1.5 },
      },
      {
        id: 'highway_name_motorway',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 8,
        filter: ['all', ['==', ['get', 'class'], 'motorway'], ['has', 'ref']],
        layout: {
          'text-field': ['to-string', ['get', 'ref']] as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': 10,
          'symbol-placement': 'line',
        },
        paint: { 'text-color': '#FDE68A', 'text-halo-color': motorwayCasing, 'text-halo-width': 1.6 },
      },
      {
        id: 'poi_landmarks',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'poi',
        minzoom: 14,
        filter: ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false],
        layout: {
          'text-field': NAME_EXPRESSION as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': 10.5,
          'text-max-width': 8,
          'text-optional': true,
        },
        paint: { 'text-color': '#F9A8D4', 'text-halo-color': textHalo, 'text-halo-width': 1.4 },
      },
      {
        id: 'place_village',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 11,
        filter: ['all', ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false], ['in', ['get', 'class'], ['literal', ['village', 'suburb', 'neighbourhood']]]],
        layout: {
          'text-field': NAME_EXPRESSION as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': 10.5,
        },
        paint: { 'text-color': textMuted, 'text-halo-color': textHalo, 'text-halo-width': 1.4 },
      },
      {
        id: 'place_town',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 7.5,
        filter: ['all', ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false], ['==', ['get', 'class'], 'town']],
        layout: {
          'text-field': NAME_EXPRESSION as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 7.5, 10, 13, 13],
        },
        paint: { 'text-color': textMain, 'text-halo-color': textHalo, 'text-halo-width': 1.5 },
      },
      {
        id: 'place_city',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 4,
        filter: ['all', ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false], ['==', ['get', 'class'], 'city']],
        layout: {
          'text-field': NAME_EXPRESSION as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10.5, 9, 13.5, 13, 16],
        },
        paint: { 'text-color': textMain, 'text-halo-color': textHalo, 'text-halo-width': 1.7 },
      },
      {
        id: 'place_state',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 3.5,
        maxzoom: 8,
        filter: ['all', ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false], ['==', ['get', 'class'], 'state']],
        layout: {
          'text-field': NAME_EXPRESSION as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.12,
        },
        paint: { 'text-color': '#F5D28A', 'text-halo-color': textHalo, 'text-halo-width': 1.4 },
      },
      {
        id: 'place_country',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        maxzoom: 6,
        filter: ['all', ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false], ['==', ['get', 'class'], 'country']],
        layout: {
          'text-field': NAME_EXPRESSION as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 1, 10, 4, 13],
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.1,
        },
        paint: { 'text-color': '#FBCFE8', 'text-halo-color': textHalo, 'text-halo-width': 1.5 },
      },
    ],
  };
}
