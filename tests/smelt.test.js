import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFurnace, pump, tickFurnace, purityOf, smelt } from '../src/core/smelt.js';
import { newState, addToStore } from '../src/core/state.js';
import { CONST } from '../src/core/data.js';

function run(metal, keepTemp) {
  const f = createFurnace(metal);
  if (keepTemp != null) f.temp = keepTemp;
  while (!f.done) {
    tickFurnace(f, 0.1);
    if (keepTemp != null) while (f.temp < keepTemp) pump(f);
    if (keepTemp != null) f.temp = Math.min(f.temp, keepTemp);
  }
  return f;
}

test('staying in range for 6 seconds gives purity 1.2', () => {
  const f = run('copper', 40);
  assert.ok(Math.abs(purityOf(f) - 1.2) < 0.03, String(purityOf(f)));
});

test('staying cold gives purity 0.5', () => {
  assert.equal(purityOf(run('copper', null)), 0.5);
});

test('staying overheated gives purity 0.5', () => {
  assert.equal(purityOf(run('copper', 100)), 0.5);
});

test('pump caps temperature at 100 and tick floors at 0', () => {
  const f = createFurnace('iron');
  for (let i = 0; i < 20; i++) pump(f);
  assert.equal(f.temp, 100);
  tickFurnace(f, 100);
  assert.equal(f.temp, 0);
});

test('smelt turns ore into ingot and uses fuel', () => {
  const s = newState(1);
  addToStore(s, { kind: 'ore', metal: 'iron', amount: 2 });
  const uid = s.store[0].uid;
  const ingot = smelt(s, uid, 0.9);
  assert.equal(ingot.kind, 'ingot');
  assert.equal(ingot.material, 'iron');
  assert.equal(ingot.purity, 0.9);
  assert.equal(ingot.amount, 2);
  assert.equal(s.fuel, CONST.START_FUEL - 1);
  assert.equal(s.store.length, 1);
  assert.equal(s.store[0].kind, 'ingot');
});

test('smelt without fuel returns null and changes nothing', () => {
  const s = newState(1);
  s.fuel = 0;
  addToStore(s, { kind: 'ore', metal: 'iron', amount: 2 });
  const before = JSON.stringify(s);
  assert.equal(smelt(s, s.store[0].uid, 0.9), null);
  assert.equal(JSON.stringify(s), before);
});
