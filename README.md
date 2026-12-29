# SimpleShow

## Acknowledgments

This fork and subsequent modifications were built to support programs at the Adventurers' Club of Los Angeles. Big thanks for whoever made FreeShow for doing all the programming to make this software possible. Hopefully this version is useful to more than just the Club.

SimpleShow exists because FreeShow already solved the hard parts of live presentation, and the people behind it shared that work openly under the GPL. Everything here builds on their programming.

## What this is

SimpleShow is a stripped-down version of [FreeShow](https://github.com/ChurchApps/FreeShow), forked from FreeShow and maintained by Rich Mayfield. The goal is simple: remove everything that isn't just clean display.

That means no lyrics, no Bible or scripture tools, no chord charts or song arrangements, no CCLI tracking, and no church or service connections (such as Planning Center, ChurchApps/B1, OnStage, or AmazingLife). It also strips out slide templates, overlays, live layer toggles, NDI/camera/screen inputs, audio input and routing, metadata panels, and the bottom drawer.

What remains is focused on presenting media cleanly:
- **Slides and media:** Drag images or local videos straight into a show to create full-slide media items (fitted on a black background and labeled by filename), add YouTube and Vimeo clips as regular slides, and drag slides to reorder them.
- **Video playback:** Set video in and out points with live preview scrubbing (by dragging handles, scrolling, or typing timestamps) and control playback volume directly under the preview, with audio sent straight to the default output.
- **Stage and room controls:** Output cleanly to a main screen and a stage display, with the current clock, a single show timer, and a quick message box to display messages on the stage screen or main output kept at the bottom of the right panel.

Based on [FreeShow](https://github.com/ChurchApps/FreeShow) by ChurchApps, licensed under GPL-3.0. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md) for attribution and modifications.

## Why this is

SimpleShow is for people who want to put images and videos on a screen cleanly and give presenters a stage display so the people on stage can see what is up next, check the time, and read cues—without having to fight PowerPoint.

PowerPoint is built for authoring static slide decks, not running a live room. Handling mixed photos and videos, cueing video clips cleanly, keeping a reliable stage view, and making quick adjustments during a live program gets awkward and error-prone fast. On the other end, full church presentation suites like FreeShow already solve live output and stage displays well, but they bury that core under worship workflows, song databases, scripture tools, external service integrations, and multi-layer controls that most talks, club programs, lectures, and events never need.

SimpleShow bridges that gap: the live display and stage-screen strengths of FreeShow, pared back to a very simple tool for volunteers—just drop a bunch of images in and start displaying them on the screen right away, without training or extra setup.

## How

This fork and its changes were accomplished entirely with AI tools. Starting from the upstream FreeShow codebase, AI coding agents were used across a series of focused passes to strip out non-display features, simplify the interface, and add the streamlined media and operator controls. Each pass and the specific changes made are documented in [NOTICE.md](NOTICE.md).

## Documentation

User, stage display, API, and build guides live in [docs/README.md](docs/README.md).

## Source, data, and privacy

Source is at https://github.com/noctividus/SimpleShow. When distributing binaries, provide recipients the corresponding source for that build under GPL-3.0, including modifications and build instructions. Ensure recipients can access the source even if the repository is private.

Analytics and automatic crash reporting remain disabled. Update checks query GitHub Releases for SimpleShow and only download and install an update after the user confirms. SimpleShow keeps using the existing FreeShow application-data folder and Documents/FreeShow content so settings and shows remain available. Back up those shared folders before switching versions; avoid running both applications against the same data at once.

## Future Improvements

> [!IMPORTANT]
> **LOCAL VIDEO AUDIO IS STILL PLAYED SEPARATELY FROM THE VIDEO PICTURE.**
>
> This design was inherited from FreeShow. For local video files, `src/frontend/components/media/video/videoPlayer.ts` plays the sound from a standalone `Audio` element in the main window. Every visible `<video>` element is muted and follows that audio element's clock. In testing, the picture trailed the sound by about 25-40 ms, and it is only corrected once the gap passes 80 ms.
>
> **The improvement:** make the `<video>` element in the live output window play its own sound and become the single source of truth for playback, the same way streaming YouTube/Vimeo video now plays sound from the output's own player. The audio and picture shown on the output would then be exactly in sync.
>
> **Why it is deferred:** that standalone `Audio` element is currently the master of local video playback. Play, pause, seek, mute, volume, fades and crossfades, looping, in/out points, and advancing after media ends are all driven from it. Because the output runs in its own window, each of those controls would have to be sent to that window and its playback position reported back to the main window. It is a large, invasive change to core playback code, so plan it as its own pass with careful testing.

## Development and building

1. Clone this repository and install Node.js 22.12 or newer.
2. Install Python 3.12 and setuptools for native dependencies.
3. On Windows, install Visual Studio with Desktop development with C++ and the Windows 10 SDK. On Debian/Ubuntu, install the native prerequisites: `sudo apt-get install build-essential pkg-config libfontconfig1-dev libudev-dev libusb-1.0-0-dev`.
4. Run `npm ci` to install dependencies and build native modules. Installing with `--ignore-scripts` supports static checks but does not prepare native modules for running or packaging the application.
5. Run `npm start` for development.
6. Run `npm run build` for a production build, or `npm run release:local` to build and package locally without publishing. Signing must be configured separately for distribution.

Static checks: `npm exec --offline -- tsc --noEmit --p config/typescript/tsconfig.electron.json` and `npm run test:svelte`.

The existing FreeShow icons are temporary and must be replaced before public distribution. Functional integrations remain available; disabling telemetry does not disable their network access.
