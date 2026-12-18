/** LockMetrics, the lock card and lyric helpers from LockScreen.swift / LockEffects.swift / LockBigWords.swift. */
import type { RGB } from './okcolor';

export type LockMode = 0 | 1 | 2;                 // record, cover, lyrics (the order Needle moves through them)
export const LOCK_MODES = ['record', 'cover', 'lyrics'] as const;
export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

/** Every x, y and size is a percentage of the screen width (1 unit = 1% of the width). */
export class LockMetrics {
  constructor(public width: number, public height: number) {}
  get u(): number { return this.width / 100; }
  rect(x: number, y: number, w: number, h: number): Rect { const u = this.u; return { x: x * u, y: y * u, w: w * u, h: h * u }; }
  record(m: LockMode): Rect { return [this.rect(44.9, 29.9, 10.2, 10.2), this.rect(40.6, 44.8, 3.0, 3.0), this.rect(18.4, 47.6, 2.7, 2.7)][m]; }
  /** The record as drawn: in record mode it follows the size slider (lockRecordSize / 160, clamped 0.6...1.4). */
  recordRect(m: LockMode, size: number): Rect {
    const base = this.record(m);
    if (m !== 0) return base;
    const scale = Math.min(Math.max(size / 160, 0.6), 1.4);
    const w = base.w * scale, h = base.h * scale;
    return { x: base.x + base.w / 2 - w / 2, y: base.y + base.h / 2 - h / 2, w, h };
  }
  cover(m: LockMode): Rect { return [this.rect(40.2, 42.9, 3.2, 3.2), this.rect(40.7, 23.2, 18.6, 18.6), this.rect(13.7, 19.6, 25.8, 25.8)][m]; }
  card(m: LockMode): Rect { return [this.rect(39.3, 42.2, 21.3, 8.0), this.rect(39.7, 44.0, 20.5, 7.8), this.rect(17.6, 47.0, 18.0, 7.2)][m]; }
  lyrics(_m?: LockMode): Rect { return this.rect(51.4, 19.6, 27.0, 34.0); }
  coverRadius(m: LockMode): number { return [0.4, 1.4, 1.5][m] * this.u; }
  paddings(m: LockMode): { top: number; side: number; bottom: number } {
    const u = this.u; return m === 2 ? { top: 0.6 * u, side: 0.8 * u, bottom: 0.65 * u } : { top: 0.75 * u, side: 0.85 * u, bottom: 0.8 * u };
  }
  slot(m: LockMode): number { return (m === 2 ? 2.7 : 3.2) * this.u; }
  controlsCenter(m: LockMode): Point { const c = this.card(m), p = this.paddings(m); return { x: c.x + c.w / 2, y: c.y + c.h - p.bottom - 0.65 * this.u }; }
  controlCenters(m: LockMode): Point[] { const c = this.controlsCenter(m), g = 3.6 * this.u; return [{ x: c.x - g, y: c.y }, c, { x: c.x + g, y: c.y }]; }
  progressRect(m: LockMode): Rect {
    const c = this.card(m), p = this.paddings(m), u = this.u;
    const inner = c.h - p.top - p.bottom;
    const gap = Math.max(0, (inner - this.slot(m) - 0.9 * u - 1.3 * u) / 2);
    const y = c.y + p.top + this.slot(m) + gap;
    const x0 = c.x + p.side + 2.1 * u + 0.55 * u - 1.5, x1 = c.x + c.w - p.side - 2.1 * u - 0.55 * u + 1.5;
    return { x: x0, y, w: Math.max(1, x1 - x0), h: 0.9 * u };
  }
}

/** Clicking the card or art moves record -> cover -> lyrics -> record (LockScreenView.advance). */
export const nextMode = (m: LockMode): LockMode => ((m + 1) % 3) as LockMode;

// ---- lyric helpers ------------------------------------------------------------------------------

export function rgbToHsb(c: RGB): { h: number; s: number; b: number } {
  const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b), d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === c.r ? ((c.g - c.b) / d + 6) % 6 : mx === c.g ? (c.b - c.r) / d + 2 : (c.r - c.g) / d + 4;
  return { h: h / 6, s: mx === 0 ? 0 : d / mx, b: mx };
}
export function hsbToRgb(h: number, s: number, v: number): RGB {
  const i = Math.floor(h * 6) % 6, f = h * 6 - Math.floor(h * 6), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [{ r: v, g: t, b: p }, { r: q, g: v, b: p }, { r: p, g: v, b: t }, { r: p, g: q, b: v }, { r: t, g: p, b: v }, { r: v, g: p, b: q }][i];
}
/** vividColour: a pale or grey cover gives white; otherwise the cover's hue, saturation at least 0.55, brightness 0.98. */
export function vividColour(c: RGB): RGB {
  const { h, s } = rgbToHsb(c);
  return s < 0.12 ? { r: 1, g: 1, b: 1 } : hsbToRgb(h, Math.max(s, 0.55), 0.98);
}
/** lyricColour(mode, tint, custom, index): 1 album, 2 custom, 3 rainbow by line, else near-white. */
export function lyricColour(mode: number, tint: RGB, custom: RGB, index: number): RGB {
  switch (mode) {
    case 1: return vividColour(tint);
    case 2: return custom;
    case 3: return hsbToRgb((index % 12) / 12, 0.65, 1);
    default: return { r: 0.95, g: 0.95, b: 0.95 };
  }
}
export const lineHeight = (u: number) => 1.78 * u * 1.22 + 2 * 1.15 * u;
/** The scrolling column keeps the current line centred: offset = height/2 - (index*lh + lh/2). */
export const scrollOffset = (height: number, index: number, lh: number) => height / 2 - (index * lh + lh / 2);
/** Where the song is now: the last reading, plus the time since it while playing, plus the timing offset (lockLivePos). */
export const livePosition = (t: { position: number; isPlaying: boolean; polledAt: number } | null, nowMs: number, offset: number) =>
  t ? t.position + (t.isPlaying ? Math.max(0, nowMs - t.polledAt) / 1000 : 0) + offset : 0;
/** Lines other than the current one: white at 0.36 with "Next line" on, else 0.12. */
export const dimAlpha = (nextOn: boolean) => (nextOn ? 0.36 : 0.12);
export function mmss(sec: number): string { const s = Math.max(0, Math.floor(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
