import { app } from 'electron';
import { autoUpdater } from 'electron-updater';

/**
 * Automatic updates. Reads the public `latest-build` release of github.com/Keshriji/spindle-win
 * (latest.yml + Spindle-Setup-x.y.z.exe attached to it by the release workflow). Downloads in the background and
 * installs when Spindle quits. Only runs in the packaged app.
 */
export function startUpdater(log: (m: string) => void): void {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.setFeedURL({ provider: 'generic', url: 'https://github.com/Keshriji/spindle-win/releases/download/latest-build/' });
  autoUpdater.on('error', (e) => log(`update check failed: ${e?.message ?? e}`));
  autoUpdater.on('update-available', (i) => log(`update ${i.version} found, downloading`));
  autoUpdater.on('update-downloaded', (i) => log(`update ${i.version} ready, installs when Spindle quits`));
  const check = () => { autoUpdater.checkForUpdates().catch((e) => log(`update check failed: ${e?.message ?? e}`)); };
  setTimeout(check, 15_000);
  setInterval(check, 6 * 3600_000).unref();
}
