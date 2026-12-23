import test from 'node:test';
import assert from 'node:assert/strict';
import { TidelineWave, WAVE_TRACES, emFraction, baseOpacity, weightForEm, WaveWordLayout, wavePalette, WAVE_NEUTRAL, blendWave, roleColour, wordGlowLayers, WaveEnergy, primaryWaveLayers, secondaryWaveLooks } from '../src/core/tideline';
import { OrbitTimeline } from '../src/core/orbit';
import { NEUTRAL_PALETTE } from '../src/core/artwork';
import { fromLCH, lch, rgb } from '../src/core/okcolor';
const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('wave: tapers to nothing at both ends, centre line at 57.5% of the height, area from 4% to 96% of the width', () => {
  const w = new TidelineWave(1600, 900); close(w.centerY, 517.5); close(w.xStart, 64); close(w.xEnd, 1536);
  for (let i = 0; i < 4; i++) { close(w.y(i, 0, 3, 0.5), w.centerY, 1e-9); close(w.y(i, 1, 3, 0.5), w.centerY, 1e-6); }
  close(w.u(0), 0); close(w.u(2000), 1); close(w.u(800), (800 - 64) / 1472); close(w.x(0.5), 800);
  assert.equal(WAVE_TRACES.length, 4);
});
test('wave: a hand-worked point (trace 0, u 0.25, t 2, energy 0.5)', () => {
  const w = new TidelineWave(1600, 900), tr = WAVE_TRACES[0], p1 = 2 * Math.PI * 1.1 * 0.25 + -0.9 * 2 + 0, p2 = 2 * Math.PI * 2.3 * 0.25 + 1.3 * 2 + 1.0;
  const expect = 517.5 + 0.016 * 900 * (0.62 * Math.sin(p1) + 0.38 * Math.sin(p2)) * Math.pow(Math.sin(Math.PI * 0.25), 0.7) * ((0.85 + 0.9 * 0.5) * (1 + 0.12 * Math.sin(2 * 0.5 + 0)));
  close(w.y(0, 0.25, 2, 0.5), expect); assert.ok(Math.abs(tr.amp - 0.016) < 1e-12);
  assert.ok(Math.abs(w.y(1, 0.5, 1, 1) - w.centerY) <= 0.020 * 900 * 1 * 1.9 * 1.12 + 1e-9);          // never more than amp * gain away
});
test('wave: slope angle is clamped to 0.45 rad and the path has 181 points from xStart to xEnd', () => {
  const w = new TidelineWave(1600, 900); for (let x = 0; x < 1600; x += 53) assert.ok(Math.abs(w.slopeAngle(x, 1.3, 1)) <= 0.45 + 1e-12);
  const wide = new TidelineWave(40, 4000); assert.ok(Math.abs(wide.slopeAngle(20, 0.7, 1)) <= 0.45 + 1e-12); assert.ok(Math.abs(wide.slopeAngle(20, 0.7, 1)) > 0.2);
  const p = w.path(2, 0, 0); assert.equal(p.length, 181); close(p[0].x, 64); close(p[180].x, 1536); assert.equal(w.path(0, 0, 0, 10).length, 11);
});
test('word sizes and opacity: piecewise tables from the Swift', () => {
  close(emFraction(-9), 0.030); close(emFraction(-5), 0.030); close(emFraction(-1), 0.074); close(emFraction(-0.5), 0.087); close(emFraction(0), 0.100); close(emFraction(0.5), 0.068); close(emFraction(1), 0.036); close(emFraction(5.5), 0.031); close(emFraction(20), 0.030);
  close(baseOpacity(0), 1); close(baseOpacity(0.5), 0.94); close(baseOpacity(1), 0.88); close(baseOpacity(2), 0.83); close(baseOpacity(9), 0.62); close(baseOpacity(-1), 0.85); close(baseOpacity(-2), 0.70); close(baseOpacity(-3), 0.55); close(baseOpacity(-8), 0.50);
  assert.equal(weightForEm(0.1), 800); assert.equal(weightForEm(0.085), 700); assert.equal(weightForEm(0.056), 700); assert.equal(weightForEm(0.055), 600); assert.equal(weightForEm(0.035), 600); assert.equal(weightForEm(0.034), 500);
});
const tl = new OrbitTimeline([{ time: 0, text: 'one two three four five six seven eight' }]), wpe = () => 2.5;
test('layout: the sung word is centred; neighbours are packed on either side with 0.28 em gaps; words lean with the wave but the sung one less', () => {
  const wave = new TidelineWave(1600, 900), lay = new WaveWordLayout(wave), poses = lay.poses(3, tl.words, 5, 0.3, wpe), by = (id: number) => poses.find((p) => p.id === id)!;
  close(by(3).x, 800); close(by(3).em, 90); close(by(3).opacity, 1); close(by(3).offset, 0);
  const em0 = 90, em1 = 0.036 * 900, w0 = 2.5 * em0, w1 = 2.5 * em1; close(by(4).x, 800 + w0 / 2 + 0.28 * Math.max(em1, em0) + w1 / 2, 1e-9);
  const em2 = 0.074 * 900, w2 = 2.5 * em2; close(by(2).x, 800 - w0 / 2 - 0.28 * Math.max(em2, em0) - w2 / 2, 1e-9);
  const waveY = wave.primaryY(800, 5, 0.3); close(by(3).y, waveY - (0.42 * 90 + 0.020 * 900 * 1 + 0.008 * 900 * 0)); close(by(3).rotation, wave.slopeAngle(800, 5, 0.3) * 0.35);
  assert.ok(poses.every((p) => p.opacity > 0.01 && p.x > -0.1 * 1600 && p.x < 1.1 * 1600));
  assert.deepEqual(new WaveWordLayout(wave).poses(3, [], 5, 0, wpe), []);
});
test('layout: between words the positions glide (lerp of the two layouts); words fade at the screen edges', () => {
  const wave = new TidelineWave(1600, 900), lay = new WaveWordLayout(wave), a = lay.poses(3, tl.words, 5, 0, wpe), b = lay.poses(4, tl.words, 5, 0, wpe), m = lay.poses(3.5, tl.words, 5, 0, wpe);
  const f = (ps: typeof a, id: number) => ps.find((p) => p.id === id)!.x; close(f(m, 4), (f(a, 4) + f(b, 4)) / 2, 1e-9);
  const small = new TidelineWave(300, 900), ps = new WaveWordLayout(small).poses(3, tl.words, 0, 0, wpe); assert.ok(ps.length > 0 && ps.length < 9);        // the rest are off the screen
  close(emFraction(0) * 900 * 1.5, 135); close(new WaveWordLayout(wave, 1.5).poses(3, tl.words, 0, 0, wpe).find((p) => p.id === 3)!.em, 135);
});
test('palette: neutral stays neutral; the rest from the main colour (outer bloom): lyric colour, pale tinted upcoming, wave, glow', () => {
  assert.deepEqual(wavePalette(NEUTRAL_PALETTE), WAVE_NEUTRAL);
  const bloom = fromLCH(0.7, 0.1, 2.0), sec = rgb(0.2, 0.4, 0.6), g = { ambientTintColor: rgb(0.1, 0.1, 0.2), secondaryGlowColor: sec, outerBloomColor: bloom, innerGlowColor: rgb(0.9, 0.9, 1) }, p = wavePalette(g), L = lch;
  assert.deepEqual(p.primary, bloom); assert.deepEqual(p.secondary, sec); assert.deepEqual(p.secondaryWave, sec); assert.deepEqual(p.lyricsGlow, bloom); assert.deepEqual(p.ambient, g.ambientTintColor);
  close(L(p.highlight).L, 0.80, 3e-3); close(L(p.highlight).C, 0.055, 3e-3); close(L(p.lyrics).L, 0.75, 3e-3); close(L(p.lyrics).C, 0.1, 3e-3); close(L(p.surrounding).L, 0.58, 3e-3); close(L(p.surrounding).C, 0.085, 3e-3);
  close(L(p.upcoming).L, 0.90, 3e-3); close(L(p.upcoming).C, 0.035, 3e-3); close(L(p.wave).L, 0.70, 3e-3); close(L(p.wave).C, 0.15, 5e-3); close(L(p.waveGlow).L, 0.67, 3e-3); close(L(p.waveGlow).C, 0.105, 3e-3);
  const z = blendWave(WAVE_NEUTRAL, p, 0); close(z.wave.r, WAVE_NEUTRAL.wave.r, 1e-6);
});
test('word colours: sung words are the dim colour, upcoming pale, the sung one the lyric colour', () => {
  const p = WAVE_NEUTRAL; const eq = (a: { r: number }, b: { r: number }) => close(a.r, b.r, 1e-6);
  eq(roleColour(-3, p), p.surrounding); eq(roleColour(3, p), p.upcoming); eq(roleColour(0, p), p.lyrics); eq(roleColour(-1, p), p.surrounding); eq(roleColour(1, p), p.upcoming);
  const half = roleColour(0.5, p); assert.ok(half.r > p.upcoming.r - 1e-6 || half.r < p.upcoming.r + 1e-6);
});
test('glow layers: only the sung word is fully lit; sung words keep a faint glow that fades over 3 words; upcoming words are plain', () => {
  let l = wordGlowLayers(0, 1); close(l[0].opacity, 0.26); close(l[1].opacity, 0.85); close(l[2].opacity, 0.70); assert.equal(l[1].passes, 2); close(l[0].blurEm, 0.90); close(l[1].blurEm, 0.40); close(l[2].blurEm, 0.08);
  l = wordGlowLayers(-1, 1); close(l[0].opacity, 0); close(l[1].opacity, 0.85 * 0.22); close(l[2].opacity, 0);
  close(wordGlowLayers(-2.5, 1)[1].opacity, 0.85 * 0.22 * (1 - 1.5 / 3)); close(wordGlowLayers(-4, 1)[1].opacity, 0); close(wordGlowLayers(2, 1)[1].opacity, 0); close(wordGlowLayers(0, 0.5)[1].opacity, 0.425);
  close(wordGlowLayers(-0.5, 1)[1].opacity, 0.85 * (0.5 + 0.22 * (1 + 0.5 / 3) * 0.5));      // the Swift does not clamp that term at 1 for offsets above -1
});
test('energy: a quarter of the way to each new level; the wave layers and the secondary looks', () => {
  const e = new WaveEnergy(); e.feed(1); close(e.value, 0.25); e.feed(1); close(e.value, 0.4375); e.feed(5); close(e.value, 0.4375 + 0.5625 * 0.25); e.feed(-3); assert.ok(e.value < 0.5);
  const L = primaryWaveLayers(0.5); assert.equal(L.length, 4); close(L[0].opacity, 0.25); close(L[1].opacity, 0.35); close(L[2].opacity, 0.95); close(L[3].width, 1.0);
  const s = secondaryWaveLooks(WAVE_NEUTRAL); assert.equal(s.length, 3); close(s[1][1], 0.34);
});
