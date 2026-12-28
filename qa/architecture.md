# SimpleShow Architecture Reference

## Technology Stack

- **Runtime / Desktop Shell:** Electron `^45.6.1` (Node.js 22+)
- **Frontend UI:** Svelte `^3.59.2`, TypeScript `^4.9.5`, Vite (frontend & server bundles)
- **Testing:** Vitest `^2.1.9` (Node environment, `src/**/*.test.ts`), Playwright (desktop E2E, manual/local)
- **Packaging:** `electron-builder` (`config/building/electron-builder.yaml` and `electron-builder.local.yaml`)
- **Branding:** SimpleShow ("Copper Cue" visual identity), forked and stripped from FreeShow (ChurchApps, GPL-3.0)

## Application Entry Points

| Entry Point | Source Path | Role |
| --- | --- | --- |
| Electron Main | `src/electron/index.ts` -> `build/electron/index.js` | App lifecycle, window management, IPC, crash logging, API servers, file/media/import handlers |
| Preload | `src/electron/preload.ts` | Sandboxed IPC bridge between main and renderer windows |
| Renderer (Main UI) | `src/frontend/main.ts`, `App.svelte`, `MainLayout.svelte` | Left sidebar (shows & folders), center slide grid/editor, right Preview + collapsed control bar + clock/timer/message panel |
| Output Windows | `src/frontend/MainOutput.svelte`, `src/electron/output/OutputHelper.ts` | Live display output(s) and Stage display windows |
| Local API Server | `src/electron/utils/api.ts` | Express REST (`:5506`), Socket.IO WebSocket (`:5505`), OSC UDP (`:5505`) |
| Embedded Web Servers | `src/electron/servers.ts`, `src/server/` | Stage display web client and remote control servers |

## Major Components & Interactions

1. **Shows & Folders:** `src/frontend/components/show/showFolders.ts`, `src/frontend/components/helpers/deleteAllSlides.ts`, `deleteAllSlidesAction.ts`, `src/electron/utils/shows.ts`.
2. **Media & Volatile Drop Handling:** `src/electron/utils/volatileMedia.ts`, `src/electron/IPC/responsesMain.ts` (detects Temp/external/UNC drops and prompts to copy into a local folder).
3. **Online Video & YouTube Download:** `src/electron/utils/youtubeDownload.ts` (`yt-dlp` + `ffmpeg` + sibling `.vtt` discovery), `src/frontend/components/drawer/player/YouTube.svelte`, `playerHelper.ts`, `src/frontend/components/helpers/onlinePlayback.ts`, `subtitleToggle.ts`, `src/frontend/components/media/video/videoPlayer.ts`.
4. **PowerPoint Import:** `src/electron/output/ppt/pptConvert.ts` (OLE2/ZIP detection, LibreOffice/PowerPoint `.ppt -> .pptx`), `pptMediaExtract.ts`, `pptToShow.ts`, `pptToPdf.ts`, `src/electron/data/import.ts`, `importJobs.ts`, `src/frontend/utils/importProgress.ts`.
5. **Automation API:** `src/electron/utils/api.ts`, `src/electron/utils/apiMediaDownloads.ts` (HTTP/Google Drive downloads into `media/API Downloads`), `src/frontend/components/actions/apiMediaSlides.ts`.
6. **Logging & Diagnostics:** `src/electron/utils/appLogger.ts` (rotating `simpleshow.log`), `src/electron/utils/crashLogging.ts`.

## Data Storage (Local JSON Files — No SQL Database)

- **App Settings & Stores:** `%APPDATA%\freeshow` (Windows) / OS Electron `userData` directory — JSON stores managed by `src/electron/data/store.ts` (settings, shows index, folders, projects, playerVideos, backups, rotating logs).
- **User Content Folder:** `Documents\FreeShow` (configurable) — `.show` JSON files, `media/API Downloads`, thumbnails, backups.
- **Note:** Retaining the `freeshow` data directory name preserves compatibility with existing local installs on Rich's machines.

## External Integrations & Binaries

- **`yt-dlp`** (external binary, resolved via `userData/bin`, `%LOCALAPPDATA%\SimpleShow\bin`, WinGet, or `PATH`) — YouTube video + `.vtt` subtitle downloads.
- **`ffmpeg`** (external binary, resolved via `userData/bin`, WinGet, `C:\ffmpeg\bin`, or `PATH`) — merging H.264/AAC MP4 streams and RTMP streaming.
- **LibreOffice (`soffice`) / Microsoft PowerPoint (Windows COM / macOS AppleScript)** — converting legacy binary `.ppt` files to `.pptx`.
- **YouTube / Vimeo** — IFrame embed playback, oEmbed metadata lookup, and YouTube watch-page duration/live scraping.
- **Google Drive Sync** — optional cloud sync (`src/electron/cloud/`).
- **GitHub Releases** — self-updater (`src/electron/utils/updater.ts`, `updaterLogic.ts`).
