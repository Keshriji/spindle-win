import { TidelineWave, WaveWordLayout, WaveWordPose, WavePalette, WavePalette as WP, wavePalette, blendWave, WAVE_NEUTRAL, roleColour, wordGlowLayers, weightForEm, primaryWaveLayers, secondaryWaveLooks, TRAIL_STEPS } from '../core/tideline';
import { OrbitTimeline, orbitTime } from '../core/orbit';
import type { GlowPalette } from '../core/artwork';
import type { LyricLine } from '../core/lrc';
import type { RGB } from '../core/okcolor';
import { FONT } from './shared';

/** Tideline (Tideline/*.swift): words riding a glowing wave, coloured from the artwork. One canvas, all motion timestamp-based. */
const meas = document.createElement('canvas').getContext('2d')!;
const wpeCache = new Map<string, number>();
const widthPerEm = (t: string): number => { let w = wpeCache.get(t); if (w === undefined) { meas.font = `700 100px ${FONT}`; w = meas.measureText(t).width / 100; wpeCache.set(t, w); if (wpeCache.size > 800) wpeCache.clear(); } return w; };
const rgba = (c: RGB, a: number) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
const blur = (px: number) => `blur(${Math.max(0, px) * devicePixelRatio}px)`;       // canvas filter lengths are device pixels

/** Strokes a wave path in one layer: colour, width, blur and opacity, tapering to nothing at both ends. */
function strokeWave(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[], x0: number, x1: number, c: RGB, width: number, bl: number, opacity: number): void {
  if (!(opacity > 0.003)) return;
  ctx.save(); if (bl > 0) ctx.filter = blur(bl);
  const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, rgba(c, 0)); g.addColorStop(0.14, rgba(c, opacity)); g.addColorStop(0.86, rgba(c, opacity)); g.addColorStop(1, rgba(c, 0));
  ctx.beginPath(); pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); ctx.strokeStyle = g; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore();
}
function drawWord(ctx: CanvasRenderingContext2D, p: WaveWordPose, H: number, pal: WavePalette, alphaScale: number, glow: boolean): void {
  const alpha = Math.min(1, p.opacity * alphaScale); if (!(alpha > 0.01)) return;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rotation); ctx.font = `${weightForEm(p.em / H)} ${p.em}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const active = Math.max(0, 1 - Math.abs(p.offset)), color = roleColour(p.offset, pal);
  if (glow) for (const l of wordGlowLayers(p.offset, 1)) {
    if (!(l.opacity > 0.004)) continue;
    ctx.save(); ctx.globalAlpha = alpha * Math.min(1, l.opacity); ctx.filter = blur(p.em * l.blurEm); ctx.fillStyle = rgba(l.key === 'secondary' ? pal.secondary : l.key === 'lyricsGlow' ? pal.lyricsGlow : pal.primary, 1);
    for (let i = 0; i < l.passes; i++) ctx.fillText(p.text, 0, 0); ctx.restore();
  }
  ctx.globalAlpha = alpha;
  if (active > 0.5) { const g = ctx.createLinearGradient(0, -p.em * 0.6, 0, p.em * 0.6); g.addColorStop(0, rgba(pal.highlight, 1)); g.addColorStop(1, rgba(color, 1)); ctx.fillStyle = g; } else ctx.fillStyle = rgba(color, 1);
  ctx.fillText(p.text, 0, 0); ctx.restore();
}
function drawWords(ctx: CanvasRenderingContext2D, poses: WaveWordPose[], H: number, pal: WavePalette, alphaScale = 1, glow = true): void {
  for (const p of [...poses].sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset))) drawWord(ctx, p, H, pal, alphaScale, glow);       // farthest first, the sung word on top
}

export class TidelineView {
  private timeline = new OrbitTimeline([]); private from: WavePalette = WAVE_NEUTRAL; private to: WavePalette = WAVE_NEUTRAL; private start = 0; private readonly dur = 1.6;
  configure(lines: LyricLine[]): void { this.timeline = new OrbitTimeline(lines.map((l) => ({ time: l.t, text: l.s }))); }
  get isEmpty(): boolean { return this.timeline.words.length === 0; }
  private current(t: number): WavePalette { if (this.from === this.to) return this.to; const u = (t - this.start) / this.dur, x = Math.min(1, Math.max(0, u)); return u >= 1 ? this.to : blendWave(this.from, this.to, x * x * x * (x * (x * 6 - 15) + 10)); }
  setPalette(g: GlowPalette, clock: number): void { const p = wavePalette(g); if (JSON.stringify(p) === JSON.stringify(this.to)) return; this.from = this.current(clock); this.to = p; this.start = clock; }
  /** `playback` is the lyric clock in seconds, `clock` wall-clock seconds (only the wave's motion uses it). */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, playback: number, clock: number): void {
    if (this.isEmpty) { ctx.save(); ctx.font = `500 ${H * 0.04}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText('No synced lyrics found', W / 2, H / 2); ctx.restore(); return; }
    const pal = this.current(clock), energy = 0;                      // NOTE: the Mac app never feeds Tideline a loudness, so its wave never swells; kept the same
    const wave = new TidelineWave(W, H), layout = new WaveWordLayout(wave), media = orbitTime(playback), words = this.timeline.words, p = this.timeline.progress(media), s = H / 900, poses = layout.poses(p, words, clock, energy, widthPerEm);
    // faint album colour around the wave
    { const rx = W * 0.55; ctx.save(); ctx.translate(W / 2, wave.centerY - H * 0.03); ctx.scale(1, (H * 0.20) / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, rgba(pal.ambient, 0.30)); g.addColorStop(0.55, rgba(pal.ambient, 0.10)); g.addColorStop(1, rgba(pal.ambient, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    secondaryWaveLooks(pal).forEach(([c, o], i) => { const pts = wave.path(i + 1, clock, energy); strokeWave(ctx, pts, wave.xStart, wave.xEnd, c, 5 * s, 4 * s, o * 0.45); strokeWave(ctx, pts, wave.xStart, wave.xEnd, c, 1.1 * s, 0.4, o); });
    for (const [i, w] of TRAIL_STEPS) {                                // the soft echo while words travel
      const pPrev = this.timeline.progress(media - 0.014 * i);
      if (Math.abs(pPrev - p) > 0.004) drawWords(ctx, layout.poses(pPrev, words, clock, energy, widthPerEm), H, pal, w, false);
    }
    const bead = poses.find((q) => Math.abs(q.offset) < 0.5), beadX = bead?.x ?? W / 2, line = wave.path(0, clock, energy);
    for (const l of primaryWaveLayers(1)) strokeWave(ctx, line, wave.xStart, wave.xEnd, pal[l.key as keyof WP] as RGB, l.width * s, l.blur * s, l.opacity);
    const by = wave.primaryY(beadX, clock, energy), r = 2.4 * s + 0.4;                                        // the bead of light
    ctx.save(); ctx.filter = blur(r * 2.6); ctx.fillStyle = rgba(pal.waveGlow, 0.75); ctx.beginPath(); ctx.arc(beadX, by, r * 2.2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.fillStyle = rgba(pal.highlight, 1); ctx.beginPath(); ctx.arc(beadX, by, r, 0, Math.PI * 2); ctx.fill();
    drawWords(ctx, poses, H, pal);
  }
}
