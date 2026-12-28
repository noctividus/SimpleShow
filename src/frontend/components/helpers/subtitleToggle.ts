// Subtitles / captions on/off (right-bar media controls "Subtitles" button).
//
// Subtitles are OFF by default for every video: local videos (embedded or added
// .vtt/.srt tracks), YouTube and Vimeo. A saved subtitle choice (media[path].subtitle)
// only picks WHICH track is shown once subtitles are turned on; it never turns them on.
//
// The on/off state is kept per video path for this session only (never saved), so
// every app start begins with subtitles off.
//
// Main window: reads the `subtitlesEnabled` store directly.
// Output windows: the main window copies the state into every playingVideoState
// entry (field `subtitles`), which is already sent to the output windows.
import { get, writable, type Writable } from "svelte/store"
import { playingVideoState } from "../../stores"

export type SubtitlesEnabledState = { [path: string]: boolean }

export const subtitlesEnabled: Writable<SubtitlesEnabledState> = writable({})

/** True only when subtitles were explicitly turned on for this video. */
export function areSubtitlesEnabled(state: SubtitlesEnabledState | null | undefined, path: string | null | undefined): boolean {
    if (!state || !path) return false
    return state[path] === true
}

/** Next on/off state after a toggle (default off). */
export function nextSubtitlesState(current: unknown): boolean {
    return current !== true
}

type TrackLike = { lang?: string } | null | undefined
type MediaLike = { subtitle?: string; tracks?: TrackLike[] } | null | undefined

/**
 * Language id of the local subtitle track to show, or "" for none.
 * Off -> always "". On -> the saved choice if it still exists, otherwise the first track.
 */
export function subtitleLanguageToShow(enabled: boolean, entry: MediaLike): string {
    if (!enabled) return ""
    const tracks = Array.isArray(entry?.tracks) ? entry!.tracks!.filter((t) => !!t && typeof t.lang === "string" && t.lang) : []
    const chosen = typeof entry?.subtitle === "string" ? entry!.subtitle! : ""
    if (chosen && (!tracks.length || tracks.some((t) => t!.lang === chosen))) return chosen
    return tracks[0]?.lang || ""
}

/** Split a playingVideoState key "<path>_<outputId>" the same way the right bar does. */
export function pathFromVideoStateKey(key: string): string {
    const sep = key.lastIndexOf("_")
    return sep !== -1 ? key.slice(0, sep) : key
}

/**
 * Output windows: is subtitles on for this video according to the synced playing state?
 * Uses the entry for this output when there is one, otherwise any entry for the path.
 */
export function syncedSubtitlesOn(states: { [key: string]: { subtitles?: boolean } | undefined } | null | undefined, path: string | null | undefined, outputId?: string | null): boolean {
    if (!states || !path) return false
    if (outputId) {
        const exact = states[`${path}_${outputId}`]
        if (exact) return exact.subtitles === true
    }
    return Object.keys(states).some((key) => pathFromVideoStateKey(key) === path && states[key]?.subtitles === true)
}

/**
 * Whether subtitles should be shown for a video in the current window.
 * currentWindow is null in the main window, "output"/"media" in output windows.
 */
export function subtitlesOnForWindow(currentWindow: string | null | undefined, enabledState: SubtitlesEnabledState | null | undefined, states: { [key: string]: { subtitles?: boolean } | undefined } | null | undefined, path: string | null | undefined, outputId?: string | null): boolean {
    if (!path) return false
    if (!currentWindow) return areSubtitlesEnabled(enabledState, path)
    return syncedSubtitlesOn(states, path, outputId)
}

/** Copy the on/off state into playingVideoState entries (returns true if anything changed). */
export function applySubtitlesToVideoStates<T extends { subtitles?: boolean }>(states: { [key: string]: T }, enabledState: SubtitlesEnabledState): boolean {
    let changed = false
    for (const key of Object.keys(states || {})) {
        const entry = states[key]
        if (!entry) continue
        const on = areSubtitlesEnabled(enabledState, pathFromVideoStateKey(key))
        if (entry.subtitles !== on) {
            entry.subtitles = on
            changed = true
        }
    }
    return changed
}

function pushToPlayingState() {
    const enabledState = get(subtitlesEnabled)
    playingVideoState.update((states) => {
        applySubtitlesToVideoStates(states as any, enabledState)
        return states
    })
}

/** Turn subtitles on or off for one video (main window). */
export function setSubtitlesEnabled(path: string, on: boolean) {
    if (!path) return
    subtitlesEnabled.update((state) => ({ ...state, [path]: !!on }))
    pushToPlayingState()
}

