# SimpleShow Workflow Register

Permanent registry of core user-facing and system workflows. Last updated for commit `8e7dfdc5` (2026-12-28).

---

### WF-001 — Application Startup, Store Load & Crash Logging
- **Purpose:** Launch Electron main/renderer, load persisted JSON stores, initialize rotating `simpleshow.log` and crash handlers.
- **Requirements:** REQ-001, REQ-013
- **Required Role:** Local desktop user (single-user desktop app)
- **Preconditions:** Valid OS environment; writable `userData` directory.
- **Input Data:** Existing `%APPDATA%\freeshow` JSON files (or clean first-run state).
- **Sequence:** `src/electron/index.ts` -> `appLogger.ts` & `crashLogging.ts` -> `store.ts` -> create main `BrowserWindow` -> load renderer `App.svelte`.
- **Expected Intermediate States:** Loading splash (`public/loading.html`) -> main layout ready.
- **Expected Final Result:** Main window opens cleanly with shows/settings loaded; log written to `simpleshow.log`.
- **Expected Data Changes:** Creates missing default stores; rotates log when over size limit.
- **External Side Effects:** Starts local API/web servers if enabled; optional GitHub update check.
- **Failure & Recovery:** Logging never throws; uncaught exceptions flush synchronously to crash log.
- **Associated Tests:** `src/electron/utils/appLogger.test.ts`, `src/electron/data/backup.test.ts`, `config/testing/start.test.ts` (Playwright, manual).
- **Last Verified:** Unit tests PASS; full GUI launch NOT executed (no real `%APPDATA%\freeshow` launch permitted).
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-002 — Show & Folder CRUD, Hierarchy & Drag-Reorder
- **Purpose:** Create/rename/delete shows and folders, nest folders, drag-reorder shows, and preserve placement across cache rebuilds.
- **Requirements:** REQ-004
- **Required Role:** Local desktop user
- **Preconditions:** Main window open with left sidebar visible.
- **Input Data:** Folder names, show names, drag source ID(s), target folder/show ID, drop position (`before`/`after`/`end`).
- **Sequence:** UI drag/drop -> `canDropIntoFolder` -> `reorderShowInFolder` -> update `shows` & `folders` stores -> persist JSON.
- **Expected Final Result:** Shows appear in deterministic manual order inside target folder; folder cycles rejected.
- **Expected Data Changes:** Updates `folder` and `order` fields on trimmed show entries and `folders` store.
- **Failure & Recovery:** Invalid/deleted target folder falls back cleanly to root (`/`); self-drop returns `{}` (no-op).
- **Associated Tests:** `src/frontend/components/show/showFolders.test.ts`, `src/frontend/components/helpers/qaWorkflows.test.ts`.
- **Last Verified:** PASS (automated unit & workflow tests).
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-003 — Adding Local Media Slides & Volatile/External Path Copy Prompt
- **Purpose:** Drop or add local images/videos as regular slides; detect Temp/USB/UNC paths and offer to copy them to a durable local folder.
- **Requirements:** REQ-005, REQ-006
- **Required Role:** Local desktop user
- **Preconditions:** An active show is open.
- **Input Data:** One or more local file paths (safe `C:\` paths, Temp paths, non-`C:` drives, or UNC paths).
- **Sequence:** Renderer drop -> IPC to `responsesMain.ts` -> `needsLocalMediaCopy` -> optional prompt + folder picker -> `copyMediaFilesToFolder` -> `createMediaSlide` / `insertMediaSlides`.
- **Expected Final Result:** Slides created with centered media items referencing durable local paths.
- **Expected Data Changes:** Copies flagged files into chosen local folder; updates show slides & layout.
- **Failure & Recovery:** Missing files keep original path; **Known Defect `SS-QA-003`** (same-size collision reuse; uncaught mid-batch copy error).
- **Associated Tests:** `src/electron/utils/volatileMedia.test.ts`, `src/electron/utils/qaWorkflows.test.ts`, `src/frontend/components/helpers/mediaSlides.test.ts`.
- **Last Verified:** PASS (automated tests) + Code Inspection (defect `SS-QA-003` logged).
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-004 — Adding YouTube/Vimeo Slides & Local `yt-dlp` Download/Cancel Flow
- **Purpose:** Add online video via `+ New Slide`; for YouTube, offer styled dialog to **Download Video...** (MP4 + English `.vtt` with live progress and Cancel) or **Stream from YouTube**.
- **Requirements:** REQ-007, REQ-008
- **Required Role:** Local desktop user
- **Preconditions:** Internet connectivity; `yt-dlp` (and `ffmpeg` for merging) installed for download path.
- **Input Data:** YouTube or Vimeo URL, optional save folder (defaults to `Documents`), optional cancel action.
- **Sequence:** Parse URL -> styled modal -> folder picker -> IPC `downloadYouTubeVideo` -> spawn `yt-dlp` -> stream `SSPROG|` progress to modal -> discover sibling `.vtt` -> create local video slide (or stream slide).
- **Expected Final Result:** Local H.264/AAC `.mp4` + `.vtt` saved and added as slide, or online slide created; Cancel stops process tree and cleans partials.
- **External Side Effects:** Network download from YouTube; writes `.mp4`/`.vtt` to user-selected folder.
- **Failure & Recovery:** Missing `yt-dlp` returns actionable error; **CRITICAL Defect `SS-QA-001`** (`cleanupPartialFiles` prefix match can delete unrelated user files on cancel/failure).
- **Associated Tests:** `src/electron/utils/youtubeDownload.test.ts`, `src/electron/utils/qaWorkflows.test.ts`, `src/frontend/components/helpers/onlineVideoInput.test.ts`.
- **Last Verified:** PASS (automated unit/workflow tests) + Code Inspection (CRITICAL defect `SS-QA-001` logged). Real `yt-dlp` download not executed in automated suite.
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-005 — PowerPoint (`.ppt` / `.pptx`) Import & Cancellation
- **Purpose:** Import PowerPoint decks into SimpleShow shows, converting legacy binary `.ppt` via LibreOffice or Microsoft PowerPoint, with progress popup and Cancel.
- **Requirements:** REQ-010
- **Required Role:** Local desktop user
- **Preconditions:** `.pptx` file, or `.ppt` file with LibreOffice or PowerPoint installed.
- **Input Data:** PowerPoint file path, optional Cancel click during import.
- **Sequence:** `beginMainImportJob` -> `preparePowerpointFile` (magic-byte check -> LibreOffice -> PowerPoint fallback) -> `pptMediaExtract` / `pptToShow` -> cleanup temp dir -> `finishMainImportJob`.
- **Expected Final Result:** New show created with extracted slides/media; temp dirs cleaned up; popup displays `Importing...` and `Cancel`.
- **External Side Effects:** Spawns `soffice` or `powershell.exe` (PowerPoint COM) / `osascript`.
- **Failure & Recovery:** Cancel kills tracked child processes and removes temp dirs; **Defect `SS-QA-004`** (Windows PowerPoint COM quits user's open PowerPoint).
- **Associated Tests:** `src/electron/output/ppt/pptConvert.test.ts`, `pptMediaExtract.test.ts`, `src/electron/data/importJobs.test.ts`, `src/frontend/utils/importProgress.test.ts`, `src/electron/utils/qaWorkflows.test.ts`.
- **Last Verified:** PASS (automated unit/workflow tests) + Code Inspection (defect `SS-QA-004` logged). Real LibreOffice/PowerPoint COM conversion not executed in automated suite.
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-006 — Slide Playback (Preview & Live Output), Scrub Bar, Audio Sync & Subtitles
- **Purpose:** Play local and YouTube/Vimeo slides in Preview (muted) and Live Output (audible), scrub timeline, set in/out cue points, adjust volume, and toggle subtitles (OFF by default).
- **Requirements:** REQ-008, REQ-009
- **Required Role:** Local desktop user
- **Preconditions:** Show with media/online video slides; Output activated for audible playback.
- **Input Data:** Slide click, scrub drag, play/pause, mute, volume slider, subtitle toggle, in/out handles.
- **Sequence:** `VideoPlayer` -> `getYouTubeData` (shared in-flight map) -> `YouTube.svelte` / local video -> `shouldMuteOnlineOutput`, `getScrubThumbValue`, `applyYouTubeCaptions`.
- **Expected Final Result:** Smooth playback with audible output, accurate scrub bar (no false `"Live"`), captions off by default and toggleable.
- **Failure & Recovery:** Unknown duration stays at `0` instead of clamping to end; unsynced output unmutes on playback start. **Defects `SS-QA-007`, `SS-QA-008`** logged.
- **Associated Tests:** `src/frontend/components/helpers/onlinePlayback.test.ts`, `subtitleToggle.test.ts`, `videoPlayerPanel.test.ts`, `videoTrim.test.ts`, `youtubePlayerOptions.test.ts`, `qaWorkflows.test.ts`.
- **Last Verified:** PASS (automated logic tests); **Live Electron output audio & IFrame playback NOT verified by automated E2E** (manual smoke test required).
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-007 — Right-Bar Output Activation & Clear All
- **Purpose:** Toggle physical output display (`Activate Output` / `Deactivate Output` with confirm-stop) and clear active output (`Clear All` / `Esc`) from the collapsed row below Preview.
- **Requirements:** REQ-003
- **Required Role:** Local desktop user
- **Preconditions:** Physical output configured (or fallback warning shown when none).
- **Input Data:** Button clicks or keyboard shortcuts (`Ctrl+O`, `Esc`).
- **Sequence:** `PreviewControlBar.svelte` -> `toggleOutput` / `handleClearAll` -> IPC output window lifecycle.
- **Expected Final Result:** Output window activates/deactivates cleanly; Clear All clears output layers when unlocked.
- **Failure & Recovery:** Disabled when `$outLocked` or already cleared; confirm-stop prevents accidental deactivation.
- **Associated Tests:** None dedicated (component UI only; covered only by `svelte-check` and build).
- **Last Verified:** Code inspection + build PASS; **Untested in automated UI/E2E**.
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-008 — Delete All Slides with Confirmation & Undo
- **Purpose:** Remove all slides from a show via right-click menu on sidebar show, slide, or empty slides area, keeping the show itself intact and supporting undo.
- **Requirements:** REQ-011
- **Required Role:** Local desktop user
- **Preconditions:** Show contains >= 1 slide.
- **Input Data:** Context menu click + confirmation dialog approval.
- **Sequence:** Context menu check -> confirmation -> `clearAllSlidesFromShow` -> history push (undoable) -> store update.
- **Expected Final Result:** `slides: {}` and all `layouts[*].slides: []`; show name/metadata preserved; Undo restores slides.
- **Failure & Recovery:** Canceling prompt makes no changes; idempotent on already-empty shows.
- **Associated Tests:** `src/frontend/components/helpers/deleteAllSlides.test.ts`, `deleteAllSlidesAction.test.ts`, `qaWorkflows.test.ts`.
- **Last Verified:** PASS (automated tests).
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-009 — Local REST / WebSocket / OSC Automation API (`add_media_slides`)
- **Purpose:** Allow external scripts/bots to query and control SimpleShow and add local, HTTP/Google Drive, or YouTube/Vimeo media slides to shows via REST (`:5506`), WS (`:5505`), or OSC (`:5505`).
- **Requirements:** REQ-012
- **Required Role:** Local/LAN API client (optional password via settings)
- **Preconditions:** API server started (`startWebSocketAndRest`).
- **Input Data:** JSON payload `{ action: "add_media_slides", showName/showId, paths/items, ... }`.
- **Sequence:** `api.ts` auth check -> `resolveMediaSlideSources` (download HTTP/Drive media, verify local files, pass through YT/Vimeo, convert HEIC to JPEG) -> IPC `API_TRIGGER2` -> `apiMediaSlides.ts` -> return JSON result via `apiReturnData`.
- **Expected Final Result:** Slides added, structured timing/titles preserved, failed items listed in `failed[]`, JSON result returned within 10s.
- **External Side Effects:** Downloads remote files into `Documents\FreeShow\media\API Downloads`.
- **Failure & Recovery:** Per-item download errors isolated to `failed[]`; **Defects `SS-QA-002` (HIGH), `SS-QA-005`, `SS-QA-006`** logged.
- **Associated Tests:** `src/electron/utils/apiMediaDownloads.test.ts`, `src/electron/utils/qaWorkflows.test.ts`, `src/frontend/components/actions/mediaSlideInputs.test.ts`, `mediaSlidePlacement.test.ts`.
- **Last Verified:** PASS (unit/workflow tests for source resolution & placement); live Express/Socket.IO HTTP integration not tested in automated suite.
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-010 — Production Build & Local Installer Packaging
- **Purpose:** Compile frontend (Vite), embedded servers, and Electron TypeScript, and package Windows/macOS/Linux installers via `electron-builder`.
- **Requirements:** REQ-001, REQ-013
- **Required Role:** Developer / Release manager
- **Preconditions:** Node 22+, dependencies installed, native prerequisites available for local packaging.
- **Input Data:** Repository source at target commit.
- **Sequence:** `npm run qa:readiness` -> `npm run build` -> (optional, authorized) `npm run release:local`.
- **Expected Final Result:** `build/electron/index.js` and frontend assets built with 0 Electron TS errors and all unit/workflow tests passing.
- **Associated Tests:** `scripts/qa/run-qa.mjs --mode=readiness`, `.github/workflows/qa.yml`.
- **Last Verified:** `npm run build` PASS; `electron-builder` packaging NOT re-run in this QA-only review (last packaged in `dist-test-2026-12-28-b`).
- **Verification Date & Commit:** 2026-12-28 | `8e7dfdc5`

### WF-011 — HEIC Image Conversion
- **Purpose:** Make HEIC/HEIF photos (for example from an iPhone) display, since Chromium cannot decode HEIC.
- **Required Role:** Operator adding media, or API client.
- **Sequence:** Add path (drag-drop `RESOLVE_DROPPED_MEDIA_PATHS`, new-slide file picker / `MaterialFilePicker`, media browser drag or double-click, API `add_media_slides`, PowerPoint strip-format extraction) -> main process `heicConvert.ts` -> worker thread `heicConvertWorker.ts` decodes the primary image with libheif WASM and encodes JPEG -> JPEG written next to the HEIC (`name.jpg`, `name (n).jpg` if taken, reused when converted earlier from the same unchanged HEIC) or in `<data root>/Media/Converted` when the source folder is read-only -> slide/media item stores the JPEG path.
- **Older shows:** a saved `.heic` reference is converted lazily when rendered (`heicMedia.ts` display map) or thumbnailed (`thumbnails.ts`); the show file is not rewritten.
- **Failure & Recovery:** On conversion failure the original path is kept and a warning is logged (`Could not convert HEIC image, keeping the original file`); no crash.
- **External Side Effects:** Writes a `.jpg` beside the HEIC (or under `Media/Converted`) and an index `Media/Converted/.simpleshow-heic-index.json`.
- **Associated Tests:** `src/electron/utils/heicConvert.test.ts` (REG-016).
- **Last Verified:** PASS (unit tests; real `15. Mojave.heic` converted from compiled output).
