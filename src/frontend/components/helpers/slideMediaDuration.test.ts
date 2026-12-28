import { describe, expect, it } from "vitest"
import { findAudioPlayback, findVideoPlayback, formatMediaTime, getMediaRemaining, getMediaTiming, getSlideMediaLabels, getSlideMediaSource, getSlidePlaybackSnapshot, splitVideoStateKey, videoStateKeyMatchesPath } from "./slideMediaDuration"

const labels = (duration: number, from?: number, to?: number, playback?: { playing: boolean; currentTime?: number }) => getSlideMediaLabels(getMediaTiming(duration, from, to), playback)

describe("formatMediaTime", () => {
    it("formats M:SS", () => {
        expect(formatMediaTime(0)).toBe("0:00")
        expect(formatMediaTime(5)).toBe("0:05")
        expect(formatMediaTime(15)).toBe("0:15")
        expect(formatMediaTime(58)).toBe("0:58")
        expect(formatMediaTime(70)).toBe("1:10")
        expect(formatMediaTime(85)).toBe("1:25")
        expect(formatMediaTime(95)).toBe("1:35")
        expect(formatMediaTime(600)).toBe("10:00")
    })

    it("floors fractional seconds", () => {
        expect(formatMediaTime(95.9)).toBe("1:35")
        expect(formatMediaTime(94.9999999)).toBe("1:35")
    })

    it("uses H:MM:SS from one hour up", () => {
        expect(formatMediaTime(3600)).toBe("1:00:00")
        expect(formatMediaTime(3723)).toBe("1:02:03")
        expect(formatMediaTime(36000)).toBe("10:00:00")
    })

    it("treats invalid or negative values as 0:00", () => {
        expect(formatMediaTime(NaN)).toBe("0:00")
        expect(formatMediaTime(-4)).toBe("0:00")
        expect(formatMediaTime(Infinity)).toBe("0:00")
    })
})

describe("untrimmed media", () => {
    it("shows the full range and total", () => {
        expect(labels(95)).toEqual({ left: "0:00 to 1:35", right: "1:35 Total", playing: false })
    })

    it("handles durations over an hour", () => {
        expect(labels(3723)).toEqual({ left: "0:00 to 1:02:03", right: "1:02:03 Total", playing: false })
        expect(labels(7323, 3600, 3660)).toEqual({ left: "1:00:00 to 1:01:00", right: "1:00 Total", playing: false })
    })
})

describe("playing media", () => {
    it("shows the remaining time", () => {
        expect(labels(95, undefined, undefined, { playing: true, currentTime: 37 })).toEqual({ left: "0:00 to 1:35", right: "0:58 Remaining", playing: true })
    })

    it("clamps remaining at 0:00 past the end", () => {
        expect(labels(95, undefined, undefined, { playing: true, currentTime: 96 })).toMatchObject({ right: "0:00 Remaining" })
        expect(labels(95, 15, 85, { playing: true, currentTime: 90 })).toMatchObject({ right: "0:00 Remaining" })
    })

    it("counts remaining down to the out point when trimmed", () => {
        expect(labels(95, 15, 85, { playing: true, currentTime: 27 })).toEqual({ left: "0:15 to 1:25", right: "0:58 Remaining", playing: true })
    })

    it("never shows more remaining than the trimmed length", () => {
        expect(getMediaRemaining(getMediaTiming(95, 15, 85)!, 0)).toBe(70)
    })

    it("shows the total when not playing", () => {
        expect(labels(95, undefined, undefined, { playing: false, currentTime: 37 })).toMatchObject({ right: "1:35 Total" })
    })
})

describe("trimmed media", () => {
    it("shows in/out and the trimmed total", () => {
        expect(labels(95, 15, 85)).toEqual({ left: "0:15 to 1:25", right: "1:10 Total", playing: false })
    })

    it("supports only an in point or only an out point", () => {
        expect(labels(95, 15)).toEqual({ left: "0:15 to 1:35", right: "1:20 Total", playing: false })
        expect(labels(95, undefined, 85)).toEqual({ left: "0:00 to 1:25", right: "1:25 Total", playing: false })
    })
})

