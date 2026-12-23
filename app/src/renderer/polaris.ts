import { PolarisEngine, PolarisFrame, PolarisPalette, PolarisTransition, polarisPalette, DrawNode, DrawEdge, Pt } from '../core/polaris';
import { OrbitTimeline, OrbitLine, orbitTime, orbitLerp } from '../core/orbit';
import { mix, RGB } from '../core/okcolor';
import type { GlowPalette } from '../core/artwork';
import type { LyricLine } from '../core/lrc';
import { FONT, rgbCss } from './shared';

/** Polaris (Polaris/*.swift): a thin star-map of the lyrics. Every word is a node; the sung one gets a ring, crosshair and star. */
const meas = document.createElement('canvas').getContext('2d')!;
const wpeCache = new Map<string, number>();
/** OrbitTextMetrics.widthPerEm: the bold face's width per em. */
const widthPerEm = (t: string): number => { let w = wpeCache.get(t); if (w === undefined) { meas.font = `700 100px ${FONT}`; w = meas.measureText(t).width / 100; wpeCache.set(t, w); if (wpeCache.size > 800) wpeCache.clear(); } return w; };
const col = (c: RGB, a = 1) => (a >= 1 ? rgbCss(c) : `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`);
const blur = (px: number) => `blur(${Math.max(0, px) * devicePixelRatio}px)`;       // canvas filter lengths are device pixels, not scaled by the transform
function sparklePath(p: Path2D, c: Pt, r: number): void {
  const k = r * 0.16;
  p.moveTo(c.x + r, c.y); p.quadraticCurveTo(c.x + k, c.y + k, c.x, c.y + r); p.quadraticCurveTo(c.x - k, c.y + k, c.x - r, c.y); p.quadraticCurveTo(c.x - k, c.y - k, c.x, c.y - r); p.quadraticCurveTo(c.x + k, c.y - k, c.x + r, c.y); p.closePath();
}

