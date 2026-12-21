/**
 * Lens (lock-screen lyric style 6): ported from LockLens.swift. Three words at a time in a portrait column; at each change
 * the words slide one place and smear into a glass streak; the last word of a line cracks and breaks into shards.
 * Pure maths: drawing is in renderer/lens.ts.
 */
import { unit } from './aura';
import { mistIconKey, mistSmooth, mistSstep, Measure } from './mist';
import type { LyricLine } from './lrc';

export const LensSpec = { colRatio: 0.5625, bigCap: 0.36, fit: 0.9, smallSize: 0.092, samples: 8, slices: 12, durMax: 0.16, durMin: 0.05, leadShare: 0.44, refWidth: 540 } as const;

export interface LensWord { id: number; text: string; start: number; lineEnd: boolean }
/** LensWords.build: one entry per word; a line's words share its time (92% of it, at least 0.6 s), weighted by length. */
export function lensWords(lines: LyricLine[]): LensWord[] {
  const out: LensWord[] = [];
  lines.forEach((line, i) => {
    const words = line.s.split(' ').filter((w) => w !== ''); if (words.length === 0) return;
    const start = line.t, end = i + 1 < lines.length ? lines[i + 1].t : start + 4, span = Math.max(0.6, (end - start) * 0.92);
    const weights = words.map((w) => Math.max([...w].length, 2)), total = weights.reduce((a, b) => a + b, 0); let acc = 0;
    words.forEach((w, g) => { out.push({ id: out.length, text: w, start: start + (span * acc) / total, lineEnd: g === words.length - 1 }); acc += weights[g]; });
  });
  return out;
}
/** LensIcon: its own few words, then Mist's table. */
const OWN: Record<string, string> = { call: 'phone', calls: 'phone', gold: 'sparkles', golden: 'sparkles', shine: 'sparkles', sparkle: 'sparkles', sparkles: 'sparkles' };
export const lensIconKey = (word: string): string | null => OWN[[...word.toLowerCase()].filter((c) => /\p{L}/u.test(c)).join('')] ?? mistIconKey(word);

/** The length of each change (0.05 ... 0.16 s, 55% of the gap to the previous word) and how much of it happens before the word's start. */
export function lensTimings(words: LensWord[]): { dur: number[]; lead: number[] } {
  const dur: number[] = [], lead: number[] = [];
  words.forEach((w, i) => { const gap = i > 0 ? w.start - words[i - 1].start : 1, d = Math.min(LensSpec.durMax, Math.max(LensSpec.durMin, gap * 0.55)); dur.push(d); lead.push(d * LensSpec.leadShare); });
  return { dur, lead };
}
/** Height of a word's slot (share of the screen height) for a place `d` words from the front: -1 the one before, 0 the one being sung, 1 the next. */
export function lensYFrac(d: number): number {
  if (d <= -1) return 0.31 + (d + 1) * 0.09;
  if (d <= 0) return 0.31 + (d + 1) * 0.225;
  if (d <= 1) return 0.535 + d * 0.165;
  return 0.70 + (d - 1) * 0.09;
}
/** The width of the portrait column. */
export const lensColumn = (W: number, H: number) => Math.min(W, H * LensSpec.colRatio);

export interface LensChange { c: number; u: number; bk: number; front: number }
/** Which word is being changed to, how far through the change (u), the streak strength (bk = sin(pi u)) and the front of the list. */
export function lensFrame(words: LensWord[], lead: number[], dur: number[], pos: number): LensChange {
  const n = words.length; let lo = 0, hi = n - 1, c = 0; const probe = pos + 0.1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (words[mid].start <= probe) { c = mid; lo = mid + 1; } else hi = mid - 1; }
  while (c > 0 && words[c].start - lead[c] > pos) c--;
  const u = (pos - (words[c].start - lead[c])) / dur[c], uu = Math.min(Math.max(u, 0), 1);
  return { c, u, bk: u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0, front: c - 1 + mistSmooth(uu) };
}
/** Which words are drawn: c-4 ... c+3, farthest first. */
export const lensRange = (n: number, c: number) => ({ first: Math.max(0, c - 4), last: Math.min(n - 1, c + 3) });

