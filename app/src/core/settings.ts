import { EventEmitter } from 'node:events';
import { DEFAULTS, META, SETTING_NAMES, SettingsData } from './settings.generated';

export { SettingsData, DEFAULTS, META, SETTING_NAMES };

/** Where the settings live. Injected so the store is testable without a disk. */
export interface Persistence {
  read(): string | null;
  /** Must be atomic (write a temp file, then rename). */
  write(text: string): void;
}

/** On-disk format. `extra` keeps fields this build does not know (older/newer versions, other platforms). */
interface FileFormat {
  version: 1;
  settings: Partial<SettingsData>;
  /** Windows-only preferences that have no macOS counterpart (kept apart so macOS import/export stays exact). */
  windows?: Partial<WindowsSettings>;
  extra: Record<string, unknown>;
}

/** Things that only exist on Windows. `lockShortcut` is the global shortcut that toggles Lock screen mode (Electron accelerator syntax). */
export interface WindowsSettings { lockShortcut: string; settingsPane: string }   // settingsPane = macOS `s.settingsPane`: reopen where you left off
export const WINDOWS_DEFAULTS: WindowsSettings = { lockShortcut: 'Control+Alt+L', settingsPane: 'nowPlaying' };

export interface ImportReport {
  applied: string[];
  /** Keys with the macOS `s.` prefix that this build does not know. They are kept, not dropped. */
  kept: string[];
  /** Known keys whose value had the wrong type; the current value was left alone. */
  rejected: string[];
}

type Name = keyof SettingsData;

function coerce(type: 'Bool' | 'Double' | 'Int' | '[String]', v: unknown): unknown | undefined {
  switch (type) {
    case 'Bool':
      // macOS stores NSNumber; `as? Bool` accepts 0/1 as well as true/false.
      if (typeof v === 'boolean') return v;
      if (v === 0 || v === 1) return v === 1;
      return undefined;
    case 'Double':
      return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    case 'Int':
      // `as? Int` on NSNumber only succeeds for integral values.
      return typeof v === 'number' && Number.isInteger(v) ? v : undefined;
    case '[String]':
      return Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...v] : undefined;
  }
}

/**
 * The Windows counterpart of SettingsStore (Settings.swift). Same names, same defaults, same persisted keys on export.
 * Every change is saved immediately (like UserDefaults.set) and announced, so each window can apply it live.
 */
export class SettingsStore extends EventEmitter {
  private data: SettingsData = structuredClone(DEFAULTS);
  private extra: Record<string, unknown> = {};
  private win: WindowsSettings = { ...WINDOWS_DEFAULTS };

  constructor(private io: Persistence) {
    super();
    this.load();
  }

  // ---- reading / writing -------------------------------------------------------------------

  get<K extends Name>(k: K): SettingsData[K] {
    return this.data[k];
  }

  /** Sets one setting. Wrong-typed values are rejected (throws), identical values are ignored (no event, no write). */
  set<K extends Name>(k: K, v: SettingsData[K]): void {
    const meta = META[k];
    if (!meta) throw new Error(`Unknown setting: ${String(k)}`);
    const c = coerce(meta.type, v);
    if (c === undefined) throw new TypeError(`Setting ${String(k)} expects ${meta.type}, got ${JSON.stringify(v)}`);
    if (JSON.stringify(this.data[k]) === JSON.stringify(c)) return;
    this.data[k] = c as SettingsData[K];
    this.save();
    this.emit('change', k, c);
  }

  toggle(k: { [P in Name]: SettingsData[P] extends boolean ? P : never }[Name]): void {
    this.set(k, !this.data[k] as never);
  }

  snapshot(): SettingsData {
    return structuredClone(this.data);
  }

  getWin<K extends keyof WindowsSettings>(k: K): WindowsSettings[K] { return this.win[k]; }
  setWin<K extends keyof WindowsSettings>(k: K, v: WindowsSettings[K]): void {
    if (typeof v !== 'string' || v.trim() === '') throw new TypeError(`Windows setting ${String(k)} expects a non-empty string`);
    if (this.win[k] === v) return;
    this.win[k] = v; this.save(); this.emit('winchange', k, v);
  }

  // ---- helpers that exist on the Swift store ------------------------------------------------

  /** `railOn(key)` from Settings.swift: dashboard icons the user has not hidden. */
  railOn(key: string): boolean {
    return !this.data.railHidden.includes(key);
  }

