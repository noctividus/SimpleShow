import { describe, expect, it, vi } from "vitest"
import { CAPTION_SELECTORS, EMBED_CHROME_STYLE_ID, VIMEO_CHROME_SELECTORS, YOUTUBE_CHROME_SELECTORS, attachEmbedChromeHider, buildEmbedChromeInjectionScript, embedChromeCss, embedKindForUrl, hideEmbedChromeInFrame, isExpectedFrameGoneError, type EmbedFrameLike } from "./embedChromeHider"

vi.mock("../utils/appLogger", () => ({ logWarn: vi.fn() }))

describe("embedKindForUrl", () => {
    it("matches YouTube embed URLs", () => {
        expect(embedKindForUrl("https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&controls=0")).toBe("youtube")
        expect(embedKindForUrl("https://youtube.com/embed/dQw4w9WgXcQ")).toBe("youtube")
        expect(embedKindForUrl("http://www.youtube.com/embed/abc")).toBe("youtube")
        expect(embedKindForUrl("https://m.youtube.com/embed/abc")).toBe("youtube")
    })

    it("matches youtube-nocookie embed URLs", () => {
        expect(embedKindForUrl("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0")).toBe("youtube")
        expect(embedKindForUrl("https://youtube-nocookie.com/embed/abc")).toBe("youtube")
    })

    it("matches Vimeo player URLs", () => {
        expect(embedKindForUrl("https://player.vimeo.com/video/123456?autopause=0&controls=0&loop=false")).toBe("vimeo")
    })

    it("ignores non-embed URLs", () => {
        expect(embedKindForUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull()
        expect(embedKindForUrl("https://www.youtube.com/iframe_api")).toBeNull()
        expect(embedKindForUrl("https://www.youtube.com/")).toBeNull()
        expect(embedKindForUrl("https://vimeo.com/123456")).toBeNull()
        expect(embedKindForUrl("https://player.vimeo.com/")).toBeNull()
        expect(embedKindForUrl("https://notyoutube.com/embed/abc")).toBeNull()
        expect(embedKindForUrl("https://youtube.com.evil.example/embed/abc")).toBeNull()
        expect(embedKindForUrl("file:///C:/app/public/index.html")).toBeNull()
        expect(embedKindForUrl("http://localhost:3000/?output")).toBeNull()
        expect(embedKindForUrl("about:blank")).toBeNull()
        expect(embedKindForUrl("")).toBeNull()
        expect(embedKindForUrl(undefined)).toBeNull()
        expect(embedKindForUrl("not a url")).toBeNull()
    })
})

describe("embed chrome CSS", () => {
    it("hides the YouTube overlays", () => {
        const css = embedChromeCss("youtube")
        for (const selector of YOUTUBE_CHROME_SELECTORS) expect(css).toContain(selector)
        for (const selector of [".ytp-chrome-top", ".ytp-pause-overlay", ".ytp-bezel", ".ytp-endscreen-content", ".ytp-large-play-button"]) expect(css).toContain(selector)
        expect(css).toContain("display: none !important;")
        expect(css).toContain("visibility: hidden !important;")
    })

    it("hides the Vimeo overlays", () => {
        const css = embedChromeCss("vimeo")
        for (const selector of VIMEO_CHROME_SELECTORS) expect(css).toContain(selector)
        expect(css).not.toContain(".ytp-")
    })

    it("never hides captions/subtitles", () => {
        for (const kind of ["youtube", "vimeo"] as const) {
            const selectors = (kind === "youtube" ? YOUTUBE_CHROME_SELECTORS : VIMEO_CHROME_SELECTORS).join(" ")
            for (const caption of CAPTION_SELECTORS) {
                expect(selectors).not.toContain(caption)
                expect(embedChromeCss(kind)).not.toContain(caption)
                expect(buildEmbedChromeInjectionScript(kind)).not.toContain(caption)
            }
        }
        // no broad rules that would catch caption containers
        expect(YOUTUBE_CHROME_SELECTORS).not.toContain(".ytp-caption-window-container")
        expect(embedChromeCss("youtube")).not.toMatch(/(^|,|\s)\*(,|\s|\{)/)
    })
})

describe("injection script", () => {
    function runScript(kind: "youtube" | "vimeo", win: any) {
        const fn = new Function("window", "document", "CSSStyleSheet", "return " + buildEmbedChromeInjectionScript(kind))
        return fn(win, win.document, win.CSSStyleSheet)
    }

    function fakeDom() {
        const elements: any[] = []
        const document: any = {
            head: {
                appendChild(el: any) {
                    elements.push(el)
                }
            },
            documentElement: {},
            getElementById(id: string) {
                return elements.find((e) => e.id === id) || null
            },
            createElement(tag: string) {
                return { tag, id: "", type: "", textContent: "" }
            },
            adoptedStyleSheets: []
        }
        class FakeSheet {
            css = ""
            replaceSync(css: string) {
                this.css = css
            }
        }
        const win: any = { document, CSSStyleSheet: FakeSheet }
        return { win, document, elements }
    }

    it("creates the style tag with the expected id and CSS", () => {
        const { win, elements } = fakeDom()
        expect(runScript("youtube", win)).toBe("ok")
        expect(elements).toHaveLength(1)
        expect(elements[0].id).toBe(EMBED_CHROME_STYLE_ID)
        expect(elements[0].textContent).toBe(embedChromeCss("youtube"))
    })

    it("is idempotent when run more than once", () => {
        const { win, document, elements } = fakeDom()
        runScript("vimeo", win)
        runScript("vimeo", win)
        runScript("vimeo", win)
        expect(elements).toHaveLength(1)
        expect(document.adoptedStyleSheets).toHaveLength(1)
        expect(document.adoptedStyleSheets[0].css).toBe(embedChromeCss("vimeo"))
    })

    it("returns a stable script for the same kind", () => {
        expect(buildEmbedChromeInjectionScript("youtube")).toBe(buildEmbedChromeInjectionScript("youtube"))
        expect(buildEmbedChromeInjectionScript("youtube")).not.toBe(buildEmbedChromeInjectionScript("vimeo"))
    })
})

function fakeFrame(url: string, opts: { destroyed?: boolean; reject?: Error } = {}): EmbedFrameLike & { executeJavaScript: ReturnType<typeof vi.fn> } {
    return {
        url,
        isDestroyed: () => !!opts.destroyed,
        executeJavaScript: vi.fn(() => (opts.reject ? Promise.reject(opts.reject) : Promise.resolve("ok")))
    }
}

describe("hideEmbedChromeInFrame", () => {
    it("injects only into embed frames", async () => {
        const yt = fakeFrame("https://www.youtube.com/embed/abc")
        const vimeo = fakeFrame("https://player.vimeo.com/video/1")
        const other = fakeFrame("https://example.com/")
        expect(await hideEmbedChromeInFrame(yt)).toBe(true)
        expect(await hideEmbedChromeInFrame(vimeo)).toBe(true)
        expect(await hideEmbedChromeInFrame(other)).toBe(false)
        expect(yt.executeJavaScript).toHaveBeenCalledWith(buildEmbedChromeInjectionScript("youtube"), false)
        expect(vimeo.executeJavaScript).toHaveBeenCalledWith(buildEmbedChromeInjectionScript("vimeo"), false)
        expect(other.executeJavaScript).not.toHaveBeenCalled()
    })

    it("skips destroyed frames and swallows frame-gone errors without logging", async () => {
        const log = vi.fn()
        const destroyed = fakeFrame("https://www.youtube.com/embed/abc", { destroyed: true })
        expect(await hideEmbedChromeInFrame(destroyed, { log })).toBe(false)
        expect(destroyed.executeJavaScript).not.toHaveBeenCalled()

        const gone = fakeFrame("https://www.youtube.com/embed/abc", { reject: new Error("Render frame was disposed before WebFrameMain could be accessed") })
        expect(await hideEmbedChromeInFrame(gone, { log })).toBe(false)
        expect(log).not.toHaveBeenCalled()
        expect(await hideEmbedChromeInFrame(undefined, { log })).toBe(false)
    })

    it("logs unexpected injection failures", async () => {
        const log = vi.fn()
        const bad = fakeFrame("https://player.vimeo.com/video/1", { reject: new Error("Script failed for an odd reason") })
        expect(await hideEmbedChromeInFrame(bad, { log, label: "out1" })).toBe(false)
        expect(log).toHaveBeenCalledTimes(1)
        expect(isExpectedFrameGoneError(new Error("Script failed to execute, this normally means an error was thrown"))).toBe(false)
    })
})

describe("attachEmbedChromeHider", () => {
    function fakeContents(frames: EmbedFrameLike[] = []) {
        const listeners: Record<string, Function[]> = {}
        const contents: any = {
            destroyed: false,
            isDestroyed() {
                return this.destroyed
            },
            mainFrame: { framesInSubtree: frames },
            on(event: string, fn: Function) {
                ;(listeners[event] ||= []).push(fn)
            },
            once(event: string, fn: Function) {
                ;(listeners[event] ||= []).push(fn)
            },
            removeListener(event: string, fn: Function) {
                listeners[event] = (listeners[event] || []).filter((f) => f !== fn)
            },
            emit(event: string, ...args: any[]) {
                for (const fn of [...(listeners[event] || [])]) fn(...args)
            },
            count(event: string) {
                return (listeners[event] || []).length
            }
        }
        return contents
    }

    const flush = () => new Promise((r) => setTimeout(r, 0))

    it("injects into child frames on did-frame-finish-load via lookupFrame", async () => {
        const yt = fakeFrame("https://www.youtube-nocookie.com/embed/abc")
        const contents = fakeContents()
        const lookup = vi.fn(() => yt)
        attachEmbedChromeHider(contents, { lookupFrame: lookup })
        contents.emit("did-frame-finish-load", {}, false, 7, 9)
        await flush()
        expect(lookup).toHaveBeenCalledWith(7, 9)
        expect(yt.executeJavaScript).toHaveBeenCalledTimes(1)
    })

    it("scans the frame tree when the main frame finishes loading", async () => {
        const vimeo = fakeFrame("https://player.vimeo.com/video/5")
        const main = fakeFrame("file:///index.html")
        const contents = fakeContents([main, vimeo])
        attachEmbedChromeHider(contents, { lookupFrame: () => undefined })
        await flush()
        expect(vimeo.executeJavaScript).toHaveBeenCalledTimes(1)
        expect(main.executeJavaScript).not.toHaveBeenCalled()
    })

    it("attaches once and detaches cleanly", async () => {
        const yt = fakeFrame("https://www.youtube.com/embed/abc")
        const contents = fakeContents()
        const detach = attachEmbedChromeHider(contents, { lookupFrame: () => yt })
        attachEmbedChromeHider(contents, { lookupFrame: () => yt })
        expect(contents.count("did-frame-finish-load")).toBe(1)
        detach()
        expect(contents.count("did-frame-finish-load")).toBe(0)
        contents.emit("did-frame-finish-load", {}, false, 1, 1)
        await flush()
        expect(yt.executeJavaScript).not.toHaveBeenCalled()
    })

    it("detaches when the webContents is destroyed and never throws on lookup errors", async () => {
        const contents = fakeContents()
        attachEmbedChromeHider(contents, {
            lookupFrame: () => {
                throw new Error("Render frame was disposed before WebFrameMain could be accessed")
            }
        })
        expect(() => contents.emit("did-frame-finish-load", {}, false, 1, 2)).not.toThrow()
        contents.destroyed = true
        contents.emit("destroyed")
        expect(contents.count("did-frame-finish-load")).toBe(0)
    })
})