describe("invalid trim points", () => {
    it("ignores negative or out-of-range in points", () => {
        expect(getMediaTiming(95, -5, undefined)).toEqual({ inTime: 0, outTime: 95, total: 95 })
        expect(getMediaTiming(95, 95, undefined)).toEqual({ inTime: 0, outTime: 95, total: 95 })
        expect(getMediaTiming(95, 120, undefined)).toEqual({ inTime: 0, outTime: 95, total: 95 })
    })

    it("ignores out points past the duration, at zero, or before the in point", () => {
        expect(getMediaTiming(95, undefined, 200)).toEqual({ inTime: 0, outTime: 95, total: 95 })
        expect(getMediaTiming(95, undefined, 0)).toEqual({ inTime: 0, outTime: 95, total: 95 })
        expect(getMediaTiming(95, 40, 30)).toEqual({ inTime: 40, outTime: 95, total: 55 })
        expect(getMediaTiming(95, 40, 40)).toEqual({ inTime: 40, outTime: 95, total: 55 })
    })

    it("ignores non-numeric trim points", () => {
        expect(getMediaTiming(95, "abc", "xyz")).toEqual({ inTime: 0, outTime: 95, total: 95 })
        expect(getMediaTiming(95, null, null)).toEqual({ inTime: 0, outTime: 95, total: 95 })
    })

    it("accepts an out point equal to the duration", () => {
        expect(getMediaTiming(95, 15, 95)).toEqual({ inTime: 15, outTime: 95, total: 80 })
    })
})

describe("missing duration", () => {
    it("returns no timing or labels", () => {
        for (const duration of [0, -1, NaN, Infinity, undefined, null]) {
            expect(getMediaTiming(duration as any, 0, 10)).toBeNull()
        }
        expect(getSlideMediaLabels(null)).toBeNull()
    })
})

describe("getSlideMediaSource", () => {
    const slide = (items: any[] = []) => ({ group: "", color: null, settings: {}, notes: "", items }) as any

    it("finds a video media item with its own trim", () => {
        const source = getSlideMediaSource(slide([{ type: "media", src: "C:\\Videos\\Video 1.mp4", fromTime: 15, toTime: 85 }]), { id: "a" }, {}, {})
        expect(source).toEqual({ kind: "video", path: "C:\\Videos\\Video 1.mp4", player: undefined, fromTime: 15, toTime: 85 })
    })

    it("finds online video items", () => {
        const source = getSlideMediaSource(slide([{ type: "media", src: "player1", player: { type: "youtube", id: "abc" } }]), { id: "a" }, {}, {})
        expect(source?.kind).toBe("video")
        expect(source?.player).toEqual({ type: "youtube", id: "abc" })
    })

    it("ignores image media items", () => {
        expect(getSlideMediaSource(slide([{ type: "media", src: "C:\\Photos\\a.png" }]), { id: "a" }, {}, {})).toBeNull()
        expect(getSlideMediaSource(slide([{ type: "text" }]), { id: "a" }, {}, {})).toBeNull()
    })

    it("finds a video background and uses global trim", () => {
        const source = getSlideMediaSource(slide(), { id: "a", background: "bg" }, { bg: { path: "C:\\v\\clip.mov" } }, { "C:\\v\\clip.mov": { fromTime: 2, toTime: 9 } })
        expect(source).toEqual({ kind: "video", path: "C:\\v\\clip.mov", fromTime: 2, toTime: 9 })
    })

    it("ignores image backgrounds", () => {
        expect(getSlideMediaSource(slide(), { id: "a", background: "bg" }, { bg: { path: "C:\\p\\a.jpg" } }, {})).toBeNull()
    })

    it("finds audio attached to the slide", () => {
        const source = getSlideMediaSource(slide(), { id: "a", audio: ["aud1"] }, { aud1: { path: "C:\\a\\song.mp3", type: "audio" } as any }, { "C:\\a\\song.mp3": { fromTime: 10 } })
        expect(source).toEqual({ kind: "audio", path: "C:\\a\\song.mp3", fromTime: 10, toTime: undefined })
    })

    it("prefers the video item over attached audio", () => {
        const source = getSlideMediaSource(slide([{ type: "media", src: "v.mp4" }]), { id: "a", audio: ["aud1"] }, { aud1: { path: "song.mp3" } }, {})
        expect(source?.kind).toBe("video")
    })
})