  setRail(key: string, on: boolean): void {
    const hidden = this.data.railHidden.filter((x) => x !== key);
    if (!on) hidden.push(key);
    this.set('railHidden', hidden);
  }

  /** `temp(_:)`: the forecast is stored in Celsius; Fahrenheit is shown when asked for. */
  temp(celsius: number): number {
    return this.data.fahrenheit ? Math.round((celsius * 9) / 5 + 32) : celsius;
  }

  /** `resetGlow()`: restores exactly the Beat Glow values the Swift function restores (not glowOn/glowOnLock). */
  resetGlow(): void {
    const g: Partial<SettingsData> = {
      glowOnlyWhilePlaying: true, glowColorMode: 0, glowR: 1, glowG: 0.4, glowB: 0.3, glowStyle: 0, glowMotion: 0,
      glowIntensity: 1, glowThickness: 6, glowBlur: 12, glowBPM: 100,
    };
    for (const [k, v] of Object.entries(g)) this.set(k as Name, v as never);
  }

  // ---- persistence -------------------------------------------------------------------------

  private load(): void {
    let text: string | null = null;
    try { text = this.io.read(); } catch { text = null; }
    if (!text) return;
    let parsed: Partial<FileFormat>;
    try { parsed = JSON.parse(text); } catch { return; } // a corrupt file must never prevent launch: fall back to defaults
    const stored = parsed.settings ?? {};
    for (const name of SETTING_NAMES) {
      if (!(name in stored)) continue;
      const c = coerce(META[name].type, (stored as Record<string, unknown>)[name]);
      if (c !== undefined) (this.data as unknown as Record<string, unknown>)[name] = c;
    }
    // Fields we do not know: keep them. Known names with a bad type are also kept in `extra` so nothing is lost silently.
    for (const k of Object.keys(WINDOWS_DEFAULTS) as (keyof WindowsSettings)[]) {
      const w = parsed.windows?.[k];
      if (typeof w === 'string' && w.trim() !== '') this.win[k] = w;
    }
    this.extra = { ...(parsed.extra ?? {}) };
    for (const [k, v] of Object.entries(stored)) {
      if (!(k in META)) this.extra[k] = v;
    }
  }

  private save(): void {
    const out: FileFormat = { version: 1, settings: this.data, windows: this.win, extra: this.extra };
    this.io.write(JSON.stringify(out, null, 2));
  }

  // ---- macOS compatibility ------------------------------------------------------------------

  /**
   * Imports a macOS UserDefaults export (keys `s.<key>`), e.g. from
   *   defaults export <bundle-id> - | plutil -convert json -o settings-mac.json -
   * Applies the same legacy rules as SettingsStore.init(): the lock lock/unlock click switches fall back to the old single
   * `lockSoundsOn` switch when they were never saved on their own.
   */
  importMac(defaults: Record<string, unknown>): ImportReport {
    const report: ImportReport = { applied: [], kept: [], rejected: [] };
    const byKey = new Map<string, Name>();
    for (const n of SETTING_NAMES) {
      const key = META[n].key;
      if (key) byKey.set('s.' + key, n);
    }
    const effective: Record<string, unknown> = { ...defaults };
    for (const k of ['lockSoundLock', 'lockSoundUnlock']) {
      if (!(`s.${k}` in effective) && 's.lockSoundsOn' in effective) effective[`s.${k}`] = effective['s.lockSoundsOn'];
    }
    for (const [k, v] of Object.entries(effective)) {
      if (!k.startsWith('s.')) continue;
      const name = byKey.get(k);
      if (!name) {
        this.extra[k] = v;
        report.kept.push(k);
        continue;
      }
      const c = coerce(META[name].type, v);
      if (c === undefined) { report.rejected.push(k); continue; }
      this.set(name, c as never);
      report.applied.push(name);
    }
    if (report.kept.length) this.save();
    return report;
  }

  /** The inverse: a macOS-shaped dictionary (`s.<key>`) so a Windows user can move back to a Mac. launchAtLogin is OS state, not exported. */
  exportMac(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const n of SETTING_NAMES) {
      const key = META[n].key;
      if (key) out['s.' + key] = this.data[n];
    }
    for (const [k, v] of Object.entries(this.extra)) if (k.startsWith('s.')) out[k] = v;
    return out;
  }
}
