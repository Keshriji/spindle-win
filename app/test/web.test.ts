import test from 'node:test';
import assert from 'node:assert/strict';
import { WebRNG, webSlots, webConfigure, webFrame, webScale, webOrigin, webStrand, webStrands, webLeadGrowth, webRingRadius, webLabel, WebSpec, SpiderShapes, SpiderRoots, spiderBlend, spiderLeg, spiderParams, spiderMotion, webSamplePalette, webWashes, webCoverDrift, webGrain } from '../src/core/web';
import * as D from '../src/core/webdata';
const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

// an independent mulberry32 with BigInt, written from the Swift source
function ref(seed: number): () => number {
  let a = BigInt(seed) & 0xffffffffn; const M = 0xffffffffn;
  return () => { a = (a + 0x6D2B79F5n) & M; let t = ((a ^ (a >> 15n)) * (1n | a)) & M; t = (((t + (((t ^ (t >> 7n)) * (61n | t)) & M)) & M) ^ t) & M; return Number((t ^ (t >> 14n)) & M) / 4294967296; };
}
test('WebRNG matches an independent 32-bit implementation of the Swift generator', () => {
  for (const seed of [0, 7, 13, 110, 123456, 0xffffffff]) { const a = new WebRNG(seed), b = ref(seed); for (let i = 0; i < 200; i++) assert.equal(a.next(), b()); }
  const r = new WebRNG(7); for (let i = 0; i < 1000; i++) { const v = r.next(); assert.ok(v >= 0 && v < 1); }
});
test('slots: first on the outer ring, last near the middle, the rest shuffled and unique; deterministic per seed', () => {
  for (let seed = 0; seed < 40; seed++) for (const n of [1, 2, 3, 8, 15]) {
    const s = webSlots(seed, n); assert.equal(s.length, n); assert.equal(new Set(s).size, n); assert.ok(s.every((v) => v >= 0 && v < 15));
    assert.ok([4, 3, 0, 1, 2].includes(s[0])); if (n > 1) assert.ok([11, 10, 13, 14].includes(s[n - 1]));
    assert.deepEqual(webSlots(seed, n), s);
  }
  assert.notDeepEqual(webSlots(1, 8), webSlots(2, 8));
  // worked by hand through the Swift with the reference generator: seed 0 -> state 13, first and last picks
  const r = ref(13); const first = [4, 3, 0, 1, 2][Math.min(4, Math.trunc(r() * 5))]; assert.equal(webSlots(0, 5)[0], first);
});
test('configure: a line shares 92% of its time by length; the web appears 0.6 s early and leaves 1.65 s after the last word at the latest', () => {
  const w = webConfigure([{ t: 0, s: 'a b c' }, { t: 10, s: '' }, { t: 10, s: 'hello world' }]);
  assert.equal(w.length, 2); const L = w[0]; assert.deepEqual(L.words.map((x) => x.text), ['a', 'b', 'c']);
  close(L.words[1].start, 9.2 / 3, 1e-9); close(L.words[2].start, 2 * 9.2 / 3, 1e-9); close(L.origin, -0.6); close(L.end, 2 * 9.2 / 3 + 1.1 + 0.55); assert.deepEqual(L.words.map((x) => x.global), [0, 1, 2]);
  assert.deepEqual(w[1].words.map((x) => x.global), [3, 4]); close(w[1].origin, 10 - 0.6); close(w[1].end, Math.min(14, w[1].words[1].start + 1.65));      // the last line is 4 s long
});
test('configure: a line of more than 15 words becomes two webs; the first stops 1.2 s after its last word', () => {
  const words = Array.from({ length: 20 }, (_, i) => `w${i}`).join(' '), w = webConfigure([{ t: 0, s: words }, { t: 20, s: 'next' }]);
  assert.equal(w[0].words.length, 15); assert.equal(w[1].words.length, 5); assert.equal(w.length, 3);
  close(w[0].end, Math.min(w[0].words[14].start + 1.2, w[0].words[14].start + 1.65)); assert.deepEqual(w[1].words.map((x) => x.global), [15, 16, 17, 18, 19]);
  assert.notDeepEqual(w[0].slots.slice(0, 5), w[1].slots.slice(0, 5));          // each web has its own seed
});
test('frame: web index, word being sung and fade in/out', () => {
  const lines = webConfigure([{ t: 10, s: 'one two three' }, { t: 20, s: 'four' }]), L = lines[0];
  close(L.origin, 9.4); close(L.end, L.words[2].start + 1.65);                                                          // 16.668: the last word + 1.1 + 0.55 comes before the next line
  assert.equal(webFrame(lines, 5), null);
  let f = webFrame(lines, 9.4)!; assert.equal(f.li, 0); assert.equal(f.cur, -1); close(f.a, 0);
  f = webFrame(lines, 9.4 + 0.175)!; close(f.a, 0.5); f = webFrame(lines, 10.2)!; assert.equal(f.cur, 0); close(f.a, 1);
  f = webFrame(lines, L.words[2].start + 0.01)!; assert.equal(f.cur, 2);
  f = webFrame(lines, L.end - 0.275)!; close(f.a, 0.5); f = webFrame(lines, L.end)!; close(f.a, 0, 1e-9); f = webFrame(lines, 18)!; assert.equal(f.li, 0); close(f.a, 0);   // the web is gone, the next has not come yet
  f = webFrame(lines, 19.4 + 0.175)!; assert.equal(f.li, 1); close(f.a, 0.5); assert.equal(f.cur, -1);
});
test('screen mapping: scale fits 820 x 760 at 95%; the spider sits right of centre', () => {
  close(webScale(1640, 1520), 0.95 * 2); close(webScale(1920, 1080), 1080 / 760 * 0.95); const s = webScale(1920, 1080), o = webOrigin(1920, 1080, s); close(o.x, 960 + 150 * s); close(o.y, 540 + 10 * s);
});
test('strand: starts at (-6, 2) at the spider, ends at the spot, and is thick at the spider and thin at the word', () => {
  const p = { x: -300, y: -100 }, poly = webStrand(p, 1, 7.5, 0.2)!; assert.equal(poly.length, 38);
  const left = poly.slice(0, 19), right = poly.slice(19).reverse(), mid0 = { x: (left[0].x + right[0].x) / 2, y: (left[0].y + right[0].y) / 2 }, midN = { x: (left[18].x + right[18].x) / 2, y: (left[18].y + right[18].y) / 2 };
  close(mid0.x, -6, 1e-9); close(mid0.y, 2, 1e-9); close(midN.x, -300, 1e-9); close(midN.y, -100, 1e-9);
  const width = (i: number) => Math.hypot(left[i].x - right[i].x, left[i].y - right[i].y); close(width(0), 0.7 + 7.5, 1e-9); close(width(18), 0.7, 1e-9); assert.ok(width(0) > width(9) && width(9) > width(18));
  assert.equal(webStrand(p, 0, 7.5, 0.2), null);
  const half = webStrand(p, 0.5, 4, 0)!, hl = half.slice(0, 19), hr = half.slice(19).reverse();
  { const u = 0.5, v = 0.5, bx = -150 + 0, by = -50, ex = v * v * -6 + 2 * v * u * bx + u * u * -300, ey = v * v * 2 + 2 * v * u * by + u * u * -100; close((hl[18].x + hr[18].x) / 2, ex); close((hl[18].y + hr[18].y) / 2, ey); }   // half grown: the curve at u = g = 0.5
  assert.ok((hl[18].x + hr[18].x) / 2 > -300 && (hl[18].x + hr[18].x) / 2 < -6);
});
test('strands: the word being sung gets two bright ones that grow in 0.14 s; older words three thin ones that fade with age to a floor of 0.14', () => {
  const now = webStrands(5, 5, 10.07, 10); assert.equal(now.length, 2); close(now[0].g, 0.5); close(now[1].alpha, 0.95); close(now[1].w, 7.5);
  const old = webStrands(3, 5, 12, 10); assert.equal(old.length, 3); close(old[0].alpha, 0.3); close(old[1].alpha, 0.21); close(old[2].alpha, 0.15); assert.ok(old.every((s) => s.g === 1));
  close(webStrands(0, 9, 12, 10)[0].alpha, 0.14);
  close(webLeadGrowth(9.4, 10 - 0.6 + 0), 0.0); close(webLeadGrowth(10 - 0.6 + 0.1 + 0.2, 10 - 0.6), 0.2 / 0.5); close(webLeadGrowth(100, 0), 1); close(webRingRadius(0), 33); assert.ok(webRingRadius(1) < 17.01);
});
test('labels: small and dim until sung; the word being sung pops to 42 (x1.25 at the start); the last word swells to 114 with a glow; sung words shrink to 26', () => {
  const sm = webLabel(3, 5, 1, 10, 13, 14, -100); close(sm.size, 26); close(sm.alpha, 0.32); close(sm.y, -100 - 34); close(sm.glow, 0);
  const sm2 = webLabel(3, 5, 1, 10, 13, 14, 80); close(sm2.y, 80 + 34);
  const cur0 = webLabel(1, 5, 1, 10, 10, 11, -100); close(cur0.size, 42 * 1.25); close(cur0.alpha, 1); close(cur0.y, -100 - 46);
  const cur1 = webLabel(1, 5, 1, 12, 10, 11, -100); close(cur1.size, 42 * (1 + 0.25 * Math.exp(-24)), 1e-9);
  const last = webLabel(4, 5, 4, 20.3, 20, 99, -100); close(last.size, 114); close(last.glow, 46); close(last.y, -100 + 0 + -105); close(webLabel(4, 5, 4, 20.3, 20, 99, 100).y, 100 + 150);
  const mid = webLabel(4, 5, 4, 20.15, 20, 99, -100), e = 0.5; close(mid.size, 42 + 72 * e); close(mid.glow, 23);
  const old0 = webLabel(0, 5, 1, 10, 5, 10, -100); close(old0.size, 42); close(old0.alpha, 1); const old1 = webLabel(0, 5, 1, 10.25, 5, 10, -100); close(old1.size, 26); close(old1.alpha, 0.55); close(old1.y, -100 - (46 - 12));
});
test('spider data: traced outlines are all there (counts from LockWebData.swift) and the roots are the extreme points', () => {
  assert.equal(D.body.length, 233); assert.equal(D.leftHornStart.length, 220); assert.equal(D.leftHornFull.length, 220); assert.equal(D.rightHornStart.length, 220); assert.equal(D.rightHornFull.length, 220); assert.equal(D.leftOuterHorn.length, 118); assert.equal(D.rightOuterHorn.length, 151); assert.equal(D.leg.length, 46);
  close(D.body[0][0], -15.8); close(D.body[0][1], -129.8); close(D.leg[0][0], -53.6); close(D.leg[0][2], 0.8);
  assert.ok(SpiderShapes.leftStart.every((q) => q.x <= SpiderRoots.leftInner.x)); assert.ok(SpiderShapes.rightStart.every((q) => q.x >= SpiderRoots.rightInner.x));
  assert.ok(SpiderShapes.leftOuter.every((q) => q.x <= SpiderRoots.leftOuter.x)); assert.ok(SpiderShapes.rightOuter.every((q) => q.x >= SpiderRoots.rightOuter.x));
});
test('spider: horns blend between their shapes, the leg grows with a taper, parts unfold on their own schedule', () => {
  const a = [{ x: 0, y: 0 }, { x: 10, y: 10 }], b = [{ x: 10, y: 20 }, { x: 30, y: 30 }, { x: 99, y: 99 }]; const m = spiderBlend(a, b, 0.5); assert.equal(m.length, 2); close(m[0].x, 5); close(m[1].y, 20);
  const pts: [number, number, number][] = [[0, 0, 10], [10, 0, 10], [20, 0, 10], [30, 0, 10]];
  assert.equal(spiderLeg(0, pts)!.length, 4);                                   // two points (the start twice) -> a 4 vertex outline
  const full = spiderLeg(1, pts)!; assert.equal(full.length, 8);
  const wd = (i: number) => Math.hypot(full[i].x - full[7 - i].x, full[i].y - full[7 - i].y); close(wd(0), 10); close(wd(3), 2 * 5 * (1 / 3 + 0.35));   // width = 2 * (w/2) * taper, taper = min(1, (n-i)/3 + 0.35)
  assert.equal(spiderLeg(1, [[0, 0, 1]]), null); assert.ok(spiderLeg(0.5, D.leg)!.length > 4);
  let p = spiderParams(0, 0); close(p.s, 0); close(p.t2, 0); close(p.g, 0); p = spiderParams(1, 1); close(p.s, 1); close(p.t3, 1); close(p.g, 1); close(p.rock, 0.03); close(spiderParams(0.1 + 0.35, 0).s, 0.5);
  close(spiderParams(0.3 + 0.09, 0).t2, 0.5); close(spiderParams(0.5 + 0.09, 0).t3, 0.5); close(spiderParams(0.6 + 0.16, 0).g, 0.5);
  const mo = spiderMotion(Math.PI / 2 / 1.7, 2, 6, 10.1, 10); close(mo.bob, 4); close(mo.wob, Math.exp(-0.9) * Math.sin(4)); close(mo.progress, 0.4); assert.equal(spiderMotion(0, -1, 4, 0, 0).wob, 0); close(spiderMotion(0, 0, 1, 0, 0).progress, 0);
});
test('palette: six colours from a 3 x 2 grid of averages, boosted 50% about their mean; clamped', () => {
  const px = new Uint8Array(64 * 64 * 4); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const o = (y * 64 + x) * 4; const col = x < 21 ? [200, 100, 100] : x < 42 ? [100, 200, 100] : [100, 100, 200]; px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255; }
  const c = webSamplePalette(px); assert.equal(c.length, 6);
  const mean = (200 + 100 + 100) / 3 / 255, boost = (v: number) => Math.min(1, Math.max(0, mean + (v / 255 - mean) * 1.5)); close(c[0][0], boost(200), 1e-9); close(c[0][1], boost(100), 1e-9); close(c[3][0], c[0][0], 1e-9); close(c[1][1], boost(200), 1e-9); close(c[2][2], boost(200), 1e-9);
  const white = webSamplePalette(new Uint8Array(64 * 64 * 4).fill(255)); close(white[0][0], 1);
});
test('backdrop: six washes drifting on their own periods; cover drift; grain tile', () => {
  const w = webWashes(1600, 900, 0, 0); assert.equal(w.length, 6); close(w[0].x, 800); close(w[0].y, 900 * (0.5 + 0.38)); close(w[0].r, 1600 * 0.36); close(w[0].alpha, 0.55); close(webWashes(1600, 900, 0, 1)[0].alpha, 0.70); close(webWashes(1600, 900, 0, 5)[0].alpha, 1);
  close(w[1].x, 1600 * (0.5 + 0.42 * Math.sin(1.9))); const d = webCoverDrift(1600, 900, 0); close(d.scale, 1.3); close(d.dx, 0); close(d.dy, 45); close(webCoverDrift(1600, 900, Math.PI / 2 / 0.04).dx, -96);
  const g = webGrain(); assert.equal(g.length, 128 * 128 * 4); for (let i = 0; i < g.length; i += 4) { assert.equal(g[i + 3], 26); assert.ok(g[i] <= 26); }
  assert.deepEqual(webGrain(), g); assert.equal(WebSpec.slots.length, 15);
});
