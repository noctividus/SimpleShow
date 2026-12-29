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
    /** True only for the live output preview in the main window (PreviewOutput), never style/scene/stage thumbnails */
    allowMirrorAudio?: boolean
    /** True when an external live output window is currently open ($outputDisplay) */
    outputDisplay?: boolean
    /** True when actively playing a video inside the slide editor (scrub mode, unpaused, main window) */
    editorAudible?: boolean
    currentWindow?: string | null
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
 * Single-audio-stream rule for YouTube/Vimeo playback (matches local video behavior):
 * local video audio is played by an Audio element in the main window, whether or not an output window is open.
 * - Output windows (currentWindow === "output") never play YouTube/Vimeo audio. They also do not receive playerVideos,
 *   so a streaming slide item there has no player at all; handing audio to them made playback silent while open.
 * - The main window's live preview mirror (allowMirrorAudio, set only by the main MultiOutputs preview) plays audio,
 *   whether or not an external output window is open.
 * - All other mirrors (style picker, scene preview, stage, output selector) and VideoShow previews stay muted.
 * - Once playback starts (or mute sync arrives), an unmuted audible host emits audio; an explicit user mute always wins after sync.
 */
export function shouldMuteOnlineOutput(input: OutputMuteInput): boolean {
    if (input.preview) return true
    if (input.editorAudible && !input.currentWindow) return !!input.muted

    const isMainPreviewAudioHost = !input.currentWindow && !!input.mirror && !!input.allowMirrorAudio
    if (!isMainPreviewAudioHost) return true

    if (input.muteSynced) return !!input.muted
    return !input.playbackStarted
}