describe("playback lookup", () => {
    it("matches video state keys by path and prefers a playing one", () => {
        const states = { "C:\\v\\a.mp4_out1": { paused: true, currentTime: 3 }, "C:\\v\\a.mp4_out2": { paused: false, currentTime: 7 }, "C:\\v\\a.mp4x_out1": { paused: false, currentTime: 50 } }
        expect(findVideoPlayback(states, "C:\\v\\a.mp4")?.currentTime).toBe(7)
        expect(findVideoPlayback({ "C:\\v\\a.mp4_out1": { paused: true, currentTime: 3 } }, "C:\\v\\a.mp4")?.currentTime).toBe(3)
        expect(findVideoPlayback(states, "C:\\v\\b.mp4")).toBeNull()
    })

    it("matches audio entries by path, including indexed keys, and skips mics", () => {
        const playing = { "C:\\a\\song.mp3::1": { paused: false, path: "C:\\a\\song.mp3", audio: { currentTime: 12 } } }
        expect(findAudioPlayback(playing, "C:\\a\\song.mp3")?.audio?.currentTime).toBe(12)
        expect(findAudioPlayback({ mic1: { isMic: true, path: "mic1" } }, "mic1")).toBeNull()
        expect(findAudioPlayback(playing, "other.mp3")).toBeNull()
    })
})

