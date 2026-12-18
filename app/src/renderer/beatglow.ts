/**
 * Beat Glow, ported from Extras.swift (GlowView, GlowEdges) and LockEffects.swift (GlowRim, GlowCorners, ScreenOutline).
 * Pure drawing: give it a 2D context and the numbers, it draws one frame. The same code draws the desktop overlay,
 * the Settings preview and the screenshots used to verify it.
 */
export interface RGB { r: number; g: number; b: number }

export interface GlowSettings {
  glowStyle: number;       // 0 Rim, 1 Edges, 2 Corners, 3 Sides
  glowColorMode: number;   // 0 album cover, 1 custom, 2 rainbow
  glowR: number; glowG: number; glowB: number;
  glowIntensity: number; glowThickness: number; glowBlur: number; glowBPM: number;
  glowMotion: number;      // 0 follows the music, 1 steady BPM pulse
}

export const GLOW_STYLES = ['Rim', 'Edges', 'Corners', 'Sides'] as const;

/** Color(hue:saturation:brightness:) */
export function hsb(h: number, s: number, v: number): RGB {
  const i = Math.floor(h * 6) % 6, f = h * 6 - Math.floor(h * 6);
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [{ r: v, g: t, b: p }, { r: q, g: v, b: p }, { r: p, g: v, b: t }, { r: p, g: q, b: v }, { r: t, g: p, b: v }, { r: v, g: p, b: q }][i];
}

/** GlowView.colour(t): album cover, the custom colour, or a slow rainbow. Album mode never uses a fixed colour. */
export function glowColour(s: GlowSettings, t: number, album: RGB): RGB {
  switch (s.glowColorMode) {
    case 1: return { r: s.glowR, g: s.glowG, b: s.glowB };
    case 2: return hsb(((t * 0.08) % 1 + 1) % 1, 0.85, 1);
    default: return album;
  }
}

/** The beat level k (0..1): real audio when it is flowing and "follows the music" is chosen, else the steady BPM pulse exp(-4p). */
export function beatLevel(s: GlowSettings, tSeconds: number, audioLevel: number, audioAgeSeconds: number): number {
  const p = ((tSeconds * s.glowBPM) / 60) % 1;
  const live = s.glowMotion === 0 && audioAgeSeconds < 1.5;
  return live ? audioLevel : Math.exp(-4 * p);
}

export interface GlowMetrics { depth: number; soft: number; power: number; thick: number; spread: number }
export function glowMetrics(s: GlowSettings, k: number): GlowMetrics {
  return {
    depth: (s.glowThickness + s.glowBlur) * (1 + 1.3 * k) * 2.2,
    soft: (0.25 + 0.6 * k) * s.glowIntensity,
    power: (0.3 + 0.7 * k) * s.glowIntensity,
    thick: 0.6 + s.glowThickness / 10,
    spread: 0.5 + s.glowBlur / 24,
  };
}

