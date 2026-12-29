
import { describe, expect, it, vi, afterEach } from "vitest"
import { getScrubThumbValue, isOnlineVideoLive, normalizeYouTubeVideoId, shouldMuteOnlineOutput } from "./onlinePlayback"
import { getYouTubeData } from "../drawer/player/playerHelper"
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

    it("plays YouTube/Vimeo audio only from the dedicated main-window audio host (REG-019)", () => {
        // host follows the synced mute flag, and an explicit mute always wins
        expect(shouldMuteOnlineOutput({ audioHost: true, currentWindow: null, muted: true, muteSynced: false, playbackStarted: false })).toBe(true)
        expect(shouldMuteOnlineOutput({ audioHost: true, currentWindow: null, muted: true, muteSynced: false, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ audioHost: true, currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ audioHost: true, currentWindow: null, muted: true, muteSynced: true, playbackStarted: true })).toBe(true)
        // a host flag in an output window never plays sound
        expect(shouldMuteOnlineOutput({ audioHost: true, currentWindow: "output", muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
        // every visible player stays muted: preview, mirror, output window, editor scrub
        expect(shouldMuteOnlineOutput({ currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ currentWindow: null, muted: false, muteSynced: false, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
    })

    it("mounts the audio host in the main window outside the preview and removes the mirror-audio plumbing (REG-019)", () => {
        const root = path.resolve(__dirname, "../../../..")
        const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8")
        const app = read("src/frontend/App.svelte")
        const host = read("src/frontend/components/media/video/OnlineAudioHost.svelte")
        const layout = read("src/frontend/MainLayout.svelte")

        // mounted beside MainLayout in the main-window branch, not inside the preview or right panel
        expect(app).toContain("<OnlineAudioHost />")
        expect(app.indexOf("<OnlineAudioHost />")).toBeGreaterThan(app.indexOf("<MainLayout />"))
        expect(layout).not.toContain("OnlineAudioHost")

        // driven by VideoPlayer playback state, only for online videos, only in the main window
        expect(host).toContain("$playingVideos.filter((video) => video.isOnline)")
        expect(host).toContain("!$currentWindow")
        expect(host).toContain("<Player id={host.path} outputId={host.outputId} audioHost />")
        // torn down when nothing online is playing
        expect(host).toContain("{#if hosts.length}")
        // rendered but not visible, and not display:none / visibility:hidden
        expect(host).toContain("opacity: 0;")
        expect(host).not.toContain("display: none")
        expect(host).not.toContain("visibility: hidden")

        const player = read("src/frontend/components/system/Player.svelte")
        expect(player).toContain("{audioHost}")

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
        }
        // output windows still resolve streaming slide player data from the shows cache
        expect(player).toContain("findSlidePlayerData($showsCache, id)")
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
        // editor scrub player is never the audio host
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
