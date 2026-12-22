import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MEMORY_SYMBOLS,
  createInitialCardMatchState,
  flipMemoryCard,
  resolveMemoryMismatch,
} from '../cardMatchEngine.ts';

test('supports big boards up to 48 cards with 24 unique pairs', () => {
  const s = createInitialCardMatchState('local', 'medium', undefined, '8x6');
  assert.equal(s.cards.length, 48);
  assert.equal(MEMORY_SYMBOLS.length, 24);
  const counts = new Map();
  for (const c of s.cards) counts.set(c.pairId, (counts.get(c.pairId) ?? 0) + 1);
  assert.equal(counts.size, 24);
  for (const v of counts.values()) assert.equal(v, 2);
});

test('matching pair scores +1 and grants an extra turn', () => {
  const s = createInitialCardMatchState('local', 'medium', undefined, '4x4');
  const target = s.cards[0].pairId;
  const mateIdx = s.cards.findIndex((c, i) => i > 0 && c.pairId === target);
  const s1 = flipMemoryCard(s, 0, 0);
  const s2 = flipMemoryCard(s1, 0, mateIdx);
  assert.equal(s2.scores[0], 1);
  assert.equal(s2.turn, 0);
  assert.equal(s2.flipped.length, 0);
  assert.equal(s2.cards[0].matchedBy, 0);
  assert.equal(s2.cards[mateIdx].matchedBy, 0);
});

test('mismatching pair stays visible until resolved and switches turn', () => {
  const s = createInitialCardMatchState('local', 'medium', undefined, '4x4');
  const otherIdx = s.cards.findIndex((c) => c.pairId !== s.cards[0].pairId);
  const s1 = flipMemoryCard(s, 0, 0);
  const s2 = flipMemoryCard(s1, 0, otherIdx);
  assert.equal(s2.flipped.length, 2);
  assert.equal(s2.turn, 0);
  const s3 = resolveMemoryMismatch(s2);
  assert.equal(s3.flipped.length, 0);
  assert.equal(s3.turn, 1);
});

test('finding last pair ends match with winner', () => {
  const s = createInitialCardMatchState('local', 'medium', undefined, '4x4');
  for (let i = 2; i < s.cards.length; i += 1) {
    s.cards[i].matchedBy = 1;
  }
  s.cards[1].pairId = s.cards[0].pairId;
  s.scores = [0, 7];
  const s1 = flipMemoryCard(s, 0, 0);
  const s2 = flipMemoryCard(s1, 0, 1);
  assert.equal(s2.phase, 'gameover');
  assert.equal(s2.winner, 1);
});