const rgba = (c: RGB, a: number) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${Math.min(1, Math.max(0, a))})`;

/** ScreenOutline with no notch (Windows has none): a rounded rectangle with 12 px corners, drawn exactly like the Swift path. */
export function outline(w: number, h: number, c = 12): Path2D {
  const p = new Path2D();
  p.moveTo(c, 0); p.lineTo(w - c, 0); p.quadraticCurveTo(w, 0, w, c);
  p.lineTo(w, h - c); p.quadraticCurveTo(w, h, w - c, h);
  p.lineTo(c, h); p.quadraticCurveTo(0, h, 0, h - c);
  p.lineTo(0, c); p.quadraticCurveTo(0, 0, c, 0); p.closePath();
  return p;
}

const RIM_WIDTHS = [2, 4, 7, 11, 16, 22, 29, 36];
const RIM_ALPHAS = [0.95, 0.55, 0.34, 0.21, 0.13, 0.08, 0.045, 0.02];

let layer: { c: HTMLCanvasElement | OffscreenCanvas; w: number; h: number } | null = null;
function scratch(w: number, h: number) {
  if (!layer || layer.w !== w || layer.h !== h) layer = { c: typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }), w, h };
  return layer.c.getContext('2d') as CanvasRenderingContext2D;
}

/** GlowRim: eight strokes of growing width and falling brightness (the bloom without any blur), a thin hot core on a real beat,
 *  masked by an angular gradient that turns slowly (25 degrees a second) so a light chases round the outline. */
export function drawRim(ctx: CanvasRenderingContext2D, w: number, h: number, colour: RGB, power: number, t: number, thick: number, spread: number): void {
  const g = Math.min(1, Math.max(0, (power - 0.04) / 0.2));
  if (g <= 0.001) return;
  const o = scratch(w, h);
  o.globalCompositeOperation = 'source-over';
  o.clearRect(0, 0, w, h);
  const shape = outline(w, h);
  o.lineCap = 'round'; o.lineJoin = 'round';
  for (let i = 0; i < 8; i++) {
    o.strokeStyle = rgba(colour, RIM_ALPHAS[i] * power * g);
    o.lineWidth = RIM_WIDTHS[i] * thick * spread * (0.4 + 0.6 * g);
    o.stroke(shape);
  }
  if (power > 0.3) { o.strokeStyle = rgba({ r: 1, g: 1, b: 1 }, 0.5 * power * g); o.lineWidth = 1.1; o.stroke(shape); }
  const cone = o.createConicGradient((t * 25 * Math.PI) / 180, w / 2, h / 2);
  [1, 0.4, 1, 0.3, 1].forEach((a, i) => cone.addColorStop(i / 4, `rgba(255,255,255,${a})`));
  o.globalCompositeOperation = 'destination-in'; o.fillStyle = cone; o.fillRect(0, 0, w, h);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage((layer as { c: CanvasImageSource }).c, 0, 0); ctx.restore();
}

/** GlowEdges: an eased fade from each chosen edge (five stops: 1, .62, .3, .1, 0 of the opacity). edges: 0 all, 1 top, 2 bottom, 3 sides. */
export function drawEdges(ctx: CanvasRenderingContext2D, w: number, h: number, colour: RGB, depth: number, opacity: number, edges: number): void {
  const stops = [1, 0.62, 0.3, 0.1, 0];
  const band = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((a, i) => g.addColorStop(i / 4, rgba(colour, opacity * a)));
    ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh);
  };
  if (edges === 0 || edges === 1) band(0, 0, 0, depth, 0, 0, w, depth);
  if (edges === 0 || edges === 2) band(0, h, 0, h - depth, 0, h - depth, w, depth);
  if (edges === 0 || edges === 3) {
    band(0, 0, depth, 0, 0, 0, depth, h);
    band(w, 0, w - depth, 0, w - depth, 0, depth, h);
  }
}

/** GlowCorners: a radial light in each corner, reaching depth * 2.2. */
export function drawCorners(ctx: CanvasRenderingContext2D, w: number, h: number, colour: RGB, depth: number, opacity: number): void {
  for (let i = 0; i < 4; i++) {
    const cx = i % 2 === 0 ? 0 : w, cy = i < 2 ? 0 : h;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, depth * 2.2);
    g.addColorStop(0, rgba(colour, opacity)); g.addColorStop(0.5, rgba(colour, opacity * 0.3)); g.addColorStop(1, rgba(colour, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
}

/** One frame of Beat Glow, the way GlowView.glow(_:_:) chooses it. */
export function drawGlow(ctx: CanvasRenderingContext2D, w: number, h: number, s: GlowSettings, k: number, t: number, album: RGB): void {
  ctx.clearRect(0, 0, w, h);
  const m = glowMetrics(s, k), c = glowColour(s, t, album);
  switch (s.glowStyle) {
    case 1: drawEdges(ctx, w, h, c, m.depth, m.soft, 0); break;
    case 2: drawCorners(ctx, w, h, c, m.depth, m.soft); break;
    case 3: drawEdges(ctx, w, h, c, m.depth, m.soft, 3); break;
    default: drawRim(ctx, w, h, c, m.power, t, m.thick, m.spread);
  }
}
