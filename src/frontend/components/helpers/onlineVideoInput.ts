// Parse a pasted YouTube/Vimeo URL or video ID for the "New Slide" button.

export type OnlineVideoRef = { type: "youtube" | "vimeo"; id: string }

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/
const VIMEO_ID = /^\d+$/
const YOUTUBE_ROUTES = ["shorts", "embed", "live", "v"]

function parseUrl(value: string): URL | null {
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : "https://" + value.replace(/^\/\//, "")
    try {
        return new URL(withScheme)
    } catch {
        return null
    }
}

function looksLikeUrl(value: string): boolean {
    return /:\/\//.test(value) || /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|player\.vimeo\.com)(\/|$|\?)/i.test(value)
}

function youtubeIdFromUrl(url: URL): string | null {
    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "")
    const segments = url.pathname.split("/").filter(Boolean)

    if (host === "youtu.be") {
        const id = segments[0] || ""
        return YOUTUBE_ID.test(id) ? id : null
    }

    if (host === "youtube.com" || host === "youtube-nocookie.com") {
        const v = url.searchParams.get("v")
        if (v) return YOUTUBE_ID.test(v) ? v : null

        const routeIndex = segments.findIndex((segment) => YOUTUBE_ROUTES.includes(segment))
        const id = routeIndex >= 0 ? segments[routeIndex + 1] || "" : ""
        return YOUTUBE_ID.test(id) ? id : null
    }

    return null
}

function vimeoIdFromUrl(url: URL): string | null {
    const host = url.hostname.toLowerCase().replace(/^www\./, "")
    if (host !== "vimeo.com" && !host.endsWith(".vimeo.com")) return null

    // Showcase URLs: vimeo.com/showcase/showcaseId?video=videoId
    const queryVideoId = url.searchParams.get("video")
    if (queryVideoId && VIMEO_ID.test(queryVideoId)) return queryVideoId

    const segments = url.pathname.split("/").filter(Boolean)
    // vimeo.com/123, vimeo.com/123/hash, player.vimeo.com/video/123, vimeo.com/channels/x/123
    const id = segments.find((segment) => VIMEO_ID.test(segment))
    return id || null
}

/**
 * Detect YouTube vs Vimeo from a pasted URL or bare video ID.
 * Returns null when the input is not a recognizable YouTube/Vimeo URL or ID.
 */
export function parseOnlineVideoInput(input: string): OnlineVideoRef | null {
    const value = (input || "").trim()
    if (!value) return null

    if (looksLikeUrl(value)) {
        const url = parseUrl(value)
        if (!url) return null
        const youtube = youtubeIdFromUrl(url)
        if (youtube) return { type: "youtube", id: youtube }
        const vimeo = vimeoIdFromUrl(url)
        if (vimeo) return { type: "vimeo", id: vimeo }
        return null
    }

    // Bare IDs: YouTube IDs are always 11 characters; Vimeo IDs are numeric.
    if (YOUTUBE_ID.test(value)) return { type: "youtube", id: value }
    if (VIMEO_ID.test(value)) return { type: "vimeo", id: value }
    return null
}

export const ONLINE_VIDEO_INVALID_MESSAGE = "Couldn't recognize that as a YouTube or Vimeo URL or video ID."
