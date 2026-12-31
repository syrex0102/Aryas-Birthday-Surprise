import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import {
  computeHexContrastRatio,
  resolveSanctuaryThemeTokens,
} from '../sanctuaryThemeModel.ts';
import {
  PERSONALIZATION_ACCENTS,
  PERSONALIZATION_AVATARS,
  PERSONALIZATION_BACKDROPS,
} from '../../privacy/sanctuaryPrefsModel.ts';
import { SOUNDTRACK_TRACKS, getTrackById } from '../../audio/soundtrackCatalog.ts';
import { describeBackgroundPlaybackMode } from '../../audio/AudioValidation.ts';
import {
  canDispatchStartupNavigation,
  resolveNotificationTargetRoute,
} from '../../navigation/startupGuards.ts';
import { generateStippleDotsForPoints } from '../../../components/gallery/studio/studioEngine.ts';

const require = createRequire(import.meta.url);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(testDir, '..', '..', '..');
const repoRoot = path.resolve(mobileRoot, '..', '..');

test('Dual theme tokens guarantee >= 4.5:1 WCAG AA contrast across all 6 accents in Light & Pastel and Midnight Dark', () => {
  for (const mode of ['light', 'dark']) {
    for (const accent of PERSONALIZATION_ACCENTS) {
      for (const backdrop of PERSONALIZATION_BACKDROPS) {
        const tokens = resolveSanctuaryThemeTokens(mode, {
          accentColorId: accent.id,
          backdropStyle: backdrop.id,
          highContrastBorders: false,
          visualEffectsEnabled: true,
        });
        const cardBg = mode === 'light' ? '#FFF8FC' : '#160526';
        assert.ok(
          computeHexContrastRatio(tokens.textPrimary, cardBg) >= 4.5,
          `textPrimary contrast too low in ${mode}/${accent.id}/${backdrop.id}`,
        );
        assert.ok(
          computeHexContrastRatio(tokens.textSecondary, cardBg) >= 4.5,
          `textSecondary contrast too low in ${mode}/${accent.id}/${backdrop.id}`,
        );
        assert.ok(
          computeHexContrastRatio(tokens.textMuted, cardBg) >= 4.5,
          `textMuted contrast too low in ${mode}/${accent.id}/${backdrop.id}`,
        );
        assert.ok(
          computeHexContrastRatio(tokens.textOnAccent, tokens.accentGradient[0]) >= 4.5,
          `CTA textOnAccent contrast too low in ${mode}/${accent.id}`,
        );
      }
    }
  }
});

test('Couple Avatar Seal catalog includes all 9 vector & custom photo seals without broken glyphs', () => {
  assert.equal(PERSONALIZATION_AVATARS.length, 9);
  const ids = new Set(PERSONALIZATION_AVATARS.map((a) => a.id));
  for (const expected of [
    'couple-heart',
    'moon-star',
    'lotus',
    'vinyl',
    'royal-crown',
    'monogram',
    'embrace',
    'infinity',
    'custom-photo',
  ]) {
    assert.ok(ids.has(expected), `Missing avatar preset: ${expected}`);
  }
  const crown = PERSONALIZATION_AVATARS.find((a) => a.id === 'royal-crown');
  assert.notEqual(crown?.glyph, '✦');
});

test('Paint Studio airbrush interpolates densely across fast long pointer spans without sparse dot gaps', () => {
  const fastSwipe = [
    { x: 40, y: 100 },
    { x: 440, y: 180 },
  ];
  const dots = generateStippleDotsForPoints(fastSwipe, 'airbrush', 14, 0.5);
  assert.ok(dots.length >= 90, `Expected dense interpolated spray dots (>= 90), got ${dots.length}`);
  const hasMidDots = dots.some((d) => d.cx > 180 && d.cx < 300);
  assert.equal(hasMidDots, true, 'Midpoint spray particles missing along fast swipe segment');
});

test('Track #12 keeps id romantic_mashup with updated title Ik Vaari Aa and all 23 artwork PNGs exist under 80 KB', () => {
  const track12 = getTrackById('romantic_mashup');
  assert.equal(track12.order, 12);
  assert.equal(track12.title, 'Ik Vaari Aa');

  assert.equal(SOUNDTRACK_TRACKS.length, 23);
  for (const track of SOUNDTRACK_TRACKS) {
    const artPath = path.join(mobileRoot, 'assets', 'artwork', track.artworkFilename);
    assert.equal(fs.existsSync(artPath), true, `Missing artwork file: ${track.artworkFilename}`);
    const stat = fs.statSync(artPath);
    assert.ok(stat.size > 1000 && stat.size < 80_000, `Unexpected size for ${track.artworkFilename}: ${stat.size}`);
    if (track.id === 'dandelions') {
      const bytes = fs.readFileSync(artPath);
      assert.equal(bytes.readUInt32BE(16), 192, 'dandelions.png width must be 192');
      assert.equal(bytes.readUInt32BE(20), 192, 'dandelions.png height must be 192');
    }
  }
});

