import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import type { Show } from "../../../types/Show"
import { convertOldShowValues } from "./legacyShow"

// Legacy FreeShow/SimpleShow data can carry timeline (and old slide recording) metadata.
// Timelines are no longer supported: such shows must load cleanly and never play a timeline.

function legacyShow(): Show {
    return {
        name: "Legacy show",
        category: null,
        settings: { activeLayout: "default", template: null },
        timestamps: { created: 1, modified: 1, used: 1 },
        meta: {},
        media: { a1: { path: "C:/audio/song.mp3" } },
        slides: {
            s1: {
                group: "Verse",
                color: null,
                settings: {},
                notes: "",
                items: [{ style: "top:0px;left:0px;", lines: [{ align: "", text: [{ value: "Hello", style: "font-size:40px;" }] }] }],
                timeline: {
                    loop: true,
                    actions: [
                        { id: "k1", time: 0, name: "Opacity", type: "style", data: { indexes: [0], key: "opacity", value: 0, type: "item" } },
                        { id: "k2", time: 2000, name: "Opacity", type: "style", data: { indexes: [0], key: "opacity", value: 1, type: "item" } }
                    ]
                }
            } as any,
            s2: { group: null, color: null, settings: {}, notes: "", items: [], children: ["s1"] } as any
        },
        layouts: {
            default: {
                name: "Default",
                notes: "",
                slides: [{ id: "s1", audio: ["a1"], actions: { slideActions: [{ triggers: ["start_slide_recording"] }] } } as any],
                timeline: {
                    actions: [
                        { id: "t1", time: 0, name: "Slide", type: "slide", data: { id: "s1", index: 0 } },
                        { id: "t2", time: 1000, name: "Audio", type: "audio", duration: 5, data: { path: "C:/audio/song.mp3" } },
                        { id: "t3", time: 1500, name: "Action", type: "action", data: { triggers: ["clear_all"] } }
                    ]
                },
                recording: [{ sequence: [{ slideRef: { id: "s1", index: 0 }, time: 3000 }] }]
            } as any
        }
    } as any
}

describe("legacy shows with timeline data", () => {
    it("survives the JSON round trip used when reading a show file, keeping its slides", () => {
        const show: Show = JSON.parse(JSON.stringify(["legacy-id", legacyShow()]))[1]
        expect(show).toBeTruthy()
        expect(Object.keys(show!.slides).sort()).toEqual(["s1", "s2"])
        expect(show!.slides.s1.items).toHaveLength(1)
    })

    it("does not convert old slide recordings into a timeline or alter legacy fields", async () => {
        const show = legacyShow()
        const before = JSON.stringify(show)
        const result = await convertOldShowValues(show)
        expect(result).toBe(show)
        expect(JSON.stringify(result)).toBe(before)
        expect((result.layouts.default as any).recording).toHaveLength(1)
        expect((result.layouts.default.slides[0] as any).audio).toEqual(["a1"])
    })

    it("tolerates malformed legacy timeline and recording data", async () => {
        const show = legacyShow()
        ;(show.layouts.default as any).recording = [{ sequence: null }, null]
        ;(show.layouts.default as any).timeline = { actions: "broken" }
        ;(show.slides.s1 as any).timeline = null
        await expect(convertOldShowValues(show)).resolves.toBe(show)
        expect(() => JSON.parse(JSON.stringify(show))).not.toThrow()

        const noLayouts = { ...legacyShow(), layouts: undefined } as any
        await expect(convertOldShowValues(noLayouts)).resolves.toBe(noLayouts)
    })
})

describe("show loading keeps legacy data but never uses it", () => {
    const helpers = join(__dirname)

    it("the open and import paths still run the legacy compatibility step", () => {
        const setShow = readFileSync(join(helpers, "setShow.ts"), "utf8")
        const importHelpers = readFileSync(join(helpers, "..", "..", "converters", "importHelpers.ts"), "utf8")
        expect(setShow).toContain("await convertOldShowValues(value)")
        expect(importHelpers).toContain("await convertOldShowValues(show)")
    })

    it("the legacy compatibility step no longer builds a timeline from old recordings", () => {
        const legacy = readFileSync(join(helpers, "legacyShow.ts"), "utf8")
        expect(legacy).not.toMatch(/layout\.timeline\s*=/)
        expect(legacy).not.toMatch(/delete layout\.recording/)
        expect(legacy).not.toMatch(/getDuration/)
    })

    it("loading repairs (fixShowIssues) do not look at timeline data", () => {
        const importHelpers = readFileSync(join(helpers, "..", "..", "converters", "importHelpers.ts"), "utf8")
        const start = importHelpers.indexOf("export function fixShowIssues")
        expect(start).toBeGreaterThan(-1)
        const body = importHelpers.slice(start, importHelpers.indexOf("\n}", start))
        expect(body).not.toMatch(/timeline|recording/i)
    })
})

describe("no timeline playback hooks remain", () => {
    const srcRoot = join(__dirname, "..", "..", "..")

    function sourceFiles(dir: string, out: string[] = []): string[] {
        for (const name of readdirSync(dir)) {
            const full = join(dir, name)
            if (statSync(full).isDirectory()) sourceFiles(full, out)
            else if (/\.(ts|svelte|js)$/.test(name) && !name.endsWith(".test.ts")) out.push(full)
        }
        return out
    }

    it("removed the slide timeline engine", () => {
        expect(existsSync(join(srcRoot, "frontend", "components", "timeline", "SlideTimeline.ts"))).toBe(false)
        expect(existsSync(join(srcRoot, "frontend", "components", "timeline", "TimelinePlayback.ts"))).toBe(false)
        expect(existsSync(join(srcRoot, "frontend", "components", "timeline", "ShowTimeline.ts"))).toBe(false)
    })

    it("no source file imports or drives timeline playback", () => {
        const forbidden = /SlideTimeline|TimelinePlayback|ShowTimeline|TimelineActions|getActiveTimelinePlayback|startTimeline\(|timelineItems|setupTimeline|\.timeline\?\.actions|\.timeline\.actions|\.timeline\?\.loop/
        const offenders = sourceFiles(srcRoot)
            .filter((file) => forbidden.test(readFileSync(file, "utf8")))
            .map((file) => file.slice(srcRoot.length + 1))
        expect(offenders).toEqual([])
    })

    it("slide output renders the stored items directly", () => {
        const slideContent = readFileSync(join(srcRoot, "frontend", "components", "output", "layers", "SlideContent.svelte"), "utf8")
        expect(slideContent).not.toMatch(/timeline/i)
        expect(slideContent).toContain("item={item}")
    })
})

