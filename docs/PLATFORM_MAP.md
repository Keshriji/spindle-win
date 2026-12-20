# macOS API to Windows replacement

| macOS API (where used) | Purpose | Windows replacement | State |
|---|---|---|---|
| `NSPanel` borderless, `.statusBar` level (IslandPanel) | Floating island | Electron frameless transparent `BrowserWindow`, `alwaysOnTop('screen-saver')` | written, not run |
| `NSEvent.mouseLocation` timer | Click-through except on the island | `screen.getCursorScreenPoint()` poll + `setIgnoreMouseEvents(forward)` | written, geometry tested |
| `NSStatusItem` menu (SpindleApp) | Menu-bar menu | Electron `Tray` + `Menu` with the same items | written, not run |
| `SMAppService` | Launch at login | `app.setLoginItemSettings` | written, not run |
| AppleScript to Spotify / Music (NowPlaying) | Track, position, controls | Windows media session (SMTC) via native helper | planned |
| Browser extension + HTTP bridge (BrowserBridge) | Web video/music | Same server on 127.0.0.1:38917, same extension | done, tested over HTTP |
| Core Audio process tap (AudioLevel) | Hear system audio | WASAPI loopback capture in the helper, mono samples to `AudioAnalyzer` | analysis done; capture planned |
| `vDSP` FFT + Hann | Spectrum | Radix-2 FFT in TS, 2x scale reproduced | done, needs calibration |
| `UserDefaults` (`s.<key>`) | Settings | JSON file in `%APPDATA%\Spindle`, atomic writes, macOS import/export | done, tested |
| Keychain (Licensing) | Licence secrets | Electron `safeStorage` (DPAPI) | planned |
| IOKit serial (Licensing device id) | Device identity | `MachineGuid` hash | planned; server must agree |
| `URLSession` (Lyrics, Weather, Licensing, Updater) | HTTP | `fetch` | lyrics done |
| Metal fragment shaders (14, compiled from source) | Visualisers | GLSL ES 3.0 / WebGL2 | planned |
| `WKWebView` (LockWeb, WebMetal) | Web content | Chromium (native in Electron) | planned |
| `CGEvent` taps (KeySounds, shortcuts) | Global keys | `globalShortcut` for shortcuts; low-level hook in helper for key sounds | planned |
| IOKit power / battery (Status) | Battery | `powerMonitor` + WMI | planned |
| DisplayServices brightness (SystemControls) | Brightness bar | DDC/CI / WMI | planned, display-dependent |
| CoreAudio volume (SystemControls) | Volume bar | `IAudioEndpointVolume` in helper | planned |
| NSWorkspace wallpaper (Wallpapers) | Set wallpaper | `IDesktopWallpaper` / `SystemParametersInfo` | planned |
| AVFoundation video (live wallpaper) | Video wallpaper | `<video>` in a desktop-level window | planned |
| EventKit (Calendar) | Calendar | undecided | needs decision |
| Vision + LocalAuthentication (FaceLock) | Face unlock | Windows Hello | needs decision |
| AVCaptureSession (Mirror) | Camera preview | `getUserMedia` | planned |
| SkyLight private window level (LockLyrics) | Draw on lock screen | not possible; full-screen lyrics mode | needs decision |
