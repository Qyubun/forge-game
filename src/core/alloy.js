import { ALLOYS } from './data.js';
import { findInStore, removeFromStore, addToStore } from './state.js';

export function findAlloy(a, b, ratioOfA) {
  if (a === b) return null;
  for (const al of Object.values(ALLOYS)) {
    let r;
    if (al.a === a && al.b === b) r = ratioOfA;
    else if (al.a === b && al.b === a) r = 1 - ratioOfA;
    else continue;
    const good = r >= al.ratio[0] - 1e-9 && r <= al.ratio[1] + 1e-9;
    return { alloyId: al.id, quality: good ? 'good' : 'dull' };
  }
  return null;
}

export function makeAlloy(state, uidA, uidB, ratioOfA) {
  const A = findInStore(state, uidA), B = findInStore(state, uidB);
  if (!A || !B || uidA === uidB || A.kind !== 'ingot' || B.kind !== 'ingot' || state.fuel <= 0) return null;
  const found = findAlloy(A.material, B.material, ratioOfA);
  if (!found) return null;
  removeFromStore(state, uidA);
  removeFromStore(state, uidB);
  state.fuel -= 1;
  const dull = found.quality === 'dull';
  let purity = (A.purity + B.purity) / 2;
  if (dull) purity *= 0.6;
  const ingot = { kind: 'ingot', material: found.alloyId, purity, amount: Math.ceil((A.amount + B.amount) / 2), dull };
  addToStore(state, ingot, true);
  const discovered = !dull && !state.codex.materials[found.alloyId];
  if (discovered) state.codex.materials[found.alloyId] = { day: state.day };
  return { ...ingot, discovered };
}
