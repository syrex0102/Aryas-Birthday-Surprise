import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_SANCTUARY_PREFS } from '../sanctuaryPrefsModel.ts';

test('Sanctuary accessibility and guide defaults stay privacy-safe and opt-in', () => {
  assert.equal(DEFAULT_SANCTUARY_PREFS.reduceMotion, false);
  assert.equal(DEFAULT_SANCTUARY_PREFS.highContrastBorders, false);
  assert.equal(DEFAULT_SANCTUARY_PREFS.largeTouchTargets, false);
  assert.equal(DEFAULT_SANCTUARY_PREFS.hapticsEnabled, true);
  assert.equal(DEFAULT_SANCTUARY_PREFS.hasSeenFirstUseGuide, false);
});
