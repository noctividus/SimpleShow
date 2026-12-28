// Renderer-side runtime logging: forwards errors and low-volume breadcrumbs to the
// main-process rotating log over IPC. Never throws.

import { get } from "svelte/store"
import { Main } from "../../types/IPC/Main"
import { currentWindow } from "../stores"

export type RendererLogLevel = "INFO" | "WARN" | "ERROR" | "FATAL"

const DEDUPE_WINDOW_MS = 10000
const MAX_PER_10S = 40
const MAX_TEXT = 4000

let installed = false
let sending = false

const recent = new Map<string, { first: number; suppressed: number }>()
let rateStart = Date.now()
let rateCount = 0
let rateDropped = 0

function source(): "renderer" | "output" {
    try {
        const w = get(currentWindow)
        return w === "output" || w === "media" ? "output" : "renderer"
    } catch {
        return "renderer"
    }
}

function text(value: unknown): string {
    if (value === undefined) return "undefined"
    if (value === null) return "null"
    if (typeof value === "string") return value
    if (value instanceof Error) return value.stack || value.name + ": " + value.message
    try {
        const seen = new WeakSet()
        return (
            JSON.stringify(value, (_k, v) => {
                if (typeof v === "object" && v !== null) {
                    if (seen.has(v)) return "[Circular]"
                    seen.add(v)
                }
                return v
            }) ?? String(value)
        )
    } catch {
        try {
            return String(value)
        } catch {
            return "[unprintable]"
        }
    }
}

function clip(s: string): string {
    return s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) + " ...(truncated)" : s
}

function send(level: RendererLogLevel, message: string, details?: string): void {
    try {
        const api = (window as any).api
        if (!api?.send) return
        sending = true
        api.send("MAIN", { channel: Main.RUNTIME_LOG, data: { level, source: source(), message: clip(message), details: details ? clip(details) : undefined } })
    } catch {
        // ignore
    } finally {
        sending = false
    }
}

/** Send a log line to the main-process log, deduplicated and rate limited. */
export function runtimeLog(level: RendererLogLevel, message: string, details?: unknown): void {
    try {
        if (!message) return
        const now = Date.now()
        const detailText = details === undefined ? undefined : text(details)

        // rate limit
        if (now - rateStart > 10000) {
            if (rateDropped) send("WARN", "Dropped " + rateDropped + " renderer log lines (rate limit)")
            rateDropped = 0
            rateCount = 0
            rateStart = now
        }

        // dedupe identical messages within the window
        const key = level + "|" + message
        const entry = recent.get(key)
        if (entry && now - entry.first < DEDUPE_WINDOW_MS) {
            entry.suppressed++
            return
        }
        if (entry && entry.suppressed) message += " (repeated " + entry.suppressed + "x)"
        recent.set(key, { first: now, suppressed: 0 })
        if (recent.size > 200) {
            for (const [k, v] of recent) if (now - v.first > DEDUPE_WINDOW_MS * 3) recent.delete(k)
        }

        rateCount++
        if (rateCount > MAX_PER_10S) {
            rateDropped++
            return
        }

        send(level, message, detailText)
    } catch {
        // never throw from logging
    }
}

/** Low-volume breadcrumb for lifecycle and user actions. */
export function breadcrumb(message: string, details?: unknown): void {
    runtimeLog("INFO", message, details)
}

/** Short file name from a path or URL, for breadcrumbs (avoids logging full folder paths). */
export function shortName(p: unknown): string {
    try {
        const s = String(p ?? "")
        return s.split(/[\\/]/).pop() || s
    } catch {
        return ""
    }
}

/** Hook window errors, unhandled rejections and console.error. Safe to call more than once. */
export function installRendererLogging(): void {
    if (installed || typeof window === "undefined") return
    installed = true

    try {
        window.addEventListener(
            "error",
            (event: ErrorEvent) => {
                // resource load errors (missing images etc.) have no message; skip them
                if (!event?.message && !event?.error) return
                const message = event?.message || text(event?.error)
                const where = event?.filename ? event.filename.split("/").pop() + ":" + event.lineno + ":" + event.colno : ""
                runtimeLog("ERROR", "window.onerror: " + message, [where, event?.error?.stack].filter(Boolean).join(" | ") || undefined)
            },
            true
        )

        window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
            const reason: any = event?.reason
            const message = reason?.message ? String(reason.message) : text(reason)
            runtimeLog("ERROR", "Unhandled promise rejection: " + message, reason?.stack ? String(reason.stack) : undefined)
        })

        const originalError = console.error.bind(console)
        console.error = (...args: unknown[]) => {
            originalError(...args)
            if (sending) return
            try {
                const message = args.map(text).join(" ")
                const stack = args.find((a) => a instanceof Error) as Error | undefined
                runtimeLog("ERROR", "console.error: " + message, stack?.stack && !message.includes(stack.stack) ? stack.stack : undefined)
            } catch {
                // ignore
            }
        }
    } catch {
        // ignore
    }
}
