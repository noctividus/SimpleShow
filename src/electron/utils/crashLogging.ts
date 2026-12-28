// Crash, freeze and error capture for SimpleShow.
// Writes to the rotating log in <userData>/logs/simpleshow.log and keeps local crash dumps.

import type { BrowserWindow, WebContents } from "electron"
import { app, crashReporter } from "electron"
import fs from "fs"
import path from "path"
import { describeError, flushAppLogger, getLogsDirectory, initAppLogger, logErrorLine, logEvent, logFatal, logInfo, logWarn, safeStringify } from "./appLogger"
import type { LogLevel, LogSource } from "./appLogger"

export const LOGS_FOLDER_NAME = "logs"

let installed = false
let quitLogged = false

export function logsDirectory(): string {
    return path.join(app.getPath("userData"), LOGS_FOLDER_NAME)
}

/** Start the file logger and the local (non-uploading) crash reporter. Call as early as possible. */
export function startLogging(): void {
    if (installed) return
    installed = true

    try {
        initAppLogger(logsDirectory())
    } catch {}

    // Local minidumps only: nothing is uploaded anywhere.
    try {
        crashReporter.start({ uploadToServer: false, compress: true })
    } catch (err) {
        logWarn("main", "crashReporter.start failed", describeError(err).message)
    }

    let crashDumps = "unknown"
    try {
        crashDumps = app.getPath("crashDumps")
    } catch {}

    logInfo("main", "SimpleShow starting", {
        version: safeAppVersion(),
        platform: process.platform,
        arch: process.arch,
        osRelease: safeOsRelease(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        pid: process.pid,
        logs: getLogsDirectory(),
        crashDumps
    })

    installProcessHooks()
    installAppHooks()
}

function safeAppVersion(): string {
    try {
        return app.getVersion()
    } catch {
        return "unknown"
    }
}

function safeOsRelease(): string {
    try {
        return require("os").release()
    } catch {
        return "unknown"
    }
}

function onUncaughtException(err: Error, origin: string): void {
    const d = describeError(err)
    logFatal("main", "Uncaught exception (" + origin + "): " + d.message, d.details)
    // Adding a listener stops Node from exiting. Keep the previous behaviour: if nothing else
    // handles it (the existing error_log.json handler is only installed in production, after load),
    // report it and exit like Node would.
    const others = process.listeners("uncaughtException").filter((l) => l !== onUncaughtException)
    if (!others.length) {
        console.error("Uncaught exception:", err)
        flushAppLogger()
        process.exit(1)
    }
}

function installProcessHooks(): void {
    process.on("uncaughtException", onUncaughtException)

    process.on("unhandledRejection", (reason) => {
        const d = describeError(reason)
        logErrorLine("main", "Unhandled promise rejection: " + d.message, d.details)
    })

    process.on("exit", (code) => {
        logQuit("process exit code " + code)
    })
}

function logQuit(reason: string): void {
    if (quitLogged) return
    quitLogged = true
    logInfo("main", "SimpleShow quitting (" + reason + ")")
    flushAppLogger()
}

function installAppHooks(): void {
    app.on("before-quit", () => logQuit("before-quit"))
    app.on("will-quit", () => logQuit("will-quit"))

    app.on("render-process-gone", (_event, webContents, details) => {
        const role = describeWebContents(webContents)
        const level: LogLevel = details?.reason === "clean-exit" ? "INFO" : "FATAL"
        logEvent(level, "main", "Renderer process gone: " + role, { reason: details?.reason, exitCode: details?.exitCode }, { sync: true })
    })

    app.on("child-process-gone", (_event, details) => {
        const level: LogLevel = details?.reason === "clean-exit" ? "INFO" : "ERROR"
        logEvent(level, "main", "Child process gone: " + (details?.type || "unknown") + (details?.name ? " (" + details.name + ")" : ""), { reason: details?.reason, exitCode: details?.exitCode, serviceName: details?.serviceName }, { sync: level !== "INFO" })
    })

    app.on("browser-window-created", (_event, window) => attachWindowLogging(window))
}

const attached = new WeakSet<WebContents>()

/** Log freezes (unresponsive) and recoveries (responsive) for a window, with its role. */
export function attachWindowLogging(window: BrowserWindow): void {
    try {
        const contents = window.webContents
        if (!contents || attached.has(contents)) return
        attached.add(contents)

        let unresponsiveAt = 0
        contents.on("unresponsive", () => {
            unresponsiveAt = Date.now()
            logWarn(roleSource(window), "Window became unresponsive: " + describeWindow(window))
        })
        contents.on("responsive", () => {
            const seconds = unresponsiveAt ? ((Date.now() - unresponsiveAt) / 1000).toFixed(1) + "s" : "unknown"
            unresponsiveAt = 0
            logInfo(roleSource(window), "Window responsive again: " + describeWindow(window), "unresponsive for " + seconds)
        })
        contents.on("did-fail-load", (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
            if (!isMainFrame || errorCode === -3) return // -3 = aborted
            logErrorLine(roleSource(window), "Window failed to load: " + describeWindow(window), { errorCode, errorDescription, url: stripQuery(validatedURL) })
        })
        window.once("closed", () => {
            if (unresponsiveAt) logWarn("main", "Window closed while unresponsive: " + describeWindowSafe(window))
        })
    } catch {
        // never break window creation because of logging
    }
}

function stripQuery(url: string): string {
    try {
        return String(url || "").split("?")[0]
    } catch {
        return ""
    }
}

function describeWindowSafe(window: BrowserWindow): string {
    try {
        return "id=" + window.id
    } catch {
        return "unknown window"
    }
}

/** Human readable window role, e.g. "main", "output:<id>", "loading". */
export function describeWindow(window: BrowserWindow): string {
    try {
        const role = windowRole(window)
        let title = ""
        try {
            title = window.getTitle()
        } catch {}
        return role + " (id=" + window.id + (title ? ', title="' + title + '"' : "") + ")"
    } catch {
        return describeWindowSafe(window)
    }
}

function describeWebContents(contents: WebContents): string {
    try {
        const { BrowserWindow: BW } = require("electron")
        const win = BW.fromWebContents(contents)
        if (win) return describeWindow(win)
        return "webContents id=" + contents.id + " " + stripQuery(contents.getURL())
    } catch {
        return "unknown webContents"
    }
}

function windowRole(window: BrowserWindow): string {
    try {
        const index = require("..")
        if (index.mainWindow && window === index.mainWindow) return "main"
    } catch {}
    try {
        const { OutputHelper } = require("../output/OutputHelper")
        for (const output of OutputHelper.getAllOutputs()) {
            if (output.window === window) return "output:" + output.id + (output.name ? " " + output.name : "")
            if (output.captureWindow === window) return "output-capture:" + output.id
        }
    } catch {}
    try {
        const url = window.webContents.getURL()
        if (url.includes("loading.html")) return "loading"
    } catch {}
    return "window"
}

function roleSource(window: BrowserWindow): LogSource {
    try {
        return windowRole(window).startsWith("output") ? "output" : "main"
    } catch {
        return "main"
    }
}

// ----- RENDERER MESSAGES -----

export interface RendererLogMessage {
    level?: LogLevel
    source?: LogSource
    message?: string
    details?: string
}

const LEVELS: LogLevel[] = ["INFO", "WARN", "ERROR", "FATAL"]
const SOURCES: LogSource[] = ["main", "renderer", "output"]

// second line of defence against a flooding renderer
let windowStart = Date.now()
let windowCount = 0
let dropped = 0
const MAX_RENDERER_LINES_PER_10S = 200

/** Handle a log line forwarded from a renderer process over IPC. */
export function receiveRendererLog(data: RendererLogMessage | undefined): void {
    try {
        if (!data || typeof data !== "object") return
        const now = Date.now()
        if (now - windowStart > 10000) {
            if (dropped) logWarn("main", "Dropped " + dropped + " renderer log lines (rate limit)")
            dropped = 0
            windowCount = 0
            windowStart = now
        }
        windowCount++
        if (windowCount > MAX_RENDERER_LINES_PER_10S) {
            dropped++
            return
        }

        const level = LEVELS.includes(data.level as LogLevel) ? (data.level as LogLevel) : "INFO"
        const source = SOURCES.includes(data.source as LogSource) ? (data.source as LogSource) : "renderer"
        const message = typeof data.message === "string" ? data.message : safeStringify(data.message)
        if (!message) return
        const details = data.details === undefined ? undefined : typeof data.details === "string" ? data.details : safeStringify(data.details)
        logEvent(level, source, message, details)
    } catch {}
}

/** Mirror an entry from the existing error_log.json logger into the rotating log. */
export function mirrorErrorLog(log: any, key: string): void {
    try {
        if (!log) return
        const source: LogSource = key === "main" ? "main" : "renderer"
        const details = [log.source ? "source: " + log.source : "", log.stack ? String(log.stack) : ""].filter(Boolean).join(" | ")
        logErrorLine(source, (log.type ? log.type + ": " : "") + String(log.message ?? ""), details || undefined)
    } catch {}
}

/** Create the logs folder if needed and return its path (for "Open Logs Folder"). */
export function ensureLogsDirectory(): string {
    const dir = getLogsDirectory() || logsDirectory()
    try {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    } catch {}
    return dir
}
