import { describe, expect, it } from "vitest"
import fs from "fs"
import path from "path"
import { intersectingIndexes, isSlideItemTarget, movedEnough, normalizeRect, rectsIntersect, rectToBox, slideGridItemWidth, toContainerPoint, toContainerRect } from "./marqueeSelect"

describe("normalizeRect", () => {
    it("keeps a top-left to bottom-right drag as is", () => {
        expect(normalizeRect(10, 20, 110, 220)).toEqual({ left: 10, top: 20, right: 110, bottom: 220 })
    })

    it("normalizes a bottom-right to top-left drag", () => {
        expect(normalizeRect(110, 220, 10, 20)).toEqual({ left: 10, top: 20, right: 110, bottom: 220 })
    })

    it("normalizes drags to the top-right and bottom-left", () => {
        expect(normalizeRect(10, 220, 110, 20)).toEqual({ left: 10, top: 20, right: 110, bottom: 220 })
        expect(normalizeRect(110, 20, 10, 220)).toEqual({ left: 10, top: 20, right: 110, bottom: 220 })
    })

    it("handles negative coordinates (scrolled or outside the grid)", () => {
        expect(normalizeRect(-30, 5, -5, -40)).toEqual({ left: -30, top: -40, right: -5, bottom: 5 })
    })
})

describe("rectToBox", () => {
    it("converts a normalized rect to left/top/width/height for drawing", () => {
        expect(rectToBox(normalizeRect(110, 220, 10, 20))).toEqual({ left: 10, top: 20, width: 100, height: 200 })
    })

    it("gives a zero-size box for a click without movement", () => {
        expect(rectToBox(normalizeRect(50, 50, 50, 50))).toEqual({ left: 50, top: 50, width: 0, height: 0 })
    })
})

describe("rectsIntersect", () => {
    const slide = { left: 100, top: 100, right: 200, bottom: 180 }

    it("detects overlap", () => {
        expect(rectsIntersect({ left: 150, top: 150, right: 300, bottom: 300 }, slide)).toBe(true)
    })

    it("detects a marquee fully inside a slide", () => {
        expect(rectsIntersect({ left: 120, top: 120, right: 130, bottom: 130 }, slide)).toBe(true)
    })

    it("detects a marquee fully containing a slide", () => {
        expect(rectsIntersect({ left: 0, top: 0, right: 500, bottom: 500 }, slide)).toBe(true)
    })

    it("does not count rectangles that only touch edges", () => {
        expect(rectsIntersect({ left: 200, top: 100, right: 250, bottom: 180 }, slide)).toBe(false)
        expect(rectsIntersect({ left: 100, top: 180, right: 200, bottom: 250 }, slide)).toBe(false)
    })

    it("rejects separated rectangles", () => {
        expect(rectsIntersect({ left: 0, top: 0, right: 50, bottom: 50 }, slide)).toBe(false)
    })

    it("rejects zero-size marquees", () => {
        expect(rectsIntersect(normalizeRect(150, 150, 150, 150), slide)).toBe(false)
        expect(rectsIntersect(normalizeRect(150, 90, 150, 190), slide)).toBe(false)
    })
})

describe("container coordinates", () => {
    it("maps client rects relative to the grid, including when scrolled", () => {
        // grid top is above the viewport because the slides area is scrolled down
        const grid = { left: 300, top: -450 }
        expect(toContainerRect({ left: 310, top: -400, right: 410, bottom: -320 }, grid)).toEqual({ left: 10, top: 50, right: 110, bottom: 130 })
        expect(toContainerPoint(350, -430, grid)).toEqual({ x: 50, y: 20 })
    })

    it("selects the same slides whether or not the container is scrolled", () => {
        const slidesUnscrolled = [
            { index: 0, rect: { left: 10, top: 10, right: 110, bottom: 90 } },
            { index: 1, rect: { left: 120, top: 10, right: 220, bottom: 90 } },
            { index: 2, rect: { left: 10, top: 100, right: 110, bottom: 180 } }
        ]
        const marquee = normalizeRect(50, 50, 150, 150)
        const unscrolled = intersectingIndexes(marquee, slidesUnscrolled)

        const scroll = 600
        const grid = { left: 0, top: -scroll }
        const slidesScrolled = slidesUnscrolled.map((s) => ({
            index: s.index,
            rect: toContainerRect({ left: s.rect.left, top: s.rect.top - scroll, right: s.rect.right, bottom: s.rect.bottom - scroll }, grid)
        }))
        const start = toContainerPoint(50, 50 - scroll, grid)
        const end = toContainerPoint(150, 150 - scroll, grid)
        const scrolled = intersectingIndexes(normalizeRect(start.x, start.y, end.x, end.y), slidesScrolled)

        expect(unscrolled).toEqual([0, 1, 2])
        expect(scrolled).toEqual(unscrolled)
    })
})

describe("intersectingIndexes", () => {
    const slides = [
        { index: 0, rect: { left: 0, top: 0, right: 100, bottom: 80 } },
        { index: 1, rect: { left: 110, top: 0, right: 210, bottom: 80 } },
        { index: 2, rect: { left: 220, top: 0, right: 320, bottom: 80 } },
        { index: 3, rect: { left: 0, top: 90, right: 100, bottom: 170 } },
        { index: 4, rect: { left: 110, top: 90, right: 210, bottom: 170 } },
        { index: 5, rect: { left: 220, top: 90, right: 320, bottom: 170 } }
    ]

    it("selects a block of slides in any drag direction", () => {
        const expected = [1, 2, 4, 5]
        expect(intersectingIndexes(normalizeRect(150, 40, 300, 120), slides)).toEqual(expected)
        expect(intersectingIndexes(normalizeRect(300, 120, 150, 40), slides)).toEqual(expected)
        expect(intersectingIndexes(normalizeRect(150, 120, 300, 40), slides)).toEqual(expected)
        expect(intersectingIndexes(normalizeRect(300, 40, 150, 120), slides)).toEqual(expected)
    })

    it("selects nothing when dragging only in the gap between slides", () => {
        expect(intersectingIndexes(normalizeRect(102, 10, 108, 70), slides)).toEqual([])
    })
})

