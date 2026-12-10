import { CONST, TOOLS, RANKS } from './data.js';

export function newState(seed = Date.now()) {
  return {
    version: 1,
    seed: seed >>> 0,
    day: 1,
    money: CONST.START_MONEY,
    rep: 0,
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

export function addToStore(state, entry) {
  if (state.store.length >= storeCap(state)) return false;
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
    if (!s || s.version !== 1 || !Array.isArray(s.store) || typeof s.money !== 'number') return null;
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
