import * as THREE from 'three';
import { toon, cyl } from './world.js';
import { METALS, CONST } from '../core/data.js';
import { createFurnace, pump, tickFurnace, purityOf, smelt } from '../core/smelt.js';
import { buyFuel } from '../core/shop.js';
import { storeCap } from '../core/state.js';
import { itemCard, entryName } from '../ui/items.js';
import { tween, easeOutBack, easeInOutCubic, sleep } from '../fx/tween.js';

// ---------- Workshop hub ----------
export function createWorkshopScene(ctx) {
  const { hud } = ctx;
  let sel = null;

  function render() {
    const s = ctx.getState();
    if (sel && !s.store.find(e => e.uid === sel)) sel = null;
    const e = s.store.find(x => x.uid === sel);
    const groups = ['ore', 'ingot', 'item'];
    const list = hud.h('div', { class: 'list' },
      s.store.slice().sort((a, b) => groups.indexOf(a.kind) - groups.indexOf(b.kind))
        .map(x => itemCard(x, { selected: x.uid === sel, onClick: () => { sel = x.uid === sel ? null : x.uid; render(); } })));
    const actions = [];
    if (e?.kind === 'ore') actions.push(hud.btn(`🔥 溶かす（燃料1）`, () => ctx.goto('furnace', { uid: e.uid }), { primary: true, disabled: s.fuel <= 0 }));
    if (e?.kind === 'ingot') actions.push(hud.btn('🔨 鍛える', () => ctx.goto('anvil', { uid: e.uid }), { primary: true }));
    if (e?.kind === 'item') actions.push(hud.btn('🏪 店で売る・納める', () => ctx.goto('shop')));
    actions.push(hud.btn('⚗ 合金', () => ctx.goto('alloy'), { disabled: s.store.filter(x => x.kind === 'ingot').length < 2 }));
    actions.push(hud.btn(`燃料を買う（${CONST.FUEL_PRICE}）`, () => { if (buyFuel(s, 1)) { ctx.audio.play('coin'); ctx.refresh(); render(); } else hud.toast('お金が足りない', 'bad'); }));
    hud.panel(
      hud.h('h2', {}, '🔥 工房', hud.h('small', {}, `倉庫 ${s.store.length}/${storeCap(s)}・燃料 ${s.fuel}`)),
      s.store.length ? list : hud.h('p', { class: 'info' }, '倉庫は空っぽ。鉱山で鉱石を掘ってこよう。'),
      hud.h('p', { class: 'info' }, e ? `選択中：${entryName(e)}` : '品物を選ぶと、できることが出てくる。'),
      hud.h('div', { class: 'row' }, actions),
    );
  }

  return {
    view: 'workshop',
    refreshPanel: render,
    enter() {
      render();
      const s = ctx.getState();
      if (!s.flags.tutorial.workshop) { s.flags.tutorial.workshop = true; hud.tip('鉱石は炉で溶かしてインゴットに。インゴットは金床で鍛えて武具にする。2種類のインゴットを混ぜると合金になることも。'); }
    },
    exit() { hud.tip(null); }, update() {},
  };
}

// ---------- Furnace ----------
const HEAT_COLORS = [[0, 0x3a2a22], [30, 0x8a1a08], [50, 0xe04a10], [70, 0xffa020], [85, 0xfff07a], [100, 0xffffff]];
function heatColor(t) {
  let a = HEAT_COLORS[0], b = HEAT_COLORS[HEAT_COLORS.length - 1];
  for (let i = 0; i < HEAT_COLORS.length - 1; i++) if (t >= HEAT_COLORS[i][0] && t <= HEAT_COLORS[i + 1][0]) { a = HEAT_COLORS[i]; b = HEAT_COLORS[i + 1]; break; }
  const k = (t - a[0]) / Math.max(1, b[0] - a[0]);
  return new THREE.Color(a[1]).lerp(new THREE.Color(b[1]), k);
}

