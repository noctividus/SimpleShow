import { describe, expect, it } from "vitest"
import { getItemRemountBase, getOnlineVideoThumbnail, getOnlineVideoThumbnailFallback, isIdleSlideCard, isPlaybackWindow, resolvePlayingVideoTitle, shouldPlayOnlineVideoItem, shouldShowOnlineVideoPoster } from "./onlineVideoPoster"

describe("online video cover art", () => {
    it("replaces the player with cover art only when a slide card asks for it, or in the PDF export", () => {
        expect(isPlaybackWindow("output")).toBe(true)
        expect(isPlaybackWindow("media")).toBe(true)
        // main window: live unless the caller is an idle slide card
        expect(shouldShowOnlineVideoPoster(null)).toBe(false)
        expect(shouldShowOnlineVideoPoster(undefined)).toBe(false)
        expect(shouldShowOnlineVideoPoster(null, true)).toBe(true)
        expect(shouldShowOnlineVideoPoster("pdf")).toBe(true)
        // real output windows always play live
        expect(shouldShowOnlineVideoPoster("output")).toBe(false)
        expect(shouldShowOnlineVideoPoster("output", true)).toBe(false)
        expect(shouldShowOnlineVideoPoster("media", true)).toBe(false)
    })

    it("builds YouTube and Vimeo cover art URLs", () => {
        expect(getOnlineVideoThumbnail({ type: "youtube", id: "kDFzapfCRhI" })).toBe("https://i.ytimg.com/vi/kDFzapfCRhI/hqdefault.jpg")
        expect(getOnlineVideoThumbnail({ type: "youtube", id: "kDFzapfCRhI?list=abc" })).toBe("https://i.ytimg.com/vi/kDFzapfCRhI/hqdefault.jpg")
        expect(getOnlineVideoThumbnail({ type: "vimeo", id: "144160599" })).toBe("https://vumbnail.com/144160599_medium.jpg")
    })

    it("prefers a stored thumbnail URL and returns empty when unknown", () => {
        expect(getOnlineVideoThumbnail({ type: "vimeo", id: "144160599", thumbnail: "https://i.vimeocdn.com/video/1.jpg" })).toBe("https://i.vimeocdn.com/video/1.jpg")
        expect(getOnlineVideoThumbnail({ type: "vimeo", id: "" })).toBe("")
        expect(getOnlineVideoThumbnail({ type: "website", id: "x" })).toBe("")
        expect(getOnlineVideoThumbnail(null)).toBe("")
    })

    it("falls back to a smaller YouTube cover", () => {
        expect(getOnlineVideoThumbnailFallback("https://i.ytimg.com/vi/kDFzapfCRhI/hqdefault.jpg")).toBe("https://i.ytimg.com/vi/kDFzapfCRhI/mqdefault.jpg")
        expect(getOnlineVideoThumbnailFallback("https://vumbnail.com/144160599_medium.jpg")).toBe("")
    })
})

describe("YouTube/Vimeo slide items: static only on idle slide cards", () => {
    it("keeps idle slide cards in the show sequence static", () => {
        // Slide.svelte cards: preview + centerPreview (-> miniPreview), main window, no edit
        expect(isIdleSlideCard({ currentWindow: null, outputId: "", edit: false, preview: true, miniPreview: true })).toBe(true)
        expect(shouldPlayOnlineVideoItem({ currentWindow: null, outputId: "", edit: false, preview: true, miniPreview: true })).toBe(false)
    })

    it("plays live in the slide editor, including in/out point scrubbing", () => {
        expect(shouldPlayOnlineVideoItem({ currentWindow: null, outputId: "", edit: true, preview: false, miniPreview: false })).toBe(true)
    })

    it("plays live in the top-right preview (output mirror in the main window)", () => {
        expect(shouldPlayOnlineVideoItem({ currentWindow: null, outputId: "out1", edit: false, preview: true, miniPreview: false })).toBe(true)
    })

    it("plays live in real output windows", () => {
        expect(shouldPlayOnlineVideoItem({ currentWindow: "output", outputId: "out1", edit: false, preview: false, miniPreview: false })).toBe(true)
        expect(shouldPlayOnlineVideoItem({ currentWindow: "media", outputId: "out1", edit: false, preview: true, miniPreview: true })).toBe(true)
    })

    it("keeps non-preview items in the main window static", () => {
        expect(shouldPlayOnlineVideoItem({ currentWindow: null, outputId: "", edit: false, preview: false, miniPreview: false })).toBe(false)
    })
})

describe("resolvePlayingVideoTitle", () => {
    const videos = { "068f1523a32": { name: "Why this scene was SO brilliant", type: "youtube" }, abc123: { name: "", type: "vimeo" } }
    const fileName = (p: string) => p.split(/[\\/]/).pop() || p

    it("shows the online video name instead of its generated key", () => {
        expect(resolvePlayingVideoTitle("068f1523a32", videos, fileName)).toBe("Why this scene was SO brilliant")
    })

    it("falls back to a readable label when the online video has no name", () => {
        expect(resolvePlayingVideoTitle("abc123", videos, fileName)).toBe("Vimeo video")
    })

    it("keeps the file name for local videos", () => {
        expect(resolvePlayingVideoTitle("C:\\Videos\\clip.mp4", videos, fileName)).toBe("clip.mp4")
        expect(resolvePlayingVideoTitle("", videos, fileName)).toBe("")
    })
})

describe("getItemRemountBase", () => {
    it("ignores in/out point changes so trimming does not remount the item", () => {
        const a = getItemRemountBase({ type: "media", src: "068f1523a32", fromTime: 98.6, toTime: 455.4, fit: "contain" })
        const b = getItemRemountBase({ type: "media", src: "068f1523a32", fromTime: 352.9, toTime: 455.4, fit: "contain" })
        expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    })

    it("still changes when visible item properties change", () => {
        const a = getItemRemountBase({ type: "media", src: "a", fit: "contain" })
        const b = getItemRemountBase({ type: "media", src: "a", fit: "cover" })
        expect(JSON.stringify(a)).not.toBe(JSON.stringify(b))
        expect(getItemRemountBase(null)).toBeNull()
    })
})
