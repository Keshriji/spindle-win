/**
 * Word timing, the constellation network and the Big Words stack: ported from LockEffects.swift (AuraTimeline, ConstellationGraph)
 * and LockBigWords.swift. Everything here is pure maths so it can be tested without a screen.
 */
import type { LyricLine } from './lrc';

export interface AuraChunk { id: number; text: string; start: number }

/** Splits every line into words and spreads their start times across the line, weighted by length (AuraTimeline.build). */
export function auraBuild(lines: LyricLine[], pairing: boolean): AuraChunk[] {
  const out: AuraChunk[] = [];
  lines.forEach((line, i) => {
    const words = line.s.split(' ').filter((w) => w !== '');           // split(separator: " ") drops empty parts
    if (words.length === 0) return;
    const groups: string[][] = [];
    for (let k = 0; k < words.length;) {
      const letters = [...words[k]].filter((c) => /\p{L}/u.test(c)).length;
      if (pairing && letters <= 3 && k + 1 < words.length) { groups.push([words[k], words[k + 1]]); k += 2; } else { groups.push([words[k]]); k += 1; }
    }
    const start = line.t;
    const end = i + 1 < lines.length ? lines[i + 1].t : start + 4;
    const span = Math.max(0.6, (end - start) * 0.92);
    const weights = groups.map((g) => Math.max(g.join(' ').length, 2));
    const total = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    groups.forEach((g, n) => { out.push({ id: out.length, text: g.join(' '), start: start + (span * acc) / total }); acc += weights[n]; });
  });
  return out;
}

/** Index of the last chunk that has started by `pos`, or -1 before the first (binary search, like the Swift). */
export function auraCurrent(chunks: AuraChunk[], pos: number): number {
  let lo = 0, hi = chunks.length - 1, answer = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (chunks[mid].start <= pos) { answer = mid; lo = mid + 1; } else hi = mid - 1; }
  return answer;
}

