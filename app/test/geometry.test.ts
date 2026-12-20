import test from 'node:test';
import assert from 'node:assert/strict';
import { compactWidth, fixedSize, windowFrame, hitBox, contains, DASH_WIDTH, DASH_HEIGHT, LICENCE_HEIGHT } from '../src/core/geometry';
test('constants equal the Swift values', () => { assert.equal(DASH_WIDTH, 432); assert.ok(Math.abs(DASH_HEIGHT - 158.4) < 1e-9); assert.ok(Math.abs(LICENCE_HEIGHT - 372) < 1e-9); });
test('compactWidth is clamped to 310...360', () => { assert.equal(compactWidth(190), 310); assert.equal(compactWidth(300), 360); assert.equal(compactWidth(100), 310); });
test('fixedSize follows ceil(widest*1.3+48) x ceil(tallest*1.3+28)', () => {
  // widest = max(432, 310, 305, 450) = 450 ; tallest = max(158.4, 372) + 10 = 382
  assert.deepEqual(fixedSize(), { width: Math.ceil(450 * 1.3 + 48), height: Math.ceil(382 * 1.3 + 28) });
});
test('window is centred on the display and flush with its top, also on a second monitor with an offset', () => {
  const f = windowFrame({ x: 1920, y: 0, width: 2560, height: 1440 });
  assert.equal(f.y, 0); assert.ok(Math.abs(f.x + f.width / 2 - (1920 + 1280)) <= 0.5);
});
test('hit box is the island plus 6 px; the transparent rest of the window is click-through', () => {
  const d = { x: 0, y: 0, width: 1920, height: 1080 }; const b = hitBox(d, { width: 310, height: 130 });
  assert.ok(contains(b, { x: 960, y: 100 })); assert.ok(!contains(b, { x: 960, y: 200 })); assert.ok(!contains(b, { x: 700, y: 10 }));
});
