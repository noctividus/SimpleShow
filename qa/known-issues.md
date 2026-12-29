# SimpleShow Known Issues & Findings Register

Persistent register of findings discovered during QA/QC reviews. Findings remain here until verified resolved or explicitly accepted.

---

### SS-QA-001 — CRITICAL — `cleanupPartialFiles` prefix match can delete unrelated user videos/subtitles on YouTube download cancel or failure
- **Status:** RESOLVED (2026-12-28 — isolated per-download temp folder in `destDir`; prefix-scanning `cleanupPartialFiles` removed; regression tests in `src/electron/utils/youtubeDownload.test.ts`)
- **Affected Files & Lines:** `src/electron/utils/youtubeDownload.ts:392-409`
- **Affected Workflows:** WF-004 (YouTube download / cancel)
- **Description:** When a YouTube download is canceled or fails, `cleanupPartialFiles(destDir, stem)` iterates every file in `destDir` and deletes any file matching `lower.startsWith(prefix)` whose extension is `.mp4`, `.vtt`, `.srt`, `.part`, `.ytdl`, `.temp`, or contains `/\.f\d+\./`.
- **Expected Behavior:** Only temporary/partial files created for the canceled/failed download stem are removed; existing user files in `destDir` (default: `Documents`) are never touched.
- **Actual Behavior:** Any existing file in `destDir` whose name merely starts with `stem` (e.g., `Intro 2026.mp4`, `Intro (2).mp4`, `Intro - Keynote.vtt` when downloading `Intro`) is permanently unlinked via `fs.unlinkSync`.
- **Supporting Evidence:** Code inspection of `src/electron/utils/youtubeDownload.ts:399-407`.
- **Reproduction:** Place `Intro 2026.mp4` in `Documents`. Start downloading a YouTube video titled `Intro` into `Documents`, then click **Cancel** (or trigger a `yt-dlp` failure). `Intro 2026.mp4` is deleted.
- **Potential Consequences:** Permanent user data loss in `Documents` or any shared media folder.
- **Recommended Correction:** Match exact stem boundary only (`lower === prefix + ".mp4"` or `lower.startsWith(prefix + ".")`), or download inside a per-download temp subdirectory and move completed files into `destDir` on success.
- **Associated Regression Test:** Planned in `src/electron/utils/youtubeDownload.test.ts` once fix is authorized.

---

### SS-QA-002 — HIGH — REST, WebSocket, and OSC API servers bind to all LAN interfaces (`0.0.0.0`) with authentication disabled by default
- **Status:** RESOLVED (2026-12-28 — fail-closed labeled API keys required on REST, WebSocket, and OSC with constant-time comparison; API Key management UI added under Settings -> Connection -> API with live sync; regression tests in `src/electron/utils/apiAuth.test.ts`)
- **Affected Files & Lines:** `src/electron/utils/api.ts:20-21, 41, 60, 68, 124, 202`; `src/electron/utils/apiMediaDownloads.ts:210-216`
- **Affected Workflows:** WF-009 (Automation API & `add_media_slides`)
- **Description:** REST (`:5506`), WebSocket (`:5505`, `cors: { origin: "*" }`), and OSC UDP (`:5505`, `host: "0.0.0.0"`) listen on all network interfaces while `apiPassword` defaults to `""` (`checkAuth` returns `true` for all requests).
- **Expected Behavior:** API binds to `127.0.0.1` by default; LAN exposure requires explicit opt-in and a configured password.
- **Actual Behavior:** Any device on the local network—or any webpage via WebSocket (`origin: "*"`)—can invoke arbitrary SimpleShow actions, mutate shows, probe local file existence via `add_media_slides` (`File not found` vs accepted), and download remote URLs to `Documents\FreeShow\media\API Downloads`.
- **Supporting Evidence:** Code inspection of `src/electron/utils/api.ts`.
- **Potential Consequences:** Unauthorized show tampering during live events, local filesystem existence probing, and arbitrary disk writes on untrusted Wi-Fi/LANs.
- **Recommended Correction:** Bind HTTP/WS/OSC servers to `127.0.0.1` unless the user enables LAN access and sets a non-empty password; restrict Socket.IO CORS origin.
- **Associated Regression Test:** Planned in `src/electron/utils/api.test.ts` once fix is authorized.

