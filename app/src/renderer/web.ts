import { WebSpec, WebLine, webConfigure, webFrame, webScale, webOrigin, webStrand, webStrands, webLeadGrowth, webRingRadius, webLabel, SpiderShapes, SpiderRoots, spiderBlend, spiderLeg, spiderParams, spiderMotion, webSamplePalette, webWashes, webCoverDrift, webGrain, WebFallbackPalette, Pt } from '../core/web';
import { MistPlayhead } from '../core/mist';
import type { LyricLine } from '../core/lrc';
import type { RGB } from '../core/okcolor';
import { FONT, rgbCss } from './shared';

/** Web (LockWeb.swift): the spider and its web on a 2D canvas, and the cover-and-washes backdrop. */
const cream = (a: number) => `rgba(255,236,216,${a})`;      // Color(red: 1, green: 0.925, blue: 0.847)
const INK = 'rgb(21,9,4)';
const poly = (ctx: CanvasRenderingContext2D, a: Pt[]) => { ctx.beginPath(); a.forEach((q, i) => (i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y))); ctx.closePath(); };

function drawShape(ctx: CanvasRenderingContext2D, a: Pt[], fill: CanvasGradient, alpha: number): void {
  ctx.save(); ctx.globalAlpha *= alpha; poly(ctx, a); ctx.lineJoin = 'round'; ctx.lineWidth = 4.4; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
}
function drawSpider(ctx: CanvasRenderingContext2D, progress: number, wob: number, alpha: number): void {
  const p = spiderParams(progress, wob);
  const mk = () => { const g = ctx.createLinearGradient(0, -95, 30, 95); g.addColorStop(0, 'rgb(246,244,242)'); g.addColorStop(1, 'rgb(205,203,203)'); return g; };
  if (p.g > 0.01) { const lp = spiderLeg(p.g); if (lp) drawShape(ctx, lp, mk(), alpha); }
  const S = SpiderShapes, R = SpiderRoots;
  const partG = (a: Pt[], root: Pt, k: number) => { if (k < 0.01) return; ctx.save(); ctx.translate(root.x, root.y); ctx.rotate(p.rock); ctx.scale(k, k); ctx.translate(-root.x, -root.y); drawShape(ctx, a, mk(), alpha * Math.min(1, k * 1.6)); ctx.restore(); };
  partG(spiderBlend(S.leftStart, S.leftFull, p.s), R.leftInner, 1); partG(spiderBlend(S.rightStart, S.rightFull, p.s), R.rightInner, 1);
  partG(S.leftOuter, R.leftOuter, p.t2); partG(S.rightOuter, R.rightOuter, p.t3);
  drawShape(ctx, S.body, mk(), alpha);
}

export class WebStage {
  lines: WebLine[] = []; readonly head = new MistPlayhead();
  configure(src: LyricLine[]): void { this.lines = webConfigure(src); }
  get isEmpty(): boolean { return this.lines.length === 0; }
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, pos: number, clock: number, colourFor: (g: number) => RGB): void {
    if (this.lines.length === 0) { ctx.save(); ctx.font = `500 ${H * 0.04}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('No synced lyrics found', W / 2, H / 2); ctx.restore(); return; }
    const fr = webFrame(this.lines, pos); if (!fr) return;
    const L = this.lines[fr.li], n = L.words.length, cur = fr.cur, a = fr.a, s = webScale(W, H), o = webOrigin(W, H, s), dpr = devicePixelRatio, S = WebSpec.slots;
    ctx.save(); ctx.translate(o.x, o.y); ctx.scale(s, s); ctx.globalAlpha = a; ctx.lineCap = 'round';
    // the web: rings sag a little towards the spider, spokes run in to the middle
    ctx.beginPath();
    for (const r of WebSpec.rings) for (let i = 0; i < r.length - 1; i++) { const p = S[r[i]], q = S[r[i + 1]]; ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo((p.x + q.x) * 0.46, (p.y + q.y) * 0.46, q.x, q.y); }
    ctx.strokeStyle = cream(0.3); ctx.lineWidth = 2.3; ctx.stroke();
    ctx.beginPath();
    for (const r of WebSpec.radials) { r.forEach((idx, k) => (k === 0 ? ctx.moveTo(S[idx].x, S[idx].y) : ctx.lineTo(S[idx].x, S[idx].y))); ctx.lineTo(-10, 0); }
    ctx.strokeStyle = cream(0.2); ctx.lineWidth = 1.4; ctx.stroke();
    // the spots
    const used = new Set(L.slots);
    for (let k = 0; k < S.length; k++) if (!used.has(k)) { ctx.beginPath(); ctx.arc(S[k].x, S[k].y, 3, 0, Math.PI * 2); ctx.fillStyle = cream(0.14); ctx.fill(); }
    for (let i = 0; i < n; i++) { const p = S[L.slots[i]], r = i <= cur ? 6 : 5; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = cream(i <= cur ? 0.7 : 0.4); ctx.fill(); }
    // silk
    const strand = (p: Pt, g: number, w: number, alpha: number, bow: number) => { const pg = webStrand(p, g, w, bow); if (!pg) return; poly(ctx, pg); ctx.fillStyle = cream(Math.min(1, alpha * 0.85)); ctx.fill(); };
    if (cur < 0) strand(S[L.slots[0]], webLeadGrowth(pos, L.origin), 4, 0.8, 0.1);
    if (cur >= 0) {
      for (let i = 0; i <= cur; i++) for (const st of webStrands(i, cur, pos, L.words[i].start)) strand(S[L.slots[i]], st.g, st.w, st.alpha, st.bow);
      const p = S[L.slots[cur]], rr = webRingRadius(pos - L.words[cur].start);
      ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    }
    // labels
    for (let i = 0; i < n; i++) {
      const p = S[L.slots[i]], lb = webLabel(i, n, cur, pos, L.words[i].start, i + 1 < n ? L.words[i + 1].start : 0, p.y);
      ctx.save(); ctx.globalAlpha = a * lb.alpha;
      if (lb.glow > 0) { ctx.shadowColor = 'rgba(255,255,255,.9)'; ctx.shadowBlur = lb.glow * s * dpr; }         // SwiftUI radius glow/2 = canvas blur glow
      ctx.font = `700 ${lb.size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rgbCss(colourFor(L.words[i].global)); ctx.fillText(L.words[i].text, p.x, lb.y); ctx.restore();
    }
    // the spider
    const m = spiderMotion(clock, cur, n, pos, cur >= 0 ? L.words[cur].start : 0);
    ctx.save(); ctx.translate(0, m.bob); drawSpider(ctx, m.progress, m.wob, a); ctx.restore();
    ctx.restore();
  }
}

