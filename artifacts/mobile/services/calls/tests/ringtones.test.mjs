import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BUILT_IN_RINGTONES,
  DEFAULT_CALL_RINGTONE_PREFS,
  DEFAULT_RINGTONE_ID,
  getRingtoneDisplayInfo,
  isSupportedRingtoneFileName,
  normalizeCallRingtonePrefs,
  removeCustomRingtonePrefs,
  renameCustomRingtonePrefs,
  resolveRingtoneTarget,
  validateCustomRingtoneFile,
} from '../ringtoneModel.ts';

test('built-in ringtone catalog has several unique original tones with native raw names', () => {
  assert.ok(BUILT_IN_RINGTONES.length >= 6, 'Expected at least 6 built-in ringtones');
  const ids = new Set(BUILT_IN_RINGTONES.map((tone) => tone.id));
  const rawNames = new Set(BUILT_IN_RINGTONES.map((tone) => tone.nativeRawName));
  const assetKeys = new Set(BUILT_IN_RINGTONES.map((tone) => tone.assetKey));
  assert.equal(ids.size, BUILT_IN_RINGTONES.length);
  assert.equal(rawNames.size, BUILT_IN_RINGTONES.length);
  assert.equal(assetKeys.size, BUILT_IN_RINGTONES.length);
  assert.ok(ids.has(DEFAULT_RINGTONE_ID));
  for (const tone of BUILT_IN_RINGTONES) {
    assert.match(tone.nativeRawName, /^[a-z0-9_]+$/);
    assert.ok(tone.name.length > 0);
  }
});

test('custom ringtone import accepts supported audio formats and rejects bad files', () => {
  for (const name of ['song.mp3', 'clip.M4A', 'tone.aac', 'bell.wav', 'voice.ogg']) {
    assert.equal(isSupportedRingtoneFileName(name), true, `Expected ${name} to be supported`);
  }
  for (const name of ['photo.jpg', 'video.mp4', 'noext', 'tone.mp3.exe']) {
    assert.equal(isSupportedRingtoneFileName(name), false, `Expected ${name} to be rejected`);
  }
  assert.deepEqual(validateCustomRingtoneFile({ fileName: 'song.mp3', sizeBytes: 1024 }), {
    ok: true,
  });
  const wrongType = validateCustomRingtoneFile({ fileName: 'photo.png', sizeBytes: 1024 });
  assert.equal(wrongType.ok, false);
  const empty = validateCustomRingtoneFile({ fileName: 'song.mp3', sizeBytes: 0 });
  assert.equal(empty.ok, false);
  const tooLarge = validateCustomRingtoneFile({
    fileName: 'song.mp3',
    sizeBytes: 16 * 1024 * 1024,
  });
  assert.equal(tooLarge.ok, false);
});

test('ringtone prefs repair bad selections and resolve built-in and custom targets', () => {
  assert.deepEqual(DEFAULT_CALL_RINGTONE_PREFS, {
    selectedRingtoneId: 'gentle-chime',
    vibrationEnabled: true,
    customRingtones: [],
  });

  const custom = {
    id: 'custom-1',
    name: 'My Song',
    fileName: 'my_song.mp3',
    uri: 'file:///data/call-ringtones/custom-1.mp3',
    mimeType: 'audio/mpeg',
    sizeBytes: 5000,
    addedAt: '2026-12-17T00:00:00.000Z',
  };

  // Bad selected id falls back to the default built-in tone.
  const repaired = normalizeCallRingtonePrefs({
    selectedRingtoneId: 'missing-tone',
    vibrationEnabled: false,
    customRingtones: [custom, { id: 'bad' }],
  });
  assert.equal(repaired.selectedRingtoneId, 'gentle-chime');
  assert.equal(repaired.vibrationEnabled, false);
  assert.equal(repaired.customRingtones.length, 1);

  // Built-in target matches the native res/raw resource name.
  const builtinTarget = resolveRingtoneTarget(repaired, 'classic-bell');
  assert.deepEqual(builtinTarget, {
    kind: 'builtin',
    id: 'classic-bell',
    nativeRawName: 'aryas_ringtone_classic_bell',
    assetKey: 'classicBell',
  });

  // Custom target uses the imported file URI.
  const customPrefs = normalizeCallRingtonePrefs({
    selectedRingtoneId: 'custom-1',
    vibrationEnabled: true,
    customRingtones: [custom],
  });
  assert.equal(getRingtoneDisplayInfo(customPrefs).name, 'My Song');
  assert.deepEqual(resolveRingtoneTarget(customPrefs), {
    kind: 'custom',
    id: 'custom-1',
    uri: custom.uri,
  });

  // Renaming trims, collapses spaces, caps at 40 chars and keeps custom id/uri.
  const renamed = renameCustomRingtonePrefs(customPrefs, 'custom-1', '  Our   Song  ');
  assert.equal(renamed.customRingtones[0].name, 'Our Song');
  assert.equal(renamed.customRingtones[0].uri, custom.uri);
  assert.equal(renameCustomRingtonePrefs(customPrefs, 'custom-1', '   ').customRingtones[0].name, 'My Song');
  assert.equal(renameCustomRingtonePrefs(customPrefs, 'custom-1', 'x'.repeat(60)).customRingtones[0].name.length, 40);

  // Deleting the selected custom tone falls back to the default built-in tone.
  const afterDelete = removeCustomRingtonePrefs(customPrefs, 'custom-1');
  assert.equal(afterDelete.customRingtones.length, 0);
  assert.equal(afterDelete.selectedRingtoneId, 'gentle-chime');
});
