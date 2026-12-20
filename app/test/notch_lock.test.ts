import test from 'node:test';
import assert from 'node:assert/strict';
import { notchPath, islandLook, Spring, CLOSED_HEIGHT } from '../src/core/notch';
import { LockMetrics, nextMode, vividColour, lyricColour, lineHeight, scrollOffset, livePosition, mmss, rgbToHsb } from '../src/core/lockmetrics';
const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('closed island: just the notch when idle, notch + two 28 px wings when a track is present; 32 px tall; ear 4, radius 14', () => {
  assert.deepEqual(islandLook({ open: false, hasTrack: false, floating: false }), { w: 190, h: 32, ear: 4, top: 14, bottom: 14, lift: 0 });
  assert.equal(islandLook({ open: false, hasTrack: true, floating: false }).w, 246);
  assert.equal(CLOSED_HEIGHT, 32);
});
test('open compact card: 310 x 130, ear 10, flat top (joins the notch), bottom radius 24', () => {
  assert.deepEqual(islandLook({ open: true, hasTrack: true, floating: false }), { w: 310, h: 130, ear: 10, top: 0, bottom: 24, lift: 0 });
});
test('floating variant (the optional "Floating oval") has no ear, round top and a 10 px lift', () => {
  const f = islandLook({ open: false, hasTrack: true, floating: true }); assert.equal(f.ear, 0); assert.equal(f.top, 14); assert.equal(f.lift, 10);
});
test('notchPath: with an ear the shape starts flush at both top corners and flares in; without, the corners are rounded', () => {
  const a = notchPath(246, 32, 4, 14, 14);
  assert.ok(a.startsWith('M0 0 L246 0 C')); assert.ok(a.endsWith('Z')); assert.match(a, /L242 18/);          // right side is inset by the ear and ends b above the bottom
  const b = notchPath(246, 32, 0, 14, 14); assert.ok(b.startsWith('M14 0 L232 0'));
  assert.doesNotMatch(notchPath(100, 40, 10, 0, 20), /NaN|undefined/);
  assert.doesNotMatch(notchPath(5, 3, 50, 50, 50), /NaN|undefined/);                                       // clamps tiny boxes like the Swift max/min
});
test('Spring: settles on the target, overshoots a little at damping 0.74, response 0.42 s', () => {
  const s = new Spring(0); s.target = 100; let peak = 0, t = 0;
  while (!s.settled && t < 5) { s.step(1 / 60); peak = Math.max(peak, s.value); t += 1 / 60; }
  assert.ok(s.settled); assert.ok(peak > 100 && peak < 110, `peak ${peak}`); assert.ok(t > 0.3 && t < 2.5, `settled at ${t}`);
});

test('LockMetrics matches the Swift rects (1920 px wide: u = 19.2)', () => {
  const m = new LockMetrics(1920, 1080), u = 19.2;
  close(m.u, u);
  const c = m.card(2); close(c.x, 17.6 * u); close(c.w, 18.0 * u); close(c.h, 7.2 * u);
  close(m.lyrics().x, 51.4 * u); close(m.cover(1).w, 18.6 * u);
  close(m.slot(2), 2.7 * u); close(m.slot(0), 3.2 * u);
  assert.deepEqual(m.paddings(2), { top: 0.6 * u, side: 0.8 * u, bottom: 0.65 * u });
});
test('record size slider: 160 is the base size, clamped to 0.6..1.4, centred on the same point (record mode only)', () => {
  const m = new LockMetrics(1000, 600), base = m.record(0);
  assert.deepEqual(m.recordRect(0, 160), base);
  close(m.recordRect(0, 240).w, base.w * 1.4);                               // 240/160 = 1.5, clamped to 1.4
  close(m.recordRect(0, 100).w, base.w * 0.625); close(m.recordRect(0, 20).w, base.w * 0.6);
  const r = m.recordRect(0, 240); close(r.x + r.w / 2, base.x + base.w / 2);
  assert.deepEqual(m.recordRect(2, 240), m.record(2));
});
test('progress bar strip and control centres derive from the card exactly like Swift', () => {
  const m = new LockMetrics(1000, 600), u = 10, c = m.card(0), p = m.paddings(0);
  const inner = c.h - p.top - p.bottom, gap = Math.max(0, (inner - 3.2 * u - 0.9 * u - 1.3 * u) / 2);
  close(m.progressRect(0).y, c.y + p.top + 3.2 * u + gap); close(m.progressRect(0).h, 0.9 * u);
  const cc = m.controlCenters(0); close(cc[1].x - cc[0].x, 3.6 * u); close(cc[1].y, c.y + c.h - p.bottom - 0.65 * u);
});
test('click order is record -> cover -> lyrics -> record', () => { assert.equal(nextMode(0), 1); assert.equal(nextMode(1), 2); assert.equal(nextMode(2), 0); });

test('vividColour: grey/pale covers give white, others keep their hue with saturation >= 0.55 and brightness 0.98', () => {
  assert.deepEqual(vividColour({ r: 0.5, g: 0.5, b: 0.5 }), { r: 1, g: 1, b: 1 });
  const v = vividColour({ r: 0.4, g: 0.3, b: 0.3 }); const h = rgbToHsb(v);
  close(h.b, 0.98); assert.ok(h.s >= 0.55 - 1e-9); close(h.h, rgbToHsb({ r: 0.4, g: 0.3, b: 0.3 }).h, 1e-9);
});
test('lyricColour modes', () => {
  const tint = { r: 0.2, g: 0.9, b: 0.4 }, custom = { r: 0.1, g: 0.2, b: 0.3 };
  assert.deepEqual(lyricColour(2, tint, custom, 0), custom);
  assert.deepEqual(lyricColour(0, tint, custom, 0), { r: 0.95, g: 0.95, b: 0.95 });
  assert.deepEqual(lyricColour(3, tint, custom, 0), lyricColour(3, tint, custom, 12));    // hue wraps every 12 lines
  assert.notDeepEqual(lyricColour(3, tint, custom, 1), lyricColour(3, tint, custom, 2));
  assert.equal(lyricColour(1, tint, custom, 0).g, 0.98);
});
test('scrolling lyrics: line height 1.78u*1.22 + 2*1.15u; the current line is centred', () => {
  close(lineHeight(10), 1.78 * 10 * 1.22 + 23); const lh = lineHeight(10);
  close(scrollOffset(340, 0, lh), 170 - lh / 2); close(scrollOffset(340, 5, lh) - scrollOffset(340, 4, lh), -lh);
});
test('live position adds elapsed time only while playing, plus the timing offset', () => {
  assert.equal(livePosition(null, 5000, 0.35), 0);
  close(livePosition({ position: 10, isPlaying: true, polledAt: 1000 }, 3500, 0.35), 12.85);
  close(livePosition({ position: 10, isPlaying: false, polledAt: 1000 }, 3500, 0.35), 10.35);
  assert.equal(mmss(75.9), '1:15'); assert.equal(mmss(-3), '0:00');
});
