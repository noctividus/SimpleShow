import { describe, expect, it } from "vitest"
import type { Show, Slide } from "../../../types/Show"
import { createAudioSlide, createAudioSlideEntry, createMediaSlide, createPdfPageEntries, insertMediaSlides, MEDIA_SLIDE_STYLE, mediaFileLabel, mediaSlideLabel } from "./mediaSlides"

const blank = (): Slide => ({ group: "", color: null, settings: {}, notes: "", items: [] })
const show = (): Show => ({ name: "Old show", category: null, settings: { activeLayout: "main", template: null }, timestamps: { created: 1, modified: null, used: null }, meta: {}, media: {}, slides: { a: blank(), b: blank() }, layouts: { main: { name: "", notes: "", slides: [{ id: "a" }, { id: "b" }] } } })
const ids = () => { let n = 0; return () => `new${++n}` }

describe("media slides", () => {
    it.each([
        ["C:\\Photos\\Arrival.final.JPG", "Arrival.final"],
        ["/photos/Welcome.png", "Welcome"],
        ["https://example.test/Welcome.jpg?size=large#top", "Welcome"],
        ["Welcome", "Welcome"],
        ["", ""],
        ["data:image/png;base64,abc", ""]
    ])("labels %s", (path, label) => expect(mediaFileLabel(path)).toBe(label))

    it("creates one contained item without a background, template or song group", () => {
        const slide = createMediaSlide("C:\\Photos\\Arrival.final.JPG")
        expect(slide.group).toBe("Arrival.final")
        expect(slide.settings).toEqual({})
        expect(slide.globalGroup).toBeUndefined()
        expect(slide.items).toEqual([{ type: "media", src: "C:\\Photos\\Arrival.final.JPG", fit: "contain", style: MEDIA_SLIDE_STYLE }])
        expect(MEDIA_SLIDE_STYLE).toBe("top:0px;left:0px;width:1920px;height:1080px;")
    })

    it("uses the file path when drawer selection has already stripped the extension", () => {
        expect(createMediaSlide("C:\\Photos\\Title.final.png", "Title.final").group).toBe("Title.final")
    })

    it("uses an original filename for embedded data", () => {
        expect(createMediaSlide("data:image/png;base64,abc", "Title.final.png").group).toBe("Title.final")
    })

    it("only supplies a display label for exactly one media item", () => {
        const slide = createMediaSlide("/photos/Welcome.png")
        expect(mediaSlideLabel(slide.items)).toBe("Welcome")
        expect(mediaSlideLabel([...slide.items, { style: "", type: "text" }])).toBe("Welcome")
        expect(mediaSlideLabel([...slide.items, ...slide.items])).toBe("")
        expect(mediaSlideLabel()).toBe("")
    })

    it.each([0, 1, 2])("inserts an ordered batch at %s without changing existing slides", (index) => {
        const source = show()
        const before = JSON.stringify(source)
        const entries = ["One.png", "Two.png"].map(path => ({ slide: createMediaSlide(path) }))
        const result = insertMediaSlides(source, entries, index, ids())
        const expected = ["a", "b"]
        expected.splice(index, 0, "new1", "new2")
        expect(result.layout.map(entry => entry.id)).toEqual(expected)
        expect(result.slides.new1.group).toBe("One")
        expect(result.slides.new2.group).toBe("Two")
        expect(JSON.stringify(source)).toBe(before)
    })

    it("supports empty shows and appending", () => {
        const source = show()
        source.layouts.main.slides = []
        const result = insertMediaSlides(source, [{ slide: createMediaSlide("One.png") }], undefined, ids())
        expect(result.layout).toEqual([{ id: "new1" }])
    })

    it("inserts within legacy groups while preserving saved content, actions and other layouts", () => {
        const source = show()
        source.slides.a.children = ["b"]
        source.slides.a.group = "Old label"
        source.slides.b.group = null
        source.layouts.main.slides = [{ id: "a", background: "oldBackground", children: { b: { nextTimer: 10, background: "childBackground" } } }]
        source.layouts.other = structuredClone(source.layouts.main)
        const before = JSON.stringify(source)
        const result = insertMediaSlides(source, [{ slide: createMediaSlide("New.png") }], 1, ids())
        expect(result.layout).toEqual([{ id: "new1", background: "oldBackground" }, { id: "new2" }, { id: "b", nextTimer: 10, background: "childBackground" }])
        expect(result.slides.a).toEqual(source.slides.a)
        expect(result.slides.new1.children).toBeUndefined()
        expect(result.slides.new1.group).toBe("Old label")
        expect(JSON.stringify(source)).toBe(before)
    })

    it("keeps fallback video backgrounds aligned with mixed drop order", () => {
        const result = insertMediaSlides(show(), [{ slide: createMediaSlide("One.png") }, { slide: blank(), layout: { background: "video1" } }, { slide: createMediaSlide("Two.png") }], 1, ids())
        expect(result.layout.slice(1, 4)).toEqual([{ id: "new1" }, { id: "new2", background: "video1" }, { id: "new3" }])
    })
    it("creates a video slide as one contained item that plays once, labeled with the file name", () => {
        const slide = createMediaSlide("C:\\Videos\\Opening Night.mp4", "", true)
        expect(slide.group).toBe("Opening Night")
        expect(slide.items).toEqual([{ type: "media", src: "C:\\Videos\\Opening Night.mp4", fit: "contain", style: MEDIA_SLIDE_STYLE, loop: false }])
        expect(mediaSlideLabel(slide.items)).toBe("Opening Night")
        expect(createMediaSlide("C:\\Photos\\Arrival.jpg").items[0].loop).toBeUndefined()
    })
})

