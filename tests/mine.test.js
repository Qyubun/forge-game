import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newState } from '../src/core/state.js';
import { createRng } from '../src/core/rng.js';
import { METALS, CONST } from '../src/core/data.js';
import { generateWall, swing, descend, leaveMine, maxDepth, rollOre } from '../src/core/mine.js';
import { stubRng } from './helpers.js';

function wallWith(state, cells) {
  const w = { layer: state.mineDay.layer, cells };
  state.mineDay.wall = w;
  return w;
}

test('wall has 12 cells', () => {
  const s = newState(1);
  const w = generateWall(s, 1);
  assert.equal(w.cells.length, 12);
  assert.equal(w.layer, 1);
});

test('layer 1 never contains silver or better', () => {
  const s = newState(2);
  for (let i = 0; i < 1000; i++) {
    for (const c of generateWall(s, 1).cells) {
      if (c.content) assert.ok(METALS[c.content.metal].minLayer <= 1, c.content.metal);
    }
  }
});

test('lamp lv4 clue accuracy on ore cells is about 0.92', () => {
  const s = newState(3);
  s.tools.lamp = 4;
  let ore = 0, hit = 0;
  for (let i = 0; i < 1000; i++) {
    for (const c of generateWall(s, 5).cells) {
      if (!c.content) continue;
      ore++;
      if (c.clue === METALS[c.content.metal].clue) hit++;
    }
  }
  const rate = hit / ore;
  assert.ok(rate >= 0.85 && rate <= 0.99, String(rate));
});

test('hp 2 cell takes two swings at power 1 and yields ore', () => {
  const s = newState(4);
  const w = wallWith(s, [{ id: 0, hp: 2, content: { metal: 'iron', amount: 2 }, clue: 'redStreak', revealed: false }]);
  const r1 = swing(s, w, 0, stubRng([0.99]));
  assert.equal(r1.result, 'crack');
  const r2 = swing(s, w, 0, stubRng([0.99]));
  assert.equal(r2.result, 'break');
  assert.deepEqual(r2.gained, { metal: 'iron', amount: 2 });
  assert.equal(s.mineDay.haul.length, 1);
  assert.equal(s.stamina, 28);
});

test('swing on a broken cell is blocked', () => {
  const s = newState(4);
  const w = wallWith(s, [{ id: 0, hp: 1, content: null, clue: 'plain', revealed: false }]);
  swing(s, w, 0, stubRng([0.99]));
  assert.equal(swing(s, w, 0, stubRng([0.99])).result, 'blocked');
});

test('no stamina means tired and no stamina loss', () => {
  const s = newState(5);
  s.stamina = 0;
  const w = wallWith(s, [{ id: 0, hp: 1, content: null, clue: 'plain', revealed: false }]);
  assert.equal(swing(s, w, 0, stubRng([0.99])).result, 'tired');
  assert.equal(s.stamina, 0);
});

test('full storage blocks swinging without stamina cost', () => {
  const s = newState(6);
  for (let i = 0; i < 9; i++) s.store.push({ uid: 100 + i, kind: 'ore', metal: 'tin', amount: 1 });
  s.mineDay.haul.push({ kind: 'ore', metal: 'tin', amount: 1 });
  const w = wallWith(s, [{ id: 0, hp: 1, content: { metal: 'iron', amount: 1 }, clue: 'plain', revealed: false }]);
  assert.equal(swing(s, w, 0, stubRng([0.99])).result, 'full');
  assert.equal(s.stamina, 30);
  assert.equal(w.cells[0].hp, 1);
});

test('danger below safe line never caves in', () => {
  const s = newState(7);
  s.mineDay.danger = CONST.DANGER_SAFE - CONST.DANGER_PER_SWING_PER_LAYER;
  const w = wallWith(s, [{ id: 0, hp: 3, content: null, clue: 'plain', revealed: false }]);
  const r = swing(s, w, 0, stubRng([0]));
  assert.equal(r.caveIn, false);
});

test('high danger with roll 0 caves in and loses half the haul', () => {
  const s = newState(8);
  s.mineDay.danger = 0.40;
  for (let i = 0; i < 4; i++) s.mineDay.haul.push({ kind: 'ore', metal: 'tin', amount: 1 });
  const w = wallWith(s, [{ id: 0, hp: 3, content: null, clue: 'plain', revealed: false }]);
  const r = swing(s, w, 0, stubRng([0]));
  assert.equal(r.caveIn, true);
  assert.equal(s.mineDay.haul.length, 2);
  assert.equal(s.mineDay.done, true);
  assert.equal(r.warning, 2);
});

test('warning levels follow danger', () => {
  const s = newState(9);
  s.mineDay.danger = Math.round((CONST.DANGER_SAFE - CONST.DANGER_PER_SWING_PER_LAYER * 5) * 1e6) / 1e6;
  const w = wallWith(s, [{ id: 0, hp: 9, content: null, clue: 'plain', revealed: false }]);
  s.mineDay.layer = 5; w.layer = 5;
  const r = swing(s, w, 0, stubRng([0.99]));
  assert.equal(r.warning, 1); // one layer-5 swing lands exactly on DANGER_SAFE
});

test('maxDepth is min of rank depth and lamp depth', () => {
  const s = newState(10);
  s.tools.lamp = 4;
  assert.equal(maxDepth(s), 2);
  s.rep = 80; s.tools.lamp = 1;
  assert.equal(maxDepth(s), 3);
});

test('descend stops at max depth', () => {
  const s = newState(11);
  s.rep = 80;
  s.mineDay.layer = 2;
  assert.ok(descend(s));
  assert.equal(s.mineDay.layer, 3);
  assert.equal(descend(s), null);
  assert.equal(s.mineDay.layer, 3);
});

test('pity raises chance of rare ore', () => {
  const count = (pity) => {
    const s = newState(12);
    s.pity = pity;
    const rng = createRng(99);
    let silver = 0;
    for (let i = 0; i < 10000; i++) if (rollOre(s, 3, rng).metal === 'silver') silver++;
    return silver;
  };
  assert.ok(count(3) > count(0) * 1.15);
});

test('breaking rare ore resets pity, common ore increments it', () => {
  const s = newState(13);
  const w = wallWith(s, [
    { id: 0, hp: 1, content: { metal: 'tin', amount: 1 }, clue: 'dull', revealed: false },
    { id: 1, hp: 1, content: { metal: 'silver', amount: 1 }, clue: 'waterSeep', revealed: false },
  ]);
  swing(s, w, 0, stubRng([0.99]));
  assert.equal(s.pity, 1);
  swing(s, w, 1, stubRng([0.99]));
  assert.equal(s.pity, 0);
});

test('leaveMine moves haul into store', () => {
  const s = newState(14);
  s.mineDay.haul.push({ kind: 'ore', metal: 'iron', amount: 1 });
  const h = leaveMine(s);
  assert.equal(h.length, 1);
  assert.equal(s.store.length, 1);
  assert.equal(s.mineDay.haul.length, 0);
  assert.equal(s.mineDay.done, true);
});

test('F1: leaveMine never drops ore even when storage is over capacity', () => {
  const s = newState(15);
  for (let i = 0; i < 10; i++) s.store.push({ uid: 200 + i, kind: 'ore', metal: 'tin', amount: 1 });
  s.mineDay.haul.push({ kind: 'ore', metal: 'iron', amount: 1 }, { kind: 'ore', metal: 'gold', amount: 1 });
  leaveMine(s);
  assert.equal(s.store.length, 12);
  assert.equal(s.mineDay.haul.length, 0);
});
