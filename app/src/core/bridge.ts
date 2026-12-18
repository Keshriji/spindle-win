import http from 'node:http';
import { EventEmitter } from 'node:events';
import { Track } from './track';

/**
 * Listens on 127.0.0.1 for the Spindle browser extension (Chrome, Edge, Brave, Firefox). A line-for-line port of
 * BrowserBridge.swift, so the extension in /Extension works on Windows without a single change:
 *
 *   POST /report  {k,b,title,artist,host,art,pos,dur,playing,gone}  -> {ok, cmd:[...]}   once a second per tab
 *   GET  /wait                                                       -> {ok, k, cmd:[...]} long-poll, up to 20 s
 *   GET  /ping                                                       -> {ok, app:"Spindle"}
 *
 * Security (same as macOS): loopback only; every request must carry `X-Spindle: 1`. A web page cannot add that header
 * without a CORS pre-flight, which is only ever answered for extension origins, so a website cannot feed it fake tracks.
 */
export const BRIDGE_PORT = 38917;

interface Entry { track: Track; browser: string; at: number }
interface Waiter { id: number; res: http.ServerResponse; origin: string | undefined; timer: NodeJS.Timeout }

const isExtensionOrigin = (o: string | undefined): o is string =>
  !!o && (o.startsWith('chrome-extension://') || o.startsWith('safari-web-extension://') || o.startsWith('moz-extension://'));

/** The browser family of an extension origin, in the same words the content script uses. */
function familyOfOrigin(o: string | undefined): string {
  if (!o) return 'Chromium';
  if (o.startsWith('safari-web-extension://')) return 'Safari';
  if (o.startsWith('moz-extension://')) return 'Firefox';
  return 'Chromium';
}
const familyOfBrowser = (b: string): string => (b === 'Safari' ? 'Safari' : b === 'Firefox' ? 'Firefox' : 'Chromium');

export class BrowserBridge extends EventEmitter {
  /** The browser that reported most recently; null when none has for a while (shown in Settings > Now Playing). */
  connected: string | null = null;
  listening = false;

  private server: http.Server | null = null;
  private entries = new Map<string, Entry>();   // by "browser:tab"
  private pending = new Map<string, string[]>(); // commands waiting for a tab
  private waiters: Waiter[] = [];
  private nextWaiter = 1;
  private watchdog: NodeJS.Timeout | null = null;

  constructor(private opts: { port?: number; now?: () => number; waitMs?: number } = {}) { super(); }

  private now(): number { return (this.opts.now ?? Date.now)(); }

  // ---- lifecycle ----------------------------------------------------------------------------

  start(): Promise<void> {
    if (this.server) return Promise.resolve();
    return new Promise((resolve) => {
      const s = http.createServer((req, res) => this.handle(req, res));
      s.on('error', () => { this.listening = false; this.server = null; resolve(); }); // port taken: the app keeps running without the bridge
      s.listen(this.opts.port ?? BRIDGE_PORT, '127.0.0.1', () => {
        this.listening = true; this.emit('status');
        resolve();
      });
      this.server = s;
      this.watchdog = setInterval(() => this.refreshStatus(), 2000);
      this.watchdog.unref();
    });
  }

  stop(): void {
    for (const w of this.waiters) clearTimeout(w.timer);
    this.waiters = [];
    this.server?.close(); this.server = null; this.listening = false;
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
  }

  get port(): number {
    const a = this.server?.address();
    return typeof a === 'object' && a ? a.port : this.opts.port ?? BRIDGE_PORT;
  }

  private refreshStatus(): void {
    this.prune();
    let name: string | null = null; let at = -1;
    for (const e of this.entries.values()) if (e.at > at) { at = e.at; name = e.browser; }
    if (this.connected !== name) { this.connected = name; this.emit('status'); }
  }

  // ---- reading ------------------------------------------------------------------------------

  /** A playing tab wins; otherwise the most recently paused one. A hidden, paused tab may report once a minute, so paused ones live longer. */
  private prune(): void {
    const now = this.now();
    for (const [k, e] of this.entries) if (now - e.at >= (e.track.isPlaying ? 6000 : 90000)) this.entries.delete(k);
  }

  /** The current track for one browser, or for any browser when `browser` is omitted. */
  current(browser?: string): Track | null {
    this.prune();
    const all = [...this.entries.values()].filter((e) => !browser || e.browser === browser);
    const newest = (xs: Entry[]) => xs.reduce<Entry | null>((m, e) => (!m || e.at > m.at ? e : m), null);
    const chosen = newest(all.filter((e) => e.track.isPlaying)) ?? newest(all);
    return chosen ? { ...chosen.track, polledAt: chosen.at } : null;
  }

  /** True when `source` (a browser name) is currently being read through the extension. */
  isLive(source: string): boolean {
    this.prune();
    return [...this.entries.values()].some((e) => e.browser === source);
  }

