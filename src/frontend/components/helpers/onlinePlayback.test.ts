
import { describe, expect, it, vi, afterEach } from "vitest"
import { getScrubThumbValue, isOnlineVideoLive, shouldMuteOnlineOutput } from "./onlinePlayback"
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
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: false, playbackStarted: false })).toBe(true)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: false, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: false, muteSynced: true, playbackStarted: true })).toBe(false)
        expect(shouldMuteOnlineOutput({ currentWindow: "output", muted: true, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ preview: true, currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
        expect(shouldMuteOnlineOutput({ mirror: true, currentWindow: null, muted: false, muteSynced: true, playbackStarted: true })).toBe(true)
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
