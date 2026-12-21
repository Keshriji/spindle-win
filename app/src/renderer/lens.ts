import { LensWord, lensIconKey, lensWords, lensTimings, lensMetric, lensFrame, lensRange, lensPlace, lensStreak, lensSlice, lensCracks, lensShardAt, lensShattering, lensYFrac, lensColumn, lensBackdrop, LensMetric } from '../core/lens';
import { MistPlayhead, MistSpec, appKitToCssWeight } from '../core/mist';
import type { LyricLine } from '../core/lrc';
import type { RGB } from '../core/okcolor';
import { FONT, rgbCss } from './shared';
import { glyph } from './stages';
import { mistMeasure } from './mist';
import { fillSource } from '../core/backdrops';

/** Lens (LockLens.swift): the words on a 2D canvas (streak slices, shards) and the lens backdrop. */
const drawableIcon = (text: string): string | null => { const k = lensIconKey(text); return k && glyph(k) ? k : null; };
const WARM = 'rgb(255,140,94)';                                                                  // Color(red: 1, green: 0.55, blue: 0.37)

export class LensStage {
  words: LensWord[] = []; private lead: number[] = []; private dur: number[] = []; readonly head = new MistPlayhead();
  private cache = new Map<number, LensMetric>(); private cacheKey = '';
  configure(lines: LyricLine[]): void { this.words = lensWords(lines); const t = lensTimings(this.words); this.lead = t.lead; this.dur = t.dur; this.cache.clear(); }
  private metric(i: number, wv: number, weight: number): LensMetric {
    const key = `${Math.trunc(wv)}|${weight}`; if (key !== this.cacheKey) { this.cache.clear(); this.cacheKey = key; }
    let m = this.cache.get(i); if (!m) { m = lensMetric(i, this.words[i].text, wv, weight, mistMeasure, drawableIcon); this.cache.set(i, m); } return m;
  }
  /** `pos` is the filtered playback position. */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, pos: number, weight: number, shake: number, colourFor: (id: number) => RGB): void {
    const n = this.words.length;
    if (n === 0) { ctx.save(); ctx.font = `500 ${H * 0.04}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('No synced lyrics found', W / 2, H / 2); ctx.restore(); return; }
    const wv = lensColumn(W, H), kk = wv / LensSpecRef, X = W / 2, dpr = devicePixelRatio;
    const fr = lensFrame(this.words, this.lead, this.dur, pos), { first, last } = lensRange(n, fr.c), startC = this.words[fr.c].start;
    for (let k = last; k >= first; k--) {
      const w = this.words[k], m = this.metric(k, wv, weight), tone = rgbCss(colourFor(w.id)), pl = lensPlace(k, fr, pos, startC, shake, m.fs, wv, H);
      // The last word of a line cracks, then breaks apart where it stood.
      if (w.lineEnd && k + 1 < n) {
        const s = pos - this.words[k + 1].start;
        if (s > -0.14 && s < 0.6 && lensShattering(s)) this.shatter(ctx, k, s, X, lensYFrac(0) * H, m, tone, kk, weight);
        if (k + 1 <= fr.c && pl.d < 0.02) continue;
      }
      if (pl.a <= 0.01) continue;
      if (pl.b < 0.03) {
        ctx.save(); ctx.globalAlpha = pl.a; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 2 * m.fs * 0.06 * pl.sc * dpr; ctx.shadowOffsetY = m.fs * 0.02 * pl.sc * dpr;
        ctx.translate(X + pl.sx, pl.y + pl.sy); ctx.rotate(pl.rot); ctx.scale(pl.sc, pl.sc); this.paint(ctx, w.text, m, tone, weight); ctx.restore(); continue;
      }
      // Changing: the word smears into a barrel-shaped glass streak, with a warm fringe along the stretch.
      for (const st of lensStreak(pl.a, pl.b)) this.slab(ctx, w.text, m, X + pl.sx, pl.y + pl.sy, pl.sc, pl.rot, st.j, pl.b, st.opacity, st.plus, st.plus ? WARM : tone, weight);
    }
  }
  /** The word and its picture, centred on the origin. */
  private paint(ctx: CanvasRenderingContext2D, text: string, m: LensMetric, tone: string, weight: number, dx = 0, dy = 0): void {
    const fs = m.fs, path = m.icon ? glyph(m.icon) : null, tw = mistMeasure(text, fs, weight), total = tw + (path ? fs * 0.62 : 0);
    ctx.font = `${appKitToCssWeight(weight)} ${fs}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; (ctx as unknown as { letterSpacing: string }).letterSpacing = `${MistSpec.tracking * fs}px`;
    ctx.fillStyle = tone; ctx.fillText(text, dx - total / 2, dy);
    if (path) { const isz = fs * 0.42; ctx.save(); ctx.translate(dx - total / 2 + tw + fs * 0.2, dy - isz / 2); ctx.scale(isz / 24, isz / 24); ctx.fill(path); ctx.restore(); }
  }
  private slab(ctx: CanvasRenderingContext2D, text: string, m: LensMetric, X: number, y: number, sc: number, rot: number, j: number, b: number, opacity: number, plus: boolean, tone: string, weight: number): void {
    for (let i = 0; i < 12; i++) {
      const s = lensSlice(i, m, sc, j, b);
      ctx.save(); ctx.globalAlpha = opacity; if (plus) ctx.globalCompositeOperation = 'lighter';
      ctx.translate(X, y + s.dy); ctx.rotate(rot); ctx.scale(s.scaleX, s.scaleY);
      ctx.beginPath(); ctx.rect(s.clipX, -m.h, s.clipW, m.h * 2); ctx.clip(); this.paint(ctx, text, m, tone, weight); ctx.restore();
    }
  }
  private shatter(ctx: CanvasRenderingContext2D, k: number, s: number, X: number, y: number, m: LensMetric, tone: string, kk: number, weight: number): void {
    const text = this.words[k].text;
    if (s < 0) {                                                                                 // hairline cracks in the last moments before it breaks
      ctx.save(); ctx.beginPath();
      for (const line of lensCracks(k, s, m)) { ctx.moveTo(X + line[0].x, y + line[0].y); for (let z = 1; z < line.length; z++) ctx.lineTo(X + line[z].x, y + line[z].y); }
      ctx.strokeStyle = 'rgba(15,13,10,.7)'; ctx.lineWidth = Math.max(1, 1.6 * kk); ctx.stroke(); ctx.restore(); return;
    }
    for (const sh of m.shards) {
      const p = lensShardAt(sh, s, m.gravity); if (p.fade <= 0) continue;
      ctx.save(); ctx.globalAlpha = p.fade; ctx.translate(X + p.x, y + p.y); ctx.rotate(p.rot);
      ctx.beginPath(); ctx.moveTo(sh.tri[0].x - sh.g.x, sh.tri[0].y - sh.g.y); ctx.lineTo(sh.tri[1].x - sh.g.x, sh.tri[1].y - sh.g.y); ctx.lineTo(sh.tri[2].x - sh.g.x, sh.tri[2].y - sh.g.y); ctx.closePath(); ctx.clip();
      this.paint(ctx, text, m, tone, weight, -sh.g.x, -sh.g.y);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = p.warm; this.paint(ctx, text, m, WARM, weight, -sh.g.x, -sh.g.y); ctx.restore();
    }
  }
}
const LensSpecRef = 540;

