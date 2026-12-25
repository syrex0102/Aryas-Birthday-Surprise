import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_SANCTUARY_PREFS } from '../sanctuaryPrefsModel.ts';

test('Sanctuary accessibility, guide, and personalization defaults stay privacy-safe and opt-in', () => {
  assert.equal(DEFAULT_SANCTUARY_PREFS.reduceMotion, false);
  assert.equal(DEFAULT_SANCTUARY_PREFS.highContrastBorders, false);
  assert.equal(DEFAULT_SANCTUARY_PREFS.largeTouchTargets, false);
  assert.equal(DEFAULT_SANCTUARY_PREFS.hapticsEnabled, true);
  assert.equal(DEFAULT_SANCTUARY_PREFS.hasSeenFirstUseGuide, false);
  assert.equal(DEFAULT_SANCTUARY_PREFS.avatarPresetId, 'couple-heart');
  assert.equal(DEFAULT_SANCTUARY_PREFS.accentColorId, 'rose');
  assert.equal(DEFAULT_SANCTUARY_PREFS.backdropStyle, 'plum');
  assert.equal(DEFAULT_SANCTUARY_PREFS.visualEffectsEnabled, true);
  assert.equal(DEFAULT_SANCTUARY_PREFS.soundEffectsEnabled, true);
});
