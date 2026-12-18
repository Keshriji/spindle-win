import { app, ipcMain, powerMonitor, globalShortcut, BrowserWindow } from 'electron';
import path from 'node:path';
import { SettingsStore } from '../core/settings';
import { BrowserBridge } from '../core/bridge';
import { LyricsStore } from '../core/lyrics';
import { fileStore } from './storage';
import { IslandWindow } from './island';
import { LockController } from './lock';
import { createTray } from './tray';
import { GlowWindow } from './glow';
import { loadArtwork } from './artwork';
import type { RGB } from '../core/okcolor';

/**
 * Spindle for Windows, main process. Wired: settings (%APPDATA%\Spindle), browser bridge, lyrics, the notch island, Beat Glow,
 * Lock screen mode on a global shortcut, tray, start-at-login. Not built yet: the Settings window, the Windows media session
 * and audio capture helpers (until then only browser playback is seen, and the beat uses the steady pulse), licensing,
 * updater, installer. See PORTING_STATUS.md.
 */
if (!app.requestSingleInstanceLock()) app.quit();

const COMMANDS = /^(playpause|next track|previous track|seek:\d+(\.\d+)?)$/;      // the only things a renderer may ask for

app.whenReady().then(async () => {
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

  const island = new IslandWindow();
  const glow = new GlowWindow();
  const stateFor = () => {
    const t = bridge.current();
    return {
      settings: settings.snapshot(), lyrics: lyrics.lines, tint, audioLevel: 0, audioAgeMs: 1e9, bands: new Array(8).fill(0),
      track: t && { title: t.title, artist: t.artist, artworkURL: t.artworkURL, position: t.position, duration: t.duration, isPlaying: t.isPlaying, polledAt: t.polledAt, source: t.source },
    };
  };
  const lock = new LockController({
    onOpenChange: (open) => { island.win.setOpacity(open ? 0 : 1); push(); },
    send: (w) => w.webContents.send('spindle:state', stateFor()),
  });
  const push = () => {
    const st = stateFor(), s = st.settings;
    island.win.webContents.send('spindle:state', st);
    lock.send('spindle:state', st);
    glow.setVisible(s.glowOn && !lock.isOpen);                 // the lock screen draws its own glow
    glow.send('spindle:glow', { settings: s, playing: st.track?.isPlaying === true, locked, glowOnlyWhilePlaying: s.glowOnlyWhilePlaying, tint, audioLevel: 0, audioAgeMs: 1e9 });
  };

  // Lock screen mode shortcut: only while "Show on the lock screen" is on, re-bound when either setting changes.
  const bind = () => lock.bind(settings.getWin('lockShortcut'), settings.get('lockLyricsOn'));
  bind();
  settings.on('winchange', bind);
  settings.on('change', (k) => { if (k === 'lockLyricsOn') bind(); push(); });

  // Renderer requests, validated: only our own windows, only whitelisted values.
  const ours = (id: number) => [island.win.webContents.id, lock.webContentsId].includes(id);
  ipcMain.on('spindle:fit', (e, w: number, h: number) => { if (e.sender.id === island.win.webContents.id && w > 0 && h > 0 && w < 2000 && h < 1200) island.fit(w, h); });
  ipcMain.on('spindle:command', (e, c: unknown) => { if (ours(e.sender.id) && typeof c === 'string' && COMMANDS.test(c)) bridge.send(c); });
  ipcMain.on('spindle:lockStage', (e, n: unknown) => { if (e.sender.id === lock.webContentsId && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 2) settings.set('lockStage', n as number); });
  ipcMain.on('spindle:closeLock', (e) => { if (e.sender.id === lock.webContentsId) lock.close(); });

  createTray(path.join(__dirname, '../../assets/tray.png'), settings, {
    expired: false, lockShortcut: settings.getWin('lockShortcut'), toggleLock: () => lock.toggle(),
    openSettings: () => { /* Settings window: not built yet */ }, openLicence: () => { /* licensing: not built yet */ }, quit: () => app.quit(),
  });

  powerMonitor.on('lock-screen', () => { locked = true; push(); });
  powerMonitor.on('unlock-screen', () => { locked = false; push(); });
  lyrics.on('lines', push);
  settings.on('change', push);
  setInterval(async () => {
    const t = bridge.current();
    if (t && `${t.title}|${t.artist}` !== loadedKey) { loadedKey = `${t.title}|${t.artist}`; void lyrics.load(t.title, t.artist, t.duration); }
    const url = t?.artworkURL ?? null;
    if (url !== artUrl) { artUrl = url; const a = url ? await loadArtwork(url) : null; if (a) tint = a.tint; }
    push();
  }, 250);
  app.on('will-quit', () => globalShortcut.unregisterAll());
  void BrowserWindow;
});

app.on('window-all-closed', () => { /* a listener stops the default quit: Spindle lives in the tray */ });
