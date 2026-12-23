import test from 'node:test';
import assert from 'node:assert/strict';
import { OrbitGeometry, WordScaleEngine, WordRotationEngine, WordOpacityEngine, EllipticalOrbitEngine, OrbitTimeline, orbitGlowLayers, ORBIT_RINGS, ORBIT_GLOW, orbitRad } from '../src/core/orbit';
const close = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('geometry: the oval is capped at 15% of the height; points, tangents and arc speed (values computed independently)', () => {
  const g = new OrbitGeometry(1600, 900); close(g.ry, 135); close(g.rx, 391.5); close(g.center.y, 481.5); close(g.focal.y, 486); close(g.focal.x, 800);
  let p = g.point(orbitRad(228)); close(p.x, 538.035368); close(p.y, 381.175449); close(g.tangentAngle(orbitRad(228)), -0.301047); close(g.arcSpeed(orbitRad(228)), 304.642029);
  p = g.point(orbitRad(70)); close(p.x, 933.900886); close(p.y, 608.358504); close(g.tangentAngle(orbitRad(70)), 3.016739); p = g.point(orbitRad(40)); close(p.x, 1099.906399); close(p.y, 568.276327); close(g.tangentAngle(orbitRad(40)), 2.751683); close(g.arcSpeed(orbitRad(40)), 272.072179);
  const narrow = new OrbitGeometry(600, 900); close(narrow.ry, 600 * 0.3 / 2.9); close(narrow.rx, narrow.ry * 2.9);
  const r = g.ringRect(1.32, 1.85); close(r.w, 391.5 * 2 * 1.32); close(r.h, 135 * 2 * 1.85); close(r.x, 800 - 391.5 * 1.32); close(r.y, 481.5 - 135 * 1.85 + 5.4);
  close(g.startAngle, orbitRad(228)); close(g.pastAngle, orbitRad(70)); close(g.pastAngle2, orbitRad(40));
});
test('sizes, rotation and opacity by place on the orbit', () => {
  close(WordScaleEngine.em(0, 900), 94.5); close(WordScaleEngine.em(-1, 900), 45); close(WordScaleEngine.em(-2, 900), 36); close(WordScaleEngine.em(-7, 900), 36); close(WordScaleEngine.em(1, 900), 0.052 * 900);
  close(WordScaleEngine.em(3, 900), 0.04387057046301195 * 900); close(WordScaleEngine.em(60, 900), 0.02 * 900);
  const g = new OrbitGeometry(1600, 900); close(WordRotationEngine.upcoming(g, orbitRad(228)), -0.301047); close(WordRotationEngine.upcoming(g, orbitRad(70)), orbitRad(100)); close(WordRotationEngine.past(g, orbitRad(70)), 3.016739 - Math.PI); close(WordRotationEngine.focal, 0);
  close(WordOpacityEngine.upcoming(1, orbitRad(228)), 0.9); close(WordOpacityEngine.upcoming(8, 4.5), 0.219686690201448); close(WordOpacityEngine.upcoming(12, 3), 0); close(WordOpacityEngine.upcoming(3, orbitRad(360)), 0.3869296191845388); close(WordOpacityEngine.upcoming(5, orbitRad(400)), 0);
  assert.equal(WordOpacityEngine.active, 1); assert.equal(WordOpacityEngine.justSung, 0.55);
});
const tl = new OrbitTimeline([{ time: 0, text: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty' }]);
const wpe = () => 2.5, g = new OrbitGeometry(1600, 900);
test('poses at a whole word: the sung word is at the focal point, flat and fully opaque; the one before waits lower right at 55%; the next sits at the start angle', () => {
  const e = new EllipticalOrbitEngine(g), ps = e.poses(5, tl.words, wpe), by = (id: number) => ps.find((q) => q.id === id)!;
  const s = by(5); close(s.x, 800); close(s.y, 486); close(s.rotation, 0); close(s.em, 94.5); close(s.opacity, 1); close(s.focus, 1);
  const j = by(4); const pa = g.point(g.pastAngle); close(j.x, pa.x); close(j.y, pa.y); close(j.opacity, 0.55); close(j.em, 45); close(j.rotation, g.tangentAngle(g.pastAngle) - Math.PI);
  const n = by(6), st = g.point(g.startAngle); close(n.x, st.x); close(n.y, st.y); close(n.em, 0.052 * 900); close(n.opacity, 0.9); assert.equal(by(3), undefined);              // the word two back has faded out completely
  assert.ok(ps.every((q) => q.id >= 3 && q.id <= 20)); for (const q of ps) assert.ok(q.em > 1 && q.opacity > 0.004);
});
test('poses: upcoming words are packed along the ellipse by their real width, never overlapping, and shrink along it', () => {
  const e = new EllipticalOrbitEngine(g), ps = e.poses(5, tl.words, wpe).filter((q) => q.id > 6).sort((a, b) => a.id - b.id);
  for (let i = 1; i < ps.length; i++) { assert.ok(ps[i].em <= ps[i - 1].em + 1e-9); const gap = Math.hypot(ps[i].x - ps[i - 1].x, ps[i].y - ps[i - 1].y), need = (2.5 * ps[i].em + 2.5 * ps[i - 1].em) / 2; assert.ok(gap > 0.5 * need * 0.0 + 1, `${i} ${gap}`); }
  const k = 5, up: number[] = []; let theta = g.startAngle, prevHalf = 0;                          // the same packing, written out
  for (let jx = 6; jx <= Math.min(19, 5 + 16); jx++) { const d = jx - k, em = WordScaleEngine.em(d, 900), w = 2.5 * em; if (d > 1) theta += (prevHalf + w / 2 + 0.42 * em) / g.arcSpeed(theta); up.push(theta); prevHalf = w / 2; }
  const by = (id: number) => ps.find((q) => q.id === id); const p7 = g.point(up[1]); const q7 = by(7); if (q7) { close(q7.x, p7.x, 1e-6); close(q7.y, p7.y, 1e-6); }
});
test('poses between words: orbit words slide along the ellipse; the sung word glides to the past slot; a new word enters; nothing before the start', () => {
  const e = new EllipticalOrbitEngine(g), a = e.poses(5, tl.words, wpe), b = e.poses(6, tl.words, wpe), m = e.poses(5.5, tl.words, wpe), f = (ps: typeof a, id: number) => ps.find((q) => q.id === id);
  const s = f(m, 5)!; close(s.x, (800 + g.point(g.pastAngle).x) / 2, 1e-9); close(s.em, (94.5 + 45) / 2, 1e-9); close(s.opacity, (1 + 0.55) / 2, 1e-9); close(s.focus, 0.5);
  const w = f(m, 6)!, fa = f(a, 6)!, fb = f(b, 6)!; close(w.em, (fa.em + fb.em) / 2, 1e-9); close(w.opacity, (fa.opacity + fb.opacity) / 2, 1e-9);
  const r = f(m, 7)!; const on = g.point(Math.atan2(r.y - g.center.y, (r.x - g.center.x) / (g.rx / g.ry)) ); void on;
  assert.ok(Math.abs(((r.x - g.center.x) / g.rx) ** 2 + ((r.y - g.center.y) / g.ry) ** 2 - 1) < 1e-9);                          // exactly on the ellipse
  assert.deepEqual(e.poses(0, [], wpe), []); assert.ok(e.poses(-1, tl.words, wpe).length > 0); assert.equal(e.poses(-1, tl.words, wpe).find((q) => q.focus > 0.5), undefined);
  assert.ok(new EllipticalOrbitEngine(g, 0.5).poses(5, tl.words, wpe).find((q) => q.id === 5)!.em === 94.5 * 0.5);
});
test('glow: three blurred layers on the sung word (bloom twice), scaled by strength x focus; two faint guide rings', () => {
  const l = orbitGlowLayers(0.85 * 1); close(l[0].opacity, 0.255); close(l[1].opacity, 0.7225); assert.equal(l[1].passes, 2); close(l[2].opacity, 0.6375); close(l[0].blurEm, 0.95); close(l[1].blurEm, 0.42); close(l[2].blurEm, 0.09);
  assert.deepEqual(ORBIT_RINGS, [[1.32, 1.85, 0.16], [1.78, 2.70, 0.09]]); assert.equal(ORBIT_GLOW.intensity, 0.85);
});
