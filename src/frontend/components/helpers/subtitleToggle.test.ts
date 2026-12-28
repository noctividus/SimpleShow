import { describe, expect, it } from "vitest"
import { applySubtitlesToVideoStates, applyYouTubeCaptions, areSubtitlesEnabled, extractYouTubeWidgetId, nextSubtitlesState, pathFromVideoStateKey, pickYouTubeCaptionTrack, subtitleLanguageToShow, subtitlesOnForWindow, syncedSubtitlesOn, youtubeCommandMessage } from "./subtitleToggle"

const tracks = [
    { lang: "en" },
    { lang: "es" }
]

describe("subtitles default off", () => {
    it("is off for a video that was never toggled", () => {
        expect(areSubtitlesEnabled({}, "C:/videos/a.mp4")).toBe(false)
        expect(areSubtitlesEnabled(null, "C:/videos/a.mp4")).toBe(false)
        expect(areSubtitlesEnabled({ "C:/videos/a.mp4": false }, "C:/videos/a.mp4")).toBe(false)
        expect(areSubtitlesEnabled({ other: true }, "C:/videos/a.mp4")).toBe(false)
    })

    it("is on only after being turned on for that video", () => {
        expect(areSubtitlesEnabled({ "C:/videos/a.mp4": true }, "C:/videos/a.mp4")).toBe(true)
    })

    it("toggles off -> on -> off", () => {
        const first = nextSubtitlesState(undefined)
        expect(first).toBe(true)
        const second = nextSubtitlesState(first)
        expect(second).toBe(false)
        expect(nextSubtitlesState(second)).toBe(true)
    })

    it("shows no local track while off, even with a saved subtitle choice", () => {
        expect(subtitleLanguageToShow(false, { subtitle: "en", tracks })).toBe("")
        expect(subtitleLanguageToShow(false, { tracks })).toBe("")
        expect(subtitleLanguageToShow(false, undefined)).toBe("")
    })

    it("shows the saved choice, or the first track, while on", () => {
        expect(subtitleLanguageToShow(true, { subtitle: "es", tracks })).toBe("es")
        expect(subtitleLanguageToShow(true, { tracks })).toBe("en")
        expect(subtitleLanguageToShow(true, { subtitle: "", tracks })).toBe("en")
    })

    it("falls back to the first track when the saved choice no longer exists", () => {
        expect(subtitleLanguageToShow(true, { subtitle: "de", tracks })).toBe("en")
    })

    it("keeps the saved choice while tracks are still loading", () => {
        expect(subtitleLanguageToShow(true, { subtitle: "en" })).toBe("en")
        expect(subtitleLanguageToShow(true, { tracks: [] })).toBe("")
    })
})

describe("synced playing state (output windows)", () => {
    it("splits path and output id", () => {
        expect(pathFromVideoStateKey("C:/videos/a_b.mp4_out1")).toBe("C:/videos/a_b.mp4")
    })

    it("is off when the state has no subtitles flag", () => {
        expect(syncedSubtitlesOn({ "a.mp4_out1": {} }, "a.mp4", "out1")).toBe(false)
        expect(syncedSubtitlesOn({}, "a.mp4", "out1")).toBe(false)
        expect(syncedSubtitlesOn(null, "a.mp4")).toBe(false)
    })

    it("follows the flag for this output", () => {
        expect(syncedSubtitlesOn({ "a.mp4_out1": { subtitles: true } }, "a.mp4", "out1")).toBe(true)
        expect(syncedSubtitlesOn({ "a.mp4_out1": { subtitles: false }, "a.mp4_out2": { subtitles: true } }, "a.mp4", "out1")).toBe(false)
    })

    it("falls back to any output for the same path (previews without an output id)", () => {
        expect(syncedSubtitlesOn({ "a.mp4_out2": { subtitles: true } }, "a.mp4", "")).toBe(true)
        expect(syncedSubtitlesOn({ "b.mp4_out2": { subtitles: true } }, "a.mp4", "out1")).toBe(false)
    })

    it("copies the on/off state into every entry of that video", () => {
        const states: any = { "a.mp4_out1": {}, "a.mp4_out2": { subtitles: true }, "b.mp4_out1": { subtitles: true } }
        expect(applySubtitlesToVideoStates(states, { "a.mp4": true })).toBe(true)
        expect(states["a.mp4_out1"].subtitles).toBe(true)
        expect(states["a.mp4_out2"].subtitles).toBe(true)
        expect(states["b.mp4_out1"].subtitles).toBe(false)
        expect(applySubtitlesToVideoStates(states, { "a.mp4": true })).toBe(false)
    })

    it("uses the local toggle in the main window and the synced state in output windows", () => {
        const local = { "a.mp4": true }
        const synced = { "a.mp4_out1": { subtitles: false } }
        expect(subtitlesOnForWindow(null, local, synced, "a.mp4", "out1")).toBe(true)
        expect(subtitlesOnForWindow(null, {}, { "a.mp4_out1": { subtitles: true } }, "a.mp4", "out1")).toBe(false)
        expect(subtitlesOnForWindow("output", local, synced, "a.mp4", "out1")).toBe(false)
        expect(subtitlesOnForWindow("output", {}, { "a.mp4_out1": { subtitles: true } }, "a.mp4", "out1")).toBe(true)
        expect(subtitlesOnForWindow("media", {}, {}, "a.mp4", "out1")).toBe(false)
    })
})

describe("YouTube captions commands", () => {
    it("builds IFrame API command messages", () => {
        expect(JSON.parse(youtubeCommandMessage("unloadModule", ["captions"]))).toMatchObject({ event: "command", func: "unloadModule", args: ["captions"] })
        expect(JSON.parse(youtubeCommandMessage("loadModule", ["captions"]))).toMatchObject({ event: "command", func: "loadModule", args: ["captions"] })
    })
})
