# SimpleShow Test Coverage Matrix

Traceability from **Requirements -> Workflows -> Components -> Automated Tests -> Results** as of commit `8e7dfdc5` (2026-12-28).

| Req ID | Workflow | Primary Components | Automated Tests | Latest Result | Coverage Notes / Gaps |
| --- | --- | --- | --- | --- | --- |
| REQ-001, REQ-013 | WF-001 (Startup & Logging) | `src/electron/index.ts`, `appLogger.ts`, `crashLogging.ts`, `backup.ts` | `appLogger.test.ts`, `backup.test.ts`, `legacySettings.test.ts` | PASS (unit) | `crashLogging.ts` and Electron boot lifecycle have no unit/CI E2E tests (`start.test.ts` is manual Playwright). |
| REQ-004 | WF-002 (Shows & Folders) | `showFolders.ts`, `syncCachedShows.ts` | `showFolders.test.ts`, `syncCachedShows.test.ts`, `frontend/qaWorkflows.test.ts` | PASS | Good logic coverage; UI drag-and-drop event wiring untested in E2E. |
| REQ-005, REQ-006 | WF-003 (Local & Volatile Media) | `volatileMedia.ts`, `mediaSlides.ts`, `responsesMain.ts` | `volatileMedia.test.ts`, `mediaSlides.test.ts`, `electron/qaWorkflows.test.ts` | PASS (defect `SS-QA-003` open) | IPC dialog flow in `responsesMain.ts` untested; needs regression test once `SS-QA-003` is fixed. |
| REQ-007, REQ-008 | WF-004 (YouTube Download) | `youtubeDownload.ts`, `onlineVideoInput.ts`, `YouTubeDownloadModal` | `youtubeDownload.test.ts`, `onlineVideoInput.test.ts`, `electron/qaWorkflows.test.ts` | PASS (CRITICAL `SS-QA-001` open) | `downloadYouTubeVideo` process spawn & `cleanupPartialFiles` untested against real/mocked child process; **must add regression test for `SS-QA-001`**. |
| REQ-010 | WF-005 (PowerPoint Import) | `pptConvert.ts`, `pptMediaExtract.ts`, `importJobs.ts`, `importProgress.ts` | `pptConvert.test.ts`, `pptMediaExtract.test.ts`, `importJobs.test.ts`, `importProgress.test.ts`, `electron/qaWorkflows.test.ts` | PASS (defect `SS-QA-004` open) | Good mocked coverage; real LibreOffice/PowerPoint COM execution is manual-only. |
| REQ-008, REQ-009 | WF-006 (Playback, Scrub, Audio, Subtitles) | `onlinePlayback.ts`, `subtitleToggle.ts`, `YouTube.svelte`, `playerHelper.ts`, `videoPlayer.ts` | `onlinePlayback.test.ts`, `subtitleToggle.test.ts`, `videoPlayerPanel.test.ts`, `videoTrim.test.ts`, `youtubePlayerOptions.test.ts`, `frontend/qaWorkflows.test.ts` | PASS (defects `SS-QA-007`, `SS-QA-008` open) | Pure helpers well tested; `playerHelper.ts` (`getYouTubeData` concurrency), `YouTube.svelte`, and `videoPlayer.ts` lack direct tests; live output audio is manual-only. |
| REQ-003 | WF-007 (Right-Bar Output & Clear All) | `PreviewControlBar.svelte` | *None* | UNTESTED (build only) | **Gap:** No component or E2E test for Activate Output, Confirm Stop, or Clear All. |
| REQ-011 | WF-008 (Delete All Slides) | `deleteAllSlides.ts`, `deleteAllSlidesAction.ts` | `deleteAllSlides.test.ts`, `deleteAllSlidesAction.test.ts`, `frontend/qaWorkflows.test.ts` | PASS | Strong logic & action coverage; context-menu DOM wiring is manual-only. |
| REQ-012 | WF-009 (REST/WS/OSC API) | `api.ts`, `apiMediaDownloads.ts`, `apiMediaSlides.ts`, `mediaSlideInputs.ts`, `mediaSlidePlacement.ts` | `apiMediaDownloads.test.ts`, `mediaSlideInputs.test.ts`, `mediaSlidePlacement.test.ts`, `electron/qaWorkflows.test.ts` | PASS (defects `SS-QA-002`, `SS-QA-005`, `SS-QA-006` open) | **Gap:** `api.ts` Express/Socket.IO/OSC server & auth middleware have zero automated tests; `apiMediaSlides.ts` store orchestration untested. |
| REQ-001, REQ-013 | WF-010 (Build & Packaging) | `package.json`, `scripts/qa/run-qa.mjs`, `config/building/*` | `npm run qa:readiness` | PASS (build verified) | `electron-builder` installer smoke test on clean Windows VM is manual-only. |

## Summary Metrics

- **Automated Test Files:** 46 Vitest files (44 pre-existing + 2 new workflow suites)
- **Automated Tests:** 543 tests (529 pre-existing + 14 new workflow tests)
- **Functional Workflow Coverage:** 9 of 10 registered workflows have automated unit/workflow tests; 1 workflow (`WF-007`) has zero automated tests; live Electron GUI/audio/installer checks remain manual.
- **Code Coverage Tooling:** Not yet enabled in Vitest (`@vitest/coverage-v8` is not installed); functional workflow coverage is tracked manually here until coverage instrumentation is approved.

HEIC conversion (REG-016, WF-011): `src/electron/utils/heicConvert.test.ts` covers naming, reuse, unique suffixes, read-only fallback, failure handling and concurrent requests.
