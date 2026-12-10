import { MATERIALS, ITEM_TYPES } from './data.js';
import { removeFromStore, addToStore } from './state.js';
import { stateRng } from './rng.js';

const round1 = x => Math.round(x * 10) / 10;

export function createForging(ingot, typeId) {
  return { ingot, typeId, hits: 0, quality: 0, broken: false };
}

// Chance that the NEXT hit (hits+1) breaks the piece.
export function breakChance(f) {
  return 0.05 * Math.max(0, f.hits + 1 - 3);
}

export function hammer(f, timingError, rng) {
  if (f.broken) return { gain: 0, broke: false, warning: false };
  if (rng.next() < breakChance(f)) {
    f.broken = true;
    f.hits += 1;
    return { gain: 0, broke: true, warning: false };
  }
  const e = Math.min(1, Math.max(0, timingError));
  const gain = e <= 0.1 ? 1.2 : Math.max(0, 1 - e);
  f.quality = Math.round((f.quality + gain) * 1000) / 1000;
  f.hits += 1;
  return { gain, broke: false, warning: breakChance(f) >= 0.1 - 1e-9 };
}

export function itemStats(material, typeId, purity, quality, amount, quenchGood) {
  const m = MATERIALS[material], t = ITEM_TYPES[typeId];
  return {
    hardness: round1(m.hard * t.hardMul * (0.6 + 0.4 * purity) * (1 + quality * 0.08)),
    weight: round1(m.weight * t.weightMul),
    element: m.element,
    value: Math.round(m.value * t.valueMul * purity * (1 + quality * 0.15) * (quenchGood ? 1.1 : 1) * (1 + 0.25 * (amount - 1))),
  };
}

export function finishItem(state, f, quenchGood) {
  const { ingot, typeId } = f;
  if (ingot.uid != null) removeFromStore(state, ingot.uid);
  const item = {
    kind: 'item', typeId, material: ingot.material, purity: ingot.purity, quality: f.quality,
    ...itemStats(ingot.material, typeId, ingot.purity, f.quality, ingot.amount || 1, quenchGood),
  };
  addToStore(state, item, true);
  const key = `${ingot.material}:${typeId}`;
  if (!state.codex.items[key]) state.codex.items[key] = { day: state.day };
  return item;
}

export function discardForging(state, f) {
  if (f.ingot.uid != null) removeFromStore(state, f.ingot.uid);
}

export { stateRng };
