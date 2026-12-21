/**
 * Mist (lock-screen lyric style 5): ported from LockMist.swift. The scene is a set of pure functions of the playback
 * position, so the words and the background (WebGL, mist.ts renderer) always agree on the camera. Everything here
 * is maths: no DOM, no Electron.
 */
import { AuraChunk, unit } from './aura';

export const MistSpec = {
  loop: 19.6, bigFont: 0.17, smallScale: 0.34, small2Scale: 0.27, smallAlpha: 0.72, small2Alpha: 0.50,
  enterDelay: 0.13, enterDur: 0.35, enterShutter: 0.022,
  enterCurve: [[0, 0], [0.06, 0.03], [0.14, 0.08], [0.23, 0.18], [0.34, 0.33], [0.45, 0.52], [0.57, 0.72], [0.66, 0.85], [0.77, 0.94], [0.86, 0.98], [0.94, 1], [1, 1]] as [number, number][],
  holdPush: 0.13, holdTime: 1.0, holdCap: 1.2,
  exitDur: 0.10, exitRot: 6, exitShutter: 0.13, exitNear: 0.22, exitDrop: 0.35, exitSide: 0.15,
  bigY: 0.06, smallY: 0.24, smallYv: 0.05, small2Y: 0.17, lateral: 0.40, lateral2: 0.20,
  camFollow: 0.55, camGlide: 0.5, camRoll: 0.30, push: 0.035, pushTime: 0.45,
  driftPerSec: 0.007, driftStart: 5.5, driftEnd: 12.5, driftRelease: 14.2, driftPush: 0.004,
  mistBase: 0.16, mistBreathe: 0.08, focusSmooth: 0.35, tracking: -0.04, shadowAlpha: 0.35,
} as const;

export const mistSmooth = (u: number) => { const x = Math.min(Math.max(u, 0), 1); return x * x * (3 - 2 * x); };
export const mistSstep = (a: number, b: number, x: number) => mistSmooth((x - a) / (b - a));
const wrapLoop = (t: number) => ((t % MistSpec.loop) + MistSpec.loop) % MistSpec.loop;

/** The fog runs by itself on a schedule measured in the reference (it does not follow the music). Repeats every 19.6 s. */
export function mistFog(t: number): { fog: number; veil: number; bank: number } {
  const tt = wrapLoop(t);
  let a = 0;
  if (tt >= 0.75) { if (tt < 3.0) a = mistSstep(0.75, 0.95, tt); else if (tt < 5.2) a = Math.exp(-(tt - 3.0) / 0.9); }
  const b = mistSstep(10.3, 11.8, tt) * (1 - mistSstep(16.3, 16.7, tt));
  const bright = mistSstep(12.0, 13.5, tt);
  const veilB = 0.24 + (0.55 - 0.24) * bright;
  const bankA = a > 0.05 ? mistSstep(0.8, 2.2, tt) : 0;
  const bankB = b > 0.05 ? 0.5 + 0.5 * bright : 0;
  return { fog: Math.max(a * 0.92, b * 0.97), veil: b > a * 0.9 ? veilB : 0.62, bank: Math.max(bankA, bankB) };
}
/** The cover slides slowly down, only while the long fog is not there. */
export function mistDrift(t: number): number {
  const tt = wrapLoop(t), S = MistSpec;
  const d = S.driftPerSec * Math.min(Math.max(tt - S.driftStart, 0), S.driftEnd - S.driftStart) + S.driftPush * mistSstep(9.5, 10.5, tt);
  return tt < S.driftStart ? 0 : d * (1 - mistSstep(S.driftEnd, S.driftRelease, tt));
}

