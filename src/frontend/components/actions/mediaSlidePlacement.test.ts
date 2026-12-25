import { describe, expect, it } from "vitest"
import { collectMediaInputs, extensionOf, fileUrlToPath, findProjectSectionEnd, findSlideSectionEnd, readInsertIndex } from "./mediaSlidePlacement"

describe("media slide placement", () => {
    it("collects paths, images or files in order", () => {
        expect(collectMediaInputs({ paths: ["a.png", " b.jpg ", { path: "c.webp" } as any] })).toEqual(["a.png", "b.jpg", "c.webp"])
        expect(collectMediaInputs({ images: ["x.png"] })).toEqual(["x.png"])
        expect(collectMediaInputs({ files: "one.png\r\ntwo.png" })).toEqual(["one.png", "two.png"])
        expect(collectMediaInputs({ paths: ['"C:\\Photos\\Quoted.png"'] })).toEqual(["C:\\Photos\\Quoted.png"])
        expect(collectMediaInputs({})).toEqual([])
    })

    it("reads extensions and file URLs", () => {
        expect(extensionOf("C:\\Photos\\Arrival.final.JPG")).toBe("jpg")
        expect(extensionOf("noext")).toBe("")
        expect(fileUrlToPath("file:///C:/Photos/My%20Pic.png")).toBe("C:/Photos/My Pic.png")
        expect(fileUrlToPath("C:\\Photos\\Pic.png")).toBe("C:\\Photos\\Pic.png")
    })

    it("finds the end of a labeled slide section", () => {
        const slides = [{ group: "Intro" }, { group: "Photos" }, { group: null }, { group: null }, { group: "Closing" }, { group: "photos" }]
        expect(findSlideSectionEnd(slides, "photos")).toBe(4)
        expect(findSlideSectionEnd(slides, "Closing")).toBe(5)
        expect(findSlideSectionEnd(slides, "Missing")).toBeNull()
        expect(findSlideSectionEnd([{ group: "A", globalGroup: "intro" }], "Intro", (id) => (id === "intro" ? "Intro" : ""))).toBe(1)
    })

    it("finds the end of a project section", () => {
        const items = [{ id: "s0" }, { type: "section", name: "Announcements" }, { id: "a" }, { id: "b" }, { type: "section", name: "Program" }, { id: "c" }] as any
        expect(findProjectSectionEnd(items, "announcements")).toBe(4)
        expect(findProjectSectionEnd(items, "Program")).toBe(6)
        expect(findProjectSectionEnd(items, "Nope")).toBeNull()
    })

    it("reads insertIndex before index", () => {
        expect(readInsertIndex({ insertIndex: "2", index: 5 })).toBe(2)
        expect(readInsertIndex({ index: 3 })).toBe(3)
        expect(readInsertIndex({ insertIndex: -4 })).toBe(0)
        expect(readInsertIndex({})).toBeUndefined()
    })
})
