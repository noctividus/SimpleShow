#!/usr/bin/env node
/**
 * SimpleShow Automated QA/QC Entry Point
 *
 * Modes:
 *   --mode=quick       Electron tsc + Vitest unit tests + accidental secret scan
 *   --mode=unit        Vitest unit tests
 *   --mode=workflow    Multi-step workflow tests
 *   --mode=regression  Confirmed-defect regression test suite
 *   --mode=full        Electron tsc + svelte-check baseline gate + unit tests + secret scan + prod audit summary + production build
 *   --mode=readiness   Full mode + /qa/ framework verification + build artifact verification
 *
 * Options:
 *   --report-dir=<dir> Write JSON and Markdown automated summary artifacts to <dir>
 *   --svelte-max=<n>   Override maximum allowed svelte-check error baseline (default: 118)
 */

import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, "..", "..")

const DEFAULT_SVELTE_ERROR_BASELINE = 118

const WORKFLOW_TEST_FILES = [
    "src/frontend/components/helpers/qaWorkflows.test.ts",
    "src/electron/utils/qaWorkflows.test.ts",
    "src/electron/utils/youtubeDownload.test.ts",
    "src/electron/utils/volatileMedia.test.ts",
    "src/electron/utils/apiMediaDownloads.test.ts",
    "src/electron/output/ppt/pptConvert.test.ts",
    "src/electron/data/importJobs.test.ts",
    "src/frontend/components/show/showFolders.test.ts",
    "src/frontend/components/helpers/deleteAllSlides.test.ts",
    "src/frontend/components/helpers/deleteAllSlidesAction.test.ts",
    "src/frontend/components/helpers/onlinePlayback.test.ts"
]

const REGRESSION_TEST_FILES = [
    "src/frontend/components/helpers/subtitleToggle.test.ts",
    "src/frontend/components/helpers/onlinePlayback.test.ts",
    "src/frontend/components/helpers/deleteAllSlides.test.ts",
    "src/frontend/components/helpers/deleteAllSlidesAction.test.ts",
    "src/frontend/utils/importProgress.test.ts",
    "src/electron/utils/volatileMedia.test.ts",
    "src/electron/utils/youtubeDownload.test.ts",
    "src/electron/utils/apiMediaDownloads.test.ts",
    "src/frontend/components/show/showFolders.test.ts",
    "src/electron/output/ppt/pptConvert.test.ts",
    "src/frontend/components/helpers/qaWorkflows.test.ts",
    "src/electron/utils/qaWorkflows.test.ts"
]

const REQUIRED_QA_DOCS = [
    "qa/README.md",
    "qa/architecture.md",
    "qa/requirements.md",
    "qa/workflow-register.md",
    "qa/test-matrix.md",
    "qa/deployment-checklist.md",
    "qa/known-issues.md",
    "qa/regression-register.md",
    "qa/review-history.md"
]

function parseArgs(argv) {
    const opts = { mode: "full", reportDir: "", svelteMax: DEFAULT_SVELTE_ERROR_BASELINE }
    for (const arg of argv) {
        if (arg.startsWith("--mode=")) opts.mode = arg.slice(7).trim()
        else if (arg.startsWith("--report-dir=")) opts.reportDir = arg.slice(13).trim()
        else if (arg.startsWith("--svelte-max=")) {
            const n = Number(arg.slice(13))
            if (Number.isFinite(n) && n >= 0) opts.svelteMax = n
        }
    }
    return opts
}

function runCmd(command, args, label) {
    const started = Date.now()
    const isWin = process.platform === "win32"
    const res = spawnSync(command, args, {
        cwd: ROOT,
        encoding: "utf8",
        shell: isWin,
        maxBuffer: 20 * 1024 * 1024
    })
    const durationMs = Date.now() - started
    return {
        label,
        command: [command, ...args].join(" "),
        exitCode: res.status ?? (res.error ? 1 : 0),
        stdout: res.stdout || "",
        stderr: res.stderr || "",
        error: res.error ? String(res.error.message || res.error) : "",
        durationMs
    }
}

