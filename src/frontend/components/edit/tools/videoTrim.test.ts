import { describe, expect, it } from "vitest"
import { clampTrim, formatTime, parseTimeInput } from "./videoTrim"
import { createMediaSlide, mediaSlideLabel } from "../../helpers/mediaSlides"

describe("video trim", () => {
    it.each([
        ["20", 20],
        ["20.5", 20.5],
        ["1:05", 65],
        ["01:05.5", 65.5],
        ["1:00:02", 3602],
        ["", null],
        ["abc", null],
        ["1:2:3:4", null]
    ])("parses %s", (text, expected) => expect(parseTimeInput(text as string)).toBe(expected))

    it("formats times", () => {
        expect(formatTime(65.5)).toBe("1:05.5")
        expect(formatTime(5)).toBe("0:05.0")
        expect(formatTime(3602)).toBe("1:00:02.0")
    })

    it("keeps in before out and inside the video", () => {
        expect(clampTrim(10, 30, 300)).toEqual({ fromTime: 10, toTime: 30 })
        expect(clampTrim(-5, 999, 300)).toEqual({ fromTime: 0, toTime: 300 })
        expect(clampTrim(40, 30, 300, "in")).toEqual({ fromTime: 29.9, toTime: 30 })
        expect(clampTrim(40, 30, 300, "out")).toEqual({ fromTime: 40, toTime: 40.1 })
        expect(clampTrim(10, 0, 300)).toEqual({ fromTime: 10, toTime: 300 })
    })
})

describe("online video slides", () => {
    it("labels a YouTube slide with the video title and plays once", () => {
        const slide = createMediaSlide("abc123", "Sunday Opener", true, { type: "youtube", id: "dQw4w9WgXcQ", name: "Sunday Opener" })
        expect(slide.group).toBe("Sunday Opener")
        expect(slide.items[0]).toMatchObject({ type: "media", src: "abc123", fit: "contain", loop: false, player: { type: "youtube", id: "dQw4w9WgXcQ" } })
        expect(mediaSlideLabel(slide.items)).toBe("Sunday Opener")
    })
})
