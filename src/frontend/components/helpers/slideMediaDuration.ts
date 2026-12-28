import type { Item, Media, Slide, SlideData } from "../../../types/Show"
import { audioExtensions, presentationExtensions, videoExtensions } from "../../values/extensions"

function getExtension(path: string): string {
    if (typeof path !== "string") return ""
    const clean = path.startsWith("http://") || path.startsWith("https://") ? path.split(/[?#]/)[0] : path
    if (clean.indexOf(".") < 0) return clean.startsWith("freeshow-protected://") ? "mp4" : clean
    return clean.substring(clean.lastIndexOf(".") + 1).toLowerCase()
}

function getMediaType(extension: string): string {
    const ext = (extension || "").toLowerCase()
    if (ext === "pdf") return "pdf"
    if (presentationExtensions.includes(ext)) return "ppt"
    if (audioExtensions.includes(ext)) return "audio"
    if (videoExtensions.includes(ext) || extension.startsWith("freeshow-protected://")) return "video"
    return "image"
}

export type SlideMediaKind = "video" | "audio"

export type SlideMediaSource = {
    kind: SlideMediaKind
    path: string
    /** YouTube/Vimeo slide item */
    player?: { type: "youtube" | "vimeo"; id: string }
    fromTime?: number
    toTime?: number
}

export type MediaTiming = {
    inTime: number
    outTime: number
    total: number
}

export type SlideMediaLabels = {
    left: string
    right: string
    playing: boolean
}

function toNumber(value: unknown): number {
    if (value === null || value === undefined || value === "") return NaN
    return typeof value === "number" ? value : Number(value)
}

/** Format seconds as M:SS (e.g. 0:00, 1:35), or H:MM:SS from one hour up. */
export function formatMediaTime(seconds: number): string {
    let value = toNumber(seconds)
    if (!Number.isFinite(value) || value < 0) value = 0
    // small epsilon avoids 1:34 for a value stored as 94.999999
    const whole = Math.floor(value + 1e-6)
    const hours = Math.floor(whole / 3600)
    const minutes = Math.floor((whole % 3600) / 60)
    const secs = whole % 60
    const ss = String(secs).padStart(2, "0")
    if (hours > 0) return hours + ":" + String(minutes).padStart(2, "0") + ":" + ss
    return minutes + ":" + ss
}

/**
 * Effective in/out points and trimmed length.
 * inTime: fromTime when >= 0 and < duration, otherwise 0.
 * outTime: toTime when > inTime and <= duration, otherwise duration.
 * Returns null when the duration is missing, zero or not finite.
 */
export function getMediaTiming(duration: unknown, fromTime?: unknown, toTime?: unknown): MediaTiming | null {
    const dur = toNumber(duration)
    if (!Number.isFinite(dur) || dur <= 0) return null

    const from = toNumber(fromTime)
    const inTime = Number.isFinite(from) && from >= 0 && from < dur ? from : 0

    const to = toNumber(toTime)
    const outTime = Number.isFinite(to) && to > inTime && to <= dur ? to : dur

    const total = outTime - inTime
    if (!(total > 0)) return null
    return { inTime, outTime, total }
}

/** Seconds left until the out point, never below 0 and never above the trimmed length. */
export function getMediaRemaining(timing: MediaTiming, currentTime: unknown): number {
    const current = toNumber(currentTime)
    const time = Number.isFinite(current) ? current : timing.inTime
    return Math.min(timing.total, Math.max(0, timing.outTime - time))
}

/** Title-bar texts: left "in to out", right "total Total" or, while playing, "remaining Remaining". */
export function getSlideMediaLabels(timing: MediaTiming | null, playback?: { playing: boolean; currentTime?: number } | null): SlideMediaLabels | null {
    if (!timing) return null
    const left = formatMediaTime(timing.inTime) + " to " + formatMediaTime(timing.outTime)
    if (playback?.playing) {
        return { left, right: formatMediaTime(getMediaRemaining(timing, playback.currentTime)) + " Remaining", playing: true }
    }
    return { left, right: formatMediaTime(timing.total) + " Total", playing: false }
}

function isVideoItem(item: Item | null | undefined): boolean {
    if (!item || item.type !== "media" || !item.src) return false
    if (item.player) return true
    return getMediaType(getExtension(item.src)) === "video"
}

function isAudioPath(path: string | undefined): boolean {
    if (!path) return false
    return getMediaType(getExtension(path)) === "audio"
}

function isVideoMedia(media: Media | null | undefined): boolean {
    if (!media) return false
    const path = media.path || media.id || ""
    if (!path) return false
    if (media.type === "video" || media.type === "player") return true
    return getMediaType(getExtension(path)) === "video"
}

/**
 * The video/audio a slide's title bar should describe.
 * Order: video media item on the slide, then a video background, then audio attached to the slide.
 */
export function getSlideMediaSource(slide: Slide | null | undefined, layoutSlide: SlideData | null | undefined, showMedia: { [key: string]: Media } | null | undefined, globalMedia: { [key: string]: { fromTime?: number; toTime?: number } } | null | undefined): SlideMediaSource | null {
    const items = Array.isArray(slide?.items) ? slide!.items : []
    const videoItem = items.find(isVideoItem)
    if (videoItem) {
        const path = videoItem.src || ""
        const global = globalMedia?.[path] || {}
        return {
            kind: "video",
            path,
            player: videoItem.player ? { type: videoItem.player.type, id: videoItem.player.id } : undefined,
            fromTime: videoItem.fromTime ?? global.fromTime,
            toTime: videoItem.toTime ?? global.toTime
        }
    }

    const background = layoutSlide?.background ? showMedia?.[layoutSlide.background] : null
    if (background && isVideoMedia(background)) {
        const path = background.path || background.id || ""
        const global = globalMedia?.[path] || {}
        return { kind: "video", path, fromTime: global.fromTime, toTime: global.toTime }
    }

    const audioIds = Array.isArray(layoutSlide?.audio) ? layoutSlide!.audio! : []
    for (const id of audioIds) {
        const audio = showMedia?.[id]
        const path = audio?.path || ""
        if (!path) continue
        if (audio?.type && audio.type !== "audio" && !isAudioPath(path)) continue
        const global = globalMedia?.[path] || {}
        return { kind: "audio", path, fromTime: global.fromTime, toTime: global.toTime }
    }

    return null
}

export type VideoPlaybackState = { currentTime?: number; duration?: number; paused?: boolean; isLive?: boolean; at?: number }

/**
 * Split a playingVideoState key ("<path>_<outputId>") into its path and output id.
 * Same rule as the right-bar player list: the output id is whatever follows the last "_".
 */
export function splitVideoStateKey(key: string): { path: string; outputId: string } {
    const sep = typeof key === "string" ? key.lastIndexOf("_") : -1
    if (sep === -1) return { path: key || "", outputId: "" }
    return { path: key.slice(0, sep), outputId: key.slice(sep + 1) }
}

function normalizeMediaPath(path: string): string {
    let value = path
    try {
        value = decodeURIComponent(value)
    } catch {}
    value = value.split("\\").join("/")
    // Windows paths and file URLs are case-insensitive
    if (/^[a-z]:\//i.test(value) || /^file:/i.test(value)) value = value.toLowerCase()
    return value
}

/** Whether a playingVideoState key belongs to a media path. */
export function videoStateKeyMatchesPath(key: string, path: string): boolean {
    if (!key || !path) return false
    if (key === path || key.startsWith(path + "_")) return true
    const keyPath = splitVideoStateKey(key).path
    if (keyPath === path) return true
    return normalizeMediaPath(keyPath) === normalizeMediaPath(path)
}

/** Find the playback state of a video path (keys are "<path>_<outputId>"), preferring one that is playing. */
export function findVideoPlayback(states: { [key: string]: VideoPlaybackState } | null | undefined, path: string): VideoPlaybackState | null {
    if (!states || !path) return null
    let fallback: VideoPlaybackState | null = null
    for (const [key, state] of Object.entries(states)) {
        if (!state) continue
        if (!videoStateKeyMatchesPath(key, path)) continue
        if (!state.paused) return state
        if (!fallback) fallback = state
    }
    return fallback
}

export type AudioPlaybackEntry = { paused?: boolean; isMic?: boolean; path?: string; audio?: { currentTime?: number; duration?: number; paused?: boolean } | null }

/** Find the playing audio entry for a path (keys may be "<path>" or "<path>::<index>"). */
export function findAudioPlayback(playing: { [key: string]: AudioPlaybackEntry } | null | undefined, path: string): AudioPlaybackEntry | null {
    if (!playing || !path) return null
    let fallback: AudioPlaybackEntry | null = null
    for (const [key, entry] of Object.entries(playing)) {
        if (!entry || entry.isMic) continue
        const entryPath = entry.path || (key.includes("::") ? key.slice(0, key.lastIndexOf("::")) : key)
        if (entryPath !== path && key !== path) continue
        const paused = entry.paused || entry.audio?.paused
        if (!paused) return entry
        if (!fallback) fallback = entry
    }
    return fallback
}

export type SlidePlaybackSnapshot = {
    playing: boolean
    currentTime: number
    duration: number
}

/**
 * Playback snapshot for a slide's media, used by the title-bar readout.
 * Videos: state from playingVideoState (item and background videos), position advanced
 * between state updates while playing, like the right-bar video player.
 * Audio: position read straight from the audio element.
 */
export function getSlidePlaybackSnapshot(source: SlideMediaSource | null | undefined, videoStates: { [key: string]: VideoPlaybackState } | null | undefined, audioPlaying: { [key: string]: AudioPlaybackEntry } | null | undefined, now = Date.now()): SlidePlaybackSnapshot {
    if (!source) return { playing: false, currentTime: 0, duration: 0 }

    if (source.kind === "audio") {
        const entry = findAudioPlayback(audioPlaying, source.path)
        const playing = !!entry && !entry.paused && !entry.audio?.paused
        const time = toNumber(entry?.audio?.currentTime)
        const duration = toNumber(entry?.audio?.duration)
        return { playing, currentTime: Number.isFinite(time) && time > 0 ? time : 0, duration: Number.isFinite(duration) && duration > 0 ? duration : 0 }
    }

    const state = findVideoPlayback(videoStates, source.path)
    const playing = !!state && !state.paused && !state.isLive
    const time = toNumber(state?.currentTime)
    let current = Number.isFinite(time) && time > 0 ? time : 0
    if (playing && state) {
        const stamp = toNumber(state.at)
        if (Number.isFinite(stamp) && stamp > 0) current += Math.min(1, Math.max(0, (now - stamp) / 1000))
    }
    const duration = toNumber(state?.duration)
    return { playing, currentTime: current, duration: Number.isFinite(duration) && duration > 0 ? duration : 0 }
}