// ---- the backdrop ----------------------------------------------------------------------------------------------
/** The cover as a background: a 64 px soft copy and six of its colours (WebPalette.sample), drifting under six soft-light washes. */
export class WebBackdropPainter {
  private soft: HTMLCanvasElement | null = null; private palette: readonly (readonly number[])[] = WebFallbackPalette; private forCover: HTMLCanvasElement | null | undefined;
  private layer = document.createElement('canvas'); private grain: CanvasPattern | null = null;
  private setCover(cover: HTMLCanvasElement | null): void {
    if (cover === this.forCover) return; this.forCover = cover;
    if (!cover) { this.soft = null; this.palette = WebFallbackPalette; return; }
    const m = Math.min(cover.width, cover.height), c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d', { willReadFrequently: true })!;
    x.imageSmoothingQuality = 'high'; x.drawImage(cover, (cover.width - m) / 2, (cover.height - m) / 2, m, m, 0, 0, 64, 64);      // the centre square
    this.soft = c; this.palette = webSamplePalette(x.getImageData(0, 0, 64, 64).data);
  }
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, level: number, cover: HTMLCanvasElement | null): void {
    this.setCover(cover);
    ctx.save(); ctx.fillStyle = 'rgb(12,6,4)'; ctx.fillRect(0, 0, W, H);
    if (this.soft) {
      const d = webCoverDrift(W, H, t); ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); ctx.imageSmoothingQuality = 'high';
      ctx.translate(W / 2 + d.dx, H / 2 + d.dy); ctx.rotate(d.rot); ctx.scale(d.scale, d.scale);
      const k = Math.max(W, H); ctx.drawImage(this.soft, -k / 2, -k / 2, k, k);                                                     // scaledToFill of a square in a W x H frame
      ctx.restore();
    } else { ctx.fillStyle = 'rgb(51,23,10)'; ctx.fillRect(0, 0, W, H); }
    if (this.layer.width !== Math.round(W) || this.layer.height !== Math.round(H)) { this.layer.width = Math.round(W); this.layer.height = Math.round(H); }
    const lx = this.layer.getContext('2d')!; lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, W, H); lx.globalCompositeOperation = 'soft-light';
    webWashes(W, H, t, level).forEach((w, i) => {
      const c = this.palette[i] ?? this.palette[0], col = (a: number) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`, g = lx.createRadialGradient(w.x, w.y, 0, w.x, w.y, w.r);
      g.addColorStop(0, col(w.alpha)); g.addColorStop(1, col(0)); lx.fillStyle = g; lx.beginPath(); lx.arc(w.x, w.y, w.r, 0, Math.PI * 2); lx.fill();
    });
    ctx.drawImage(this.layer, 0, 0, W, H);
    const lg = ctx.createLinearGradient(0, 0, 0, H); for (const [at, a] of [[0, 0.78], [0.45, 0.18], [0.8, 0.30], [1, 0.92]]) lg.addColorStop(at, `rgba(10,5,3,${a})`); ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    if (!this.grain) { const g = document.createElement('canvas'); g.width = g.height = 128; const gx = g.getContext('2d')!, id = gx.createImageData(128, 128), src = webGrain(128);
      for (let i = 0; i < src.length; i += 4) { const a = src[i + 3]; id.data[i] = a ? Math.min(255, Math.round((src[i] * 255) / a)) : 0; id.data[i + 1] = id.data[i]; id.data[i + 2] = id.data[i]; id.data[i + 3] = a; }     // canvas wants straight alpha
      gx.putImageData(id, 0, 0); this.grain = ctx.createPattern(g, 'repeat'); }
    if (this.grain) { ctx.fillStyle = this.grain; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }
}