export class PolarisView {
  private engine = new PolarisEngine([]); private timeline = new OrbitTimeline([]); private trans = new PolarisTransition(1.6); private key = '';
  configure(lines: LyricLine[]): void {
    const ol: OrbitLine[] = lines.map((l) => ({ time: l.t, text: l.s })); this.timeline = new OrbitTimeline(ol); this.engine = new PolarisEngine(this.timeline.words);
  }
  setPalette(glow: GlowPalette, clock: number): void { this.trans.retarget(polarisPalette(glow), clock); }
  get isEmpty(): boolean { return this.timeline.words.length === 0; }
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, playback: number, clock: number): void {
    if (this.isEmpty) { ctx.save(); ctx.font = `500 ${H * 0.04}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('No synced lyrics found', W / 2, H / 2); ctx.restore(); return; }
    const p = this.timeline.progress(orbitTime(playback)), f: PolarisFrame = this.engine.frame(p, W, H, widthPerEm), pal = this.trans.current(clock);
    drawEdges(ctx, f.edges, pal, H); drawNodes(ctx, f.nodes, pal, H); drawMarkers(ctx, f.nodes, pal, H, Date.now() / 1000 - 978307200);
    const sorted = [...f.labels].sort((a, b) => a.activeness - b.activeness);                         // small first, the most active word last (on top)
    for (const l of sorted) if (l.opacity > 0.01) drawLabel(ctx, l, pal);
  }
}
function drawEdges(ctx: CanvasRenderingContext2D, edges: DrawEdge[], pal: PolarisPalette, H: number): void {
  const w = Math.max(1.1, 0.0024 * H), live = edges.filter((e) => e.alpha > 0.01);
  if (live.length) {                                                                                  // a soft glow under the whole network (one blurred pass)
    const avg = live.reduce((a, e) => a + e.alpha, 0) / live.length;
    ctx.save(); ctx.filter = blur(w * 2.2); ctx.beginPath(); for (const e of live) { ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y); }
    ctx.strokeStyle = col(pal.primaryLine, avg * 0.55); ctx.lineWidth = w * 2.6; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore();
  }
  ctx.save(); ctx.lineCap = 'round';
  for (const e of live) if (!e.selected) { ctx.beginPath(); ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y); ctx.strokeStyle = col(pal.primaryLine, e.alpha); ctx.lineWidth = w; ctx.stroke(); }
  for (const e of live) if (e.selected) {
    ctx.save(); ctx.filter = blur(w * 2); ctx.beginPath(); ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y); ctx.strokeStyle = col(pal.secondaryLine, e.alpha * 0.6); ctx.lineWidth = w * 3; ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y); ctx.strokeStyle = col(pal.secondaryLine, Math.min(1, e.alpha + 0.1)); ctx.lineWidth = w * 1.15; ctx.stroke();
  }
  ctx.restore();
}
function drawNodes(ctx: CanvasRenderingContext2D, nodes: DrawNode[], pal: PolarisPalette, H: number): void {
  const halo = new Path2D(); for (const n of nodes) if (n.alpha > 0.05) sparklePath(halo, n.position, (0.014 + 0.012 * n.activeness) * H);
  ctx.save(); ctx.filter = blur(0.006 * H); ctx.globalAlpha = 0.55; ctx.fillStyle = col(pal.glow); ctx.fill(halo); ctx.restore();
  for (const n of nodes) if (n.alpha > 0.01) { const p = new Path2D(); sparklePath(p, n.position, (0.0095 + 0.010 * n.activeness) * H); ctx.save(); ctx.globalAlpha = n.alpha; ctx.fillStyle = col(pal.node); ctx.fill(p); ctx.restore(); }
}
function drawMarkers(ctx: CanvasRenderingContext2D, nodes: DrawNode[], pal: PolarisPalette, H: number, t: number): void {
  const s = Math.max(0.6, H / 900), breathe = 1 + 0.06 * Math.sin((t * 2 * Math.PI) / 1.7), phase = (t % 3.4) / 1.2;
  for (const n of nodes) {
    if (!(n.ring > 0.02 && n.alpha > 0.01)) continue;
    const a = n.activeness, radius = orbitLerp(0.020 * H, 0.050 * H, a) * (a > 0.3 ? breathe : 1), op = n.alpha * n.ring;
    ctx.save(); ctx.globalAlpha = op; ctx.beginPath(); ctx.arc(n.position.x, n.position.y, radius, 0, Math.PI * 2); ctx.strokeStyle = col(pal.ring); ctx.lineWidth = Math.max(1.2, 0.0024 * H); ctx.stroke(); ctx.restore();
    if (!(a > 0.05)) continue;
    if (phase < 1) { const rr = radius * (1 + 0.9 * phase); ctx.save(); ctx.globalAlpha = op * a * 0.35 * (1 - phase); ctx.beginPath(); ctx.arc(n.position.x, n.position.y, rr, 0, Math.PI * 2); ctx.strokeStyle = col(pal.ring); ctx.lineWidth = 0.8 * s; ctx.stroke(); ctx.restore(); }
    const L = 0.115 * H * a; ctx.save(); ctx.globalAlpha = op * 0.5; ctx.beginPath(); ctx.moveTo(n.position.x - L, n.position.y); ctx.lineTo(n.position.x + L, n.position.y); ctx.moveTo(n.position.x, n.position.y - L); ctx.lineTo(n.position.x, n.position.y + L); ctx.strokeStyle = col(pal.ring); ctx.lineWidth = 0.7 * s; ctx.stroke(); ctx.restore();
    const starR = 0.024 * H * a * breathe, h = new Path2D(); sparklePath(h, n.position, starR * 1.5);
    ctx.save(); ctx.globalAlpha = op * 0.8; ctx.filter = blur(starR * 0.9); ctx.fillStyle = col(pal.glow); ctx.fill(h); ctx.restore();
    const st = new Path2D(); sparklePath(st, n.position, starR); ctx.save(); ctx.globalAlpha = op; ctx.fillStyle = col(pal.highlight); ctx.fill(st); ctx.restore();
  }
}
function drawLabel(ctx: CanvasRenderingContext2D, l: { text: string; center: Pt; em: number; opacity: number; activeness: number }, pal: PolarisPalette): void {
  const a = l.activeness, base = Math.min(1, l.opacity), weight = a > 0.5 ? 800 : 700;
  ctx.save(); ctx.translate(l.center.x, l.center.y); ctx.font = `${weight} ${l.em}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (a > 0.04) {
    const layer = (c: RGB, b: number, o: number, passes = 1) => { ctx.save(); ctx.globalAlpha = base * Math.min(1, o); ctx.filter = blur(b); ctx.fillStyle = col(c); for (let i = 0; i < passes; i++) ctx.fillText(l.text, 0, 0); ctx.restore(); };
    layer(pal.secondaryLine, l.em * 0.90, 0.22 * a); layer(pal.glow, l.em * 0.38, 0.80 * a, 2); layer(pal.primaryLine, l.em * 0.07, 0.60 * a);        // ambient light, outer bloom, tight inner glow
  }
  const color = mix(pal.label, pal.activeLyric, a); ctx.globalAlpha = base;
  if (a > 0.5) { const g = ctx.createLinearGradient(0, -l.em * 0.6, 0, l.em * 0.6); g.addColorStop(0, col(pal.highlight)); g.addColorStop(1, col(color)); ctx.fillStyle = g; } else ctx.fillStyle = col(color);
  ctx.fillText(l.text, 0, 0); ctx.restore();
}
