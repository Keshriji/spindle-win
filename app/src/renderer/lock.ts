import { LockMetrics, LockMode, nextMode, lyricColour, lineHeight, scrollOffset, livePosition, dimAlpha, mmss } from '../core/lockmetrics';
import { indexAt } from '../core/lrc';
import { drawGlow, beatLevel } from './beatglow';
import { AppState, h, css, icon, ICON, FONT, Disc, rgbCss } from './shared';

/**
 * Lock screen mode (LockScreen.swift). On macOS this draws over the system lock screen. Windows cannot draw on its secure
 * lock desktop, so here it is a full-screen mode that a global shortcut turns on and off, with the same three looks
 * (record, cover, lyrics), the same layout (percent-of-width units), and the same card.
 * Not built yet: the Fluid / Aura / Stars / Lens / Terminal / Big-word lyric styles and backdrops (they fall back to the
 * scrolling lines and the blurred cover), the star field, the glass clock shader (approximated with CSS).
 */
const EASE = 'cubic-bezier(.32,.72,0,1)';      // timingCurve(0.32, 0.72, 0, 1)
const root = document.getElementById('root') as HTMLElement;
document.body.style.fontFamily = FONT;

// backdrop ---------------------------------------------------------------------------------------------
const svgNS = 'http://www.w3.org/2000/svg';
root.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute"><filter id="sub" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="linear" slope="1" intercept="-0.38"/><feFuncG type="linear" slope="1" intercept="-0.38"/><feFuncB type="linear" slope="1" intercept="-0.38"/></feComponentTransfer></filter></svg>`); // .brightness(-0.38) is additive
const backdrop = h('div', { position: 'absolute', inset: 0, overflow: 'hidden' });
const bdImg = h('div', { position: 'absolute', backgroundSize: 'cover', backgroundPosition: 'center', transition: 'opacity 1.6s ease-in-out' });
const bdDirect = h('div', { position: 'absolute', inset: 0, backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0, transition: 'opacity 1.6s ease-in-out' });
const bdSolid = h('div', { position: 'absolute', inset: 0, opacity: 0, transition: 'opacity .6s' });
const dim = h('div', { position: 'absolute', inset: 0, background: '#000', transition: 'opacity 1.6s ease-in-out' });
backdrop.append(bdImg, bdDirect, bdSolid, dim); root.append(backdrop);

// clock --------------------------------------------------------------------------------------------------
const clock = h('div', { position: 'absolute', transform: 'translate(-50%,-50%)', textAlign: 'center', pointerEvents: 'none', zIndex: 2 });
const clockDate = h('div', { fontWeight: 600 }), clockTime = h('div', { fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1 });
clock.append(clockDate, clockTime); root.append(clock);

// cover, record, lyrics, card -----------------------------------------------------------------------------
const T = (extra: Record<string, string | number> = {}) => ({ position: 'absolute', transition: `left .8s ${EASE}, top .8s ${EASE}, width .8s ${EASE}, height .8s ${EASE}, border-radius .8s ${EASE}, opacity .5s`, ...extra });
const cover = h('div', T({ overflow: 'hidden', cursor: 'pointer', background: 'linear-gradient(#404040,#1f1f1f)', zIndex: 3 }));
const coverImg = h('div', { position: 'absolute', inset: 0, backgroundSize: 'cover', backgroundPosition: 'center' });
const sheen = h('div', { position: 'absolute', inset: 0, mixBlendMode: 'screen', pointerEvents: 'none', background: 'linear-gradient(135deg,transparent,rgba(255,255,255,.13),transparent),radial-gradient(circle at 0 0,rgba(255,255,255,.2),transparent 80%),linear-gradient(rgba(255,255,255,.07),transparent 30%)' });
cover.append(coverImg, sheen); root.append(cover);

