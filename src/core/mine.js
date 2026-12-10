import { METALS, TOOLS, RANKS, CONST, CLUES } from './data.js';
import { stateRng } from './rng.js';
import { addToStore, storeCount, storeCap, rankOf } from './state.js';

export function maxDepth(state) {
  return Math.min(RANKS[rankOf(state)].depth, TOOLS.lamp.levels[state.tools.lamp - 1].depth);
}

function pityMul(state) {
  return 1 + Math.min(state.pity * CONST.PITY_STEP, CONST.PITY_CAP);
}

export function rollOre(state, layer, rng = stateRng(state)) {
  const entries = Object.values(METALS)
    .filter(m => !m.legendary && m.minLayer <= layer)
    .map(m => {
      let w = (1 / Math.sqrt(m.value)) * (1 + 0.15 * (layer - m.minLayer));
      if (m.value >= CONST.RARE_VALUE) w *= pityMul(state);
      return { w, value: m.id };
    });
  let metal = rng.weighted(entries);
  if (layer >= METALS.starIron.minLayer && rng.next() < CONST.STAR_IRON_CHANCE) metal = 'starIron';
  return { metal, amount: rng.int(1, 3) };
}

function clueFor(content, accuracy, rng) {
  if (!content) {
    if (rng.next() < 0.7) return 'plain';
    return rng.pick(CLUES.filter(c => c !== 'plain'));
  }
  const truth = METALS[content.metal].clue;
  if (rng.next() < accuracy) return truth;
  return rng.pick(CLUES.filter(c => c !== truth));
}

export function generateWall(state, layer, rng = stateRng(state)) {
  const accuracy = TOOLS.lamp.levels[state.tools.lamp - 1].accuracy;
  const cells = [];
  for (let id = 0; id < 12; id++) {
    const content = rng.next() < CONST.EMPTY_CHANCE ? null : rollOre(state, layer, rng);
    const hp = content ? Math.ceil(METALS[content.metal].hard / 2) : 1;
    cells.push({ id, hp, maxHp: hp, content, clue: clueFor(content, accuracy, rng), revealed: false });
  }
  const wall = { layer, cells };
  state.mineDay.wall = wall;
  return wall;
}

function warningLevel(d) {
  return d >= 0.30 ? 2 : d >= CONST.DANGER_SAFE ? 1 : 0;
}

export function swing(state, wall, cellId, rng = stateRng(state)) {
  const md = state.mineDay;
  const cell = wall.cells.find(c => c.id === cellId);
  const base = { cell, caveIn: false, warning: warningLevel(md.danger) };
  if (!cell || cell.revealed || md.done) return { ...base, result: 'blocked' };
  if (state.stamina <= 0) return { ...base, result: 'tired' };
  if (storeCount(state) + md.haul.length >= storeCap(state)) return { ...base, result: 'full' };

  state.stamina -= 1;
  md.danger = Math.round((md.danger + CONST.DANGER_PER_SWING_PER_LAYER * wall.layer) * 1e6) / 1e6;
  const power = TOOLS.pickaxe.levels[state.tools.pickaxe - 1].power;
  cell.hp = Math.max(0, cell.hp - power);

  const out = { ...base, result: 'crack' };
  if (cell.hp === 0) {
    cell.revealed = true;
    out.result = 'break';
    if (cell.content) {
      out.gained = { ...cell.content };
      md.haul.push({ kind: 'ore', metal: cell.content.metal, amount: cell.content.amount });
      state.pity = METALS[cell.content.metal].value >= CONST.RARE_VALUE ? 0 : state.pity + 1;
    }
  }

  out.warning = warningLevel(md.danger);
  const p = Math.max(0, md.danger - CONST.DANGER_SAFE);
  if (rng.next() < p) {
    out.caveIn = true;
    const lose = Math.floor(md.haul.length * CONST.CAVEIN_LOSS);
    out.lost = [];
    for (let i = 0; i < lose; i++) out.lost.push(md.haul.splice(Math.floor(rng.next() * md.haul.length), 1)[0]);
    md.done = true;
  }
  return out;
}

export function descend(state, rng = stateRng(state)) {
  const md = state.mineDay;
  if (md.done || md.layer + 1 > maxDepth(state)) return null;
  md.layer += 1;
  return generateWall(state, md.layer, rng);
}

export function leaveMine(state) {
  const md = state.mineDay;
  const haul = md.haul.splice(0);
  for (const h of haul) {
    addToStore(state, h, true);
    if (!state.codex.materials[h.metal]) state.codex.materials[h.metal] = { day: state.day };
  }
  md.done = true;
  return haul;
}