/** MistIcon.table: the SF Symbol each word gets. Values here are the original glyph keys the renderer can draw (see glyphs in stages.ts). */
const ICONS: Record<string, string> = {
  morning: 'sunrise', sunrise: 'sunrise', sun: 'sun', sunshine: 'sun', light: 'bulb', lights: 'bulb', night: 'moon', moon: 'moon', dream: 'moonstars', dreams: 'moonstars', star: 'star', stars: 'star',
  low: 'down', down: 'down', fall: 'down', falling: 'down', up: 'up', high: 'up', rise: 'up', rising: 'up', heart: 'heart', love: 'heart', kiss: 'heart', fire: 'flame', burn: 'flame',
  rain: 'rain', cloud: 'cloud', clouds: 'cloud', sky: 'cloud', cry: 'drop', tears: 'drop', ocean: 'waves', sea: 'waves', water: 'drop', music: 'note', song: 'note', sing: 'note', dance: 'dance',
  time: 'clock', world: 'globe', eyes: 'eye', home: 'house', fly: 'plane', run: 'run', cold: 'snow', snow: 'snow', money: 'dollar', phone: 'phone', car: 'car', gone: 'right', away: 'right',
  see: 'eye', eye: 'eye', look: 'eye', watch: 'eye',
};
export const mistIconKey = (word: string): string | null => ICONS[[...word.toLowerCase()].filter((c) => /\p{L}/u.test(c)).join('')] ?? null;

/** MistPlayhead: the position never steps back, except for a real seek (more than 1.5 s back). */
export class MistPlayhead {
  private last: number | null = null;
  reset(): void { this.last = null; }
  filtered(p: number): number { if (this.last !== null) { if (p >= this.last || this.last - p > 1.5) this.last = p; } else this.last = p; return this.last ?? p; }
}

export interface Pt { x: number; y: number }
export interface MistSpot { big: Pt; small: Pt; small2: Pt; fs: number; width: number; icon: string | null; exitSign: number }
export const mistClamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
/** Measures a word in pixels at weight `weight` with Mist's tracking (the renderer measures with the real font; tests inject a stand-in). */
export type Measure = (text: string, fs: number, weight: number) => number;

export function mistLayout(chunks: AuraChunk[], W: number, H: number, weight: number, measure: Measure, iconFor: (text: string) => string | null = (t) => mistIconKey(t)): MistSpot[] {
  const S = MistSpec;
  return chunks.map((c, k) => {
    const chars = Math.max([...c.text].length, 2);
    const fs = Math.min(H * S.bigFont, (W * 0.92) / (chars * 0.6));
    const icon = iconFor(c.text);
    let width = measure(c.text, fs, weight); if (icon) width += fs * 0.7;
    const half = width / 2 + fs * 0.1;
    const big = { x: mistClamp(W * (0.5 + (unit(k, 1) - 0.5) * 0.26), W * 0.05 + half, W * 0.95 - half), y: H * (0.5 + (unit(k, 2) - 0.5) * S.bigY) };
    const sHalf = (width * S.smallScale) / 2;
    const small = { x: mistClamp(big.x + (unit(k, 3) - 0.5) * S.lateral * W, W * 0.06 + sHalf, W * 0.94 - sHalf), y: H * (S.smallY + (unit(k, 4) - 0.5) * S.smallYv) };
    const s2h = (width * S.small2Scale) / 2;
    const small2 = { x: mistClamp(small.x + (unit(k, 8) - 0.5) * S.lateral2 * W, W * 0.06 + s2h, W * 0.94 - s2h), y: H * (S.small2Y + (unit(k, 9) - 0.5) * S.smallYv) };
    return { big, small, small2, fs, width, icon, exitSign: unit(k, 6) < 0.7 ? 1 : -1 };
  });
}

export interface MistPose { x: number; y: number; s: number; a: number; r: number; moving: boolean; pale: boolean }

