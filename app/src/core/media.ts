import type { Track } from './track';

/** One JSON line from native/media.ps1. */
export type HelperLine =
  | { type: 'none' }
  | { type: 'error'; message: string }
  | { type: 'track'; app: string; title: string; artist: string; album: string; status: number; position: number; start: number; end: number; updated: number; art: string | null; canPause?: boolean; canNext?: boolean; canPrev?: boolean; canSeek?: boolean };

const BROWSERS: [RegExp, string][] = [[/chrome/i, 'Google Chrome'], [/msedge|edge/i, 'Microsoft Edge'], [/brave/i, 'Brave'], [/firefox/i, 'Firefox'], [/opera/i, 'Opera'], [/vivaldi/i, 'Vivaldi']];
/** A friendly source name from a Windows AppUserModelId ("Spotify.exe", "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", "chrome.exe"). */
export function sourceName(aumid: string): string {
  const id = aumid || '';
  for (const [re, name] of BROWSERS) if (re.test(id)) return name;
  if (/spotify/i.test(id)) return 'Spotify';
  if (/applemusic|itunes/i.test(id)) return 'Apple Music';
  if (/amazonmusic/i.test(id)) return 'Amazon Music';
  if (/vlc/i.test(id)) return 'VLC';
  const base = id.split('!')[0].split('_')[0].replace(/\.exe$/i, '').split('.').pop() ?? id;
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : 'Player';
}
export const isBrowserName = (s: string) => BROWSERS.some(([, n]) => n === s);

/** Parses one helper line; returns null for anything that is not a valid message (the helper may print stray text). */
export function parseHelperLine(raw: string): HelperLine | null {
  let j: Record<string, unknown>;
  try { j = JSON.parse(raw); } catch { return null; }
  if (j.type === 'none') return { type: 'none' };
  if (j.type === 'error') return { type: 'error', message: String(j.message ?? '').slice(0, 300) };
  if (j.type !== 'track' || typeof j.title !== 'string') return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    type: 'track', app: String(j.app ?? ''), title: j.title.slice(0, 300), artist: String(j.artist ?? '').slice(0, 300), album: String(j.album ?? '').slice(0, 300),
    status: n(j.status), position: n(j.position), start: n(j.start), end: n(j.end), updated: n(j.updated),
    art: typeof j.art === 'string' && /^data:image\/(png|jpeg|jpg|webp|gif|bmp);base64,[A-Za-z0-9+/=]+$/.test(j.art) ? j.art : null,
    canPause: j.canPause === true, canNext: j.canNext === true, canPrev: j.canPrev === true, canSeek: j.canSeek === true,
  };
}

/** Helper line -> Track. Windows reports the position as of `updated`, so polledAt = updated and the lyrics clock extrapolates from it. */
export function toTrack(l: HelperLine, now: number): Track | null {
  if (l.type !== 'track' || l.title === '') return null;
  const playing = l.status === 4;                                   // GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing
  const duration = Math.max(l.end - l.start, 1);
  const polledAt = l.updated > 0 && Math.abs(now - l.updated) < 3_600_000 ? l.updated : now;
  return { title: l.title, artist: l.artist, artworkURL: l.art, position: Math.max(0, Math.min(l.position - l.start, duration)), duration, source: sourceName(l.app), polledAt, isPlaying: playing };
}

export type Which = 'bridge' | 'media';
/**
 * Which source feeds the island. The extension knows web players exactly (cover, tab), so a playing web tab wins; then a playing desktop
 * player (Spotify, Apple Music, ...); when nothing plays, the most recently updated paused one stays on screen so it can be resumed.
 * A Windows media session that is only a browser mirroring a tab the extension already reports is ignored.
 */
export function chooseTrack(bridge: Track | null, media: Track | null): { track: Track | null; from: Which | null } {
  const mediaIsDuplicate = !!(media && bridge && isBrowserName(media.source) && bridge.title === media.title);
  const m = mediaIsDuplicate ? null : media;
  if (bridge?.isPlaying) return { track: bridge, from: 'bridge' };
  if (m?.isPlaying) return { track: m, from: 'media' };
  if (bridge && m) return bridge.polledAt >= m.polledAt ? { track: bridge, from: 'bridge' } : { track: m, from: 'media' };
  if (bridge) return { track: bridge, from: 'bridge' };
  if (m) return { track: m, from: 'media' };
  return { track: null, from: null };
}
