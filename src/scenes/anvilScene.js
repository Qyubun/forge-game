import * as THREE from 'three';
import { toon, box, cyl } from './world.js';
import { MATERIALS, ITEM_TYPES } from '../core/data.js';
import { createForging, hammer, breakChance, finishItem, discardForging, itemStats } from '../core/forge.js';
import { stateRng } from '../core/rng.js';
import { itemCard, elementTag, entryName } from '../ui/items.js';
import { tween, easeOutBack, easeInQuad, easeOutCubic, sleep } from '../fx/tween.js';

const RING_PERIOD = 0.9;   // seconds per shrink cycle
const RING_MAX = 1.7, RING_MIN = 0.35, RING_TOL = 0.45;
const HIT_LOCK = 0.25;
const QUENCH_TOL = 0.15;

export function buildShape(typeId, mat) {
  const g = new THREE.Group();
  const grip = toon(0x5a3a22);
  if (typeId === 'sword') {
    const blade = box(0.62, 0.025, 0.08, mat); blade.position.x = 0.12; g.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 4), mat); tip.rotation.z = -Math.PI / 2; tip.position.x = 0.49; tip.scale.z = 0.4; g.add(tip);
    const guard = box(0.04, 0.04, 0.24, toon(0x8a7a5a)); guard.position.x = -0.2; g.add(guard);
    const handle = box(0.18, 0.035, 0.035, grip); handle.position.x = -0.31; g.add(handle);
  } else if (typeId === 'axe') {
    const handle = box(0.7, 0.035, 0.035, grip); g.add(handle);
    const head = box(0.14, 0.04, 0.26, mat); head.position.set(0.28, 0, 0.08); g.add(head);
    const edge = box(0.04, 0.03, 0.32, mat); edge.position.set(0.28, 0, 0.2); g.add(edge);
  } else {
    const disk = cyl(0.24, 0.24, 0.04, mat, 20); g.add(disk);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x8a7a5a)); boss.position.y = 0.02; g.add(boss);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.015, 6, 24), toon(0x8a7a5a)); rim.rotation.x = Math.PI / 2; g.add(rim);
  }
  return g;
}

