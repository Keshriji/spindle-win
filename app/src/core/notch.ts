/** NotchShape.swift and the island sizing rules of IslandView.swift, ported. Units are device-independent pixels. */
import { WINDOWS_NOTCH_WIDTH, WING, COMPACT_HEIGHT, compactWidth } from './geometry';

export const CLOSED_HEIGHT = 32;      // IslandView.closedHeight: max(24, safeAreaInsets.top ?? 32); Windows has no safe area, so 32
const K = 0.5523;                      // a quarter circle as a cubic curve

/**
 * The island's outline as an SVG path in a 0..w x 0..h box. Attached to the notch (ear > 0.5) the top corners flare outwards
 * in a concave curve, the way the notch meets the top edge of the screen, so the island is a part of it, not a box stuck
 * underneath. Without an ear the top corners are ordinary rounded corners (`top`). The bottom corners are always rounded.
 */
export function notchPath(w: number, h: number, ear: number, top: number, bottom: number): string {
  const e = Math.max(0, Math.min(ear, w / 4, h / 4));
  const b = Math.max(0, Math.min(bottom, (w - 2 * e) / 2, h - e));
  const f = (n: number) => +n.toFixed(3);
  if (e > 0.5) {
    return [
      `M0 0`, `L${f(w)} 0`,
      `C${f(w - K * e)} 0 ${f(w - e)} ${f(e - K * e)} ${f(w - e)} ${f(e)}`,
      `L${f(w - e)} ${f(h - b)}`,
      `C${f(w - e)} ${f(h - b + K * b)} ${f(w - e - b + K * b)} ${f(h)} ${f(w - e - b)} ${f(h)}`,
      `L${f(e + b)} ${f(h)}`,
      `C${f(e + b - K * b)} ${f(h)} ${f(e)} ${f(h - b + K * b)} ${f(e)} ${f(h - b)}`,
      `L${f(e)} ${f(e)}`,
      `C${f(e)} ${f(e - K * e)} ${f(K * e)} 0 0 0`, `Z`,
    ].join(' ');
  }
  const t = Math.max(0, Math.min(top, w / 2, h / 2));
  return [
    `M${f(t)} 0`, `L${f(w - t)} 0`,
    `C${f(w - t + K * t)} 0 ${f(w)} ${f(t - K * t)} ${f(w)} ${f(t)}`,
    `L${f(w)} ${f(h - b)}`,
    `C${f(w)} ${f(h - b + K * b)} ${f(w - b + K * b)} ${f(h)} ${f(w - b)} ${f(h)}`,
    `L${f(b)} ${f(h)}`,
    `C${f(b - K * b)} ${f(h)} 0 ${f(h - b + K * b)} 0 ${f(h - b)}`,
    `L0 ${f(t)}`,
    `C0 ${f(t - K * t)} ${f(t - K * t)} 0 ${f(t)} 0`, `Z`,
  ].join(' ');
}

export interface IslandLook { w: number; h: number; ear: number; top: number; bottom: number; lift: number }

/**
 * The island's target size and shape (IslandView.w / h / ear / radius / lift) for the states built so far.
 * `playing` = a track is present (closed wings show the record and the bars). Attached to the notch unless `floating`.
 */
export function islandLook(o: { open: boolean; hasTrack: boolean; floating: boolean; notch?: number }): IslandLook {
  const n = o.notch ?? WINDOWS_NOTCH_WIDTH;
  const radius = o.open ? 24 : 14;
  const w = o.open ? compactWidth(n) : o.hasTrack ? n + WING * 2 : n;
  const h = o.open ? COMPACT_HEIGHT : CLOSED_HEIGHT;
  return { w, h, ear: o.floating ? 0 : o.open ? 10 : 4, top: o.floating ? radius : o.open ? 0 : radius, bottom: radius, lift: o.floating ? 10 : 0 };
}

/** SwiftUI .spring(response:dampingFraction:) as a stepped simulation (mass 1, stiffness (2pi/response)^2). */
export class Spring {
  value: number; velocity = 0; target: number;
  constructor(initial: number, private response = 0.42, private damping = 0.74) { this.value = initial; this.target = initial; }
  setResponse(r: number): void { this.response = r; }
  step(dt: number): number {
    const w = (2 * Math.PI) / this.response, k = w * w, c = 2 * this.damping * w;
    let left = Math.min(dt, 0.1);
    while (left > 0) { // sub-steps keep it stable at any frame rate
      const h = Math.min(left, 1 / 240);
      this.velocity += (-k * (this.value - this.target) - c * this.velocity) * h;
      this.value += this.velocity * h; left -= h;
    }
    return this.value;
  }
  get settled(): boolean { return Math.abs(this.value - this.target) < 0.02 && Math.abs(this.velocity) < 0.02; }
}
