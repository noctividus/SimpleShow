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
        expect(result.ai).toEqual(old.ai)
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