---

### SS-QA-003 — HIGH — `copyMediaFilesToFolder` reuses existing files by filename + byte-size equality only and lacks per-file copy error recovery
- **Status:** ACCEPTED (2026-12-28 — Rich Mayfield reviewed and accepted as non-issue; no code change)
- **Affected Files & Lines:** `src/electron/utils/volatileMedia.ts:125-156` (lines 137-147, 149-153)
- **Affected Workflows:** WF-003 (Volatile/external media drop copy prompt)
- **Description:** `isSameFile` considers two files identical if they share a basename and `existingStat.size === srcStat.size`, without comparing file contents. Additionally, `copyMediaFilesToFolder` does not catch per-file `fs.copyFileSync` / `fs.cpSync` / `fs.statSync` errors.
- **Expected Behavior:** Only truly identical files are reused (verified by content hash/comparison); if one file fails to copy (e.g., USB unplugged), remaining files still copy or failure is reported cleanly without leaving untracked orphans.
- **Actual Behavior:** Two distinct files with the same name and byte size silently reuse the existing wrong file; a single I/O error throws synchronously and aborts the entire drop batch.
- **Supporting Evidence:** Code inspection of `src/electron/utils/volatileMedia.ts:137-155`.
- **Potential Consequences:** Silent wrong-media display during a live show; aborted multi-file drops with partial orphan copies.
- **Recommended Correction:** Compare SHA-256 (or byte buffers) when sizes match before returning `reuseExisting: true`; wrap per-file copy in `try/catch` and return per-file errors.
- **Associated Regression Test:** Planned in `src/electron/utils/volatileMedia.test.ts` once fix is authorized.

---

### SS-QA-004 — HIGH — Windows legacy `.ppt` conversion via PowerPoint COM unconditionally calls `$ppt.Quit()`, closing the user's already-open PowerPoint presentations
- **Status:** RESOLVED (2026-12-28 — `buildWindowsPowerPointConvertScript` closes only the opened `$doc` and only calls `$ppt.Quit()` if PowerPoint was not already running AND `$ppt.Presentations.Count -eq 0`; regression test in `src/electron/output/ppt/pptConvert.test.ts`)
- **Affected Files & Lines:** `src/electron/output/ppt/pptConvert.ts:124-126`
- **Affected Workflows:** WF-005 (PowerPoint `.ppt` import)
- **Description:** On Windows, `powerPointConvert` instantiates `New-Object -ComObject PowerPoint.Application` and runs `finally { $ppt.Quit() }`. Because PowerPoint is a single-instance COM server, this attaches to any running PowerPoint window and terminates it.
- **Expected Behavior:** Importing a `.ppt` file never closes presentations the user already has open in Microsoft PowerPoint.
- **Actual Behavior:** `$ppt.Quit()` closes the entire PowerPoint application unconditionally after saving the temporary `.pptx`.
- **Supporting Evidence:** Code inspection of `src/electron/output/ppt/pptConvert.ts:125`.
- **Potential Consequences:** Interruption of live/prep PowerPoint work or loss of unsaved changes in another deck.
- **Recommended Correction:** Record `$hadOpen = $ppt.Presentations.Count -gt 0` before calling `Open(...)` and only call `$ppt.Quit()` when `-not $hadOpen -and $ppt.Presentations.Count -eq 0`.
- **Associated Regression Test:** Planned in `src/electron/output/ppt/pptConvert.test.ts` (script assertion) once fix is authorized.

---

