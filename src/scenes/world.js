import * as THREE from 'three';
import { tween, easeInOutCubic } from '../fx/tween.js';

let gradient = null;
export function toonGradient() {
  if (!gradient) {
    gradient = new THREE.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, THREE.RedFormat);
    gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}
export function toon(color, extra = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...extra });
}
export function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
export function cyl(rt, rb, h, mat, seg = 12) { return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); }

// Camera stops. Places are laid out along X in one scene.
export const VIEWS = {
  mine:     { pos: [-40, 1.7, 5.2], look: [-40, 1.45, 0] },
  workshop: { pos: [0, 3.6, 7.5],   look: [0, 1.0, 0] },
  furnace:  { pos: [-2.6, 2.1, 3.4], look: [-2.6, 1.25, -0.4] },
  alloy:    { pos: [0, 2.7, 2.2],   look: [0, 0.95, -0.2] },
  anvil:    { pos: [2.75, 1.95, 1.45], look: [2.6, 1.08, -0.3] },
  quench:   { pos: [4.4, 1.55, 1.7], look: [4.4, 0.85, -0.1] },
  shop:     { pos: [40, 2.3, 6.0],  look: [40, 1.35, 0] },
};

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120c09);
  scene.fog = new THREE.Fog(0x120c09, 9, 28);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 100);

  scene.add(new THREE.HemisphereLight(0xffe2c0, 0x2a1a10, 0.9));
  const sun = new THREE.DirectionalLight(0xfff0dd, 0.7);
  sun.position.set(3, 8, 5);
  scene.add(sun);

  const places = {
    mine: new THREE.Group(),
    workshop: new THREE.Group(),
    shop: new THREE.Group(),
  };
  places.mine.position.x = -40;
  places.shop.position.x = 40;
  Object.values(places).forEach(g => scene.add(g));

  buildMine(places.mine);
  buildWorkshop(places.workshop);
  buildShop(places.shop);

  const cur = { pos: new THREE.Vector3(...VIEWS.workshop.pos), look: new THREE.Vector3(...VIEWS.workshop.look) };
  let bottomInset = 0, viewName = 'workshop';

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep a stable horizontal field of view so portrait phones still see the scene.
    const hfov = THREE.MathUtils.degToRad(64);
    let vfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / camera.aspect));
    camera.fov = THREE.MathUtils.clamp(vfov, 42, 92);
    // Shift the picture up so the bottom HUD panel does not cover the action.
    if (bottomInset > 0) camera.setViewOffset(w, h, 0, bottomInset * 0.5, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  async function moveTo(name, sec = 0.8) {
    const v = VIEWS[name];
    viewName = name;
    const p0 = cur.pos.clone(), l0 = cur.look.clone();
    const p1 = new THREE.Vector3(...v.pos), l1 = new THREE.Vector3(...v.look);
    const far = p0.distanceTo(p1) > 20;
    if (sec <= 0) { cur.pos.copy(p1); cur.look.copy(l1); return; }
    await tween(0, 1, far ? Math.max(sec, 1.1) : sec, easeInOutCubic, t => {
      cur.pos.lerpVectors(p0, p1, t);
      if (far) cur.pos.y += Math.sin(t * Math.PI) * 3;
      cur.look.lerpVectors(l0, l1, t);
    });
  }

  const ray = new THREE.Raycaster();
  function raycast(clientX, clientY, objects) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.intersectObjects(objects, true)[0] || null;
  }
  function toScreen(v3) {
    const p = v3.clone().project(camera);
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + (p.x + 1) / 2 * rect.width, y: rect.top + (1 - p.y) / 2 * rect.height };
  }

  function render(shake) {
    camera.position.copy(cur.pos);
    if (shake) camera.position.add(shake);
    camera.lookAt(cur.look);
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', resize);
  resize();

  return {
    renderer, scene, camera, places, raycast, toScreen, render, moveTo, resize,
    get view() { return viewName; },
    setBottomInset(px) { if (Math.abs(px - bottomInset) > 4) { bottomInset = px; resize(); } },
  };
}

