import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, parseLrc, indexAt, LyricsStore, FetchFn } from '../src/core/lyrics';

test('clean(): strips streaming-site decoration exactly as Lyrics.swift does', () => {
  assert.deepEqual(clean('Blinding Lights (Official Video)', 'The Weeknd'), ['Blinding Lights', 'The Weeknd']);
  assert.deepEqual(clean('Song [Remastered 2011]', 'Band'), ['Song', 'Band']);
  assert.deepEqual(clean('Song Lyrics Video', 'Band'), ['Song', 'Band']);
  assert.deepEqual(clean('Song Name ft. Someone Else', 'A'), ['Song Name', 'A']);
  assert.deepEqual(clean('Song Name feat Someone', 'A'), ['Song Name', 'A']);
  assert.deepEqual(clean('Title', 'Foo - Topic'), ['Title', 'Foo']);
  assert.deepEqual(clean('Title', 'ArtistVEVO'), ['Title', 'Artist']);
});

test('clean(): splits "Artist - Song" only when the artist is empty or looks like a site name', () => {
  assert.deepEqual(clean('Artist - Song', 'youtube.com'), ['Song', 'Artist']);
  assert.deepEqual(clean('A - B', ''), ['B', 'A']);
  // a real artist field is trusted: Spotify and Music keep the title clean (documented quirk of the original)
  assert.deepEqual(clean('The Weeknd - Blinding Lights (Official Audio)', 'TheWeekndVEVO'), ['The Weeknd - Blinding Lights', 'TheWeeknd']);
  assert.deepEqual(clean(' - Song', ''), ['- Song', '']);
});

test('parseLrc(): timestamps, metadata lines, extra stamps, CRLF', () => {
  const lrc = '[ar:Someone]\n[00:12.34] Hello world\n[01:05.5]  Second\n[bad] x\nno bracket\n[00:xx.00] y\n[00:10.00][00:20.00] text\n[00:30.00]\r\n[1:2:3] z';
  assert.deepEqual(parseLrc(lrc), [
    { t: 12.34, s: 'Hello world' },
    { t: 65.5, s: 'Second' },
    { t: 10, s: '[00:20.00] text' },   // only the first stamp counts, like the original
    { t: 30, s: '' },
  ]);
});

test('indexAt(): the line is current 0.3 s before its stamp', () => {
  const lines = [{ t: 10, s: 'a' }, { t: 20, s: 'b' }];
  assert.equal(indexAt(lines, 9.6), null);
  assert.equal(indexAt(lines, 9.8), 0);
  assert.equal(indexAt(lines, 19.5), 0);
  assert.equal(indexAt(lines, 19.7), 1);   // 19.7 + 0.3 reaches the stamp: the next line is already current
  assert.equal(indexAt([], 5), null);
});

