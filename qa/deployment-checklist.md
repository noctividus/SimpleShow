# SimpleShow Deployment Checklist

Release & installation readiness checklist for Windows (primary target), macOS, and Linux.

## 1. Pre-Release Automated Gate
- [ ] `npm run qa:readiness` exits `0` (Electron `tsc` = 0 errors, `svelte-check` <= 118 baseline, 100% Vitest unit/workflow/regression tests pass, secret scan = 0 hits, `npm run build` succeeds, `/qa/` docs intact).
- [ ] Review `qa/known-issues.md`: zero unresolved `CRITICAL` findings; all `HIGH` findings resolved or explicitly accepted in writing by owner.
- [ ] Check `npm audit --omit=dev` for newly introduced Critical/High advisories.

## 2. Backup & Data Preservation (BEFORE Installing/Upgrading)
- [ ] Back up `%APPDATA%\freeshow` (app settings, shows index, folders, projects, playerVideos).
- [ ] Back up `Documents\FreeShow` (all `.show` files, `media/API Downloads`, thumbnails).
- [ ] Verify existing shows created in earlier SimpleShow / FreeShow versions open cleanly without corrupting JSON stores.

## 3. External Dependencies on Target Machine
- [ ] **YouTube Downloads (`WF-004`):** `yt-dlp` installed (e.g., `winget install yt-dlp.yt-dlp` or placed in `userData/bin`) and `ffmpeg` available for H.264/AAC MP4 merging.
- [ ] **Legacy `.ppt` Import (`WF-005`):** LibreOffice (`soffice`) or Microsoft PowerPoint installed. *(Note: Until `SS-QA-004` is fixed, close any unsaved PowerPoint presentations before importing a `.ppt` file.)*
- [ ] **RTMP Streaming (if used):** `ffmpeg` available on `PATH`.

## 4. Packaging & Signing
- [ ] Local test build: `npm run release:local` (writes installer and `win-unpacked` without publishing; never commit `dist-*` folders).
- [ ] Public release: code signing configured separately before distribution; verify icons and FreeShow/ChurchApps GPL-3.0 credits (`LICENSE`, `NOTICE.md`, About dialog).

## 5. Clean Install & Upgrade Verification
- [ ] **Clean install** on a machine/profile without `%APPDATA%\freeshow`: app launches past `loading.html`, creates default stores cleanly, no uncaught errors in `simpleshow.log`.
- [ ] **Upgrade over prior version**: existing shows, folders, manual show order, and settings persist intact.

## 6. Post-Deploy Manual Smoke Tests
- [ ] Right bar shows collapsed single row below Preview (show name + slide count pill, **Activate Output**, **Clear All**) and clock/timer/message box at bottom.
- [ ] Drop a local image and video -> creates regular slide items (not background).
- [ ] Drop a file from Temp/USB -> prompts to copy locally and updates slide path.
- [ ] Add a YouTube link via `+ New Slide` -> styled Copper Cue modal offers **Download Video...** / **Stream from YouTube** / **Cancel**; download shows progress bar.
- [ ] Activate physical Output -> play a YouTube slide -> verify **audible audio in Output** (muted in Preview), accurate scrub bar (not stuck on `"Live"`), subtitles OFF by default and toggleable.
- [ ] Import a `.pptx` (and `.ppt` if applicable) -> progress popup shows **Importing...** and **Cancel**.
- [ ] Right-click show / slide / empty slides area -> **Delete all slides** prompts, clears slides, and Undo restores them.
- [ ] Verify `simpleshow.log` writes cleanly with no unexpected `ERROR` entries.

## 7. Rollback Procedure
- [ ] Reinstall previous verified installer (e.g., prior `SimpleShow-*-x64.exe`).
- [ ] If JSON stores were modified incompatibly, restore `%APPDATA%\freeshow` and `Documents\FreeShow` from Step 2 backup.
- [ ] **Irreversible operations to watch:** Local file deletions (e.g., `SS-QA-001` partial-file cleanup until fixed) and cloud sync overwrites cannot be rolled back by reinstalling the binary—always keep local backups.
