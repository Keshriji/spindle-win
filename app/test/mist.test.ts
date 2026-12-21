import test from 'node:test';
import assert from 'node:assert/strict';
import { MistSpec, mistFog, mistDrift, mistSmooth, mistSstep, mistIconKey, MistPlayhead, mistLayout, MistTimeline, mistUniforms, appKitToCssWeight, mistClamp, upgradedCoverURL } from '../src/core/mist';
import type { AuraChunk } from '../src/core/aura';
const close = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const W = 1600, H = 900;
const measure = (t: string, fs: number) => [...t].length * fs * 0.5;
const mk = (texts: string[], starts: number[]): AuraChunk[] => texts.map((text, id) => ({ id, text, start: starts[id] }));

test('smoothstep helpers', () => { close(mistSmooth(0.5), 0.5); close(mistSmooth(-1), 0); close(mistSmooth(2), 1); close(mistSstep(10, 20, 15), 0.5); });
test('fog schedule: hand-computed points of the 19.6 s loop', () => {
  let f = mistFog(0); close(f.fog, 0); close(f.veil, 0.62); close(f.bank, 0);
  f = mistFog(0.95); close(f.fog, 0.92); close(f.bank, 0.03198, 1e-4);                       // opening haze fully in; bank sstep(0.8,2.2) at x = 0.107
  close(mistFog(3.0).fog, 0.92); close(mistFog(4.2).fog, 0.92 * Math.exp(-1.2 / 0.9));      // decays
  close(mistFog(5.19).fog, 0.92 * Math.exp(-2.19 / 0.9)); close(mistFog(5.3).fog, 0); close(mistFog(7).fog, 0);   // (the reference jumps 0.087 -> 0 at 5.2 s; at exactly 5.2 the wrap gives 5.1999...)
  f = mistFog(11.0); close(f.fog, 0.97 * 0.450074, 1e-4); close(f.veil, 0.24); close(f.bank, 0.5);   // long fog rising, still dark
  f = mistFog(13.5); close(f.fog, 0.97); close(f.veil, 0.55); close(f.bank, 1);               // fully bright
  close(mistFog(16.7).fog, 0);
});
test('fog and drift repeat every 19.6 s, also for negative time', () => {
  for (const t of [0.3, 1, 4.4, 11, 13.2, 17]) { close(mistFog(t + 19.6).fog, mistFog(t).fog, 1e-9); close(mistFog(t - 19.6 * 3).veil, mistFog(t).veil, 1e-9); close(mistDrift(t + 19.6), mistDrift(t), 1e-9); }
});
test('drift: none before 5.5 s, 0.007/s after, +0.004 push near 10 s, released by 14.2 s', () => {
  close(mistDrift(3), 0); close(mistDrift(9), 0.007 * 3.5); close(mistDrift(12.5), 0.007 * 7 + 0.004); close(mistDrift(14.2), 0); close(mistDrift(15), 0);
});
test('icons: the table (same words as the Swift, incl. see/eye/look/watch) and punctuation is ignored', () => {
  assert.equal(mistIconKey('Love,'), 'heart'); assert.equal(mistIconKey('WATCH'), 'eye'); assert.equal(mistIconKey('banana'), null); assert.equal(mistIconKey('dream'), 'moonstars');
});
test('playhead never steps back, except for a seek of more than 1.5 s', () => {
  const p = new MistPlayhead(); close(p.filtered(5), 5); close(p.filtered(4.8), 5); close(p.filtered(5.5), 5.5); close(p.filtered(3.9), 3.9); close(p.filtered(3.9), 3.9);
  p.reset(); close(p.filtered(1), 1);
});
test('layout: sizes, positions and clamps follow the Swift', () => {
  const ch = mk(['hello', 'a', 'extraordinarilyfantastic', 'love'], [0, 1, 2, 3]);
  const sp = mistLayout(ch, W, H, 0.59, measure);
  close(sp[0].fs, Math.min(H * 0.17, (W * 0.92) / (5 * 0.6)));                                   // 153 (height bound)
  close(sp[1].fs, Math.min(H * 0.17, (W * 0.92) / (2 * 0.6)));                                   // a 1-letter word counts as 2 characters
  close(sp[2].fs, (W * 0.92) / (24 * 0.6));                                                       // a long word is width bound (15 letters would still be height bound)
  close(mistLayout(mk(['extraordinarily'], [0]), W, H, 0.59, measure)[0].fs, H * 0.17);
  assert.equal(sp[3].icon, 'heart'); close(sp[3].width, measure('love', sp[3].fs, 0) + sp[3].fs * 0.7);   // the icon adds 0.7 em
  for (const s of sp) {
    const half = s.width / 2 + s.fs * 0.1;
    assert.ok(s.big.x >= W * 0.05 + half - 1e-9 && s.big.x <= Math.max(W * 0.95 - half, W * 0.05 + half) + 1e-9);
    assert.ok(s.big.y >= H * 0.47 - 1e-9 && s.big.y <= H * 0.53 + 1e-9);                     // 0.5 +- 0.03
    assert.ok(s.small.y >= H * 0.215 - 1e-9 && s.small.y <= H * 0.265 + 1e-9); assert.ok(s.small2.y >= H * 0.145 - 1e-9 && s.small2.y <= H * 0.195 + 1e-9);
    assert.ok(s.small.x >= W * 0.06 && s.small.x <= W * 0.94); assert.ok(s.exitSign === 1 || s.exitSign === -1);
  }
  assert.deepEqual(mistLayout(ch, W, H, 0.59, measure), sp);                                     // deterministic
  assert.equal(mistClamp(5, 10, 3), 10);                                                          // max(lo, hi) guard: a word wider than the screen is pinned to the left limit
});
test('fly-in curve: measured points and linear in between; hold scale grows 13% over a second and is capped at 1.2 s', () => {
  const tl = new MistTimeline(mk(['a'], [0]), W, H, 0.59, measure);
  close(tl.curve(0), 0); close(tl.curve(0.45), 0.52); close(tl.curve(0.5), 0.52 + 0.2 * (0.05 / 0.12)); close(tl.curve(1), 1); close(tl.curve(2), 1); close(tl.curve(-1), 0);
  close(tl.holdScale(-3), 1); close(tl.holdScale(1), 1.13); close(tl.holdScale(5), 1 + 0.13 * 1.44);
});
const song = mk(['one', 'two', 'three', 'four', 'five'], [10, 12, 14, 16, 18]);
test('timeline: curIndex, camera before the first word is still, camera at the first word is the word target', () => {
  const tl = new MistTimeline(song, W, H, 0.59, measure);
  assert.equal(tl.curIndex(9.9), -1); assert.equal(tl.curIndex(10), 0); assert.equal(tl.curIndex(15.99), 2); assert.equal(tl.curIndex(99), 4);
  assert.deepEqual(tl.camAt(5, 1), { x: 0, y: 0 }); // before the first word
  const c = tl.camAt(10.2, 1), s = tl.spots[0].big;
  close(tl.camAt(11.9, 1).x, (s.x - W / 2) * 0.55, 1e-9); close(tl.camAt(11.9, 1).y, (s.y - H / 2) * 0.55, 1e-9);   // glide finished (0.13 + 0.5 s later)
  close(tl.camAt(11.9, 0).x, 0); close(tl.camAt(11.9, 0).y, 0);
});
test('push-in: zero before the first word, ramps in over 60 ms after the delay, then eases back with 0.45 s', () => {
  const tl = new MistTimeline(song, W, H, 0.59, measure);
  close(tl.pushAt(5, 1), 0); close(tl.pushAt(10.1, 1), 0);                                      // still inside the enter delay
  close(tl.pushAt(10.13 + 0.03, 1), 0.035 * Math.exp(-0.03 / 0.45) * 0.5);
  close(tl.pushAt(10.13 + 0.45, 1), 0.035 * Math.exp(-1) * 1); close(tl.pushAt(10.6, 0), 0);
});
test('pose, camera off: word in front sits on its big spot at hold scale; the next two wait small and pale; the rest are hidden', () => {
  const tl = new MistTimeline(song, W, H, 0.59, measure), t = 11.9;      // word 0 landed at 10.48: held 1.42 s -> capped at 1.2 s
  const p0 = tl.pose(0, t, 0)!, sp = tl.spots;
  close(p0.x, sp[0].big.x); close(p0.y, sp[0].big.y); close(p0.s, 1 + 0.13 * 1.44); close(p0.a, 1); assert.equal(p0.moving, false); assert.equal(p0.pale, false); close(p0.r, 0);
  const p1 = tl.pose(1, t, 0)!; close(p1.x, sp[1].small.x); close(p1.y, sp[1].small.y); close(p1.s, 0.34); close(p1.a, 0.72); assert.equal(p1.pale, true);
  const p2 = tl.pose(2, t, 0)!; close(p2.x, sp[2].small2.x); close(p2.s, 0.27); close(p2.a, 0.5);
  assert.equal(tl.pose(3, t, 0), null); assert.equal(tl.pose(-1, t, 0), null); assert.equal(tl.pose(99, t, 0), null);
});
test('pose, camera off: mid fly-in the new word is half way along the curve and drawn with motion blur; the old word passes under', () => {
  const tl = new MistTimeline(song, W, H, 0.59, measure), sp = tl.spots, t = 12 + 0.13 + 0.175;     // u = 0.5 -> curve 0.60333
  const q = tl.curve(0.5), p1 = tl.pose(1, t, 0)!;
  close(p1.x, sp[1].small.x + (sp[1].big.x - sp[1].small.x) * q); close(p1.s, 0.34 + 0.66 * q); close(p1.a, 0.72 + 0.28 * Math.min(1, q * 1.6)); assert.equal(p1.moving, true); assert.equal(p1.pale, false);
  assert.equal(tl.pose(0, t, 0), null);                                                              // the old word is gone 0.1 s after the new one starts
  const t2 = 12.05, o = tl.pose(0, t2, 0)!, e = 0.25, Z = 1 - 0.78 * e, s0 = tl.holdScale(12 - (10 + 0.13 + 0.35));
  close(o.s, s0 / Z); close(o.y, H / 2 + ((sp[0].big.y - H / 2) + 0.35 * H * e) * s0 / Z); close(o.r, 6 * 0.5 * sp[0].exitSign); close(o.a, 1); assert.equal(o.moving, true);
});
test('the camera moves things: nearer words follow it more, and it rolls by -0.3 rad per screen width', () => {
  const tl = new MistTimeline(song, W, H, 0.59, measure), t = 11.9, cam = tl.camAt(t, 1), g = 1 + tl.pushAt(t, 1);
  const roll = -cam.x / W * 0.30, p = tl.pose(0, t, 1)!, s = tl.spots[0], sc = 1 + 0.13 * 1.44;
  const dx = (s.big.x - W / 2 - cam.x * sc) * g, dy = (s.big.y - H / 2 - cam.y * sc) * g;
  close(p.x, W / 2 + dx * Math.cos(roll) - dy * Math.sin(roll)); close(p.y, H / 2 + dx * Math.sin(roll) + dy * Math.cos(roll)); close(p.r, (roll * 180) / Math.PI); close(p.s, sc * g);
});
test('focus glow follows the front word, y up, and glides over 0.35 s', () => {
  const tl = new MistTimeline(song, W, H, 0.59, measure), a = tl.spots[0].big, b = tl.spots[1].big;
  close(tl.focusAt(2).x, a.x / W); close(tl.focusAt(2).y, 1 - a.y / H);
  close(tl.focusAt(12).x, a.x / W); close(tl.focusAt(12 + 0.35).x, b.x / W); close(tl.focusAt(12 + 0.175).x, (a.x + (b.x - a.x) * 0.5) / W);
  assert.deepEqual(new MistTimeline([], W, H, 0.59, measure).focusAt(1), { x: 0.5, y: 0.5 });
});
test('uniforms: 16 floats in the shader order; fog slider scales and caps; no timeline = centred, still camera', () => {
  const u = mistUniforms({ resW: 1600, resH: 900, aspect: 1, since: 13.5, pos: 0, amount: 0.5, camera: 0.5, timeline: null });
  assert.equal(u.length, 16); assert.deepEqual(u.slice(0, 3), [1600, 900, 1]); close(u[3], 13.5); close(u[4], 0.97); close(u[5], 0.55); close(u[6], 1);
  close(u[7], Math.sin(13.5 * 2 * Math.PI * 0.22) * 0.5); close(u[8], mistDrift(13.5)); close(u[9], 0); close(u[11], 0); assert.deepEqual(u.slice(12), [0.5, 0.5, 0, 0]);
  close(u[10], Math.min(1, (0.16 + 0.08 * Math.sin(13.5 * 2 * Math.PI * 0.2)) * 1));
  const hi = mistUniforms({ resW: 1, resH: 1, aspect: 1, since: 13.5, pos: 0, amount: 1, camera: 0.5, timeline: null });
  close(hi[4], Math.min(1, 0.97 * 1.5));                                                              // slider 1 -> scale min(1.5, 2) = 1.5
  const zero = mistUniforms({ resW: 1, resH: 1, aspect: 1, since: 13.5, pos: 0, amount: 0, camera: 0.5, timeline: null }); close(zero[4], 0); close(zero[10], 0);
  const tl = new MistTimeline(song, W, H, 0.59, measure), v = mistUniforms({ resW: W, resH: H, aspect: 1, since: 1, pos: 11.9, amount: 0.5, camera: 1, timeline: tl });
  close(v[14], tl.camAt(11.9, 1).x / W); close(v[15], tl.camAt(11.9, 1).y / H); close(v[9], -tl.camAt(11.9, 1).x / W * 0.3); close(v[11], tl.pushAt(11.9, 1));
});
test('weight: AppKit scale to CSS (0.4 bold, 0.56 heavy, 0.62 black; the reference 0.59 sits between)', () => {
  assert.equal(appKitToCssWeight(0.4), 700); assert.equal(appKitToCssWeight(0.56), 800); assert.equal(appKitToCssWeight(0.62), 900); assert.equal(appKitToCssWeight(0.59), 850); assert.equal(appKitToCssWeight(0.9), 900); assert.equal(appKitToCssWeight(-1), 400);
  assert.equal(MistSpec.loop, 19.6);
});

test('cover link upgrade: only Apple (mzstatic) links, only when they end in a size name', () => {
  assert.equal(upgradedCoverURL('https://is1-ssl.mzstatic.com/image/thumb/Music/ab/cd/100x100bb.jpg'), 'https://is1-ssl.mzstatic.com/image/thumb/Music/ab/cd/1400x1400bb.jpg');
  assert.equal(upgradedCoverURL('https://a.mzstatic.com/x/600x600.png'), 'https://a.mzstatic.com/x/1400x1400bb.png');
  assert.equal(upgradedCoverURL('https://i.ytimg.com/vi/abc/100x100bb.jpg'), 'https://i.ytimg.com/vi/abc/100x100bb.jpg'); assert.equal(upgradedCoverURL('not a url'), 'not a url');
  assert.equal(upgradedCoverURL('https://a.mzstatic.com/x/cover.jpg'), 'https://a.mzstatic.com/x/cover.jpg');
});