const lyricsBox = h('div', T({ overflow: 'hidden', zIndex: 4, pointerEvents: 'none', transition: 'opacity .5s' }));
lyricsBox.style.webkitMaskImage = lyricsBox.style.maskImage = 'linear-gradient(transparent 0%,#000 16%,#000 84%,transparent 100%)';
const lyricsList = h('div', { position: 'absolute', left: 0, top: 0, width: '100%', transition: `transform .9s ${EASE}` });
const noLyrics = h('div', { position: 'absolute', inset: 0, display: 'none', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,.6)', fontWeight: 500 }, 'No synced lyrics found');
lyricsBox.append(lyricsList, noLyrics); root.append(lyricsBox);

const card = h('div', T({ zIndex: 10, overflow: 'hidden', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.22), 0 8px 30px rgba(0,0,0,.25)' }));
const cardTitle = h('div', T({ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }));
const cardArtist = h('div', T({ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }));
const tl = h('div', T({ fontWeight: 500, fontVariantNumeric: 'tabular-nums' })), tr = h('div', T({ fontWeight: 500, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }));
const barBox = h('div', T({ cursor: 'pointer' })); const barBg = h('div', { position: 'absolute', left: 0, right: 0, top: '50%', borderRadius: 99, background: 'rgba(255,255,255,.22)' }); const barFg = h('div', { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 99, background: 'rgba(255,255,255,.92)' });
barBg.append(barFg); barBox.append(barBg);
const mk = (p: string, cmd: string) => { const b = h('div', T({ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' })); b.append(icon(p, 20)); b.onclick = () => window.spindle.command(cmd); return b; };
const bPrev = mk(ICON.prev, 'previous track'), bPlay = mk(ICON.pause, 'playpause'), bNext = mk(ICON.next, 'next track');
card.append(cardTitle, cardArtist, tl, barBox, tr, bPrev, bPlay, bNext); root.append(card);

const disc = new Disc(100); css(disc.el, T({ zIndex: 11, cursor: 'pointer', filter: 'drop-shadow(0 .4vw .8vw rgba(0,0,0,.4))', overflow: 'visible' })); root.append(disc.el);
const glow = document.createElement('canvas'); css(glow, { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 50 }); root.append(glow);

// state --------------------------------------------------------------------------------------------------
let state: AppState | null = null;
let local: LockMode | null = null;       // optimistic stage while the main process saves lockStage
let lastArt: string | null | undefined, lastLines: unknown, lastStamp = 0;
window.spindle.onState((s) => { state = s; if (local === s.settings.lockStage) local = null; });
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.spindle.closeLock(); });
const advance = () => { if (!state) return; const m = nextMode((local ?? state.settings.lockStage) as LockMode); local = m; window.spindle.setLockStage(m); };
for (const el of [cover, cardTitle, cardArtist, disc.el]) el.addEventListener('click', advance);
barBox.addEventListener('mousedown', (e) => { const t = state?.track; if (!t?.source) return; const r = barBox.getBoundingClientRect(); window.spindle.command(`seek:${(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * t.duration).toFixed(2)}`); });

function glassFor(style: number): string {
  if (style === 1) return 'background:rgba(255,255,255,.2);backdrop-filter:blur(34px) saturate(1.4)';   // Frosted
  if (style === 2) return 'background:rgba(18,18,20,.62);backdrop-filter:blur(30px)';                    // Dark
  return 'background:linear-gradient(135deg,rgba(255,255,255,.2),rgba(255,255,255,.07));backdrop-filter:blur(22px) saturate(1.8) brightness(1.08)'; // Liquid
}
const clockFmt = () => {
  const d = new Date();
  const date = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const parts = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).formatToParts(d).filter((p) => p.type !== 'dayPeriod' && !(p.type === 'literal' && /[\s\u202f]/.test(p.value) && p.value.trim() === ''));
  return { date, time: parts.map((p) => p.value).join('').trim() };
};

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!state) return;
  const S = state.settings, t = state.track;
  const W = innerWidth, H = innerHeight, m = new LockMetrics(W, H), u = m.u;
  const mode = (local ?? S.lockStage) as LockMode;
  const bg = S.lyricBgStyle, lyricsMode = mode === 2;
  const light = lyricsMode && bg === 3;
  const ink = light ? '#141414' : '#fff';

  // backdrop: blurred cover (not in record mode), Direct/White/Black in lyrics mode, Fluid falls back to the blurred cover
  const classic = !(lyricsMode && (bg === 2 || bg === 3 || bg === 4));
  css(bdImg, { left: -0.06 * W, top: -0.06 * H, width: W * 1.12, height: H * 1.12, filter: `blur(${3.2 * u}px) saturate(1.25) url(#sub)`, opacity: mode === 0 || !classic ? 0 : 1 });
  bdDirect.style.opacity = lyricsMode && bg === 2 ? '1' : '0';
  bdSolid.style.background = bg === 3 ? '#fff' : '#000'; bdSolid.style.opacity = lyricsMode && (bg === 3 || bg === 4) ? '1' : '0';
  let overlay = 0.30 + S.lockDim * 0.2; if (lyricsMode && bg === 2) overlay = S.lockDim * 0.45; if (lyricsMode && (bg === 3 || bg === 4)) overlay = 0;
  dim.style.opacity = String(overlay);
  if (t?.artworkURL !== lastArt) { lastArt = t?.artworkURL; const u2 = t?.artworkURL ? `url("${t.artworkURL}")` : 'none'; bdImg.style.backgroundImage = bdDirect.style.backgroundImage = coverImg.style.backgroundImage = u2; disc.setArt(t?.artworkURL ?? null); }

  // clock
  const showClock = S.lockClockOn && !(lyricsMode && S.lyricStyle === 10 && S.flyClock);
  clock.style.display = showClock ? 'block' : 'none';
  css(clock, { left: W / 2, top: H * 0.17 });
  const c = clockFmt();
  clockDate.textContent = c.date; css(clockDate, { fontSize: H * 0.021, color: light ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.62)', marginBottom: H * 0.002 });
  clockTime.textContent = c.time; css(clockTime, { fontSize: H * 0.125, color: light ? 'rgba(0,0,0,.72)' : 'rgba(255,255,255,.88)', textShadow: light ? 'none' : '0 2px 24px rgba(255,255,255,.18)' });  // the glass-digit shader is not ported: plain light digits

  // cover
  const cr = m.cover(mode);
  css(cover, { left: cr.x, top: cr.y, width: cr.w, height: cr.h, borderRadius: m.coverRadius(mode), boxShadow: `inset 0 0 0 1px rgba(255,255,255,.14), 0 ${0.4 * u}px ${(mode === 0 ? 0.2 : 1.4) * 2 * u}px rgba(0,0,0,${mode === 0 ? 0.2 : 0.35})` });

  // record: always in record mode, else only with "Small record in cover and lyrics"; in lyrics mode the slot holds nothing here
  const showRec = mode === 0 || (S.lockRecordOn && mode !== 2);
  const rr = m.recordRect(mode, S.lockRecordSize);
  css(disc.el, { left: rr.x, top: rr.y, width: rr.w, height: rr.h, opacity: showRec ? 1 : 0, pointerEvents: showRec ? 'auto' : 'none' });
  disc.resize(rr.w); disc.setPlaying(!!t?.isPlaying); disc.tick(now);

  // card
  const k = m.card(mode), p = m.paddings(mode), slot = m.slot(mode);
  css(card, { left: k.x, top: k.y, width: k.w, height: k.h, borderRadius: 1.3 * u });
  card.style.cssText += ';' + glassFor(S.lockGlass);
  const track = t, real = !!track?.source;
  const pos = track ? Math.min(track.duration, livePosition(track, Date.now(), 0)) : 0;
  const frac = track && track.duration > 0 ? Math.min(1, Math.max(0, pos / track.duration)) : 0;
  const titleX = p.side + slot + 0.8 * u;
  const show = S.lockTitleOn;
  css(cardTitle, { left: titleX, top: p.top + (slot - 1.02 * u * 1.2 - 0.18 * u - 0.88 * u * 1.2) / 2, width: k.w - titleX - p.side, fontSize: 1.02 * u, color: ink, opacity: show ? 1 : 0 });
  css(cardArtist, { left: titleX, top: p.top + (slot - 1.02 * u * 1.2 - 0.18 * u - 0.88 * u * 1.2) / 2 + 1.02 * u * 1.2 + 0.18 * u, width: k.w - titleX - p.side, fontSize: 0.88 * u, color: light ? 'rgba(20,20,20,.62)' : 'rgba(255,255,255,.62)', opacity: show ? 1 : 0 });
  cardTitle.textContent = track?.title || 'Nothing playing'; cardArtist.textContent = track?.artist ?? '';
  const pr = m.progressRect(mode);
  const lw = 2.1 * u;
  css(tl, { left: pr.x - k.x - 0.55 * u - lw, top: pr.y - k.y, width: lw, height: pr.h, lineHeight: `${pr.h}px`, fontSize: 0.66 * u, color: ink, opacity: 0.6 });
  css(tr, { left: pr.x - k.x + pr.w + 0.55 * u, top: pr.y - k.y, width: lw, height: pr.h, lineHeight: `${pr.h}px`, fontSize: 0.66 * u, color: ink, opacity: 0.6 });
  tl.textContent = real ? mmss(pos) : '–:––'; tr.textContent = real && track ? '-' + mmss(Math.max(0, track.duration - pos)) : '–:––';
  css(barBox, { left: pr.x - k.x, top: pr.y - k.y, width: pr.w, height: pr.h });
  css(barBg, { height: 0.24 * u, marginTop: -0.12 * u }); barFg.style.width = `${frac * 100}%`; barBg.style.background = light ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.22)'; barFg.style.background = light ? 'rgba(0,0,0,.85)' : 'rgba(255,255,255,.92)';
  const cc = m.controlCenters(mode);
  [bPrev, bPlay, bNext].forEach((b, i) => { css(b, { left: cc[i].x - k.x - 1.6 * u, top: cc[i].y - k.y - 0.75 * u, width: 3.2 * u, height: 1.5 * u, opacity: S.lockControlsOn ? 1 : 0, pointerEvents: S.lockControlsOn ? 'auto' : 'none' }); });
  bPlay.replaceChildren(icon(track?.isPlaying ? ICON.pause : ICON.play, 1.3 * u, ink));
  bPrev.replaceChildren(icon(ICON.prev, 1.1 * u, ink)); bNext.replaceChildren(icon(ICON.next, 1.1 * u, ink));

  // lyrics column (scrolling lines; the other styles are not built yet)
  const lr = m.lyrics(mode), lh = lineHeight(u), lines = state.lyrics;
  css(lyricsBox, { left: lr.x, top: lr.y, width: lr.w, height: lr.h, opacity: mode === 2 ? 1 : 0, transitionDelay: mode === 2 ? '.25s' : '0s' });
  if (lines !== lastLines) {
    lastLines = lines;
    lyricsList.replaceChildren(...lines.map((l) => h('div', { fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', transition: 'color .4s' }, l.s === '' ? '♪' : l.s)));
  }
  noLyrics.style.display = lines.length === 0 ? 'flex' : 'none'; css(noLyrics, { fontSize: 1.4 * u });
  const idx = track ? indexAt(lines, livePosition(track, Date.now(), S.lyricOffset)) : null;
  const cur = lyricColour(light ? 0 : S.lyricColorMode, light ? { r: 1, g: 1, b: 1 } : state.tint, { r: S.lyricR, g: S.lyricG, b: S.lyricB }, idx ?? 0);
  Array.from(lyricsList.children).forEach((el, i) => {
    const e = el as HTMLElement; css(e, { fontSize: 1.78 * u, height: lh, lineHeight: `${lh}px` });
    e.style.color = idx !== null && i === idx ? rgbCss(cur) : `rgba(${light ? '0,0,0' : '255,255,255'},${dimAlpha(S.lockNextLineOn)})`;
  });
  lyricsList.style.transform = `translateY(${scrollOffset(lr.h, idx ?? 0, lh)}px)`;

  // Beat Glow over the lock screen (glowOn && glowOnLock)
  const g = glow; const dpr = devicePixelRatio;
  if (g.width !== W * dpr) { g.width = W * dpr; g.height = H * dpr; }
  const gx = g.getContext('2d')!;
  if (S.glowOn && S.glowOnLock && (!S.glowOnlyWhilePlaying || t?.isPlaying)) {
    gx.save(); gx.scale(dpr, dpr);
    const tt = Date.now() / 1000;
    drawGlow(gx, W, H, S, beatLevel(S, tt, state.audioLevel, (state.audioAgeMs + (now - lastStamp)) / 1000), tt, state.tint);
    gx.restore();
  } else gx.clearRect(0, 0, g.width, g.height);
}
requestAnimationFrame(frame);
