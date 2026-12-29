
import { describe, expect, it, vi, afterEach } from "vitest"
import { getScrubThumbValue, isOnlineVideoLive, normalizeYouTubeVideoId, shouldMuteOnlineOutput } from "./onlinePlayback"
import { getYouTubeData } from "../drawer/player/playerHelper"
import { hasOnlinePreview } from "./onlinePreview"
import fs from "fs"
import path from "path"

describe("online playback regressions", () => {
    it("does not treat a missing duration as a live stream", () => {
        expect(isOnlineVideoLive({ duration: 0 })).toBe(false)
        expect(isOnlineVideoLive({ duration: 0, isLive: false })).toBe(false)
        expect(isOnlineVideoLive(null)).toBe(false)
        expect(isOnlineVideoLive({ duration: 120, isLive: true })).toBe(true)
    })

    it("keeps the scrub thumb at the start when duration is unknown", () => {
        // duration 0 and a start offset (for example 1:26) used to clamp the thumb to the end
        expect(getScrubThumbValue(0, 86, false, 0)).toBe(0)
        expect(getScrubThumbValue(0, 86, false, 40)).toBe(0)
        expect(getScrubThumbValue(200, 50, false, 0)).toBe(50)
        expect(getScrubThumbValue(200, 250, false, 0)).toBe(200)
        expect(getScrubThumbValue(200, 10, true, 75)).toBe(75)
    })

    it("plays YouTube/Vimeo audio only from the output player that renders the live output (REG-019)", () => {
        // the output player follows the synced mute flag, and an explicit mute always wins
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: false, playbackStarted: false })).toBe(true)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: false, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: false, muteSynced: true, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: true, playbackStarted: true })).toBe(true)
        // an on-screen output window that only draws captured frames never plays sound
        expect(shouldMuteOnlineOutput({ currentWindow: "output", presenting: true, muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
        // everything in the main window stays muted: preview, mirrors, slides, editor
        expect(shouldMuteOnlineOutput({ currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ currentWindow: null, muted: false, muteSynced: false, playbackStarted: true })).toBe(true)
    })

    it("has no separate audio host and keeps the mirror-audio plumbing removed (REG-019)", () => {
        const root = path.resolve(__dirname, "../../../..")
        const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8")
        const app = read("src/frontend/App.svelte")
        expect(app).not.toContain("OnlineAudioHost")
        expect(fs.existsSync(path.join(root, "src/frontend/components/media/video/OnlineAudioHost.svelte"))).toBe(false)

        const yt = read("src/frontend/components/drawer/player/YouTube.svelte")
        const vm = read("src/frontend/components/drawer/player/Vimeo.svelte")
        expect(yt).toContain("presenting: $presenting")
        expect(vm).toContain("presenting: $presenting")
        // no host-specific sync thresholds remain
        expect(yt).toContain("if (!shouldSeekOnlinePlayer(current, time, scrub)) return")

        const player = read("src/frontend/components/system/Player.svelte")
        const files = [
            "src/frontend/components/output/Output.svelte",
            "src/frontend/components/output/layers/Background.svelte",
            "src/frontend/components/output/layers/BackgroundMedia.svelte",
            "src/frontend/components/output/layers/SlideContent.svelte",
            "src/frontend/components/output/preview/MultiOutputs.svelte",
            "src/frontend/components/output/preview/PreviewOutput.svelte",
            "src/frontend/components/slide/SlideItems.svelte",
            "src/frontend/components/slide/Textbox.svelte",
            "src/frontend/components/slide/views/MediaItem.svelte",
            "src/frontend/components/system/Player.svelte",
            "src/frontend/components/drawer/player/YouTube.svelte",
            "src/frontend/components/drawer/player/Vimeo.svelte"
        ]
        for (const rel of files) {
            const text = read(rel)
            expect(text, rel).not.toContain("allowMirrorAudio")
            expect(text, rel).not.toContain("audibleMirror")
            expect(text, rel).not.toContain("audioOnly")
            expect(text, rel).not.toContain("editorAudible")
            expect(text, rel).not.toContain("audioHost")
        }
        // output windows still resolve streaming slide player data from the shows cache
        expect(player).toContain("findSlidePlayerData($showsCache, id)")
        // a presenting output window draws frames instead of mounting the output content
        const mainOutput = read("src/frontend/MainOutput.svelte")
        expect(mainOutput).toContain("{#if $presenting}")
    })

    it("mirrors the live output in the preview while a streaming video is live (REG-019)", () => {
        const base = { outputId: "default", playingVideos: [], items: [], background: null, playerVideos: {} }
        expect(hasOnlinePreview({ ...base, items: [{ type: "media", src: "a", player: { type: "youtube", id: "5s2Qg8iPILs" } }] })).toBe(true)
        expect(hasOnlinePreview({ ...base, items: [{ type: "media", src: "a", player: { type: "vimeo", id: "123" } }] })).toBe(true)
        expect(hasOnlinePreview({ ...base, background: { type: "player", path: "bg" }, playerVideos: { bg: { type: "vimeo" } } })).toBe(true)
        expect(hasOnlinePreview({ ...base, playingVideos: [{ isOnline: true, linkedOutputIds: ["default"] }] })).toBe(true)
        // local video keeps its existing preview
        expect(hasOnlinePreview({ ...base, items: [{ type: "media", src: "C:/video.mp4" }], playingVideos: [{ isOnline: false, linkedOutputIds: ["default"] }] })).toBe(false)
        // another output's streaming video does not change this preview
        expect(hasOnlinePreview({ ...base, playingVideos: [{ isOnline: true, linkedOutputIds: ["second"] }] })).toBe(false)

        const root = path.resolve(__dirname, "../../../..")
        const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8")
        const preview = read("src/frontend/components/output/preview/PreviewOutput.svelte")
        // the captured preview replaces the independent mirror, even before the first frame
        expect(preview).toMatch(/\{:else if onlinePreview\}\s*<OnlineOutputPreview \{outputId\} \/>\s*\{:else\}/)
        const live = read("src/frontend/components/output/preview/OnlineOutputPreview.svelte")
        expect(live).toContain("audio: false")
        expect(live).toContain('chromeMediaSource: "tab"')
        expect(live).toMatch(/<video class="onlineOutputPreview"[^>]*\bmuted\b/)
        expect(live).not.toContain("<iframe")
        const electron = read("src/electron/output/OutputHelper.ts")
        expect(electron).toContain("OutputPresenter.isPresenting(data.id) ? output.captureWindow : null")
        expect(electron).toContain("const source = capture || output?.window")
        // closing the output must not reset kiosk mode on a window that is not in kiosk mode
        const visibility = read("src/electron/output/helpers/OutputVisibility.ts")
        expect(visibility).toContain("if (window.isKiosk()) window.setKiosk(false)")
        expect(visibility).not.toMatch(/^\s*window\.setKiosk\(false\)/m)
    })

    it("keeps the slide editor silent for local, YouTube and Vimeo video (REG-019)", () => {
        const root = path.resolve(__dirname, "../../../..")
        const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8")
        const trim = read("src/frontend/components/edit/tools/VideoTrim.svelte")
        const mediaItem = read("src/frontend/components/slide/views/MediaItem.svelte")
        const stores = read("src/frontend/stores.ts")

        expect(trim).not.toContain("toggleMute")
        expect(trim).not.toContain("isMuted")
        expect(stores).not.toContain("playing?: boolean; muted?: boolean")
        // local editor video element is always muted
        expect(mediaItem).toContain("scrubVideo.muted = true")
        expect(mediaItem).not.toContain("scrubVideo.muted = editorMuted")
        expect(mediaItem).not.toContain("muted={!editorPlaying || editorMuted}")
        // online editor player is always muted
        expect(mediaItem).toContain("const nextMuted = true")
        // editor scrub player is in the main window, which never plays online audio
        expect(mediaItem).toMatch(/<Player id=\{item\.src \|\| ""\} scrub /)
        expect(mediaItem).not.toMatch(/<Player[^>]*scrub[^>]*audioHost/)
    })

    it("normalizes YouTube video IDs safely without throwing on empty or non-string values", () => {
        expect(normalizeYouTubeVideoId(null)).toBe("")
        expect(normalizeYouTubeVideoId(undefined)).toBe("")
        expect(normalizeYouTubeVideoId("")).toBe("")
        expect(normalizeYouTubeVideoId("a06-yz1TVxE")).toBe("a06-yz1TVxE")
        expect(normalizeYouTubeVideoId("https://youtu.be/a06-yz1TVxE?list=PL123")).toBe("a06-yz1TVxE")
    })

    it("enables Chromium autoplay without user gesture for embedded YouTube/Vimeo audio", () => {
        const switches = fs.readFileSync(path.resolve(__dirname, "../../../electron/utils/commandLineSwitches.ts"), "utf8")
        expect(switches).toContain('appendSwitch("autoplay-policy", "no-user-gesture-required")')
    })

    it("resolves streaming slide player data from the shows cache when playerVideos is missing (output windows)", () => {
        const root = path.resolve(__dirname, "../../../..")
        const player = fs.readFileSync(path.join(root, "src/frontend/components/system/Player.svelte"), "utf8")
        expect(player).toContain("findSlidePlayerData($showsCache, id)")
        expect(player).toContain("item.player")
    })
})