const LRC = '[00:01.00] one\n[00:02.00] two';
function fake(routes: Record<string, () => Promise<unknown> | unknown>, log: string[] = []): FetchFn {
  return async (url) => {
    const u = new URL(url); const path = u.pathname.split('/').pop()!;
    log.push(`${path}?${u.searchParams.toString()}`);
    const r = routes[path];
    if (!r) throw new Error('offline');
    const body = await r();
    return { ok: true, json: async () => body };
  };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('load(): the first usable answer wins the race, and the slow endpoint is never asked', async () => {
  const log: string[] = [];
  const store = new LyricsStore({ fetch: fake({
    'get-cached': async () => { await sleep(30); return { syncedLyrics: '[00:09.00] slow' }; },
    search: async () => { await sleep(1); return [{ syncedLyrics: LRC, duration: 200 }]; },
    get: () => ({ syncedLyrics: '[00:00.50] never' }),
  }, log) });
  await store.load('Song', 'Artist', 200);
  assert.deepEqual(store.lines.map((l) => l.s), ['one', 'two']);
  assert.ok(!log.some((l) => l.startsWith('get?')));
});

test('load(): search picks the result whose duration is closest, ignores unsynced ones', async () => {
  const store = new LyricsStore({ fetch: fake({
    'get-cached': () => ({}),
    search: () => [
      { syncedLyrics: '', duration: 180 },
      { syncedLyrics: '[00:01.00] far', duration: 300 },
      { syncedLyrics: '[00:01.00] near', duration: 183 },
    ],
  }) });
  await store.load('Song', 'Artist', 180);
  assert.equal(store.lines[0].s, 'near');
});

test('load(): falls back to the slow exact lookup only when both fast ones find nothing', async () => {
  const log: string[] = [];
  const store = new LyricsStore({ fetch: fake({ 'get-cached': () => ({}), search: () => [], get: () => ({ syncedLyrics: LRC }) }, log) });
  await store.load('Song', 'Artist');
  assert.equal(store.lines.length, 2);
  assert.ok(log.some((l) => l.startsWith('get?')));
});

test('load(): search without an artist uses q=<title>', async () => {
  const log: string[] = [];
  const store = new LyricsStore({ fetch: fake({ 'get-cached': () => ({}), search: () => [], get: () => ({}) }, log) });
  await store.load('Some Title', '');
  assert.ok(log.some((l) => l.startsWith('search?q=Some+Title')));
});

test('load(): offline gives no lyrics and no exception', async () => {
  const store = new LyricsStore({ fetch: fake({}) });
  await store.load('Song', 'Artist');
  assert.deepEqual(store.lines, []);
});

test('disk cache: a song heard before shows its lyrics with no network', async () => {
  let saved: string | null = null;
  const disk = { read: () => saved, write: (t: string) => { saved = t; } };
  const a = new LyricsStore({ disk, fetch: fake({ 'get-cached': () => ({ syncedLyrics: LRC }), search: () => [] }) });
  await a.load('Song', 'Artist');
  assert.ok(saved);
  const log: string[] = [];
  const b = new LyricsStore({ disk, fetch: fake({}, log) });
  await b.load('Song', 'Artist');
  assert.equal(b.lines.length, 2); assert.equal(log.length, 0);
});

test('disk cache: keeps at most 300 songs, newest last', async () => {
  let saved: string | null = null;
  const disk = { read: () => saved, write: (t: string) => { saved = t; } };
  const s = new LyricsStore({ disk, fetch: fake({ 'get-cached': () => ({ syncedLyrics: LRC }), search: () => [] }) });
  for (let i = 0; i < 305; i++) await s.load(`Song ${i}`, 'A');
  const keys = (JSON.parse(saved!) as { k: string }[]).map((x) => x.k);
  assert.equal(keys.length, 300); assert.equal(keys[299], 'song 304|a'); assert.equal(keys[0], 'song 5|a');
});

test('load(): a song change while a lookup is in flight never publishes the old lyrics', async () => {
  const bySong: FetchFn = async (url) => {
    const u = new URL(url); const name = u.searchParams.get('track_name') ?? u.searchParams.get('q');
    await sleep(name === 'Old' ? 25 : 1);
    const isCached = u.pathname.endsWith('get-cached');
    const body = name === 'Old' ? (isCached ? { syncedLyrics: '[00:01.00] old' } : []) : (isCached ? { syncedLyrics: '[00:01.00] new' } : []);
    return { ok: true, json: async () => body };
  };
  const store = new LyricsStore({ fetch: bySong });
  const seen: string[] = [];
  store.on('lines', (l: { s: string }[]) => l.forEach((x) => seen.push(x.s)));
  const first = store.load('Old', 'X');
  await sleep(2);
  const second = store.load('New', 'Y');
  await Promise.all([first, second]);
  assert.deepEqual(store.lines.map((l) => l.s), ['new']);
  assert.ok(!seen.includes('old'), 'the old song\'s lyrics were published after the song changed');
});

test('load(): the same song twice is a no-op (no second request, no flicker)', async () => {
  const log: string[] = [];
  const store = new LyricsStore({ fetch: fake({ 'get-cached': () => ({ syncedLyrics: LRC }), search: () => [] }, log) });
  await store.load('Song', 'Artist'); const n = log.length;
  await store.load('Song (Official Video)', 'Artist');   // cleans to the same key
  assert.equal(log.length, n);
});
