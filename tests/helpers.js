// Deterministic RNG stub: next() returns values from a list (cycled), default always 0.
export function stubRng(values = [0]) {
  let i = 0;
  const r = {
    next() { const v = values[i % values.length]; i++; return v; },
    int(lo, hi) { return lo + Math.floor(r.next() * (hi - lo + 1)); },
    pick(arr) { return arr[Math.floor(r.next() * arr.length)]; },
    weighted(entries) { return entries.find(e => e.w > 0)?.value; },
  };
  return r;
}
