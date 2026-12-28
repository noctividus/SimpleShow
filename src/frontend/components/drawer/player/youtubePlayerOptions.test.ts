import { describe, expect, it } from "vitest"
import { youtubePlayerOptions, youtubePlayerVars } from "./youtubePlayerOptions"

describe("youtubePlayerVars", () => {
    it("always hides the YouTube controls", () => {
        expect(youtubePlayerVars().controls).toBe(0)
        expect(youtubePlayerVars(false).controls).toBe(0)
        expect(youtubePlayerVars(true).controls).toBe(0)
    })

    it("sets the clean embed parameters", () => {
        const vars = youtubePlayerVars()
        expect(vars.disablekb).toBe(1)
        expect(vars.fs).toBe(0)
        expect(vars.iv_load_policy).toBe(3)
        expect(vars.rel).toBe(0)
        expect(vars.autoplay).toBe(1)
    })

    it("keeps the loop setting", () => {
        expect(youtubePlayerVars(true).loop).toBe(true)
        expect(youtubePlayerVars(false).loop).toBe(false)
        expect(youtubePlayerVars().loop).toBe(false)
    })

    it("asks YouTube not to show captions by default", () => {
        expect(youtubePlayerVars().cc_load_policy).toBe(0)
        expect(youtubePlayerVars(true).cc_load_policy).toBe(0)
    })

    it("wraps the vars as player options", () => {
        expect(youtubePlayerOptions(true)).toEqual({ playerVars: youtubePlayerVars(true) })
        expect(youtubePlayerOptions().playerVars.controls).toBe(0)
    })
})
