import test from 'node:test';
import assert from 'node:assert/strict';
import { hsb, glowColour, beatLevel, glowMetrics, GlowSettings } from '../src/renderer/beatglow';
import { DEFAULTS } from '../src/core/settings.generated';
const S = (o: Partial<GlowSettings> = {}): GlowSettings => ({ ...DEFAULTS, ...o });
const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('metrics at defaults match the Swift formulas (thickness 6, softness 12, intensity 1)', () => {
  const rest = glowMetrics(S(), 0), beat = glowMetrics(S(), 1);
  close(rest.depth, 18 * 2.2); close(beat.depth, 18 * 2.3 * 2.2);
  close(rest.soft, 0.25); close(beat.soft, 0.85); close(rest.power, 0.3); close(beat.power, 1);
  close(rest.thick, 1.2); close(rest.spread, 1);                              // "1 = the default of 12"
  close(glowMetrics(S({ glowIntensity: 0.5 }), 1).power, 0.5);
});
test('beat level: live audio only when "follows the music" and a recent sample; else exp(-4p) at the BPM', () => {
  assert.equal(beatLevel(S(), 100, 0.7, 0.2), 0.7);
  assert.equal(beatLevel(S({ glowMotion: 1 }), 100, 0.7, 0.2), Math.exp(-4 * (((100 * 100) / 60) % 1)));
  close(beatLevel(S(), 0, 0.7, 2), 1);                                          // stale audio: steady pulse, p = 0 -> 1
  close(beatLevel(S({ glowBPM: 60 }), 0.5, 0, 9), Math.exp(-2));
});
test('colour modes: album uses the cover colour, custom the picked one, rainbow turns hue at 0.08 per second', () => {
  const album = { r: 0.2, g: 0.9, b: 0.4 };
  assert.deepEqual(glowColour(S({ glowColorMode: 0 }), 5, album), album);
  assert.deepEqual(glowColour(S({ glowColorMode: 1, glowR: 0.1, glowG: 0.2, glowB: 0.3 }), 5, album), { r: 0.1, g: 0.2, b: 0.3 });
  const a = glowColour(S({ glowColorMode: 2 }), 0, album), b = glowColour(S({ glowColorMode: 2 }), 12.5, album);   // t*0.08 = 1.0 -> same hue
  close(a.r, b.r); close(a.g, b.g); close(a.b, b.b);
});
test('hsb matches the HSV definition', () => {
  assert.deepEqual(hsb(0, 1, 1), { r: 1, g: 0, b: 0 });
  const g = hsb(1 / 3, 1, 1); close(g.r, 0); close(g.g, 1);
  const c = hsb(0.5, 0.85, 1); close(c.r, 0.15); close(c.g, 1); close(c.b, 1);
  assert.deepEqual(hsb(0.2, 0, 0.5), { r: 0.5, g: 0.5, b: 0.5 });
});
