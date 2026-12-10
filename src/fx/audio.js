// All sounds are synthesized with Web Audio. No audio files.
export function createAudio() {
  let ctx = null, master = null, noise = null;
  let muted = false;
  try { muted = localStorage.getItem('forge-muted') === '1'; } catch {}

  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    const len = ctx.sampleRate;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  function env(g, t, a, peak, dec, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(end, t + a + dec);
  }
  function osc(type, freq, t, dur, peak, { to, a = 0.005, dest = master } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    env(g, t, a, peak, dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + a + dur + 0.05);
  }
  function burst(t, dur, peak, { type = 'bandpass', freq = 1000, q = 1, to, a = 0.005 } = {}) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain(); env(g, t, a, peak, dur);
    s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
  }
  function metal(t, base, peak, dur) {
    [1, 2.76, 5.4, 8.93].forEach((m, i) => osc('sine', base * m, t, dur / (1 + i * 0.6), peak / (1 + i)));
  }

  const sounds = {
    click: t => osc('triangle', 660, t, 0.06, 0.15),
    pick: t => { burst(t, 0.08, 0.6, { freq: 2200, q: 2 }); osc('square', 180, t, 0.06, 0.15, { to: 90 }); },
    rockBreak: t => { burst(t, 0.35, 0.8, { type: 'lowpass', freq: 1800, to: 200 }); osc('sine', 90, t, 0.25, 0.5, { to: 40 }); },
    oreReveal: t => { [0, 0.07, 0.14].forEach((d, i) => osc('triangle', [784, 988, 1319][i], t + d, 0.3, 0.18)); },
    rare: t => { [0, 0.08, 0.16, 0.24].forEach((d, i) => osc('sine', [1047, 1319, 1568, 2093][i], t + d, 0.5, 0.2)); },
    rumble: t => { burst(t, 1.6, 0.9, { type: 'lowpass', freq: 300, to: 60, a: 0.2 }); osc('sine', 45, t, 1.5, 0.6, { a: 0.2 }); },
    creak: t => osc('sawtooth', 120, t, 0.5, 0.08, { to: 95, a: 0.1 }),
    pebble: t => burst(t, 0.05, 0.25, { freq: 3000, q: 4 }),
    bellows: t => burst(t, 0.35, 0.35, { type: 'lowpass', freq: 600, to: 1500, a: 0.08 }),
    fireRoar: t => burst(t, 0.5, 0.3, { type: 'lowpass', freq: 400, to: 200, a: 0.05 }),
    pour: t => burst(t, 0.25, 0.25, { freq: 500, q: 0.7 }),
    clang: t => { metal(t, 520, 0.35, 0.6); burst(t, 0.03, 0.5, { freq: 4000 }); },
    clangPerfect: t => { metal(t, 700, 0.5, 1.0); burst(t, 0.04, 0.7, { freq: 5000 }); osc('sine', 1400, t + 0.02, 0.4, 0.15); },
    crack: t => { burst(t, 0.12, 0.5, { type: 'highpass', freq: 2500 }); osc('square', 300, t, 0.08, 0.1, { to: 120 }); },
    snap: t => { burst(t, 0.3, 0.9, { type: 'highpass', freq: 1200 }); metal(t, 330, 0.3, 0.4); },
    quench: t => { burst(t, 1.2, 0.6, { type: 'highpass', freq: 3000, to: 6000, a: 0.01 }); burst(t, 0.6, 0.3, { type: 'lowpass', freq: 400 }); },
    coin: t => { osc('square', 988, t, 0.06, 0.12); osc('square', 1319, t + 0.06, 0.2, 0.12); },
    fanfare: t => { [523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, t + i * 0.11, 0.35, 0.22)); osc('triangle', 1047, t + 0.5, 0.8, 0.22); },
    fail: t => { osc('triangle', 330, t, 0.2, 0.2); osc('triangle', 247, t + 0.18, 0.4, 0.2); },
    door: t => { osc('sine', 1568, t, 0.5, 0.15); osc('sine', 1319, t + 0.12, 0.7, 0.15); },
  };

  return {
    unlock,
    play(name, { delay = 0 } = {}) {
      if (!ctx || muted || !sounds[name]) return;
      try { sounds[name](ctx.currentTime + delay + 0.005); } catch {}
    },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem('forge-muted', muted ? '1' : '0'); } catch {}
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
  };
}
