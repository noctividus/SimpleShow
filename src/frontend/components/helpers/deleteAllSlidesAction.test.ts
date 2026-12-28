
import { describe, expect, it } from "vitest"
import { getProjectShowIds } from "./deleteAllSlides"

function elem(id: string, className: string): HTMLElement {
    return { id, className, closest: () => null } as unknown as HTMLElement
}

describe("delete all slides target resolution", () => {
    it("uses the sidebar show_drawer selection", () => {
        const ids = getProjectShowIds({ id: "show_drawer", data: [{ id: "showA", type: "show" }] } as any, elem("showA", "context #sidebar_show_button"))
        expect(ids).toEqual(["showA"])
    })

    it("falls back to the clicked sidebar row id", () => {
        const ids = getProjectShowIds({ id: null, data: [] } as any, elem("showB", "context #sidebar_show_button"))
        expect(ids).toEqual(["showB"])
    })

    it("targets the open show when right-clicking a slide", () => {
        const ids = getProjectShowIds({ id: "slide", data: [{ index: 0 }] } as any, elem("", "slide context #slide"), "openShow")
        expect(ids).toEqual(["openShow"])
    })

    it("targets the open show when right-clicking empty slides area", () => {
        const ids = getProjectShowIds({ id: "show_drawer", data: [{ id: "otherShow", type: "show" }] } as any, elem("", "context #shows__close"), "openShow")
        expect(ids).toEqual(["openShow"])
    })
})
