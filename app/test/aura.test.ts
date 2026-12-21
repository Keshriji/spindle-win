import test from 'node:test';
import assert from 'node:assert/strict';
import { auraBuild, auraCurrent, unit, ease, layout, links, REFERENCE, bigWordFrame, bigWordWindow, bigWordIcon, lineProgress, terminalText, drumFont, drumFrame, drumWindow, auraHeart, auraLevel, perspectiveDistance } from '../src/core/aura';
const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('auraBuild: words spread across 92% of the line, weighted by length; the last line gets 4 s', () => {
  const c = auraBuild([{ t: 10, s: 'aa bbbb' }, { t: 20, s: 'hello' }], false);
  assert.deepEqual(c.map((x) => x.text), ['aa', 'bbbb', 'hello']);
  close(c[0].start, 10); close(c[1].start, 10 + (10 * 0.92 * 2) / 6);       // span 9.2, weights 2 and 4
  close(c[2].start, 20); assert.deepEqual(c.map((x) => x.id), [0, 1, 2]);
  assert.equal(auraBuild([{ t: 0, s: '   ' }], false).length, 0);          // empty lines make no chunks
});
test('auraBuild: pairing joins a short word (3 letters or fewer) with the next', () => {
  assert.deepEqual(auraBuild([{ t: 0, s: 'I love you so' }], true).map((x) => x.text), ['I love', 'you so']);
  assert.deepEqual(auraBuild([{ t: 0, s: 'I love you so' }], false).map((x) => x.text), ['I', 'love', 'you', 'so']);
});
test('auraCurrent: last chunk that has started, -1 before the first', () => {
  const c = auraBuild([{ t: 5, s: 'a b c' }], false);
  assert.equal(auraCurrent(c, 4.9), -1); assert.equal(auraCurrent(c, 5), 0); assert.equal(auraCurrent(c, 99), 2); assert.equal(auraCurrent([], 1), -1);
});
test('unit(): deterministic, in [0,1), and the formula the Swift uses', () => {
  for (let k = 0; k < 200; k++) for (const s of [1, 5, 6, 7]) { const v = unit(k, s); assert.ok(v >= 0 && v < 1); assert.equal(v, unit(k, s)); }
  const v = Math.sin(3 * 12.9898 + 5 * 78.233) * 43758.5453; close(unit(3, 5), v - Math.floor(v));
  close(ease(0), 0); close(ease(1), 1); close(ease(0.5), 0.5); close(ease(-3), 0); close(ease(9), 1);
});
test('layout: network 0 starts with the 14 traced reference points, then 2 more; all inside 0..1; later networks scatter and are stable', () => {
  const l0 = layout(0); assert.equal(l0.length, 16); assert.deepEqual(l0.slice(0, 14), REFERENCE);
  for (const seg of [0, 1, 2, 7]) { const l = layout(seg); assert.equal(l.length, 16); for (const p of l) { assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1); } assert.equal(layout(seg), l); }
  assert.notDeepEqual(layout(1), layout(2));
  const l1 = layout(1); let minD = 9; for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) minD = Math.min(minD, Math.hypot((l1[i].x - l1[j].x) * 2.4, l1[i].y - l1[j].y)); assert.ok(minD > 0.05, `points too close: ${minD}`);
});
test('links: always the previous word; at most one extra spoke, only to an early hub, never to itself or the previous', () => {
  let spokes = 0, total = 0;
  for (let seg = 0; seg < 3; seg++) for (let n = 1; n < 16; n++) {
    const k = seg * 16 + n, l = links(n, k, seg); total++;
    assert.equal(l[0], n - 1); assert.ok(l.length <= 2);
    if (l.length === 2) { spokes++; assert.ok(l[1] < n - 1 && l[1] <= 4 && l[1] >= 0); }
  }
  assert.ok(spokes > 0 && spokes < total, `${spokes} of ${total}`);                       // about half, as designed
  assert.deepEqual(links(1, 1, 0), [0]);
});
test('bigWordFrame: the front word is huge and upright; the next swells in italic from below; the old one shrinks up and fades', () => {
  const W = 1000, H = 600, f = bigWordFrame(5, 5, 'hello', W, H);
  close(f.fs, Math.min(H * 0.22, (W * 0.7) / (5 * 0.58))); assert.equal(f.y, 0); assert.ok(f.front && !f.isNext); close(f.fade, 1); close(f.motion, 0);
  const n = bigWordFrame(5, 6, 'world', W, H); assert.ok(n.isNext && !n.front); close(n.y, H * 0.26); close(n.fs, bigWordFrame(5, 5, 'world', W, H).fs * 0.28); close(n.fade, 0.95);
  const o = bigWordFrame(5, 4, 'old', W, H); assert.ok(o.y < 0); close(o.fade, 0.5);
  const far = bigWordFrame(5, 8, 'x', W, H); close(far.fade, 0);                          // |d| = 3 > 1 + 1/1.5
  const mid = bigWordFrame(5.5, 6, 'hi', W, H); close(mid.motion, 0.5);                    // half way through the roll: smeared
  assert.ok(bigWordFrame(-0.5, 0, 'a', W, H).motion >= 0);
  assert.equal(bigWordFrame(0, 0, 'a', W, H).fs, bigWordFrame(0, 0, 'ab', W, H).fs);       // one letter counts as two
});
test('bigWordWindow shows cur-2 ... cur+3 only', () => {
  const c = auraBuild([{ t: 0, s: 'a b c d e f g h i j' }], false);
  assert.deepEqual(bigWordWindow(c, 5).map((x) => x.id), [3, 4, 5, 6, 7, 8]); assert.deepEqual(bigWordWindow(c, 0).map((x) => x.id), [0, 1, 2, 3]); assert.deepEqual(bigWordWindow(c, 9).map((x) => x.id), [7, 8, 9]); assert.deepEqual(bigWordWindow([], 0), []);
  assert.deepEqual(bigWordWindow(c, -1).map((x) => x.id), [0, 1, 2, 3]);
});
test('bigWordIcon: drawable words get a picture, punctuation is ignored, others none', () => {
  assert.equal(bigWordIcon('Lights,'), 'bulb'); assert.equal(bigWordIcon('LOVE!'), 'heart'); assert.equal(bigWordIcon('table'), null);
});
test('lineProgress / terminalText follow the Swift', () => {
  const L = [{ t: 10, s: 'a' }, { t: 20, s: 'b' }];
  close(lineProgress(L, 0, 15), 0.5); assert.equal(lineProgress(L, 0, 99), 0.999); assert.equal(lineProgress(L, 0, 0), 0); close(lineProgress(L, 1, 22), 0.5); assert.equal(lineProgress(L, null, 5), 0);
  assert.equal(terminalText('hello world', 0), ''); assert.equal(terminalText('hello', 0.5), 'hell'); assert.equal(terminalText('hello', 0.625), 'hello'); assert.equal(terminalText('hello', 0.99), 'hello');
});

