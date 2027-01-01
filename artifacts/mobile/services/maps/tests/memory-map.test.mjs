import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildRomanticMapStyle,
  formatMapScaleLabel,
  MEMORY_MAP_ATTRIBUTION,
  MEMORY_MAP_PRESETS,
} from '../memoryMapStyle.ts';
import {
  parseNominatimReversePayload,
  parseNominatimSearchPayload,
} from '../geocodingService.ts';

test('Romantic dark-purple MapLibre style includes OpenFreeMap vector source, road hierarchy, buildings, water, and place labels', () => {
  const style = buildRomanticMapStyle('midnight');
  assert.equal(style.version, 8);
  assert.ok(style.sources.openmaptiles);
  assert.equal(style.sources.openmaptiles.url, 'https://tiles.openfreemap.org/planet');

  const layerIds = new Set(style.layers.map((l) => l.id));
  for (const required of [
    'water',
    'waterway',
    'landuse_park',
    'building',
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
    assert.ok(layerIds.has(required), `Missing required vector layer: ${required}`);
  }

  assert.match(MEMORY_MAP_ATTRIBUTION, /OpenFreeMap/);
  assert.match(MEMORY_MAP_ATTRIBUTION, /OpenStreetMap/);

  const lightStyle = buildRomanticMapStyle('moonlight');
  assert.notEqual(
    style.layers.find((l) => l.id === 'background')?.paint?.['background-color'],
    lightStyle.layers.find((l) => l.id === 'background')?.paint?.['background-color'],
  );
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

test('Nominatim geocoding parsers handle verified responses and never invent addresses when unavailable', () => {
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
  assert.equal(revOk.source, 'OpenStreetMap Nominatim');

  const revMissing = parseNominatimReversePayload({ error: 'Unable to geocode' });
  assert.equal(revMissing.status, 'unavailable');
  assert.equal(revMissing.source, 'Coordinates Only');
  assert.equal(revMissing.fullDisplayName, null);
});
