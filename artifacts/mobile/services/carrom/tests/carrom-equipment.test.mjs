import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARROM_PUCKS,
  resolvePuckAppearance,
  resolvePuckDef,
} from '../carromEquipment.ts';

test('All 9 Carrom pucks resolve to distinct, accurate in-game appearances', () => {
  assert.equal(CARROM_PUCKS.length, 9);

  const white = resolvePuckAppearance('white');
  const black = resolvePuckAppearance('black');
  const swathe = resolvePuckAppearance('swathe');
  const oscar = resolvePuckAppearance('oscar');
  const vervain = resolvePuckAppearance('vervain');
  const aqua = resolvePuckAppearance('aqua');

  // Selecting Black must show dark P1 pucks and cream P2 pucks (never stuck on white!)
  assert.equal(black.whiteBase, '#1F2329');
  assert.equal(black.blackBase, '#FBF3E2');
  assert.notEqual(black.whiteBase, white.whiteBase);

  // Green pucks stay unmistakably green with signature stripes
  assert.equal(swathe.whiteBase, '#22C55E');
  assert.equal(swathe.stripeColor, '#052E16');
  assert.equal(oscar.whiteBase, '#84CC16');
  assert.equal(oscar.stripeColor, '#3F6212');

  // Other pucks keep their true preview colors
  assert.equal(vervain.whiteBase, '#7C3AED');
  assert.equal(aqua.whiteBase, '#0EA5E9');

  // Every puck in the catalog resolves without throwing and keeps P1 != P2 color
  for (const puck of CARROM_PUCKS) {
    const app = resolvePuckAppearance(puck.id);
    assert.equal(app.puck.id, puck.id);
    assert.notEqual(app.whiteBase, app.blackBase, `${puck.id} P1 and P2 colors must differ`);
    assert.notEqual(app.whiteBase, '#DC1D38', `${puck.id} must not collide with Red Queen`);
  }

  // Unknown or missing IDs fall back consistently to classic white
  assert.equal(resolvePuckDef(undefined).id, 'white');
  assert.equal(resolvePuckDef('unknown_puck').id, 'white');
});
