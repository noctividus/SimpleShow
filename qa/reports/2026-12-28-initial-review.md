# SimpleShow Deployment Readiness Report — 2026-12-28 (Initial Review)

- **Repository:** SimpleShow (`C:\Users\Rich\Documents\GitHub\SimpleShow`)
- **Branch:** `main`
- **Commit Reviewed:** `8e7dfdc5`
- **Previous Reviewed Commit:** *None (initial QA/QC baseline)*
- **Review Date:** 2026-12-28 (America/Los_Angeles, UTC-8)
- **Scope of Review:** Establish persistent `/qa/` framework, cross-platform QA runner (`scripts/qa/run-qa.mjs`), GitHub Actions CI (`.github/workflows/qa.yml`), multi-step workflow tests, execute full automated checks, and perform an independent logical code review of the highest-risk core and recently modified Electron and frontend modules. Production application code was **not** modified.

---

## Executive Summary

All deterministic automated checks pass at baseline (`0` Electron TypeScript errors, `543/543` Vitest unit & workflow tests passing, `118` pre-existing `svelte-check` errors within baseline, `0` accidental secrets, and clean production build).

However, independent logical code review uncovered **1 CRITICAL user-data-loss defect (`SS-QA-001`)** and **3 HIGH defects (`SS-QA-002`, `SS-QA-003`, `SS-QA-004`)** in primary user workflows (YouTube download cancellation, local automation API exposure, volatile media copy collision, and Windows PowerPoint `.ppt` import closing open user presentations).

**Deployment Recommendation: NO GO** until `SS-QA-001` (CRITICAL) is fixed and verified with a regression test. Fixing `SS-QA-002`, `SS-QA-003`, and `SS-QA-004` before wider release is strongly recommended.

---

## Automated Test Results (Verified by Execution on Walnut)

| Check | Blocking | Status | Result |
| --- | --- | --- | --- |
| Electron TypeScript (`tsc --noEmit`) | Yes | **PASS** | 0 errors |
| `svelte-check` (baseline gate `<= 118`) | Yes | **PASS** | 118 errors, 94 warnings, 202 hints (0 regressions) |
| Vitest Unit + Workflow Suite (`npm run test:unit`) | Yes | **PASS** | 46 test files, 543/543 tests passed (including 14 new workflow tests) |
| Accidental Secret Scan | Yes | **PASS** | 0 secrets detected |
| Production Dependency Audit (`npm audit --omit=dev`) | Info | **INFO** | 0 Critical, 2 High (`music-metadata`, `tar`), 8 Moderate (total 10) |
| Production Build (`npm run build`) | Yes | **PASS** | Frontend, server, and Electron production build succeeded |
| QA Framework Verification | Yes | **PASS** | All 9 `/qa/` docs + dated report verified |

*Note: Desktop Playwright E2E (`config/testing/start.test.ts`) and live GUI launch were **not** executed (standing rule: do not launch against `%APPDATA%\freeshow`).*

---

## Logical Code Review Results (Conclusions from Code Inspection)

15 core/recently changed files were reviewed (see `qa/review-history.md`), yielding **11 findings**:
- **CRITICAL (1):** `SS-QA-001` — `cleanupPartialFiles` in `youtubeDownload.ts:392-409` deletes any `.mp4`/`.vtt`/`.srt` in `destDir` (default `Documents`) sharing the download's filename prefix when a download is canceled or fails.
- **HIGH (3):**
  - `SS-QA-002` — `api.ts` binds REST (`:5506`), WebSocket (`:5505`, `origin: "*"`), and OSC (`:5505`) to `0.0.0.0` with no password by default.
  - `SS-QA-003` — `volatileMedia.ts:137-155` reuses existing files by filename + byte-size equality alone and has no per-file copy error handling.
  - `SS-QA-004` — `pptConvert.ts:125` unconditionally calls `$ppt.Quit()` on Windows PowerPoint COM, closing the user's already-open PowerPoint presentations.
- **MEDIUM (5):** `SS-QA-005` (unbounded `arrayBuffer()` / TOCTOU race / unguarded `statSync` in `apiMediaDownloads.ts`), `SS-QA-006` (non-string `action` crash & `returnDataObj` leak in `api.ts`), `SS-QA-007` (`YouTube.svelte` null guard & stale `playbackStarted`), `SS-QA-008` (missing fetch timeouts & dead `isLoadingIds` in `playerHelper.ts`), `SS-QA-009` (prod `npm audit` 2 High / 8 Moderate).
- **LOW (2):** `SS-QA-010` (Windows reserved names in `sanitizeVideoFilename`, missing `--` before `yt-dlp` URL, macOS AppleScript backslash escaping), `SS-QA-011` (pre-existing 118 `svelte-check` errors).

---

## Workflow Verification Results

