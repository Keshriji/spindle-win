/**
 * Backdrops of the full-screen lyric styles, ported from LockEffects.swift (SmokyBackdrop, BreathTrail, Specks, SoftCover).
 * Pure maths, so it can be tested without a screen. Aura's own backdrop maths lives in aura.ts (auraHeart, auraLevel).
 */

/** Wallpapers.swift SeededRNG: SplitMix64. */
export class SeededRNG {
  private s: bigint;
  private static M = (1n << 64n) - 1n;
  constructor(seed: number | bigint) { this.s = BigInt(seed) & SeededRNG.M; }
  next(): bigint {
    const M = SeededRNG.M;
    this.s = (this.s + 0x9E3779B97F4A7C15n) & M;
    let z = this.s;
    z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M;
    z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M;
    return z ^ (z >> 31n);
  }
  /** Swift's `generator.next(upperBound:)` for UInt64 (Lemire's multiply-shift with rejection). */
  nextBelow(upper: bigint): bigint {
    const M = SeededRNG.M;
    let m = this.next() * upper;
    if ((m & M) < upper) {
      const t = ((1n << 64n) - upper) % upper;
      while ((m & M) < t) m = this.next() * upper;
    }
    return m >> 64n;
  }
  /** `Double.random(in: lo...hi, using: &rng)` as the Swift standard library derives it: 53 random bits scaled by 2^-53 (closed range). */
  double(lo: number, hi: number): number {
    const rand = this.nextBelow((1n << 53n) + 1n);
    return (hi - lo) * (Number(rand) * 2 ** -53) + lo;
  }
}

export interface Speck { x: number; y: number; vx: number; vy: number; r: number; p: number }
/** The 70 drifting dots of `Specks`, in the order the Swift creates them (seed 42). */
export function makeSpecks(): Speck[] {
  const rng = new SeededRNG(42);
  return Array.from({ length: 70 }, () => ({ x: rng.double(0, 1), y: rng.double(0, 1), vx: rng.double(-0.004, 0.004), vy: rng.double(-0.003, 0.003), r: rng.double(0.6, 2.0), p: rng.double(0, 6.28) }));
}
/** Where speck `d` is at time `t` (fractions of the screen, wrapped into 0..1) and how opaque (0.25...0.75). */
export function speckAt(d: Speck, t: number): { x: number; y: number; alpha: number } {
  const wrap = (v: number) => (((v % 1) + 1) % 1);                 // truncatingRemainder, then +1, then truncatingRemainder
  return { x: wrap((d.x + d.vx * t) % 1), y: wrap((d.y + d.vy * t) % 1), alpha: 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.4 + d.p)) };
}

/** BreathTrail: the last seven zoom levels of the smoky backdrop, newest first, so older copies trail behind it. */
export class BreathTrail {
  private smooth = 0;
  scales: number[] = Array(7).fill(1.05);
  /** Feeds in the loudness (fast rise, slow fall) and returns the smoothed value. */
  step(level: number, slow: number): number {
    this.smooth = level > this.smooth ? level : this.smooth * 0.9 + level * 0.1;
    this.scales.pop(); this.scales.unshift(1.05 + 0.07 * this.smooth + 0.015 * slow);
    return this.smooth;
  }
}
/** SmokyBackdrop: loudness it reacts to. Live audio uses max(level, bass band); without audio a slow pulse stands in. */
export const smokyBass = (live: boolean, level: number, band0: number, t: number) => (live ? Math.max(level, band0) : 0.35 + 0.35 * Math.max(0, Math.sin(t * 1.6)));
export const SMOKY_GHOST_OPACITY = [0.85, 0.34, 0.2, 0.12];
/** The four ghost copies, drawn back to front (ForEach [3,2,1,0]): zoom from `scales[i*2]`, opacity from the table. */
export function smokyGhosts(trail: BreathTrail): { scale: number; opacity: number }[] {
  return [3, 2, 1, 0].map((i) => ({ scale: trail.scales[i * 2], opacity: SMOKY_GHOST_OPACITY[i] }));
}
/** Slow drift of each ghost copy. */
export const smokyDrift = (W: number, H: number, t: number) => ({ sway: Math.sin(t * 0.09) * W * 0.02, bob: Math.cos(t * 0.07) * H * 0.02, rot: Math.sin(t * 0.05) * 1.5 });

/** SwiftUI .saturation(s).brightness(b) on one 0...1 colour (luminance weights as CSS saturate(); brightness adds b). */
export function saturateBrightness(c: [number, number, number], sat: number, bright: number): [number, number, number] {
  const L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => Math.min(1, Math.max(0, L + (v - L) * sat + bright))) as [number, number, number];
}

/** SwiftUI `scaledToFill()` for an image of sw x sh in a frame of dw x dh: the source rectangle that is visible (centred crop). */
export function fillSource(sw: number, sh: number, dw: number, dh: number): { sx: number; sy: number; sw: number; sh: number } {
  const k = Math.max(dw / sw, dh / sh), vw = dw / k, vh = dh / k;
  return { sx: (sw - vw) / 2, sy: (sh - vh) / 2, sw: vw, sh: vh };
}