### SS-QA-005 — MEDIUM — Unbounded memory buffering (`arrayBuffer()`), TOCTOU filename race, and unguarded `statSync` in `apiMediaDownloads.ts`
- **Status:** OPEN
- **Affected Files & Lines:** `src/electron/utils/apiMediaDownloads.ts:152-165, 210-214`
- **Affected Workflows:** WF-009 (REST/WS API `add_media_slides`)
- **Description:** (1) When a remote HTTP response omits `Content-Length`, `await response.arrayBuffer()` buffers the entire payload in RAM before checking `MAX_DOWNLOAD_BYTES` (500 MB). (2) `uniquePath()` + `fs.promises.writeFile()` has a TOCTOU race under concurrent API downloads with the same filename. (3) `fs.statSync(local)` at line 211 is not wrapped in `try/catch`.
- **Expected Behavior:** Streaming size cap enforced incrementally; atomic exclusive file creation (`wx` flag); inaccessible local paths reported in `failed[]` instead of throwing.
- **Actual Behavior:** Oversized chunked downloads can OOM Electron main; concurrent same-name downloads can overwrite each other; broken/unreadable local paths can abort the batch.
- **Supporting Evidence:** Code inspection of `src/electron/utils/apiMediaDownloads.ts`.
- **Recommended Correction:** Stream response body with running byte counter; write with `{ flag: "wx" }` retry loop; wrap `fs.statSync` in `try/catch`.
- **Associated Regression Test:** Planned in `src/electron/utils/apiMediaDownloads.test.ts`.

---

### SS-QA-006 — MEDIUM — Non-string `action` in REST/WS API throws unhandled async `TypeError`, and timed-out `apiReturnData` responses leak memory
- **Status:** OPEN
- **Affected Files & Lines:** `src/electron/utils/api.ts:138-163, 262-296`
- **Affected Workflows:** WF-009 (REST/WS API)
- **Description:** `receivedData` calls `data.action.startsWith("get_")` without checking `typeof data.action === "string"`. Under Express 4, an async rejection in `app.all("/", async ...)` is not caught, hanging the HTTP response. Separately, if `waitUntilValueIsDefined` times out at 10s, a late renderer reply writes into `returnDataObj[id]` permanently.
- **Expected Behavior:** Invalid `action` returns HTTP 400; late responses for expired `returnId`s are ignored.
- **Actual Behavior:** Request hangs / triggers `UnhandledPromiseRejection`; `returnDataObj` grows unboundedly on timeouts.
- **Supporting Evidence:** Code inspection of `src/electron/utils/api.ts:266, 283-296`.
- **Recommended Correction:** Validate `typeof data?.action === "string"`, wrap Express async handler in `try/catch`, and track active `returnId`s in a `Set`.
- **Associated Regression Test:** Planned in `src/electron/utils/api.test.ts`.

---

### SS-QA-007 — MEDIUM — `YouTube.svelte` missing null guard on `id`, unguarded IFrame API calls, and stale `playbackStarted` across video changes
- **Status:** RESOLVED (2026-12-28 — normalized `id` via `normalizeYouTubeVideoId`, wrapped IFrame API calls in `try/catch`, cleared `seekTimer` on destroy, and reset `playbackStarted`/`wasPlaying`/`appliedVolume` on video change)
- **Affected Files & Lines:** `src/frontend/components/drawer/player/YouTube.svelte:30-31, 83-90, 102-108, 130-137`
- **Affected Workflows:** WF-006 (YouTube playback)
- **Description:** Reactive statements call `id.includes("?list")` and `id.slice(-11)` without guarding falsy `id` (despite lines 110 and 190 expecting falsy `id`). `seekPlayer` and mute reactive blocks call `player.*` without `try/catch` and leave a 500ms timeout uncleaned on destroy. `playbackStarted` is never reset when `id` changes on a reused component instance.
- **Expected Behavior:** Safe handling of empty `id`, resilient player calls, and reset `playbackStarted = false` when switching videos.
- **Actual Behavior:** Potential `TypeError` on empty `id` and premature unmute state when switching YouTube slides without remounting.
- **Supporting Evidence:** Code inspection of `src/frontend/components/drawer/player/YouTube.svelte`.
- **Recommended Correction:** Guard `id || ""`, wrap `player` calls in `try/catch`, clear seek timer in `onDestroy`, and reset `playbackStarted` / `wasPlaying` when `id` changes.
- **Associated Regression Test:** Planned alongside component refactor.

