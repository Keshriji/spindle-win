import { app, ipcMain, powerMonitor, globalShortcut, BrowserWindow, shell, systemPreferences } from 'electron';
import path from 'node:path';
import { SettingsStore, SETTING_NAMES, META } from '../core/settings';
import { SettingsWindow } from './settingsWindow';
import { BrowserBridge } from '../core/bridge';
import { LyricsStore } from '../core/lyrics';
import { fileStore } from './storage';
import { IslandWindow } from './island';
import { LockController } from './lock';
import { createTray } from './tray';
import { GlowWindow } from './glow';
import { loadArtwork, fetchCover } from './artwork';
import { AudioCapture } from './audio';
import { MediaSession } from './media';
import { initLog } from './log';
import { startUpdater } from './updater';
import { chooseTrack } from '../core/media';
import type { RGB } from '../core/okcolor';

/**
 * Spindle for Windows, main process. Wired: settings (%APPDATA%\Spindle), browser bridge, lyrics, the notch island, Beat Glow,
 * Lock screen mode on a global shortcut, tray, start-at-login. Not built yet: the Settings window, the Windows media session
 * and audio capture helpers (until then only browser playback is seen, and the beat uses the steady pulse), licensing,
 * updater, installer. See PORTING_STATUS.md.
 */
if (!app.requestSingleInstanceLock()) app.quit();

/** Files PowerShell and Explorer must read from disk live beside the asar archive, not inside it. */
const unpacked = (p: string) => p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
const COMMANDS = /^(playpause|next track|previous track|seek:\d+(\.\d+)?)$/;      // the only things a renderer may ask for

/** SPINDLE_DEBUG=1 mirrors every window's console to stdout (development only). */
app.on('web-contents-created', (_e, wc) => {
  if (process.env.SPINDLE_DEBUG) wc.on('console-message', (_ev, _lvl, msg) => console.log('[page]', msg.slice(0, 300)));
});

