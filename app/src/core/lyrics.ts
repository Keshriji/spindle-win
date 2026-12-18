import { EventEmitter } from 'node:events';

import { LyricLine, clean, parseLrc, indexAt } from './lrc';
export { LyricLine, clean, parseLrc, indexAt };

export interface LyricsDisk { read(): string | null; write(text: string): void }
export type FetchFn = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface LyricsOptions {
  disk?: LyricsDisk;
  fetch?: FetchFn;
  /** LRCLIB asks clients to identify themselves. The macOS build sends "Spindle/1.0". */
  userAgent?: string;
  timeoutMs?: number;
  baseUrl?: string;
}

interface Stored { k: string; t: number[]; s: string[] }
const MAX_CACHED = 300;

/**
 * Time-synced lyrics from LRCLIB (https://lrclib.net), no key. Two requests race (the fast cached lookup and a search),
 * the first usable answer wins, and the slow exact lookup runs only if both found nothing. Results are kept on disk.
 */
export class LyricsStore extends EventEmitter {
  lines: LyricLine[] = [];
  private loadedKey = '';
  private memory = new Map<string, LyricLine[]>();
  private diskLoaded = false;
  private readonly fetchFn: FetchFn;
  private readonly ua: string;
  private readonly timeoutMs: number;
  private readonly base: string;

  constructor(private opts: LyricsOptions = {}) {
    super();
    this.fetchFn = opts.fetch ?? ((url, init) => fetch(url, init) as ReturnType<FetchFn>);
    this.ua = opts.userAgent ?? 'Spindle/1.0';
    this.timeoutMs = opts.timeoutMs ?? 6000;
    this.base = opts.baseUrl ?? 'https://lrclib.net/api/';
  }

  /** Resolves when lyrics for this song have been published (or none were found). Safe to call on every track change. */
  async load(rawTitle: string, rawArtist: string, duration = 0): Promise<void> {
    const [title, artist] = clean(rawTitle, rawArtist);
    const key = `${title}|${artist}`.toLowerCase();
    if (key === this.loadedKey || title === '') return;
    this.loadedKey = key;
    this.publish(key, []);
    this.readDisk();
    const hit = this.memory.get(key);
    if (hit) { this.publish(key, hit); return; }
    await this.fetchRemote(title, artist, duration, key);
  }

  private publish(key: string, lines: LyricLine[]): void {
    if (this.loadedKey !== key) return; // the song changed while we were waiting
    this.lines = lines;
    this.emit('lines', lines);
  }

  private async request(path: string, query: Record<string, string>): Promise<unknown | null> {
    const url = new URL(path, this.base);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(url.toString(), { headers: { 'User-Agent': this.ua }, signal: ctl.signal });
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private static syncedFromObject(obj: unknown): LyricLine[] {
    const lrc = (obj as { syncedLyrics?: unknown } | null)?.syncedLyrics;
    return typeof lrc === 'string' ? parseLrc(lrc) : [];
  }

  private static syncedFromSearch(arr: unknown, duration: number): LyricLine[] {
    if (!Array.isArray(arr)) return [];
    const synced = arr.filter((o) => typeof o?.syncedLyrics === 'string' && o.syncedLyrics !== '');
    let best: { syncedLyrics: string } | undefined;
    let bestDelta = Infinity;
    for (const o of synced) { // first minimum wins, like Swift's min(by:)
      const delta = Math.abs((typeof o.duration === 'number' ? o.duration : 0) - duration);
      if (delta < bestDelta) { bestDelta = delta; best = o; }
    }
    return best ? parseLrc(best.syncedLyrics) : [];
  }

  private async fetchRemote(title: string, artist: string, duration: number, key: string): Promise<void> {
    let done = false;
    const finish = (parsed: LyricLine[]): void => {
      if (done || parsed.length === 0) return;
      done = true;
      this.remember(key, parsed);
      this.publish(key, parsed);
    };
    const exact = { track_name: title, artist_name: artist };
    // 1 and 2 race: whichever answers first with synced lyrics is used.
    const cached = this.request('get-cached', exact).then((o) => finish(LyricsStore.syncedFromObject(o)));
    const search = this.request('search', artist === '' ? { q: title } : exact).then((o) => finish(LyricsStore.syncedFromSearch(o, duration)));
    await Promise.allSettled([cached, search]);
    // 3: the slow exact lookup that can ask other services, only if the two fast ones found nothing.
    if (!done) finish(LyricsStore.syncedFromObject(await this.request('get', exact)));
  }

  // ---- disk cache ---------------------------------------------------------------------------

  private readDisk(): void {
    if (this.diskLoaded) return;
    this.diskLoaded = true;
    try {
      const text = this.opts.disk?.read();
      if (!text) return;
      for (const i of JSON.parse(text) as Stored[]) {
        if (Array.isArray(i.t) && Array.isArray(i.s) && i.t.length === i.s.length) {
          this.memory.set(i.k, i.t.map((t, n) => ({ t, s: i.s[n] })));
        }
      }
    } catch { /* an unreadable cache is just an empty cache */ }
  }

  private remember(key: string, lines: LyricLine[]): void {
    this.memory.delete(key); // re-insert so the most recent songs are the ones kept
    this.memory.set(key, lines);
    try {
      const keys = [...this.memory.keys()].slice(-MAX_CACHED);
      const items: Stored[] = keys.map((k) => ({ k, t: this.memory.get(k)!.map((l) => l.t), s: this.memory.get(k)!.map((l) => l.s) }));
      this.opts.disk?.write(JSON.stringify(items));
    } catch { /* cache is best effort */ }
  }
}