/** Toggle subtitles for one video (main window). Returns the new state. */
export function toggleSubtitles(path: string): boolean {
    if (!path) return false
    const next = nextSubtitlesState(get(subtitlesEnabled)[path])
    setSubtitlesEnabled(path, next)
    return next
}

// ---------------------------------------------------------------- online players

/**
 * Extract the YouTube IFrame API widgetid from an embed iframe's src URL.
 * Hardcoding id: 1 fails whenever more than one YouTube iframe has been created.
 */
export function extractYouTubeWidgetId(iframeSrc: string | null | undefined): number {
    if (typeof iframeSrc !== "string" || !iframeSrc) return 1
    try {
        const parsed = new URL(iframeSrc)
        const raw = parsed.searchParams.get("widgetid")
        const num = raw !== null ? Number(raw) : NaN
        if (Number.isInteger(num) && num > 0) return num
    } catch {
        // ignore invalid URL
    }
    return 1
}

/**
 * Choose the best caption track from YouTube's tracklist, preferring English
 * and always falling back to { languageCode: 'en' } when the tracklist has not populated yet.
 */
export function pickYouTubeCaptionTrack(tracklist: unknown): { languageCode: string } {
    if (Array.isArray(tracklist) && tracklist.length) {
        const valid = tracklist.filter((t: any) => t && typeof t.languageCode === "string" && t.languageCode.trim())
        const english = valid.find((t: any) => t.languageCode.toLowerCase() === "en" || t.languageCode.toLowerCase().startsWith("en-"))
        if (english) return { languageCode: english.languageCode }
        if (valid[0]) return { languageCode: valid[0].languageCode }
    }
    return { languageCode: "en" }
}

/**
 * Build a YouTube IFrame API postMessage command targeting a specific widgetid.
 */
export function youtubeCommandMessage(func: string, args: unknown[] = [], widgetId: number = 1): string {
    return JSON.stringify({ event: "command", func, args, id: widgetId, channel: "widget" })
}

async function getYouTubeIframe(player: any): Promise<HTMLIFrameElement | null> {
    try {
        return typeof player?.getIframe === "function" ? await player.getIframe() : null
    } catch {
        return null
    }
}

function postToIframe(iframe: HTMLIFrameElement | null, widgetId: number, func: string, args: unknown[] = []) {
    try {
        iframe?.contentWindow?.postMessage(youtubeCommandMessage(func, args, widgetId), "*")
    } catch {}
}

/** Turn YouTube captions on or off on a running player. */
export async function applyYouTubeCaptions(player: any, enabled: boolean) {
    if (!player) return
    const iframe = await getYouTubeIframe(player)
    const widgetId = extractYouTubeWidgetId(iframe?.src)

    if (enabled) {
        try {
            if (typeof player.loadModule === "function") {
                await player.loadModule("captions")
                await player.loadModule("cc")
            }
        } catch {}
        postToIframe(iframe, widgetId, "loadModule", ["captions"])
        postToIframe(iframe, widgetId, "loadModule", ["cc"])

        let list: unknown = null
        try {
            if (typeof player.getOption === "function") {
                list = await player.getOption("captions", "tracklist")
                if (!Array.isArray(list) || !list.length) list = await player.getOption("cc", "tracklist")
            }
        } catch {}

        const track = pickYouTubeCaptionTrack(list)
        try {
            if (typeof player.setOption === "function") {
                await player.setOption("captions", "track", track)
                await player.setOption("cc", "track", track)
            }
        } catch {}
        postToIframe(iframe, widgetId, "setOption", ["captions", "track", track])
        postToIframe(iframe, widgetId, "setOption", ["cc", "track", track])
    } else {
        try {
            if (typeof player.setOption === "function") {
                await player.setOption("captions", "track", {})
                await player.setOption("cc", "track", {})
            }
        } catch {}
        postToIframe(iframe, widgetId, "setOption", ["captions", "track", {}])
        postToIframe(iframe, widgetId, "setOption", ["cc", "track", {}])
        try {
            if (typeof player.unloadModule === "function") {
                await player.unloadModule("captions")
                await player.unloadModule("cc")
            }
        } catch {}
        postToIframe(iframe, widgetId, "unloadModule", ["captions"])
        postToIframe(iframe, widgetId, "unloadModule", ["cc"])
    }
}

/** Turn Vimeo text tracks on or off on a running player. */
export async function applyVimeoCaptions(player: any, enabled: boolean) {
    if (!player) return
    try {
        if (!enabled) {
            await player.disableTextTrack?.()
            return
        }
        const tracks = (await player.getTextTracks?.()) || []
        const track = Array.isArray(tracks) ? tracks.find((t: any) => t?.language) : null
        if (track) await player.enableTextTrack?.(track.language, track.kind)
    } catch {}
}