| Workflow | Automated Tests | Live / Manual | Status |
| --- | --- | --- | --- |
| WF-001 Startup & Crash Logging | PASS (unit) | Not run | Partially verified |
| WF-002 Show/Folder CRUD & Reorder | PASS | Not run | Verified (logic) |
| WF-003 Local & Volatile Media Drop | PASS | Not run | Open HIGH defect (`SS-QA-003`) |
| WF-004 YouTube Download & Cancel | PASS (helpers) | Not run | **BLOCKED — CRITICAL `SS-QA-001`** |
| WF-005 PowerPoint Import & Cancel | PASS (mocked) | Not run | Open HIGH defect (`SS-QA-004`) |
| WF-006 Playback, Scrub, Audio, Subtitles | PASS (helpers) | Not run | Needs manual Output audio smoke test |
| WF-007 Right-Bar Output & Clear All | None | Not run | Untested in automation |
| WF-008 Delete All Slides + Undo | PASS | Not run | Verified (logic) |
| WF-009 REST/WS/OSC API (`add_media_slides`) | PASS (downloads) | Not run | Open HIGH defect (`SS-QA-002`) |
| WF-010 Build & Packaging | PASS (`build`) | Prior build `-b` | Build verified; installer not rebuilt |

---

## Code Coverage & Functional Coverage

- **Code Coverage:** Line/branch coverage instrumentation (`@vitest/coverage-v8`) is not yet installed; exact line-coverage percentage is **unavailable**.
- **Functional Workflow Coverage:** 9 of 10 registered workflows have automated unit/workflow test coverage; 1 (`WF-007`) has none; live Electron GUI, Output audio, real `yt-dlp` download, and real PowerPoint/LibreOffice conversions remain manual.

---

## Findings Summary

- **New Findings:** 11 (`SS-QA-001` through `SS-QA-011`; full details in `qa/known-issues.md`).
- **Previously Identified Findings:** None (initial review).
- **Resolved Findings:** None in this review (8 historical defects recorded in `qa/regression-register.md` as `REG-001`–`REG-008`).
- **Outstanding Findings:** 11 (1 Critical, 3 High, 5 Medium, 2 Low).

---

## Untested or Unverified Functionality

- Live Electron GUI startup, window layout, and `PreviewControlBar.svelte` interactions (`WF-001`, `WF-007`).
- Live YouTube/Vimeo Output window audio and caption rendering (`WF-006`).
- Real `yt-dlp` + `ffmpeg` subprocess execution and cancellation (`WF-004`).
- Real LibreOffice / Microsoft PowerPoint COM conversion (`WF-005`).
- Live Express/Socket.IO/OSC network requests against `api.ts` (`WF-009`).
- Clean Windows installer smoke test and upgrade test (`WF-010`).
- Remaining unreviewed modules listed in `qa/review-history.md` (`videoPlayer.ts`, `pptMediaExtract.ts`, `crashLogging.ts`, `cloud/`, `updater.ts`, `servers.ts`).

---

## Changes Made to the QA/QC Framework

1. Created persistent `/qa/` documentation suite (9 core docs + this initial report).
2. Added cross-platform automated QA runner `scripts/qa/run-qa.mjs` and npm scripts (`qa`, `qa:quick`, `qa:unit`, `qa:workflow`, `qa:regression`, `qa:readiness`) in `package.json`.
3. Added GitHub Actions CI workflow `.github/workflows/qa.yml` (PR `quick`, `main` `readiness`, weekly schedule, manual dispatch, artifact uploads).
4. Added 14 new isolated multi-step workflow tests in `src/frontend/components/helpers/qaWorkflows.test.ts` and `src/electron/utils/qaWorkflows.test.ts`.

---

## Recommended Corrective Actions (Priority Order)

1. **[BLOCKER — `SS-QA-001`]** Fix `cleanupPartialFiles` in `src/electron/utils/youtubeDownload.ts` to match exact stem boundaries (or isolate downloads in a temp subfolder) and add a regression test proving unrelated sibling `.mp4`/`.vtt` files survive cancel/failure.
2. **[HIGH — `SS-QA-004`]** Guard `$ppt.Quit()` in `src/electron/output/ppt/pptConvert.ts:125` so open user PowerPoint presentations are never closed.
3. **[HIGH — `SS-QA-003`]** Add content-hash comparison and per-file `try/catch` recovery to `copyMediaFilesToFolder` in `src/electron/utils/volatileMedia.ts`.
4. **[HIGH — `SS-QA-002`]** Default REST/WS/OSC listeners in `src/electron/utils/api.ts` to `127.0.0.1` unless LAN access + password are explicitly enabled.
5. **[MEDIUM — `SS-QA-005`–`SS-QA-009`]** Stream-cap HTTP downloads, validate `typeof data.action === "string"`, add timeouts to `playerHelper.ts`, harden `YouTube.svelte`, and update `tar`/`music-metadata`.

---

## Deployment Recommendation

**NO GO**

Release-blocking defect **`SS-QA-001` (CRITICAL)** can permanently delete unrelated user `.mp4`/`.vtt`/`.srt` files in `Documents` if a YouTube download is canceled or fails. Fix `SS-QA-001` (and ideally `SS-QA-002`–`SS-QA-004`), add its regression test, re-run `npm run qa:readiness`, and perform the manual Output audio smoke test before deploying.