export class MistTimeline {
  readonly times: number[]; readonly spots: MistSpot[];
  private cx: number; private cy: number;
  constructor(readonly chunks: AuraChunk[], readonly W: number, readonly H: number, weight: number, measure: Measure, iconFor?: (t: string) => string | null) {
    this.times = chunks.map((c) => c.start); this.spots = mistLayout(chunks, W, H, weight, measure, iconFor); this.cx = W / 2; this.cy = H / 2;
  }
  /** The last word whose start time has passed, or -1 before the first. */
  curIndex(t: number): number { let lo = 0, hi = this.times.length - 1, ans = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (this.times[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; } return ans; }
  private target(k: number): Pt { if (this.spots.length === 0) return { x: 0, y: 0 }; const sp = this.spots[Math.max(0, Math.min(k, this.spots.length - 1))]; return { x: (sp.big.x - this.cx) * MistSpec.camFollow, y: (sp.big.y - this.cy) * MistSpec.camFollow }; }
  /** The camera glides toward each new front word (replayed from the last few words, so it is a pure function of `t`). */
  camAt(t: number, strength: number): Pt {
    const c = this.curIndex(t); if (c < 0 || this.spots.length === 0) return { x: 0, y: 0 };
    const k0 = Math.max(0, c - 4); let cam = this.target(k0);
    for (let k = k0 + 1; k <= c; k++) {
      const tt = k === c ? t : this.times[k + 1], u = mistSmooth((tt - this.times[k] - MistSpec.enterDelay) / MistSpec.camGlide), tg = this.target(k);
      cam = { x: cam.x + (tg.x - cam.x) * u, y: cam.y + (tg.y - cam.y) * u };
    }
    return { x: cam.x * strength, y: cam.y * strength };
  }
  /** A small push-in each time a word starts to fly in, easing back after. */
  pushAt(t: number, strength: number): number {
    const c = this.curIndex(t); if (c < 0) return 0;
    const a = Math.max(t - this.times[c] - MistSpec.enterDelay, 0);
    return strength * MistSpec.push * Math.exp(-a / MistSpec.pushTime) * Math.min(1, a / 0.06);
  }
  /** The measured fly-in curve: share of the time -> share of the way. */
  curve(u: number): number {
    if (u <= 0) return 0; if (u >= 1) return 1;
    const c = MistSpec.enterCurve;
    for (let i = 1; i < c.length; i++) if (u <= c[i][0]) { const a = c[i - 1], b = c[i]; return a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]); }
    return 1;
  }
  /** The word in front is not still: it grows about 13 percent over its first second, speeding up. */
  holdScale(tau: number): number { const x = Math.min(Math.max(tau, 0), MistSpec.holdCap) / MistSpec.holdTime; return 1 + MistSpec.holdPush * x * x; }
  private landed(k: number) { return this.times[k] + MistSpec.enterDelay + MistSpec.enterDur; }
  /** Where the front of the list is: one word along at each word's start (after the old word has begun to leave). */
  front(t: number): { c: number; p: number } { const c = this.curIndex(t); if (c < 0) return { c, p: -1 }; return { c, p: c - 1 + this.curve((t - this.times[c] - MistSpec.enterDelay) / MistSpec.enterDur) }; }
  /** A point on screen as seen through the moving camera: nearer things (bigger s) follow the camera more, then a push-in and a small roll. */
  place(x: number, y: number, s: number, t: number, strength: number): { x: number; y: number; rollDeg: number; g: number } {
    const cam = this.camAt(t, strength), g = 1 + this.pushAt(t, strength), roll = (-cam.x / Math.max(this.W, 1)) * MistSpec.camRoll;
    const dx = (x - this.cx - cam.x * s) * g, dy = (y - this.cy - cam.y * s) * g, cr = Math.cos(roll), sr = Math.sin(roll);
    return { x: this.cx + dx * cr - dy * sr, y: this.cy + dx * sr + dy * cr, rollDeg: (roll * 180) / Math.PI, g };
  }
  pose(k: number, t: number, strength: number): MistPose | null {
    if (k < 0 || k >= this.spots.length) return null;
    const S = MistSpec, sp = this.spots[k], f = this.front(t), c = f.c;
    let x: number, y: number, s: number, a = 1, rot = 0, moving = false, pale = false;
    if (c >= 1 && k === c - 1) {
      // the old word keeps coming toward the camera, gets huge and passes UNDER it
      const u = (t - this.times[c]) / S.exitDur; if (u >= 1) return null;
      const e = u * u, s0 = this.holdScale(this.times[c] - this.landed(k)), Z = 1 - (1 - S.exitNear) * e;
      const wx = sp.big.x - this.cx + S.exitSide * sp.exitSign * sp.width * e, wy = sp.big.y - this.cy + S.exitDrop * this.H * e;
      x = this.cx + (wx * s0) / Z; y = this.cy + (wy * s0) / Z; s = s0 / Z;
      a = 1 - mistSstep(0.75, 1, u); rot = S.exitRot * u * sp.exitSign; moving = true;
    } else if (k <= c - 2) return null;
    else {
      const rank = k - f.p; if (rank > 2.3) return null;
      if (rank >= 1) {
        const q = Math.min(rank - 1, 1);                         // waiting high up and small: the next word, then the one after
        x = sp.small.x + (sp.small2.x - sp.small.x) * q; y = sp.small.y + (sp.small2.y - sp.small.y) * q;
        s = S.smallScale + (S.small2Scale - S.smallScale) * q; a = S.smallAlpha + (S.small2Alpha - S.smallAlpha) * q;
        if (rank > 2) a *= Math.max(0, (2.3 - rank) / 0.3);
        pale = true;
      } else {
        const p = 1 - Math.max(rank, 0);                          // flies down toward you from where it waited, growing to full size
        x = sp.small.x + (sp.big.x - sp.small.x) * p; y = sp.small.y + (sp.big.y - sp.small.y) * p; s = S.smallScale + (1 - S.smallScale) * p;
        a = S.smallAlpha + (1 - S.smallAlpha) * Math.min(1, p * 1.6);
        if (p >= 1) s *= this.holdScale(t - this.landed(k));        // and then keeps creeping closer, until it is the old word
        moving = p > 0.001 && p < 1; pale = rank >= 0.5;
      }
    }
    const pr = this.place(x, y, s, t, strength);
    return { x: pr.x, y: pr.y, s: s * pr.g, a, r: rot + pr.rollDeg, moving, pale };
  }
  /** Where the fog glow sits (0...1, y up): around the front word, gliding to the next one. */
  focusAt(t: number): Pt {
    if (this.spots.length === 0) return { x: 0.5, y: 0.5 };
    const c = Math.max(this.curIndex(t), 0), a = this.spots[Math.max(c - 1, 0)], b = this.spots[Math.min(c, this.spots.length - 1)];
    const u = mistSstep(0, MistSpec.focusSmooth, t - this.times[Math.min(c, this.times.length - 1)]);
    return { x: (a.big.x + (b.big.x - a.big.x) * u) / Math.max(this.W, 1), y: 1 - (a.big.y + (b.big.y - a.big.y) * u) / Math.max(this.H, 1) };
  }
}

