import { describe, expect, it } from "vitest"
import { applyMediaTiming, normalizeMediaSlideInputs, parseMediaTime, parseOnlineVideoUrl } from "./mediaSlideInputs"

describe("add_media_slides online video URLs", () => {
    it("recognizes YouTube URL formats", () => {
        const youtube = { type: "youtube", id: "4K559N0ElX4" }
        expect(parseOnlineVideoUrl("https://www.youtube.com/watch?v=4K559N0ElX4")).toEqual(youtube)
        expect(parseOnlineVideoUrl("https://youtube.com/watch?v=4K559N0ElX4&t=86")).toEqual(youtube)
        expect(parseOnlineVideoUrl("https://m.youtube.com/watch?v=4K559N0ElX4")).toEqual(youtube)
        expect(parseOnlineVideoUrl("https://youtu.be/4K559N0ElX4")).toEqual(youtube)
        expect(parseOnlineVideoUrl("https://youtu.be/4K559N0ElX4?t=1m26s")).toEqual(youtube)
        expect(parseOnlineVideoUrl("https://www.youtube.com/shorts/4K559N0ElX4")).toEqual(youtube)
        expect(parseOnlineVideoUrl("https://www.youtube.com/embed/4K559N0ElX4")).toEqual(youtube)
        expect(parseOnlineVideoUrl("https://www.youtube.com/live/4K559N0ElX4")).toEqual(youtube)
        expect(parseOnlineVideoUrl("youtube.com/watch?v=4K559N0ElX4")).toEqual(youtube)
    })

    it("recognizes Vimeo URL formats", () => {
        expect(parseOnlineVideoUrl("https://vimeo.com/144160599")).toEqual({ type: "vimeo", id: "144160599" })
        expect(parseOnlineVideoUrl("https://player.vimeo.com/video/144160599")).toEqual({ type: "vimeo", id: "144160599" })
        expect(parseOnlineVideoUrl("https://vimeo.com/144160599/abc123")).toEqual({ type: "vimeo", id: "144160599" })
    })

    it("does not treat normal URLs, local paths or bare IDs as online videos", () => {
        expect(parseOnlineVideoUrl("https://example.com/photo.jpg")).toBeNull()
        expect(parseOnlineVideoUrl("https://drive.google.com/file/d/1AbC/view")).toBeNull()
        expect(parseOnlineVideoUrl("C:\\Users\\Rich\\Videos\\clip.mp4")).toBeNull()
        expect(parseOnlineVideoUrl("4K559N0ElX4")).toBeNull()
        expect(parseOnlineVideoUrl("144160599")).toBeNull()
        expect(parseOnlineVideoUrl("https://www.youtube.com/results?search_query=cats")).toBeNull()
    })
})

describe("add_media_slides timestamps", () => {
    it("parses seconds and timestamp strings", () => {
        expect(parseMediaTime(86)).toBe(86)
        expect(parseMediaTime(86.5)).toBe(86.5)
        expect(parseMediaTime(0)).toBe(0)
        expect(parseMediaTime("86")).toBe(86)
        expect(parseMediaTime("86s")).toBe(86)
        expect(parseMediaTime("1:26")).toBe(86)
        expect(parseMediaTime("01:26")).toBe(86)
        expect(parseMediaTime("1:02:03")).toBe(3723)
        expect(parseMediaTime("01:02:03")).toBe(3723)
    })

    it("rejects invalid values", () => {
        expect(parseMediaTime(-1)).toBeUndefined()
        expect(parseMediaTime(NaN)).toBeUndefined()
        expect(parseMediaTime("")).toBeUndefined()
        expect(parseMediaTime("abc")).toBeUndefined()
        expect(parseMediaTime("1:75")).toBeUndefined()
        expect(parseMediaTime("1:2:3:4")).toBeUndefined()
        expect(parseMediaTime("-5")).toBeUndefined()
        expect(parseMediaTime(null)).toBeUndefined()
        expect(parseMediaTime(undefined)).toBeUndefined()
        expect(parseMediaTime({})).toBeUndefined()
    })

    it("writes in/out points like the trim editor", () => {
        expect(applyMediaTiming({}, 86, 190)).toEqual({ fromTime: 86, toTime: 190 })
        expect(applyMediaTiming({}, 0, undefined)).toEqual({})
        expect(applyMediaTiming({}, 90, 60)).toEqual({ fromTime: 90 })
    })
})

describe("add_media_slides payload normalization", () => {
    it("keeps plain string paths working", () => {
        expect(normalizeMediaSlideInputs({ paths: ["C:\\Photos\\a.png", " b.jpg ", { path: "c.webp" }] })).toEqual([{ source: "C:\\Photos\\a.png" }, { source: "b.jpg" }, { source: "c.webp" }])
        expect(normalizeMediaSlideInputs({ files: "one.png\r\ntwo.png" })).toEqual([{ source: "one.png" }, { source: "two.png" }])
    })

    it("reads structured entries from paths or items", () => {
        expect(normalizeMediaSlideInputs({ paths: [{ url: "https://www.youtube.com/watch?v=4K559N0ElX4", fromTime: "1:26", toTime: "3:10", title: "Clip" }] })).toEqual([{ source: "https://www.youtube.com/watch?v=4K559N0ElX4", fromTime: 86, toTime: 190, title: "Clip", online: { type: "youtube", id: "4K559N0ElX4" } }])
        expect(normalizeMediaSlideInputs({ items: [{ path: "C:\\v\\clip.mp4", fromTime: 5 }] })).toEqual([{ source: "C:\\v\\clip.mp4", fromTime: 5 }])
    })

    it("applies top-level defaults unless an entry overrides them", () => {
        const result = normalizeMediaSlideInputs({
            paths: ["C:\\v\\a.mp4", { path: "C:\\v\\b.mp4", fromTime: "0:10", title: "B" }],
            fromTime: "1:26",
            toTime: 200,
            title: "Default"
        })
        expect(result).toEqual([
            { source: "C:\\v\\a.mp4", fromTime: 86, toTime: 200, title: "Default" },
            { source: "C:\\v\\b.mp4", fromTime: 10, toTime: 200, title: "B" }
        ])
    })

    it("uses a URL timestamp as fromTime only when no explicit fromTime is given", () => {
        expect(normalizeMediaSlideInputs({ paths: ["https://www.youtube.com/watch?v=4K559N0ElX4&t=86"] })[0].fromTime).toBe(86)
        expect(normalizeMediaSlideInputs({ paths: ["https://youtu.be/4K559N0ElX4?t=1m26s"] })[0].fromTime).toBe(86)
        expect(normalizeMediaSlideInputs({ paths: ["https://vimeo.com/144160599#t=1m30s"] })[0].fromTime).toBe(90)
        expect(normalizeMediaSlideInputs({ paths: ["https://www.youtube.com/watch?v=4K559N0ElX4&t=86"], fromTime: 10 })[0].fromTime).toBe(10)
        expect(normalizeMediaSlideInputs({ paths: [{ url: "https://www.youtube.com/watch?v=4K559N0ElX4&t=86", fromTime: "0:05" }] })[0].fromTime).toBe(5)
    })
})