/** MistLayout.unit: a repeatable "random" number in 0...1, so the same word always lands in the same place. */
export function unit(k: number, salt: number): number {
  const v = Math.sin(k * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}
/** Smooth start and stop (smoothstep). */
export const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// ---- constellation ---------------------------------------------------------------------------------------
export interface Pt { x: number; y: number }
/** The first network's layout, traced from the reference video: 14 points in a 0...1 box. */
export const REFERENCE: Pt[] = [
  { x: 0.405, y: 0.44 }, { x: 0.581, y: 0.074 }, { x: 0.834, y: 0.44 }, { x: 0.72, y: 0.745 }, { x: 0.291, y: 0.556 }, { x: 0.131, y: 0.177 }, { x: 0.0, y: 0.609 },
  { x: 0.183, y: 1.0 }, { x: 0.131, y: 0.457 }, { x: 0.374, y: 0.835 }, { x: 0.687, y: 0.412 }, { x: 0.908, y: 0.815 }, { x: 1.0, y: 0.37 }, { x: 0.931, y: 0.0 },
];
const layouts = new Map<number, Pt[]>();
/** 16 points for network `seg`: the reference for the first, later ones scatter best-of-14 so they spread out and rarely touch. */
export function layout(seg: number): Pt[] {
  const hit = layouts.get(seg); if (hit) return hit;
  const pts: Pt[] = seg === 0 ? REFERENCE.map((p) => ({ ...p })) : [];
  while (pts.length < 16) {
    const i = pts.length; let best: Pt = { x: 0.5, y: 0.5 }, bestD = -1;
    for (let j = 0; j < 14; j++) {
      const cx = 0.02 + 0.96 * unit(seg * 97 + i, j * 2 + 1), cy = 0.02 + 0.96 * unit(seg * 97 + i, j * 2 + 2);
      let m = 9;
      for (const q of pts) { const dx = (cx - q.x) * 2.4, dy = cy - q.y; m = Math.min(m, Math.sqrt(dx * dx + dy * dy)); }
      if (m > bestD) { bestD = m; best = { x: cx, y: cy }; }
    }
    pts.push(best);
  }
  if (layouts.size > 40) layouts.clear();
  layouts.set(seg, pts); return pts;
}
/** Which earlier words word `n` (global index `k`) joins: always the one before it, and about half also one early "hub" word. */
export function links(n: number, k: number, seg: number): number[] {
  const out = [n - 1];
  if (n >= 2 && unit(k, 5) < 0.46) {
    const m = Math.min(5, n - 1);
    const pick = Math.min(m - 1, Math.floor(unit(k, 7) * m));
    const t = unit(k, 6) < 0.4 ? 0 : pick;
    const pts = layout(seg);
    const dx = (pts[t].x - pts[n].x) * 2.4, dy = pts[t].y - pts[n].y;
    if (t !== n - 1 && t !== n && Math.sqrt(dx * dx + dy * dy) < 1.1) out.push(t);
  }
  return out;
}

// ---- Big Words -------------------------------------------------------------------------------------------
/** Swift's .rounded(): halves round away from zero (JS Math.round rounds them up). */
const roundAway = (x: number) => Math.sign(x) * Math.round(Math.abs(x));
export interface BigWordFrame { fs: number; y: number; front: boolean; isNext: boolean; motion: number; fade: number; blur: number; scaleY: number }
/** BigWordView.body: where one word on the stack is, for the in-between cursor value `cursor` (the stack is animated, so this runs every frame). */
export function bigWordFrame(cursor: number, index: number, text: string, W: number, H: number): BigWordFrame {
  const d = index - cursor, a = Math.abs(d), t = Math.min(a, 1);
  const chars = Math.max([...text].length, 2);
  const big = Math.min(H * 0.22, (W * 0.7) / (chars * 0.58));
  const fs = big * (1 - 0.72 * t);
  const front = a < 0.5, isNext = d >= 0.5;
  const motion = Math.abs(d - roundAway(d));
  const fade = a > 1 ? Math.max(0, 1 - (a - 1) * 1.5) : d < 0 ? 1 - 0.5 * t : 1 - 0.05 * t;
  return { fs, y: d * H * 0.26, front, isNext, motion, fade, blur: motion * 18, scaleY: 1 + motion };
}
/** The words near the front are the only ones visible: cur-2 ... cur+3. */
export function bigWordWindow(chunks: AuraChunk[], cur: number): AuraChunk[] {
  if (chunks.length === 0) return [];
  const lo = Math.max(0, cur - 2), hi = Math.min(chunks.length - 1, Math.max(cur, 0) + 3);
  return lo <= hi ? chunks.slice(lo, hi + 1) : [];
}
/** A small picture beside a drawable word (BigWordIcon.table). Names are the macOS SF Symbols; the renderer draws its own glyph for the ones it has. */
const ICON_TABLE: Record<string, string> = {
  morning: 'sunrise', sunrise: 'sunrise', sun: 'sun', sunshine: 'sun', light: 'bulb', lights: 'bulb', night: 'moon', moon: 'moon', dream: 'moonstars', dreams: 'moonstars',
  star: 'star', stars: 'star', low: 'down', down: 'down', fall: 'down', falling: 'down', up: 'up', high: 'up', rise: 'up', rising: 'up', heart: 'heart', love: 'heart', kiss: 'heart',
  fire: 'flame', burn: 'flame', rain: 'rain', cloud: 'cloud', clouds: 'cloud', sky: 'cloud', cry: 'drop', tears: 'drop', ocean: 'waves', sea: 'waves', water: 'drop', music: 'note', song: 'note',
  sing: 'note', dance: 'dance', time: 'clock', world: 'globe', eyes: 'eye', home: 'house', fly: 'plane', run: 'run', cold: 'snow', snow: 'snow', money: 'dollar', phone: 'phone', car: 'car', gone: 'right', away: 'right',
};
export const bigWordIcon = (word: string): string | null => ICON_TABLE[[...word.toLowerCase()].filter((c) => /\p{L}/u.test(c)).join('')] ?? null;

// ---- the column styles (Focus, Terminal) -----------------------------------------------------------------
/** Progress through the current line, 0...0.999 (LockScreenLyrics.progress): the line's own length, or 4 s for the last one. */
export function lineProgress(lines: LyricLine[], i: number | null, pos: number): number {
  if (i === null || i < 0 || i >= lines.length) return 0;
  const start = lines[i].t, end = i + 1 < lines.length ? lines[i + 1].t : start + 4;
  return Math.max(0, Math.min(0.999, (pos - start) / Math.max(end - start, 0.5)));
}
/** The text Terminal has typed so far: the line is fully typed by 1/1.6 of the way through it. */
export const terminalText = (line: string, progress: number) => [...line].slice(0, Math.floor([...line].length * Math.min(1, progress * 1.6))).join('');

// ---- Aura: the turning drum (LockEffects.swift: AuraDrum, DrumWord, AuraBackdrop) -------------------------------
/** SwiftUI's `rotation3DEffect(perspective: 0.55)` on the drum word. */
export const DRUM_PERSPECTIVE = 0.55;
/** Degrees of drum turn per word. */
export const DRUM_DEGREES = 42;
/** Font size of one drum word (AuraDrum.word): `min(H*0.30, W*0.8 / (chars*0.56))`, at least 2 characters wide. */
export function drumFont(text: string, W: number, H: number): number {
  const chars = Math.max([...text].length, 2);
  return Math.min(H * 0.30, (W * 0.8) / (chars * 0.56));
}
export interface DrumFrame { scale: number; angle: number; fade: number; blur: number; y: number }
/** DrumWord.body: where a word sits, `index - cursor` words from the front. `spread` is `H * 0.42`. The cursor is animated, so this runs every frame. */
export function drumFrame(index: number, cursor: number, spread: number): DrumFrame {
  const d = index - cursor, a = Math.abs(d);
  return {
    scale: 1 / (1 + 1.7 * a),
    angle: d * DRUM_DEGREES,
    fade: a < 2.6 ? Math.max(0, 1 - 0.42 * a) : 0,
    blur: Math.abs(d - roundAway(d)) * 16,
    y: Math.sin(d * 0.62) * spread,
  };
}
/** AuraDrum.window: the chunks cur-3 ... cur+4 are the only ones that can be seen. */
export function drumWindow(chunks: AuraChunk[], cur: number): AuraChunk[] {
  if (chunks.length === 0) return [];
  const lo = Math.max(0, cur - 3), hi = Math.min(chunks.length - 1, Math.max(cur, 0) + 4);
  return lo <= hi ? chunks.slice(lo, hi + 1) : [];
}
/**
 * SwiftUI's perspective is "relative": the vanishing distance is the longer side of the view divided by `perspective`.
 * UNVERIFIED against a Mac (the formula is from how SwiftUI behaves, not from a document); it is one constant here.
 */
export const perspectiveDistance = (viewW: number, viewH: number, perspective = DRUM_PERSPECTIVE) => Math.max(viewW, viewH) / perspective;

/** AuraBackdrop geometry for time `t` (s) and loudness `level` 0...1: the dark heart's radius and its slow drift. */
export function auraHeart(W: number, H: number, level: number, t: number): { radius: number; sway: number; bob: number } {
  return { radius: Math.min(W, H) * (0.5 + 0.12 * level), sway: Math.sin(t * 0.21) * W * 0.03, bob: Math.cos(t * 0.17) * H * 0.03 };
}
/** Loudness AuraBackdrop uses: the live level, or a slow breathing 0.35 +- 0.15 when no audio has arrived for 1.5 s. */
export const auraLevel = (live: boolean, level: number, t: number) => (live ? level : 0.35 + 0.15 * Math.sin(t * 1.3));