// ---------- static environment ----------
function rockMat(c = 0x5b4a3e) { return toon(c); }
const wood = () => toon(0x7a5232);

function buildMine(g) {
  const floor = box(8, 0.2, 14, rockMat(0x3b2f27)); floor.position.set(0, -0.1, 3); g.add(floor);
  const ceil = box(8, 0.4, 14, rockMat(0x2d241e)); ceil.position.set(0, 3.6, 3); g.add(ceil);
  for (const x of [-3.2, 3.2]) {
    const wall = box(1.6, 4, 14, rockMat(0x4a3b31)); wall.position.set(x, 1.8, 3); g.add(wall);
  }
  // Wooden supports
  for (const z of [1.2, 4.5]) {
    for (const x of [-2.2, 2.2]) { const p = box(0.22, 3.2, 0.22, wood()); p.position.set(x, 1.6, z); g.add(p); }
    const beam = box(4.8, 0.25, 0.3, wood()); beam.position.set(0, 3.2, z); g.add(beam);
  }
  // Back rock (behind the cell wall)
  const back = box(8, 4, 0.5, rockMat(0x2a211b)); back.position.set(0, 1.8, -0.9); g.add(back);
  // Lantern
  const lantern = new THREE.Group();
  const frame = box(0.18, 0.26, 0.18, toon(0x2b2b2b)); lantern.add(frame);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc46b }));
  lantern.add(glass);
  lantern.position.set(-2.0, 2.7, 1.3);
  g.add(lantern);
  const lamp = new THREE.PointLight(0xffb060, 18, 9, 1.6);
  lamp.position.set(-1.6, 2.6, 2.0);
  g.add(lamp);
  g.userData.lamp = lamp;
  // Rails
  for (const x of [-0.5, 0.5]) { const r = box(0.08, 0.06, 12, toon(0x555a60)); r.position.set(x, 0.03, 4); g.add(r); }
  for (let z = -0.5; z < 10; z += 0.8) { const s = box(1.4, 0.06, 0.2, wood()); s.position.set(0, 0.0, z); g.add(s); }
}

