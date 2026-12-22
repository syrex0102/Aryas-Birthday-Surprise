import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STORY_CHAPTERS,
  STORY_ENDINGS,
  STORY_SCENES,
  evaluateCooperativeDecision,
  getChapterForScene,
  getSceneById,
} from '../loveStoryEngine.ts';

test('cooperative decision engine requires both choices and never silently overrides disagreement', () => {
  // Waiting when only one player submitted
  assert.deepEqual(
    evaluateCooperativeDecision({ choiceA: 'walk_pier', choiceB: null }),
    { status: 'waiting', resolvedChoiceId: null, rule: null },
  );

  // Unanimous match resolves automatically
  assert.deepEqual(
    evaluateCooperativeDecision({ choiceA: 'walk_pier', choiceB: 'walk_pier' }),
    { status: 'matched', resolvedChoiceId: 'walk_pier', rule: 'unanimous' },
  );

  // Disagreement requires explicit consensus
  assert.deepEqual(
    evaluateCooperativeDecision({ choiceA: 'walk_pier', choiceB: 'stay_rain' }),
    { status: 'needs_consensus', resolvedChoiceId: null, rule: null },
  );

  // Explicit joint resolution unlocks continuation
  assert.deepEqual(
    evaluateCooperativeDecision({
      choiceA: 'walk_pier',
      choiceB: 'stay_rain',
      alreadyResolvedChoiceId: 'stay_rain',
      alreadyResolvedRule: 'joint_agreement',
    }),
    { status: 'resolved', resolvedChoiceId: 'stay_rain', rule: 'joint_agreement' },
  );
});

test('all story scenes, choices, chapters, and endings form a valid connected graph', () => {
  assert.equal(STORY_CHAPTERS.length, 3);
  assert.equal(Object.keys(STORY_ENDINGS).length, 3);
  for (const ch of STORY_CHAPTERS) {
    assert.ok(STORY_SCENES[ch.firstSceneId], `Missing start scene ${ch.firstSceneId}`);
  }
  for (const scene of Object.values(STORY_SCENES)) {
    if (scene.nextSceneId) {
      assert.ok(STORY_SCENES[scene.nextSceneId], `Broken nextSceneId ${scene.nextSceneId}`);
    }
    if (scene.choices) {
      for (const c of scene.choices) {
        assert.ok(STORY_SCENES[c.nextSceneId], `Broken choice target ${c.nextSceneId}`);
      }
    }
    if (scene.endingId) {
      assert.ok(STORY_ENDINGS[scene.endingId], `Missing ending ${scene.endingId}`);
    }
  }
  assert.equal(getSceneById('unknown').id, 'ch1-s1');
  assert.equal(getChapterForScene('ch2-s2').id, 'ch2');
});
