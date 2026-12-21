import test from 'node:test';
import assert from 'node:assert/strict';
import { lensWords, lensTimings, lensYFrac, lensFrame, lensMetric, lensPlace, lensStreak, lensSlice, lensCracks, lensShardAt, lensBackdrop, lensIconKey, lensColumn, lensRange, lensShattering, LensSpec } from '../src/core/lens';
const close = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const measure = (t: string, fs: number) => [...t].length * fs * 0.5;

test('words: a line shares 92% of its time (at least 0.6 s) by length; only the last word ends the line; empty lines are skipped', () => {
  const w = lensWords([{ t: 0, s: 'hello big  world' }, { t: 4, s: '' }, { t: 4, s: 'next' }]);
  assert.deepEqual(w.map((x) => x.text), ['hello', 'big', 'world', 'next']); assert.deepEqual(w.map((x) => x.id), [0, 1, 2, 3]);
  close(w[0].start, 0); close(w[1].start, 3.68 * 5 / 13); close(w[2].start, 3.68 * 8 / 13); close(w[3].start, 4);
  assert.deepEqual(w.map((x) => x.lineEnd), [false, false, true, true]);
  close(lensWords([{ t: 0, s: 'a b' }, { t: 0.1, s: 'c' }])[1].start, 0.6 * 2 / 4);                // span never below 0.6 s; 1-letter words weigh 2
  close(lensWords([{ t: 10, s: 'solo' }])[0].start, 10);                                          // the last line is assumed 4 s long
});
test('icons: Lens has a few of its own, then Mist\'s table', () => { assert.equal(lensIconKey('Golden'), 'sparkles'); assert.equal(lensIconKey('call'), 'phone'); assert.equal(lensIconKey('love'), 'heart'); assert.equal(lensIconKey('table'), null); });
test('timings: a change lasts 55% of the gap to the previous word, between 0.05 and 0.16 s; 44% of it comes before the start', () => {
  const t = lensTimings(lensWords([{ t: 0, s: 'a' }, { t: 0.02, s: 'b' }, { t: 0.2, s: 'c' }, { t: 3, s: 'd' }]));
  close(t.dur[0], 0.16); close(t.lead[0], 0.16 * 0.44); close(t.dur[1], 0.05); close(t.dur[2], 0.18 * 0.55); close(t.dur[3], 0.16); close(t.lead[2], 0.18 * 0.55 * 0.44);
});
test('slots: height of the word before, the one sung and the next; continuous at -1, 0 and 1', () => {
  close(lensYFrac(-2), 0.22); close(lensYFrac(-1), 0.31); close(lensYFrac(-0.5), 0.4225); close(lensYFrac(0), 0.535); close(lensYFrac(0.5), 0.6175); close(lensYFrac(1), 0.70); close(lensYFrac(2), 0.79);
  for (const d of [-1, 0, 1]) { close(lensYFrac(d - 1e-9), lensYFrac(d + 1e-9), 1e-6); }
  close(lensColumn(1600, 900), 900 * 0.5625); close(lensColumn(500, 900), 500);
});
const words = lensWords([{ t: 10, s: 'one' }, { t: 12, s: 'two' }, { t: 14, s: 'three' }, { t: 16, s: 'four' }]); const tm = lensTimings(words);
test('frame: the change starts 0.07 s before the word, lasts 0.16 s, streak peaks in the middle, front glides on a smoothstep', () => {
  let f = lensFrame(words, tm.lead, tm.dur, 11.9); assert.equal(f.c, 0); close(f.bk, 0); close(f.front, 0);                 // not yet: word 1 begins at 11.9296
  f = lensFrame(words, tm.lead, tm.dur, 11.9296 + 0.08); assert.equal(f.c, 1); close(f.u, 0.5); close(f.bk, 1); close(f.front, 0.5);
  f = lensFrame(words, tm.lead, tm.dur, 12.5); assert.equal(f.c, 1); close(f.bk, 0); close(f.front, 1);
  f = lensFrame(words, tm.lead, tm.dur, 0); assert.equal(f.c, 0); close(f.bk, 0);                                         // before everything
  assert.deepEqual(lensRange(10, 5), { first: 1, last: 8 }); assert.deepEqual(lensRange(3, 0), { first: 0, last: 2 });
});
test('place: opacity 1 for the three slots, fading to 0 by two places; big words full size, small ones at 9.2% of the column', () => {
  const fs = 100, wv = 500, H = 900, fr = { c: 1, u: 2, bk: 0, front: 1 };
  const p0 = lensPlace(1, fr, 99, 98, 1, fs, wv, H); close(p0.big, 1); close(p0.a, 1); close(p0.y, 0.535 * H); close(p0.sc, 1, 1e-6); close(p0.small, 0.092 * 5);
  const pm = lensPlace(0, fr, 99, 98, 1, fs, wv, H); close(pm.d, -1); close(pm.a, 0.9); close(pm.y, 0.31 * H); close(pm.sc, 0.46, 1e-6); close(pm.b, 0);
  close(lensPlace(-1, { ...fr, front: 1.5 }, 99, 98, 1, fs, wv, H).a, (2 + -2.5 < 0 ? 0 : 0));                          // 2.5 places before: gone
  close(lensPlace(3, fr, 99, 98, 1, fs, wv, H).a, 0); close(lensPlace(2, fr, 99, 98, 1, fs, wv, H).a, 0.9 * 1 * 1 * 0 + Math.max(0, Math.min(1, 2 - 1)) * 0.9);
  assert.equal(lensPlace(1, { ...fr, bk: 0.7 }, 99, 98, 1, fs, wv, H).b, 0.7); assert.equal(lensPlace(3, { ...fr, bk: 0.7 }, 99, 98, 1, fs, wv, H).b, 0);   // only the three words in the streak
});
test('place: a landing wobbles and dies out over ~0.09 s; held words are still; shake 0 turns it off', () => {
  const fs = 100, wv = 500, H = 900, fr = { c: 1, u: 2, bk: 0, front: 1 };
  const landing = lensPlace(1, fr, 100, 100, 1, fs, wv, H), held = lensPlace(1, fr, 103, 100, 1, fs, wv, H), none = lensPlace(1, fr, 100, 100, 0, fs, wv, H);
  close(landing.sx, 0.035 * Math.sin(0.5) * fs); close(landing.sy, 0.06 * (0.9 + 0.35) * fs); close(landing.rot, 0.03 * Math.sin(1.2));          // since = 0: phase 0, damp 1, big 1
  assert.ok(Math.abs(held.sy) < 1e-9 + 0.06 * 1.25 * fs * Math.exp(-3 / 0.09) + 1e-9); close(none.sx, 0); close(none.sy, 0); close(none.rot, 0);
  close(lensPlace(1, fr, 99, 100, 1, fs, wv, H).sy, 0);                                                                                           // more than 0.05 s before the start: nothing yet
});
test('metric: font size is capped at 36% of the column and shrinks long words to 90%; 36 shards; icons add 62 per 100', () => {
  const wv = 500, a = lensMetric(0, 'hello', wv, 0.6, measure), b = lensMetric(1, 'extraordinarilyfantastic', wv, 0.6, measure), c = lensMetric(2, 'love', wv, 0.6, measure);
  close(a.fs, Math.min(0.36 * wv, 0.9 * wv / 2.5)); close(b.fs, 0.9 * wv / 12); close(c.fs, Math.min(0.36 * wv, 0.9 * wv / 2.62)); assert.equal(c.icon, 'heart');
  close(a.w, 2.5 * a.fs + 0.6 * a.fs); close(a.h, 1.5 * a.fs); close(a.gravity, 420 * wv / 540); assert.equal(a.shards.length, 36);
  const k = wv / 540;
  for (const s of a.shards) {
    close(s.g.x, (s.tri[0].x + s.tri[1].x + s.tri[2].x) / 3); close(s.g.y, (s.tri[0].y + s.tri[1].y + s.tri[2].y) / 3);
    assert.ok(Math.abs(s.vx - s.g.x * 1.7) <= 35 * k + 1e-9); assert.ok(Math.abs(s.vy - (s.g.y * 1.4 - 40 * k)) <= 35 * k + 1e-9); assert.ok(Math.abs(s.rot) <= 1.6);
  }
  const xs = a.shards.flatMap((s) => s.tri.map((p) => p.x)), ys = a.shards.flatMap((s) => s.tri.map((p) => p.y));
  close(Math.min(...xs), -a.w / 2); close(Math.max(...xs), a.w / 2); close(Math.min(...ys), -a.h / 2); close(Math.max(...ys), a.h / 2);          // the outline of the grid is not jittered
  assert.deepEqual(lensMetric(0, 'hello', wv, 0.6, measure), a);
});
test('streak: 8 glass copies (fading toward the ends) then 4 warm fringe copies added on top', () => {
  const s = lensStreak(0.9, 0.5); assert.equal(s.length, 12);
  close(s[0].j, -1); close(s[7].j, 1); close(s[0].opacity, 0.9 * 2.1 / 8 * 0.7); close(s[3].opacity, 0.9 * 2.1 / 8 * (1 - 0.3 * Math.abs(-1 / 7))); assert.ok(s.slice(0, 8).every((x) => !x.plus));
  assert.deepEqual(s.slice(8).map((x) => x.j), [-1, -0.55, 0.55, 1]); assert.ok(s.slice(8).every((x) => x.plus && Math.abs(x.opacity - 0.9 * 0.5 * 0.28) < 1e-12));
});
test('slices: barrel shaped, the middle stretches most; the cut strips tile the word', () => {
  const m = { w: 240, h: 100 }, s0 = lensSlice(0, m, 1, 1, 1), mid = lensSlice(5, m, 1, 1, 1);
  close(s0.dy, 100 * 0.16 * (1 - (0.5 / 12 * 2 - 1) ** 2 * 0.72)); close(s0.scaleY, 1 + 0.95 * (1 - (0.5 / 12 * 2 - 1) ** 2 * 0.72)); close(s0.scaleX, 1.07);
  assert.ok(mid.scaleY > s0.scaleY && mid.dy > s0.dy); close(s0.clipX, -120); close(s0.clipW, 20.5); close(lensSlice(11, m, 1, 1, 1).clipX + 20, 120);
  close(lensSlice(5, m, 1, 0, 1).scaleY, 1); close(lensSlice(5, m, 1, 1, 0).scaleY, 1);                      // no streak without b
});
test('cracks and shards: counts, timing, gravity with s squared, fade between 0.26 and 0.55 s', () => {
  const m = { w: 300, h: 150 }; assert.ok(lensShattering(-0.13) && lensShattering(0.59) && !lensShattering(-0.14) && !lensShattering(0.6));
  assert.equal(lensCracks(3, -0.14, m).length, 0); assert.equal(lensCracks(3, -0.07, m).length, 3); assert.equal(lensCracks(3, -0.0001, m).length, 6);
  for (const l of lensCracks(3, -0.01, m)) { assert.equal(l.length, 5); close(l[0].y, -45); close(l[4].y, -45 + 4 * 22.5); }
  const sh = { tri: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], g: { x: 10, y: 20 }, vx: 100, vy: -50, rot: 2 };
  let p = lensShardAt(sh, 0, 400); close(p.fade, 1); close(p.x, 10); close(p.y, 20); close(p.warm, 0.4);
  p = lensShardAt(sh, 0.4, 400); close(p.fade, 0.52585, 1e-4); close(p.x, (10 + 40) * 1.072); close(p.y, (20 - 20 + 400 * 0.16) * 1.072); close(p.rot, 0.8); close(p.warm, p.fade * 0.4 * 0.2);
  close(lensShardAt(sh, 0.55, 400).fade, 0); close(lensShardAt(sh, 0.6, 400).warm, 0);
});
test('backdrop: fog follows the slider, breathes, and thickens with the music; the lens drifts and sharp cover only shows while fog < 0.625', () => {
  const b = lensBackdrop(1600, 900, 0, 0.3, 0); close(b.wv, 506.25); close(b.fog, 0.27); close(b.cx, 800 + 506.25 * -0.04); close(b.cy, 900 * 0.412); close(b.r, 506.25 * 0.62); close(b.sharp, (1 - 0.27 * 1.6) * 0.75);
  close(lensBackdrop(1600, 900, 0, 0.7, 0).sharp, 0); close(lensBackdrop(1600, 900, 0, 0.7, 1).fog, 0.88); close(lensBackdrop(1600, 900, 0, 1, 1).fog, 1); close(lensBackdrop(1600, 900, 0, 0, 0).fog, 0);
  close(lensBackdrop(1600, 900, Math.PI / 2 / 0.7, 0.5, 0).fog, 0.5); assert.equal(LensSpec.samples, 8);
});
