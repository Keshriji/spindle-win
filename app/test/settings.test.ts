import test from 'node:test';
import assert from 'node:assert/strict';
import { SettingsStore, DEFAULTS, SETTING_NAMES, META, Persistence } from '../src/core/settings';

function mem(initial: string | null = null): Persistence & { text: string | null; writes: number } {
  const m = { text: initial, writes: 0, read() { return this.text; }, write(t: string) { this.text = t; this.writes++; } };
  return m;
}

test('there is one setting for every @Published property in SettingsStore.swift (119)', () => {
  assert.equal(SETTING_NAMES.length, 119);
});

test('defaults match Settings.swift init() (spot checks read from the Swift source)', () => {
  const d = DEFAULTS;
  assert.equal(d.islandOn, true); assert.equal(d.desktopLyricsOn, false); assert.equal(d.glowOn, true);
  assert.equal(d.lyricStyle, 0); assert.equal(d.lyricBgStyle, 1); assert.equal(d.fluidBlur, 0.2);
  assert.equal(d.lyricOffset, 0.35); assert.equal(d.lyricScatter, 0.3); assert.equal(d.lyricColorMode, 1);
  assert.equal(d.glowThickness, 6); assert.equal(d.glowBlur, 12); assert.equal(d.glowBPM, 100);
  assert.equal(d.glowR, 1); assert.equal(d.glowG, 0.4); assert.equal(d.glowB, 0.3);
  assert.equal(d.lockStage, 2); assert.equal(d.lockDim, 0.6); assert.equal(d.lockRecordSize, 160);
  assert.equal(d.mistWeight, 0.59); assert.equal(d.mistCamera, 0.5); assert.equal(d.lensFog, 0.7);
  assert.equal(d.flyWeight, 0.58); assert.equal(d.globeSize, 0.44); assert.equal(d.wellBlur, 1);
  assert.equal(d.eqBars, 5); assert.equal(d.glassTint, 0.3); assert.equal(d.keySoundVolume, 0.5);
  assert.equal(d.trialNoticeSeconds, 5); assert.equal(d.showMenuIcon, true); assert.equal(d.fahrenheit, false);
  assert.deepEqual(d.railHidden, []);
});

test('macOS persisted keys: the V2 migrations keep their names', () => {
  assert.equal(META.openOnClick.key, 'openOnClickV2');
  assert.equal(META.mistCamera.key, 'mistCameraV2');
  assert.equal(META.launchAtLogin.key, null);
});

test('set() persists immediately, emits once, ignores no-ops and rejects wrong types', () => {
  const io = mem(); const s = new SettingsStore(io);
  const seen: unknown[] = [];
  s.on('change', (k, v) => seen.push([k, v]));
  s.set('glowIntensity', 1.4); s.set('glowIntensity', 1.4);
  assert.deepEqual(seen, [['glowIntensity', 1.4]]);
  assert.equal(io.writes, 1);
  assert.throws(() => s.set('glowOn', 'yes' as never), TypeError);
  assert.throws(() => s.set('lyricStyle', 1.5), TypeError);          // Int must be integral, like `as? Int`
  assert.throws(() => s.set('glowIntensity', NaN), TypeError);
});

test('settings survive a restart (new store over the same file)', () => {
  const io = mem(); const a = new SettingsStore(io);
  a.set('lyricStyle', 13); a.set('glowColorMode', 1); a.setRail('weather', false);
  const b = new SettingsStore(io);
  assert.equal(b.get('lyricStyle'), 13); assert.equal(b.get('glowColorMode'), 1);
  assert.equal(b.railOn('weather'), false); assert.equal(b.railOn('notes'), true);
});

test('a corrupt or wrong-typed file falls back to defaults field by field and never throws', () => {
  assert.equal(new SettingsStore(mem('{not json')).get('glowBPM'), 100);
  const s = new SettingsStore(mem(JSON.stringify({ version: 1, settings: { glowBPM: 'fast', lyricStyle: 4 }, extra: {} })));
  assert.equal(s.get('glowBPM'), 100); assert.equal(s.get('lyricStyle'), 4);
});

test('unknown / future fields are preserved across load and save (never silently discarded)', () => {
  const io = mem(JSON.stringify({ version: 1, settings: { lyricStyle: 2, brandNew: 42 }, extra: { 's.futureFlag': true } }));
  const s = new SettingsStore(io);
  s.set('glowOn', false);
  const disk = JSON.parse(io.text!);
  assert.equal(disk.extra.brandNew, 42); assert.equal(disk.extra['s.futureFlag'], true);
  assert.equal(disk.settings.lyricStyle, 2);
});

