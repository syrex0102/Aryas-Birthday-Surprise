import test from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultAvatar, sanitizeAvatarConfig } from '../avatarModel.ts';

test('default couple avatars produce distinct valid Anup and Arya configurations', () => {
  const anup = createDefaultAvatar('anup');
  const arya = createDefaultAvatar('arya');
  assert.equal(anup.slot, 'anup');
  assert.equal(arya.slot, 'arya');
  assert.notEqual(anup.outfitStyle, arya.outfitStyle);
  assert.match(anup.skinTone, /^#[0-9a-fA-F]{6}$/);
  assert.match(arya.outfitPrimaryColor, /^#[0-9a-fA-F]{6}$/);
});

test('sanitizeAvatarConfig rejects malformed inputs while preserving valid custom options', () => {
  const cleaned = sanitizeAvatarConfig('arya', {
    displayName: 'Arya',
    skinTone: 'not-a-color',
    hairStyle: 'ponytail',
    outfitStyle: 'invalid_outfit',
    outfitPrimaryColor: '#BE123C',
    blushIntensity: 9,
    expression: 'love',
    pose: 'wave',
  });
  assert.equal(cleaned.hairStyle, 'ponytail');
  assert.equal(cleaned.outfitPrimaryColor, '#BE123C');
  assert.equal(cleaned.outfitStyle, 'saree');
  assert.equal(cleaned.blushIntensity, 1);
  assert.equal(cleaned.expression, 'love');
  assert.equal(cleaned.pose, 'wave');
});
