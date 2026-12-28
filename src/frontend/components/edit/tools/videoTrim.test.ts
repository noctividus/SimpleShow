import { describe, expect, it } from "vitest"
import fs from "fs"
import path from "path"
import { clampTrim, formatTime, parseTimeInput, resolveEditorPlayStart, resolveScrubFrameTime, shouldSeekOnlinePlayer, shouldStopAtOutPoint } from "./videoTrim"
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

describe("editor video scrub & segment playback", () => {
    it("clamps scrub frame time slightly before the exact end of the video", () => {
        expect(resolveScrubFrameTime(-3, 120)).toBe(0)
        expect(resolveScrubFrameTime(45.2, 120)).toBe(45.2)
        expect(resolveScrubFrameTime(120, 120)).toBe(119.9)
        expect(resolveScrubFrameTime(119.98, 120)).toBe(119.9)
    })

    it("starts editor playback at the In point when paused outside the trimmed segment or at Out", () => {
        expect(resolveEditorPlayStart(0, 15, 45, 120)).toBe(15)
        expect(resolveEditorPlayStart(14.5, 15, 45, 120)).toBe(15)
        expect(resolveEditorPlayStart(25, 15, 45, 120)).toBe(25)
        expect(resolveEditorPlayStart(44.95, 15, 45, 120)).toBe(15)
        expect(resolveEditorPlayStart(60, 15, 45, 120)).toBe(15)
        expect(resolveEditorPlayStart(119.95, 10, 0, 120)).toBe(10)
        expect(resolveEditorPlayStart(50, 10, 0, 120)).toBe(50)
    })

    it("stops editor playback when reaching the Out point or video end", () => {
        expect(shouldStopAtOutPoint(44.5, 45, 120)).toBe(false)
        expect(shouldStopAtOutPoint(44.96, 45, 120)).toBe(true)
        expect(shouldStopAtOutPoint(45.2, 45, 120)).toBe(true)
        expect(shouldStopAtOutPoint(119.96, 0, 120)).toBe(true)
        expect(shouldStopAtOutPoint(10, 0, 0)).toBe(false)
    })

    it("evaluates online player seek threshold tightly in scrub mode and handles NaN currentTime", () => {
        expect(shouldSeekOnlinePlayer(10, 10.02, true)).toBe(false)
        expect(shouldSeekOnlinePlayer(10, 10.1, true)).toBe(true)
        expect(shouldSeekOnlinePlayer(10, 11, false)).toBe(false)
        expect(shouldSeekOnlinePlayer(10, 12.5, false)).toBe(true)
        expect(shouldSeekOnlinePlayer(Number.NaN, 0, true)).toBe(true)
        expect(shouldSeekOnlinePlayer(0, -1, true)).toBe(false)
    })

    it("keeps YouTube and Vimeo scrub seeking responsive without dropping handle drags", () => {
        const root = path.resolve(__dirname, "../../../../..")
        const yt = fs.readFileSync(path.join(root, "src/frontend/components/drawer/player/YouTube.svelte"), "utf8")
        const vm = fs.readFileSync(path.join(root, "src/frontend/components/drawer/player/Vimeo.svelte"), "utf8")
        const mi = fs.readFileSync(path.join(root, "src/frontend/components/slide/views/MediaItem.svelte"), "utf8")
        const vt = fs.readFileSync(path.join(root, "src/frontend/components/edit/tools/VideoTrim.svelte"), "utf8")

        // YouTube must track loaded + videoTime, queue pending seeks instead of dropping, and allow editor audio when playing
        expect(yt).toContain("$: if (loaded && videoTime !== undefined) seekPlayer(videoTime)")
        expect(yt).toContain("pendingSeekTime")
        expect(yt).toContain("editorAudible: scrub && !paused && !$currentWindow")

        // Vimeo must allow seeking back to 0 and queue pending seeks
        expect(vm).toContain("if (targetTime >= 0)")
        expect(vm).toContain("pendingSeekTime = target")
        expect(vm).toContain("editorAudible: scrub && !videoData?.paused && !$currentWindow")

        // MediaItem must mount local video in editor for instant scrubbing & playback
        expect(mi).toContain("{#if isEditorVideo}")
        expect(mi).toContain("shouldStopAtOutPoint")

        // VideoTrim must expose play/pause transport controls and scrub on handle pointerdown
        expect(vt).toContain("on:click={togglePlay}")
        expect(vt).toContain('scrubTo(which === "in" ? fromTime : toTime || max)')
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
