import { CONST, TOOLS, RANKS, METALS, MATERIALS, ITEM_TYPES } from './data.js';

export function newState(seed = Date.now()) {
  return {
    version: 1,
    seed: seed >>> 0,
    day: 1,
    money: CONST.START_MONEY,
    rep: 0,
    rankSeen: 0,
    stamina: CONST.STAMINA_MAX,
    fuel: CONST.START_FUEL,
    tools: { pickaxe: 1, lamp: 1, storage: 1 },
    store: [],
    shelf: [],
    orders: [],
    codex: { materials: {}, items: {} },
    pity: 0,
    mineDay: { layer: 1, danger: 0, haul: [], done: false },
    flags: { endingSeen: false, tutorial: {} },
    nextUid: 1,
  };
}

export function storeCap(state) {
  return TOOLS.storage.levels[state.tools.storage - 1].cap;
}

export function storeCount(state) {
  return state.store.length;
}

// force: used when an action replaces items or brings home the day's haul, so nothing is ever dropped.
export function addToStore(state, entry, force = false) {
  if (!force && state.store.length >= storeCap(state)) return false;
  if (entry.uid == null) entry.uid = state.nextUid++;
  state.store.push(entry);
  return true;
}

export function removeFromStore(state, uid) {
  const i = state.store.findIndex(e => e.uid === uid);
  if (i < 0) return null;
  return state.store.splice(i, 1)[0];
}

export function findInStore(state, uid) {
  return state.store.find(e => e.uid === uid) || null;
}

export function saveState(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(CONST.SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadState(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(CONST.SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!isValidState(s)) return null;
    if (typeof s.rankSeen !== 'number') s.rankSeen = 0;
    return s;
  } catch {
    return null;
  }
}

export function rankOf(state) {
  let idx = 0;
  RANKS.forEach((r, i) => { if (state.rep >= r.rep) idx = i; });
  return idx;
}

const isNum = x => typeof x === 'number' && Number.isFinite(x);
function validEntry(e) {
  if (!e || !isNum(e.uid)) return false;
  if (e.kind === 'ore') return !!METALS[e.metal] && isNum(e.amount);
  if (e.kind === 'ingot') return !!MATERIALS[e.material] && isNum(e.purity) && isNum(e.amount);
  if (e.kind === 'item') return !!MATERIALS[e.material] && !!ITEM_TYPES[e.typeId] && isNum(e.value) && isNum(e.hardness) && isNum(e.weight);
  return false;
}
// Checks every field the game reads, so a damaged save starts a new game instead of crashing.
export function isValidState(s) {
  try {
    if (!s || s.version !== 1) return false;
    for (const k of ['seed', 'day', 'money', 'rep', 'stamina', 'fuel', 'pity', 'nextUid']) if (!isNum(s[k])) return false;
    if (!Array.isArray(s.store) || !s.store.every(validEntry)) return false;
    if (!Array.isArray(s.shelf) || !s.shelf.every(e => validEntry(e) && e.kind === 'item')) return false;
    if (!Array.isArray(s.orders) || !s.orders.every(o => o && isNum(o.id) && ITEM_TYPES[o.typeId] && isNum(o.reward) && isNum(o.rep) && isNum(o.deadlineDay))) return false;
    const t = s.tools;
    if (!t || !TOOLS.pickaxe.levels[t.pickaxe - 1] || !TOOLS.lamp.levels[t.lamp - 1] || !TOOLS.storage.levels[t.storage - 1]) return false;
    if (!s.codex || typeof s.codex.materials !== 'object' || typeof s.codex.items !== 'object' || !s.codex.materials || !s.codex.items) return false;
    if (!s.flags || typeof s.flags.tutorial !== 'object' || !s.flags.tutorial) return false;
    const md = s.mineDay;
    if (!md || !isNum(md.layer) || !isNum(md.danger) || !Array.isArray(md.haul) || !md.haul.every(h => h && METALS[h.metal])) return false;
    if (md.wall && (!Array.isArray(md.wall.cells) || !md.wall.cells.every(c => c && (c.content == null || METALS[c.content.metal])))) return false;
    return true;
  } catch {
    return false;
  }
}
