# SimpleShow QA/QC Framework

Persistent quality assurance, quality control, regression testing, and deployment readiness system for **SimpleShow** (Copper Cue).

## Quick Commands

Run from the repository root (works on Windows PowerShell 5.1, macOS, and Linux):

| Command | Purpose |
| --- | --- |
| `npm run qa:quick` | Fast validation: Electron `tsc --noEmit`, Vitest unit suite, accidental secret scan |
| `npm run qa` | Full automated QA/QC suite: Electron `tsc`, `svelte-check` baseline gate (`<= 118` errors), Vitest unit suite, secret scan, production `npm audit` summary, and `npm run build` |
| `npm run qa:unit` | Run all Vitest unit tests (`src/**/*.test.ts`) |
| `npm run qa:workflow` | Run multi-step workflow tests across Electron and frontend |
| `npm run qa:regression` | Run confirmed-defect regression tests |
| `npm run qa:readiness` | Full suite + verify `/qa/` docs and build artifacts |

To write JSON and Markdown automated summary artifacts without dirtying git:

```bash
node scripts/qa/run-qa.mjs --mode=readiness --report-dir=qa-artifacts
```

## Directory Map

- `qa/architecture.md` — Concise technical stack, entry points, storage, and external integrations.
- `qa/requirements.md` — Documented vs inferred requirements vs implemented behavior, plus flagged ambiguities.
- `qa/workflow-register.md` — Permanent workflow IDs (`WF-001`–`WF-010`) with preconditions, failure/recovery, tests, and verification status.
- `qa/test-matrix.md` — Requirements -> Workflows -> Components -> Tests -> Results traceability and gap list.
- `qa/deployment-checklist.md` — Clean install, upgrade, data preservation, external dependencies, backup/rollback, and smoke tests.
- `qa/known-issues.md` — Persistent findings register (`SS-QA-001`+) with severity, exact file/line evidence, and recommended fixes.
- `qa/regression-register.md` — Permanent log of confirmed defects and their associated regression tests.
- `qa/review-history.md` — Reviewed commit history and logical review progress register (reviewed vs unreviewed components).
- `qa/reports/` — Dated Deployment Readiness Reports.

## Tool Inventory

| Tool | Config / Script | Purpose |
| --- | --- | --- |
| TypeScript (`tsc`) | `config/typescript/tsconfig.electron.json` | Zero-error Electron main-process type check |
| `svelte-check` | `npm run test:svelte` | Frontend Svelte/TS check (tracked against baseline `<= 118` errors) |
| Vitest | `config/testing/vitest.config.ts` | Unit, workflow, and regression tests (`src/**/*.test.ts`) |
| Secret Scanner | `scripts/qa/run-qa.mjs` | Pure-Node scan for accidental keys/tokens in `src/`, `scripts/`, `config/`, `docs/`, `qa/`, `.github/` |
| `npm audit` | `npm audit --omit=dev --json` | Production dependency advisory summary |
| Vite + `tsc` | `npm run build` | Production frontend, server, and Electron build verification |
| Playwright | `config/testing/playwright.config.ts` | Desktop E2E tests (manual/local only; not run in headless CI yet) |
| GitHub Actions | `.github/workflows/qa.yml` | Automated PR (`quick`), `main` push (`readiness`), weekly schedule, and manual dispatch |

## Operating Rules for Reviewers

1. Read `qa/review-history.md`, `qa/known-issues.md`, `qa/workflow-register.md`, and the latest report before starting a review.
2. Never run SimpleShow or destructive tests against real user data (`%APPDATA%\freeshow` or `Documents\FreeShow`).
3. Keep QA/QC infrastructure changes separate from production application logic changes unless explicitly authorized.
4. Never report an unexecuted test as passing; distinguish verified execution from code inspection.
