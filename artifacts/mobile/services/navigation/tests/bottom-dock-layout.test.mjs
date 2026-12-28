import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BOTTOM_DOCK_HEIGHT,
  MIN_SCROLL_TAB_WIDTH,
  computeAutoCenterScrollX,
  resolveBottomDockLayout,
} from '../bottomDockLayout.ts';

test('bottom dock uses fixed grid >= 400px and horizontal scrollable snap bar < 400px', () => {
  const narrow = resolveBottomDockLayout(360, 8);
  assert.equal(narrow.mode, 'scrollable');
  assert.equal(narrow.itemWidth, MIN_SCROLL_TAB_WIDTH);
  assert.equal(narrow.showEdgeFades, true);
  assert.equal(narrow.dockHeight, BOTTOM_DOCK_HEIGHT);

  const edge400 = resolveBottomDockLayout(400, 8);
  assert.equal(edge400.mode, 'fixed');
  assert.equal(edge400.itemWidth, undefined);
  assert.equal(edge400.showEdgeFades, false);

  const scaled412 = resolveBottomDockLayout(412, 8, 1.25);
  assert.equal(scaled412.mode, 'scrollable');
  assert.ok((scaled412.itemWidth ?? 0) >= MIN_SCROLL_TAB_WIDTH);

  const tablet = resolveBottomDockLayout(768, 8);
  assert.equal(tablet.mode, 'fixed');
});

test('computeAutoCenterScrollX clamps first/last items cleanly and centers middle items', () => {
  const containerWidth = 336;
  const itemWidth = 56;
  const totalItems = 8;

  assert.equal(
    computeAutoCenterScrollX({ activeIndex: 0, itemWidth, containerWidth, totalItems }),
    0,
  );
  const middleX = computeAutoCenterScrollX({
    activeIndex: 4,
    itemWidth,
    containerWidth,
    totalItems,
  });
  const lastX = computeAutoCenterScrollX({
    activeIndex: 7,
    itemWidth,
    containerWidth,
    totalItems,
  });

  assert.ok(middleX > 0 && middleX <= lastX);
  assert.equal(lastX, 8 * 56 + 16 - 336);
});
