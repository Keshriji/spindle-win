/**
 * Port of the analysis half of AudioLevel.swift: 1024-sample Hann-windowed FFT, 8 bands, bass-over-average beat detector.
 * Capture is separate (WASAPI loopback in the native helper) and feeds mono float samples to `push`.
 */
export const FFT_SIZE = 1024;
export const BAND_EDGES = [1, 3, 6, 12, 24, 48, 96, 160, 256];

/**
 * CALIBRATION POINT. macOS used vDSP_hann_window(.., vDSP_HANN_NORM) and vDSP_fft_zrip (output = 2x the true DFT).
 * The 2x is reproduced below. Apple does not document HANN_NORM's constant in a form I could verify offline, so it is an
 * explicit parameter (1 = plain 0.5(1-cos) window). The `/300` scale in `spectrum` was tuned on macOS: capture a reference
 * signal there and set this so bands match (see docs/ARCHITECTURE.md "Open calibration items").
 */
export const DEFAULT_HANN_GAIN = 1;

const HANN = (gain: number) => { const w = new Float64Array(FFT_SIZE); for (let n = 0; n < FFT_SIZE; n++) w[n] = gain * 0.5 * (1 - Math.cos((2 * Math.PI * n) / FFT_SIZE)); return w; };

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
      const a = i + k, b = i + k + len / 2;
      const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}

/** 8 band levels (0..1, low to high) from the last 1024 samples. Same bin edges and `sqrt(avg/300)` curve as macOS. */
export function spectrum(samples: ArrayLike<number>, hannGain = DEFAULT_HANN_GAIN): number[] {
  if (samples.length < FFT_SIZE) return [];
  const w = HANN(hannGain);
  const re = new Float64Array(FFT_SIZE), im = new Float64Array(FFT_SIZE);
  const off = samples.length - FFT_SIZE;
  for (let i = 0; i < FFT_SIZE; i++) re[i] = samples[off + i] * w[i];
  fft(re, im);
  const mags = new Float64Array(FFT_SIZE / 2);
  for (let k = 0; k < FFT_SIZE / 2; k++) mags[k] = 2 * Math.hypot(re[k], im[k]); // vDSP zrip scales by 2
  return Array.from({ length: 8 }, (_, b) => {
    let s = 0; const lo = BAND_EDGES[b], hi = BAND_EDGES[b + 1];
    for (let k = lo; k < hi; k++) s += mags[k];
    return Math.min(1, Math.sqrt(s / (hi - lo) / 300));
  });
}

export interface AnalysisFrame { bands: number[]; level: number; heardSilence: boolean; lastSample: number }

/** The stateful half: ring buffer, 20 Hz cadence, band smoothing, beat envelope. */
export class AudioAnalyzer {
  bands = new Array<number>(8).fill(0);
  /** 0..1 beat envelope: jumps to 1 on a beat, fades over about half a second. */
  level = 0;
  /** True when music is playing but only silence is heard for >8 s (wrong output device, muted app). */
  needsAttention = false;
  lastSample = 0;
  eqSensitivity = 1;
  hasMusic = false;

  private ring: number[] = [];
  private lastPublish = -Infinity;
  private silentSince: number | null = null;
  private energy: number[] = [];
  private lastBeat = -Infinity;

  constructor(private opts: { hannGain?: number } = {}) {}

  /** Feed mono samples (left channel, like macOS) with the current time in ms. Returns a frame when one was published. */
  push(samples: ArrayLike<number>, nowMs: number): AnalysisFrame | null {
    let peak = 0;
    for (let i = 0; i < samples.length; i++) { this.ring.push(samples[i]); peak = Math.max(peak, Math.abs(samples[i])); }
    if (this.ring.length > 4096) this.ring.splice(0, this.ring.length - 2048);
    if (peak > 0.0001) this.silentSince = null; else if (this.silentSince === null) this.silentSince = nowMs;
    if (nowMs - this.lastPublish < 50 || this.ring.length < FFT_SIZE) return null;
    this.lastPublish = nowMs;
    return this.publish(spectrum(this.ring.slice(-FFT_SIZE), this.opts.hannGain), nowMs);
  }

  private publish(band: number[], now: number): AnalysisFrame {
    const silentFor = this.silentSince === null ? 0 : (now - this.silentSince) / 1000;
    if (silentFor < 1) this.lastSample = now;
    if (silentFor > 8 && this.hasMusic) this.needsAttention = true; else if (this.silentSince === null) this.needsAttention = false;
    this.bands = this.bands.map((old, b) => { const v = Math.min(1, band[b] * this.eqSensitivity); return v > old ? v : old * 0.82 + v * 0.18; });
    // Beat: the bass rising above its own recent average puts the glow on the kick drum.
    const low = band[0];
    this.energy.push(low); if (this.energy.length > 43) this.energy.shift(); // about 2 s of history
    const avg = this.energy.reduce((x, y) => x + y, 0) / this.energy.length;
    if (low > Math.max(avg * 1.4, 0.15) && now - this.lastBeat > 220) { this.lastBeat = now; this.level = 1; } else this.level *= 0.82;
    return { bands: [...this.bands], level: this.level, heardSilence: this.needsAttention, lastSample: this.lastSample };
  }
}
