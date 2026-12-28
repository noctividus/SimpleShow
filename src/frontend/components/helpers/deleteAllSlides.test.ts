import { describe, expect, it } from "vitest"
import type { Show } from "../../../types/Show"
import { clearAllSlidesFromShow, countShowSlides, showHasSlides } from "./deleteAllSlides"

const show = (): Show => ({
    name: "Sunday Service",
    category: "cat1",
    settings: { activeLayout: "main", template: "theme1" },
    timestamps: { created: 1, modified: 2, used: 3 },
    meta: { title: "Sunday Service", author: "Someone" },
    metadata: { tags: ["tag1"] },
    slides: {
        a: { group: "Intro", color: null, settings: {}, notes: "", items: [] },
        b: { group: "", color: null, settings: {}, notes: "", items: [] },
        c: { group: "", color: null, settings: {}, notes: "", items: [] }
    },
    layouts: {
        main: { name: "Default", notes: "layout notes", slides: [{ id: "a" }, { id: "b" }, { id: "c" }] },
        alt: { name: "Short", notes: "", slides: [{ id: "b" }, { id: "a" }] }
    }
})

describe("delete all slides", () => {
    it("removes all slide contents and every layout's slide references", () => {
        const cleared = clearAllSlidesFromShow(show())

        expect(cleared.slides).toEqual({})
        expect(cleared.layouts.main.slides).toEqual([])
        expect(cleared.layouts.alt.slides).toEqual([])
        expect(countShowSlides(cleared)).toBe(0)
        expect(showHasSlides(cleared)).toBe(false)
    })

    it("keeps the show metadata and layout definitions intact", () => {
        const original = show()
        const cleared = clearAllSlidesFromShow(original)

        expect(cleared.name).toBe("Sunday Service")
        expect(cleared.category).toBe("cat1")
        expect(cleared.settings).toEqual(original.settings)
        expect(cleared.timestamps).toEqual(original.timestamps)
        expect(cleared.meta).toEqual(original.meta)
        expect(cleared.metadata).toEqual(original.metadata)
        expect(Object.keys(cleared.layouts)).toEqual(["main", "alt"])
        expect(cleared.layouts.main.name).toBe("Default")
        expect(cleared.layouts.main.notes).toBe("layout notes")
        expect(cleared.layouts.alt.name).toBe("Short")
    })

    it("does not mutate the original show (so history can undo)", () => {
        const original = show()
        clearAllSlidesFromShow(original)

        expect(countShowSlides(original)).toBe(3)
        expect(original.layouts.main.slides).toHaveLength(3)
        expect(showHasSlides(original)).toBe(true)
    })

    it("detects layout-only slide references", () => {
        const s = show()
        s.slides = {}
        expect(showHasSlides(s)).toBe(true)
        s.layouts.main.slides = []
        s.layouts.alt.slides = []
        expect(showHasSlides(s)).toBe(false)
    })
})
