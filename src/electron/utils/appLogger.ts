// Rotating file logger for SimpleShow runtime and crash diagnostics.
// Deliberately free of Electron imports so it can be unit tested in plain Node.

import fs from "fs"
import path from "path"

export type LogLevel = "INFO" | "WARN" | "ERROR" | "FATAL"
export type LogSource = "main" | "renderer" | "output"

export interface LogEntry {
    level: LogLevel
    source: LogSource | string
    message: string
    details?: string
    time?: Date
}

export interface RotatingLoggerOptions {
    /** Folder that holds the log files (created on demand). */
    directory: string
    /** Base file name. Default "simpleshow.log". */
    fileName?: string
    /** Rotate when the active file would grow past this size. Default 5 MB. */
    maxBytes?: number
    /** Number of rotated files kept (simpleshow.log.1 .. .N). Default 5. */
    maxFiles?: number
}

export const DEFAULT_LOG_FILE = "simpleshow.log"
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024
export const DEFAULT_MAX_FILES = 5

const LEVELS: LogLevel[] = ["INFO", "WARN", "ERROR", "FATAL"]
const MAX_MESSAGE_LENGTH = 8000

const REDACTED = "[REDACTED]"
// key=value / key: value / "key": "value" pairs whose key looks secret
const SECRET_PAIR = /(["']?\b(?:password|passwd|pwd|pass|token|access[_-]?token|refresh[_-]?token|id[_-]?token|secret|client[_-]?secret|api[_-]?key|apikey|authorization|auth|cookie|session[_-]?id|private[_-]?key)\b["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&}]+)/gi
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi
const URL_CREDENTIALS = /(\/\/[^\s/:@]+:)([^\s/@]+)(@)/g

/** Remove passwords, tokens and other secrets from a string before it is written to disk. */
export function redactSecrets(text: string): string {
    if (!text) return text
    try {
        return text
            .replace(BEARER, (_m, scheme: string) => scheme + " " + REDACTED)
            .replace(SECRET_PAIR, (_m, prefix: string, value: string) => {
                if (value.includes(REDACTED)) return prefix + value
                const quote = value.startsWith('"') ? '"' : value.startsWith("'") ? "'" : ""
                return prefix + quote + REDACTED + quote
            })
            .replace(URL_CREDENTIALS, (_m, a: string, _b: string, c: string) => a + REDACTED + c)
    } catch {
        return text
    }
}

function oneLine(text: string): string {
    return text.replace(/\r\n|\r|\n/g, " \\n ")
}

/** Format one structured log line: "<ISO time> [LEVEL] [source] message | details" */
export function formatLogLine(entry: LogEntry): string {
    const time = (entry.time instanceof Date && !isNaN(entry.time.getTime()) ? entry.time : new Date()).toISOString()
    const level = LEVELS.includes(entry.level) ? entry.level : "INFO"
    const source = String(entry.source || "main").replace(/[^\w.:-]/g, "") || "main"
    let message = typeof entry.message === "string" ? entry.message : safeStringify(entry.message)
    let details = entry.details === undefined || entry.details === null ? "" : typeof entry.details === "string" ? entry.details : safeStringify(entry.details)

    message = redactSecrets(message)
    details = redactSecrets(details)
    if (message.length > MAX_MESSAGE_LENGTH) message = message.slice(0, MAX_MESSAGE_LENGTH) + " ...(truncated)"
    if (details.length > MAX_MESSAGE_LENGTH) details = details.slice(0, MAX_MESSAGE_LENGTH) + " ...(truncated)"

    let line = time + " [" + level + "] [" + source + "] " + oneLine(message)
    if (details) line += " | " + oneLine(details)
    return line + "\n"
}

export function safeStringify(value: unknown): string {
    if (value === undefined) return ""
    if (value === null) return "null"
    if (typeof value === "string") return value
    if (value instanceof Error) return (value.stack || value.name + ": " + value.message) ?? String(value)
    try {
        const seen = new WeakSet()
        return JSON.stringify(value, (_k, v) => {
            if (typeof v === "object" && v !== null) {
                if (seen.has(v)) return "[Circular]"
                seen.add(v)
            }
            if (typeof v === "bigint") return v.toString()
            return v
        }) ?? String(value)
    } catch {
        try {
            return String(value)
        } catch {
            return "[unprintable]"
        }
    }
}

/** Describe an unknown thrown value as message + stack. */
export function describeError(err: unknown): { message: string; details?: string } {
    if (err instanceof Error) return { message: err.message || err.name || "Error", details: err.stack }
    if (err && typeof err === "object" && ("message" in (err as any) || "stack" in (err as any))) {
        const e = err as any
        return { message: String(e.message ?? "Error"), details: e.stack ? String(e.stack) : undefined }
    }
    return { message: safeStringify(err) }
}

export class RotatingFileLogger {
    readonly directory: string
    readonly filePath: string
    readonly maxBytes: number
    readonly maxFiles: number

    private pending: string[] = []
    private scheduled = false
    private disabled = false

