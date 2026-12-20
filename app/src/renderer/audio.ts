import { AudioAnalyzer } from '../core/analysis';

/**
 * System audio -> beat. A hidden page asks Windows for the loopback of everything the PC plays (no permission prompt,
 * nothing recorded or sent), runs the same analyser as macOS (AudioLevel.swift) on the left channel, and sends 8 band levels
 * and the beat level to the main process about 20 times a second.
 * Chromium resamples to 48 kHz here, so the band edges mean the same thing whatever the sound card runs at.
 */
interface AudioApi { frame(bands: number[], level: number, attention: boolean): void; onConfig(cb: (c: { sensitivity: number; hasMusic: boolean }) => void): void; status(s: string): void }
const api = (window as unknown as { spindleAudio: AudioApi }).spindleAudio;
const analyzer = new AudioAnalyzer();
api.onConfig((c) => { analyzer.eqSensitivity = c.sensitivity; analyzer.hasMusic = c.hasMusic; });

/** Attach the analyser to any Web Audio node (the loopback stream in the app, an oscillator in the tests). */
export function attach(ctx: AudioContext, node: AudioNode): ScriptProcessorNode {
  const proc = ctx.createScriptProcessor(2048, 1, 1);          // left channel only, like the macOS tap
  proc.onaudioprocess = (e) => {
    const f = analyzer.push(e.inputBuffer.getChannelData(0), performance.now());
    if (f) api.frame(f.bands, f.level, f.heardSilence);
  };
  const mute = ctx.createGain(); mute.gain.value = 0;           // keep the graph pulling without playing anything back
  node.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
  return proc;
}

async function start(): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });   // the main process answers with audio: 'loopback'
    stream.getVideoTracks().forEach((t) => t.stop());                                            // only the sound is wanted
    if (stream.getAudioTracks().length === 0) { api.status('no-audio-track'); return; }
    const ctx = new AudioContext({ sampleRate: 48000 });
    await ctx.resume();
    attach(ctx, ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())));
    api.status('listening');
  } catch (err) { api.status('failed: ' + (err as Error).message); }
}
if (!new URLSearchParams(location.search).has('manual')) void start();
(window as unknown as { __attach: typeof attach }).__attach = attach;
