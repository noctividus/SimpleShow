// Online video playback helpers: duration lookup races, false live state,
// scrub thumb position when duration is unknown, and output mute before sync.

export type OnlineVideoMeta = { name?: string; duration?: number; isLive?: boolean } | null | undefined

/** A normal video with unknown duration is not a live stream. Only the metadata live flag is. */
export function isOnlineVideoLive(data: OnlineVideoMeta): boolean {
    return !!data?.isLive
}

/**
 * Scrub thumb position. When duration is unknown (0), a range input whose max is 0
 * clamps any positive value to the end. Keep the thumb at the start until duration is known.
 */
export function getScrubThumbValue(duration: unknown, liveTime: unknown, dragging: boolean, sliderValue: unknown): number {
    if (dragging) {
        const slider = Number(sliderValue)
        return Number.isFinite(slider) ? slider : 0
    }
    const dur = Number(duration)
    const time = Number(liveTime)
    if (!Number.isFinite(dur) || dur <= 0) return 0
    if (!Number.isFinite(time) || time <= 0) return 0
    return Math.min(time, dur)
}

export type OutputMuteInput = {
    currentWindow?: string | null
    /** True in the on-screen output window while it only draws frames rendered by the hidden capture surface */
    presenting?: boolean
    muted?: boolean
    muteSynced?: boolean
    playbackStarted?: boolean
}

/**
 * Safely extract a YouTube 11-character video ID from a raw ID or URL without throwing on empty/non-string input.
 */
export function normalizeYouTubeVideoId(id: unknown): string {
    if (typeof id !== "string") return ""
    const trimmed = id.trim()
    if (!trimmed) return ""
    const withoutList = trimmed.includes("?list") ? trimmed.slice(0, trimmed.indexOf("?list")) : trimmed
    return withoutList.slice(-11)
}

/**
 * Single-audio-stream rule for YouTube/Vimeo playback:
 * sound comes only from the player instance that renders the live output video, so the picture and the sound
 * are always the same player and cannot drift apart.
 * - Output windows and the hidden capture surface (currentWindow === "output") render the live output.
 *   When output_stream/NDI capture is on, a displayed output window stops rendering content and draws the
 *   capture surface's frames (presenting); that window has no player, and the capture surface's player is audible.
 *   The output window is hidden, not destroyed, while closed, so its player keeps playing.
 * - Everything in the main window stays muted: preview, mirrors, selector, stage, slides and the slide editor.
 * Until playback starts (or mute sync arrives) the output player stays muted; an explicit user mute always wins after sync.
 */
export function shouldMuteOnlineOutput(input: OutputMuteInput): boolean {
    if (input.currentWindow !== "output" || input.presenting) return true
    if (input.muteSynced) return !!input.muted
    return !input.playbackStarted
}
