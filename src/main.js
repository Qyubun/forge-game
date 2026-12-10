import { createWorld } from './scenes/world.js';
import { createAudio } from './fx/audio.js';
import { createJuice } from './fx/juice.js';
import { createHud, h } from './ui/hud.js';
import { newState, loadState, saveState, rankOf, isValidState } from './core/state.js';
import { RANKS } from './core/data.js';
import { ensureOrders, recoverHaul } from './core/day.js';
import { codexBody } from './ui/codex.js';
import { createMineScene } from './scenes/mineScene.js';
import { createWorkshopScene, createFurnaceScene } from './scenes/furnaceScene.js';
import { createAlloyScene } from './scenes/alloyScene.js';
import { createAnvilScene } from './scenes/anvilScene.js';
import { addToStore } from './core/state.js';
import { createShopScene } from './scenes/shopScene.js';

const params = new URLSearchParams(location.search);
const hotData = window.claude?.hot?.data;
let state = (!params.has('fresh') && ((isValidState(hotData) && hotData) || loadState())) || newState((Math.random() * 2 ** 32) >>> 0);
try { window.claude?.hot?.snapshot?.(() => state); } catch {}
if (state.mineDay.done) recoverHaul(state); // e.g. reloaded during a cave-in
ensureOrders(state);

const canvas = document.getElementById('view');
let world;
try {
  world = createWorld(canvas);
} catch (e) {
  document.getElementById('boot').textContent = 'この端末やブラウザでは3D表示（WebGL）が使えないため、遊べません。別のブラウザで開いてみてください。';
  throw e;
}
const audio = createAudio();
const juice = createJuice(world);
const hud = createHud(audio);

const ctx = {
  world, audio, juice, hud,
  getState: () => state,
  setState: s => { state = s; refreshTop(); },
  save: () => saveState(state),
  refresh: () => refreshTop(),
  goto: (name, p) => goto(name, p),
  debug: {},
};

ctx.openCodex = () => hud.modal({ title: '📖 図鑑', body: codexBody(state), buttons: ['閉じる'] });
ctx.restart = () => { state = newState((Math.random() * 2 ** 32) >>> 0); ensureOrders(state); saveState(state); refreshTop(); goto('mine'); };

const scenes = {};
const register = (name, s) => { scenes[name] = s; };
register('mine', createMineScene(ctx));
register('workshop', createWorkshopScene(ctx));
register('furnace', createFurnaceScene(ctx));
register('alloy', createAlloyScene(ctx));
register('anvil', createAnvilScene(ctx));
register('shop', createShopScene(ctx));
ctx.register = register;

let current = null, currentName = null, switching = false;

function navTab(name, label) {
  const mineClosed = name === 'mine' && state.mineDay.done;
  const b = hud.btn(mineClosed ? '鉱山（明日）' : label, () => goto(name), { disabled: mineClosed && currentName !== 'mine' });
  if (navGroup(currentName) === name) b.classList.add('on');
  return b;
}
function navGroup(n) { return ['furnace', 'alloy', 'anvil', 'workshop'].includes(n) ? 'workshop' : n; }
function refreshNav() {
  hud.setNav([navTab('mine', '⛏ 鉱山'), navTab('workshop', '🔥 工房'), navTab('shop', '🏪 店')]);
}

function refreshTop() {
  const r = RANKS[rankOf(state)];
  const stat = (label, val) => h('span', { class: 'stat' }, label, h('b', {}, val));
  hud.setTop([
    stat('📅', `${state.day}日`),
    stat('💰', state.money.toLocaleString()),
    stat('⭐', `${r.name} ${state.rep}`),
    stat('💪', `${state.stamina}`),
    stat('🪵', `${state.fuel}`),
    h('span', { class: 'spacer' }),
    hud.btn('📖', () => ctx.openCodex && ctx.openCodex(), { title: '図鑑' }),
    hud.btn(audio.muted ? '🔇' : '🔊', () => { audio.toggleMute(); refreshTop(); }, { title: '音' }),
  ].map(e => { if (e.tagName === 'BUTTON') e.classList.add('iconbtn'); return e; }));
  refreshNav();
}

async function goto(name, p) {
  if (switching || !scenes[name]) return;
  switching = true;
  hud.lock(true);
  hud.tip(null);
  try {
    if (current) current.exit();
    current = scenes[name];
    currentName = name;
    refreshTop();
    const move = world.moveTo(current.view || name);
    current.enter(p);
    await move;
    state && saveState(state);
  } finally {
    hud.lock(false);
    switching = false;
  }
}

// Pointer input → current scene
const pointer = fn => ev => {
  audio.unlock();
  if (hud.locked || hud.modalOpen || !current || !current[fn]) return;
  current[fn](ev);
};
canvas.addEventListener('pointerdown', pointer('onPointerDown'));
canvas.addEventListener('pointermove', pointer('onPointerMove'));
window.addEventListener('pointerup', pointer('onPointerUp'));
document.addEventListener('visibilitychange', () => { if (document.hidden) saveState(state); });

// Keep the 3D action above the bottom panel on portrait screens.
const panelEl = document.getElementById('panel');
const syncInset = () => world.setBottomInset(window.innerWidth < window.innerHeight ? panelEl.offsetHeight : 0);
new ResizeObserver(syncInset).observe(panelEl);
window.addEventListener('resize', syncInset);

let last = performance.now();
function loop(now) {
  const real = Math.min(0.05, (now - last) / 1000);
  last = now;
  const dt = juice.update(real);
  if (current) current.update(dt, real);
  world.render(juice.shakeOffset());
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__game = {
  ready: false,
  getState: () => state,
  scene: () => currentName,
  goto,
  debug: ctx.debug,
};
ctx.debug.setState = patch => { Object.assign(state, patch); refreshTop(); };
ctx.debug.addStore = entry => { addToStore(state, entry); refreshTop(); return entry.uid; };
ctx.debug.refreshPanel = () => current && current.refreshPanel && current.refreshPanel();

const start = state.mineDay.done ? 'workshop' : 'mine';
await world.moveTo(start, 0);
await goto(start);
document.getElementById('boot').classList.add('gone');
window.__game.ready = true;
