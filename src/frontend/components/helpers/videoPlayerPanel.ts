import { formatMediaTime, getMediaRemaining, getMediaTiming, type MediaTiming } from "./slideMediaDuration"

export { formatMediaTime }

function toNumber(value: unknown): number {
    if (value === null || value === undefined || value === "") return NaN
    return typeof value === "number" ? value : Number(value)
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value))
}

export type TrimSource = { fromTime?: unknown; toTime?: unknown } | null | undefined

/**
 * Pick the in/out points that apply to a playing video.
 * The playing entry (slide item trim, or the trim copied when the video started) wins,
 * then the saved media settings for the file.
 */
export function resolvePlayerTrim(playing: TrimSource, stored: TrimSource): { fromTime: number | undefined; toTime: number | undefined } {
    const pick = (key: "fromTime" | "toTime"): number | undefined => {
        const own = toNumber(playing?.[key])
        if (Number.isFinite(own)) return own
        const saved = toNumber(stored?.[key])
        return Number.isFinite(saved) ? saved : undefined
    }
    return { fromTime: pick("fromTime"), toTime: pick("toTime") }
}

/** Seconds as a percentage (0-100) of the full duration. */
export function timeToPercent(time: unknown, duration: unknown): number {
    const dur = toNumber(duration)
    const t = toNumber(time)
    if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(t)) return 0
    return clamp((t / dur) * 100, 0, 100)
}

export type PlayerMarker = {
    kind: "in" | "out"
    time: number
    /** position on the bar, 0-100 */
    percent: number
    label: string
    /** label centre position, 0-100, kept away from the bar edges */
    labelPercent: number
}

export type PlayerMarkers = {
    visible: boolean
    inPercent: number
    outPercent: number
    markers: PlayerMarker[]
}

/**
 * Keep a centred label inside the bar. halfWidth is half the label width as a percentage of the bar.
 */
export function clampLabelPercent(percent: number, halfWidth = 7): number {
    const half = clamp(halfWidth, 0, 50)
    return clamp(percent, half, 100 - half)
}

/** Rough half width of a time label ("1:25") as a percentage of a bar of the given pixel width. */
export function estimateLabelHalfWidth(label: string, barWidth: number): number {
    if (!Number.isFinite(barWidth) || barWidth <= 0) return 7
    const px = (label || "").length * 6.2 + 4
    return clamp((px / 2 / barWidth) * 100, 2, 50)
}

/**
 * In/out markers for the scrub bar.
 * Shown whenever an in point (fromTime > 0) and/or an out point (0 < toTime < duration) is set;
 * then both markers are drawn (the unset one sits at 0:00 or at the full duration).
 */
export function getPlayerMarkers(duration: unknown, fromTime?: unknown, toTime?: unknown, barWidth = 0): PlayerMarkers {
    const dur = toNumber(duration)
    const none: PlayerMarkers = { visible: false, inPercent: 0, outPercent: 100, markers: [] }
    if (!Number.isFinite(dur) || dur <= 0) return none

    const timing = getMediaTiming(dur, fromTime, toTime)
    if (!timing) return none

    const from = toNumber(fromTime)
    const to = toNumber(toTime)
    const hasIn = Number.isFinite(from) && from > 0 && from < dur
    const hasOut = Number.isFinite(to) && to > 0 && to < dur && to > timing.inTime
    if (!hasIn && !hasOut) return none

    const inPercent = timeToPercent(timing.inTime, dur)
    const outPercent = timeToPercent(timing.outTime, dur)
    const inLabel = formatMediaTime(timing.inTime)
    const outLabel = formatMediaTime(timing.outTime)

    let inLabelPercent = clampLabelPercent(inPercent, estimateLabelHalfWidth(inLabel, barWidth))
    let outLabelPercent = clampLabelPercent(outPercent, estimateLabelHalfWidth(outLabel, barWidth))

    // push labels apart when the markers are close together
    const gap = estimateLabelHalfWidth(inLabel, barWidth) + estimateLabelHalfWidth(outLabel, barWidth) + 1
    if (outLabelPercent - inLabelPercent < gap) {
        const middle = (inLabelPercent + outLabelPercent) / 2
        inLabelPercent = middle - gap / 2
        outLabelPercent = middle + gap / 2
        const inHalf = estimateLabelHalfWidth(inLabel, barWidth)
        const outHalf = estimateLabelHalfWidth(outLabel, barWidth)
        if (inLabelPercent < inHalf) {
            outLabelPercent += inHalf - inLabelPercent
            inLabelPercent = inHalf
        }
        if (outLabelPercent > 100 - outHalf) {
            inLabelPercent -= outLabelPercent - (100 - outHalf)
            outLabelPercent = 100 - outHalf
        }
        inLabelPercent = clampLabelPercent(inLabelPercent, inHalf)
        outLabelPercent = clampLabelPercent(outLabelPercent, outHalf)
    }

    return {
        visible: true,
        inPercent,
        outPercent,
        markers: [
            { kind: "in", time: timing.inTime, percent: inPercent, label: inLabel, labelPercent: inLabelPercent },
            { kind: "out", time: timing.outTime, percent: outPercent, label: outLabel, labelPercent: outLabelPercent }
        ]
    }
}

export type PlayerTimes = {
    elapsed: string
    remaining: string
    progressPercent: number
    timing: MediaTiming | null
}

/**
 * Elapsed = current position from the start of the file.
 * Remaining = time until the out point (or the end of the file), never below 0:00.
 * Live streams show LIVE for both.
 */
export function getPlayerTimes(duration: unknown, currentTime: unknown, fromTime?: unknown, toTime?: unknown, isLive = false): PlayerTimes {
    if (isLive) return { elapsed: "LIVE", remaining: "LIVE", progressPercent: 0, timing: null }

    const dur = toNumber(duration)
    const current = toNumber(currentTime)
    const time = Number.isFinite(current) && current > 0 ? current : 0
    const validDuration = Number.isFinite(dur) && dur > 0 ? dur : 0

    const elapsedSeconds = validDuration ? Math.min(time, validDuration) : time
    const timing = getMediaTiming(validDuration, fromTime, toTime)
    const remainingSeconds = timing ? getMediaRemaining(timing, time) : Math.max(0, validDuration - time)

    return {
        elapsed: formatMediaTime(elapsedSeconds),
        remaining: formatMediaTime(remainingSeconds),
        progressPercent: timeToPercent(elapsedSeconds, validDuration),
        timing
    }
}

/** Where Restart jumps to: the in point when one is set, otherwise the start. */
export function getRestartTime(duration: unknown, fromTime?: unknown, toTime?: unknown): number {
    const timing = getMediaTiming(duration, fromTime, toTime)
    if (timing) return timing.inTime
    const from = toNumber(fromTime)
    return Number.isFinite(from) && from > 0 ? from : 0
}

/** Current position, advanced between state updates while playing (state.at is epoch ms). */
export function interpolateTime(currentTime: unknown, at: unknown, paused: boolean, now = Date.now()): number {
    const current = toNumber(currentTime)
    const time = Number.isFinite(current) && current > 0 ? current : 0
    const stamp = toNumber(at)
    if (paused || !Number.isFinite(stamp) || stamp <= 0) return time
    return time + clamp((now - stamp) / 1000, 0, 1)
}

/** Volume readout: "MUTED" when muted, otherwise a percentage such as "85%". */
export function getVolumeLabel(percent: unknown, muted: boolean): string {
    if (muted) return "MUTED"
    const value = toNumber(percent)
    return Math.round(Number.isFinite(value) && value > 0 ? value : 0) + "%"
}
