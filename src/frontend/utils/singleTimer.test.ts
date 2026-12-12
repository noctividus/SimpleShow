import { describe, expect, it } from "vitest"
import { get } from "svelte/store"
import { singleTimerStore, singleActiveTimerStore } from "./singleTimer"
import { preserveLegacyTimers } from "../../types/singleTimer"

describe("single timer compatibility", () => {
    it("loads the first legacy timer and preserves the ignored timers on save", () => {
        const first = { name: "First", type: "counter" as const, start: 60 }
        const old = { timers: { a: first, b: { name: "Legacy", type: "pco_live" as const } } }
        const store = singleTimerStore()
        store.set(old.timers)
        expect(get(store)).toEqual({ a: first })
        store.update((value) => ({ ...value, a: { ...value.a, start: 120 } }))
        const saved = preserveLegacyTimers(old, { timers: get(store) })
        expect(saved.timers.a.start).toBe(120)
        expect(saved.timers.b).toEqual(old.timers.b)
        expect(old.timers.a.start).toBe(60)
    })
    it("keeps one timer through creation attempts and empty legacy settings", () => {
        const store = singleTimerStore()
        store.set({})
        store.update((value) => ({ ...value, extra: { name: "Extra", type: "clock" } }))
        expect(Object.keys(get(store))).toEqual(["timer"])
    })
    it("accepts a legacy live timer and limits active timers", () => {
        const store = singleTimerStore()
        store.set({ old: { name: "Legacy", type: "pco_live" } })
        expect(get(store).old.type).toBe("pco_live")
        const active = singleActiveTimerStore()
        active.set([{ id: "old" }, { id: "ignored" }])
        expect(get(active)).toEqual([{ id: "old" }])
    })
})
