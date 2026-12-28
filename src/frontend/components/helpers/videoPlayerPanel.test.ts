import { describe, expect, it } from "vitest"
import { clampLabelPercent, getPlayerMarkers, getPlayerTimes, getRestartTime, getVolumeLabel, interpolateTime, resolvePlayerTrim, timeToPercent } from "./videoPlayerPanel"

describe("resolvePlayerTrim", () => {
    it("prefers the playing entry trim over saved media settings", () => {
        expect(resolvePlayerTrim({ fromTime: 5, toTime: 40 }, { fromTime: 2, toTime: 50 })).toEqual({ fromTime: 5, toTime: 40 })
    })
    it("falls back to saved media settings", () => {
        expect(resolvePlayerTrim({}, { fromTime: 2, toTime: 50 })).toEqual({ fromTime: 2, toTime: 50 })
        expect(resolvePlayerTrim(null, null)).toEqual({ fromTime: undefined, toTime: undefined })
    })
    it("keeps an explicit 0 on the playing entry", () => {
        expect(resolvePlayerTrim({ fromTime: 0 }, { fromTime: 9 })).toEqual({ fromTime: 0, toTime: undefined })
    })
})

describe("timeToPercent", () => {
    it("maps time onto the bar and clamps", () => {
        expect(timeToPercent(15, 60)).toBe(25)
        expect(timeToPercent(-3, 60)).toBe(0)
        expect(timeToPercent(90, 60)).toBe(100)
        expect(timeToPercent(10, 0)).toBe(0)
        expect(timeToPercent(NaN, 60)).toBe(0)
    })
})

describe("getPlayerMarkers", () => {
    it("hides markers when no trim is set", () => {
        expect(getPlayerMarkers(95).visible).toBe(false)
        expect(getPlayerMarkers(95, 0, 0).visible).toBe(false)
        expect(getPlayerMarkers(95, 0, 95).visible).toBe(false)
        expect(getPlayerMarkers(0, 5, 10).visible).toBe(false)
    })
    it("shows both markers when only the in point is set", () => {
        const m = getPlayerMarkers(100, 15)
        expect(m.visible).toBe(true)
        expect(m.markers.map((x) => [x.kind, x.label, x.percent])).toEqual([
            ["in", "0:15", 15],
            ["out", "1:40", 100]
        ])
    })
    it("shows both markers when only the out point is set", () => {
        const m = getPlayerMarkers(95, undefined, 85)
        expect(m.markers.map((x) => [x.kind, x.label])).toEqual([
            ["in", "0:00"],
            ["out", "1:25"]
        ])
        expect(m.outPercent).toBeCloseTo((85 / 95) * 100)
    })
    it("places labels above the markers, clamped inside the bar edges", () => {
        const m = getPlayerMarkers(100, 1, 99, 300)
        expect(m.markers[0].labelPercent).toBeGreaterThan(m.markers[0].percent)
        expect(m.markers[1].labelPercent).toBeLessThan(m.markers[1].percent)
        expect(m.markers[0].labelPercent).toBeGreaterThanOrEqual(0)
        expect(m.markers[1].labelPercent).toBeLessThanOrEqual(100)
    })
    it("separates labels when the markers are close", () => {
        const m = getPlayerMarkers(100, 50, 51, 300)
        expect(m.markers[1].labelPercent - m.markers[0].labelPercent).toBeGreaterThan(5)
    })
})

describe("clampLabelPercent", () => {
    it("keeps the centre away from the edges", () => {
        expect(clampLabelPercent(0, 7)).toBe(7)
        expect(clampLabelPercent(100, 7)).toBe(93)
        expect(clampLabelPercent(50, 7)).toBe(50)
    })
})

describe("getPlayerTimes", () => {
    it("shows elapsed and remaining against the full duration", () => {
        const t = getPlayerTimes(95, 37)
        expect(t.elapsed).toBe("0:37")
        expect(t.remaining).toBe("0:58")
    })
    it("counts remaining down to the out point", () => {
        const t = getPlayerTimes(95, 37, 15, 85)
        expect(t.elapsed).toBe("0:37")
        expect(t.remaining).toBe("0:48")
    })
    it("never goes below 0:00", () => {
        expect(getPlayerTimes(95, 90, 0, 85).remaining).toBe("0:00")
        expect(getPlayerTimes(95, 200).remaining).toBe("0:00")
        expect(getPlayerTimes(95, 200).elapsed).toBe("1:35")
    })
    it("handles missing or broken values", () => {
        expect(getPlayerTimes(undefined, undefined)).toMatchObject({ elapsed: "0:00", remaining: "0:00", progressPercent: 0 })
        expect(getPlayerTimes(Infinity, NaN).elapsed).toBe("0:00")
    })
    it("shows LIVE for live streams", () => {
        expect(getPlayerTimes(Infinity, 12, undefined, undefined, true)).toMatchObject({ elapsed: "LIVE", remaining: "LIVE" })
    })
})

describe("getRestartTime", () => {
    it("returns the in point when set, otherwise the start", () => {
        expect(getRestartTime(95, 15)).toBe(15)
        expect(getRestartTime(95)).toBe(0)
        expect(getRestartTime(0, 15)).toBe(15)
        expect(getRestartTime(0)).toBe(0)
    })
})

describe("interpolateTime", () => {
    it("advances while playing and holds while paused", () => {
        expect(interpolateTime(10, 1000, false, 1500)).toBeCloseTo(10.5)
        expect(interpolateTime(10, 1000, true, 1500)).toBe(10)
        expect(interpolateTime(10, 1000, false, 9000)).toBeCloseTo(11)
    })
})

describe("getVolumeLabel", () => {
    it("shows a percentage or MUTED", () => {
        expect(getVolumeLabel(85, false)).toBe("85%")
        expect(getVolumeLabel(0, false)).toBe("0%")
        expect(getVolumeLabel(85, true)).toBe("MUTED")
    })
})
