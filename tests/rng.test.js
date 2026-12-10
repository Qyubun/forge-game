import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';

test('same seed gives same sequence', () => {
  const a = createRng(42), b = createRng(42);
  const sa = Array.from({ length: 10 }, () => a.next());
  const sb = Array.from({ length: 10 }, () => b.next());
  assert.deepEqual(sa, sb);
  assert.ok(sa.every(x => x >= 0 && x < 1));
});

test('int is inclusive on both ends', () => {
  const r = createRng(7);
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const v = r.int(1, 6);
    assert.ok(v >= 1 && v <= 6 && Number.isInteger(v));
    seen.add(v);
  }
  assert.equal(seen.size, 6);
});

test('weighted never picks zero-weight entries', () => {
  const r = createRng(3);
  for (let i = 0; i < 200; i++) {
    assert.equal(r.weighted([{ w: 0, value: 'a' }, { w: 1, value: 'b' }]), 'b');
  }
});

test('rng state can be restored from seed property', () => {
  const a = createRng(9);
  a.next(); a.next();
  const b = createRng(a.seed);
  assert.equal(a.next(), b.next());
});
