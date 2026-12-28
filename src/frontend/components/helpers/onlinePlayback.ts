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
    preview?: boolean
    mirror?: boolean
    currentWindow?: string | null
    muted?: boolean
    muteSynced?: boolean
    playbackStarted?: boolean
}

/**
 * YouTube/Vimeo audio is only allowed in the real output window.
 * The player starts muted (videoData.muted defaults to true) until playback state syncs.
 * If that sync never arrives, the output would stay silent even though the video plays.
 * After playback has started, an unsynced output is treated as unmuted.
 * Once sync arrives, the synced muted flag wins, including an explicit user mute.
 */
export function shouldMuteOnlineOutput(input: OutputMuteInput): boolean {
    if (input.preview || input.mirror || input.currentWindow !== "output") return true
    if (input.muteSynced) return !!input.muted
    return !input.playbackStarted
}