test('Aura drum: the front word is full size and sharp, and each step out follows 1/(1+1.7|d|), 42 deg, fade 1-0.42|d|', () => {
  const f0 = drumFrame(5, 5, 100); close(f0.scale, 1); close(f0.angle, 0); close(f0.fade, 1); close(f0.blur, 0); close(f0.y, 0);
  const f1 = drumFrame(6, 5, 100); close(f1.scale, 1 / 2.7); close(f1.angle, 42); close(f1.fade, 0.58); close(f1.blur, 0); close(f1.y, Math.sin(0.62) * 100);
  const m = drumFrame(5.5, 5, 100); close(m.blur, 0.5 * 16);                 // half way through a turn: motion blur peaks at 8
  const b = drumFrame(3, 5, 100); close(b.angle, -84); close(b.fade, 0.16); close(b.y, -Math.sin(1.24) * 100);
  assert.equal(drumFrame(8, 5, 100).fade, 0);                                // |d| >= 2.6: invisible
  close(drumFrame(7.3, 5, 1).fade, 1 - 0.42 * 2.3);                          // still faintly there at |d| = 2.3
  assert.equal(drumFrame(7.45, 5, 1).fade, 0);                               // max(0, 1 - 0.42|d|) hits 0 at |d| = 2.381, before the 2.6 cut
});
test('Aura drum: Swift .rounded() rounds halves away from zero, so a half-turn blurs the same either way', () => {
  close(drumFrame(4.5, 5, 1).blur, 8); close(drumFrame(5.5, 5, 1).blur, 8); close(drumFrame(4.75, 5, 1).blur, 4);
});
test('Aura drum: font size is min(30% of H, 80% of W over chars*0.56), 2 chars at least', () => {
  close(drumFont('hi', 1000, 1000), Math.min(300, 800 / (2 * 0.56))); close(drumFont('a', 1000, 1000), drumFont('ab', 1000, 1000));
  close(drumFont('wonderful', 1000, 1000), 800 / (9 * 0.56)); close(drumFont('wonderful', 1000, 200), 60);
});
test('Aura drum: window is cur-3 ... cur+4, clamped; empty before the first word, no chunks, or a short song', () => {
  const c = auraBuild([{ t: 0, s: 'a b c d e f g h i j k l' }], false);
  assert.deepEqual(drumWindow(c, 6).map((x) => x.id), [3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(drumWindow(c, 0).map((x) => x.id), [0, 1, 2, 3, 4]);
  assert.deepEqual(drumWindow(c, -1).map((x) => x.id), [0, 1, 2, 3, 4]);   // max(cur,0)+4 and lo clamps to 0
  assert.deepEqual(drumWindow(c, 11).map((x) => x.id), [8, 9, 10, 11]);
  assert.deepEqual(drumWindow([], 3), []);
});
test('Aura backdrop: heart radius grows with loudness; sways 3% of W and bobs 3% of H; breathing level when silent', () => {
  const a = auraHeart(1920, 1080, 0, 0), b = auraHeart(1920, 1080, 1, 0);
  close(a.radius, 540); close(b.radius, 1080 * 0.62); close(a.sway, 0); close(a.bob, 1080 * 0.03);
  close(auraHeart(1920, 1080, 0, Math.PI / 2 / 0.21).sway, 1920 * 0.03);
  close(auraLevel(true, 0.8, 5), 0.8); close(auraLevel(false, 0.8, 0), 0.35); close(auraLevel(false, 0, Math.PI / 2 / 1.3), 0.5);
  close(perspectiveDistance(1000, 40), 1000 / 0.55);
});