function buildWorkshop(g) {
  const floor = box(14, 0.2, 9, toon(0x4a3a2e)); floor.position.set(0, -0.1, 0.5); g.add(floor);
  const backWall = box(14, 5, 0.3, toon(0x5a4436)); backWall.position.set(0, 2.4, -2.6); g.add(backWall);
  for (let x = -6; x <= 6; x += 1.5) { const b = box(0.12, 5, 0.12, wood()); b.position.set(x, 2.4, -2.4); g.add(b); }

  // Furnace (left)
  const furnace = new THREE.Group();
  const body = box(1.9, 2.0, 1.6, toon(0x7d4c37)); body.position.y = 1.0; furnace.add(body);
  const chimney = box(0.7, 2.5, 0.7, toon(0x6b3f2d)); chimney.position.set(0, 3.2, -0.3); furnace.add(chimney);
  const mouth = box(1.0, 0.7, 0.1, new THREE.MeshBasicMaterial({ color: 0xff6a1a })); mouth.position.set(0, 0.95, 0.81); furnace.add(mouth);
  furnace.position.set(-2.6, 0, -1.0);
  g.add(furnace);
  const fireLight = new THREE.PointLight(0xff7a2a, 7, 7, 1.6); fireLight.position.set(-2.6, 1.0, 0.2); g.add(fireLight);
  g.userData.furnace = furnace; g.userData.fireMouth = mouth; g.userData.fireLight = fireLight;

  // Bellows
  const bellows = new THREE.Group();
  const top = box(0.9, 0.08, 0.5, wood()); top.position.y = 0.32; bellows.add(top);
  const bot = box(0.9, 0.08, 0.5, wood()); bellows.add(bot);
  const leather = box(0.8, 0.28, 0.45, toon(0x3d2a1e)); leather.position.y = 0.16; bellows.add(leather);
  bellows.position.set(-1.25, 0.1, 0.0);
  g.add(bellows);
  g.userData.bellows = { group: bellows, top, leather };

  // Alloy table (center)
  const table = box(1.8, 0.1, 1.0, wood()); table.position.set(0, 0.8, -0.2); g.add(table);
  for (const [x, z] of [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.2], [0.8, 0.2]]) { const l = box(0.1, 0.8, 0.1, wood()); l.position.set(x, 0.4, z); g.add(l); }

  // Anvil (right)
  const anvil = new THREE.Group();
  const steel = toon(0x3f454d);
  const stump = cyl(0.42, 0.48, 0.55, wood()); stump.position.y = 0.27; anvil.add(stump);
  const base = box(0.45, 0.2, 0.35, steel); base.position.y = 0.65; anvil.add(base);
  const waist = box(0.3, 0.15, 0.25, steel); waist.position.y = 0.82; anvil.add(waist);
  const face = box(0.95, 0.16, 0.36, steel); face.position.y = 0.97; anvil.add(face);
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 10), steel); horn.rotation.z = Math.PI / 2; horn.position.set(-0.7, 0.97, 0); anvil.add(horn);
  anvil.position.set(2.6, 0, -0.3);
  g.add(anvil);
  g.userData.anvil = anvil;

  // Quench trough
  const trough = box(1.2, 0.5, 0.6, wood()); trough.position.set(4.4, 0.25, -0.1); g.add(trough);
  const water = box(1.05, 0.02, 0.45, new THREE.MeshToonMaterial({ color: 0x3a7da0, gradientMap: toonGradient(), transparent: true, opacity: 0.85 }));
  water.position.set(4.4, 0.46, -0.1); g.add(water);
  g.userData.water = water;

  // Shelves with tools on wall
  for (let i = 0; i < 3; i++) { const t = box(0.08, 0.6, 0.04, steel); t.position.set(1.2 + i * 0.3, 2.2, -2.4); t.rotation.z = 0.2; g.add(t); }
  const warm = new THREE.PointLight(0xffd0a0, 6, 10, 1.6); warm.position.set(1.5, 3.2, 1.5); g.add(warm);
}

function buildShop(g) {
  const floor = box(10, 0.2, 9, toon(0x6b4b33)); floor.position.set(0, -0.1, 1); g.add(floor);
  const back = box(10, 5, 0.3, toon(0x8a6648)); back.position.set(0, 2.4, -2.2); g.add(back);
  const counter = box(3.4, 1.0, 0.8, wood()); counter.position.set(0, 0.5, 1.2); g.add(counter);
  const counterTop = box(3.6, 0.08, 0.95, toon(0x9c7048)); counterTop.position.set(0, 1.04, 1.2); g.add(counterTop);
  // Display shelf: 2 rows x 3 slots
  const shelf = new THREE.Group();
  for (const y of [1.1, 2.0]) { const p = box(3.6, 0.08, 0.5, wood()); p.position.set(0, y, 0); shelf.add(p); }
  for (const x of [-1.8, 1.8]) { const s = box(0.08, 2.2, 0.5, wood()); s.position.set(x, 1.3, 0); shelf.add(s); }
  shelf.position.set(0, 0, -1.7);
  g.add(shelf);
  g.userData.slots = [];
  for (const y of [1.14, 2.04]) for (const x of [-1.15, 0, 1.15]) g.userData.slots.push(new THREE.Vector3(x, y, -1.7));
  // Window and sign
  const win = box(1.6, 1.2, 0.05, new THREE.MeshBasicMaterial({ color: 0xffe9b0 })); win.position.set(3.4, 2.6, -2.04); g.add(win);
  const light = new THREE.PointLight(0xfff0d0, 10, 12, 1.4); light.position.set(0, 3.5, 2); g.add(light);
  g.userData.counterPos = new THREE.Vector3(0, 1.1, 1.2);
}
