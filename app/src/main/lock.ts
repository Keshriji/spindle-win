import { BrowserWindow, screen, globalShortcut } from 'electron';
import path from 'node:path';

/**
 * Lock screen mode. macOS draws over the system lock screen; Windows cannot (its lock screen is a secure desktop), so this is
 * a full-screen Spindle mode that a global shortcut turns on and off. It does NOT lock the PC or ask for a password.
 */
export class LockController {
  private win: BrowserWindow | null = null;
  private autoClose: NodeJS.Timeout | null = null;
  shortcutOk = false;
  constructor(private hooks: { onOpenChange(open: boolean): void; send(win: BrowserWindow): void }) {}

  get isOpen(): boolean { return !!this.win && !this.win.isDestroyed(); }
  get webContentsId(): number | null { return this.isOpen ? this.win!.webContents.id : null; }

  open(autoCloseMs?: number): void {
    if (this.isOpen) return;
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds;      // the display you are looking at
    const w = new BrowserWindow({
      ...d, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, skipTaskbar: true, show: false,
      backgroundColor: '#00000000', alwaysOnTop: true,
      webPreferences: { preload: path.join(__dirname, '../preload/preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    this.win = w;
    w.setAlwaysOnTop(true, 'screen-saver', 2);                                           // above the island and Beat Glow
    w.setMenuBarVisibility(false);
    w.on('closed', () => { this.win = null; if (this.autoClose) clearTimeout(this.autoClose); this.hooks.onOpenChange(false); });
    w.loadFile(path.join(__dirname, '../../renderer/lock.html')).then(() => { w.show(); w.focus(); this.hooks.send(w); });
    if (process.env.SPINDLE_SHOT_DIR) setTimeout(() => { w.webContents.capturePage().then((i) => require('node:fs').writeFileSync(path.join(process.env.SPINDLE_SHOT_DIR!, 'lock-window.png'), i.toPNG())).catch(() => {}); }, 5000);   // development only
    this.hooks.onOpenChange(true);
    if (autoCloseMs) this.autoClose = setTimeout(() => this.close(), autoCloseMs);       // "Preview for 10 seconds"
  }
  close(): void { if (this.isOpen) this.win!.close(); }
  toggle(): void { this.isOpen ? this.close() : this.open(); }
  send(channel: string, payload: unknown): void { if (this.isOpen) this.win!.webContents.send(channel, payload); }

  /** (Re)registers the global shortcut. Returns false when another app already owns it. */
  bind(accelerator: string, enabled: boolean): boolean {
    globalShortcut.unregisterAll();
    this.shortcutOk = false;
    if (!enabled) return false;
    try { this.shortcutOk = globalShortcut.register(accelerator, () => this.toggle()); } catch { this.shortcutOk = false; }
    return this.shortcutOk;
  }
}
