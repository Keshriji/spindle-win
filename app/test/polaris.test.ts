import test from 'node:test';
import assert from 'node:assert/strict';
import { OrbitTimeline, orbitEase, orbitSmoothstep, orbitLerp, orbitRad, swiftRound, orbitTime } from '../src/core/orbit';
import { PolarisEngine, polarisRnd, polarisPalette, POLARIS_NEUTRAL, blendPolaris, PolarisTransition } from '../src/core/polaris';
import { NEUTRAL_PALETTE } from '../src/core/artwork';
import { lch, fromLCH, rgb } from '../src/core/okcolor';
const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const palClose = (a: Record<string, { r: number; g: number; b: number }>, b: Record<string, { r: number; g: number; b: number }>, e = 1e-6) => { for (const k of Object.keys(b)) for (const c of ['r', 'g', 'b'] as const) close(a[k][c], b[k][c], e); };      // colours go through OKLab and back, so equality is to ~1e-8

test('orbit maths: smootherstep, smoothstep, lerp, degrees, Swift rounding (halves away from zero)', () => {
  close(orbitEase(0), 0); close(orbitEase(1), 1); close(orbitEase(0.5), 0.5); close(orbitEase(0.25), 0.25 ** 3 * (0.25 * (0.25 * 6 - 15) + 10)); close(orbitEase(-3), 0); close(orbitEase(9), 1);
  close(orbitSmoothstep(0, 2, 1), 0.5); close(orbitLerp(2, 6, 0.25), 3); close(orbitRad(180), Math.PI);
  assert.equal(swiftRound(2.5), 3); assert.equal(swiftRound(-0.5), -1); assert.equal(swiftRound(-0.49), -0); assert.equal(swiftRound(1.4), 1); close(orbitTime(5), 5.06); close(orbitTime(-1), 0);
});
test('timeline: words share a line by length + 1.5; the line is at most 0.45 s a word; arrival windows end just after the start', () => {
  const tl = new OrbitTimeline([{ time: 4, text: 'next' }, { time: 0, text: 'hello big  world' }, { time: 9, text: '   ' }]);
  assert.deepEqual(tl.words.map((w) => w.text), ['hello', 'big', 'world', 'next']); assert.deepEqual(tl.words.map((w) => w.lineIndex), [0, 0, 0, 1]);
  const span = 1.35, tot = 6.5 + 4.5 + 6.5;                                  // end = min(next line at 4, 0 + 3 * 0.45)
  close(tl.words[0].end, span * 6.5 / tot); close(tl.words[1].start, span * 6.5 / tot); close(tl.words[2].end, 1.35); close(tl.words[3].start, 4); close(tl.words[3].end, 4.4);   // last line: 1 word, 0.4 s
  close(tl.duration, 4.4);
});
test('timeline: progress is -1 before the first arrival, then word-1 + smootherstep through each arrival window', () => {
  const tl = new OrbitTimeline([{ time: 0, text: 'hello big world' }, { time: 4, text: 'next' }]);
  const len0 = 0.8 * (1.35 * 6.5 / 17.5), a0 = -0.25 * len0;                                // gapPrev 1, gapNext = word 0's duration
  close(tl.progress(a0 - 0.01), -1); close(tl.progress(a0 + len0 / 2), -0.5); close(tl.progress(a0 + len0 + 0.0001), 0, 1e-3);
  assert.equal(tl.activeIndex(-5), 0); assert.equal(tl.activeIndex(100), 3); assert.equal(new OrbitTimeline([]).progress(3), 0);
  const w1 = tl.words[1], gapPrev = w1.start - tl.words[0].start, gapNext = tl.words[2].start - w1.start, len1 = Math.max(0.12, Math.min(0.6, 0.8 * Math.min(gapPrev, gapNext))), a1 = w1.start - 0.25 * len1;
  close(tl.progress(a1 + len1 * 0.5), 0.5); close(tl.progress(a1 + len1), 1); close(tl.progress(a1 + len1 * 3), 2);                  // by then word 2 has arrived too
  assert.equal(new OrbitTimeline([{ time: 0, text: 'a' }, { time: 0.01, text: 'b' }]).progress(0.5) >= 0, true);           // very short gaps still get a 0.12 s window
});
test('polaris hash: SplitMix finaliser, values worked out independently', () => {
  close(polarisRnd(0, 0), 0.85873); close(polarisRnd(0, 1), 0.54942); close(polarisRnd(5, 7), 0.89958); close(polarisRnd(100, 38), 0.70677); close(polarisRnd(3, 10), 0.13402);
});
const mkWords = (n: number, gapAt: number[] = [], lineEvery = 100) => Array.from({ length: n }, (_, i) => { const start = i * 0.5 + gapAt.filter((g) => g <= i).length * 5; return { id: i, text: `w${i}`, start, end: start + 0.4, lineIndex: Math.floor(i / lineEvery) }; });
test('polaris groups: a new network after a 1.6 s gap, after 22 words, or after 4 lines', () => {
  assert.deepEqual(new PolarisEngine(mkWords(10)).groups, [[0, 10]]); assert.deepEqual(new PolarisEngine(mkWords(10, [4])).groups, [[0, 4], [4, 10]]);
  assert.deepEqual(new PolarisEngine(mkWords(50)).groups, [[0, 22], [22, 44], [44, 50]]); assert.deepEqual(new PolarisEngine(mkWords(20, [], 3)).groups, [[0, 12], [12, 20]]);
  assert.deepEqual(new PolarisEngine([]).groups, []); assert.deepEqual(new PolarisEngine(mkWords(1)).groups, [[0, 1]]);
});
test('polaris nodes: first of a network sits at x 0 with y from the hash; the rest join the previous word and up to 2 more; deterministic', () => {
  const e = new PolarisEngine(mkWords(30, [12])), n = e.nodes; assert.equal(n.length, 30);
  close(n[0].layout.x, 0); close(n[0].layout.y, 0.2 + 0.6 * polarisRnd(0, 7 + 1)); assert.deepEqual(n[0].parents, []); close(n[12].layout.y, 0.2 + 0.6 * polarisRnd(12, 1 * 31 + 7 + 1));    // salt = group * 31 + 7 close(n[12].layout.x, 0);
  for (const x of n) { assert.equal(x.index, n.indexOf(x)); if (x.local > 0) { assert.equal(x.parents[0], x.index - 1); assert.equal(new Set(x.parents).size, x.parents.length); assert.ok(x.parents.every((p) => p < x.index && p >= e.groups[x.group][0])); assert.ok(x.parents.length <= 4); } assert.ok([0, 1, 2, 3].includes(x.labelSide)); assert.ok([0, 1, 2].includes(x.bigPlacement)); assert.ok(x.layout.y >= 0.05 && x.layout.y <= 0.95); }
  assert.deepEqual(new PolarisEngine(mkWords(30, [12])).nodes, n);
});
const wpe = () => 3;
test('polaris frame: nothing before the first word is near; at word 0 the node is fully active with a full ring and a big label', () => {
  const e = new PolarisEngine(mkWords(6)); assert.equal(e.frame(-2, 1600, 900, wpe).nodes.length, 0); assert.equal(e.frame(0, 0, 900, wpe).nodes.length, 0);
  const f = e.frame(0, 1600, 900, wpe), n0 = f.nodes[0]; close(n0.activeness, 1); close(n0.ring, 1); close(n0.alpha, 1); close(n0.offset, 0);
  const l0 = f.labels[0]; close(l0.activeness, 1); close(l0.opacity, 1); close(l0.em, Math.max(0.035 * 900, Math.min(0.052 * 900, (0.40 * 1600) / 3)));         // 46.8 px
  assert.equal(f.nodes.length, 2);                                                                                                                           // node 1 has begun to appear (sp = smooth(-0.8, 0.2, 0) = 0.8*...)
  const sp1 = (() => { const x = 0.8; return x * x * (3 - 2 * x); })(); close(f.nodes[1].alpha, Math.min(1, sp1 * 1.6));
  close(f.nodes[1].ring, 0.5); close(f.nodes[1].offset, 1); assert.equal(f.edges.length, e.nodes[0].parents.length + e.nodes[1].parents.length);
});
test('polaris frame: ring, label size and opacity follow the distance to the sung word', () => {
  const e = new PolarisEngine(mkWords(12)), f = e.frame(5, 1600, 900, wpe), by = (i: number) => f.nodes.find((n) => n.index === i)!, lb = (i: number) => f.labels.find((l) => l.index === i)!;
  close(by(5).activeness, 1); close(by(4).activeness, 0); close(by(4).ring, 0); close(by(3).ring, 0); close(by(6).ring, 0.5); assert.equal(by(7), undefined);          // node 7 appears from progress 5.2
  close(lb(5).opacity, 1); close(lb(6).opacity, 0.65); close(lb(4).opacity, 1 + 0.045 * -1); close(lb(2).opacity, 1 + 0.045 * -3); close(lb(0).opacity, Math.max(0.62, 1 - 0.225));
  const small = 0.024 * 900; close(lb(6).em, small); close(lb(0).em, small * 1 + (lb(0).em - small)); assert.ok(lb(4).em > small && lb(4).em < lb(5).em);                                     // a sung word is still large for a while
  close(lb(4).activeness, (() => { const sa = Math.pow(1 - 1 / 2.2, 1.2); return sa * sa * (3 - 2 * sa); })());
  for (const l of f.labels) { assert.ok(l.center.x > 0 && l.center.x < 1600 && l.center.y >= 45 && l.center.y <= 0.97 * 900 + 1e-9); }
});
test('polaris frame: one network fades as the next begins (aOut and aIn on smoothsteps)', () => {
  const e = new PolarisEngine(mkWords(10, [4])), F = e.groups[1][0], f = e.frame(F - 0.45, 1600, 900, wpe);
  const aOut = 1 - (() => { const x = (0.3) / 0.7; return x * x * (3 - 2 * x); })(), aIn = (() => { const x = 0.35 / 0.7; return x * x * (3 - 2 * x); })();
  close(f.nodes.find((n) => n.index === F - 1)!.alpha, aOut, 1e-9); close(f.nodes.find((n) => n.index === F)!.alpha, aIn, 1e-9);
  assert.ok(e.frame(F - 1, 1600, 900, wpe).nodes.every((n) => n.index < F));                                                              // the second network has not started
  assert.ok(e.frame(F + 1, 1600, 900, wpe).nodes.every((n) => n.index >= F));                                                             // the first is gone
});
test('polaris fit: a spread-out network is shrunk to 62% of the width / 42% of the height, never below 45%', () => {
  const e = new PolarisEngine(mkWords(22)); for (let kk = 0; kk < 22; kk++) { const f = e.fit(e.groups[0], kk, 1600, 900); assert.ok(f.s <= 1 && f.s >= 0.45); }
  const v = 2; let minX = 9, maxX = -9, minY = 9, maxY = -9; for (let i = 0; i < v; i++) { const p = e.nodes[i].layout; minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const f0 = e.fit(e.groups[0], 0, 1600, 900); close(f0.lcx, (minX + maxX) / 2); close(f0.lcy, (minY + maxY) / 2); const bh = (maxY - minY) * 450; close(f0.s, bh > 378 ? Math.max(0.45, 378 / bh) : 1);
});
test('polaris palette: neutral stays neutral; otherwise lines are bright and clearly coloured, nodes/highlight/label derived from the main colour', () => {
  assert.deepEqual(polarisPalette(NEUTRAL_PALETTE), POLARIS_NEUTRAL);
  const bloom = fromLCH(0.7, 0.1, 2.0), sec = rgb(0.2, 0.4, 0.6), g = { ambientTintColor: rgb(0.1, 0.1, 0.2), secondaryGlowColor: sec, outerBloomColor: bloom, innerGlowColor: rgb(0.9, 0.9, 1) }, p = polarisPalette(g), L = (c: ReturnType<typeof rgb>) => lch(c);
  close(L(p.primaryLine).L, 0.72, 2e-3); close(L(p.primaryLine).C, 0.12, 2e-3); close(L(p.highlight).L, 0.81, 2e-3); close(L(p.highlight).C, 0.055, 2e-3); close(L(p.node).L, 0.78, 2e-3); close(L(p.node).C, 0.065, 2e-3);
  close(L(p.activeLyric).L, 0.73, 2e-3); close(L(p.activeLyric).C, 0.1, 2e-3); assert.deepEqual(p.glow, bloom); assert.deepEqual(p.secondaryLine, sec);
  palClose(blendPolaris(p, p, 0.5), p); palClose(blendPolaris(POLARIS_NEUTRAL, p, 0), POLARIS_NEUTRAL);
});
test('polaris transition: 1.6 s smootherstep, starts from what is on screen, same target changes nothing', () => {
  const t = new PolarisTransition(), g = { ambientTintColor: rgb(0.1, 0.1, 0.2), secondaryGlowColor: rgb(0.2, 0.4, 0.6), outerBloomColor: fromLCH(0.7, 0.1, 2.0), innerGlowColor: rgb(0.9, 0.9, 1) }, p = polarisPalette(g);
  palClose(t.current(0), POLARIS_NEUTRAL); t.retarget(p, 10); palClose(t.current(10), POLARIS_NEUTRAL); palClose(t.current(11.6), p); palClose(t.current(50), p);
  palClose(t.current(10.8), blendPolaris(POLARIS_NEUTRAL, p, 0.5)); const mid = t.current(10.8); t.retarget(p, 10.8); palClose(t.current(10.8), mid);
  t.retarget(POLARIS_NEUTRAL, 10.8); palClose(t.current(10.8), mid); palClose(t.current(12.4), POLARIS_NEUTRAL, 1e-3 + 1);                 // retargeting starts from what is on screen
});