export interface Pt { x: number; y: number }
export interface LensShard { tri: Pt[]; g: Pt; vx: number; vy: number; rot: number }
export interface LensMetric { fs: number; w: number; h: number; icon: string | null; shards: LensShard[]; gravity: number }
/** LensStageModel.metric: font size, box and the shards (a jittered 6 x 3 grid, two triangles a cell) of word `i`. `wv` is the column width. */
export function lensMetric(i: number, text: string, wv: number, weight: number, measure: Measure, iconFor: (t: string) => string | null = lensIconKey): LensMetric {
  const icon = iconFor(text), extra = icon ? 62 : 0, em = (measure(text, 100, weight) + extra) / 100;
  const fs = Math.min(LensSpec.bigCap * wv, (LensSpec.fit * wv) / Math.max(em, 0.5)), w = em * fs + fs * 0.6, h = fs * 1.5, k = wv / LensSpec.refWidth;
  const grid: Pt[][] = [];
  for (let j = 0; j <= 3; j++) {
    const row: Pt[] = [];
    for (let c = 0; c <= 6; c++) {
      const edge = c === 0 || c === 6 || j === 0 || j === 3;
      const jx = edge ? 0 : (unit(i, c * 9 + j) - 0.5) * (w / 6) * 1.1, jy = edge ? 0 : (unit(i, c * 7 + j + 50) - 0.5) * (h / 3) * 1.1;
      row.push({ x: (c / 6) * w + jx - w / 2, y: (j / 3) * h + jy - h / 2 });
    }
    grid.push(row);
  }
  const shards: LensShard[] = [];
  for (let j = 0; j < 3; j++) for (let c = 0; c < 6; c++) {
    const a = grid[j][c], b = grid[j][c + 1], d = grid[j + 1][c], e = grid[j + 1][c + 1];
    const tris = unit(i, c + j * 6) > 0.5 ? [[a, b, e], [a, e, d]] : [[a, b, d], [b, e, d]];
    for (const tri of tris) {
      const gx = (tri[0].x + tri[1].x + tri[2].x) / 3, gy = (tri[0].y + tri[1].y + tri[2].y) / 3;
      const r = unit(i, Math.trunc(Math.abs(gx + gy))), spin = (unit(i, Math.trunc(Math.abs(gx))) - 0.5) * 3.2;
      shards.push({ tri, g: { x: gx, y: gy }, vx: gx * 1.7 + (r - 0.5) * 70 * k, vy: gy * 1.4 - 40 * k + (r - 0.5) * 70 * k, rot: spin });
    }
  }
  return { fs, w, h, icon, shards, gravity: 420 * k };
}

export interface LensPlace { d: number; big: number; a: number; y: number; small: number; b: number; sx: number; sy: number; rot: number; sc: number }
/**
 * Where and how one word is drawn: its distance `d` from the front, opacity, slot height and the landing wobble
 * ("each new word lands about 8 px low and wobbles for a few frames"). `m.fs` is the word's font size, `H` the screen height.
 */
