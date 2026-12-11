import { describe, expect, it } from "vitest"
import { withoutScriptureSettings } from "./legacySettings"

describe("legacy scripture settings", () => {
    it("ignores removed settings and resets obsolete navigation without mutating the source", () => {
        const old = {
            scriptures: { kjv: { name: "KJV" } }, scriptureSettings: { template: "scripture" },
            drawerTabsData: { scripture: { activeSubTab: "kjv" }, shows: { activeSubTab: "all" } },
            activeDrawerTab: "scripture", activeTab: "scripture", view: "scripture",
            styles: { main: { template: "normal", templateScripture: "old", templateScripture_2: "old2" } },
            ai: { scripture: { confidence: "ask" } }, cloudSyncData: { provider: "s3" }
        }
        const result = withoutScriptureSettings(old)
        expect(result).not.toHaveProperty("scriptures")
        expect(result).not.toHaveProperty("scriptureSettings")
        expect(result.drawerTabsData).toEqual({ shows: { activeSubTab: "all" } })
        expect([result.activeDrawerTab, result.activeTab, result.view]).toEqual(["shows", "shows", "shows"])
        expect(result.styles.main).toEqual({ template: "normal" })
        expect(result.ai).toEqual({})
        expect(old.ai.scripture.confidence).toBe("ask")
        expect(result.cloudSyncData).toEqual(old.cloudSyncData)
        expect(old.drawerTabsData.scripture.activeSubTab).toBe("kjv")
        expect(old.styles.main.templateScripture).toBe("old")
    })

    it("accepts missing settings and leaves legacy show reference and content intact", () => {
        expect(withoutScriptureSettings(null)).toBeNull()
        expect(withoutScriptureSettings(undefined)).toBeUndefined()
        const show = { reference: { type: "scripture", data: { version: "KJV" } }, slides: { one: { items: [{ lines: [{ text: [{ value: "Saved verse" }] }] }] } } }
        expect(withoutScriptureSettings({ shows: { old: show } })).toEqual({ shows: { old: show } })
    })
})

describe("legacy chord, lyrics and usage settings", () => {
    it("drops obsolete settings while retaining generic AI and show payloads", () => {
        const old = {
            USAGE: { all: [{ name: "Old show" }] }, usageLog: { all: [] },
            slidesOptions: { mode: "lyrics", columns: 4 }, editMode: "chords", activePopup: "choose_chord",
            special: { logSongUsage: true, transparentSlides: true },
            ai: { enabled: true, stt: { engine: "whisper" }, llm: { provider: "ollama" }, scripture: {}, lyrics: {} },
            shows: { old: { meta: { CCLI: "123" }, reference: { type: "scripture" }, origin: "legacy", slides: { one: { group: "Section", globalGroup: "verse", items: [{ chords: { enabled: true }, lines: [{ chords: [{ id: "c", key: "C", pos: 0 }], text: [{ value: "Saved text" }] }] }] } } } }
        }
        const before = JSON.stringify(old)
        const result = withoutScriptureSettings(old)
        expect(result).not.toHaveProperty("USAGE")
        expect(result).not.toHaveProperty("usageLog")
        expect(result.slidesOptions).toEqual({ mode: "grid", columns: 4 })
        expect(result.editMode).toBe("default")
        expect(result.activePopup).toBe("")
        expect(result.special).toEqual({ transparentSlides: true })
        expect(result.ai).toEqual({ enabled: true, stt: old.ai.stt, llm: old.ai.llm })
        expect(result.shows).toEqual(old.shows)
        expect(JSON.stringify(old)).toBe(before)
    })
})

describe("retired provider navigation", () => {
    it("resets saved provider tabs while preserving Canva and folder navigation", () => {
        const old = { activeDrawerTab: "churchApps", drawerTabsData: { media: { activeSubTab: "amazinglife", enabled: true } } }
        expect(withoutScriptureSettings(old)).toEqual({ activeDrawerTab: "shows", drawerTabsData: { media: { activeSubTab: "all", enabled: true } } })
        expect(old.drawerTabsData.media.activeSubTab).toBe("amazinglife")
        for (const tab of ["canva", "my-media-folder"]) {
            const settings = { drawerTabsData: { media: { activeSubTab: tab } } }
            expect(withoutScriptureSettings(settings)).toEqual(settings)
        }
    })
})