test('Lockscreen Next/Previous config plugin patches real expo-audio Kotlin service and callback cleanly', () => {
  const plugin = require(path.join(mobileRoot, 'plugins', 'with-lockscreen-controls.js'));
  const expoAudioPkg = require.resolve('expo-audio/package.json', { paths: [mobileRoot, repoRoot] });
  const serviceDir = path.join(
    path.dirname(expoAudioPkg),
    'android',
    'src',
    'main',
    'java',
    'expo',
    'modules',
    'audio',
    'service',
  );
  const serviceSrc = fs.readFileSync(path.join(serviceDir, 'AudioControlsService.kt'), 'utf8');
  const callbackSrc = fs.readFileSync(path.join(serviceDir, 'AudioMediaSessionCallback.kt'), 'utf8');

  const patchedService = plugin.patchAudioControlsServiceKotlin(serviceSrc);
  const patchedCallback = plugin.patchMediaSessionCallbackKotlin(callbackSrc);

  assert.ok(patchedService.includes('ACTION_NEXT_TRACK'));
  assert.ok(patchedService.includes('ACTION_PREVIOUS_TRACK'));
  assert.ok(patchedService.includes('ACTION_STOP_TRACK'));
  assert.ok(patchedService.includes('stopPlaybackSession()'));
  assert.ok(patchedService.includes('CommandButton.ICON_STOP'));
  assert.ok(patchedService.includes('setDisplayName("End")'));
  assert.ok(patchedService.includes('setDeleteIntent(buildActionPendingIntent(ACTION_STOP_TRACK))'));
  assert.ok(patchedService.includes('removeSession(session)'));
  assert.ok(patchedService.includes('stopForeground(STOP_FOREGROUND_REMOVE)'));
  assert.ok(patchedService.includes('stopSelf()'));
  assert.ok(!patchedService.includes('assignBasicMediaSession()'));
  assert.ok(patchedService.includes('seekToNext() { dispatchTrackTransport("next") }'));
  assert.ok(patchedService.includes('seekToPrevious() { dispatchTrackTransport("previous") }'));
  assert.ok(patchedService.includes('override fun stop() { stopPlaybackSession() }'));
  assert.ok(patchedService.includes('BROADCAST_LOCKSCREEN_TRANSPORT'));

  assert.ok(patchedCallback.includes('Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM'));
  assert.ok(patchedCallback.includes('Player.COMMAND_STOP'));
  assert.ok(!patchedCallback.includes('.remove(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)'));
  assert.ok(patchedCallback.includes('AudioControlsService.ACTION_NEXT_TRACK'));
  assert.ok(patchedCallback.includes('AudioControlsService.ACTION_PREVIOUS_TRACK'));
  assert.ok(patchedCallback.includes('AudioControlsService.ACTION_STOP_TRACK'));
});

test('Regenerated artwork covers #15-#21 match 192x192 PNG standard and non-truncating footer labels stay compact', () => {
  const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const filename of [
    'jvke-her.png',
    'reflections.png',
    'khat.png',
    'perfect.png',
    'soch-na-sake.png',
    'tenu-sang-rakhna.png',
    'sweater-weather.png',
  ]) {
    const filePath = path.join(mobileRoot, 'assets', 'artwork', filename);
    const bytes = fs.readFileSync(filePath);
    assert.equal(bytes.subarray(0, 8).equals(pngMagic), true, `${filename} must be a valid PNG`);
    assert.equal(bytes.readUInt32BE(16), 192, `${filename} width must be 192`);
    assert.equal(bytes.readUInt32BE(20), 192, `${filename} height must be 192`);
    assert.ok(bytes.length > 5000 && bytes.length < 80_000, `${filename} unexpected byte size ${bytes.length}`);
  }

  const bgOn = describeBackgroundPlaybackMode(true);
  const bgOff = describeBackgroundPlaybackMode(false);
  assert.equal(bgOn.pillLabel, 'Background: On');
  assert.equal(bgOff.pillLabel, 'Background: Off');
  assert.ok(bgOn.compactLabel.length <= 8 && bgOff.compactLabel.length <= 8);
  assert.equal(bgOn.compactLabel, 'Bg: On');
  assert.equal(bgOff.compactLabel, 'Bg: Off');
});

test('Cold-start notification routing defers navigation until root layout navigator key is mounted', () => {
  assert.equal(resolveNotificationTargetRoute({ type: 'game_invite' }), '/games');
  assert.equal(resolveNotificationTargetRoute({ type: 'chat_message' }), '/messenger');
  assert.equal(resolveNotificationTargetRoute({ type: 'incoming_call' }), '/messenger');
  assert.equal(resolveNotificationTargetRoute({ type: 'call_dismiss' }), null);
  assert.equal(resolveNotificationTargetRoute(null), null);

  assert.equal(
    canDispatchStartupNavigation({ rootNavKey: undefined, pendingRoute: '/messenger' }),
    false,
  );
  assert.equal(
    canDispatchStartupNavigation({ rootNavKey: '', pendingRoute: '/games' }),
    false,
  );
  assert.equal(
    canDispatchStartupNavigation({ rootNavKey: 'root-stack-1', pendingRoute: null }),
    false,
  );
  assert.equal(
    canDispatchStartupNavigation({ rootNavKey: 'root-stack-1', pendingRoute: '/messenger' }),
    true,
  );
});
