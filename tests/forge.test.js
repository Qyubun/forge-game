import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createForging, breakChance, hammer, finishItem, discardForging } from '../src/core/forge.js';
import { newState, addToStore } from '../src/core/state.js';
import { stubRng } from './helpers.js';

const ironIngot = (amount = 1) => ({ kind: 'ingot', material: 'iron', purity: 1, amount });

test('break chance is 0 for first three hits, 0.05 before the fourth', () => {
  const f = createForging(ironIngot(), 'sword');
  for (let i = 0; i < 3; i++) { assert.equal(breakChance(f), 0); hammer(f, 0, stubRng([0.99])); }
  assert.ok(Math.abs(breakChance(f) - 0.05) < 1e-9);
});

test('high rolls never break; roll 0 breaks on the fourth hit', () => {
  const f = createForging(ironIngot(), 'sword');
  for (let i = 0; i < 10; i++) assert.equal(hammer(f, 0.5, stubRng([0.99])).broke, false);
  const g = createForging(ironIngot(), 'sword');
  const res = [];
  for (let i = 0; i < 4; i++) res.push(hammer(g, 0.5, stubRng([0])).broke);
  assert.deepEqual(res, [false, false, false, true]);
  assert.equal(g.broken, true);
  assert.equal(hammer(g, 0, stubRng([0.99])).gain, 0);
});

test('perfect timing gains 1.2, poor timing gains 1 - error', () => {
  const f = createForging(ironIngot(), 'sword');
  assert.equal(hammer(f, 0.05, stubRng([0.99])).gain, 1.2);
  assert.ok(Math.abs(hammer(f, 0.4, stubRng([0.99])).gain - 0.6) < 1e-9);
  assert.equal(hammer(f, 1, stubRng([0.99])).gain, 0);
});

test('warning when next break chance reaches 0.1', () => {
  const f = createForging(ironIngot(), 'sword');
  const w = [];
  for (let i = 0; i < 4; i++) w.push(hammer(f, 0, stubRng([0.99])).warning);
  assert.deepEqual(w, [false, false, false, true]); // after 4 hits, next (5th) chance = 0.10
});

test('iron sword purity 1 quality 0 has hardness 5 and value 30', () => {
  const s = newState(1);
  addToStore(s, ironIngot());
  const f = createForging(s.store[0], 'sword');
  const item = finishItem(s, f, false);
  assert.equal(item.hardness, 5);
  assert.equal(item.weight, 5);
  assert.equal(item.value, 30);
  assert.equal(item.element, null);
  assert.equal(s.store.length, 1);
  assert.equal(s.store[0].kind, 'item');
  assert.ok(s.codex.items['iron:sword']);
});

test('good quench multiplies value by 1.1', () => {
  const s = newState(1);
  addToStore(s, ironIngot());
  assert.equal(finishItem(s, createForging(s.store[0], 'sword'), true).value, 33);
});

test('bigger ingots make more valuable items', () => {
  const s = newState(1);
  addToStore(s, ironIngot(3));
  assert.equal(finishItem(s, createForging(s.store[0], 'sword'), false).value, 45);
});

test('star iron items carry the star element', () => {
  const s = newState(1);
  addToStore(s, { kind: 'ingot', material: 'starIron', purity: 1, amount: 1 });
  assert.equal(finishItem(s, createForging(s.store[0], 'shield'), false).element, 'star');
});

test('alloy items use alloy stats', () => {
  const s = newState(1);
  addToStore(s, { kind: 'ingot', material: 'blackSteel', purity: 1, amount: 1 });
  const it = finishItem(s, createForging(s.store[0], 'axe'), false);
  assert.equal(it.hardness, 10.8);
  assert.equal(it.element, 'fire');
});

test('discardForging removes the ingot', () => {
  const s = newState(1);
  addToStore(s, ironIngot());
  discardForging(s, createForging(s.store[0], 'sword'));
  assert.equal(s.store.length, 0);
});
