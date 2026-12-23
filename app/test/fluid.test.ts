import test from 'node:test';
import assert from 'node:assert/strict';
import { OKLab, FluidPalette, extractPalette, aspectFill, fluidBlendProgress, fluidShownBlur, fluidCoverMix, fluidMotion, fluidDim, V3 } from '../src/core/fluid';
const close = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const closeV = (a: V3, b: V3, e = 1e-5) => { for (let i = 0; i < 3; i++) close(a[i], b[i], e); };
const img = (px: (x: number, y: number) => [number, number, number]) => { const a = new Uint8Array(64 * 64 * 4); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const [r, g, b] = px(x, y), i = (y * 64 + x) * 4; a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = 255; } return a; };
const lab = (pal: FluidPalette, i: number) => pal.labs[i];

test('OKLab: published values for sRGB red and white, black, and the round trip', () => {
  closeV(OKLab.fromLinear(1, 0, 0), [0.6279554, 0.2248630, 0.1258463], 1e-6); closeV(OKLab.fromLinear(1, 1, 1), [1, 0, 0], 1e-6); closeV(OKLab.fromLinear(0, 0, 0), [0, 0, 0]);
  for (const c of [[0.2, 0.5, 0.9], [1, 0.1, 0.1], [0.05, 0.05, 0.05]] as V3[]) closeV(OKLab.toLinear(OKLab.fromLinear(...c)), c, 1e-6);
  close(OKLab.toLinearComponent(0.5), 0.21404114, 1e-6); close(OKLab.toLinearComponent(0.04), 0.04 / 12.92); close(OKLab.hue(OKLab.fromLinear(1, 0, 0)), 29.2339, 1e-3);
  close(OKLab.hue([0.5, -0.1, -0.1]), 225); close(OKLab.chroma([0.5, 0.03, 0.04]), 0.05);
});
test('OKLab.fit: out-of-gamut colours are pulled toward grey keeping lightness and hue; in-gamut ones are untouched', () => {
  const wild = OKLab.lch(0.5, 0.4, 140), f = OKLab.fit(wild);
  close(f[0], 0.5); close(OKLab.hue(f), 140, 1e-6); assert.ok(OKLab.chroma(f) < 0.4); assert.ok(OKLab.toLinear(f).every((v) => v >= -1e-4 && v <= 1 + 1e-4));
  const ok = OKLab.lch(0.5, 0.02, 200); assert.deepEqual(OKLab.fit(ok), ok); close(OKLab.fit([1.5, 0, 0])[0], 1); close(OKLab.fit([-1, 0, 0])[0], 0);
});
test('quiet palette: the deep blue-grey from the Swift, in-betweens as written', () => {
  const q = FluidPalette.quiet(); assert.equal(q.labs.length, 8);
  closeV(lab(q, 0), OKLab.lch(0.24, 0.028, 265)); closeV(lab(q, 4), OKLab.lch(0.80, 0.008, 260));
  const d = OKLab.lch(0.24, 0.028, 265), s = OKLab.lch(0.30, 0.016, 60), l = OKLab.lch(0.80, 0.008, 260);
  closeV(lab(q, 5), [(d[0] + s[0]) / 2, (d[1] + s[1]) / 2, (d[2] + s[2]) / 2]); closeV(lab(q, 7), [d[0] * 0.6 + l[0] * 0.4, d[1] * 0.6 + l[1] * 0.4, d[2] * 0.6 + l[2] * 0.4]);
  for (const v of q.labs) for (const c of v) assert.equal(c, Math.fround(c));                     // stored as 32-bit floats
});
test('palette mix is linear per colour; linear colours are clamped RGBA, 8 of them', () => {
  const a = FluidPalette.quiet(), b = new FluidPalette(a.labs.map((v) => [v[0] + 0.1, v[1], v[2]] as V3));
  closeV(lab(FluidPalette.mix(a, b, 0), 3), lab(a, 3)); closeV(lab(FluidPalette.mix(a, b, 1), 3), lab(b, 3)); close(lab(FluidPalette.mix(a, b, 0.5), 3)[0], lab(a, 3)[0] + 0.05, 1e-6);
  const c = new FluidPalette(Array(8).fill([0.9, 0.35, 0.3])).linearColours(); assert.equal(c.length, 32); for (let i = 0; i < 8; i++) { assert.equal(c[i * 4 + 3], 1); for (let k = 0; k < 3; k++) assert.ok(c[i * 4 + k] >= 0 && c[i * 4 + k] <= 1); }
  const q = FluidPalette.quiet().linearColours(); assert.ok(q[0] > 0 && q[0] < 0.1);                 // a dark palette stays dark in linear light
});
test('extract: too short a buffer gives the quiet palette', () => { assert.deepEqual(extractPalette(new Uint8Array(100)).labs, FluidPalette.quiet().labs); });
test('extract, a plain grey picture (#808080 = OKLab L 0.5999): the neutral palette, worked out from the Swift', () => {
  const p = extractPalette(img(() => [128, 128, 128])), L = 0.59987, base = 0.10 + L * 0.75;
  closeV(lab(p, 0), OKLab.lch(base, 0.012, 250), 2e-4);                                           // dominant: cool, chroma 0.012
  closeV(lab(p, 1), OKLab.lch(base + 0.10, 0.016, 60), 2e-4);                                     // secondary: faintly warm, lighter
  closeV(lab(p, 2), OKLab.lch(base - 0.05, 0.022, 265), 2e-4);                                    // accent
  closeV(lab(p, 3), OKLab.lch(0.20, 0.006, 250), 2e-4); closeV(lab(p, 4), OKLab.lch(0.80, 0.008, 250), 2e-4);   // darkest clamps to 0.20, lightest to 0.80
  const d = lab(p, 0), s = lab(p, 1), a = lab(p, 2), li = lab(p, 4);
  closeV(lab(p, 5), [(d[0] + s[0]) / 2, (d[1] + s[1]) / 2, (d[2] + s[2]) / 2], 1e-5); closeV(lab(p, 6), [(s[0] + a[0]) / 2, (s[1] + a[1]) / 2, (s[2] + a[2]) / 2], 1e-5);
  closeV(lab(p, 7), [d[0] * 0.6 + li[0] * 0.4, d[1] * 0.6 + li[1] * 0.4, d[2] * 0.6 + li[2] * 0.4], 1e-5);
});
test('extract, a very dark picture stays dark; a white one is capped at 0.58', () => {
  assert.ok(lab(extractPalette(img(() => [10, 10, 10])), 0)[0] < 0.30); close(lab(extractPalette(img(() => [255, 255, 255])), 0)[0], 0.58, 2e-4);
});
test('extract, solid red: dominant keeps red\'s hue and lightness with chroma capped at 0.17; fallbacks for secondary and accent', () => {
  const p = extractPalette(img(() => [255, 0, 0])), dom = lab(p, 0), sec = lab(p, 1), acc = lab(p, 2);
  close(dom[0], 0.62796, 2e-4); close(OKLab.chroma(dom), 0.17, 2e-4); close(OKLab.hue(dom), 29.234, 0.05);
  close(sec[0], 0.62796 + 0.06, 2e-4); close(OKLab.hue(sec), 59.234, 0.05); assert.ok(OKLab.chroma(sec) <= 0.17 + 1e-4);          // 30 degrees on, a little lighter
  close(acc[0], 0.62796 + 0.08, 2e-4); close(OKLab.hue(acc), (29.234 + 322) % 360, 0.05);                                           // analogous, lighter
  close(lab(p, 3)[0], 0.20, 2e-4); close(OKLab.hue(lab(p, 3)), 29.234, 0.05); assert.ok(OKLab.chroma(lab(p, 3)) <= 0.035 + 1e-4);    // darkest: a trace of the dominant hue
  close(lab(p, 4)[0], 0.80, 2e-4); assert.ok(OKLab.chroma(lab(p, 4)) <= 0.05 + 1e-4);
});
test('extract, half red and half green: the stronger bin is dominant, the other hue becomes secondary (green is OKLab hue 142.5)', () => {
  const p = extractPalette(img((x) => (x < 32 ? [255, 0, 0] : [0, 255, 0]))), dom = lab(p, 0), sec = lab(p, 1);
  close(OKLab.hue(dom), 29.234, 0.1); close(OKLab.hue(sec), 142.5, 0.1); close(sec[0], 0.74, 2e-4);                                 // green is lighter than 0.74, so it is brought down to the cap
  assert.ok(Math.abs(OKLab.hue(dom) - OKLab.hue(sec)) > 100);
});
test('aspect fill: the shorter side fills the square, the longer is centred and cropped', () => {
  const a = aspectFill(300, 200, 64); close(a.w, 96); close(a.h, 64); close(a.x, -16); close(a.y, 0);
  const b = aspectFill(100, 400, 64); close(b.w, 64); close(b.h, 256); close(b.x, 0); close(b.y, -96);
});
test('blend: 2 s smoothstep from when the cover changed; blur follows at 5/s; cover share, motion and dim formulas', () => {
  close(fluidBlendProgress(0, -100), 1); close(fluidBlendProgress(1, 0), 0.5); close(fluidBlendProgress(0.5, 0), 0.15625); close(fluidBlendProgress(5, 0), 1); close(fluidBlendProgress(-1, 0), 0);
  close(fluidShownBlur(-1, 0.2, 0.016), 0.2); close(fluidShownBlur(0, 1, 0.1), 0.5); close(fluidShownBlur(0, 1, 0.5), 1);
  close(fluidCoverMix(0.2), 0.44); close(fluidCoverMix(1), 0.12); close(fluidCoverMix(0), 0.52);
  assert.equal(fluidMotion(true), 0.35); assert.equal(fluidMotion(false), 1); close(fluidDim(0.5), 0.29); close(fluidDim(0), 0.14);
});
