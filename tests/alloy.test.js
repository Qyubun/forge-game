import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAlloy, makeAlloy } from '../src/core/alloy.js';
import { newState, addToStore } from '../src/core/state.js';
import { CONST } from '../src/core/data.js';

test('order of metals does not matter', () => {
  assert.deepEqual(findAlloy('tin', 'copper', 0.3), { alloyId: 'bronze', quality: 'good' });
});

test('ratio outside range is dull', () => {
  assert.deepEqual(findAlloy('copper', 'tin', 0.95), { alloyId: 'bronze', quality: 'dull' });
});

test('unknown pair is null', () => {
  assert.equal(findAlloy('iron', 'gold', 0.5), null);
  assert.equal(findAlloy('iron', 'iron', 0.5), null);
});

function twoIngots(s, a, b) {
  addToStore(s, { kind: 'ingot', material: a, purity: 1.0, amount: 1 });
  addToStore(s, { kind: 'ingot', material: b, purity: 0.8, amount: 1 });
  return [s.store.at(-2).uid, s.store.at(-1).uid];
}

test('makeAlloy consumes ingots, uses fuel and discovers once', () => {
  const s = newState(1);
  const [a, b] = twoIngots(s, 'copper', 'tin');
  const r = makeAlloy(s, a, b, 0.7);
  assert.equal(r.material, 'bronze');
  assert.equal(r.discovered, true);
  assert.ok(Math.abs(r.purity - 0.9) < 1e-9);
  assert.equal(s.fuel, CONST.START_FUEL - 1);
  assert.equal(s.store.length, 1);
  assert.ok(s.codex.materials.bronze);
  const [c, d] = twoIngots(s, 'copper', 'tin');
  assert.equal(makeAlloy(s, c, d, 0.7).discovered, false);
});

test('dull alloy has reduced purity', () => {
  const s = newState(1);
  const [a, b] = twoIngots(s, 'copper', 'tin');
  const r = makeAlloy(s, a, b, 0.99);
  assert.ok(Math.abs(r.purity - 0.9 * 0.6) < 1e-9);
  assert.equal(r.dull, true);
});

test('makeAlloy with no combination changes nothing', () => {
  const s = newState(1);
  const [a, b] = twoIngots(s, 'iron', 'gold');
  const before = JSON.stringify(s);
  assert.equal(makeAlloy(s, a, b, 0.5), null);
  assert.equal(JSON.stringify(s), before);
});

test('makeAlloy without fuel changes nothing', () => {
  const s = newState(1);
  s.fuel = 0;
  const [a, b] = twoIngots(s, 'copper', 'tin');
  assert.equal(makeAlloy(s, a, b, 0.7), null);
  assert.equal(s.store.length, 2);
});