describe("PDF page slides and audio slides", () => {
    it("creates cleanly labeled full-slide media items for PDF pages and inserts them into an open show", () => {
        const entries = createPdfPageEntries(["C:\\imports\\PDF\\Deck\\1.jpg", "C:\\imports\\PDF\\Deck\\2.jpg"], "Quarterly Deck")
        expect(entries).toHaveLength(2)
        expect(entries[0].slide.group).toBe("Quarterly Deck - Page 1")
        expect(entries[1].slide.group).toBe("Quarterly Deck - Page 2")
        expect(entries[0].slide.items[0]).toEqual({ type: "media", src: "C:\\imports\\PDF\\Deck\\1.jpg", fit: "contain", style: MEDIA_SLIDE_STYLE })

        const source = show()
        const result = insertMediaSlides(source, entries, 1, ids())
        expect(result.layout.map((l) => l.id)).toEqual(["a", "new1", "new2", "b"])
        expect(result.slides.new1.group).toBe("Quarterly Deck - Page 1")
        expect(result.slides.new2.group).toBe("Quarterly Deck - Page 2")
    })

    it("creates audio-only slides labeled by audio filename with layout.audio wired to show.media", () => {
        const slide = createAudioSlide("C:\\imports\\PowerPoint\\Talk\\intro.mp3")
        expect(slide.group).toBe("intro")
        expect(slide.items).toEqual([])

        const entry = createAudioSlideEntry("C:\\imports\\PowerPoint\\Talk\\intro.mp3", "intro", () => "aud1")
        expect(entry.slide.group).toBe("intro")
        expect(entry.layout).toEqual({ audio: ["aud1"] })
        expect(entry.media).toEqual({ aud1: { name: "intro", path: "C:\\imports\\PowerPoint\\Talk\\intro.mp3", type: "audio" } })

        const source = show()
        const result = insertMediaSlides(source, [{ slide: entry.slide, layout: entry.layout }], undefined, ids())
        expect(result.layout[2]).toEqual({ id: "new1", audio: ["aud1"] })
        expect(result.slides.new1.group).toBe("intro")
    })
})
