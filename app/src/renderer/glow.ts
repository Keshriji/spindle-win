import { drawGlow, beatLevel, GlowSettings, RGB } from './beatglow';

/** What the main process sends (spindle:state). */
export interface GlowState { settings: GlowSettings; playing: boolean; locked: boolean; glowOnlyWhilePlaying: boolean; tint: RGB; audioLevel: number; audioAgeMs: number }
import './shared';  // declares window.spindle

const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
let state: GlowState | null = null;
let stateAt = performance.now();
const fit = () => { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; };
addEventListener('resize', fit); fit();
window.spindle.onGlowState((s: GlowState) => { state = s; stateAt = performance.now(); });

// 30 fps like the macOS TimelineView: a full-screen stroke does not need the display's refresh rate.
let last = 0;
let hiddenSince: number | null = null;
function frame(now: number): void {
  requestAnimationFrame(frame);
  if (now - last < 1000 / 30 - 1) return;
  last = now;
  const s = state;
  if (!s) return;
  const visible = !s.locked && (s.glowOnlyWhilePlaying ? s.playing : true);
  canvas.style.opacity = visible ? '1' : '0';                // CSS ease-out fade, like .animation(.easeOut(duration: 0.4))
  if (visible) hiddenSince = null; else hiddenSince ??= now;
  if (hiddenSince !== null && now - hiddenSince > 500) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; } // faded out: stop drawing
  const t = Date.now() / 1000;
  const age = (s.audioAgeMs + (now - stateAt)) / 1000;
  ctx.save(); ctx.scale(devicePixelRatio, devicePixelRatio);
  drawGlow(ctx, innerWidth, innerHeight, s.settings, beatLevel(s.settings, t, s.audioLevel, age), t, s.tint);
  ctx.restore();
}
requestAnimationFrame(frame);