// ---- the lens --------------------------------------------------------------------------------------------------
/** The blurred, softened cover only changes with the cover and the screen size, so it is made once. */
export class LensBackdropPainter {
  private base: HTMLCanvasElement | null = null; private baseKey = ''; private baseCover: HTMLCanvasElement | null = null; private layer = document.createElement('canvas');
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, lensFog: number, level: number, cover: HTMLCanvasElement | null): void {
    const g = lensBackdrop(W, H, t, lensFog, level), k = H / 960, dpr = devicePixelRatio;
    const fill = (c: CanvasImageSource, w: number, h: number, c2: CanvasRenderingContext2D) => { const iw = (c as HTMLCanvasElement).width, ih = (c as HTMLCanvasElement).height, s = fillSource(iw, ih, w, h); c2.drawImage(c, s.sx, s.sy, s.sw, s.sh, 0, 0, w, h); };
    ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (cover) fill(cover, W, H, ctx); else { ctx.fillStyle = 'rgb(20,20,20)'; ctx.fillRect(0, 0, W, H); }                       // Color(white: 0.08)
    ctx.fillStyle = 'rgba(16,9,18,.78)'; ctx.fillRect(0, 0, W, H);
    const wash = ctx.createLinearGradient(0, 0, 0, H); wash.addColorStop(0, 'rgba(150,128,150,0)'); wash.addColorStop(0.6, 'rgba(150,128,150,0)'); wash.addColorStop(1, 'rgba(150,128,150,.42)'); ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H);
    // the glowing line low on the screen
    const wy = H * 0.8 + Math.sin(t * 0.6) * 8 * k; ctx.save();
    ctx.beginPath(); ctx.moveTo(0, wy + 14 * k); ctx.bezierCurveTo(W * 0.25, wy - 26 * k + Math.sin(t * 0.8) * 6 * k, W * 0.5, wy + 30 * k, W * 0.72, wy - 8 * k); ctx.bezierCurveTo(W * 0.86, wy - 24 * k, W * 0.95, wy + 4 * k, W, wy - 4 * k);
    const lg = ctx.createLinearGradient(0, wy, W, wy); lg.addColorStop(0, 'rgba(235,224,235,0)'); lg.addColorStop(0.5, 'rgba(235,224,235,.55)'); lg.addColorStop(1, 'rgba(235,224,235,0)');
    ctx.shadowColor = 'rgba(235,224,235,.7)'; ctx.shadowBlur = 2 * 10 * k * dpr; ctx.strokeStyle = lg; ctx.lineWidth = Math.max(1, 2 * k); ctx.stroke(); ctx.restore();
    // the lens: one clean round disc of heavily blurred, softened cover; the sharp cover only shows early on
    const key = `${Math.round(W)}x${Math.round(H)}`;
    if (cover && (!this.base || this.baseKey !== key || this.baseCover !== cover)) {
      const b = document.createElement('canvas'); b.width = Math.round(W); b.height = Math.round(H); const bx = b.getContext('2d')!;
      bx.filter = `blur(${g.wv * 0.09}px) saturate(0.58)`; fill(cover, W, H, bx); this.base = b; this.baseKey = key; this.baseCover = cover;
    }
    if (this.layer.width !== Math.round(W) || this.layer.height !== Math.round(H)) { this.layer.width = Math.round(W); this.layer.height = Math.round(H); }
    const lx = this.layer.getContext('2d')!; lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'source-over'; lx.globalAlpha = 1; lx.clearRect(0, 0, W, H);
    if (cover && this.base) lx.drawImage(this.base, 0, 0);
    lx.globalCompositeOperation = 'overlay'; lx.fillStyle = 'rgba(199,184,41,.5)'; lx.fillRect(0, 0, W, H);
    lx.globalCompositeOperation = 'lighter'; lx.fillStyle = 'rgb(61,60,14)'; lx.fillRect(0, 0, W, H);
    lx.globalCompositeOperation = 'source-over'; if (cover && g.sharp > 0) { lx.globalAlpha = g.sharp; fill(cover, W, H, lx); lx.globalAlpha = 1; }
    const mask = lx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, g.r); mask.addColorStop(0, 'rgba(0,0,0,1)'); mask.addColorStop(0.7, 'rgba(0,0,0,.95)'); mask.addColorStop(1, 'rgba(0,0,0,0)');
    lx.globalCompositeOperation = 'destination-in'; lx.fillStyle = mask; lx.fillRect(0, 0, W, H); lx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.layer, 0, 0, W, H);
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75); vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}
