// Auto-play bot to check balance. Usage: node tools/balance.mjs [seeds=100] [days=60]
import { newState, rankOf, storeCap } from '../src/core/state.js';
import { createRng } from '../src/core/rng.js';
import { generateWall, swing, descend, leaveMine, maxDepth } from '../src/core/mine.js';
import { smelt } from '../src/core/smelt.js';
import { makeAlloy } from '../src/core/alloy.js';
import { createForging, hammer, finishItem, discardForging, itemStats } from '../src/core/forge.js';
import { sell, deliver, fits, display, buyTool, buyFuel, nextToolLevel, sellFromShelf } from '../src/core/shop.js';
import { endDay, ensureOrders, rentFor, codexGoal } from '../src/core/day.js';
import { ALLOYS, ITEM_TYPES, CONST } from '../src/core/data.js';

const SEEDS = +process.argv[2] || 100, DAYS = +process.argv[3] || 60;
const CLUE_PRI = { glint: 3, waterSeep: 2, redStreak: 2, dull: 1, plain: 0 };

function mineDay(s) {
  if (!s.mineDay.wall) generateWall(s, s.mineDay.layer);
  // Head straight down to one layer above the deepest allowed, like a confident player.
  while (s.mineDay.layer < maxDepth(s) - 1 && descend(s)) {}
  for (;;) {
    const w = s.mineDay.wall;
    const targets = w.cells.filter(c => !c.revealed && CLUE_PRI[c.clue] > 0).sort((a, b) => CLUE_PRI[b.clue] - CLUE_PRI[a.clue]);
    let stop = false;
    for (const c of targets) {
      while (!c.revealed) {
        const r = swing(s, w, c.id);
        if (r.caveIn || r.result === 'tired' || r.result === 'full') { stop = true; break; }
        if (r.warning >= 2) { stop = true; break; }
      }
      if (stop) break;
    }
    if (stop || s.mineDay.done) break;
    if (s.mineDay.danger >= 0.2 || !descend(s)) break;
  }
  leaveMine(s);
}

function workshop(s, rng) {
  const need = s.store.filter(e => e.kind === 'ore').length + 2 - s.fuel;
  if (need > 0) buyFuel(s, Math.min(need, Math.floor((s.money - rentFor(s)) / CONST.FUEL_PRICE)));
  // smelt
  for (const ore of s.store.filter(e => e.kind === 'ore')) {
    if (s.fuel <= 0 && s.money >= rentFor(s) + CONST.FUEL_PRICE) buyFuel(s, 1);
    if (s.fuel <= 0) break;
    smelt(s, ore.uid, 0.75 + rng.next() * 0.35);
  }
  // alloys the bot "knows"
  for (const al of Object.values(ALLOYS)) {
    const a = s.store.find(e => e.kind === 'ingot' && e.material === al.a);
    const b = s.store.find(e => e.kind === 'ingot' && e.material === al.b);
    if (a && b && s.fuel > 0 && (!al.hidden || rng.next() < 0.3)) makeAlloy(s, a.uid, b.uid, (al.ratio[0] + al.ratio[1]) / 2);
  }
  // forge
  for (const ing of s.store.filter(e => e.kind === 'ingot')) {
    let typeId = rng.pick(Object.keys(ITEM_TYPES));
    for (const o of s.orders) {
      const st = itemStats(ing.material, o.typeId, ing.purity, 4, ing.amount, true);
      if (fits({ kind: 'item', typeId: o.typeId, ...st }, o)) { typeId = o.typeId; break; }
    }
    const f = createForging(ing, typeId);
    const want = 3 + Math.floor(rng.next() * 3);
    while (f.hits < want && !f.broken) hammer(f, rng.next() * 0.45, rng);
    if (f.broken) discardForging(s, f); else finishItem(s, f, rng.next() < 0.6);
  }
}

function shop(s) {
  for (const it of s.store.filter(e => e.kind === 'item')) {
    const o = s.orders.find(o => fits(it, o));
    if (o) deliver(s, it.uid, o.id);
  }
  for (const it of s.store.filter(e => e.kind === 'item')) {
    if (s.shelf.length < 3 && ALLOYS[it.material]) display(s, it.uid);
  }
  for (const e of s.store.filter(e => e.kind === 'item' || e.kind === 'ore')) sell(s, e.uid);
  for (const id of ['lamp', 'pickaxe', 'storage']) {
    const n = nextToolLevel(s, id);
    if (n && s.money - n.price > rentFor(s) * 3 + 100) buyTool(s, id);
  }
  if (s.fuel < 4 && s.money > rentFor(s) + 200) buyFuel(s, 4);
}

const res = [];
for (let seed = 1; seed <= SEEDS; seed++) {
  const s = newState(seed * 7919);
  const rng = createRng(seed);
  ensureOrders(s);
  let over = null, rank2 = null, rank5 = null, mats20 = null;
  for (let d = 1; d <= DAYS; d++) {
    mineDay(s); workshop(s, rng); shop(s);
    let r = endDay(s);
    if (r.status === 'mustSell') {
      for (const e of [...s.store]) sell(s, e.uid);
      for (const e of [...s.shelf]) sellFromShelf(s, e.uid);
      r = endDay(s);
    }
    if (r.status !== 'ok') { over = s.day; break; }
    if (rank2 == null && rankOf(s) >= 2) rank2 = s.day;
    if (rank5 == null && rankOf(s) >= 5) rank5 = s.day;
    if (s.day === 20) { mats20 = codexGoal().filter(id => s.codex.materials[id]).length; if (process.env.DBG && seed < 4) console.log('day20', Object.keys(s.codex.materials).join(','), 'rank', rankOf(s), 'lamp', s.tools.lamp, 'depth', maxDepth(s)); }
  }
  res.push({ over, rank2, rank5, mats20, money: s.money, day: s.day });
}
const med = a => { const v = a.filter(x => x != null).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };
const pct = (n) => Math.round(n / res.length * 100) + '%';
console.log(`seeds ${SEEDS}, days ${DAYS}`);
console.log('game over by day 10 :', pct(res.filter(r => r.over && r.over <= 10).length), '(target < 5%)');
console.log('game over ever      :', pct(res.filter(r => r.over).length));
console.log('腕利き reached (med) :', med(res.map(r => r.rank2)), 'days (target 6-12), reached', pct(res.filter(r => r.rank2).length));
console.log('王都の名工 (med)      :', med(res.map(r => r.rank5)), 'days (target 35-60), reached', pct(res.filter(r => r.rank5).length));
console.log('materials @ day 20  :', med(res.map(r => r.mats20)), '(target 7-11)');
console.log('final money (med)   :', med(res.map(r => r.money)));