  /** Queues a command (playpause, next track, previous track, ...) for the tab currently shown in the island. */
  send(command: string): void {
    this.prune();
    const all = [...this.entries.entries()];
    const newest = (xs: [string, Entry][]) => xs.reduce<[string, Entry] | null>((m, x) => (!m || x[1].at > m[1].at ? x : m), null);
    const pick = newest(all.filter(([, e]) => e.track.isPlaying)) ?? newest(all);
    if (!pick) return;
    const key = pick[0];
    const list = [...(this.pending.get(key) ?? []), command];
    this.pending.set(key, list.slice(-4));
    if (command === 'playpause') { // show the new state until the tab reports it
      const e = this.entries.get(key);
      if (e) { e.track = { ...e.track, isPlaying: !e.track.isPlaying }; e.at = this.now(); }
    }
    this.flushWaiters();
  }

  /** Answers each queued tab on a wait request from an extension of the same browser family. */
  private flushWaiters(): void {
    for (const [key, cmds] of [...this.pending]) {
      if (cmds.length === 0) continue;
      const want = familyOfBrowser(this.entries.get(key)?.browser ?? 'Google Chrome');
      const i = this.waiters.findIndex((w) => familyOfOrigin(w.origin) === want);
      if (i < 0) continue;
      const [w] = this.waiters.splice(i, 1);
      clearTimeout(w.timer);
      this.pending.delete(key);
      this.reply(w.res, { ok: true, k: key, cmd: cmds }, '200 OK', w.origin);
    }
  }

  // ---- HTTP ---------------------------------------------------------------------------------

  private reply(res: http.ServerResponse, out: unknown, status = '200 OK', origin?: string): void {
    if (res.writableEnded) return;
    const body = Buffer.from(JSON.stringify(out));
    const headers: Record<string, string | number> = { 'Content-Type': 'application/json', 'Content-Length': body.length, Connection: 'close' };
    if (isExtensionOrigin(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Headers'] = 'X-Spindle, Content-Type';
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      headers['Vary'] = 'Origin';
    }
    res.writeHead(parseInt(status, 10), headers);
    res.end(body);
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const origin = req.headers['origin'] as string | undefined;
    const method = req.method ?? 'GET';
    const path = (req.url ?? '').split('?')[0];
    // Pre-flight is answered for extension origins only; web page origins are not accepted.
    if (method === 'OPTIONS') {
      if (isExtensionOrigin(origin)) this.reply(res, {}, '200 OK', origin);
      else this.reply(res, { ok: false }, '404 Not Found');
      return;
    }
    if (req.headers['x-spindle'] !== '1') { this.reply(res, { ok: false }, '404 Not Found', origin); return; }

    if (method === 'POST' && path === '/report') {
      const chunks: Buffer[] = []; let size = 0;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > 200_000) { req.destroy(); return; } // same 200 kB cap as the macOS build
        chunks.push(c);
      });
      req.on('end', () => this.reply(res, { ok: true, cmd: this.ingest(Buffer.concat(chunks)) }, '200 OK', origin));
    } else if (method === 'GET' && path === '/ping') {
      this.reply(res, { ok: true, app: 'Spindle' }, '200 OK', origin);
    } else if (method === 'GET' && path === '/wait') {
      // Held open for up to 20 s. Each extension keeps one open, so several browsers can wait at the same time.
      const id = this.nextWaiter++;
      const timer = setTimeout(() => {
        const i = this.waiters.findIndex((w) => w.id === id);
        if (i >= 0) { const [w] = this.waiters.splice(i, 1); this.reply(w.res, { ok: true, cmd: [] }, '200 OK', w.origin); }
      }, this.opts.waitMs ?? 20000);
      this.waiters.push({ id, res, origin, timer });
      res.on('close', () => { clearTimeout(timer); this.waiters = this.waiters.filter((w) => w.id !== id); }); // a vanished extension frees its slot
      this.flushWaiters();
    } else {
      this.reply(res, { ok: false }, '404 Not Found', origin);
    }
  }

  /** Stores one report and returns the commands waiting for that tab. */
  private ingest(body: Buffer): string[] {
    let j: Record<string, unknown>;
    try { j = JSON.parse(body.toString('utf8')); } catch { return []; }
    const key = j.k;
    if (typeof key !== 'string' || key.length >= 80) return [];
    if (j.gone === true) { this.entries.delete(key); this.pending.delete(key); return []; }
    const str = (k: string): string => (typeof j[k] === 'string' ? (j[k] as string) : '').slice(0, 300);
    const num = (k: string): number => { const d = typeof j[k] === 'number' ? (j[k] as number) : 0; return Number.isFinite(d) ? Math.max(d, 0) : 0; };
    const browser = str('b') === '' ? 'Browser' : str('b');
    let art: string | null = null;
    try { const u = new URL(str('art')); if (u.protocol === 'http:' || u.protocol === 'https:') art = u.toString(); } catch { /* no usable cover */ }
    const title = str('title');
    if (title === '') return [];
    const now = this.now();
    const track: Track = {
      title, artist: str('artist') === '' ? str('host') : str('artist'), artworkURL: art,
      position: num('pos'), duration: Math.max(num('dur'), 1), source: browser, isPlaying: j.playing === true, polledAt: now,
    };
    this.entries.set(key, { track, browser, at: now });
    const cmds = this.pending.get(key) ?? [];
    this.pending.delete(key);
    return cmds;
  }
}
