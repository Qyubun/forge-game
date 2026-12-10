import * as THREE from 'three';
import { toon, box, cyl } from './world.js';
import { MATERIALS, ALLOYS } from '../core/data.js';
import { findAlloy, makeAlloy } from '../core/alloy.js';
import { itemCard, entryName, hex } from '../ui/items.js';
import { tween, easeOutBack } from '../fx/tween.js';

const POUR_RATE = 0.45; // units per second while held
const TARGET = 1.0;

export function createAlloyScene(ctx) {
  const { world, hud, audio, juice } = ctx;
  const ws = world.places.workshop;
  const group = new THREE.Group();
  group.visible = false;
  ws.add(group);

  // Mold with a live "marbling" texture
  const moldBase = box(0.7, 0.1, 0.4, toon(0x3b3b40)); moldBase.position.set(0, 0.9, -0.2); group.add(moldBase);
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
  const g2 = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ map: tex }));
  surface.rotation.x = -Math.PI / 2; surface.position.set(0, 0.956, -0.2); group.add(surface);

  function makeCrucible(x) {
    const pivot = new THREE.Group(); pivot.position.set(x, 1.35, -0.2);
    const pot = cyl(0.13, 0.1, 0.2, toon(0x55504a), 12); pivot.add(pot);
    const liquid = cyl(0.11, 0.11, 0.03, new THREE.MeshBasicMaterial({ color: 0xff8030 }), 12); liquid.position.y = 0.08; pivot.add(liquid);
    const stream = cyl(0.015, 0.02, 0.4, new THREE.MeshBasicMaterial({ color: 0xffa040 }), 6); stream.visible = false; group.add(stream);
    group.add(pivot);
    return { pivot, liquid, stream, x };
  }
  const L = makeCrucible(-0.42), R = makeCrucible(0.42);

  let A = null, B = null, pourA = 0, pourB = 0, holding = null, ratioEl = null, t = 0, done = false;

  function drawMold() {
    const total = pourA + pourB;
    g2.fillStyle = '#26262b'; g2.fillRect(0, 0, 128, 64);
    if (total <= 0 || !A || !B) { tex.needsUpdate = true; return; }
    const fill = Math.min(1, total / TARGET);
    const ca = hex(MATERIALS[A.material].color), cb = hex(MATERIALS[B.material].color);
    const ra = pourA / total;
    g2.save();
    g2.beginPath(); g2.rect(0, 64 * (1 - fill), 128, 64 * fill); g2.clip();
    g2.fillStyle = cb; g2.fillRect(0, 0, 128, 64);
    g2.fillStyle = ca;
    for (let y = 0; y < 64; y += 4) {
      const off = Math.sin(y * 0.3 + t * 2) * 10;
      g2.fillRect(0, y, 128 * ra + off, 4);
    }
    g2.restore();
    tex.needsUpdate = true;
  }

  function renderPick() {
    const s = ctx.getState();
    const ingots = s.store.filter(e => e.kind === 'ingot');
    hud.panel(
      hud.h('h2', {}, '⚗ 合金', hud.h('small', {}, '2つのインゴットを選ぶ')),
      hud.h('div', { class: 'list' }, ingots.map(e => itemCard(e, {
        selected: e === A || e === B,
        onClick: x => {
          if (x === A) A = null; else if (x === B) B = null;
          else if (!A) A = x; else if (!B) B = x;
          if (A && B) { setupPour(); return; }
          renderPick();
        },
      }))),
      hud.h('p', { class: 'info' }, A ? `1つめ：${entryName(A)}` : '組み合わせと混ぜる割合が合えば、新しい金属が生まれる。'),
      hud.h('div', { class: 'row' }, hud.btn('工房に戻る', () => ctx.goto('workshop'))),
    );
  }

  function holdBtn(label, side) {
    const b = hud.btn(label, () => {}, { big: true });
    const start = ev => { ev.preventDefault(); audio.unlock(); holding = side; };
    const stop = () => { if (holding === side) holding = null; };
    b.addEventListener('pointerdown', start);
    b.addEventListener('pointerup', stop);
    b.addEventListener('pointerleave', stop);
    b.addEventListener('pointercancel', stop);
    return b;
  }

  function setupPour() {
    pourA = pourB = 0; done = false;
    L.liquid.material.color.set(MATERIALS[A.material].color);
    R.liquid.material.color.set(MATERIALS[B.material].color);
    ratioEl = hud.h('p', { class: 'info', style: { textAlign: 'center', fontSize: '15px' } }, '');
    hud.panel(
      hud.h('h2', {}, '⚗ 合金', hud.h('small', {}, `${MATERIALS[A.material].name} × ${MATERIALS[B.material].name}`)),
      hud.h('p', { class: 'info' }, '左右のボタンを長押しして型に注ぐ。割合が決め手。'),
      ratioEl,
      hud.h('div', { class: 'row' }, holdBtn(`◀ ${MATERIALS[A.material].name}を注ぐ`, 'A'), holdBtn(`${MATERIALS[B.material].name}を注ぐ ▶`, 'B')),
      hud.h('div', { class: 'row', style: { marginTop: '8px' } },
        hud.btn('やめる', () => { A = B = null; pourA = pourB = 0; drawMold(); renderPick(); }),
        hud.btn('🧊 固める', solidify, { primary: true, id: 'solidify' })),
    );
    updateRatio();
  }

  function updateRatio() {
    if (!ratioEl) return;
    const total = pourA + pourB;
    const ra = total ? Math.round(pourA / total * 100) : 0;
    ratioEl.textContent = total ? `${MATERIALS[A.material].name} ${ra}% ： ${MATERIALS[B.material].name} ${100 - ra}%　（型 ${Math.min(100, Math.round(total / TARGET * 100))}%）` : '型はまだ空っぽ';
    const sb = document.getElementById('solidify');
    if (sb) sb.disabled = total < TARGET * 0.98;
  }

  async function solidify() {
    if (done) return;
    const s = ctx.getState();
    const ratio = pourA / (pourA + pourB);
    if (!findAlloy(A.material, B.material, ratio)) {
      audio.play('fail');
      hud.toast('混ざらなかった…（材料は無事）', 'bad');
      pourA = pourB = 0; drawMold(); updateRatio();
      return;
    }
    done = true;
    const res = makeAlloy(s, A.uid, B.uid, ratio);
    if (!res) { hud.toast('燃料がない', 'bad'); done = false; return; }
    ctx.refresh();
    ctx.save();
    const al = ALLOYS[res.material];
    audio.play('quench');
    juice.steam(group.localToWorld(new THREE.Vector3(0, 1.0, -0.2)), 50);
    g2.fillStyle = hex(al.color); g2.fillRect(0, 0, 128, 64); tex.needsUpdate = true;
    await tween(0, 1, 0.5, easeOutBack, v => surface.scale.setScalar(1 + Math.sin(v * Math.PI) * 0.1));
    A = B = null;
    if (res.discovered) {
      audio.play('fanfare');
      juice.flash('#ffe9a8', 0.5);
      juice.glow(group.localToWorld(new THREE.Vector3(0, 1.1, -0.2)), 50, al.color);
      await hud.modal({ title: `新しい合金を発見！「${al.name}」`, body: `${MATERIALS[al.a].name}と${MATERIALS[al.b].name}を混ぜると<b>${al.name}</b>になる。図鑑に記録した。`, buttons: ['やった！'] });
    } else {
      hud.toast(res.dull ? `${al.name}（なまくら）ができた… 割合が違ったようだ` : `${al.name}ができた`, res.dull ? 'bad' : 'good');
    }
    renderPick();
  }

  ctx.debug.pour = (a, b) => { pourA = a; pourB = b; drawMold(); updateRatio(); };

  return {
    view: 'alloy',
    enter() {
      A = B = null; pourA = pourB = 0; holding = null; done = false;
      group.visible = true;
      drawMold();
      renderPick();
      const s = ctx.getState();
      if (!s.flags.tutorial.alloy) { s.flags.tutorial.alloy = true; hud.tip('相性のいい2つの金属を、ちょうどいい割合で混ぜると合金になる。どの組み合わせかは試してのお楽しみ。'); }
    },
    exit() { group.visible = false; holding = null; hud.tip(null); },
    update(dt, real) {
      t += real;
      const pouring = holding && A && B && !done && (pourA + pourB) < TARGET * 1.25;
      for (const [c, side, dir] of [[L, 'A', -1], [R, 'B', 1]]) {
        const on = pouring && holding === side;
        const target = on ? dir * -1.0 : 0;
        c.pivot.rotation.z += (target - c.pivot.rotation.z) * Math.min(1, real * 12);
        c.stream.visible = on && Math.abs(c.pivot.rotation.z) > 0.6;
        if (c.stream.visible) {
          c.stream.position.set(c.x * 0.55, 1.13, -0.2);
          c.stream.material.color.copy(c.liquid.material.color);
          if (Math.random() < real * 20) juice.sparks(group.localToWorld(new THREE.Vector3(c.x * 0.4, 0.97, -0.2)), 2, 0xffc060);
        }
      }
      if (pouring) {
        if (holding === 'A') pourA += POUR_RATE * real; else pourB += POUR_RATE * real;
        if (Math.random() < real * 6) audio.play('pour');
        drawMold(); updateRatio();
      } else if ((pourA + pourB) > 0 && !done) drawMold();
    },
  };
}
