// Seeded RNG (mulberry32). `seed` holds the current internal state so it can be saved/restored.
export function createRng(seed = 1) {
  const r = {
    seed: seed >>> 0,
    next() {
      r.seed = (r.seed + 0x6d2b79f5) >>> 0;
      let t = r.seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(lo, hi) { return lo + Math.floor(r.next() * (hi - lo + 1)); },
    pick(arr) { return arr[Math.floor(r.next() * arr.length)]; },
    weighted(entries) {
      const total = entries.reduce((s, e) => s + Math.max(0, e.w), 0);
      if (total <= 0) return undefined;
      let x = r.next() * total;
      for (const e of entries) {
        if (e.w <= 0) continue;
        x -= e.w;
        if (x < 0) return e.value;
      }
      for (let i = entries.length - 1; i >= 0; i--) if (entries[i].w > 0) return entries[i].value;
    },
  };
  return r;
}

// RNG bound to a JSON-serializable state: every draw advances state.seed.
export function stateRng(state) {
  const r = createRng(state.seed);
  const orig = r.next;
  r.next = () => { r.seed = state.seed; const v = orig(); state.seed = r.seed; return v; };
  return r;
}