describe("getYouTubeData concurrent lookups", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it("shares an in-flight lookup instead of returning duration 0", async () => {
        const html = '"lengthSeconds":"3398","isLiveNow":false'
        let calls = 0
        vi.stubGlobal("fetch", async (url: string) => {
            calls++
            await new Promise((resolve) => setTimeout(resolve, 20))
            if (String(url).includes("oembed")) {
                return { ok: true, json: async () => ({ title: "Visiting Iraq" }) }
            }
            return { ok: true, text: async () => html }
        })

        const [first, second] = await Promise.all([getYouTubeData("a06-yz1TVxE"), getYouTubeData("a06-yz1TVxE")])
        expect(first.duration).toBe(3398)
        expect(second.duration).toBe(3398)
        expect(second.name).toBe("Visiting Iraq")
        expect(calls).toBe(2)
    })
})

describe("import progress popup labels", () => {
    it("uses translated Importing title and Cancel label", () => {
        const root = path.resolve(__dirname, "../../../..")
        const popup = fs.readFileSync(path.join(root, "src/frontend/components/main/Popup.svelte"), "utf8")
        const progress = fs.readFileSync(path.join(root, "src/frontend/components/main/popups/ImportProgress.svelte"), "utf8")
        const en = JSON.parse(fs.readFileSync(path.join(root, "public/lang/en.json"), "utf8"))
        expect(popup).toContain('popupId === "import_progress"')
        expect(popup).toContain('popup.importing')
        expect(progress).toContain('popup.cancel')
        expect(progress).not.toContain('actions.cancel')
        expect(en.popup.importing).toBe("Importing...")
        expect(en.popup.cancel).toBe("Cancel")
        expect(en.actions.cancel).toBeUndefined()
    })
})
