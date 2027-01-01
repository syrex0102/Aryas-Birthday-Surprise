import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildMapStyleForMode,
  buildRomanticMapStyle,
  ESRI_IMAGERY_ATTRIBUTION,
  formatMapScaleLabel,
  getAttributionForMapMode,
  getZoomRangeForMapMode,
  MEMORY_MAP_ATTRIBUTION,
  MEMORY_MAP_PRESETS,
} from '../memoryMapStyle.ts';
import {
  extractSelectedFeatureInfo,
  parseGoogleGeocodeSearchPayload,
  parseNominatimReversePayload,
  parseNominatimSearchPayload,
} from '../geocodingService.ts';
import {
  checkGoogleStreetViewCoverage,
  classifyMetadataFailureStatus,
  evaluateStreetViewMetadataPayload,
} from '../googleStreetViewService.ts';
import {
  GOOGLE_VELVET_DARK_STYLE,
  resolveGoogleMapPropsForStyle,
} from '../googleMapsStyle.ts';
import {
  buildAccuracyCirclePolygon,
  deriveAccuracyKind,
  getLocationStatusMessage,
  normalizeHeadingDelta,
} from '../locationHelpers.ts';
import {
  buildSearchBbox,
  parsePanoramaxFeature,
  parsePanoramaxSearchPayload,
} from '../streetLevelService.ts';

test('Map styles cover standard, moonlight, three_d (3D extrusions & DEM hillshade), satellite, and hybrid accurately', () => {
  const stdStyle = buildMapStyleForMode('standard');
  assert.equal(stdStyle.version, 8);
  assert.ok(stdStyle.sources.openmaptiles);
  assert.ok(stdStyle.sources.terrarium_dem);
  assert.equal(stdStyle.sources.terrarium_dem.encoding, 'terrarium');

  const layerIds = new Set(stdStyle.layers.map((l) => l.id));
  for (const required of [
    'terrain_hillshade',
    'water',
    'waterway',
    'landuse_park',
    'building',
    'building-3d',
    'highway_path',
    'highway_minor',
    'highway_major_inner',
    'highway_motorway_inner',
    'highway_name_other',
    'highway_name_motorway',
    'boundary_state',
    'boundary_country',
    'place_village',
    'place_town',
    'place_city',
    'place_state',
    'place_country',
  ]) {
    assert.ok(layerIds.has(required), `Missing required layer in standard mode: ${required}`);
  }

  const extrusionLayer = stdStyle.layers.find((l) => l.id === 'building-3d');
  assert.equal(extrusionLayer?.type, 'fill-extrusion');

  const satStyle = buildMapStyleForMode('satellite');
  assert.ok(satStyle.sources.esri_imagery);
  assert.equal(satStyle.layers.length, 2);
  assert.equal(satStyle.layers[1]?.id, 'esri-world-imagery');
  assert.match(getAttributionForMapMode('satellite'), /Esri/);
  assert.equal(getZoomRangeForMapMode('satellite').maxZoom, 18.5);

  const hybridStyle = buildMapStyleForMode('hybrid');
  const hybridIds = new Set(hybridStyle.layers.map((l) => l.id));
  assert.ok(hybridIds.has('esri-world-imagery'));
  assert.ok(hybridIds.has('building'));
  assert.ok(hybridIds.has('highway_major_inner'));
  assert.ok(hybridIds.has('highway_name_other'));
  assert.match(getAttributionForMapMode('hybrid'), /Esri/);
  assert.match(getAttributionForMapMode('hybrid'), /OpenStreetMap/);

  const threeDStyle = buildMapStyleForMode('three_d');
  assert.ok(threeDStyle.layers.some((l) => l.id === 'building-3d'));
  assert.ok(ESRI_IMAGERY_ATTRIBUTION.includes('Esri'));

  const lightStyle = buildRomanticMapStyle('moonlight');
  assert.notEqual(
    stdStyle.layers.find((l) => l.id === 'background')?.paint?.['background-color'],
    lightStyle.layers.find((l) => l.id === 'background')?.paint?.['background-color'],
  );
  assert.match(MEMORY_MAP_ATTRIBUTION, /OpenStreetMap/);
});

test('India View and World View presets cover distinct bounds and formatMapScaleLabel updates detail with zoom', () => {
  assert.equal(MEMORY_MAP_PRESETS.india.id, 'india');
  assert.equal(MEMORY_MAP_PRESETS.world.id, 'world');
  assert.ok(MEMORY_MAP_PRESETS.india.zoom > MEMORY_MAP_PRESETS.world.zoom);

  const globalScale = formatMapScaleLabel(1.5, 20);
  const streetScale = formatMapScaleLabel(16, 19);
  assert.match(globalScale.scaleText, /km$/);
  assert.match(streetScale.scaleText, /m$/);
  assert.match(streetScale.detailText, /Streets/);
});