export function lensPlace(k: number, fr: LensChange, pos: number, startOfC: number, shake: number, fs: number, wv: number, H: number): LensPlace {
  const d = k - fr.front, big = Math.min(1, Math.max(0, 1 - Math.abs(d)));
  let a = d < -1 ? 2 + d : d > 1 ? 2 - d : 1; a = Math.max(0, Math.min(1, a)) * (0.9 + 0.1 * big);
  const small = (LensSpec.smallSize * wv) / fs, b = Math.abs(d) < 1.01 ? fr.bk : 0;
  const since = pos - startOfC, damp = since > -0.05 ? Math.exp(-Math.max(since, 0) / 0.09) : 0, e = shake * damp * (0.35 + 0.65 * big), ph = 2 * Math.PI * 14 * since;
  return {
    d, big, a, y: lensYFrac(d) * H, small, b,
    sx: e * 0.035 * Math.sin(ph + 0.5) * fs, sy: e * 0.06 * (0.9 * Math.cos(ph) + 0.35) * fs, rot: e * 0.03 * Math.sin(ph + 1.2),
    sc: (small + (1 - small) * big) * (1 + 0.06 * e * Math.cos(ph * 0.5)),
  };
}
/** The streak: 8 shutter samples j = -1 ... 1 with their opacity, and the 4 warm fringe copies. */
export function lensStreak(a: number, b: number): { j: number; opacity: number; plus: boolean }[] {
  const out: { j: number; opacity: number; plus: boolean }[] = [], n = LensSpec.samples;
  for (let i = 0; i < n; i++) { const j = (i / (n - 1)) * 2 - 1; out.push({ j, opacity: ((a * 2.1) / n) * (1 - 0.3 * Math.abs(j)), plus: false }); }
  for (const j of [-1, -0.55, 0.55, 1]) out.push({ j, opacity: a * b * 0.28, plus: true });
  return out;
}
/** One vertical slice of a streak copy: its offset, scale and the x range it is cut to (in the word's own space). */
export function lensSlice(i: number, m: { w: number; h: number }, sc: number, j: number, b: number): { dy: number; scaleX: number; scaleY: number; clipX: number; clipW: number } {
  const n = LensSpec.slices, sw = m.w / n, u = ((i + 0.5) / n) * 2 - 1, bulge = 1 - u * u * 0.72;
  return { dy: j * b * m.h * sc * 0.16 * bulge, scaleX: sc * (1 + Math.abs(j) * b * 0.07), scaleY: sc * (1 + j * b * 0.95 * bulge), clipX: -m.w / 2 + i * sw, clipW: sw + 0.5 };
}
/** The word breaks when the next line starts: cracks from 0.14 s before, shards from then until 0.6 s after. */
export const lensShattering = (s: number) => s > -0.14 && s < 0.6;
/** Hairline cracks in the last moments before the break (s < 0): polylines relative to the word's centre. */
export function lensCracks(k: number, s: number, m: { w: number; h: number }): Pt[][] {
  const count = Math.max(0, Math.min(6, Math.ceil(((s + 0.14) / 0.14) * 6))), out: Pt[][] = [];
  for (let q = 0; q < count; q++) {
    let px = (unit(k, q) - 0.5) * m.w * 0.9, py = -m.h * 0.3; const line = [{ x: px, y: py }];
    for (let z = 1; z < 5; z++) { px += (unit(k, q * 9 + z) - 0.5) * m.w * 0.2; py += m.h * 0.15; line.push({ x: px, y: py }); }
    out.push(line);
  }
  return out;
}
/** Where one shard is `s` seconds after the break: fade, zoom, position (gravity pulls with s squared) and spin. */
export function lensShardAt(sh: LensShard, s: number, gravity: number): { fade: number; x: number; y: number; rot: number; warm: number } {
  const fade = 1 - mistSstep(0.26, 0.55, s), zoom = 1 + 0.18 * s;
  return { fade, x: (sh.g.x + sh.vx * s) * zoom, y: (sh.g.y + sh.vy * s + gravity * s * s) * zoom, rot: sh.rot * s, warm: fade * 0.4 * Math.max(0, 1 - s / 0.5) };
}

/** LensBackdrop geometry at time `t`: fog (0...1), the lens centre and radius in pixels. `level` is the loudness 0...1. */
export function lensBackdrop(W: number, H: number, t: number, lensFog: number, level: number): { fog: number; cx: number; cy: number; r: number; sharp: number; wv: number } {
  const wv = lensColumn(W, H), fog = Math.min(1, Math.max(0, lensFog * (0.9 + 0.1 * Math.sin(t * 0.7)) + 0.25 * level));
  return { fog, wv, cx: W / 2 + wv * (-0.04 + 0.02 * Math.sin(t * 0.7)), cy: H * (0.40 + 0.012 * Math.cos(t * 0.9)), r: wv * (0.62 + 0.015 * Math.sin(t * 1.1)), sharp: Math.max(0, 1 - fog * 1.6) * 0.75 };
}
