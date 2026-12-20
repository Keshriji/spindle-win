import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import readline from 'node:readline';
import { parseHelperLine, toTrack } from '../core/media';
import type { Track } from '../core/track';

/** Runs native/media.ps1 and exposes the system's current media session. Restarts the helper if it dies. */
export class MediaSession extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private track: Track | null = null; private seenAt = 0; private stopped = false; private restarts = 0;
  lastError = '';
  constructor(private script: string, private spawnFn: typeof spawn = spawn) { super(); }

  start(): void {
    if (process.platform !== 'win32' && this.spawnFn === spawn) return;     // the Windows media API only exists on Windows
    this.stopped = false;
    const p = this.spawnFn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', this.script], { windowsHide: true });
    this.proc = p;
    readline.createInterface({ input: p.stdout }).on('line', (l) => this.onLine(l));
    p.stderr.on('data', (d) => { this.lastError = String(d).slice(0, 300); });
    p.on('exit', () => { this.proc = null; this.track = null; if (!this.stopped && this.restarts++ < 5) setTimeout(() => this.start(), 2000); });
  }
  stop(): void { this.stopped = true; this.proc?.kill(); this.proc = null; }

  onLine(raw: string, now = Date.now()): void {
    const l = parseHelperLine(raw);
    if (!l) return;
    if (l.type === 'error') { this.lastError = l.message; return; }
    this.seenAt = now; this.track = toTrack(l, now); this.restarts = 0; this.emit('track');
  }
  /** The current session's track; none if the helper has been silent for 3 s. */
  current(now = Date.now()): Track | null { return this.track && now - this.seenAt < 3000 ? this.track : null; }
  send(cmd: string): void { if (this.proc?.stdin.writable && /^(playpause|next track|previous track|seek:\d+(\.\d+)?)$/.test(cmd)) this.proc.stdin.write(cmd + '\n'); }
}
