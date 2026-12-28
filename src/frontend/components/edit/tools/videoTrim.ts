/** In/out point and editor playback helpers for video slide items (seconds). */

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

/** Clamp a scrub frame time so the very last millisecond of a video doesn't render a blank frame. */
export function resolveScrubFrameTime(time: number, duration: number): number {
    let t = Math.max(0, Number(time) || 0)
    if (duration > 0 && t >= duration - 0.05) t = Math.max(0, duration - 0.1)
    return t
}

/**
 * Decide where editor playback should start when Play is clicked:
 * if the playhead is outside [fromTime, toTime] or already at the out point,
 * jump to fromTime so the user auditions the exact trimmed segment.
 */
export function resolveEditorPlayStart(currentTime: number, fromTime: number, toTime: number, duration: number): number {
    const start = Math.max(0, Number(fromTime) || 0)
    const end = toTime > 0 ? toTime : duration > 0 ? duration : 0
    const cur = Math.max(0, Number(currentTime) || 0)
    if (cur < start - 0.05) return start
    if (end > 0 && cur >= end - 0.1) return start
    return cur
}

/** True when editor playback has reached or passed the clip's out point (or end of video). */
export function shouldStopAtOutPoint(currentTime: number, toTime: number, duration: number): boolean {
    const end = toTime > 0 ? toTime : duration > 0 ? duration : 0
    if (end <= 0) return false
    return (Number(currentTime) || 0) >= end - 0.05
}

/** Whether an online player (YouTube/Vimeo) needs to seek from currentTime to targetTime. */
export function shouldSeekOnlinePlayer(currentTime: number, targetTime: number, scrub: boolean): boolean {
    if (!Number.isFinite(targetTime) || targetTime < 0) return false
    if (!Number.isFinite(currentTime)) return true
    return Math.abs(currentTime - targetTime) >= (scrub ? 0.05 : 2)
}
