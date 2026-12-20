# Architecture and technical decisions

Status: **proposal, partly implemented**. Nothing here has run on Windows yet.

## Source of truth
`sindle-main 4/Sources` (140 Swift files, about 27.6K lines). The zip also holds older snapshots (`Sources/`, `sindle-main 2`, loose root files);
chosen by file set and size, not git history. Confirm with the owner.

## Stack decision: Electron + TypeScript + WebGL2, native helper for OS APIs

| Option | Visuals (14 Metal shaders, blur, glow) | Transparent click-through island | Reuse of existing code/assets | Can be built and tested here | Verdict |
|---|---|---|---|---|---|
| **Electron + TS + WebGL2** | MSL fragment shaders translate to GLSL ES 3.0; GPU path | `transparent`, `setIgnoreMouseEvents(forward)`, always-on-top levels all supported | Browser extension and its HTTP protocol reused unchanged; algorithms ported 1:1 | Core logic yes (Node); windows no | **Chosen** |
| Tauri (Rust + WebView2) | Same WebGL2 | Transparent windows with WebView2 have more rough edges | Same | Rust toolchain not present | Viable; smaller footprint, more window-effect risk |
| WinUI 3 / WPF (.NET) | Rewrite every shader to HLSL + Win2D/ComputeSharp | Native | Almost none; all SwiftUI rewritten | No .NET SDK reachable | Highest effort, least reuse |
| Swift on Windows | No SwiftUI, AppKit or Metal exists | n/a | Only Foundation-only logic | No Swift toolchain | Rejected |

Costs accepted: higher memory than native (a Chromium process), and the need for a small native helper (below).
Direct code reuse of Swift is not possible with any web or .NET stack; "reuse" means algorithm-for-algorithm ports with the same constants, each with tests.

## Layout
```
shared/                settings.schema.json, settings.controls.json   (extracted from Swift; never hand-edited)
tools/                 extractors and doc generators (Python, read the Swift source)
app/src/core/          pure TypeScript, no Electron: settings, lyrics, bridge, analysis, okcolor, artwork, geometry
app/src/main/          Electron main: island window, tray, storage, wiring
app/src/preload/       the only API the renderer sees
app/test/              node:test suites for core
(planned) app/src/renderer/   island UI, Settings, lyric styles, Beat Glow (WebGL2)
(planned) native/             Windows helper: media session (SMTC), WASAPI loopback, global keys, volume
```

## Decisions that follow from the source
- **Settings**: 119 settings, same names, defaults, and `s.<key>` export keys as macOS (`openOnClickV2`, `mistCameraV2` keep their V2 names). Unknown fields are preserved. macOS import accepts `defaults export ... | plutil -convert json`.
- **Now playing**: macOS reads Spotify/Music with AppleScript and browsers via the loopback bridge. Windows: the bridge (done, protocol-identical) plus the Windows media session (planned, SMTC), which also covers Spotify and Apple Music for Windows.
- **Window**: fixed-size transparent frameless window, top-centre, pointer polled and click-through elsewhere, exactly the macOS model. Windows has no notch, so the notch width falls back to the macOS no-notch value (190) and the island is the existing "Floating oval" look.
- **Renderer**: 16 lyric styles and 4 glow styles are SwiftUI/Metal today. They are rebuilt as WebGL2/Canvas with the same timing and easing; shaders are translated, not redesigned.

## Differences that cannot be matched exactly (and the plan)
| macOS feature | Why | Windows plan |
|---|---|---|
| Lock-screen lyrics over the login window (private SkyLight window level) | Windows draws its lock screen on a secure desktop no app can draw on | Full-screen Lock screen mode toggled by a global shortcut (chosen by the owner); see docs/LOCK_SCREEN_MODE.md |
| Physical notch | No notch hardware on Windows | A software notch drawn at the top-centre edge of the screen, same shape and sizes as macOS (owner's choice); the optional Floating oval look remains a setting |
| SF Symbols (32 distinct names in use) | Apple licence forbids shipping them on Windows | Licensed substitute icon set (e.g. Fluent / Lucide); needs a design review against the originals |
| System brightness bar (private DisplayServices) | Private API | DDC/CI or WMI for supported displays; unsupported displays hide the bar |
| Face Unlock (Apple Vision) | Apple-only | Windows Hello (consent-based), different capability; **needs a product decision** |
| Calendar (EventKit) | Apple-only | Outlook/ICS or Microsoft Graph; **needs a decision** |
| Licence server accepts `platform: "mac"` and checks "is a Mac key" | Server-side | Server must accept `"windows"`. I cannot verify or change it. |

## Open calibration items (need a Mac or the owner)
1. **Beat analysis scale.** macOS used `vDSP_HANN_NORM` and `vDSP_fft_zrip`. The zrip 2x factor is reproduced; the window constant is a parameter (`DEFAULT_HANN_GAIN = 1`) because it could not be verified offline. Capture a fixed test signal's 8 band values on a Mac and set the gain so the Windows output matches.
2. **Artwork downscale.** macOS downsamples with CoreGraphics; Windows uses a canvas. Colour results can differ slightly on photographic covers. Compare on a set of covers.
3. **Typography.** The app uses SF (system) fonts. SF is not licensed for Windows; a metric-compatible substitute must be chosen and compared visually.
4. **Visual and animation parity** cannot be validated without side-by-side screenshots from both platforms.