    constructor(options: RotatingLoggerOptions) {
        this.directory = options.directory
        this.filePath = path.join(options.directory, options.fileName || DEFAULT_LOG_FILE)
        this.maxBytes = options.maxBytes && options.maxBytes > 0 ? options.maxBytes : DEFAULT_MAX_BYTES
        this.maxFiles = options.maxFiles !== undefined && options.maxFiles >= 0 ? Math.floor(options.maxFiles) : DEFAULT_MAX_FILES
    }

    /** Queue a line and write it soon (non-blocking). */
    write(line: string): void {
        try {
            if (this.disabled) return
            this.pending.push(line)
            if (this.scheduled) return
            this.scheduled = true
            setImmediate(() => this.flush())
        } catch {
            // never throw from logging
        }
    }

    /** Write a line immediately, after any queued lines, so crash entries reach disk before exit. */
    writeSync(line: string): void {
        try {
            if (this.disabled) return
            const lines = this.pending.splice(0)
            lines.push(line)
            this.appendLines(lines)
        } catch {
            // never throw from logging
        }
    }

    /** Write any queued lines now. */
    flush(): void {
        this.scheduled = false
        try {
            if (!this.pending.length) return
            const lines = this.pending.splice(0)
            this.appendLines(lines)
        } catch {
            // never throw from logging
        }
    }

    private ensureDirectory(): boolean {
        try {
            if (!fs.existsSync(this.directory)) fs.mkdirSync(this.directory, { recursive: true })
            return true
        } catch {
            return false
        }
    }

    private currentSize(): number {
        try {
            return fs.statSync(this.filePath).size
        } catch {
            return 0
        }
    }

    private rotatedPath(index: number): string {
        return this.filePath + "." + index
    }

    /** Shift simpleshow.log -> .1 -> .2 ... and drop anything past maxFiles. */
    rotate(): void {
        try {
            if (this.maxFiles <= 0) {
                try {
                    fs.unlinkSync(this.filePath)
                } catch {}
                return
            }
            const oldest = this.rotatedPath(this.maxFiles)
            if (fs.existsSync(oldest)) fs.unlinkSync(oldest)
            for (let i = this.maxFiles - 1; i >= 1; i--) {
                const from = this.rotatedPath(i)
                if (fs.existsSync(from)) fs.renameSync(from, this.rotatedPath(i + 1))
            }
            if (fs.existsSync(this.filePath)) fs.renameSync(this.filePath, this.rotatedPath(1))
        } catch {
            // if rotation fails, keep appending to the current file
        }
    }

    private appendLines(lines: string[]): void {
        if (!lines.length) return
        if (!this.ensureDirectory()) return

        // group lines so a rotation happens between lines, never inside one
        let size = this.currentSize()
        let batch = ""
        for (const line of lines) {
            const bytes = Buffer.byteLength(line, "utf8")
            if (size > 0 && size + bytes > this.maxBytes) {
                if (batch) {
                    fs.appendFileSync(this.filePath, batch, "utf8")
                    batch = ""
                }
                this.rotate()
                size = this.currentSize()
            }
            batch += line
            size += bytes
        }
        if (batch) fs.appendFileSync(this.filePath, batch, "utf8")
    }
}

// ----- GLOBAL LOGGER -----

let logger: RotatingFileLogger | null = null
let earlyBuffer: { line: string; sync: boolean }[] = []

/** Start the global logger in <directory>. Lines logged before this are written now. */
export function initAppLogger(directory: string, options: Omit<RotatingLoggerOptions, "directory"> = {}): RotatingFileLogger | null {
    try {
        logger = new RotatingFileLogger({ directory, ...options })
        const early = earlyBuffer
        earlyBuffer = []
        for (const item of early) {
            if (item.sync) logger.writeSync(item.line)
            else logger.write(item.line)
        }
        return logger
    } catch {
        return null
    }
}

export function getAppLogger(): RotatingFileLogger | null {
    return logger
}

export function getLogsDirectory(): string | null {
    return logger?.directory ?? null
}

/** Write a log entry. ERROR/FATAL entries are written synchronously. Never throws. */
export function logEvent(level: LogLevel, source: LogSource | string, message: string, details?: unknown, options: { sync?: boolean } = {}): void {
    try {
        const line = formatLogLine({ level, source, message, details: details === undefined ? undefined : typeof details === "string" ? details : safeStringify(details) })
        const sync = options.sync || level === "ERROR" || level === "FATAL"
        if (!logger) {
            if (earlyBuffer.length < 500) earlyBuffer.push({ line, sync })
            return
        }
        if (sync) logger.writeSync(line)
        else logger.write(line)
    } catch {
        // never throw from logging
    }
}

export const logInfo = (source: LogSource | string, message: string, details?: unknown) => logEvent("INFO", source, message, details)
export const logWarn = (source: LogSource | string, message: string, details?: unknown) => logEvent("WARN", source, message, details)
export const logErrorLine = (source: LogSource | string, message: string, details?: unknown) => logEvent("ERROR", source, message, details)
export const logFatal = (source: LogSource | string, message: string, details?: unknown) => logEvent("FATAL", source, message, details, { sync: true })

/** Flush queued lines (e.g. right before quitting). */
export function flushAppLogger(): void {
    try {
        logger?.flush()
    } catch {}
}
