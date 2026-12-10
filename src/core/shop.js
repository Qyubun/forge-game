import { METALS, ALLOYS, MATERIALS, ITEM_TYPES, TOOLS, CONST } from './data.js';
import { findInStore, removeFromStore, addToStore, storeCount, storeCap, rankOf } from './state.js';
import { stateRng } from './rng.js';
import { itemStats } from './forge.js';
import { maxDepth } from './mine.js';

export { rankOf };

const round1 = x => Math.round(x * 10) / 10;

export function sellPrice(e) {
  if (e.kind === 'ore') return Math.round(METALS[e.metal].value * e.amount * 0.3);
  if (e.kind === 'ingot') return Math.round(MATERIALS[e.material].value * e.amount * e.purity * 0.6);
  return e.value;
}

export function sell(state, uid) {
  const e = removeFromStore(state, uid);
  if (!e) return 0;
  const p = sellPrice(e);
  state.money += p;
  return p;
}

// Materials a player could obtain with the current rank and lamp (no legendary).
export function reachableMaterials(state) {
  const depth = maxDepth(state);
  const metals = Object.values(METALS).filter(m => !m.legendary && m.minLayer <= depth).map(m => m.id);
  const alloys = Object.values(ALLOYS).filter(a => !a.hidden && metals.includes(a.a) && metals.includes(a.b)).map(a => a.id);
  return [...metals, ...alloys];
}

export function generateOrder(state, rng = stateRng(state)) {
  const mats = reachableMaterials(state);
  const material = rng.pick(mats);
  const typeId = rng.pick(Object.keys(ITEM_TYPES));
  const exp = itemStats(material, typeId, 0.9, 3, 1, false);
  const order = { id: state.nextUid++, typeId, reward: Math.max(20, Math.round(exp.value * 2)), rep: CONST.ORDER_REP_BASE + rankOf(state) * CONST.ORDER_REP_PER_RANK, deadlineDay: state.day + rng.int(3, 5) };
  const m = MATERIALS[material];
  const kinds = ['hard', 'weight'];
  if (m.element) kinds.push('element');
  const n = rng.next() < 0.5 ? 1 : 2;
  for (let i = 0; i < n && kinds.length; i++) {
    const k = kinds.splice(Math.floor(rng.next() * kinds.length), 1)[0];
    if (k === 'hard') order.minHardness = round1(exp.hardness * (0.8 + rng.next() * 0.3));
    if (k === 'weight') order.maxWeight = exp.weight;
    if (k === 'element') order.element = m.element;
  }
  if (order.minHardness == null && order.maxWeight == null && order.element == null) order.minHardness = round1(exp.hardness * 0.8);
  return order;
}

export function fits(item, o) {
  if (!item || item.kind !== 'item' || item.typeId !== o.typeId) return false;
  if (o.minHardness != null && item.hardness < o.minHardness) return false;
  if (o.maxWeight != null && item.weight > o.maxWeight) return false;
  if (o.element != null && item.element !== o.element && item.element !== 'star') return false;
  return true;
}

export function deliver(state, uid, orderId) {
  const item = findInStore(state, uid);
  const oi = state.orders.findIndex(o => o.id === orderId);
  if (oi < 0 || !fits(item, state.orders[oi])) return { ok: false, reward: 0, rep: 0 };
  const o = state.orders.splice(oi, 1)[0];
  removeFromStore(state, uid);
  state.money += o.reward;
  state.rep += o.rep;
  return { ok: true, reward: o.reward, rep: o.rep };
}

export function display(state, uid) {
  const item = findInStore(state, uid);
  if (!item || item.kind !== 'item' || state.shelf.length >= CONST.SHELF_SLOTS) return false;
  state.shelf.push(removeFromStore(state, uid));
  return true;
}

export function undisplay(state, uid) {
  const i = state.shelf.findIndex(e => e.uid === uid);
  if (i < 0 || storeCount(state) >= storeCap(state)) return false;
  addToStore(state, state.shelf.splice(i, 1)[0]);
  return true;
}

export function sellFromShelf(state, uid) {
  const i = state.shelf.findIndex(e => e.uid === uid);
  if (i < 0) return 0;
  const e = state.shelf.splice(i, 1)[0];
  state.money += e.value;
  return e.value;
}

export function nextToolLevel(state, toolId) {
  return TOOLS[toolId].levels[state.tools[toolId]] || null;
}

export function buyTool(state, toolId) {
  const next = nextToolLevel(state, toolId);
  if (!next || state.money < next.price) return false;
  state.money -= next.price;
  state.tools[toolId] += 1;
  return true;
}

export function buyFuel(state, n = 1) {
  const cost = CONST.FUEL_PRICE * n;
  if (n <= 0 || state.money < cost) return false;
  state.money -= cost;
  state.fuel += n;
  return true;
}
