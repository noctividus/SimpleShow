import { describe, expect, it } from "vitest"
import { outputHasSlideTransition, outputsHaveOverlayTimer, shouldShowPreviewNextTimer } from "./previewNextTimer"

describe("shouldShowPreviewNextTimer", () => {
    it("does not show the preview timer panel when nothing is running", () => {
        expect(shouldShowPreviewNextTimer({ a: { out: {} } }, {}, ["a"])).toBe(false)
        expect(shouldShowPreviewNextTimer({}, {}, [])).toBe(false)
        expect(shouldShowPreviewNextTimer(null, null, ["a"])).toBe(false)
    })

    it("shows the panel for a slide next-slide timer (transition)", () => {
        expect(shouldShowPreviewNextTimer({ a: { out: { transition: { duration: 5 } } } }, {}, ["a"])).toBe(true)
    })

    it("shows the panel for an overlay timer on an active output", () => {
        expect(shouldShowPreviewNextTimer({ a: { out: {} } }, { o1: { outputId: "a" } }, ["a"])).toBe(true)
    })

    it("ignores overlay timers that belong to other outputs", () => {
        expect(shouldShowPreviewNextTimer({ a: { out: {} } }, { o1: { outputId: "b" } }, ["a"])).toBe(false)
    })

    it("ignores a cleared transition", () => {
        expect(outputHasSlideTransition({ a: { out: { transition: null } } }, ["a"])).toBe(false)
        expect(outputsHaveOverlayTimer({}, ["a"])).toBe(false)
    })

    it("only looks at active outputs", () => {
        expect(outputHasSlideTransition({ a: { out: {} }, b: { out: { transition: { duration: 5 } } } }, ["a"])).toBe(false)
    })
})
