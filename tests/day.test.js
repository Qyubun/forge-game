import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newState, addToStore } from '../src/core/state.js';
import { rentFor, liquidValue, endDay, checkEnding, ensureOrders } from '../src/core/day.js';
import { leaveMine } from '../src/core/mine.js';
import { ALLOYS, METALS, ITEM_TYPES, RANKS, CONST } from '../src/core/data.js';

test('rent depends on rank', () => {
  const s = newState(1);
  assert.equal(rentFor(s), RANKS[0].rent);
  s.rep = RANKS[1].rep;
  assert.equal(rentFor(s), RANKS[1].rent);
});

test('end day pays rent and resets the day', () => {
  const s = newState(1);
  s.stamina = 3;
  s.mineDay.layer = 2; s.mineDay.done = true;
  const r = endDay(s);
  assert.equal(r.status, 'ok');
  assert.equal(s.money, CONST.START_MONEY - RANKS[0].rent);
  assert.equal(s.day, 2);
  assert.equal(s.stamina, 30);
  assert.equal(s.mineDay.layer, 1);
  assert.equal(s.mineDay.done, false);
  assert.equal(s.orders.length, 3);
});

test('end day with sellable goods but no cash asks to sell and changes nothing', () => {
  const s = newState(1);
  s.money = 50;
  addToStore(s, { kind: 'item', typeId: 'sword', material: 'iron', value: 100, hardness: 5, weight: 5, element: null });
  const before = JSON.stringify(s);
  assert.equal(endDay(s).status, 'mustSell');
  assert.equal(JSON.stringify(s), before);
});

test('end day with nothing left is game over', () => {
  const s = newState(1);
  s.money = 50;
  s.mineDay.done = true;
  assert.equal(endDay(s).status, 'gameOver');
});

test('liquid value counts shelf items', () => {
  const s = newState(1);
  s.shelf.push({ uid: 9, kind: 'item', value: 70 });
  assert.equal(liquidValue(s), 70);
});

test('shelf items earn rep each night', () => {
  const s = newState(1);
  s.shelf.push({ uid: 1, kind: 'item', material: 'iron', value: 1 });
  s.shelf.push({ uid: 2, kind: 'item', material: 'bronze', value: 1 });
  s.shelf.push({ uid: 3, kind: 'item', material: 'starIron', value: 1 });
  endDay(s);
  assert.equal(s.rep, 8);
});

test('expired orders are replaced', () => {
  const s = newState(1);
  ensureOrders(s);
  s.orders[0].deadlineDay = 1;
  const id = s.orders[0].id;
  endDay(s);
  assert.ok(!s.orders.some(o => o.id === id));
  assert.equal(s.orders.length, 3);
});

test('leaving the mine registers metals in the codex', () => {
  const s = newState(1);
  s.mineDay.haul.push({ kind: 'ore', metal: 'copper', amount: 1 });
  leaveMine(s);
  assert.ok(s.codex.materials.copper);
});

test('ending by rank and by codex', () => {
  const s = newState(1);
  assert.equal(checkEnding(s), null);
  s.rep = 600;
  assert.equal(checkEnding(s), 'rank');
  s.flags.endingSeen = true;
  assert.equal(checkEnding(s), null);

  const t = newState(1);
  for (const id of [...Object.keys(METALS), ...Object.keys(ALLOYS)]) if (id !== 'starIron') t.codex.materials[id] = { day: 1 };
  assert.equal(checkEnding(t), null);
  for (const ty of Object.keys(ITEM_TYPES)) t.codex.items[`iron:${ty}`] = { day: 1 };
  assert.equal(checkEnding(t), 'codex');
});

test('F1/F3: endDay first moves a pending haul into storage', () => {
  const s = newState(1);
  s.mineDay.haul.push({ kind: 'ore', metal: 'iron', amount: 1 });
  s.mineDay.done = true;
  endDay(s);
  assert.equal(s.store.filter(e => e.kind === 'ore').length, 1);
});

test('F4: rank gained during the day is announced at night', () => {
  const s = newState(1);
  s.rep = RANKS[1].rep; // e.g. from a delivery earlier today
  const r = endDay(s);
  assert.ok(r.events.some(e => e.type === 'rankUp' && e.rank === 1));
  const r2 = endDay(s);
  assert.ok(!r2.events.some(e => e.type === 'rankUp'));
});

test('F5: goods worth less than the rent still means sell first, not game over', () => {
  const s = newState(1);
  s.money = 50;
  s.mineDay.done = true;
  addToStore(s, { kind: 'ore', metal: 'copper', amount: 1 });
  assert.equal(endDay(s).status, 'mustSell');
});

test('F5: not having been to the mine yet is not game over', () => {
  const s = newState(1);
  s.money = 50;
  assert.equal(endDay(s).status, 'mustSell');
});
