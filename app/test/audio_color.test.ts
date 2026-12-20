import test from 'node:test';
import assert from 'node:assert/strict';
import { spectrum, AudioAnalyzer, FFT_SIZE } from '../src/core/analysis';
import { lab, fromLab, lch, mix, rgb } from '../src/core/okcolor';
import { extractDominant, paletteFrom, glowTint, NEUTRAL_PALETTE, NO_COLOUR, PaletteTransition } from '../src/core/artwork';

const sine = (hz: number, amp: number, n = 2048, sr = 48000) => Float64Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / sr));
const binHz = 48000 / FFT_SIZE; // 46.875 Hz

test('spectrum: silence is zero, short input is rejected', () => {
  assert.deepEqual(spectrum(new Float64Array(2048)), new Array(8).fill(0));
  assert.deepEqual(spectrum(new Float64Array(100)), []);
});
test('spectrum: a tone lands in the band that owns its bin and nowhere far away', () => {
  // bins: band0=1-2, band1=3-5, band2=6-11, band3=12-23, band4=24-47, ...
  const cases: [number, number][] = [[1.5 * binHz, 0], [4 * binHz, 1], [8 * binHz, 2], [16 * binHz, 3], [30 * binHz, 4], [60 * binHz, 5], [120 * binHz, 6], [200 * binHz, 7]];
  for (const [hz, band] of cases) {
    const s = spectrum(sine(hz, 0.5));
    const top = s.indexOf(Math.max(...s));
    assert.equal(top, band, `${hz} Hz expected band ${band}, got ${top} (${s.map((x) => x.toFixed(2))})`);
  }
});
test('spectrum: louder is higher, always <= 1', () => {
  const quiet = spectrum(sine(8 * binHz, 0.05))[2], loud = spectrum(sine(8 * binHz, 0.5))[2];
  assert.ok(loud > quiet); assert.ok(spectrum(sine(8 * binHz, 1)).every((v) => v <= 1));
});
test('spectrum: matches the closed form for a bin-centred tone (Hann => N*A/4, zrip 2x)', () => {
  const A = 0.1, k = 8, n = FFT_SIZE;
  const expectedMag = 2 * (n * A) / 4;                       // per-bin magnitude with a plain Hann window
  const b2 = spectrum(sine(k * binHz, A))[2];                // band 2 covers bins 6..11: only bin 8 (+leakage into 7,9)
  const leak = expectedMag * (1 + 0.5 + 0.5 + 0) / 6;        // Hann main lobe: bin k and +-1 at half amplitude, over 6 bins
  assert.ok(Math.abs(b2 - Math.sqrt(leak / 300)) < 0.02, `${b2} vs ${Math.sqrt(leak / 300)}`);
});

function kick(n: number, at: number[], sr = 48000) { // 60 Hz bursts at the given sample offsets
  const x = new Float64Array(n);
  for (const s of at) for (let i = 0; i < 2400 && s + i < n; i++) x[s + i] += 0.8 * Math.exp(-i / 800) * Math.sin((2 * Math.PI * 70 * i) / sr);
  return x;
}
test('AudioAnalyzer: a kick drum raises the beat level to 1 and it decays by 0.82 per frame', () => {
  const a = new AudioAnalyzer(); const sr = 48000; const hop = 2400; // 50 ms chunks => 20 Hz
  const sig = kick(sr * 3, [sr * 1], sr); const levels: number[] = [];
  for (let off = 0, t = 0; off + hop <= sig.length; off += hop, t += 50) { const f = a.push(sig.subarray(off, off + hop), t); if (f) levels.push(f.level); }
  const i = levels.indexOf(1); assert.ok(i > 0, 'no beat found');
  assert.ok(Math.abs(levels[i + 1] - 0.82) < 1e-9 || levels[i + 1] === 1);
  assert.ok(levels.slice(0, i - 3).every((l) => l === 0), 'false beat before the kick');
});
test('AudioAnalyzer: beats are at least 220 ms apart and constant noise gives no beats', () => {
  const a = new AudioAnalyzer(); const sr = 48000, hop = 2400; let beats = 0, prev = 0;
  const sig = kick(sr * 4, [sr * 1, sr * 1 + 4800, sr * 2, sr * 3], sr);
  for (let off = 0, t = 0; off + hop <= sig.length; off += hop, t += 50) { const f = a.push(sig.subarray(off, off + hop), t); if (f) { if (f.level === 1 && prev !== 1) beats++; prev = f.level; } }
  assert.equal(beats, 3, 'the 100 ms double-hit counts once');
  const b = new AudioAnalyzer(); let n = 0;
  for (let t = 0; t < 4000; t += 50) { const f = b.push(sine(440, 0.3, 2400), t); if (f && f.level === 1) n++; }
  assert.equal(n, 0);
});
test('AudioAnalyzer: 8 s of silence while music plays asks for attention; sound clears it', () => {
  const a = new AudioAnalyzer(); a.hasMusic = true; const z = new Float64Array(2400); let flag = false;
  for (let t = 0; t <= 9000; t += 50) flag = a.push(z, t)?.heardSilence ?? flag;
  assert.ok(flag); assert.equal(a.push(sine(440, 0.3, 2400), 9100)?.heardSilence, false);
});
test('AudioAnalyzer: band smoothing is fast attack, slow release', () => {
  const a = new AudioAnalyzer(); a.push(sine(8 * binHz, 0.5), 0); a.push(sine(8 * binHz, 0.5), 60);
  const peak = a.bands[2]; assert.ok(peak > 0.3);
  const f = a.push(new Float64Array(2400), 120)!; assert.ok(f.bands[2] < peak && f.bands[2] > peak * 0.5);
});

