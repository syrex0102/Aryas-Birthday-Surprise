import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getShayariSignature,
  SHAYARI_SIGNATURE_POOL,
} from '../shayariSignatures.ts';
import {
  sanitizeDisplayText,
  sanitizePrivateContentForDisplay,
} from '../displaySanitizer.ts';
import {
  createEmptyLetterExperienceState,
  formatReadingProgressSummary,
  LETTER_THEME_IDS,
  MAX_RECENTLY_OPENED_LETTERS,
  MAX_UNIQUE_LETTERS,
  MAX_UNIQUE_SHAYARI,
  mergeRemoteReadingProgressInState,
  parseLetterExperienceState,
  recordOpenedLetterIdInState,
  recordOpenedShayariIdInState,
  recordRecentlyOpenedInState,
  resetReadingProgressInState,
  setLetterThemeInState,
  updateReadingProgressInState,
} from '../letterExperienceModel.ts';

const testDir = path.dirname(fileURLToPath(import.meta.url));

test('letter themes remain isolated per letter ID and match catalog entries', () => {
  let state = createEmptyLetterExperienceState();
  state = setLetterThemeInState(state, 10, 'parchment');
  state = setLetterThemeInState(state, 24, 'midnight');

  assert.equal(state.themesByLetterId['10'], 'parchment');
  assert.equal(state.themesByLetterId['24'], 'midnight');
  assert.equal(state.themesByLetterId['1'], undefined);
  assert.equal(LETTER_THEME_IDS.length, 5);

  const themesSource = fs.readFileSync(path.join(testDir, '..', 'letterThemes.ts'), 'utf8');
  for (const id of LETTER_THEME_IDS) {
    assert.ok(themesSource.includes(`id: '${id}'`), `Missing palette definition for theme ${id}`);
  }
});

test('recently opened letters stay deduplicated, ordered newest-first, and bounded', () => {
  let state = createEmptyLetterExperienceState();
  for (let i = 1; i <= MAX_RECENTLY_OPENED_LETTERS + 5; i += 1) {
    state = recordRecentlyOpenedInState(state, i, 1000 + i);
  }

  assert.equal(state.recentlyOpened.length, MAX_RECENTLY_OPENED_LETTERS);
  assert.equal(state.recentlyOpened[0].id, MAX_RECENTLY_OPENED_LETTERS + 5);

  state = recordRecentlyOpenedInState(state, 10, 99999);
  assert.equal(state.recentlyOpened[0].id, 10);
  assert.equal(state.recentlyOpened.filter((entry) => entry.id === 10).length, 1);
  assert.equal(state.recentlyOpened.length, MAX_RECENTLY_OPENED_LETTERS);
});

test('reading progress saves, completes cleanly, and supports explicit reset', () => {
  let state = createEmptyLetterExperienceState();
  state = updateReadingProgressInState(state, 42, 320, 0.54, 5000);
  assert.equal(state.readingProgress['42'].offset, 320);
  assert.equal(state.readingProgress['42'].completed, false);

  state = updateReadingProgressInState(state, 42, 640, 0.98, 6000);
  assert.equal(state.readingProgress['42'].completed, true);
  assert.equal(state.readingProgress['42'].ratio, 1);

  state = resetReadingProgressInState(state, 42);
  assert.equal(state.readingProgress['42'], undefined);
});

test('parseLetterExperienceState validates persisted payloads and drops malformed entries', () => {
  const parsed = parseLetterExperienceState(JSON.stringify({
    themesByLetterId: { '12': 'rose', bad: 'parchment', '14': 'invalid-theme' },
    recentlyOpened: [{ id: 12, openedAt: 10 }, { id: 12, openedAt: 5 }, { id: -2, openedAt: 1 }],
    readingProgress: { '12': { offset: -5, ratio: 1.4, completed: false, updatedAt: 20 } },
  }));

  assert.deepEqual(parsed.themesByLetterId, { '12': 'rose' });
  assert.deepEqual(parsed.recentlyOpened, [{ id: 12, openedAt: 10 }]);
  assert.deepEqual(parsed.readingProgress['12'], {
    offset: 0,
    ratio: 1,
    completed: true,
    updatedAt: 20,
  });
});

test('unique opened Letters and Shayari counts stay isolated, deduplicated, bounded 1..1550, and merge cleanly', () => {
  let state = createEmptyLetterExperienceState();
  state = recordOpenedLetterIdInState(state, 1);
  state = recordOpenedLetterIdInState(state, 1);
  state = recordOpenedLetterIdInState(state, 0);
  state = recordOpenedLetterIdInState(state, MAX_UNIQUE_LETTERS + 1);
  state = recordOpenedLetterIdInState(state, 1550);

  state = recordOpenedShayariIdInState(state, 7);
  state = recordOpenedShayariIdInState(state, 7);
  state = recordOpenedShayariIdInState(state, -3);
  state = recordOpenedShayariIdInState(state, MAX_UNIQUE_SHAYARI + 5);

  assert.deepEqual(state.openedLetterIds, [1, 1550]);
  assert.deepEqual(state.openedShayariIds, [7]);
  assert.deepEqual(state.pendingLetterSyncIds, [1, 1550]);
  assert.deepEqual(state.pendingShayariSyncIds, [7]);

  state = mergeRemoteReadingProgressInState(state, [1, 42, 1550], [7, 88], true);
  assert.deepEqual(state.openedLetterIds, [1, 42, 1550]);
  assert.deepEqual(state.openedShayariIds, [7, 88]);
  assert.deepEqual(state.pendingLetterSyncIds, []);
  assert.deepEqual(state.pendingShayariSyncIds, []);

  const letterSummary = formatReadingProgressSummary(state.openedLetterIds.length, MAX_UNIQUE_LETTERS, 'Letters');
  const shayariSummary = formatReadingProgressSummary(state.openedShayariIds.length, MAX_UNIQUE_SHAYARI, 'Shayari');
  assert.equal(letterSummary.label, '3 / 1,550 Letters opened');
  assert.equal(shayariSummary.label, '2 / 1,550 Shayari opened');
});

