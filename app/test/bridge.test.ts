import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { BrowserBridge } from '../src/core/bridge';

interface R { status: number; headers: http.IncomingHttpHeaders; json: any }
function call(port: number, method: string, path: string, headers: Record<string, string> = {}, body?: unknown): Promise<R> {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method, path, headers: { ...headers, ...(data ? { 'Content-Length': data.length, 'Content-Type': 'application/json' } : {}) } }, (res) => {
      const chunks: Buffer[] = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const t = Buffer.concat(chunks).toString(); resolve({ status: res.statusCode!, headers: res.headers, json: t ? JSON.parse(t) : null }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const H = { 'X-Spindle': '1' };
const EXT = { ...H, Origin: 'chrome-extension://abcdef' };
async function withBridge(fn: (b: BrowserBridge, port: number, clock: { t: number }) => Promise<void>, opts: { waitMs?: number } = {}) {
  const clock = { t: 1_000_000 };
  const b = new BrowserBridge({ port: 0, now: () => clock.t, ...opts });
  await b.start();
  try { await fn(b, b.port, clock); } finally { b.stop(); }
}
const report = (k: string, extra: Record<string, unknown> = {}) => ({ k, b: 'Google Chrome', title: 'Song', artist: 'Artist', pos: 10, dur: 200, playing: true, ...extra });

test('binds to loopback only', async () => withBridge(async (b) => {
  assert.ok(b.listening);
  const addr = (b as any).server.address();
  assert.equal(addr.address, '127.0.0.1');
}));

test('requests without X-Spindle: 1 are refused; CORS only for extension origins', async () => withBridge(async (_b, p) => {
  const a = await call(p, 'GET', '/ping');
  assert.equal(a.status, 404); assert.deepEqual(a.json, { ok: false });
  const web = await call(p, 'GET', '/ping', { Origin: 'https://evil.example' });
  assert.equal(web.status, 404); assert.equal(web.headers['access-control-allow-origin'], undefined);
  const ext = await call(p, 'GET', '/ping', EXT);
  assert.equal(ext.status, 200); assert.deepEqual(ext.json, { ok: true, app: 'Spindle' });
  assert.equal(ext.headers['access-control-allow-origin'], 'chrome-extension://abcdef');
  assert.equal(ext.headers['vary'], 'Origin');
}));

test('CORS pre-flight: answered for extension origins, never for web pages', async () => withBridge(async (_b, p) => {
  const ok = await call(p, 'OPTIONS', '/report', { Origin: 'chrome-extension://abc' });
  assert.equal(ok.status, 200); assert.match(String(ok.headers['access-control-allow-headers']), /X-Spindle/);
  for (const origin of ['https://evil.example', 'http://localhost:3000']) {
    const bad = await call(p, 'OPTIONS', '/report', { Origin: origin });
    assert.equal(bad.status, 404); assert.equal(bad.headers['access-control-allow-origin'], undefined);
  }
  assert.equal((await call(p, 'OPTIONS', '/report')).status, 404);
}));

test('report: stores a track; artist falls back to host; duration >= 1; negative position -> 0; art must be http(s)', async () => withBridge(async (b, p) => {
  const r = await call(p, 'POST', '/report', EXT, report('c:1', { artist: '', host: 'youtube.com', pos: -5, dur: 0, art: 'javascript:alert(1)' }));
  assert.deepEqual(r.json, { ok: true, cmd: [] });
  const t = b.current()!;
  assert.equal(t.artist, 'youtube.com'); assert.equal(t.position, 0); assert.equal(t.duration, 1); assert.equal(t.artworkURL, null);
  assert.equal(t.source, 'Google Chrome'); assert.equal(t.isPlaying, true);
  await call(p, 'POST', '/report', EXT, report('c:1', { art: 'https://i.ytimg.com/vi/x/hq.jpg' }));
  assert.equal(b.current()!.artworkURL, 'https://i.ytimg.com/vi/x/hq.jpg');
}));

test('report: rejects bad input (no title, no/oversized key, not JSON) without storing anything', async () => withBridge(async (b, p) => {
  await call(p, 'POST', '/report', EXT, report('c:1', { title: '' }));
  await call(p, 'POST', '/report', EXT, { b: 'x', title: 'T' });
  await call(p, 'POST', '/report', EXT, report('k'.repeat(80)));
  assert.equal(b.current(), null);
  assert.equal((await call(p, 'POST', '/report', EXT, report('k'.repeat(79)))).json.ok, true);
  assert.ok(b.current());
}));

test('current(): a playing tab beats a newer paused one; per-browser filter; isLive', async () => withBridge(async (b, p, clock) => {
  await call(p, 'POST', '/report', EXT, report('c:1', { title: 'Playing', playing: true }));
  clock.t += 1000;
  await call(p, 'POST', '/report', EXT, report('e:1', { b: 'Microsoft Edge', title: 'Paused', playing: false }));
  assert.equal(b.current()!.title, 'Playing');
  assert.equal(b.current('Microsoft Edge')!.title, 'Paused');
  assert.equal(b.current('Brave'), null);
  assert.ok(b.isLive('Microsoft Edge')); assert.ok(!b.isLive('Brave'));
}));

test('prune: a playing tab that stops reporting disappears after 6 s, a paused one after 90 s', async () => withBridge(async (b, p, clock) => {
  await call(p, 'POST', '/report', EXT, report('c:1', { playing: true }));
  await call(p, 'POST', '/report', EXT, report('c:2', { b: 'Brave', title: 'Paused', playing: false }));
  clock.t += 5999; assert.equal(b.current()!.title, 'Song');
  clock.t += 2;    assert.equal(b.current()!.title, 'Paused');
  clock.t += 83998; assert.equal(b.current()!.title, 'Paused');   // 89.999 s since its report: still kept
  clock.t += 2;     assert.equal(b.current(), null);              // 90.001 s: dropped
}));

test('gone: true removes the tab and its pending commands', async () => withBridge(async (b, p) => {
  await call(p, 'POST', '/report', EXT, report('c:1'));
  b.send('next track');
  await call(p, 'POST', '/report', EXT, { k: 'c:1', gone: true });
  assert.equal(b.current(), null);
  await call(p, 'POST', '/report', EXT, report('c:1'));
  assert.deepEqual((await call(p, 'POST', '/report', EXT, report('c:1'))).json.cmd, []);
}));

test('commands queued with no waiter come back on the next report (keeps the last 4)', async () => withBridge(async (b, p) => {
  await call(p, 'POST', '/report', EXT, report('c:1'));
  for (const c of ['a', 'b', 'c', 'd', 'e']) b.send(c);
  const r = await call(p, 'POST', '/report', EXT, report('c:1'));
  assert.deepEqual(r.json.cmd, ['b', 'c', 'd', 'e']);
  assert.deepEqual((await call(p, 'POST', '/report', EXT, report('c:1'))).json.cmd, []);
}));

test('wait: a command is delivered the moment it is queued', async () => withBridge(async (b, p) => {
  await call(p, 'POST', '/report', EXT, report('c:1'));
  const waiting = call(p, 'GET', '/wait', EXT);
  await new Promise((r) => setTimeout(r, 30));
  b.send('next track');
  const r = await waiting;
  assert.deepEqual(r.json, { ok: true, k: 'c:1', cmd: ['next track'] });
}));

test('send(playpause) flips the shown state immediately, before the tab reports back', async () => withBridge(async (b, p) => {
  await call(p, 'POST', '/report', EXT, report('c:1', { playing: true }));
  b.send('playpause');
  assert.equal(b.current()!.isPlaying, false);
}));

test('wait: answers with no commands after the timeout so the extension re-polls', async () => withBridge(async (_b, p) => {
  const r = await call(p, 'GET', '/wait', EXT);
  assert.deepEqual(r.json, { ok: true, cmd: [] });
}, { waitMs: 60 }));

test('wait: commands for a Chrome tab are never handed to a Firefox extension', async () => withBridge(async (b, p) => {
  await call(p, 'POST', '/report', EXT, report('c:1'));
  const fox = call(p, 'GET', '/wait', { ...H, Origin: 'moz-extension://xyz' });
  await new Promise((r) => setTimeout(r, 20));
  b.send('next track');
  const chrome = await call(p, 'GET', '/wait', EXT);               // the right family picks it up
  assert.deepEqual(chrome.json.cmd, ['next track']);
  assert.deepEqual((await fox).json.cmd, []);                       // times out empty
}, { waitMs: 150 }));

test('wait: a disconnected extension frees its slot', async () => withBridge(async (b, p) => {
  const req = http.request({ host: '127.0.0.1', port: p, path: '/wait', headers: EXT });
  req.on('error', () => {}); req.end();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((b as any).waiters.length, 1);
  req.destroy();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((b as any).waiters.length, 0);
}));

test('unknown path -> 404, status event fires when a browser connects', async () => withBridge(async (b, p) => {
  assert.equal((await call(p, 'GET', '/nope', H)).status, 404);
  await call(p, 'POST', '/report', EXT, report('c:1', { b: 'Brave' }));
  (b as any).refreshStatus();
  assert.equal(b.connected, 'Brave');
}));
