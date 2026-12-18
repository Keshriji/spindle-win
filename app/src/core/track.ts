/** What is playing. Mirrors `struct Track` in NowPlaying.swift. `polledAt` is epoch milliseconds (Date on macOS). */
export interface Track {
  title: string;
  artist: string;
  artworkURL: string | null;
  position: number;   // seconds
  duration: number;   // seconds, never below 1 (like the Swift default)
  source: string;     // "Spotify", "Music", a browser name, or a Windows media-session app
  polledAt: number;   // when `position` was read, so lyrics can move smoothly between polls
  isPlaying: boolean; // a paused track is still reported, so the island can resume it
}

export const newTrack = (p: Partial<Track> = {}): Track => ({
  title: '', artist: '', artworkURL: null, position: 0, duration: 1, source: '', polledAt: Date.now(), isPlaying: false, ...p,
});
