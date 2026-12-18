/** Pure lyric helpers (no Node imports), shared by the main process and the renderer. */
/** One synced lyric line: `t` seconds from the start of the song. (LyricLine in Lyrics.swift) */
export interface LyricLine { t: number; s: string }

const WS = /^[\p{Zs}\t]+|[\p{Zs}\t]+$/gu; // Swift CharacterSet.whitespaces (spaces and tab, not newlines)
const trim = (s: string) => s.replace(WS, '');

/**
 * Strips the decoration streaming sites add and splits "Artist - Song" titles when the artist field is just a channel.
 * Identical rules and order to LyricsStore.clean(title:artist:) on macOS.
 */
export function clean(rawTitle: string, rawArtist: string): [string, string] {
  let t = rawTitle;
  for (const re of [/\(.*?\)/g, /\[.*?\]/g, /\b(official|lyric|lyrics|video|audio|hd|4k|remastered)\b.*$/gi, /\s+(ft\.?|feat\.?)\s.*$/gi]) {
    t = t.replace(re, '');
  }
  let a = rawArtist.replace(/\s*-\s*topic$|vevo$/gi, '');
  const i = t.indexOf(' - ');
  if (i >= 0 && (a === '' || a.includes('.'))) {
    const left = trim(t.slice(0, i));
    const right = trim(t.slice(i + 3));
    if (left !== '' && right !== '') { a = left; t = right; }
  }
  return [trim(t), trim(a)];
}

const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/; // Swift Double(String): no surrounding whitespace allowed

/**
 * Parses LRC text. Same behaviour as LyricsStore.parse: only the first `[mm:ss.xx]` stamp on a line counts, lines whose
 * bracket is not a time (`[ar:Artist]`) are skipped, and words are trimmed. A trailing CR (Windows line endings) is dropped.
 */
export function parseLrc(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const raw0 of text.split('\n')) {
    const raw = raw0.endsWith('\r') ? raw0.slice(0, -1) : raw0;
    if (!raw.startsWith('[')) continue;
    const close = raw.indexOf(']');
    if (close < 0) continue;
    const stamp = raw.slice(1, close).split(':').filter((p) => p.length > 0); // split(separator:) omits empty parts
    if (stamp.length !== 2 || !NUM.test(stamp[0]) || !NUM.test(stamp[1])) continue;
    out.push({ t: Number(stamp[0]) * 60 + Number(stamp[1]), s: trim(raw.slice(close + 1)) });
  }
  return out;
}

/** Index of the line being sung: the last line that has started (0.3 s early, like the macOS build), or null before the first. */
export function indexAt(lines: LyricLine[], position: number): number | null {
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].t <= position + 0.3) return i;
  return null;
}

