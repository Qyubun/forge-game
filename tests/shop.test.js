import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newState, addToStore } from '../src/core/state.js';
import { createRng } from '../src/core/rng.js';
import { sellPrice, sell, generateOrder, fits, deliver, display, undisplay, buyTool, buyFuel, reachableMaterials } from '../src/core/shop.js';
import { itemStats } from '../src/core/forge.js';
import { ITEM_TYPES, CONST } from '../src/core/data.js';

const item = (o = {}) => ({ kind: 'item', typeId: 'sword', material: 'iron', purity: 1, quality: 0, hardness: 5, weight: 5, element: null, value: 30, ...o });

test('sell prices for ore, ingot and item', () => {
  assert.equal(sellPrice({ kind: 'ore', metal: 'iron', amount: 2 }), 18);
  assert.equal(sellPrice({ kind: 'ingot', material: 'iron', purity: 1, amount: 2 }), 36);
  assert.equal(sellPrice(item()), 30);
});

test('selling twice only pays once', () => {
  const s = newState(1);
  addToStore(s, item());
  const uid = s.store[0].uid;
  assert.equal(sell(s, uid), 30);
  assert.equal(sell(s, uid), 0);
  assert.equal(s.money, 830);
});

test('fits checks hardness boundary', () => {
  const o = { id: 1, typeId: 'sword', minHardness: 5 };
  assert.equal(fits(item(), o), true);
  assert.equal(fits(item({ hardness: 4.9 }), o), false);
  assert.equal(fits(item({ typeId: 'axe' }), o), false);
});

test('fits checks weight and element; star counts as any element', () => {
  assert.equal(fits(item(), { typeId: 'sword', maxWeight: 4 }), false);
  assert.equal(fits(item(), { typeId: 'sword', element: 'fire' }), false);
  assert.equal(fits(item({ element: 'fire' }), { typeId: 'sword', element: 'fire' }), true);
  assert.equal(fits(item({ element: 'star' }), { typeId: 'sword', element: 'ice' }), true);
});

test('deliver pays reward and rep and removes item and order', () => {
  const s = newState(1);
  addToStore(s, item());
  s.orders.push({ id: 77, typeId: 'sword', minHardness: 5, reward: 100, rep: 5, deadlineDay: 4 });
  const r = deliver(s, s.store[0].uid, 77);
  assert.deepEqual(r, { ok: true, reward: 100, rep: 5 });
  assert.equal(s.money, 900);
  assert.equal(s.rep, 5);
  assert.equal(s.orders.length, 0);
  assert.equal(s.store.length, 0);
});

test('deliver rejects a non-fitting item without changes', () => {
  const s = newState(1);
  addToStore(s, item({ hardness: 2 }));
  s.orders.push({ id: 77, typeId: 'sword', minHardness: 5, reward: 100, rep: 5, deadlineDay: 4 });
  assert.equal(deliver(s, s.store[0].uid, 77).ok, false);
  assert.equal(s.money, 800);
  assert.equal(s.store.length, 1);
});

test('shelf holds at most 6 items and frees storage', () => {
  const s = newState(1);
  s.tools.storage = 2;
  for (let i = 0; i < 7; i++) addToStore(s, item());
  const uids = s.store.map(e => e.uid);
  for (let i = 0; i < 6; i++) assert.equal(display(s, uids[i]), true);
  assert.equal(display(s, uids[6]), false);
  assert.equal(s.shelf.length, CONST.SHELF_SLOTS);
  assert.equal(s.store.length, 1);
  assert.equal(undisplay(s, uids[0]), true);
  assert.equal(s.store.length, 2);
});

test('buying tools and fuel', () => {
  const s = newState(1);
  assert.equal(buyTool(s, 'pickaxe'), true);
  assert.equal(s.tools.pickaxe, 2);
  assert.equal(s.money, 600);
  assert.equal(buyTool(s, 'pickaxe'), true);
  assert.equal(buyTool(s, 'pickaxe'), false); // 1500 > 0
  assert.equal(s.money, 0);
  assert.equal(buyFuel(s, 1), false);
  s.money = 40;
  assert.equal(buyFuel(s, 2), true);
  assert.equal(s.fuel, CONST.START_FUEL + 2);
});

test('every generated order is achievable with reachable materials', () => {
  for (const rep of [0, 30, 80, 180, 350, 600]) {
    const s = newState(5);
    s.rep = rep;
    s.tools.lamp = 4;
    const rng = createRng(rep + 1);
    const mats = reachableMaterials(s);
    for (let i = 0; i < 100; i++) {
      const o = generateOrder(s, rng);
      assert.ok(o.reward > 0 && o.rep > 0 && o.deadlineDay >= s.day + 3 && o.deadlineDay <= s.day + 5);
      const ok = mats.some(m => fits({ kind: 'item', typeId: o.typeId, material: m, ...itemStats(m, o.typeId, 1.2, 6, 1, true) }, o));
      assert.ok(ok, JSON.stringify(o));
    }
  }
});

test('rank 0 orders never need deep materials', () => {
  const s = newState(6);
  const mats = reachableMaterials(s);
  assert.ok(!mats.includes('silver') && !mats.includes('gold'));
  assert.ok(mats.includes('bronze'));
});
