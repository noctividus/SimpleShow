// Hides YouTube / Vimeo player chrome (title bar, pause bezel, "More videos", controls, end screens)
// inside the embed iframes of SimpleShow output windows by injecting CSS from the Electron main process.
//
// A page cannot style the inside of a cross-origin YouTube/Vimeo iframe, but Electron's main process can
// run script in any child frame (WebFrameMain.executeJavaScript). SimpleShow uses Electron 45, where
// WebFrameMain has no insertCSS, so the script appends a <style id="simpleshow-hide-embed-chrome"> tag
// (and, as a CSP-proof fallback, an adopted constructable stylesheet with the same rules).
//
// Captions/subtitles are deliberately left alone: Rich's "Subtitles" toggle in the media controls must
// still be able to show .ytp-caption-window-container / .caption-window / .ytp-caption-segment (YouTube)
// and .vp-captions (Vimeo).
//
// This module does not import Electron so it can be unit tested in plain Node; the caller passes
// webFrameMain.fromId in as lookupFrame.

import { logWarn } from "../utils/appLogger"

export const EMBED_CHROME_STYLE_ID = "simpleshow-hide-embed-chrome"

export type EmbedKind = "youtube" | "vimeo"

const HIDE_DECLARATIONS = "display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;"

export const YOUTUBE_CHROME_SELECTORS = [
    ".ytp-chrome-top",
    ".ytp-chrome-bottom",
    ".ytp-gradient-top",
    ".ytp-gradient-bottom",
    ".ytp-pause-overlay",
    ".ytp-pause-overlay-container",
    ".ytp-bezel",
    ".ytp-bezel-text-wrapper",
    ".ytp-watermark",
    ".ytp-title",
    ".ytp-show-cards-title",
    ".ytp-ce-element",
    ".ytp-endscreen-content",
    ".ytp-cards-teaser",
    ".ytp-paid-content-overlay",
    ".ytp-suggested-action",
    ".ytp-large-play-button",
    ".ytp-cued-thumbnail-overlay",
    ".ytp-spinner",
    ".annotation",
    ".iv-branding"
]

export const VIMEO_CHROME_SELECTORS = [".vp-controls-wrapper", ".vp-sidedock", ".vp-title", ".vp-outro-wrapper", ".vp-badge", ".vp-overlay-cell", ".vp-center"]

// caption elements that must never be hidden
export const CAPTION_SELECTORS = [".ytp-caption-window-container", ".caption-window", ".ytp-caption-segment", ".vp-captions"]

export function embedChromeCss(kind: EmbedKind): string {
    const selectors = kind === "youtube" ? YOUTUBE_CHROME_SELECTORS : VIMEO_CHROME_SELECTORS
    return selectors.join(",\n") + " {\n    " + HIDE_DECLARATIONS + "\n}\n"
}

