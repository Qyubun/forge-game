import * as THREE from 'three';
import { toon, box } from './world.js';
import { METALS, CONST } from '../core/data.js';
import { generateWall, swing, descend, leaveMine, maxDepth } from '../core/mine.js';
import { tween, easeOutBack, easeInQuad, easeOutCubic, sleep } from '../fx/tween.js';

const CLUE_LABEL = { plain: 'ふつう', redStreak: '赤い筋', waterSeep: '水のにじみ', glint: 'きらめき', dull: 'くすみ' };
const COLS = 4, ROWS = 3, SIZE = 0.92, GAP = 0.06;

// ---------- procedural textures ----------
function canvasTex(draw, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, s, base, n, cols) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[i % cols.length];
    g.globalAlpha = 0.25 + Math.random() * 0.4;
    const r = 1 + Math.random() * 4;
    g.beginPath(); g.arc(Math.random() * s, Math.random() * s, r, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}
const CLUE_TEX = {};
function clueTex(clue) {
  if (CLUE_TEX[clue]) return CLUE_TEX[clue];
  const t = canvasTex((g, s) => {
    if (clue === 'dull') { speckle(g, s, '#6b6866', 60, ['#5a5856', '#7a7775']); return; }
    speckle(g, s, '#7a6150', 140, ['#5c4636', '#8f7562', '#4a382b']);
    if (clue === 'redStreak') {
      g.strokeStyle = '#c4442a'; g.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        g.lineWidth = 4 + Math.random() * 5; g.globalAlpha = 0.85;
        g.beginPath(); let x = Math.random() * s, y = 0; g.moveTo(x, y);
        while (y < s) { x += (Math.random() - 0.5) * 30; y += 18; g.lineTo(x, y); }
        g.stroke();
      }
    } else if (clue === 'waterSeep') {
      const grd = g.createRadialGradient(s * 0.5, s * 0.35, 4, s * 0.5, s * 0.45, s * 0.55);
      grd.addColorStop(0, 'rgba(40,70,100,0.95)'); grd.addColorStop(1, 'rgba(40,70,100,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(200,230,255,0.8)';
      for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(s * (0.35 + Math.random() * 0.3), s * (0.3 + Math.random() * 0.5), 2, 4, 0, 0, 7); g.fill(); }
    } else if (clue === 'glint') {
      for (let i = 0; i < 7; i++) {
        const x = 15 + Math.random() * (s - 30), y = 15 + Math.random() * (s - 30);
        g.fillStyle = '#fff6c8'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
        g.strokeStyle = 'rgba(255,240,180,.8)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y + 7); g.stroke();
      }
    }
  });
  CLUE_TEX[clue] = t;
  return t;
}
const CRACK_TEX = [];
function crackTex(stage) {
  if (CRACK_TEX[stage]) return CRACK_TEX[stage];
  const t = canvasTex((g, s) => {
    g.clearRect(0, 0, s, s);
    g.strokeStyle = 'rgba(20,10,5,0.95)'; g.lineCap = 'round';
    const rnd = mulberry(stage * 77 + 3);
    for (let i = 0; i < stage * 3; i++) {
      g.lineWidth = 2.5 - i * 0.12;
      g.beginPath(); let x = s / 2, y = s / 2; g.moveTo(x, y);
      const a = rnd() * Math.PI * 2;
      for (let k = 0; k < 5; k++) { x += Math.cos(a + (rnd() - 0.5)) * 13; y += Math.sin(a + (rnd() - 0.5)) * 13; g.lineTo(x, y); }
      g.stroke();
    }
  });
  CRACK_TEX[stage] = t;
  return t;
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function rockGeo() {
  const g = new THREE.BoxGeometry(SIZE, SIZE, 0.7, 3, 3, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    p.setXYZ(i, p.getX(i) * (0.94 + Math.random() * 0.1), p.getY(i) * (0.94 + Math.random() * 0.1), z > 0 ? z + (Math.random() - 0.5) * 0.12 : z);
  }
  g.computeVertexNormals();
  return g;
}

export function createMineScene(ctx) {
  const { world, hud, audio, juice } = ctx;
  const root = world.places.mine;
  const wallGroup = new THREE.Group();
  wallGroup.position.set(0, 0, -0.35);
  root.add(wallGroup);
  let blocks = [];        // { mesh, crack, cell, glint }
  const flying = [];      // chunks and ore gems with simple physics
  let busy = false, pebbleT = 0, creakT = 0, t = 0;

  // Pickaxe
  const pick = new THREE.Group();
  const handle = box(0.06, 0.9, 0.06, toon(0x8a5a33)); handle.position.y = -0.45; pick.add(handle);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.75, 6), toon(0x9aa3ad));
  head.rotation.z = Math.PI / 2; head.position.set(-0.2, -0.02, 0); pick.add(head);
  const pickRoot = new THREE.Group(); pickRoot.add(pick);
  root.add(pickRoot);
  const pickRest = () => { pickRoot.position.set(1.15, 0.85, 3.4); pick.rotation.set(0, 0, -0.9); };
  pickRest();

  const cellPos = id => {
    const c = id % COLS, r = Math.floor(id / COLS);
    return new THREE.Vector3((c - (COLS - 1) / 2) * (SIZE + GAP), 0.72 + (ROWS - 1 - r) * (SIZE + GAP), 0);
  };

  function buildWall(wall) {
    for (const b of blocks) wallGroup.remove(b.mesh);
    blocks = wall.cells.map(cell => {
      const mat = toon(0xffffff, { map: clueTex(cell.clue) });
      const mesh = new THREE.Mesh(rockGeo(), mat);
      mesh.position.copy(cellPos(cell.id));
      mesh.userData.cellId = cell.id;
      const crack = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 0.95, SIZE * 0.95), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      crack.position.z = 0.42;
      mesh.add(crack);
      mesh.visible = !cell.revealed;
      wallGroup.add(mesh);
      const b = { mesh, crack, cell };
      setCrack(b);
      return b;
    });
  }
  function setCrack(b) {
    const dmg = b.cell.maxHp - b.cell.hp;
    if (dmg <= 0) { b.crack.material.opacity = 0; return; }
    const stage = Math.min(3, Math.ceil((dmg / b.cell.maxHp) * 3));
    b.crack.material.map = crackTex(stage);
    b.crack.material.opacity = 1;
    b.crack.material.needsUpdate = true;
  }

  function ensureWall() {
    const s = ctx.getState();
    if (!s.mineDay.wall || s.mineDay.wall.layer !== s.mineDay.layer) generateWall(s, s.mineDay.layer);
    buildWall(s.mineDay.wall);
  }

  // ---------- panel ----------
  function dangerBar(d) {
    const lvl = d >= 0.3 ? 2 : d >= CONST.DANGER_SAFE ? 1 : 0;
    const n = Math.min(5, Math.ceil(d / 0.08));
    return hud.h('span', { class: 'danger', title: '落盤の危険度' },
      Array.from({ length: 5 }, (_, i) => hud.h('i', { class: i < n ? (lvl === 2 ? 'on2' : 'on1') : '' })));
  }
  function renderPanel() {
    const s = ctx.getState();
    const md = s.mineDay;
    const deeper = md.layer + 1 <= maxDepth(s);
    hud.panel(
      hud.h('h2', {}, `⛏ 鉱山 地下${md.layer}層`, hud.h('small', {}, `（最深 ${maxDepth(s)}層）`)),
      hud.h('p', { class: 'info' }, '危険度 ', dangerBar(md.danger), `　掘った鉱石 ${md.haul.length}個`),
      hud.h('p', { class: 'info' }, '壁の手がかり：', Object.values(CLUE_LABEL).join('・'), '。岩をタップして掘る。'),
      hud.h('div', { class: 'row' },
        hud.btn(deeper ? `さらに奥へ（${md.layer + 1}層）` : 'これ以上は進めない', goDeeper, { disabled: !deeper || md.done }),
        hud.btn('引き返す', leave, { primary: true }),
      ),
    );
  }

  // ---------- actions ----------
  async function swingAt(id) {
    if (busy) return;
    const s = ctx.getState();
    const b = blocks.find(x => x.cell.id === id);
    if (!b || !b.mesh.visible) return;
    const res = swing(s, s.mineDay.wall, id);
    if (res.result === 'tired') { hud.toast('体力がない…今日はここまで', 'bad'); audio.play('fail'); return; }
    if (res.result === 'full') { hud.toast('倉庫がいっぱい！引き返そう', 'bad'); audio.play('fail'); return; }
    if (res.result === 'blocked') return;
    busy = true;
    const target = wallGroup.localToWorld(b.mesh.position.clone()).sub(root.position);
    // Raise and strike
    pickRoot.position.set(target.x + 0.55, target.y + 0.35, target.z + 0.9);
    await tween(-0.9, 0.5, 0.11, easeInQuad, v => { pick.rotation.z = v; });
    const hitPos = wallGroup.localToWorld(b.mesh.position.clone().add(new THREE.Vector3(0, 0, 0.4)));
    audio.play('pick');
    juice.hitstop(50);
    juice.shake(0.035, 0.15);
    juice.sparks(hitPos, 12, 0xffd8a0);
    juice.debris(hitPos, 10, 0x6b5442);
    if (res.result === 'crack') {
      setCrack(b);
      tween(0, 1, 0.18, null, v => { b.mesh.position.x = cellPos(id).x + Math.sin(v * 30) * 0.03 * (1 - v); });
    } else {
      breakBlock(b, res.gained);
    }
    if (res.warning >= 1 && !res.caveIn) audio.play('pebble');
    ctx.refresh();
    tween(0.5, -0.9, 0.16, easeOutCubic, v => { pick.rotation.z = v; }).then(pickRest);
    await sleep(120);
    busy = false;
    if (res.caveIn) return caveIn(res.lost || []);
    renderPanel();
  }

  function breakBlock(b, gained) {
    b.mesh.visible = false;
    const p = wallGroup.localToWorld(b.mesh.position.clone());
    audio.play('rockBreak');
    juice.debris(p, 30, 0x5d4a3c);
    juice.shake(0.06, 0.22);
    for (let i = 0; i < 6; i++) {
      const c = box(0.2 + Math.random() * 0.15, 0.2 + Math.random() * 0.15, 0.2, b.mesh.material);
      c.position.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0.2));
      world.scene.add(c);
      flying.push({ m: c, v: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, 1.5 + Math.random() * 2), spin: Math.random() * 8, life: 1.2 });
    }
    if (gained) {
      const m = METALS[gained.metal];
      const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), toon(m.color, { emissive: m.color, emissiveIntensity: 0.35 }));
      gem.position.copy(p);
      world.scene.add(gem);
      const rare = m.value >= CONST.RARE_VALUE;
      tween(0, 1, 0.5, easeOutBack, v => { gem.position.z = p.z + v * 1.2; gem.position.y = p.y + Math.sin(v * Math.PI) * 0.4; gem.scale.setScalar(0.4 + v * 0.8); gem.rotation.y = v * 6; })
        .then(() => sleep(450))
        .then(() => tween(1, 0, 0.35, easeInQuad, v => { gem.scale.setScalar(v * 1.2); gem.position.y -= 0.02; }))
        .then(() => world.scene.remove(gem));
      juice.glow(p.clone().add(new THREE.Vector3(0, 0, 0.5)), rare ? 40 : 14, m.color);
      audio.play(rare ? 'rare' : 'oreReveal');
      if (rare) juice.flash(gained.metal === 'starIron' ? '#d7c2ff' : '#fff3c0', gained.metal === 'starIron' ? 0.9 : 0.35);
      hud.toast(`${m.name} ×${gained.amount}${gained.metal === 'starIron' ? '！！伝説の金属！！' : rare ? '！' : ''}`, 'good');
    }
  }

  async function caveIn(lost) {
    busy = true;
    hud.lock(true);
    audio.play('rumble');
    juice.shake(0.25, 1.4);
    for (let i = 0; i < 6; i++) {
      setTimeout(() => juice.debris(root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 3.2, 1 + Math.random() * 2)), 40, 0x4a3b31), i * 150);
    }
    await sleep(1200);
    juice.flash('#000', 1);
    hud.lock(false);
    await hud.modal({
      title: '落盤だ！',
      body: lost.length
        ? `慌てて逃げ出した。<br>掘った鉱石のうち <b>${lost.length}個</b> を置いてきてしまった…`
        : '慌てて逃げ出した。鉱石は無事だった。',
      buttons: ['工房へ戻る'],
    });
    busy = false;
    finish();
  }

  async function goDeeper() {
    if (busy) return;
    const s = ctx.getState();
    const prev = wallGroup.position.z;
    if (!descend(s)) return;
    busy = true;
    audio.play('rockBreak');
    await tween(0, 1, 0.35, easeInQuad, v => { wallGroup.position.z = prev - v * 6; wallGroup.position.y = -v * 0.3; });
    buildWall(s.mineDay.wall);
    await tween(1, 0, 0.45, easeOutCubic, v => { wallGroup.position.z = prev - v * 6; wallGroup.position.y = -v * 0.3; });
    juice.shake(0.04, 0.2);
    busy = false;
    renderPanel();
    ctx.save();
    if (s.mineDay.layer >= 3) hud.tip('深い層ほど良い鉱石が出るが、落盤しやすくなる。小石が落ちてきたら要注意。');
  }

  function finish() {
    const s = ctx.getState();
    const haul = leaveMine(s);
    if (haul.length) hud.toast(`鉱石 ${haul.length}個を工房へ運んだ`, 'good');
    ctx.save();
    ctx.goto('workshop');
  }
  function leave() { if (!busy) finish(); }

  ctx.debug.regenWall = () => { const s = ctx.getState(); generateWall(s, s.mineDay.layer); buildWall(s.mineDay.wall); renderPanel(); };
  ctx.debug.cellScreenPos = id => {
    const b = blocks.find(x => x.cell.id === id);
    return world.toScreen(wallGroup.localToWorld(b.mesh.position.clone().add(new THREE.Vector3(0, 0, 0.4))));
  };

  return {
    view: 'mine',
    enter() {
      const s = ctx.getState();
      if (s.mineDay.done) { ctx.goto('workshop'); return; }
      ensureWall();
      renderPanel();
      if (!s.flags.tutorial.mine) {
        s.flags.tutorial.mine = true;
        hud.tip('岩の模様は中身の手がかり。どれが何の印か、掘りながら覚えよう。危険度が上がりすぎる前に引き返すこと。');
      }
    },
    exit() {
      hud.tip(null);
      // Leaving by a tab counts as heading home: bring today's haul to the workshop.
      const s = ctx.getState();
      if (!s.mineDay.done && (s.mineDay.haul.length || s.mineDay.danger > 0)) {
        const haul = leaveMine(s);
        if (haul.length) hud.toast(`鉱石 ${haul.length}個を工房へ運んだ`, 'good');
        ctx.save();
      }
    },
    onPointerDown(ev) {
      const hit = world.raycast(ev.clientX, ev.clientY, blocks.filter(b => b.mesh.visible).map(b => b.mesh));
      if (!hit) return;
      let o = hit.object;
      while (o && o.userData.cellId == null) o = o.parent;
      if (o) swingAt(o.userData.cellId);
    },
    update(dt, real) {
      t += real;
      for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i];
        f.life -= dt;
        f.v.y -= 12 * dt;
        f.m.position.addScaledVector(f.v, dt);
        f.m.rotation.x += f.spin * dt; f.m.rotation.y += f.spin * dt;
        if (f.m.position.y < 0.1) { f.m.position.y = 0.1; f.v.y *= -0.3; f.v.x *= 0.6; f.v.z *= 0.6; }
        if (f.life <= 0) { world.scene.remove(f.m); flying.splice(i, 1); }
      }
      // Lantern flicker
      const lamp = root.userData.lamp;
      if (lamp) lamp.intensity = 18 + Math.sin(t * 13) * 1.2 + Math.sin(t * 7.3) * 1.5;
      // Twinkle glints
      for (const b of blocks) if (b.cell.clue === 'glint' && b.mesh.visible) b.mesh.material.emissive?.setScalar(0.12 + 0.12 * Math.max(0, Math.sin(t * 4 + b.cell.id)));
      // Danger warnings
      const s = ctx.getState();
      const d = s.mineDay.danger;
      if (!s.mineDay.done && d >= CONST.DANGER_SAFE) {
        pebbleT -= real;
        if (pebbleT <= 0) {
          pebbleT = d >= 0.3 ? 0.5 : 1.4;
          juice.debris(root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 3.3, 0.5 + Math.random() * 2)), d >= 0.3 ? 8 : 3, 0x6b5a4a);
          audio.play('pebble');
        }
        if (d >= 0.3) {
          creakT -= real;
          if (creakT <= 0) { creakT = 2.2; audio.play('creak'); juice.shake(0.015, 0.5); }
        }
      }
    },
  };
}
