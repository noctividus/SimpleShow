// syncCachedShows pulls in stores + heavy collaborators; stub them so the sync logic can run.
import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => {
    const make = (initial: any) => {
        let value = initial
        const subs = new Set<any>()
        return {
            subscribe(fn: any) {
                subs.add(fn)
                fn(value)
                return () => subs.delete(fn)
            },
            set(v: any) {
                value = v
                subs.forEach((fn) => fn(value))
            },
            update(fn: any) {
                value = fn(value)
                subs.forEach((fn) => fn(value))
            },
            get value() {
                return value
            }
        }
    }
    return { make, shows: make({}), showsCache: make({}) }
})

vi.mock("../../stores", () => ({
    shows: h.shows,
    showsCache: h.showsCache,
    activeEdit: h.make(null),
    activeFocus: h.make(null),
    activePage: h.make("show"),
    activeProject: h.make(null),
    activeShow: h.make(null),
    cachedShowsData: h.make({}),
    customMetadata: h.make({}),
    dictionary: h.make({}),
    focusMode: h.make(false),
    groupNumbers: h.make({}),
    groups: h.make({}),
    projects: h.make({}),
    refreshEditSlide: h.make(0),
    selected: h.make({ id: null, data: [] }),
    sorted: h.make({}),
    sortedShowsList: h.make([])
}))
vi.mock("../../utils/language", () => ({ translateText: (s: string) => s }))
vi.mock("./history", () => ({ history: () => {} }))
vi.mock("./output", () => ({ isOutputBound: () => false, resolveOutputId: () => "" }))
vi.mock("./setShow", () => ({ loadShows: async () => {} }))
vi.mock("./showActions", () => ({ swichProjectItem: () => {} }))
vi.mock("./shows", () => ({ _show: () => ({}) }))
vi.mock("./get", () => ({ GetLayout: () => [] }))

import { syncCachedShows } from "./show"

const ts = { created: 1, modified: 1, used: null }

describe("syncCachedShows", () => {
    beforeEach(() => {
        h.shows.set({})
        h.showsCache.set({})
    })

    it("keeps folder and order from the shows list when the loaded .show content doesn't have them", () => {
        h.shows.set({
            s1: { name: "Guest Media", category: null, folder: "f1", order: 2, timestamps: ts, quickAccess: {} }
        })
        // loaded from disk: no folder / order in the file, and a changed name so the entry is rebuilt
        h.showsCache.set({
            s1: { name: "Guest Media Renamed", category: null, timestamps: ts, settings: { activeLayout: "", template: null }, meta: {}, slides: {}, layouts: {}, media: {} }
        })

        syncCachedShows()

        expect(h.shows.value.s1.name).toBe("Guest Media Renamed")
        expect(h.shows.value.s1.folder).toBe("f1")
        expect(h.shows.value.s1.order).toBe(2)
    })

    it("keeps folder and order when only the cached show has them", () => {
        h.shows.set({
            s1: { name: "Old", category: null, timestamps: ts, quickAccess: {} }
        })
        h.showsCache.set({
            s1: { name: "New", category: null, folder: "f2", order: 0, timestamps: ts, settings: { activeLayout: "", template: null }, meta: {}, slides: {}, layouts: {}, media: {} }
        })

        syncCachedShows()

        expect(h.shows.value.s1.folder).toBe("f2")
        expect(h.shows.value.s1.order).toBe(0)
    })

    it("does not touch shows that are not loaded", () => {
        h.shows.set({
            s1: { name: "Loaded", category: null, timestamps: ts, quickAccess: {} },
            s2: { name: "Unloaded", category: null, folder: "f1", order: 1, timestamps: ts, quickAccess: {} }
        })
        h.showsCache.set({
            s1: { name: "Loaded", category: null, timestamps: ts, settings: { activeLayout: "", template: null }, meta: {}, slides: {}, layouts: {}, media: {} }
        })

        syncCachedShows()

        expect(h.shows.value.s2.folder).toBe("f1")
        expect(h.shows.value.s2.order).toBe(1)
    })
})
