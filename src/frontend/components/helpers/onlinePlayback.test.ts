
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

    it("unmutes the output player after playback starts if mute state never synced", () => {
        // output windows never host YouTube/Vimeo audio; the main preview does
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: false, playbackStarted: false })).toBe(true)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: false, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ preview: true, currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ mirror: true, currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
    })

    it("plays a single main-window preview audio stream whether or not an external output window is open", () => {
        expect(shouldMuteOnlineOutput({ mirror: true, allowMirrorAudio: true, outputDisplay: false, currentWindow: null, muted: true, muteSynced: false, playbackStarted: false })).toBe(true)
        expect(shouldMuteOnlineOutput({ mirror: true, allowMirrorAudio: true, outputDisplay: false, currentWindow: null, muted: true, muteSynced: false, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ mirror: true, allowMirrorAudio: true, outputDisplay: false, currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ mirror: true, allowMirrorAudio: true, outputDisplay: false, currentWindow: null, muted: true, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ mirror: true, allowMirrorAudio: true, outputDisplay: true, currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ mirror: true, allowMirrorAudio: true, outputDisplay: true, currentWindow: null, muted: true, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ mirror: false, allowMirrorAudio: false, outputDisplay: true, currentWindow: "output", muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ mirror: true, allowMirrorAudio: false, outputDisplay: false, currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
    })

    it("allows unmuted audio while playing in the slide editor and stays muted when paused or muted", () => {
        expect(shouldMuteOnlineOutput({ editorAudible: true, currentWindow: null, muted: false })).toBe(false)
        expect(shouldMuteOnlineOutput({ editorAudible: true, currentWindow: null, muted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ editorAudible: false, currentWindow: null, muted: false })).toBe(true)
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

    it("threads mirror and allowMirrorAudio through the slide-item chain to MediaItem Player (REG-017)", () => {
        const root = path.resolve(__dirname, "../../../..")
        const previewOutput = fs.readFileSync(path.join(root, "src/frontend/components/output/preview/PreviewOutput.svelte"), "utf8")
        const output = fs.readFileSync(path.join(root, "src/frontend/components/output/Output.svelte"), "utf8")
        const slideContent = fs.readFileSync(path.join(root, "src/frontend/components/output/layers/SlideContent.svelte"), "utf8")
        const textbox = fs.readFileSync(path.join(root, "src/frontend/components/slide/Textbox.svelte"), "utf8")
        const slideItems = fs.readFileSync(path.join(root, "src/frontend/components/slide/SlideItems.svelte"), "utf8")
        const mediaItem = fs.readFileSync(path.join(root, "src/frontend/components/slide/views/MediaItem.svelte"), "utf8")

        // PreviewOutput -> Output (must not disable allowMirrorAudio when capturedOutputs is set)
        expect(previewOutput).toContain("allowMirrorAudio: audibleMirror")
        expect(previewOutput).toContain("export let audibleMirror = false")
        // capture frames must not destroy the audible mirror
        expect(previewOutput).not.toContain("{#if !captured || !hadFrame}")
        const multi = fs.readFileSync(path.join(root, "src/frontend/components/output/preview/MultiOutputs.svelte"), "utf8")
        const selector = fs.readFileSync(path.join(root, "src/frontend/components/main/popups/OutputSelector.svelte"), "utf8")
        expect(multi).toContain("audibleMirror={output.id === audiblePreviewId}")
        expect(selector).not.toContain("audibleMirror")
        expect(previewOutput).not.toContain("allowMirrorAudio: !captured")
        // Output -> SlideContent
        expect(output).toMatch(/<SlideContent[\s\S]*?\{mirror\}[\s\S]*?\{allowMirrorAudio\}/)
        // SlideContent -> visible Textbox items, but NOT hidden autosize-precompute probe
        expect(slideContent).toContain("export let allowMirrorAudio = false")
        const [visiblePart, precomputePart] = slideContent.split("autosize-precompute")
        expect(visiblePart).toContain("{allowMirrorAudio}")
        expect(precomputePart).toBeTruthy()
        expect(precomputePart).not.toContain("allowMirrorAudio")
        // Textbox -> SlideItems
        expect(textbox).toContain("export let allowMirrorAudio = false")
        expect(textbox).toMatch(/<SlideItems[\s\S]*?\{mirror\}[\s\S]*?\{allowMirrorAudio\}/)
        // SlideItems -> MediaItem (never audible on stage previews)
        expect(slideItems).toContain("export let mirror = false")
        expect(slideItems).toContain("export let allowMirrorAudio = false")
        expect(slideItems).toContain("allowMirrorAudio={allowMirrorAudio && !isStage}")
        // MediaItem -> live output/preview Player (not editor scrub Player)
        expect(mediaItem).toContain("export let mirror = false")
        expect(mediaItem).toContain("export let allowMirrorAudio = false")
        expect(mediaItem).toContain('<Player id={item.src || ""} {outputId} preview={!outputId} {mirror} {allowMirrorAudio} />')
        expect(mediaItem).not.toMatch(/<Player[^>]*scrub[^>]*allowMirrorAudio/)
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
