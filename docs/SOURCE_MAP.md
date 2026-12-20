# Source map (generated, first-pass classification)

Every Swift file of the canonical snapshot (`sindle-main 4/Sources`), its size, the Apple APIs it touches, and how it ports. The classification is automatic (from imports and API usage) and is a starting point, not a review.

| File | Lines | Apple APIs detected | Imports | Port as |
|---|---:|---|---|---|
| `SettingsUI.swift` | 1378 | Metal,NSPanel/Window,AVF | AVFoundation,AppKit,ApplicationServices,SwiftUI | platform |
| `LockMist.swift` | 934 | Metal,PrivFW,Network | AppKit,ImageIO,MetalKit,SwiftUI | platform |
| `IslandView.swift` | 926 | PrivFW,Spaces | AppKit,SwiftUI,UniformTypeIdentifiers | platform |
| `FluidAlbumGradient.swift` | 907 | Metal,NSPanel/Window,PrivFW,Network,Spaces | AppKit,CoreGraphics,MetalKit,SwiftUI | platform |
| `LockScreen.swift` | 905 | PrivFW | AppKit,Foundation,SwiftUI | platform |
| `LockEffects.swift` | 753 | PrivFW,Network,Spaces | AppKit,SwiftUI | platform |
| `Licensing.swift` | 685 | Keychain,IOKit,Network | AppKit,Foundation,IOKit,LocalAuthentication,Security,SwiftUI | platform |
| `WallpaperLibrary.swift` | 679 | NSPanel/Window,PrivFW,AVF,Spaces | AVFoundation,AppKit,CryptoKit,ImageIO,SwiftUI,UniformTypeIdentifiers | platform |
| `LockWeb.swift` | 606 | PrivFW | AppKit,SwiftUI | platform |
| `WordShaderSource.swift` | 587 | Metal | Foundation | renderer (GLSL) |
| `LockBloom.swift` | 544 | Metal,PrivFW,Network | AppKit,SwiftUI | platform |
| `NowPlaying.swift` | 527 | AppleScript,Carbon/Hotkey | AppKit,ApplicationServices,Foundation | platform |
| `FlyThrough2Metal.swift` | 507 | Metal,PrivFW | AppKit,MetalKit,SwiftUI,simd | platform |
| `LockLens.swift` | 462 | PrivFW | AppKit,SwiftUI | platform |
| `PixelCat.swift` | 444 | PrivFW | SwiftUI | platform |
| `Globe/GlobeMetal.swift` | 436 | Metal,PrivFW | AppKit,MetalKit,SwiftUI,simd | platform |
| `FlyThrough2Timeline.swift` | 408 | Metal | CoreGraphics,Foundation | renderer (GLSL) |
| `Chrome/ChromeGlyphField.swift` | 401 | - | AppKit,CoreText,simd | logic (TS) |
| `WordMetal.swift` | 387 | Metal,PrivFW | AppKit,MetalKit,SwiftUI | platform |
| `LockLyrics.swift` | 376 | NSPanel/Window,PrivFW,Network,Carbon/Hotkey,Spaces | AppKit,Combine,SwiftUI | platform |
| `LockWater.swift` | 374 | PrivFW | AppKit,SwiftUI | platform |
| `WallpaperLibraryView.swift` | 373 | PrivFW,Spaces | AppKit,SwiftUI,UniformTypeIdentifiers | platform |
| `Extras.swift` | 353 | NSPanel/Window,Network,Carbon/Hotkey,Spaces | AppKit,SwiftUI | platform |
| `AudioLevel.swift` | 340 | CoreAudio | Accelerate,AudioToolbox,CoreAudio,Foundation,SwiftUI | platform |
| `Chrome/ChromePreviewImage.swift` | 331 | Metal | AppKit | renderer (GLSL) |
| `Globe/GlobeTimeline.swift` | 286 | Metal,PrivFW | AppKit,Foundation,simd | platform |
| `Chrome/LyricsTimelineEngine.swift` | 285 | - | Foundation | logic (TS) |
| `WebMetal.swift` | 282 | Metal,PrivFW | AppKit,MetalKit,SwiftUI | platform |
| `Chrome/ChromeWordRenderer.swift` | 273 | Metal,PrivFW | AppKit,Metal,QuartzCore,simd | platform |
| `BrowserBridge.swift` | 271 | - | Combine,Foundation,Network | logic (TS) |
| `Chrome/ChromeLyricsView.swift` | 271 | Metal,PrivFW,Spaces | AppKit,Metal,QuartzCore,SwiftUI | platform |
| `Chrome/ChromeMaterialShader.swift` | 270 | Metal | Foundation,simd | renderer (GLSL) |
| `Spiral/OrbitalWordRenderer.swift` | 267 | Metal | AppKit,CoreText,Metal,QuartzCore,simd | renderer (GLSL) |
| `Well/KineticWordRenderer.swift` | 247 | Metal | AppKit,CoreText,Metal,QuartzCore,simd | renderer (GLSL) |
| `IslandGlass.swift` | 241 | Metal,PrivFW | AppKit,MetalKit,SwiftUI | platform |
| `SettingsPreviews.swift` | 239 | PrivFW | AppKit,SwiftUI | platform |
| `Polaris/LyricConstellationEngine.swift` | 231 | PrivFW | SwiftUI | platform |
| `Settings.swift` | 226 | Metal | AVFoundation,AppKit,ServiceManagement,SwiftUI | renderer (GLSL) |
| `Clipboard.swift` | 224 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `Well/KineticSingleWordLyricsView.swift` | 221 | Metal,PrivFW,Network,Spaces | AppKit,Metal,QuartzCore,SwiftUI | platform |
| `SpindleApp.swift` | 219 | NSPanel/Window,CoreAudio | AppKit,Combine,SwiftUI | platform |
| `Spiral/SpiralLyricsView.swift` | 214 | Metal,PrivFW,Spaces | AppKit,Metal,QuartzCore,SwiftUI | platform |
| `Status.swift` | 213 | IOKit | Foundation,IOKit | platform |
| `SystemControls.swift` | 207 | CoreAudio,PrivFW | AppKit,AudioToolbox,CoreAudio,CoreGraphics,Darwin,Foundation | platform |
| `LiquidGlass.swift` | 206 | - | SwiftUI | UI + logic (TS/WebGL) |
| `WordEffects.swift` | 200 | Metal,PrivFW | MetalKit,SwiftUI | platform |
| `Spiral/DepthBlurShader.swift` | 199 | Metal | Foundation,simd | renderer (GLSL) |
| `Constellation.swift` | 198 | PrivFW | SwiftUI | platform |
| `FlyThrough2View.swift` | 194 | Metal,PrivFW,Spaces | AppKit,SwiftUI | platform |
| `Chrome/WordTransitionAnimator.swift` | 191 | - | CoreGraphics,Foundation | logic (TS) |
| `Animations.swift` | 187 | - | SwiftUI | UI + logic (TS/WebGL) |
| `ToolPages.swift` | 185 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `GokuArt.swift` | 182 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `FlyThrough2Text.swift` | 180 | Metal | AppKit,CoreGraphics,Metal | renderer (GLSL) |
| `Weather.swift` | 165 | Network | CoreLocation,Foundation | logic (TS) |
| `LockBigWords.swift` | 161 | PrivFW | AppKit,SwiftUI | platform |
| `FaceLock.swift` | 152 | Vision,AVF | AVFoundation,LocalAuthentication,SwiftUI,Vision | platform |
| `WordBackdrop.swift` | 146 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `Lyrics.swift` | 145 | Network | Foundation | logic (TS) |
| `OrbitGlowSupport.swift` | 143 | - | AppKit,CoreGraphics,SwiftUI | UI + logic (TS/WebGL) |
| `Wallpapers.swift` | 141 | PrivFW,Spaces | AppKit,SwiftUI | platform |
| `Brand.swift` | 137 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `TrialNotice.swift` | 137 | NSPanel/Window,PrivFW,Spaces | AppKit,SwiftUI | platform |
| `Well/TypographyTransformEngine.swift` | 136 | PrivFW | CoreGraphics,Foundation | platform |
| `OrbitLyricsStageView.swift` | 128 | PrivFW,Network | SwiftUI | platform |
| `Globe/GlobeView.swift` | 126 | Metal,PrivFW | AppKit,SwiftUI,simd | platform |
| `Mirror.swift` | 125 | AVF | AVFoundation,QuartzCore,SwiftUI | platform |
| `MiniApps.swift` | 121 | - | Combine,Foundation,SwiftUI | UI + logic (TS/WebGL) |
| `KeySounds.swift` | 119 | Carbon/Hotkey | AppKit,Combine,CoreGraphics | platform |
| `Updater.swift` | 114 | NSPanel/Window,Network | AppKit,SwiftUI | platform window / web |
| `Well/LyricsTransitionCoordinator.swift` | 113 | - | CoreGraphics,Foundation | logic (TS) |
| `Well/ZoomBlurEffect.swift` | 111 | Metal | Foundation | renderer (GLSL) |
| `EllipticalOrbitEngine.swift` | 110 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `Chrome/ChromeReflectionAnimator.swift` | 110 | Metal | Foundation,simd | renderer (GLSL) |
| `Tideline/WaveWordPositionEngine.swift` | 107 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Globe/GlobeText.swift` | 107 | Metal | AppKit,Metal | renderer (GLSL) |
| `Spiral/OrbitalMotionAnimator.swift` | 106 | - | CoreGraphics,Foundation | logic (TS) |
| `Polaris/NodePulseRenderer.swift` | 102 | - | SwiftUI | UI + logic (TS/WebGL) |
| `WhatsNew.swift` | 98 | NSPanel/Window | AppKit,SwiftUI | platform window / web |
| `Calendar.swift` | 97 | - | AppKit,EventKit,SwiftUI | UI + logic (TS/WebGL) |
| `Tideline/TidelineLyricsView.swift` | 95 | PrivFW | SwiftUI | platform |
| `Well/WordScaleAnimator.swift` | 93 | - | Foundation | logic (TS) |
| `AdaptiveLyricsGlowEngine.swift` | 90 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `OrbitAnimationController.swift` | 90 | AVF | AVFoundation,Combine,SwiftUI | platform |
| `IslandPanel.swift` | 88 | NSPanel/Window,PrivFW,Spaces | AppKit,SwiftUI | platform |
| `LyricsClockView.swift` | 87 | - | SwiftUI | UI + logic (TS/WebGL) |
| `EdgeSlider.swift` | 86 | NSPanel/Window,Spaces | AppKit,SwiftUI | platform window / web |
| `Spiral/SpiralOrbitEngine.swift` | 86 | PrivFW | CoreGraphics,Foundation | platform |
| `DesktopWidget.swift` | 82 | NSPanel/Window | AppKit,SwiftUI | platform window / web |
| `Tideline/ArtworkExtraction.swift` | 81 | - | AppKit,CoreGraphics,Foundation | logic (TS) |
| `Polaris/ConstellationColorPalette.swift` | 80 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Chrome/LyricsLayoutEngine.swift` | 79 | PrivFW | CoreGraphics,Foundation | platform |
| `Welcome.swift` | 76 | NSPanel/Window | AppKit,SwiftUI | platform window / web |
| `OrbitLyricsTimelineEngine.swift` | 71 | - | Foundation | logic (TS) |
| `Spiral/DynamicTextScaler.swift` | 67 | - | CoreGraphics,Foundation | logic (TS) |
| `Spiral/WordPerspectiveEngine.swift` | 67 | - | CoreGraphics,Foundation | logic (TS) |
| `NotchShape.swift` | 66 | - | SwiftUI | UI + logic (TS/WebGL) |
| `OrbitGeometry.swift` | 64 | PrivFW | SwiftUI | platform |
| `Tideline/TidelineReferenceLyrics.swift` | 63 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `EllipticalLyricsView.swift` | 62 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Tideline/AdaptiveLyricsGlowRenderer.swift` | 62 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Spiral/LyricsDisplayFrame.swift` | 61 | PrivFW | SwiftUI | platform |
| `LyricsDisplayBorder.swift` | 60 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Tideline/LyricsWaveEngine.swift` | 57 | PrivFW | SwiftUI | platform |
| `Tideline/OKColor.swift` | 57 | - | CoreGraphics,Foundation | logic (TS) |
| `Tideline/TidelineStage.swift` | 56 | PrivFW,Network | AppKit,SwiftUI | platform |
| `OrbitGlowSettings.swift` | 54 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Well/LyricsWordModel.swift` | 54 | - | CoreGraphics,Foundation | logic (TS) |
| `Polaris/ConstellationNode.swift` | 53 | - | CoreGraphics | logic (TS) |
| `Polaris/PolarisStage.swift` | 53 | PrivFW,Network | AppKit,SwiftUI | platform |
| `Tideline/AdaptiveLyricsColorEngine.swift` | 48 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `Polaris/ActiveLyricRenderer.swift` | 48 | - | SwiftUI | UI + logic (TS/WebGL) |
| `OrbitWordRenderer.swift` | 45 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Polaris/ConstellationReferenceLyrics.swift` | 45 | - | AppKit,SwiftUI | UI + logic (TS/WebGL) |
| `GokuClips.swift` | 44 | PrivFW | ImageIO,SwiftUI | platform |
| `Tideline/AlbumColorTransitionAnimator.swift` | 42 | - | Foundation | logic (TS) |
| `Polaris/LyricConstellationView.swift` | 42 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Well/TypographyCameraController.swift` | 41 | - | Foundation | logic (TS) |
| `Tideline/AlbumArtworkColorAnalyzer.swift` | 39 | - | AppKit | logic (TS) |
| `Tideline/LyricsWaveColorPalette.swift` | 39 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Well/GhostWordTransition.swift` | 37 | - | CoreGraphics,Foundation | logic (TS) |
| `AlbumAmbientLightingView.swift` | 35 | - | SwiftUI | UI + logic (TS/WebGL) |
| `LockWebData.swift` | 32 | - | CoreGraphics | logic (TS) |
| `OrbitWordModel.swift` | 32 | - | CoreGraphics,Foundation | logic (TS) |
| `TextGlowCompositor.swift` | 32 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Well/WordPositionAnimator.swift` | 32 | - | CoreGraphics,Foundation | logic (TS) |
| `Tideline/AdaptiveWaveGlowRenderer.swift` | 29 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Tideline/LyricsWavePaletteGenerator.swift` | 28 | - | Foundation | logic (TS) |
| `LockTimeline.swift` | 27 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Power.swift` | 27 | IOKit | Foundation,IOKit | platform |
| `WordScaleEngine.swift` | 26 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Well/SecondaryWordRenderer.swift` | 26 | - | CoreGraphics,Foundation | logic (TS) |
| `Polaris/LyricConstellationAnimator.swift` | 25 | PrivFW | SwiftUI | platform |
| `Well/DirectionalMotionBlur.swift` | 24 | - | CoreGraphics,Foundation | logic (TS) |
| `Tideline/WaveLineRenderer.swift` | 22 | - | SwiftUI | UI + logic (TS/WebGL) |
| `WordRotationEngine.swift` | 21 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Tideline/SecondaryWaveRenderer.swift` | 20 | - | SwiftUI | UI + logic (TS/WebGL) |
| `OrbitReferenceLyrics.swift` | 17 | - | Foundation | logic (TS) |
| `WordOpacityEngine.swift` | 16 | - | SwiftUI | UI + logic (TS/WebGL) |
| `Tideline/ActiveLyricsRenderer.swift` | 16 | - | SwiftUI | UI + logic (TS/WebGL) |