/** The 16 floats of the shader's MistU, in order (MistBackdropModel.uniforms). `since` = seconds since the screen opened, `pos` = filtered playback position. */
export function mistUniforms(o: { resW: number; resH: number; aspect: number; since: number; pos: number; amount: number; camera: number; timeline: MistTimeline | null }): number[] {
  const t = o.since % 3600, f = mistFog(o.since), fogScale = Math.min(1.5, o.amount * 2);
  const fogVal = Math.min(1, f.fog * fogScale), breath = Math.sin(t * 2 * Math.PI * 0.22) * 0.5;
  const mist = Math.min(1, (MistSpec.mistBase + MistSpec.mistBreathe * Math.sin(t * 2 * Math.PI * 0.2)) * Math.min(1.5, fogScale)), drift = mistDrift(o.since);
  let focus = { x: 0.5, y: 0.5 }, cam = { x: 0, y: 0 }, push = 0, roll = 0;
  const tl = o.timeline;
  if (tl) {
    focus = tl.focusAt(o.pos); cam = tl.camAt(o.pos, o.camera); push = tl.pushAt(o.pos, o.camera);
    roll = -cam.x / Math.max(tl.W, 1) * MistSpec.camRoll; cam = { x: cam.x / Math.max(tl.W, 1), y: cam.y / Math.max(tl.H, 1) };
  }
  return [o.resW, o.resH, o.aspect, t, fogVal, f.veil, f.bank, breath, drift, roll, mist, push, focus.x, focus.y, cam.x, cam.y];
}
/** AppKit font weight (0.56 heavy, 0.62 black) to a CSS weight: 0.4 bold = 700, 0.56 heavy = 800, 0.62 black = 900. */
export function appKitToCssWeight(w: number): number {
  const pts: [number, number][] = [[0, 400], [0.23, 500], [0.3, 600], [0.4, 700], [0.56, 800], [0.62, 900]];
  if (w <= pts[0][0]) return pts[0][1]; if (w >= 0.62) return 900;
  for (let i = 1; i < pts.length; i++) if (w <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return Math.round(a[1] + ((b[1] - a[1]) * (w - a[0])) / (b[0] - a[0])); }
  return 900;
}

/** Apple's artwork links carry their size in the name ("100x100bb.jpg"); ask for the big one (HiResCover.upgraded). */
export const upgradedCoverURL = (url: string): string => { try { if (!new URL(url).host.includes('mzstatic.com')) return url; } catch { return url; } return url.replace(/\/\d+x\d+(bb)?\.(jpg|png)$/, '/1400x1400bb.$2'); };
