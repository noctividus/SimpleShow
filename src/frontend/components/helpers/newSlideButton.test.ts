import { describe, expect, it } from "vitest"
import { createBlankSlide, createOnlineVideoSlide, findPlayerVideoKey } from "./newSlideHelpers"
import { MEDIA_SLIDE_STYLE } from "./mediaSlides"

describe("new slide button helpers", () => {
    it("creates a blank slide with one empty text box", () => {
        const slide = createBlankSlide()
        expect(slide.items).toHaveLength(1)
        expect(slide.items[0].lines?.[0].text?.[0].value).toBe("")
        expect(slide.group).toBe("")
    })

    it("creates a YouTube slide item keyed by the playerVideos id", () => {
        const slide = createOnlineVideoSlide("player1", { type: "youtube", id: "dQw4w9WgXcQ" }, "Sunday Opener")
        expect(slide.group).toBe("Sunday Opener")
        expect(slide.items[0]).toMatchObject({ type: "media", src: "player1", fit: "contain", style: MEDIA_SLIDE_STYLE, loop: false, player: { type: "youtube", id: "dQw4w9WgXcQ", name: "Sunday Opener" } })
    })

    it("creates a Vimeo slide item", () => {
        const slide = createOnlineVideoSlide("player2", { type: "vimeo", id: "144160599" })
        expect(slide.items[0].player).toEqual({ type: "vimeo", id: "144160599", name: "" })
        expect(slide.items[0].src).toBe("player2")
    })

    it("reuses an existing playerVideos entry with the same type and id", () => {
        const videos = {
            a: { type: "vimeo", id: "dQw4w9WgXcQ" },
            b: { type: "youtube", id: "dQw4w9WgXcQ" },
            c: { type: "youtube", id: "other" }
        }
        expect(findPlayerVideoKey(videos, { type: "youtube", id: "dQw4w9WgXcQ" })).toBe("b")
        expect(findPlayerVideoKey(videos, { type: "vimeo", id: "144160599" })).toBe("")
        expect(findPlayerVideoKey({}, { type: "youtube", id: "dQw4w9WgXcQ" })).toBe("")
    })
})
