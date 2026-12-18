import { Menu, Tray, nativeImage, MenuItemConstructorOptions } from 'electron';
import type { SettingsStore, SettingsData } from '../core/settings';

type BoolKey = { [K in keyof SettingsData]: SettingsData[K] extends boolean ? K : never }[keyof SettingsData];

/** The menu-bar menu of the macOS app (buildMenu in SpindleApp.swift), as a tray menu: same items, same order, same titles. */
export function buildMenu(s: SettingsStore, o: { expired: boolean; lockShortcut: string; toggleLock(): void; openSettings(): void; openLicence(): void; quit(): void }): Menu {
  const toggle = (label: string, k: BoolKey): MenuItemConstructorOptions => ({ label, type: 'checkbox', checked: s.get(k), click: () => s.toggle(k) });
  return Menu.buildFromTemplate([
    toggle('Dynamic island', 'islandOn'),
    { label: 'Island options', submenu: [
      toggle('Floating oval (instead of notch)', 'floatingIsland'),
      toggle('Open on click (instead of hover)', 'openOnClick'),
      toggle('Fade out when nothing is playing', 'hideWhenIdle'),
      toggle('Glass background', 'glassStyle'),
      toggle('Lock private tabs (Face Unlock)', 'faceLockOn'),
      toggle('Big island (calendar-sized layout)', 'bigIsland'),
      toggle('Turntable artwork', 'turntable'),
    ] },
    toggle('Pop-ups', 'toastsOn'),
    toggle('Keep screen awake while playing', 'screenKeeper'),
    toggle('Volume and brightness bars', 'edgeSlidersOn'),
    toggle('Desktop widget', 'widgetOn'),
    toggle('Lyrics on desktop', 'desktopLyricsOn'),
    toggle('Beat Glow', 'glowOn'),
    toggle('Lock screen lyrics', 'lockLyricsOn'),
    { label: `Lock screen mode\t${o.lockShortcut.replace('CommandOrControl', 'Ctrl').replace('Control', 'Ctrl')}`, enabled: s.get('lockLyricsOn'), click: o.toggleLock },
    { type: 'separator' },
    ...(o.expired ? [{ label: 'Enter licence code…', click: o.openLicence } as MenuItemConstructorOptions] : []),
    { label: 'Settings…', click: o.openSettings },
    { type: 'separator' },
    { label: 'Quit Spindle', click: o.quit },
  ]);
}

export function createTray(iconPath: string, s: SettingsStore, o: Parameters<typeof buildMenu>[1]): Tray {
  const tray = new Tray(nativeImage.createFromPath(iconPath));
  tray.setToolTip('Spindle');
  const refresh = () => tray.setContextMenu(buildMenu(s, o));
  refresh(); s.on('change', refresh); s.on('winchange', refresh);
  return tray;
}
