import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONST } from '../src/core/data.js';
import { newState, saveState, loadState, addToStore, removeFromStore, storeCount } from '../src/core/state.js';

function memStorage(initial = {}) {
  const m = { ...initial };
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, _m: m };
}

test('new state starts with spec values', () => {
  const s = newState(1);
  assert.equal(s.money, CONST.START_MONEY);
  assert.equal(s.stamina, CONST.STAMINA_MAX);
  assert.equal(s.fuel, CONST.START_FUEL);
  assert.equal(s.day, 1);
  assert.equal(s.version, 1);
});

test('save then load round-trips', () => {
  const st = memStorage();
  const s = newState(5);
  addToStore(s, { kind: 'ore', metal: 'iron', amount: 2 });
  assert.equal(saveState(s, st), true);
  assert.deepEqual(loadState(st), s);
});

test('corrupt json loads as null', () => {
  assert.equal(loadState(memStorage({ 'forge-save-v1': '{壊れた' })), null);
});

test('json without version loads as null', () => {
  assert.equal(loadState(memStorage({ 'forge-save-v1': JSON.stringify({ money: 3 }) })), null);
});

test('missing storage loads as null', () => {
  assert.equal(loadState(undefined), null);
});

test('saveState returns false when storage throws', () => {
  const st = { getItem() { throw new Error('x'); }, setItem() { throw new Error('quota'); } };
  assert.equal(saveState(newState(1), st), false);
  assert.equal(loadState(st), null);
});

test('store capacity is enforced and uids are assigned', () => {
  const s = newState(1);
  for (let i = 0; i < 10; i++) assert.equal(addToStore(s, { kind: 'ore', metal: 'tin', amount: 1 }), true);
  assert.equal(addToStore(s, { kind: 'ore', metal: 'tin', amount: 1 }), false);
  assert.equal(storeCount(s), 10);
  const uid = s.store[0].uid;
  assert.equal(removeFromStore(s, uid).uid, uid);
  assert.equal(removeFromStore(s, uid), null);
  assert.equal(storeCount(s), 9);
});

test('F2: a parseable save missing fields loads as null', () => {
  const bad = { ...newState(1) };
  delete bad.orders;
  assert.equal(loadState(memStorage({ 'forge-save-v1': JSON.stringify(bad) })), null);
  assert.equal(loadState(memStorage({ 'forge-save-v1': JSON.stringify({ version: 1, store: [], money: 10 }) })), null);
});

test('F2: a save with an unknown material loads as null', () => {
  const s = newState(1);
  s.store.push({ uid: 1, kind: 'ore', metal: 'unobtainium', amount: 1 });
  assert.equal(loadState(memStorage({ 'forge-save-v1': JSON.stringify(s) })), null);
});

test('F2: an older save without rankSeen still loads', () => {
  const s = newState(1);
  delete s.rankSeen;
  const l = loadState(memStorage({ 'forge-save-v1': JSON.stringify(s) }));
  assert.ok(l);
  assert.equal(l.rankSeen, 0);
});