test('sanitizeDisplayText removes unwanted visual underscores while preserving original words, Devanagari text, emojis, and URLs', () => {
  assert.equal(sanitizeDisplayText('My_Dearest_Arya'), 'My Dearest Arya');
  assert.equal(sanitizeDisplayText('__Underlined Title__ and _soft whisper_'), 'Underlined Title and soft whisper');
  assert.equal(sanitizeDisplayText('Line one___Line two'), 'Line one Line two');
  assert.equal(sanitizeDisplayText('तुझ्या_डोळ्यांत_प्रेम ❤️ आहे'), 'तुझ्या डोळ्यांत प्रेम ❤️ आहे');
  assert.equal(sanitizeDisplayText('तेरी_आँखों_का_जादू ✨'), 'तेरी आँखों का जादू ✨');
  assert.equal(
    sanitizeDisplayText('Open https://example.com/path_with/file_name.png and photo_01.jpg'),
    'Open https://example.com/path_with/file_name.png and photo_01.jpg',
  );
  assert.equal(sanitizeDisplayText('  _clean_   '), '  clean');

  const sampleContent = {
    gallery: [],
    letters: [
      {
        id: 82,
        title: 'You_Hold_My_Heart',
        content: 'My darling,\n\nYou hold my _precious_ heart — carefully_tenderly. ❤️\n___\nMy heart is yours, Arya.',
        category: 'love',
        song: 'apna-bana-le',
      },
      {
        id: 31,
        title: 'You Are Enough',
        content: 'You are more than enough — you are everything.',
        category: 'love',
        song: 'apna-bana-le',
      },
      {
        id: 100,
        title: 'Forever and Always — The Last Letter',
        content: 'It is not perfect — no great story is — but it is ours.',
        category: 'love',
        song: 'apna-bana-le',
      },
    ],
    shayari: [
      {
        id: 1,
        title: 'Aankhon_Ki_Baat',
        category: 'Mohabbat',
        lines: ['Teri_aankhon mein जो _roshan_ hai ✨'],
      },
    ],
    homeMessage: {
      title: 'To My _Dearest_ Arya',
      body: 'Forever_Yours',
      signature: 'Anup',
    },
  };
  const cleaned = sanitizePrivateContentForDisplay(sampleContent);
  assert.equal(cleaned.letters.length, 3);
  assert.equal(cleaned.letters[0].id, 82);
  assert.equal(cleaned.letters[0].title, 'You Hold My Heart');
  assert.ok(cleaned.letters[0].content.includes('My darling,'));
  assert.ok(cleaned.letters[0].content.includes('precious heart, carefully tenderly. ❤️'));
  assert.ok(!cleaned.letters[0].content.includes('_'));
  assert.ok(!cleaned.letters[0].content.includes('\u2014'));
  assert.equal(cleaned.letters[1].content, 'You are more than enough, you are everything.');
  assert.equal(cleaned.letters[2].title, 'Forever and Always, The Last Letter');
  assert.equal(cleaned.letters[2].content, 'It is not perfect, no great story is, but it is ours.');
  assert.equal(cleaned.shayari[0].title, 'Aankhon Ki Baat');
  assert.equal(cleaned.shayari[0].lines[0], 'Teri aankhon mein जो roshan hai ✨');
  assert.equal(cleaned.homeMessage.title, 'To My Dearest Arya');
  assert.equal(cleaned.homeMessage.body, 'Forever Yours');
});

test('getShayariSignature varies natural romantic signatures across all 1,550 Shayari without repeating adjacent items', () => {
  const seen = new Set();
  let previous = '';
  let adjacentRepeats = 0;

  for (let id = 1; id <= MAX_UNIQUE_SHAYARI; id += 1) {
    const sig = getShayariSignature(id);
    assert.ok(typeof sig === 'string' && sig.trim().length > 4);
    assert.ok(SHAYARI_SIGNATURE_POOL.includes(sig));
    assert.equal(sig, getShayariSignature(id), `Signature for #${id} must be deterministic`);
    if (sig === previous) adjacentRepeats += 1;
    previous = sig;
    seen.add(sig);
  }

  assert.equal(adjacentRepeats, 0);
  assert.equal(seen.size, SHAYARI_SIGNATURE_POOL.length);
  assert.ok(seen.size >= 25);
});