describe("movedEnough", () => {
    it("ignores tiny jitter and starts after the threshold", () => {
        expect(movedEnough({ x: 0, y: 0 }, { x: 2, y: 1 })).toBe(false)
        expect(movedEnough({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(true)
        expect(movedEnough({ x: 10, y: 10 }, { x: 10, y: 5 })).toBe(true)
    })
})

// Minimal stand-in for a DOM element: knows its ancestors and answers closest() for the selectors used here.
type FakeEl = { name: string; classes: string[]; parent: FakeEl | null; closest: (selector: string) => FakeEl | null }
function fakeEl(name: string, classes: string[], parent: FakeEl | null = null): FakeEl {
    const el: FakeEl = {
        name,
        classes,
        parent,
        closest(selector: string) {
            let node: FakeEl | null = el
            while (node) {
                if (matches(node, selector)) return node
                node = node.parent
            }
            return null
        }
    }
    return el
}
function matches(el: FakeEl, selector: string): boolean {
    if (selector === ".main") return el.classes.includes("main")
    if (selector === ".grid > .main") return el.classes.includes("main") && !!el.parent && el.parent.classes.includes("grid")
    return selector
        .split(",")
        .map((part) => part.trim())
        .some((part) => part.startsWith(".") && el.classes.includes(part.slice(1)))
}

describe("isSlideItemTarget (regression: marquee never started)", () => {
    // Mirrors Slides.svelte: div.main > ... > div.droparea > div.grid > div.main (slide) > ... > .selectElem#slide
    const outerMain = fakeEl("slides view wrapper", ["main"])
    const droparea = fakeEl("droparea", ["droparea"], outerMain)
    const grid = fakeEl("grid", ["grid"], droparea)
    const slideItem = fakeEl("slide wrapper", ["main"], grid)
    const slideInner = fakeEl("slide content", ["slide"], slideItem)
    const selectElem = fakeEl("selectElem", ["selectElem"], slideInner)

    it("treats empty grid space as NOT a slide, even though the slides view is wrapped in an outer .main", () => {
        expect(grid.closest(".main")).toBe(outerMain) // the old check matched here and blocked every marquee
        expect(isSlideItemTarget(grid)).toBe(false)
        expect(isSlideItemTarget(droparea)).toBe(false)
    })

    it("treats a press on a slide (or anything inside it) as a slide", () => {
        expect(isSlideItemTarget(slideItem)).toBe(true)
        expect(isSlideItemTarget(slideInner)).toBe(true)
        expect(isSlideItemTarget(selectElem)).toBe(true)
    })

    it("treats a .main that is not a direct child of the grid as NOT a slide", () => {
        expect(isSlideItemTarget(outerMain)).toBe(false)
    })

    it("handles missing targets", () => {
        expect(isSlideItemTarget(null)).toBe(false)
        expect(isSlideItemTarget(undefined)).toBe(false)
        expect(isSlideItemTarget({} as any)).toBe(false)
    })
})

describe("corner-to-corner bounding box selection", () => {
    // 3 columns x 2 rows; the drag starts in the gap/empty space and ends past the opposite corner
    const slides = [
        { index: 0, rect: { left: 10, top: 10, right: 110, bottom: 90 } },
        { index: 1, rect: { left: 120, top: 10, right: 220, bottom: 90 } },
        { index: 2, rect: { left: 230, top: 10, right: 330, bottom: 90 } },
        { index: 3, rect: { left: 10, top: 100, right: 110, bottom: 180 } },
        { index: 4, rect: { left: 120, top: 100, right: 220, bottom: 180 } },
        { index: 5, rect: { left: 230, top: 100, right: 330, bottom: 180 } }
    ]

    it("selects every slide inside the box, including slides the cursor never passes over", () => {
        // from the top-left padding to the bottom-right padding: the diagonal path only crosses 0, 4, 5,
        // but the bounding box covers all six
        const box = normalizeRect(4, 4, 336, 186)
        expect(intersectingIndexes(box, slides)).toEqual([0, 1, 2, 3, 4, 5])
    })

    it("selects slides in the box when the corners are in the gaps between slides", () => {
        // corner 1 in the gap between slides 0 and 1 (overlapping the top row), corner 2 in the gap between slides 4 and 5 (below)
        const box = normalizeRect(115, 85, 225, 186)
        expect(intersectingIndexes(box, slides)).toEqual([1, 4])
    })
})

describe("slideGridItemWidth & slides grid drag-select gap", () => {
    it("computes exact flex-wrap column widths accounting for --slide-gap", () => {
        expect(slideGridItemWidth(1)).toBe("100%")
        expect(slideGridItemWidth(0)).toBe("100%")
        expect(slideGridItemWidth(4)).toBe("calc((100% - 3 * var(--slide-gap, 0px)) / 4)")
        expect(slideGridItemWidth(5)).toBe("calc((100% - 4 * var(--slide-gap, 0px)) / 5)")
    })

    it("defines a real gap between slide cards in Slides.svelte so marquee drag can start between slides", () => {
        const slidesSvelte = fs.readFileSync(path.resolve(__dirname, "../show/Slides.svelte"), "utf8")
        expect(slidesSvelte).toContain("--slide-gap:")
        expect(slidesSvelte).toContain("gap: var(--slide-gap)")
    })
})
