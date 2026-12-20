import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHelperLine, toTrack, sourceName, chooseTrack, isBrowserName } from '../src/core/media';
import { newTrack } from '../src/core/track';

const line = (o: Record<string, unknown>) => JSON.stringify({ type: 'track', app: 'Spotify.exe', title: 'Song', artist: 'A', album: 'B', status: 4, position: 30, start: 0, end: 200, updated: 1_000_000, art: null, ...o });

test('sourceName maps Windows app ids to the names the island shows', () => {
  assert.equal(sourceName('Spotify.exe'), 'Spotify'); assert.equal(sourceName('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'), 'Spotify');
  assert.equal(sourceName('AppleInc.AppleMusicWin_nzyj5cx40ttqa!App'), 'Apple Music'); assert.equal(sourceName('chrome.exe'), 'Google Chrome');
  assert.equal(sourceName('msedge.exe'), 'Microsoft Edge'); assert.equal(sourceName('Brave.exe'), 'Brave'); assert.equal(sourceName('firefox.exe'), 'Firefox');
  assert.equal(sourceName('vlc.exe'), 'VLC'); assert.equal(sourceName('foobar2000.exe'), 'Foobar2000'); assert.equal(sourceName(''), 'Player');
});
test('parseHelperLine accepts track/none/error and rejects garbage, huge strings and non-image art', () => {
  assert.deepEqual(parseHelperLine('{"type":"none"}'), { type: 'none' });
  assert.equal(parseHelperLine('not json'), null); assert.equal(parseHelperLine('{"type":"track"}'), null); assert.equal(parseHelperLine('{"type":"x"}'), null);
  const t = parseHelperLine(line({ title: 'x'.repeat(1000), art: 'javascript:alert(1)' }))!; assert.equal(t.type, 'track');
  if (t.type === 'track') { assert.equal(t.title.length, 300); assert.equal(t.art, null); }
  const ok = parseHelperLine(line({ art: 'data:image/jpeg;base64,/9j/4AAQ=' }))!; if (ok.type === 'track') assert.equal(ok.art, 'data:image/jpeg;base64,/9j/4AAQ=');
  const bad = parseHelperLine(line({ position: 'NaN', end: null }))!; if (bad.type === 'track') { assert.equal(bad.position, 0); assert.equal(bad.end, 0); }
});
test('toTrack: Playing = status 4, duration from timeline, position clamped, polledAt = the platform timestamp', () => {
  const t = toTrack(parseHelperLine(line({}))!, 1_000_500)!;
  assert.deepEqual([t.title, t.artist, t.source, t.isPlaying, t.position, t.duration, t.polledAt], ['Song', 'A', 'Spotify', true, 30, 200, 1_000_000]);
  assert.equal(toTrack(parseHelperLine(line({ status: 5 }))!, 1_000_500)!.isPlaying, false);                         // Paused
  assert.equal(toTrack(parseHelperLine(line({ position: 999 }))!, 1_000_500)!.position, 200);                          // clamped to the end
  assert.equal(toTrack(parseHelperLine(line({ end: 0 }))!, 1_000_500)!.duration, 1);                                  // live streams: never below 1
  assert.equal(toTrack(parseHelperLine(line({ start: 10, position: 40, end: 210 }))!, 1_000_500)!.position, 30);       // offset timelines
  assert.equal(toTrack(parseHelperLine(line({ updated: 0 }))!, 777)!.polledAt, 777);                                   // no timestamp: use now
  assert.equal(toTrack(parseHelperLine(line({ title: '' }))!, 1), null); assert.equal(toTrack({ type: 'none' }, 1), null);
});
test('chooseTrack: playing web tab > playing desktop player > most recent paused; duplicate browser session ignored', () => {
  const web = newTrack({ title: 'W', source: 'Google Chrome', isPlaying: true, polledAt: 10 });
  const app = newTrack({ title: 'S', source: 'Spotify', isPlaying: true, polledAt: 20 });
  assert.equal(chooseTrack(web, app).from, 'bridge');
  assert.equal(chooseTrack(null, app).from, 'media');
  const pausedWeb = { ...web, isPlaying: false, polledAt: 50 }, pausedApp = { ...app, isPlaying: false, polledAt: 40 };
  assert.equal(chooseTrack(pausedWeb, pausedApp).from, 'bridge');
  assert.equal(chooseTrack({ ...pausedWeb, polledAt: 30 }, pausedApp).from, 'media');
  assert.equal(chooseTrack(web, app).track?.title, 'W');
  const mirror = newTrack({ title: 'W', source: 'Google Chrome', isPlaying: true });                                      // Chrome also tells Windows
  assert.equal(chooseTrack({ ...web, isPlaying: false }, mirror).from, 'bridge');                                        // not shown twice
  assert.deepEqual(chooseTrack(null, null), { track: null, from: null });
  assert.ok(isBrowserName('Brave') && !isBrowserName('Spotify'));
});

import { MediaSession } from '../src/main/media';
test('MediaSession: lines become the current track; silence for 3 s means none; bad lines are ignored; commands are whitelisted', () => {
  const m = new MediaSession('x.ps1');
  m.onLine('garbage', 1000); assert.equal(m.current(1000), null);
  m.onLine(line({ updated: 1000 }), 1000); assert.equal(m.current(1500)?.title, 'Song');
  assert.equal(m.current(4001), null);
  m.onLine('{"type":"error","message":"boom"}', 5000); assert.equal(m.lastError, 'boom');
  m.onLine('{"type":"none"}', 6000); assert.equal(m.current(6001), null);
  m.send('rm -rf /');   // no process, and not whitelisted: must be a harmless no-op
});
