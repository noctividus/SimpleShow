# SimpleShow Regression Register

Permanent log of confirmed defects and the automated tests protecting against their recurrence.

| Reg ID | Defect Summary | Confirmed In | Fixed In | Regression Test(s) | Status |
| --- | --- | --- | --- | --- | --- |
| REG-001 | YouTube captions failed when multiple players were mounted (hardcoded `widgetid: 1` and skipped setting track before captions module loaded); local videos lacked sibling `.vtt` loading. | Pre-`8e7dfdc5` | `8e7dfdc5` | `src/frontend/components/helpers/subtitleToggle.test.ts`, `src/electron/utils/youtubeDownload.test.ts` | Active (PASS) |
| REG-002 | Concurrent `getYouTubeData` calls returned `{ duration: 0 }`, causing SimpleShow to treat normal YouTube videos as `"Live"` and clamp the scrub bar thumb to the end. | `dist-test-2026-12-28-a` | `8e7dfdc5` | `src/frontend/components/helpers/onlinePlayback.test.ts`, `src/frontend/components/helpers/qaWorkflows.test.ts` | Active (PASS) |
| REG-003 | Output YouTube player started muted for autoplay and stayed silent when mute sync never arrived. | `dist-test-2026-12-28-a` | `8e7dfdc5` | `src/frontend/components/helpers/onlinePlayback.test.ts`, `src/frontend/components/helpers/qaWorkflows.test.ts` | Active (PASS) |
| REG-004 | Left-sidebar rewrite dropped right-click **Delete all slides** from sidebar show rows and slides window. | `dist-test-2026-12-27-k` | `8e7dfdc5` | `src/frontend/components/helpers/deleteAllSlides.test.ts`, `deleteAllSlidesAction.test.ts`, `src/frontend/components/helpers/qaWorkflows.test.ts` | Active (PASS) |
| REG-005 | PowerPoint import progress popup showed raw i18n keys (`popup.import_progress` and `actions.cancel`). | `dist-test-2026-12-28-a` | `8e7dfdc5` | `src/frontend/utils/importProgress.test.ts` | Active (PASS) |
| REG-006 | Dropping media from Windows Temp / USB / UNC paths created fragile references that broke after reboot or disconnect. | Pre-`8e7dfdc5` | `8e7dfdc5` | `src/electron/utils/volatileMedia.test.ts`, `src/electron/utils/qaWorkflows.test.ts` | Active (PASS) |
| REG-007 | Rebuilding trimmed show entries dropped shows out of their sidebar folders or lost manual drag order. | Pre-`8e7dfdc5` | `8e7dfdc5` | `src/frontend/components/show/showFolders.test.ts`, `src/frontend/components/helpers/qaWorkflows.test.ts` | Active (PASS) |
| REG-008 | Legacy binary `.ppt` files failed import without LibreOffice/PowerPoint conversion or clean cancel cleanup. | Pre-`8e7dfdc5` | `8e7dfdc5` | `src/electron/output/ppt/pptConvert.test.ts`, `src/electron/data/importJobs.test.ts`, `src/electron/utils/qaWorkflows.test.ts` | Active (PASS) |
| REG-009 | `cleanupPartialFiles` prefix match deletes unrelated user videos/subtitles (`SS-QA-001`). | `8e7dfdc5` | `2026-12-28` | `src/electron/utils/youtubeDownload.test.ts` | Active (PASS) |
| REG-010 | External API accepted unauthenticated requests by default; now requires labeled API keys (`SS-QA-002`). | `8e7dfdc5` | `2026-12-28` | `src/electron/utils/apiAuth.test.ts` | Active (PASS) |
| REG-011 | Windows PowerPoint COM conversion called `$ppt.Quit()` unconditionally, closing user decks (`SS-QA-004`). | `8e7dfdc5` | `2026-12-28` | `src/electron/output/ppt/pptConvert.test.ts` | Active (PASS) |
| REG-012 | `apiMediaDownloads` buffered responses in RAM, had TOCTOU filename race, and unguarded `statSync` (`SS-QA-005`). | `8e7dfdc5` | `2026-12-28` | `src/electron/utils/apiMediaDownloads.test.ts` | Active (PASS) |
