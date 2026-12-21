# Lock screen mode (Windows)

**What it is.** A full-screen Spindle view you turn on and off with a global shortcut (default **Ctrl+Alt+L**, same shortcut closes it; **Esc** also closes it). It shows
the macOS lock-screen layout: the clock, the cover or spinning record, the glass card (title, artist, progress, previous / play / next) and the scrolling lyrics,
with Beat Glow around the screen.

**What it is not.** It does not lock the PC, ask for a password, or replace the Windows lock screen. Windows draws its own lock screen on a secure desktop that no
application can draw on, so the macOS behaviour (Spindle appearing on the real lock screen) is impossible. This mode is the closest equivalent.

**Controls.** Click the cover, the record or the title to move record, cover, lyrics, record (the stage is saved as `lockStage`, like macOS). Click the progress bar to seek,
the buttons to control playback. Playback control and seeking work for browser playback (extension) and, through the Windows media session helper, for desktop players that allow them (that helper is written but unverified on Windows).

**Settings it honours** (same names and defaults as macOS): lockLyricsOn (enables the shortcut), lockStage, lockClockOn, lockRecordOn, lockRecordSize, lockDim, lockTitleOn,
lockNextLineOn, lockControlsOn, lockGlass (Liquid / Frosted / Dark), lyricColorMode, lyricR/G/B, lyricOffset, lyricBgStyle (Direct, White, Black), glowOn + glowOnLock.
The shortcut is a Windows-only setting (`windows.lockShortcut`); change it in Settings, Lock Screen, Shortcut (click it, then press the new keys; Esc cancels). If another app already owns the combination the row says so.

**Lyric styles built:** Constellation (default, full screen), Big Words, Focus, Terminal (see PORTING_STATUS.md). With a full-screen style the big cover and the lines step aside and the album picture sits in the card's slot, as on macOS.
**Not built yet (falls back to the scrolling lines, never faked):** the other 12 styles and the Fluid backdrop,
the glass-digit clock shader (plain light digits), the Liquid-glass lens bend, Lock Beat Glow's own variant (the normal Beat Glow is used).