---

### SS-QA-008 — MEDIUM — `getYouTubeData` and `getVimeoData` lack fetch timeouts; `isLoadingIds` is dead state
- **Status:** OPEN
- **Affected Files & Lines:** `src/frontend/components/drawer/player/playerHelper.ts:80, 109-129, 155-165`
- **Affected Workflows:** WF-004, WF-006
- **Description:** `fetch()` calls for YouTube oEmbed, YouTube watch HTML, and Vimeo oEmbed have no `AbortController` timeout. A stalled request keeps the deduplicated `youtubeDataRequests` promise pending indefinitely. `isLoadingIds` is pushed/filtered but never read.
- **Expected Behavior:** Metadata fetches time out cleanly (e.g., 8s) and fall back to `{ name: "", duration: 0 }` so playback proceeds.
- **Actual Behavior:** Stalled network can hang metadata lookup indefinitely.
- **Supporting Evidence:** Code inspection of `src/frontend/components/drawer/player/playerHelper.ts`.
- **Recommended Correction:** Add `AbortController` timeouts and remove dead `isLoadingIds`.
- **Associated Regression Test:** Planned in `src/frontend/components/drawer/player/playerHelper.test.ts`.

---

### SS-QA-009 — MEDIUM — Production dependency audit reports 10 vulnerabilities (2 High, 8 Moderate)
- **Status:** OPEN
- **Affected Files & Lines:** `package.json`, `package-lock.json`
- **Affected Workflows:** WF-010 (Build & Packaging)
- **Description:** `npm audit --omit=dev` reports 0 Critical, 2 High (`music-metadata` direct, `tar` transitive), and 8 Moderate vulnerabilities.
- **Expected Behavior:** Zero Critical/High production vulnerabilities where non-breaking or planned upgrades exist.
- **Actual Behavior:** 2 High and 8 Moderate advisories present in production dependency tree.
- **Supporting Evidence:** `npm audit --omit=dev --json` run on Walnut (2026-12-28).
- **Recommended Correction:** Apply non-breaking `tar` update and schedule semver-major `music-metadata` (`^13.10.0`) upgrade with audio metadata testing.
- **Associated Regression Test:** Tracked automatically in `npm run qa`.

---

### SS-QA-010 — LOW — Edge-case sanitization & escaping gaps in `youtubeDownload.ts` and `pptConvert.ts`
- **Status:** OPEN
- **Affected Files & Lines:** `src/electron/utils/youtubeDownload.ts:22-36, 165`; `src/electron/output/ppt/pptConvert.ts:129`
- **Affected Workflows:** WF-004, WF-005
- **Description:** (1) `sanitizeVideoFilename` does not guard Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`9`, `LPT1`–`9`), unlike `apiMediaDownloads.ts:97`. (2) `buildYtDlpArgs` appends `url` without `"--"` option terminator. (3) `pptConvert.ts:129` escapes `"` but not `\` in macOS AppleScript paths.
- **Recommended Correction:** Prefix Windows reserved names, add `"--"` before `url`, and escape `\` before `"` on macOS.

---

### SS-QA-011 — LOW — Pre-existing `svelte-check` baseline of 118 errors and 94 warnings
- **Status:** OPEN (Baseline-gated in local QA at `<= 118`)
- **Affected Files & Lines:** Legacy Svelte/TS files across `src/frontend/`
- **Affected Workflows:** Static type checking / local QA
- **Description:** `npm run test:svelte` reports 118 errors, 94 warnings, and 202 hints inherited from upstream FreeShow and feature stripping.
- **Recommended Correction:** Enforce `<= 118` regression gate in `scripts/qa/run-qa.mjs` and progressively burn down remaining errors toward 0.