test('toggle() flips booleans', () => {
  const s = new SettingsStore(mem()); s.toggle('glowOn'); assert.equal(s.get('glowOn'), false);
});

test('resetGlow() restores exactly what Settings.swift resetGlow() restores', () => {
  const s = new SettingsStore(mem());
  s.set('glowStyle', 3); s.set('glowBPM', 150); s.set('glowOn', false); s.set('glowOnLock', false); s.set('glowThickness', 20);
  s.resetGlow();
  assert.equal(s.get('glowStyle'), 0); assert.equal(s.get('glowBPM'), 100); assert.equal(s.get('glowThickness'), 6);
  assert.equal(s.get('glowOn'), false, 'resetGlow does not touch glowOn');
  assert.equal(s.get('glowOnLock'), false, 'resetGlow does not touch glowOnLock');
});

test('temp() converts like the Swift version (round to nearest)', () => {
  const s = new SettingsStore(mem());
  assert.equal(s.temp(21), 21);
  s.set('fahrenheit', true);
  assert.equal(s.temp(0), 32); assert.equal(s.temp(21), 70); assert.equal(s.temp(-5), 23); assert.equal(s.temp(36.6), 98);
});

test('importMac maps s.<key> (incl. V2 names), keeps unknown keys, rejects bad types', () => {
  const io = mem(); const s = new SettingsStore(io);
  const r = s.importMac({ 's.openOnClickV2': true, 's.mistCameraV2': 0.8, 's.lyricStyle': 9, 's.glowBPM': 'x', 's.someFutureThing': 7, 'other': 1 });
  assert.equal(s.get('openOnClick'), true); assert.equal(s.get('mistCamera'), 0.8); assert.equal(s.get('lyricStyle'), 9);
  assert.deepEqual(r.rejected, ['s.glowBPM']); assert.deepEqual(r.kept, ['s.someFutureThing']);
  assert.equal(s.get('glowBPM'), 100);
  assert.equal(JSON.parse(io.text!).extra['s.someFutureThing'], 7);
});

test('importMac applies the legacy lockSoundsOn fallback like Settings.swift init()', () => {
  const s = new SettingsStore(mem());
  s.importMac({ 's.lockSoundsOn': false });
  assert.equal(s.get('lockSoundLock'), false); assert.equal(s.get('lockSoundUnlock'), false);
  const t = new SettingsStore(mem());
  t.importMac({ 's.lockSoundsOn': false, 's.lockSoundLock': true });
  assert.equal(t.get('lockSoundLock'), true); assert.equal(t.get('lockSoundUnlock'), false);
});

test('importMac accepts NSNumber-style 0/1 for booleans but not for Int/Double mismatches', () => {
  const s = new SettingsStore(mem());
  s.importMac({ 's.glowOn': 0, 's.lyricStyle': 2.5 });
  assert.equal(s.get('glowOn'), false); assert.equal(s.get('lyricStyle'), 0);
});

test('exportMac -> importMac round-trips every persisted setting', () => {
  const a = new SettingsStore(mem());
  a.set('lyricStyle', 15); a.set('mistWeight', 0.62); a.set('railHidden', ['clock', 'notes']); a.set('openOnClick', true);
  const dump = a.exportMac();
  assert.equal(dump['s.openOnClickV2'], true); assert.equal(dump['s.lyricStyle'], 15);
  assert.ok(!('s.launchAtLogin' in dump));
  const b = new SettingsStore(mem()); b.importMac(dump);
  const snap = a.snapshot(); delete (snap as Partial<typeof snap>).launchAtLogin;
  const got = b.snapshot(); delete (got as Partial<typeof got>).launchAtLogin;
  assert.deepEqual(got, snap);
});

test('Windows-only lock shortcut: default Ctrl+Alt+L, persists, validated, and is NOT part of the macOS export', () => {
  const io = mem(); const s = new SettingsStore(io);
  assert.equal(s.getWin('lockShortcut'), 'Control+Alt+L');
  const seen: unknown[] = []; s.on('winchange', (k, v) => seen.push([k, v]));
  s.setWin('lockShortcut', 'Control+Shift+K'); s.setWin('lockShortcut', 'Control+Shift+K');
  assert.deepEqual(seen, [['lockShortcut', 'Control+Shift+K']]);
  assert.equal(new SettingsStore(io).getWin('lockShortcut'), 'Control+Shift+K');
  assert.throws(() => s.setWin('lockShortcut', '  '), TypeError);
  assert.ok(!JSON.stringify(s.exportMac()).includes('lockShortcut'));
  assert.equal(new SettingsStore(mem('{"version":1,"settings":{},"windows":{"lockShortcut":7}}')).getWin('lockShortcut'), 'Control+Alt+L');
});
