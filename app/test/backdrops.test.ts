import test from 'node:test';
import assert from 'node:assert/strict';
import { SeededRNG, makeSpecks, speckAt, BreathTrail, smokyBass, smokyGhosts, saturateBrightness } from '../src/core/backdrops';
const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('SeededRNG is SplitMix64: the published first outputs for seed 0', () => {
  const r = new SeededRNG(0);
  assert.equal(r.next(), 0xE220A8397B1DCDAFn); assert.equal(r.next(), 0x6E789E6AA1B965F4n); assert.equal(r.next(), 0x06C45D188009454Fn);
});
test('SeededRNG.double stays inside its range and is deterministic', () => {
  const a = new SeededRNG(42), b = new SeededRNG(42);
  for (let i = 0; i < 500; i++) { const x = a.double(-0.004, 0.004); assert.ok(x >= -0.004 && x <= 0.004); assert.equal(x, b.double(-0.004, 0.004)); }
});
test('Specks: 70 dots with the Swift ranges; each wraps into 0..1 for any time, including negative', () => {
  const d = makeSpecks(); assert.equal(d.length, 70);
  for (const s of d) { assert.ok(s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1 && s.r >= 0.6 && s.r <= 2 && Math.abs(s.vx) <= 0.004 && Math.abs(s.vy) <= 0.003 && s.p >= 0 && s.p <= 6.28); }
  for (const t of [0, 1, 1234.5, 700000, -50]) for (const s of d) { const p = speckAt(s, t); assert.ok(p.x >= 0 && p.x < 1 && p.y >= 0 && p.y < 1 && p.alpha >= 0.25 - 1e-9 && p.alpha <= 0.75 + 1e-9, `${t}`); }
  assert.deepEqual(makeSpecks(), d);
});
test('BreathTrail: fast rise, slow fall; the newest zoom goes in front and the others shift back', () => {
  const tr = new BreathTrail(); assert.deepEqual(tr.scales, Array(7).fill(1.05));
  close(tr.step(1, 0), 1); close(tr.scales[0], 1.05 + 0.07); close(tr.scales[1], 1.05);
  close(tr.step(0, 0), 0.9); close(tr.scales[0], 1.05 + 0.07 * 0.9); close(tr.scales[1], 1.12);
  close(tr.step(0, 1), 0.81); close(tr.scales[0], 1.05 + 0.07 * 0.81 + 0.015);
  assert.equal(tr.scales.length, 7);
});
test('smoky: ghosts back to front use scales 6,4,2,0 and opacities .12,.2,.34,.85; silent stand-in pulse', () => {
  const tr = new BreathTrail(); for (let i = 0; i < 7; i++) tr.step(i / 6, 0);
  const g = smokyGhosts(tr); assert.deepEqual(g.map((x) => x.opacity), [0.12, 0.2, 0.34, 0.85]);
  assert.deepEqual(g.map((x) => x.scale), [tr.scales[6], tr.scales[4], tr.scales[2], tr.scales[0]]);
  close(smokyBass(true, 0.2, 0.7, 0), 0.7); close(smokyBass(false, 0, 0, 0), 0.35); close(smokyBass(false, 0, 0, Math.PI / 2 / 1.6), 0.7);
});
test('saturateBrightness: grey is unchanged by saturation, brightness adds and clamps', () => {
  const g = saturateBrightness([0.5, 0.5, 0.5], 1.6, 0); close(g[0], 0.5); close(g[2], 0.5);
  const d = saturateBrightness([0.1, 0.5, 0.9], 1, -0.12); close(d[0], 0); close(d[1], 0.38); close(d[2], 0.78);
  const s0 = saturateBrightness([1, 0, 0], 0, 0); close(s0[0], 0.2126); close(s0[1], 0.2126);
});