export function createFurnaceScene(ctx) {
  const { world, hud, audio, juice } = ctx;
  const ws = world.places.workshop;
  const { fireMouth, fireLight, bellows } = ws.userData;
  const crucible = new THREE.Group();
  const pot = cyl(0.22, 0.16, 0.3, toon(0x55504a), 14); crucible.add(pot);
  const melt = cyl(0.19, 0.19, 0.04, toon(0x3a2a22, { emissive: 0x000000 }), 14); melt.position.y = 0.13; crucible.add(melt);
  crucible.visible = false;
  ws.add(crucible);
  let f = null, ore = null, started = false, finished = false, gaugeEls = null, t = 0;

  function renderPanel() {
    const m = METALS[ore.metal];
    const [lo, hi] = m.melt;
    const zone = hud.h('div', { class: 'zone', style: { left: lo + '%', width: (hi - lo) + '%' } });
    const fill = hud.h('div', { class: 'fill', style: { width: '0%' } });
    const needle = hud.h('div', { class: 'needle', style: { left: '0%' } });
    const timeFill = hud.h('div', { class: 'fill', style: { width: '0%', background: 'linear-gradient(90deg,#8fd694,#8fd694)' } });
    const info = hud.h('p', { class: 'info' }, `${m.name}鉱石 ×${ore.amount}。緑の範囲に温度を保つと純度が上がる。熱しすぎに注意。`);
    gaugeEls = { fill, needle, timeFill, info };
    const pumpBtn = hud.btn('💨 ふいごを押す', () => doPump(), { primary: true, big: true });
    pumpBtn.addEventListener('pointerdown', () => ctx.audio.unlock());
    hud.panel(
      hud.h('h2', {}, '🔥 炉', hud.h('small', {}, '6秒間の勝負')),
      hud.h('div', { class: 'gauge' }, zone, fill, needle),
      hud.h('div', { class: 'gauge', style: { height: '6px' } }, timeFill),
      info,
      hud.h('div', { class: 'row' }, pumpBtn),
    );
  }

  function doPump() {
    if (!f || f.done) return;
    started = true;
    pump(f);
    audio.play('bellows');
    tween(0, 1, 0.25, null, v => { const k = Math.sin(v * Math.PI); bellows.top.position.y = 0.32 - k * 0.18; bellows.leather.scale.y = 1 - k * 0.6; bellows.leather.position.y = 0.16 - k * 0.09; });
    const mouthPos = ws.localToWorld(new THREE.Vector3(-2.6, 0.95, -0.15));
    juice.sparks(mouthPos, 10, 0xffa040);
  }

  async function complete() {
    finished = true;
    const s = ctx.getState();
    const purity = purityOf(f);
    const ingot = smelt(s, ore.uid, purity);
    if (!ingot) { hud.toast('燃料がない', 'bad'); ctx.goto('workshop'); return; }
    ctx.refresh();
    audio.play('pour');
    // Pull the crucible out and show the result
    await tween(0, 1, 0.5, easeInOutCubic, v => { crucible.position.set(-2.6, 0.95 + v * 0.4, -0.5 + v * 1.4); });
    juice.glow(crucible.getWorldPosition(new THREE.Vector3()), 20, METALS[ore.metal].color);
    const great = purity >= 1.0;
    audio.play(great ? 'fanfare' : 'oreReveal');
    const big = hud.h('div', { style: { fontSize: '40px', fontWeight: '800', color: 'var(--accent-2)', textAlign: 'center' } }, '0%');
    hud.panel(
      hud.h('h2', {}, `${METALS[ore.metal].name}のインゴット`),
      hud.h('p', { class: 'info', style: { textAlign: 'center' } }, '純度'), big,
      hud.h('p', { class: 'info', style: { textAlign: 'center' } }, great ? '見事な溶け具合！' : purity >= 0.8 ? 'まずまず。' : '不純物が多い…'),
      hud.h('div', { class: 'row' },
        hud.btn('工房に戻る', () => ctx.goto('workshop')),
        hud.btn('🔨 すぐ鍛える', () => ctx.goto('anvil', { uid: ingot.uid }), { primary: true })),
    );
    hud.countUp(big, 0, purity * 100, 0.8, v => Math.round(v) + '%');
    ctx.save();
  }

  ctx.debug.furnace = () => (f ? { temp: f.temp, done: f.done || finished, elapsed: f.elapsed } : null);

  return {
    view: 'furnace',
    async enter(p) {
      const s = ctx.getState();
      ore = s.store.find(e => e.uid === p?.uid && e.kind === 'ore');
      if (!ore || s.fuel <= 0) { hud.toast(s.fuel <= 0 ? '燃料がない' : '鉱石がない', 'bad'); setTimeout(() => ctx.goto('workshop'), 0); return; }
      f = createFurnace(ore.metal);
      f.temp = 20;
      started = false; finished = false;
      crucible.visible = true;
      melt.material.color.set(METALS[ore.metal].color);
      renderPanel();
      tween(0, 1, 0.6, easeOutBack, v => crucible.position.set(-2.6, 0.95 + (1 - v) * 0.4, 0.9 - v * 1.4));
      if (!s.flags.tutorial.furnace) { s.flags.tutorial.furnace = true; hud.tip('ふいごを押すと温度が上がり、放っておくと下がる。緑の範囲に長く保つほど純度が上がる。'); }
    },
    exit() { crucible.visible = false; f = null; hud.tip(null); fireLight.intensity = 7; },
    update(dt, real) {
      t += real;
      if (!f) return;
      if (started && !f.done) tickFurnace(f, dt);
      const col = heatColor(f.temp);
      melt.material.emissive.copy(col).multiplyScalar(0.9);
      fireMouth.material.color.copy(heatColor(Math.max(40, f.temp)));
      fireLight.intensity = 4 + f.temp * 0.1 + Math.sin(t * 17) * 0.8;
      if (gaugeEls && !finished) {
        gaugeEls.fill.style.width = f.temp + '%';
        gaugeEls.needle.style.left = `calc(${f.temp}% - 1px)`;
        gaugeEls.timeFill.style.width = (f.elapsed / 6 * 100) + '%';
      }
      if (f.temp > METALS[f.metalId].melt[1] && Math.random() < real * 8) {
        juice.sparks(ws.localToWorld(new THREE.Vector3(-2.6, 1.0, -0.2)), 3, 0xffe080);
      }
      if (f.done && !finished) complete();
    },
  };
}
