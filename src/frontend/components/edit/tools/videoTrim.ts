/** In/out point helpers for video slide items (seconds). */

/** Parse "ss", "ss.s", "mm:ss", "mm:ss.s" or "hh:mm:ss" into seconds. Returns null when invalid. */
export function parseTimeInput(text: string): number | null {
    const value = (text || "").trim().replace(",", ".")
    if (!value) return null
    const parts = value.split(":")
    if (parts.length > 3 || parts.some((p) => !/^\d*(\.\d+)?$/.test(p) || p === "" || p === ".")) return null
    let seconds = 0
    for (const part of parts) seconds = seconds * 60 + Number(part)
    return Number.isFinite(seconds) ? Math.round(seconds * 10) / 10 : null
}

/** Format seconds as m:ss.s (or h:mm:ss.s). */
export function formatTime(seconds: number): string {
    const total = Math.max(0, Number(seconds) || 0)
    const hours = Math.floor(total / 3600)
    const minutes = Math.floor((total % 3600) / 60)
    const secs = total % 60
    const secText = (secs < 10 ? "0" : "") + (Math.round(secs * 10) / 10).toFixed(1)
    if (hours) return hours + ":" + (minutes < 10 ? "0" : "") + minutes + ":" + secText
    return minutes + ":" + secText
}

export type TrimPoints = { fromTime: number; toTime: number }

/** Keep in/out inside [0, duration], in before out (at least minGap apart). */
export function clampTrim(fromTime: number, toTime: number, duration: number, changed: "in" | "out" = "in", minGap = 0.1): TrimPoints {
    const max = duration > 0 ? duration : Math.max(fromTime, toTime, 0)
    let start = Math.max(0, Math.min(Number(fromTime) || 0, max))
    let end = toTime > 0 ? Math.min(toTime, max) : max
    if (end - start < minGap) {
        if (changed === "in") start = Math.max(0, end - minGap)
        else end = Math.min(max, start + minGap)
        if (end - start < minGap) {
            if (changed === "in") end = Math.min(max, start + minGap)
            else start = Math.max(0, end - minGap)
        }
    }
    return { fromTime: Math.round(start * 10) / 10, toTime: Math.round(end * 10) / 10 }
}
