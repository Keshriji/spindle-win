import { BrowserWindow, screen } from 'electron';
import path from 'node:path';

/** The Settings window: 920 x 640, frameless and rounded like the macOS one (traffic-light dots, drawn by the page). */
export class SettingsWindow {
  private win: BrowserWindow | null = null;
  constructor(private onOpenChange: () => void) {}
  get webContentsId(): number | null { return this.win && !this.win.isDestroyed() ? this.win.webContents.id : null; }
  show(): void {
    if (this.win && !this.win.isDestroyed()) { if (this.win.isMinimized()) this.win.restore(); this.win.show(); this.win.focus(); return; }
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const w = new BrowserWindow({
      width: 920, height: 640, x: Math.round(d.x + (d.width - 920) / 2), y: Math.round(d.y + (d.height - 640) / 2),
      frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, hasShadow: true, show: false, backgroundColor: '#00000000',
      webPreferences: { preload: path.join(__dirname, '../preload/preload.js'), contextIsolation: true, sandbox: true },
    });
    this.win = w;
    w.loadFile(path.join(__dirname, '../../renderer/settings.html')).then(() => { w.show(); this.onOpenChange(); });
    w.on('closed', () => { this.win = null; });
  }
  close(): void { this.win?.close(); }
  minimize(): void { this.win?.minimize(); }
  send(channel: string, payload: unknown): void { if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, payload); }
}
