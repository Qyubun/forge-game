import { RANKS, CONST, METALS, ALLOYS, ITEM_TYPES } from './data.js';
import { rankOf } from './state.js';
import { stateRng } from './rng.js';
import { sellPrice, generateOrder } from './shop.js';

export function rentFor(state) {
  return RANKS[rankOf(state)].rent;
}

export function liquidValue(state) {
  return [...state.store, ...state.shelf].reduce((s, e) => s + sellPrice(e), 0);
}

export function ensureOrders(state, rng = stateRng(state)) {
  state.orders = state.orders.filter(o => o.deadlineDay >= state.day);
  while (state.orders.length < CONST.ORDER_SLOTS) state.orders.push(generateOrder(state, rng));
}

function shelfRep(e) {
  if (e.material === 'starIron') return 5;
  return ALLOYS[e.material] ? 2 : 1;
}

export function endDay(state, rng = stateRng(state)) {
  const rent = rentFor(state);
  if (state.money < rent) {
    return { status: state.money + liquidValue(state) >= rent ? 'mustSell' : 'gameOver', rent, events: [] };
  }
  const events = [];
  const rankBefore = rankOf(state);
  state.money -= rent;
  const rep = state.shelf.reduce((s, e) => s + shelfRep(e), 0);
  state.rep += rep;
  if (rep) events.push({ type: 'shelfRep', rep });
  state.day += 1;
  state.stamina = CONST.STAMINA_MAX;
  state.mineDay = { layer: 1, danger: 0, haul: [], done: false };
  ensureOrders(state, rng);
  if (rankOf(state) > rankBefore) events.push({ type: 'rankUp', rank: rankOf(state) });
  return { status: 'ok', rent, events };
}

export function codexGoal() {
  return [...Object.keys(METALS).filter(id => !METALS[id].legendary), ...Object.keys(ALLOYS)];
}

export function checkEnding(state) {
  if (state.flags.endingSeen) return null;
  if (rankOf(state) >= RANKS.length - 1) return 'rank';
  const mats = codexGoal().every(id => state.codex.materials[id]);
  const types = Object.keys(ITEM_TYPES).every(t => Object.keys(state.codex.items).some(k => k.endsWith(':' + t)));
  return mats && types ? 'codex' : null;
}