test('Nominatim geocoding and rendered feature extractors preserve verified names and never invent missing labels', () => {
  const results = parseNominatimSearchPayload([
    {
      place_id: 101,
      lat: '18.921984',
      lon: '72.834654',
      display_name: 'Gateway of India, Apollo Bandar, Colaba, Mumbai, Maharashtra, India',
      name: 'Gateway of India',
      type: 'attraction',
      address: {
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
      },
    },
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].shortLabel, 'Gateway of India, Mumbai');
  assert.equal(results[0].source, 'OpenStreetMap Nominatim');

  const revOk = parseNominatimReversePayload({
    display_name: 'Marine Drive, Churchgate, Mumbai, Maharashtra, India',
    address: { road: 'Marine Drive', city: 'Mumbai' },
  });
  assert.equal(revOk.status, 'ok');
  assert.equal(revOk.shortLabel, 'Marine Drive, Mumbai');

  const revMissing = parseNominatimReversePayload({ error: 'Unable to geocode' });
  assert.equal(revMissing.status, 'unavailable');
  assert.equal(revMissing.source, 'Coordinates Only');

  const buildingNamed = extractSelectedFeatureInfo(
    [
      {
        layer: { id: 'building-3d' },
        properties: { 'name:en': 'Taj Mahal Palace', render_height: 44.2 },
        geometry: {
          type: 'Polygon',
          coordinates: [[[72.833, 18.921], [72.834, 18.921], [72.834, 18.922], [72.833, 18.921]]],
        },
      },
    ],
    18.9215,
    72.8335,
  );
  assert.equal(buildingNamed?.kind, 'building');
  assert.equal(buildingNamed?.title, 'Taj Mahal Palace');
  assert.equal(buildingNamed?.heightMeters, 44);
  assert.equal(buildingNamed?.heightEstimated, false);
  assert.equal(buildingNamed?.highlightFeatureCollection?.features.length, 1);

  const buildingUnnamed = extractSelectedFeatureInfo(
    [{ layer: { id: 'building-3d' }, properties: {}, geometry: { type: 'Polygon', coordinates: [] } }],
    18.92,
    72.83,
  );
  assert.equal(buildingUnnamed?.kind, 'building');
  assert.equal(buildingUnnamed?.title, null);
  assert.equal(buildingUnnamed?.heightMeters, null);
  assert.equal(buildingUnnamed?.heightEstimated, true);
});

test('Location helpers build real GeoJSON accuracy circles, label cached vs live accuracy, and filter noisy heading deltas', () => {
  const emptyCircle = buildAccuracyCirclePolygon(72.83, 18.92, null);
  assert.equal(emptyCircle.features.length, 0);

  const ring = buildAccuracyCirclePolygon(72.83, 18.92, 45, 24);
  assert.equal(ring.features.length, 1);
  assert.equal(ring.features[0]?.geometry.type, 'Polygon');
  if (ring.features[0]?.geometry.type === 'Polygon') {
    assert.equal(ring.features[0].geometry.coordinates[0]?.length, 25);
  }

  assert.equal(deriveAccuracyKind(12), 'gps');
  assert.equal(deriveAccuracyKind(85), 'approximate');
  assert.equal(deriveAccuracyKind(undefined), 'unknown');

  const approxMsg = getLocationStatusMessage('location_found', {
    latitude: 18.92,
    longitude: 72.83,
    accuracyMeters: 120,
    accuracyKind: 'approximate',
    headingDeg: null,
    timestampMs: 1700000000000,
    isCached: false,
    sourceLabel: 'Foreground Device Location',
  });
  assert.match(approxMsg, /^Approx\. ±120m$/);
  assert.match(getLocationStatusMessage('permission_denied'), /denied/i);
  assert.match(getLocationStatusMessage('services_disabled'), /turned off/i);

  assert.equal(normalizeHeadingDelta(100, 101.5), 100);
  assert.equal(normalizeHeadingDelta(100, 106), 106);
});

