import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