describe("live playback snapshot (title-bar Remaining clock)", () => {
    const video = (path: string) => ({ kind: "video" as const, path })
    const audio = (path: string) => ({ kind: "audio" as const, path })
    const right = (source: any, states: any, playing: any, now: number, from?: number, to?: number, probed = 0) => {
        const snap = getSlidePlaybackSnapshot(source, states, playing, now)
        const duration = probed > 0 ? probed : snap.duration
        return getSlideMediaLabels(getMediaTiming(duration, from, to), { playing: snap.playing, currentTime: snap.playing ? snap.currentTime : undefined })?.right
    }

    it("splits state keys the same way as the right-bar player list", () => {
        expect(splitVideoStateKey("C:\\v\\a.mp4_main")).toEqual({ path: "C:\\v\\a.mp4", outputId: "main" })
        expect(splitVideoStateKey("nounderscore")).toEqual({ path: "nounderscore", outputId: "" })
    })

    it("matches item and background video keys despite slash, case or encoding differences", () => {
        expect(videoStateKeyMatchesPath("C:\\Videos\\Clip 1.mp4_out1", "C:\\Videos\\Clip 1.mp4")).toBe(true)
        expect(videoStateKeyMatchesPath("C:/Videos/Clip 1.mp4_out1", "C:\\Videos\\Clip 1.mp4")).toBe(true)
        expect(videoStateKeyMatchesPath("c:\\videos\\clip 1.mp4_out1", "C:\\Videos\\Clip 1.mp4")).toBe(true)
        expect(videoStateKeyMatchesPath("C:\\Videos\\Clip%201.mp4_out1", "C:\\Videos\\Clip 1.mp4")).toBe(true)
        expect(videoStateKeyMatchesPath("C:\\v\\a.mp4x_out1", "C:\\v\\a.mp4")).toBe(false)
        expect(videoStateKeyMatchesPath("C:\\v\\b.mp4_out1", "C:\\v\\a.mp4")).toBe(false)
    })

    it("slide item video: switches to Remaining and counts down as state updates arrive", () => {
        const src = video("C:\\v\\item.mp4")
        const at = 1_000_000
        const states = (t: number, ms: number) => ({ "C:\\v\\item.mp4_main": { type: "item", paused: false, currentTime: t, duration: 95, at: at + ms } })
        expect(right(src, states(10, 0), {}, at)).toBe("1:25 Remaining")
        expect(right(src, states(11, 1000), {}, at + 1000)).toBe("1:24 Remaining")
        expect(right(src, states(12, 2000), {}, at + 2000)).toBe("1:23 Remaining")
    })

    it("background video: advances smoothly between state updates while playing", () => {
        const src = video("C:\\v\\bg.mov")
        const at = 5_000_000
        const states = { "C:\\v\\bg.mov_main": { type: "background", paused: false, currentTime: 30, duration: 100, at } }
        expect(right(src, states, {}, at, undefined, undefined, 100)).toBe("1:10 Remaining")
        // no new state yet, 600 ms later the tick still moves the position forward
        expect(getSlidePlaybackSnapshot(src, states, {}, at + 600).currentTime).toBeCloseTo(30.6, 5)
        expect(right(src, states, {}, at + 1000, undefined, undefined, 100)).toBe("1:09 Remaining")
        // interpolation never runs more than one second past the last state
        expect(getSlidePlaybackSnapshot(src, states, {}, at + 5000).currentTime).toBeCloseTo(31, 5)
    })

    it("respects in/out trim points and clamps at 0:00", () => {
        const src = video("C:\\v\\trim.mp4")
        const at = 9_000_000
        const states = (t: number) => ({ "C:\\v\\trim.mp4_main": { paused: false, currentTime: t, duration: 95, at } })
        expect(right(src, states(27), {}, at, 15, 85)).toBe("0:58 Remaining")
        expect(right(src, states(90), {}, at, 15, 85)).toBe("0:00 Remaining")
    })

    it("returns to Total when the video is paused or stopped", () => {
        const src = video("C:\\v\\item.mp4")
        const at = 2_000_000
        expect(right(src, { "C:\\v\\item.mp4_main": { paused: true, currentTime: 40, duration: 95, at } }, {}, at)).toBe("1:35 Total")
        expect(right(src, {}, {}, at, undefined, undefined, 95)).toBe("1:35 Total")
        expect(getSlidePlaybackSnapshot(src, { "C:\\v\\item.mp4_main": { paused: true, currentTime: 40, duration: 95, at } }, {}, at + 3000).currentTime).toBe(40)
    })

    it("does not treat a live stream as a countdown", () => {
        const snap = getSlidePlaybackSnapshot(video("stream"), { stream_main: { paused: false, isLive: true, currentTime: 5, at: 1000 } }, {}, 1500)
        expect(snap.playing).toBe(false)
    })

    it("prefers the playing output when the same video is paused on another output", () => {
        const states = { "C:\\v\\a.mp4_out1": { paused: true, currentTime: 3, duration: 60 }, "C:\\v\\a.mp4_out2": { paused: false, currentTime: 20, duration: 60, at: 1000 } }
        const snap = getSlidePlaybackSnapshot(video("C:\\v\\a.mp4"), states, {}, 1000)
        expect(snap.playing).toBe(true)
        expect(snap.currentTime).toBe(20)
    })

    it("slide audio: reads the live position from the audio element", () => {
        const src = audio("C:\\a\\song.mp3")
        const element = { currentTime: 12, duration: 200, paused: false }
        const playing = { "C:\\a\\song.mp3": { paused: false, path: "C:\\a\\song.mp3", audio: element } }
        expect(right(src, {}, playing, 0)).toBe("3:08 Remaining")
        element.currentTime = 72
        expect(right(src, {}, playing, 0)).toBe("2:08 Remaining")
        element.currentTime = 150
        expect(right(src, {}, playing, 0, 10, 140)).toBe("0:00 Remaining")
        element.paused = true
        expect(right(src, {}, playing, 0)).toBe("3:20 Total")
    })

    it("reports nothing playing when there is no media source", () => {
        expect(getSlidePlaybackSnapshot(null, {}, {})).toEqual({ playing: false, currentTime: 0, duration: 0 })
    })
})
