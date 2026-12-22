import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SKY_PALETTES,
  WORLD_LOCATIONS,
  clampWorldCoord,
  getLocationMeta,
} from '../miniWorldModel.ts';

test('mini world locations and lighting palettes are complete', () => {
  assert.equal(WORLD_LOCATIONS.length, 4);
  for (const loc of WORLD_LOCATIONS) {
    assert.ok(SKY_PALETTES[loc.defaultTime], `Missing palette for ${loc.defaultTime}`);
  }
  assert.equal(getLocationMeta('unknown').id, 'sunset');
});

test('world coordinates stay safely inside walkable scene boundaries', () => {
  assert.deepEqual(clampWorldCoord(-5, 9), { x: 0.14, y: 0.84 });
  assert.deepEqual(clampWorldCoord(Number.NaN, 0.2), { x: 0.5, y: 0.42 });
  assert.deepEqual(clampWorldCoord(0.51234, 0.65432), { x: 0.512, y: 0.654 });
});
