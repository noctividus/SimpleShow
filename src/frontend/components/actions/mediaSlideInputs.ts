// Parsing helpers for the add_media_slides API: YouTube/Vimeo URLs, in/out timestamps and payload normalization.

import { getUrlTimestamp } from "../drawer/player/playerHelper"
import { parseOnlineVideoInput, type OnlineVideoRef } from "../helpers/onlineVideoInput"

export type { OnlineVideoRef }

export type MediaSlideInput = {
    /** The media source as given: a local path, file:// URL, http(s) URL or YouTube/Vimeo URL. */
    source: string
    fromTime?: number
    toTime?: number
    title?: string
    /** Set when the source is a YouTube/Vimeo URL. */
    online?: OnlineVideoRef
}

export type AddMediaSlidesDefaults = {
    fromTime?: unknown
    toTime?: unknown
    title?: unknown
    name?: unknown
}

const firstDefined = (...values: unknown[]) => values.find((value) => value !== undefined && value !== null && value !== "")

/**
 * Parse an in/out point given as seconds (86, 86.5, "86", "86s") or a timestamp ("1:26", "01:26", "1:02:03").
 * Returns undefined for missing or invalid values.
 */
export function parseMediaTime(value: unknown): number | undefined {
    if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : undefined
    if (typeof value !== "string") return undefined

    const text = value.trim().toLowerCase()
    if (!text) return undefined

    if (/^\d+(\.\d+)?s?$/.test(text)) return Number(text.replace(/s$/, ""))

    const parts = text.split(":")
    if (parts.length < 2 || parts.length > 3) return undefined
    if (!parts.every((part, i) => (i === 0 ? /^\d+$/ : /^\d{1,2}(\.\d+)?$/).test(part.trim()))) return undefined

    const numbers = parts.map((part) => Number(part.trim()))
    if (numbers.slice(1).some((n) => n >= 60)) return undefined
    return numbers.reduce((total, n) => total * 60 + n, 0)
}

/** Detect a YouTube/Vimeo URL (bare IDs and local paths are not treated as online videos). */
export function parseOnlineVideoUrl(value: string): OnlineVideoRef | null {
    const text = (value || "").trim()
    if (!text || !/^(https?:\/\/|\/\/|(www\.|m\.|music\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|player\.vimeo\.com)(\/|$|\?))/i.test(text)) return null
    return parseOnlineVideoInput(text)
}

const cleanSource = (value: string) => value.trim().replace(/^"(.*)"$/, "$1")

function sourceOf(entry: any): string {
    if (typeof entry === "string") return cleanSource(entry)
    if (!entry || typeof entry !== "object") return ""
    const value = firstDefined(entry.path, entry.url, entry.src, entry.file)
    return typeof value === "string" ? cleanSource(value) : ""
}

/**
 * Normalize the requested media (paths / images / files / items) into ordered entries.
 * Accepts plain strings and structured objects ({ path | url, fromTime, toTime, title }).
 * Top-level fromTime / toTime / title act as defaults for entries that do not set their own.
 * For YouTube/Vimeo URLs, a ?t= / &start= / #t= timestamp is used as fromTime when none is given.
 */
export function normalizeMediaSlideInputs(data: AddMediaSlidesDefaults & { paths?: unknown; images?: unknown; files?: unknown; items?: unknown }): MediaSlideInput[] {
    const raw = data.paths ?? data.images ?? data.files ?? data.items
    const list: any[] = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/\r?\n/) : []

    const defaultFrom = parseMediaTime(data.fromTime)
    const defaultTo = parseMediaTime(data.toTime)
    const defaultTitleRaw = firstDefined(data.title)
    const defaultTitle = typeof defaultTitleRaw === "string" ? defaultTitleRaw.trim() : ""

    const result: MediaSlideInput[] = []
    for (const entry of list) {
        const source = sourceOf(entry)
        if (!source) continue

        const structured = entry && typeof entry === "object" ? entry : {}
        const online = parseOnlineVideoUrl(source) || undefined

        let fromTime = parseMediaTime(structured.fromTime) ?? defaultFrom
        if (fromTime === undefined && online) {
            const urlTime = getUrlTimestamp(source)
            if (urlTime > 0) fromTime = urlTime
        }
        const toTime = parseMediaTime(structured.toTime) ?? defaultTo

        const titleRaw = firstDefined(structured.title, structured.name)
        const title = (typeof titleRaw === "string" ? titleRaw.trim() : "") || defaultTitle

        result.push({
            source,
            ...(fromTime !== undefined ? { fromTime } : {}),
            ...(toTime !== undefined ? { toTime } : {}),
            ...(title ? { title } : {}),
            ...(online ? { online } : {})
        })
    }
    return result
}

/** Apply in/out points to a slide's media item, the same fields VideoTrim.svelte writes (0 / missing values are left unset). */
export function applyMediaTiming<T extends { fromTime?: number; toTime?: number }>(item: T, fromTime?: number, toTime?: number): T {
    if (typeof fromTime === "number" && fromTime > 0) item.fromTime = fromTime
    if (typeof toTime === "number" && toTime > 0 && (fromTime === undefined || toTime > fromTime)) item.toTime = toTime
    return item
}
