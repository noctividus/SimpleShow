// Static cover art for YouTube/Vimeo videos on idle slide cards.
//
// Slide cards in the show sequence show a video's cover art instead of loading a
// live YouTube/Vimeo player, so a card sitting in the sequence never plays through
// the video. The slide editor (including in/out point scrubbing), the top-right
// output preview, player show previews and the real output windows (currentWindow
// "output" or "media") play the embedded players. The PDF export window stays static.
//
// YouTube/Vimeo frames at an arbitrary in point cannot be fetched without loading
// the stream, so online videos always show their cover art.

export type OnlineVideoInfo = { type?: string; id?: string; name?: string; thumbnail?: string } | null | undefined

/** True in a real output window, which must keep playing YouTube/Vimeo normally. */
export function isPlaybackWindow(currentWindow: string | null | undefined): boolean {
    return currentWindow === "output" || currentWindow === "media"
}

/**
 * True when a YouTube/Vimeo player should be replaced by static cover art:
 * on an idle slide card (poster requested by the caller), or in the PDF export window.
 */
export function shouldShowOnlineVideoPoster(currentWindow: string | null | undefined, poster = false): boolean {
    if (isPlaybackWindow(currentWindow)) return false
    return poster || currentWindow === "pdf"
}

export type OnlineVideoItemContext = {
    /** rendered inside an output (or mirror preview) with an output id */
    outputId?: string | null
    /** currentWindow store: null in the main window, "output" | "media" | "pdf" otherwise */
    currentWindow?: string | null
    /** slide editor */
    edit?: boolean
    /** preview rendering (slide cards, output mirrors, stage) */
    preview?: boolean
    /** small thumbnail rendering: slide cards in the show sequence, overlay thumbnails */
    miniPreview?: boolean
}

/** Idle slide card in the show sequence (or an overlay thumbnail): online videos stay static here. */
export function isIdleSlideCard(ctx: OnlineVideoItemContext): boolean {
    return !ctx.currentWindow && !ctx.outputId && !ctx.edit && !!ctx.preview && !!ctx.miniPreview
}

/**
 * Whether a YouTube/Vimeo slide item should render the live player.
 * Live in the slide editor, in output windows and in the top-right preview / stage.
 * Static (cover art) on idle slide cards and anywhere else in the main window that is not a preview.
 */
export function shouldPlayOnlineVideoItem(ctx: OnlineVideoItemContext): boolean {
    if (isIdleSlideCard(ctx)) return false
    if (ctx.edit && !ctx.currentWindow) return true
    return !!ctx.currentWindow || !!ctx.preview
}

function cleanYouTubeId(id: string): string {
    let value = id.trim()
    if (value.includes("?list")) value = value.slice(0, value.indexOf("?list"))
    return value.slice(-11)
}

/**
 * Cover art URL for an online video, or "" when there is none (show a placeholder).
 * A stored thumbnail (playerVideos[key].thumbnail) is preferred when it is a URL.
 */
export function getOnlineVideoThumbnail(video: OnlineVideoInfo): string {
    if (!video || (video.type !== "youtube" && video.type !== "vimeo")) return ""

    const stored = typeof video.thumbnail === "string" ? video.thumbnail.trim() : ""
    if (/^https?:\/\//i.test(stored)) return stored

    const id = typeof video.id === "string" ? video.id.trim() : ""
    if (!id) return ""

    if (video.type === "youtube") {
        const ytId = cleanYouTubeId(id)
        return ytId ? "https://i.ytimg.com/vi/" + encodeURIComponent(ytId) + "/hqdefault.jpg" : ""
    }

    const vimeoId = id.replace(/\D/g, "")
    return vimeoId ? "https://vumbnail.com/" + vimeoId + "_medium.jpg" : ""
}

/** Smaller fallback when the main YouTube cover is missing (hqdefault -> mqdefault). */
export function getOnlineVideoThumbnailFallback(url: string): string {
    if (typeof url !== "string") return ""
    if (url.includes("i.ytimg.com/") && url.endsWith("/hqdefault.jpg")) return url.replace("/hqdefault.jpg", "/mqdefault.jpg")
    return ""
}

/**
 * Title shown in the right-bar player controls for a playing video.
 * Slide items store YouTube/Vimeo videos under a generated key (e.g. "068f1523a32"),
 * so the key is resolved to the video's name from playerVideos.
 */
export function resolvePlayingVideoTitle(path: string | null | undefined, videos: { [key: string]: { name?: string; type?: string } | undefined } | null | undefined, fileName: (path: string) => string = (p) => p): string {
    if (!path) return ""
    const entry = videos?.[path]
    if (entry) {
        const name = typeof entry.name === "string" ? entry.name.trim() : ""
        return name || (entry.type === "vimeo" ? "Vimeo video" : entry.type === "youtube" ? "YouTube video" : "Online video")
    }
    return fileName(path) || path
}

/**
 * Base properties of a slide item used to decide whether the item box is remounted.
 * In/out points (fromTime/toTime) only change playback and must not remount the item:
 * remounting recreated the YouTube/Vimeo iframe on every trim change.
 */
export function getItemRemountBase<T extends Record<string, any>>(item: T | null | undefined): Partial<T> | null {
    if (!item) return null
    const { id: _id, lines: _lines, autoFontSize: _auto, fromTime: _from, toTime: _to, ...base } = item as Record<string, any>
    return base as Partial<T>
}