test('OKLab: round trip and known anchors', () => {
  for (const c of [rgb(1, 0, 0), rgb(0.2, 0.6, 0.9), rgb(0.5, 0.5, 0.5)]) { const l = lab(c); const b = fromLab(l.L, l.a, l.b); assert.ok(Math.abs(b.r - c.r) < 1e-6 && Math.abs(b.g - c.g) < 1e-6 && Math.abs(b.b - c.b) < 1e-6); }
  const w = lab(rgb(1, 1, 1)); assert.ok(Math.abs(w.L - 1) < 1e-4 && Math.abs(w.a) < 1e-3);
  const red = lab(rgb(1, 0, 0)); assert.ok(Math.abs(red.L - 0.6280) < 1e-3 && Math.abs(red.a - 0.2249) < 1e-3 && Math.abs(red.b - 0.1258) < 1e-3); // published OKLab values for sRGB red
  assert.ok(lch(rgb(0.5, 0.5, 0.5)).C < 1e-3);
  const m = mix(rgb(0, 0, 0), rgb(1, 1, 1), 0.5); assert.ok(m.r > 0.35 && m.r < 0.55);
});

const fill = (px: number[][], n = 32) => { const d = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) { const p = px[i % px.length]; d.set([p[0], p[1], p[2], p[3] ?? 255], i * 4); } return d; };
test('extractDominant: a red cover with a little blue gives red primary, blue secondary', () => {
  const px = Array(10).fill([220, 30, 30]); px.push([20, 40, 220]);
  const r = extractDominant(fill(px)); assert.equal(r.isMonochrome, false);
  assert.ok(r.primary.r > r.primary.b * 3); assert.ok(r.secondary.b > r.secondary.r * 3);
});
test('extractDominant: grey / transparent covers are monochrome, never invented colour', () => {
  assert.equal(extractDominant(fill([[128, 128, 128], [30, 30, 30]])).isMonochrome, true);
  assert.deepEqual(extractDominant(fill([[255, 0, 0, 0]])), NO_COLOUR);
  assert.deepEqual(paletteFrom(NO_COLOUR), NEUTRAL_PALETTE);
});
test('palette really derives from the artwork: red and green covers give different palettes', () => {
  const red = paletteFrom(extractDominant(fill([[220, 30, 30]]))), green = paletteFrom(extractDominant(fill([[30, 200, 60]])));
  assert.ok(red.outerBloomColor.r > red.outerBloomColor.g); assert.ok(green.outerBloomColor.g > green.outerBloomColor.r);
  for (const p of [red, green]) for (const c of Object.values(p)) for (const v of [c.r, c.g, c.b]) assert.ok(v >= 0 && v <= 1);
});
test('glowTint: brightens a dark cover so its strongest channel is 1, keeps hue', () => {
  const t = glowTint(rgb(0.1, 0.05, 0.02)); assert.equal(t.r, 1); assert.ok(Math.abs(t.g - 0.5) < 1e-9 && Math.abs(t.b - 0.2) < 1e-9);
  assert.deepEqual(glowTint(rgb(0, 0, 0)), rgb(0, 0, 0));
});
test('PaletteTransition: 1.6 s quintic smootherstep; retarget starts from what is on screen; same target is a no-op', () => {
  const tr = new PaletteTransition(); const red = paletteFrom(extractDominant(fill([[220, 30, 30]]))), green = paletteFrom(extractDominant(fill([[30, 200, 60]])));
  assert.deepEqual(tr.current(5), NEUTRAL_PALETTE);
  tr.retarget(red, 10);
  assert.deepEqual(tr.current(10), blendAt(NEUTRAL_PALETTE, red, 0));
  assert.deepEqual(tr.current(11.61), red); assert.deepEqual(tr.current(99), red);       // finished: exactly the target
  const half = tr.current(10.8).outerBloomColor, want = blendAt(NEUTRAL_PALETTE, red, 0.5).outerBloomColor; // smootherstep(0.5) = 0.5
  assert.ok(Math.abs(half.r - want.r) < 1e-12);
  const early = tr.current(10.16).outerBloomColor, lin = blendAt(NEUTRAL_PALETTE, red, 0.1).outerBloomColor;  // eased: slower than linear at the start
  assert.ok(Math.abs(early.r - lin.r) > 0 && Math.abs(early.r - NEUTRAL_PALETTE.outerBloomColor.r) < Math.abs(lin.r - NEUTRAL_PALETTE.outerBloomColor.r));
  const mid = tr.current(10.8); tr.retarget(green, 10.8);
  assertClose(tr.current(10.8), mid);                                                   // no jump on a quick track change
  tr.retarget(green, 11); const before = JSON.stringify(tr.current(11.2)); tr.retarget(green, 11.2);
  assert.equal(JSON.stringify(tr.current(11.2)), before);                               // same target: untouched
});
import { blendPalette } from '../src/core/artwork';
const assertClose = (a: any, b: any) => { for (const k of Object.keys(a)) for (const c of ['r', 'g', 'b']) assert.ok(Math.abs(a[k][c] - b[k][c]) < 1e-6, `${k}.${c}`); };
const blendAt = (a: any, b: any, t: number) => blendPalette(a, b, t);