// High-confidence accidental secret patterns (pure Node, zero external deps)
const SECRET_PATTERNS = [
    { name: "GitHub Classic PAT", regex: /\bghp_[A-Za-z0-9]{36}\b/g },
    { name: "GitHub Fine-Grained PAT", regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
    { name: "AWS Access Key ID", regex: /\bAKIA[0-9A-Z]{16}\b/g },
    { name: "Private Key Block", regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
    { name: "Slack Token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
    { name: "OpenAI/Stripe Secret Key", regex: /\bsk-(?:live|proj|ant)-[A-Za-z0-9_-]{20,}\b/g }
]

const SCAN_DIRS = ["src", "scripts", "config", "docs", "qa", ".github"]
const SCAN_EXTS = new Set([".ts", ".js", ".mjs", ".cjs", ".svelte", ".json", ".yaml", ".yml", ".md", ".html", ".css"])

function walkFiles(dir, out = []) {
    if (!fs.existsSync(dir)) return out
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "build" || entry.name.startsWith("dist-")) continue
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walkFiles(full, out)
        else if (SCAN_EXTS.has(path.extname(entry.name).toLowerCase())) out.push(full)
    }
    return out
}

function runSecretScan() {
    const started = Date.now()
    const hits = []
    let scanned = 0
    for (const relDir of SCAN_DIRS) {
        const files = walkFiles(path.join(ROOT, relDir))
        for (const file of files) {
            scanned++
            const text = fs.readFileSync(file, "utf8")
            const lines = text.split(/\r?\n/)
            lines.forEach((line, idx) => {
                if (line.includes("qa-secret-ignore") || line.includes("AKIAIOSFODNN7EXAMPLE") || line.includes("AKIAI44QH8DHBEXAMPLE")) return
                for (const pat of SECRET_PATTERNS) {
                    pat.regex.lastIndex = 0
                    if (pat.regex.test(line)) {
                        hits.push({
                            file: path.relative(ROOT, file).replace(/\\/g, "/"),
                            line: idx + 1,
                            pattern: pat.name
                        })
                    }
                }
            })
        }
    }
    const durationMs = Date.now() - started
    return {
        name: "secret-scan",
        blocking: true,
        passed: hits.length === 0,
        durationMs,
        summary: hits.length === 0 ? `0 secrets detected across ${scanned} files` : `${hits.length} potential secret(s) detected`,
        details: hits
    }
}

function runElectronTsc() {
    const res = runCmd("npm", ["exec", "--offline", "--", "tsc", "--noEmit", "--p", "config/typescript/tsconfig.electron.json"], "electron-tsc")
    return {
        name: "electron-tsc",
        blocking: true,
        passed: res.exitCode === 0,
        durationMs: res.durationMs,
        summary: res.exitCode === 0 ? "0 TypeScript errors (Electron)" : `Electron tsc failed (exit ${res.exitCode})`,
        details: res.exitCode === 0 ? [] : (res.stdout + "\n" + res.stderr).trim().split(/\r?\n/).slice(0, 30)
    }
}

function runSvelteCheck(maxErrors) {
    const res = runCmd("npm", ["run", "test:svelte"], "svelte-check")
    const combined = res.stdout + "\n" + res.stderr
    const m = combined.match(/svelte-check found (\d+) errors?, (\d+) warnings?(?:, and (\d+) hints?)?/i)
    const errors = m ? Number(m[1]) : -1
    const warnings = m ? Number(m[2]) : -1
    const hints = m && m[3] ? Number(m[3]) : -1
    const passed = errors >= 0 && errors <= maxErrors
    return {
        name: "svelte-check",
        blocking: true,
        passed,
        durationMs: res.durationMs,
        summary: errors >= 0 ? `${errors} errors (baseline <= ${maxErrors}), ${warnings} warnings, ${hints} hints` : `Could not parse svelte-check output (exit ${res.exitCode})`,
        metrics: { errors, warnings, hints, baselineMax: maxErrors }
    }
}

function runVitest(label, files = []) {
    const args = ["exec", "--", "vitest", "run", "--config", "config/testing/vitest.config.ts", ...files]
    const res = runCmd("npm", args, label)
    const combined = res.stdout + "\n" + res.stderr
    const filesMatch = combined.match(/Test Files\s+(.+)/)
    const testsMatch = combined.match(/Tests\s+(.+)/)
    return {
        name: label,
        blocking: true,
        passed: res.exitCode === 0,
        durationMs: res.durationMs,
        summary: [filesMatch?.[1]?.trim(), testsMatch?.[1]?.trim()].filter(Boolean).join(" | ") || `exit ${res.exitCode}`,
        details: res.exitCode === 0 ? [] : combined.trim().split(/\r?\n/).slice(-30)
    }
}

function runProdAudit() {
    const res = runCmd("npm", ["audit", "--omit=dev", "--json"], "npm-audit-prod")
    let vulns = null
    try {
        const parsed = JSON.parse(res.stdout)
        vulns = parsed.metadata?.vulnerabilities || null
    } catch {}
    const summary = vulns
        ? `critical=${vulns.critical || 0}, high=${vulns.high || 0}, moderate=${vulns.moderate || 0}, low=${vulns.low || 0} (total=${vulns.total || 0})`
        : `audit unavailable or offline (exit ${res.exitCode})`
    return {
        name: "npm-audit-prod",
        blocking: false,
        passed: true,
        durationMs: res.durationMs,
        summary,
        metrics: vulns
    }
}

function runProdBuild() {
    const res = runCmd("npm", ["run", "build"], "prod-build")
    const electronEntry = fs.existsSync(path.join(ROOT, "build", "electron", "index.js"))
    const frontendEntry = fs.existsSync(path.join(ROOT, "public", "build", "bundle.js")) || fs.existsSync(path.join(ROOT, "public", "build", "index.html")) || fs.existsSync(path.join(ROOT, "build", "electron", "preload.js"))
    const passed = res.exitCode === 0 && electronEntry
    return {
        name: "prod-build",
        blocking: true,
        passed,
        durationMs: res.durationMs,
        summary: passed ? `Production build succeeded (electron entry verified, frontend=${frontendEntry})` : `Production build failed (exit ${res.exitCode}, electronEntry=${electronEntry})`,
        details: passed ? [] : (res.stdout + "\n" + res.stderr).trim().split(/\r?\n/).slice(-25)
    }
}

function verifyQaDocs() {
    const started = Date.now()
    const missing = REQUIRED_QA_DOCS.filter((rel) => !fs.existsSync(path.join(ROOT, rel)))
    const reportsDir = path.join(ROOT, "qa", "reports")
    const reports = fs.existsSync(reportsDir) ? fs.readdirSync(reportsDir).filter((f) => f.endsWith(".md")) : []
    if (!reports.length) missing.push("qa/reports/*.md")
    return {
        name: "qa-docs-check",
        blocking: true,
        passed: missing.length === 0,
        durationMs: Date.now() - started,
        summary: missing.length === 0 ? `All ${REQUIRED_QA_DOCS.length} QA docs + ${reports.length} report(s) present` : `Missing: ${missing.join(", ")}`,
        details: missing
    }
}

function getGitMeta() {
    const sha = runCmd("git", ["rev-parse", "--short", "HEAD"], "git-sha").stdout.trim() || "unknown"
    const branch = runCmd("git", ["rev-parse", "--abbrev-ref", "HEAD"], "git-branch").stdout.trim() || "unknown"
    return { sha, branch }
}

function main() {
    const opts = parseArgs(process.argv.slice(2))
    const validModes = ["quick", "unit", "workflow", "regression", "full", "readiness"]
    if (!validModes.includes(opts.mode)) {
        console.error(`Unknown mode: ${opts.mode}. Valid modes: ${validModes.join(", ")}`)
        process.exit(2)
    }

    const startedAt = new Date().toISOString()
    const git = getGitMeta()
    console.log(`[SimpleShow QA] mode=${opts.mode} branch=${git.branch} commit=${git.sha}`)

    const results = []
    const run = (fn) => {
        const r = fn()
        results.push(r)
        const tag = r.passed ? (r.blocking ? "PASS" : "INFO") : "FAIL"
        console.log(`  [${tag}] ${r.name} (${(r.durationMs / 1000).toFixed(1)}s): ${r.summary}`)
        if (!r.passed && r.details?.length) {
            for (const line of r.details.slice(0, 15)) console.log(`    | ${typeof line === "string" ? line : JSON.stringify(line)}`)
        }
    }

    if (opts.mode === "quick") {
        run(runElectronTsc)
        run(() => runVitest("unit-tests"))
        run(runSecretScan)
    } else if (opts.mode === "unit") {
        run(() => runVitest("unit-tests"))
    } else if (opts.mode === "workflow") {
        run(() => runVitest("workflow-tests", WORKFLOW_TEST_FILES))
    } else if (opts.mode === "regression") {
        run(() => runVitest("regression-tests", REGRESSION_TEST_FILES))
    } else if (opts.mode === "full" || opts.mode === "readiness") {
        run(runElectronTsc)
        run(() => runSvelteCheck(opts.svelteMax))
        run(() => runVitest("unit-tests"))
        run(runSecretScan)
        run(runProdAudit)
        run(runProdBuild)
        if (opts.mode === "readiness") {
            run(verifyQaDocs)
        }
    }

    const blockingFailures = results.filter((r) => r.blocking && !r.passed)
    const overallPassed = blockingFailures.length === 0
    const summaryObj = {
        repository: "SimpleShow",
        mode: opts.mode,
        branch: git.branch,
        commit: git.sha,
        startedAt,
        finishedAt: new Date().toISOString(),
        overallPassed,
        blockingFailures: blockingFailures.map((r) => r.name),
        checks: results
    }

    if (opts.reportDir) {
        const outDir = path.resolve(ROOT, opts.reportDir)
        fs.mkdirSync(outDir, { recursive: true })
        fs.writeFileSync(path.join(outDir, "qa-summary.json"), JSON.stringify(summaryObj, null, 2) + "\n", "utf8")
        const mdLines = [
            `# SimpleShow Automated QA Summary (${opts.mode})`,
            "",
            `- **Branch:** ${git.branch}`,
            `- **Commit:** ${git.sha}`,
            `- **Finished:** ${summaryObj.finishedAt}`,
            `- **Result:** ${overallPassed ? "PASS" : "FAIL"}`,
            "",
            "| Check | Blocking | Status | Duration | Summary |",
            "| --- | --- | --- | --- | --- |",
            ...results.map((r) => `| ${r.name} | ${r.blocking ? "Yes" : "No"} | ${r.passed ? (r.blocking ? "PASS" : "INFO") : "FAIL"} | ${(r.durationMs / 1000).toFixed(1)}s | ${r.summary} |`)
        ]
        fs.writeFileSync(path.join(outDir, "qa-summary.md"), mdLines.join("\n") + "\n", "utf8")
        console.log(`[SimpleShow QA] Reports written to ${outDir}`)
    }

        const failList = blockingFailures.map((r) => r.name).join(", ")
    console.log(`[SimpleShow QA] Overall: ${overallPassed ? "PASS" : "FAIL (" + failList + ")"}`)
    process.exit(overallPassed ? 0 : 1)
}

main()