/** Which embed (if any) a frame URL belongs to. Only embed player pages match, not watch/channel pages. */
export function embedKindForUrl(url: unknown): EmbedKind | null {
    if (typeof url !== "string" || !url) return null
    let parsed: URL
    try {
        parsed = new URL(url)
    } catch {
        return null
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null
    const host = parsed.hostname.toLowerCase()
    const path = parsed.pathname

    const isYouTube = host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtube-nocookie.com" || host.endsWith(".youtube-nocookie.com")
    if (isYouTube && (path === "/embed" || path.startsWith("/embed/"))) return "youtube"

    if (host === "player.vimeo.com" && path.startsWith("/video/")) return "vimeo"
    return null
}

/**
 * Script run inside the embed frame. Idempotent: re-running it keeps a single style tag (and a single
 * adopted stylesheet) and never throws.
 */
export function buildEmbedChromeInjectionScript(kind: EmbedKind): string {
    const css = JSON.stringify(embedChromeCss(kind))
    const id = JSON.stringify(EMBED_CHROME_STYLE_ID)
    return (
        "(function () {\n" +
        "    try {\n" +
        "        var ID = " +
        id +
        ";\n" +
        "        var CSS = " +
        css +
        ";\n" +
        "        var root = document.head || document.documentElement;\n" +
        "        if (!root) return 'no-document';\n" +
        "        var style = document.getElementById(ID);\n" +
        "        if (!style) {\n" +
        "            style = document.createElement('style');\n" +
        "            style.id = ID;\n" +
        "            style.type = 'text/css';\n" +
        "            root.appendChild(style);\n" +
        "        }\n" +
        "        if (style.textContent !== CSS) style.textContent = CSS;\n" +
        "        try {\n" +
        "            if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in document && CSSStyleSheet.prototype.replaceSync) {\n" +
        "                var key = '__simpleshowEmbedChromeSheet';\n" +
        "                var sheet = window[key];\n" +
        "                if (!sheet) {\n" +
        "                    sheet = new CSSStyleSheet();\n" +
        "                    window[key] = sheet;\n" +
        "                }\n" +
        "                sheet.replaceSync(CSS);\n" +
        "                var sheets = document.adoptedStyleSheets || [];\n" +
        "                if (sheets.indexOf(sheet) === -1) document.adoptedStyleSheets = sheets.concat([sheet]);\n" +
        "            }\n" +
        "        } catch (e) {\n" +
        "            /* style tag above is enough */\n" +
        "        }\n" +
        "        return 'ok';\n" +
        "    } catch (err) {\n" +
        "        return 'error: ' + (err && err.message ? err.message : String(err));\n" +
        "    }\n" +
        "})()"
    )
}

export interface EmbedFrameLike {
    readonly url: string
    isDestroyed(): boolean
    readonly detached?: boolean
    executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>
}

export interface EmbedWebContentsLike {
    on(_event: "did-frame-finish-load", listener: (frameEvent: unknown, isMainFrame: boolean, frameProcessId: number, frameRoutingId: number) => void): unknown
    removeListener(_event: "did-frame-finish-load", listener: (frameEvent: unknown, isMainFrame: boolean, frameProcessId: number, frameRoutingId: number) => void): unknown
    isDestroyed(): boolean
    readonly mainFrame?: { readonly framesInSubtree: EmbedFrameLike[] } | null
}

export interface EmbedChromeHiderOptions {
    /** webFrameMain.fromId(processId, routingId) */
    lookupFrame: (frameProcessId: number, frameRoutingId: number) => EmbedFrameLike | undefined | null
    /** label for log lines, e.g. the output id */
    label?: string
    log?: (message: string, details?: unknown) => void
}

// frames going away mid-injection is normal (slide change, video stopped, window closing)
const EXPECTED_FRAME_GONE = /disposed|destroyed|detached|navigat|frame (was|is) (gone|removed)|target closed|Render frame/i

export function isExpectedFrameGoneError(err: unknown): boolean {
    const text = err instanceof Error ? err.message : String(err ?? "")
    return EXPECTED_FRAME_GONE.test(text)
}

function frameAlive(frame: EmbedFrameLike | undefined | null): frame is EmbedFrameLike {
    if (!frame) return false
    try {
        if (frame.isDestroyed()) return false
        if (frame.detached) return false
        return true
    } catch {
        return false
    }
}

/** Inject the hiding CSS into one frame if it is a YouTube/Vimeo embed. Never rejects. */
export async function hideEmbedChromeInFrame(frame: EmbedFrameLike | undefined | null, options: Pick<EmbedChromeHiderOptions, "label" | "log"> = {}): Promise<boolean> {
    const log = options.log || ((message: string, details?: unknown) => logWarn("output", message, details))
    const where = options.label ? " (" + options.label + ")" : ""
    if (!frameAlive(frame)) return false

    let kind: EmbedKind | null = null
    try {
        kind = embedKindForUrl(frame.url)
    } catch (err) {
        if (!isExpectedFrameGoneError(err)) log("Could not read embed frame URL" + where, err instanceof Error ? err.message : String(err))
        return false
    }
    if (!kind) return false

    try {
        const result = await frame.executeJavaScript(buildEmbedChromeInjectionScript(kind), false)
        if (typeof result === "string" && result.startsWith("error")) {
            log("Hiding " + kind + " embed chrome failed" + where, result)
            return false
        }
        return true
    } catch (err) {
        if (!isExpectedFrameGoneError(err) && frameAlive(frame)) {
            log("Hiding " + kind + " embed chrome failed" + where, err instanceof Error ? err.message : String(err))
        }
        return false
    }
}

const attached = new WeakSet<object>()
const noop = () => {
    // nothing to detach
}

/**
 * Attach the hider to an output window's webContents. Returns a detach function (also runs
 * automatically when the webContents is destroyed). Safe to call twice on the same webContents.
 */
export function attachEmbedChromeHider(contents: EmbedWebContentsLike, options: EmbedChromeHiderOptions): () => void {
    if (!contents || attached.has(contents)) return noop
    try {
        if (contents.isDestroyed()) return noop
    } catch {
        return noop
    }
    attached.add(contents)

    let detached = false

    const scanAll = () => {
        if (detached) return
        try {
            if (contents.isDestroyed()) return
            const frames = contents.mainFrame?.framesInSubtree || []
            for (const frame of frames) void hideEmbedChromeInFrame(frame, options)
        } catch {
            // frame tree went away
        }
    }

    const onFrameFinishLoad = (_event: unknown, isMainFrame: boolean, frameProcessId: number, frameRoutingId: number) => {
        if (detached) return
        try {
            if (isMainFrame) {
                // the output page (re)loaded: catch any embed frames that finished before this listener ran
                scanAll()
                return
            }
            let frame: EmbedFrameLike | undefined | null
            try {
                frame = options.lookupFrame(frameProcessId, frameRoutingId)
            } catch (err) {
                if (!isExpectedFrameGoneError(err)) (options.log || ((m: string, d?: unknown) => logWarn("output", m, d)))("Could not look up embed frame" + (options.label ? " (" + options.label + ")" : ""), err instanceof Error ? err.message : String(err))
                return
            }
            if (frame) {
                void hideEmbedChromeInFrame(frame, options)
            } else {
                // ids can be stale if the frame navigated again; fall back to walking the tree
                scanAll()
            }
        } catch {
            // never let a frame event throw in the main process
        }
    }

    const detach = () => {
        if (detached) return
        detached = true
        attached.delete(contents)
        try {
            contents.removeListener("did-frame-finish-load", onFrameFinishLoad)
        } catch {
            // already gone
        }
    }

    try {
        contents.on("did-frame-finish-load", onFrameFinishLoad)
        // Electron destroys webContents when its window closes; clean the listener up then
        ;(contents as any).once?.("destroyed", detach)
        scanAll()
    } catch {
        detach()
    }

    return detach
}
