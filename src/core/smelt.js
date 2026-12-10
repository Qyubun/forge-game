import { MATERIALS } from './data.js';
import { removeFromStore, findInStore, addToStore } from './state.js';

export const SMELT_SECONDS = 6;
export const PUMP_HEAT = 8;
export const COOL_PER_SEC = 6;

export function createFurnace(metalId) {
  return { metalId, temp: 0, elapsed: 0, inRange: 0, over: 0, done: false };
}

export function pump(f) {
  f.temp = Math.min(100, f.temp + PUMP_HEAT);
}

export function tickFurnace(f, dt) {
  if (f.done) return;
  f.temp = Math.max(0, f.temp - COOL_PER_SEC * dt);
  const step = Math.min(dt, SMELT_SECONDS - f.elapsed);
  const [lo, hi] = MATERIALS[f.metalId].melt;
  if (f.temp >= lo && f.temp <= hi) f.inRange += step;
  else if (f.temp > hi) f.over += step;
  f.elapsed += step;
  if (f.elapsed >= SMELT_SECONDS - 1e-9) f.done = true;
}

export function purityOf(f) {
  const p = 0.5 + 0.7 * f.inRange / SMELT_SECONDS - 0.3 * f.over / SMELT_SECONDS;
  return Math.min(1.2, Math.max(0.5, Math.round(p * 1000) / 1000));
}

export function smelt(state, oreUid, purity) {
  const ore = findInStore(state, oreUid);
  if (!ore || ore.kind !== 'ore' || state.fuel <= 0) return null;
  removeFromStore(state, oreUid);
  state.fuel -= 1;
  const ingot = { kind: 'ingot', material: ore.metal, purity, amount: ore.amount };
  addToStore(state, ingot, true);
  return ingot;
}
