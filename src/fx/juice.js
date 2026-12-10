import * as THREE from 'three';

// Screen shake, hitstop and pooled particles.
export function createJuice(world) {
  let shakeT = 0, shakeDur = 1, shakeAmp = 0, hitstop = 0;

  function makePool(n, { additive, size }) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true, opacity: additive ? 1 : 0.9 });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    world.scene.add(pts);
    const parts = Array.from({ length: n }, () => ({ life: 0, max: 1, v: new THREE.Vector3(), g: 0, drag: 0, c: new THREE.Color(), fade: true }));
    let cursor = 0;
    for (let i = 0; i < n; i++) pos[i * 3 + 1] = -999;
    return {
      emit(p, count, color, { speed = 3, up = 2, life = 0.6, g = -9, drag = 0, spread = 1 } = {}) {
        const c = new THREE.Color(color);
        for (let k = 0; k < count; k++) {
          const i = cursor; cursor = (cursor + 1) % n;
          const q = parts[i];
          q.life = q.max = life * (0.6 + Math.random() * 0.8);
          q.v.set((Math.random() - 0.5) * 2 * speed * spread, Math.random() * up + up * 0.3, (Math.random() - 0.5) * 2 * speed * spread);
          q.g = g; q.drag = drag; q.c.copy(c);
          pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        }
      },
      update(dt) {
        for (let i = 0; i < n; i++) {
          const q = parts[i];
          if (q.life <= 0) continue;
          q.life -= dt;
          if (q.life <= 0) { pos[i * 3 + 1] = -999; continue; }
          q.v.y += q.g * dt;
          q.v.multiplyScalar(1 - q.drag * dt);
          pos[i * 3] += q.v.x * dt; pos[i * 3 + 1] += q.v.y * dt; pos[i * 3 + 2] += q.v.z * dt;
          const k = q.life / q.max;
          col[i * 3] = q.c.r * k; col[i * 3 + 1] = q.c.g * k; col[i * 3 + 2] = q.c.b * k;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      },
    };
  }

  const sparksPool = makePool(600, { additive: true, size: 0.06 });
  const debrisPool = makePool(400, { additive: false, size: 0.09 });
  const steamPool = makePool(300, { additive: true, size: 0.35 });

  const flashEl = document.createElement('div');
  Object.assign(flashEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', transition: 'opacity .35s', zIndex: '5' });
  document.body.appendChild(flashEl);

  return {
    shake(strength = 0.05, sec = 0.2) {
      if (strength >= shakeAmp * (shakeT / shakeDur)) { shakeAmp = strength; shakeDur = sec; shakeT = sec; }
    },
    hitstop(ms) { hitstop = Math.max(hitstop, ms / 1000); },
    get frozen() { return hitstop > 0; },
    sparks(p, count = 30, color = 0xffb040) { sparksPool.emit(p, count, color, { speed: 3, up: 3, life: 0.5, g: -12 }); },
    debris(p, count = 20, color = 0x6b5a4a) { debrisPool.emit(p, count, color, { speed: 2.2, up: 2.5, life: 0.8, g: -14 }); },
    steam(p, count = 40) { steamPool.emit(p, count, 0x99a0a8, { speed: 0.5, up: 1.5, life: 1.4, g: 1.2, drag: 1.5 }); },
    glow(p, count = 20, color = 0xffffff) { sparksPool.emit(p, count, color, { speed: 1, up: 1.2, life: 0.9, g: 0.5, drag: 1 }); },
    flash(color = '#fff', strength = 0.6) {
      flashEl.style.transition = 'none'; flashEl.style.background = color; flashEl.style.opacity = String(strength);
      requestAnimationFrame(() => { flashEl.style.transition = 'opacity .45s'; flashEl.style.opacity = '0'; });
    },
    shakeOffset() {
      if (shakeT <= 0) return null;
      const k = (shakeT / shakeDur) * shakeAmp;
      return new THREE.Vector3((Math.random() - 0.5) * 2 * k, (Math.random() - 0.5) * 2 * k, 0);
    },
    // Returns the dt the game logic should use (0 while in hitstop).
    update(dt) {
      if (shakeT > 0) shakeT = Math.max(0, shakeT - dt);
      sparksPool.update(dt); debrisPool.update(dt); steamPool.update(dt);
      if (hitstop > 0) { hitstop -= dt; return 0; }
      return dt;
    },
  };
}
