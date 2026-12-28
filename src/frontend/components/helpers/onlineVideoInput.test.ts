import { describe, expect, it } from "vitest"
import { parseOnlineVideoInput } from "./onlineVideoInput"

describe("parseOnlineVideoInput", () => {
    it.each([
        ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
        ["https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s", "dQw4w9WgXcQ"],
        ["http://m.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
        ["youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
        ["https://youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
        ["https://youtu.be/dQw4w9WgXcQ?t=10", "dQw4w9WgXcQ"],
        ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
        ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
        ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
        ["https://www.youtube.com/live/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
        ["  dQw4w9WgXcQ  ", "dQw4w9WgXcQ"],
        ["X-AJdKty74M", "X-AJdKty74M"]
    ])("detects YouTube from %s", (input, id) => {
        expect(parseOnlineVideoInput(input)).toEqual({ type: "youtube", id })
    })

    it.each([
        ["https://vimeo.com/144160599", "144160599"],
        ["vimeo.com/144160599", "144160599"],
        ["https://vimeo.com/144160599/a1b2c3d4e5", "144160599"],
        ["https://player.vimeo.com/video/144160599", "144160599"],
        ["https://player.vimeo.com/video/144160599?h=abc", "144160599"],
        ["https://vimeo.com/channels/staffpicks/144160599", "144160599"],
        ["https://vimeo.com/showcase/12345?video=144160599", "144160599"],
        ["144160599", "144160599"],
        ["1234567", "1234567"]
    ])("detects Vimeo from %s", (input, id) => {
        expect(parseOnlineVideoInput(input)).toEqual({ type: "vimeo", id })
    })

    it.each(["", "   ", "not a video", "https://example.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=short", "https://vimeo.com/channels/staffpicks", "https://www.youtube.com/", "abc123"])("rejects %s", (input) => {
        expect(parseOnlineVideoInput(input)).toBeNull()
    })
})