export function createAnvilScene(ctx) {
  const { world, hud, audio, juice } = ctx;
  const ws = world.places.workshop;
  const ANVIL_TOP = new THREE.Vector3(2.6, 1.07, -0.3);

  const piece = new THREE.Group();
  ws.add(piece);
  piece.visible = false;
  const hotMat = toon(0x888888, { emissive: 0xff5010, emissiveIntensity: 0.8 });
  const ingotMesh = box(0.34, 0.08, 0.14, hotMat);
  piece.add(ingotMesh);
  let shape = null;
  const crackLine = box(0.3, 0.01, 0.012, new THREE.MeshBasicMaterial({ color: 0xff2a00 }));
  crackLine.position.y = 0.05; crackLine.visible = false; piece.add(crackLine);

  // Timing rings (face the camera)
  const ringGroup = new THREE.Group();
  const target = new THREE.Mesh(new THREE.RingGeometry(0.29, 0.33, 40), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.85, depthTest: false }));
  const moving = new THREE.Mesh(new THREE.RingGeometry(0.29, 0.31, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }));
  target.renderOrder = moving.renderOrder = 10;
  ringGroup.add(target, moving);
  ringGroup.visible = false;
  ws.add(ringGroup);

  // Hammer
  const hammerPivot = new THREE.Group();
  const hHandle = box(0.05, 0.55, 0.05, toon(0x7a5232)); hHandle.position.y = -0.27; hammerPivot.add(hHandle);
  const hHead = box(0.22, 0.12, 0.12, toon(0x4a4f57)); hHead.position.set(0, -0.56, 0); hammerPivot.add(hHead);
  hammerPivot.visible = false;
  ws.add(hammerPivot);
  const hammerUp = () => { hammerPivot.position.set(2.95, 1.75, 0.15); hammerPivot.rotation.set(0, 0, 0.9); };

  let forging = null, ingot = null, phase = 'pick', busy = 0, ringT = 0, heat = 1;
  let quench = { x: 0, dir: 1 }, panelEls = {}, t = 0;

  function ringScale() {
    const k = (ringT % RING_PERIOD) / RING_PERIOD;
    return RING_MAX - (RING_MAX - RING_MIN) * k;
  }

  // ---------- panels ----------
  function renderPick() {
    const m = MATERIALS[ingot.material];
    hud.panel(
      hud.h('h2', {}, '🔨 金床', hud.h('small', {}, `${entryName(ingot)}・純度 ${Math.round(ingot.purity * 100)}%`)),
      hud.h('p', { class: 'info' }, '何を作る？（数値は叩く前の目安）'),
      hud.h('div', { class: 'row' }, Object.values(ITEM_TYPES).map(tp => {
        const st = itemStats(ingot.material, tp.id, ingot.purity, 0, ingot.amount, false);
        return hud.btn([hud.h('div', { style: { fontWeight: 700 } }, tp.name), hud.h('div', { style: { fontSize: '11px', opacity: 0.8 } }, `硬${st.hardness} 重${st.weight} `, elementTag(m.element))], () => startForging(tp.id));
      })),
      hud.h('div', { class: 'row', style: { marginTop: '8px' } }, hud.btn('工房に戻る', () => ctx.goto('workshop'))),
    );
  }

  function renderForge() {
    const q = hud.h('b', {}, forging.quality.toFixed(1));
    const risk = hud.h('b', {}, Math.round(breakChance(forging) * 100) + '%');
    panelEls = { q, risk };
    hud.panel(
      hud.h('h2', {}, `🔨 ${ITEM_TYPES[forging.typeId].name}を鍛える`, hud.h('small', {}, '輪が重なった瞬間に叩く')),
      hud.h('p', { class: 'info' }, '品質 ', q, '　次に折れる危険 ', risk, `　（${forging.hits}打）`),
      hud.h('div', { class: 'row' },
        hud.btn('🔨 叩く', () => strike(), { primary: true, big: true }),
        hud.btn('✨ 仕上げる', () => toQuench(), { disabled: forging.hits === 0 })),
    );
  }

  function startForging(typeId) {
    forging = createForging(ingot, typeId);
    phase = 'forge';
    ringT = 0; heat = 1;
    shape = buildShape(typeId, hotMat);
    shape.scale.setScalar(0.001);
    piece.add(shape);
    ringGroup.visible = true;
    hammerPivot.visible = true;
    hammerUp();
    renderForge();
    const s = ctx.getState();
    if (!s.flags.tutorial.anvil) { s.flags.tutorial.anvil = true; hud.tip('縮んでくる白い輪が、黄色い輪にぴったり重なった瞬間に叩くと品質が大きく上がる。叩きすぎると折れるので、いいところで「仕上げる」。'); }
  }

  // ---------- hitting ----------
  async function strike(forcedError) {
    if (phase !== 'forge' || busy > 0 || !forging || forging.broken) return;
    busy = HIT_LOCK;
    const err = forcedError ?? Math.min(1, Math.abs(ringScale() - 1) / RING_TOL);
    ringT = 0;
    await tween(0.9, -0.25, 0.09, easeInQuad, v => { hammerPivot.rotation.z = v; });
    const res = hammer(forging, err, stateRng(ctx.getState()));
    const p = ws.localToWorld(ANVIL_TOP.clone().add(new THREE.Vector3(0.05, 0.05, 0)));
    juice.hitstop(res.gain >= 1.2 ? 80 : 55);
    if (res.broke) return breakPiece();
    const perfect = res.gain >= 1.2;
    audio.play(perfect ? 'clangPerfect' : 'clang');
    juice.shake(perfect ? 0.07 : 0.04, perfect ? 0.25 : 0.15);
    juice.sparks(p, perfect ? 70 : res.gain > 0.5 ? 35 : 12, perfect ? 0xffe070 : 0xff9a40);
    if (perfect) hud.toast('カーン！ 会心の一打', 'good');
    else if (res.gain === 0) hud.toast('空振り…', 'bad');
    // squash and morph
    const form = Math.min(1, forging.hits / 6);
    tween(0, 1, 0.2, easeOutBack, v => {
      const sq = 1 - Math.sin(v * Math.PI) * 0.35;
      ingotMesh.scale.set((1 - form) * (1 + (1 - sq)), Math.max(0.001, (1 - form)) * sq, Math.max(0.001, 1 - form));
      shape.scale.set(Math.max(0.001, form) * (1 + (1 - sq) * 0.3), Math.max(0.001, form) * sq, Math.max(0.001, form));
    });
    heat = Math.min(1, heat + 0.05);
    if (res.warning) { crackLine.visible = true; audio.play('crack', { delay: 0.12 }); }
    tween(-0.25, 0.9, 0.14, easeOutCubic, v => { hammerPivot.rotation.z = v; });
    renderForge();
  }

  async function breakPiece() {
    phase = 'done';
    ringGroup.visible = false;
    audio.play('snap');
    juice.shake(0.12, 0.35);
    juice.sparks(ws.localToWorld(ANVIL_TOP.clone()), 60, 0xff6020);
    const pos = piece.position.clone();
    tween(0, 1, 0.7, null, v => { piece.position.set(pos.x + v * 0.6, pos.y + Math.sin(v * Math.PI) * 0.5, pos.z + v * 0.3); piece.rotation.z = v * 5; })
      .then(() => { piece.visible = false; });
    discardForging(ctx.getState(), forging);
    ctx.refresh(); ctx.save();
    hammerUp();
    hud.panel(
      hud.h('h2', {}, '💥 折れてしまった…'),
      hud.h('p', { class: 'info' }, '叩きすぎたようだ。インゴットは失われた。次はもう少し早めに仕上げよう。'),
      hud.h('div', { class: 'row' }, hud.btn('工房に戻る', () => ctx.goto('workshop'), { primary: true })),
    );
  }

  // ---------- quench ----------
  async function toQuench() {
    if (phase !== 'forge' || busy > 0 || forging.hits === 0) return;
    phase = 'quench';
    hud.tip(null);
    ringGroup.visible = false;
    crackLine.visible = false;
    hammerPivot.visible = false;
    quench = { x: 0, dir: 1, speed: 1.3 };
    const from = piece.position.clone();
    world.moveTo('quench', 0.7);
    await tween(0, 1, 0.6, easeOutCubic, v => { piece.position.set(from.x + (4.4 - from.x) * v, from.y + Math.sin(v * Math.PI) * 0.4 + (0.95 - from.y) * v, from.z + (-0.1 - from.z) * v); });
    const bar = hud.h('div', { class: 'gauge' },
      hud.h('div', { class: 'zone', style: { left: (50 - QUENCH_TOL * 50) + '%', width: (QUENCH_TOL * 100) + '%' } }),
      hud.h('div', { class: 'needle', style: { left: '0%' } }));
    panelEls.needle = bar.lastChild;
    hud.panel(
      hud.h('h2', {}, '💧 焼き入れ', hud.h('small', {}, '真ん中で水に入れる')),
      bar,
      hud.h('div', { class: 'row' }, hud.btn('💧 入れる！', () => doQuench(), { primary: true, big: true })),
    );
  }

  async function doQuench(forceGood) {
    if (phase !== 'quench') return;
    phase = 'done';
    const good = forceGood ?? Math.abs(quench.x - 0.5) <= QUENCH_TOL / 2;
    const from = piece.position.y;
    await tween(0, 1, 0.25, easeInQuad, v => { piece.position.y = from - v * 0.5; });
    audio.play('quench');
    juice.steam(ws.localToWorld(new THREE.Vector3(4.4, 0.6, -0.1)), 70);
    juice.shake(0.03, 0.4);
    await tween(1, 0, 0.8, null, v => { hotMat.emissiveIntensity = v * 0.8; });
    const item = finishItem(ctx.getState(), forging, good);
    hotMat.color.set(MATERIALS[item.material].color);
    const z0 = piece.position.z;
    await tween(0, 1, 0.6, easeOutBack, v => { piece.position.y = from - 0.5 + v * 0.62; piece.position.z = z0 + v * 0.55; piece.rotation.x = v * 1.0; piece.scale.setScalar(1 + v * 0.4); });
    ctx.refresh(); ctx.save();
    audio.play(good ? 'fanfare' : 'oreReveal');
    if (good) juice.glow(piece.getWorldPosition(new THREE.Vector3()), 30, 0xffffff);
    const val = hud.h('b', { style: { fontSize: '22px', color: 'var(--accent-2)' } }, '0');
    hud.panel(
      hud.h('h2', {}, `✨ ${entryName(item)}が完成！`, hud.h('small', {}, good ? '焼き入れ成功' : '焼き入れはいまいち')),
      hud.h('div', { class: 'list' }, itemCard(item)),
      hud.h('p', { class: 'info' }, `硬さ ${item.hardness}・重さ ${item.weight}・品質 ${item.quality.toFixed(1)}　価値 `, val, ' G'),
      hud.h('div', { class: 'row' },
        hud.btn('工房に戻る', () => ctx.goto('workshop')),
        hud.btn('🏪 店へ', () => ctx.goto('shop'), { primary: true })),
    );
    hud.countUp(val, 0, item.value);
  }

  ctx.debug.perfectHit = () => strike(0);
  ctx.debug.quench = good => doQuench(good);
  ctx.debug.forging = () => forging && { hits: forging.hits, quality: forging.quality, broken: forging.broken };

  return {
    view: 'anvil',
    enter(p) {
      const s = ctx.getState();
      ingot = s.store.find(e => e.uid === p?.uid && e.kind === 'ingot');
      if (!ingot) { setTimeout(() => ctx.goto('workshop'), 0); return; }
      forging = null; phase = 'pick'; busy = 0;
      if (shape) { piece.remove(shape); shape = null; }
      piece.visible = true;
      piece.position.copy(ANVIL_TOP); piece.rotation.set(0, 0, 0); piece.scale.setScalar(1);
      ingotMesh.scale.set(1, 1, 1);
      hotMat.color.set(MATERIALS[ingot.material].color);
      hotMat.emissiveIntensity = 0.8;
      crackLine.visible = false;
      ringGroup.position.copy(ANVIL_TOP).add(new THREE.Vector3(0, 0.25, 0.3));
      renderPick();
    },
    exit() { piece.visible = false; ringGroup.visible = false; hammerPivot.visible = false; hud.tip(null); phase = 'pick'; },
    onPointerDown() { if (phase === 'forge') strike(); else if (phase === 'quench') doQuench(); },
    update(dt, real) {
      t += real;
      if (busy > 0) busy -= real;
      if (phase === 'forge') {
        ringT += dt;
        const sc = ringScale();
        moving.scale.setScalar(sc);
        const close = Math.abs(sc - 1) / RING_TOL;
        moving.material.color.set(close <= 0.1 ? 0x9cff9c : 0xffffff);
        ringGroup.quaternion.copy(world.camera.quaternion);
        heat = Math.max(0.35, heat - real * 0.04);
        hotMat.emissiveIntensity = heat * (0.7 + Math.sin(t * 6) * 0.08);
        if (crackLine.visible) crackLine.material.color.setHSL(0.02, 1, 0.4 + Math.sin(t * 12) * 0.15);
      }
      if (phase === 'quench') {
        quench.x += quench.dir * quench.speed * real;
        if (quench.x > 1) { quench.x = 1; quench.dir = -1; }
        if (quench.x < 0) { quench.x = 0; quench.dir = 1; }
        piece.rotation.z = Math.sin(t * 3) * 0.08;
        if (panelEls.needle) panelEls.needle.style.left = `calc(${quench.x * 100}% - 1px)`;
      }
    },
  };
}