test('Panoramax street-level parser extracts valid open HTTPS imagery and skips invalid/non-HTTPS assets', () => {
  const bbox = buildSearchBbox(18.922, 72.833, 250);
  assert.equal(bbox.split(',').length, 4);

  const parsed = parsePanoramaxSearchPayload(
    {
      features: [
        {
          id: 'px-1',
          collection: 'col-1',
          geometry: { type: 'Point', coordinates: [72.8335, 18.9222] },
          assets: {
            sd: { href: 'https://panoramax.example/sd.jpg' },
            hd: { href: 'https://panoramax.example/hd.jpg' },
          },
          properties: {
            datetime: '2025-11-12T08:15:00Z',
            'view:azimuth': 142,
            'geovisio:producer': 'Community Mapper',
            license: 'CC-BY-SA-4.0',
          },
          links: [
            { rel: 'prev', href: 'https://api.panoramax.xyz/api/collections/col-1/items/px-0' },
            { rel: 'next', href: 'https://api.panoramax.xyz/api/collections/col-1/items/px-2' },
          ],
        },
        {
          id: 'bad-http',
          geometry: { type: 'Point', coordinates: [72.83, 18.92] },
          assets: { sd: { href: 'http://insecure.example/x.jpg' } },
        },
      ],
    },
    18.922,
    72.833,
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'px-1');
  assert.equal(parsed[0].azimuthDeg, 142);
  assert.equal(parsed[0].prevItemUrl, 'https://api.panoramax.xyz/api/collections/col-1/items/px-0');
  assert.equal(parsed[0].nextItemUrl, 'https://api.panoramax.xyz/api/collections/col-1/items/px-2');
  assert.equal(parsePanoramaxFeature(null), null);
});

test('Google Maps Velvet Dark style & mapType mapper resolve standard, moonlight, satellite, hybrid, and 3D modes cleanly', () => {
  assert.ok(GOOGLE_VELVET_DARK_STYLE.length > 10);
  const std = resolveGoogleMapPropsForStyle('standard');
  assert.equal(std.mapType, 'standard');
  assert.equal(std.showsBuildings, true);
  assert.ok(Array.isArray(std.customMapStyle));

  const sat = resolveGoogleMapPropsForStyle('satellite');
  assert.equal(sat.mapType, 'satellite');
  assert.equal(sat.customMapStyle, undefined);

  const hyb = resolveGoogleMapPropsForStyle('hybrid');
  assert.equal(hyb.mapType, 'hybrid');
  assert.equal(hyb.showsBuildings, true);

  const gSearch = parseGoogleGeocodeSearchPayload({
    status: 'OK',
    results: [
      {
        place_id: 'ChIJ_demo',
        name: 'Gateway Of India Mumbai',
        formatted_address: 'Apollo Bandar, Colaba, Mumbai, Maharashtra 400001, India',
        geometry: { location: { lat: 18.9219841, lng: 72.8346543 } },
        types: ['tourist_attraction'],
      },
    ],
  });
  assert.equal(gSearch.length, 1);
  assert.equal(gSearch[0].source, 'Google Maps Platform');
  assert.equal(gSearch[0].shortLabel, 'Gateway Of India Mumbai');
});

test('Google Street View coverage classifier distinguishes api_config_error, billing_or_quota_error, nearby_available, available, and no_coverage', async () => {
  const missingKey = await checkGoogleStreetViewCoverage({
    latitude: 18.922,
    longitude: 72.8346,
    apiKey: '',
    hasManifestKey: false,
  });
  assert.equal(missingKey.status, 'api_config_error');
  assert.equal(missingKey.canOpenNativeViewer, false);

  assert.equal(
    classifyMetadataFailureStatus('REQUEST_DENIED', 'You must enable Billing on the Google Cloud Project'),
    'billing_or_quota_error',
  );
  assert.equal(
    classifyMetadataFailureStatus('REQUEST_DENIED', 'This API key is not authorized to use this service or API'),
    'api_config_error',
  );
  assert.equal(classifyMetadataFailureStatus('OVER_DAILY_LIMIT', ''), 'billing_or_quota_error');
  assert.equal(classifyMetadataFailureStatus('ZERO_RESULTS', ''), 'no_coverage');

  const exactRes = evaluateStreetViewMetadataPayload(
    {
      status: 'OK',
      pano_id: 'pano-123',
      copyright: '© Google',
      date: '2024-03',
      location: { lat: 18.92201, lng: 72.83461 },
    },
    18.922,
    72.8346,
    50,
  );
  assert.equal(exactRes.status, 'available');
  assert.equal(exactRes.panoId, 'pano-123');
  assert.equal(exactRes.canOpenNativeViewer, true);

  const nearbyRes = evaluateStreetViewMetadataPayload(
    {
      status: 'OK',
      pano_id: 'pano-far',
      location: { lat: 18.924, lng: 72.8346 },
    },
    18.922,
    72.8346,
    250,
  );
  assert.equal(nearbyRes.status, 'nearby_available');
  assert.ok((nearbyRes.distanceMeters ?? 0) > 150);

  const noneRes = evaluateStreetViewMetadataPayload({ status: 'ZERO_RESULTS' }, 18.922, 72.8346, 1000);
  assert.equal(noneRes.status, 'no_coverage');
  assert.equal(noneRes.canOpenNativeViewer, false);
});