app.whenReady().then(async () => {
  const log = initLog();
  const dir = app.getPath('userData');
  const settings = new SettingsStore(fileStore(path.join(dir, 'settings.json')));
  const lyrics = new LyricsStore({
    userAgent: `Spindle/${app.getVersion()}`,
    disk: (() => { const f = fileStore(path.join(dir, 'lyrics.json')); return { read: f.read, write: f.write }; })(),
  });
  const bridge = new BrowserBridge();
  await bridge.start();

  app.setLoginItemSettings({ openAtLogin: settings.get('launchAtLogin') });
  settings.on('change', (k, v) => { if (k === 'launchAtLogin') app.setLoginItemSettings({ openAtLogin: v as boolean }); });

  let tint: RGB = { r: 1, g: 1, b: 1 };
  let artUrl: string | null = null, loadedKey = '', locked = false;

  const audio = new AudioCapture();
  // Desktop players (Spotify, Apple Music, ...) come through the Windows media session; web players through the extension bridge.
  const media = new MediaSession(unpacked(path.join(app.getAppPath(), 'native', 'media.ps1')));
  media.start();
  media.on('track', () => push());
  startUpdater(log);
  const pick = () => chooseTrack(bridge.current(), media.current());
  const currentTrack = () => pick().track;
  const route = (cmd: string) => (pick().from === 'media' ? media.send(cmd) : bridge.send(cmd));
  const island = new IslandWindow();
  const glow = new GlowWindow();
  const PANES = ['nowPlaying', 'island', 'lockScreen', 'desktop', 'lyrics', 'sound', 'beatGlow', 'keys', 'headphones', 'wallpapers', 'faceUnlock', 'general'];
  const accent = () => { try { return '#' + systemPreferences.getAccentColor().slice(0, 6); } catch { return '#0a84ff'; } };   // Windows accent colour, like Color.accentColor
  const settingsWin = new SettingsWindow(() => push());
  const stateFor = () => {
    const t = currentTrack();
    return {
      windows: { lockShortcut: settings.getWin('lockShortcut'), shortcutOk: lock.shortcutOk }, accent: accent(), pane: settings.getWin('settingsPane'), settings: settings.snapshot(), lyrics: lyrics.lines, tint, audioLevel: audio.latest.level, audioAgeMs: audio.ageMs, bands: audio.latest.bands,
      track: t && { title: t.title, artist: t.artist, artworkURL: t.artworkURL, position: t.position, duration: t.duration, isPlaying: t.isPlaying, polledAt: t.polledAt, source: t.source },
    };
  };
  let islandShown = true;
  const lock = new LockController({
    onOpenChange: () => push(),
    send: (w) => w.webContents.send('spindle:state', stateFor()),
  });
  const push = () => {
    const st = stateFor(), s = st.settings;
    island.win.webContents.send('spindle:state', st);
    lock.send('spindle:state', st);
    settingsWin.send('spindle:state', st);
    const showIsland = s.islandOn && !lock.isOpen;
    if (showIsland !== islandShown) { islandShown = showIsland; if (showIsland) island.win.showInactive(); else island.win.hide(); }
    glow.setVisible(s.glowOn && !lock.isOpen);                 // the lock screen draws its own glow
    glow.send('spindle:glow', { settings: s, playing: st.track?.isPlaying === true, locked, glowOnlyWhilePlaying: s.glowOnlyWhilePlaying, tint, audioLevel: audio.latest.level, audioAgeMs: audio.ageMs });
  };

  // Lock screen mode shortcut: only while "Show on the lock screen" is on, re-bound when either setting changes.
  const bind = () => lock.bind(settings.getWin('lockShortcut'), settings.get('lockLyricsOn'));
  bind();
  settings.on('winchange', bind);
  settings.on('change', (k) => { if (k === 'lockLyricsOn') bind(); push(); });

  // Renderer requests, validated: only our own windows, only whitelisted values.
  const ours = (id: number) => [island.win.webContents.id, lock.webContentsId, settingsWin.webContentsId].includes(id);
  ipcMain.on('spindle:fit', (e, w: number, h: number) => { if (e.sender.id === island.win.webContents.id && w > 0 && h > 0 && w < 2000 && h < 1200) island.fit(w, h); });
  ipcMain.on('spindle:command', (e, c: unknown) => { if (ours(e.sender.id) && typeof c === 'string' && COMMANDS.test(c)) route(c); });
  ipcMain.on('spindle:lockStage', (e, n: unknown) => { if (e.sender.id === lock.webContentsId && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 2) settings.set('lockStage', n as number); });
  ipcMain.handle('spindle:cover', async (e, url: unknown) => (e.sender.id === lock.webContentsId && typeof url === 'string' ? fetchCover(url) : null));
  ipcMain.on('spindle:closeLock', (e) => { if (e.sender.id === lock.webContentsId) lock.close(); });

  // Settings window requests. Names and values are checked here again: the page is not trusted.
  const names = new Set<string>(SETTING_NAMES as string[]);
  ipcMain.on('spindle:set', (e, k: unknown, v: unknown) => {
    if (e.sender.id !== settingsWin.webContentsId || typeof k !== 'string' || !names.has(k)) return;
    try { settings.set(k as never, v as never); } catch { /* wrong type: ignored, the store keeps its value */ }
  });
  ipcMain.on('spindle:shortcut', (e, a: unknown) => {
    if (e.sender.id !== settingsWin.webContentsId || typeof a !== 'string' || !/^((Control|Alt|Shift)\+){1,3}([A-Z0-9]|F([1-9]|1[0-9]|2[0-4]))$/.test(a)) return;
    settings.setWin('lockShortcut', a);
  });
  ipcMain.on('spindle:pane', (e, id: unknown) => { if (e.sender.id === settingsWin.webContentsId && typeof id === 'string' && PANES.includes(id)) settings.setWin('settingsPane', id); });
  ipcMain.on('spindle:window', (e, a: unknown) => { if (e.sender.id !== settingsWin.webContentsId) return; if (a === 'close') settingsWin.close(); else if (a === 'minimize') settingsWin.minimize(); });
  ipcMain.on('spindle:link', (e, url: unknown) => { if (e.sender.id === settingsWin.webContentsId && typeof url === 'string' && /^ms-settings:privacy-(webcam|location)$/.test(url)) void shell.openExternal(url); });
  ipcMain.on('spindle:action', (e, id: unknown) => {
    if (e.sender.id !== settingsWin.webContentsId) return;
    if (id === 'glow.reset') settings.resetGlow();
    else if (id === 'lock.preview') lock.open(10_000);                                    // "Preview for 10 seconds"
    else if (id === 'extension.reveal') shell.showItemInFolder(unpacked(path.join(app.getAppPath(), 'extension', 'manifest.json')));
  });

  createTray(path.join(__dirname, '../../assets/tray.png'), settings, {
    expired: false, lockShortcut: settings.getWin('lockShortcut'), toggleLock: () => lock.toggle(),
    openSettings: () => settingsWin.show(), openLicence: () => { /* licensing: not built yet */ }, quit: () => app.quit(),
  });

  powerMonitor.on('lock-screen', () => { locked = true; push(); });
  powerMonitor.on('unlock-screen', () => { locked = false; push(); });
  lyrics.on('lines', push);
  settings.on('change', push);
  setInterval(async () => {
    const t = currentTrack();
    if (t && `${t.title}|${t.artist}` !== loadedKey) { loadedKey = `${t.title}|${t.artist}`; void lyrics.load(t.title, t.artist, t.duration); }
    const url = t?.artworkURL ?? null;
    if (url !== artUrl) { artUrl = url; const a = url ? await loadArtwork(url) : null; if (a) tint = a.tint; }   // data: URLs from the media session are read too
    audio.configure(settings.get('eqSensitivity'), t?.isPlaying === true);
    push();
  }, 250);
  app.on('will-quit', () => { globalShortcut.unregisterAll(); media.stop(); bridge.stop(); });
  void BrowserWindow;
});

app.on('window-all-closed', () => { /* a listener stops the default quit: Spindle lives in the tray */ });
