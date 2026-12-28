import { describe, expect, it } from "vitest"
import type { Folders } from "../../../types/Projects"
import type { TrimmedShows } from "../../../types/Show"
import { buildShowFolderTree, canDropIntoFolder, getShowParentAfterFolderDelete, preserveShowPlacement, reorderShowInFolder } from "./showFolders"

describe("buildShowFolderTree", () => {
    const folders: Folders = {
        f1: { name: "Events", parent: "/", created: 100 },
        f2: { name: "2026", parent: "f1", created: 200 },
        fDeleted: { name: "Old", parent: "/", deleted: true }
    }

    const shows: TrimmedShows = {
        s1: { name: "Trent Alves", category: null, timestamps: { created: 300, modified: 300, used: null } },
        s2: { name: "Guest Media", category: null, folder: "f1", timestamps: { created: 100, modified: 500, used: null } },
        s3: { name: "Annual Dinner", category: null, folder: "f2", timestamps: { created: 200, modified: 200, used: null } },
        s4: { name: "Orphaned Show", category: null, folder: "fDeleted", timestamps: { created: 50, modified: 50, used: null } }
    }

    it("includes every show, nests folders properly, and moves shows from deleted/missing folders to root", () => {
        const tree = buildShowFolderTree(shows, folders)
        expect(tree.map((i) => `${i.type}:${i.id}@${i.index}`)).toEqual([
            "folder:f1@0",
            "folder:f2@1",
            "show:s3@2",
            "show:s2@1",
            "show:s4@0",
            "show:s1@0"
        ])

        const f1 = tree.find((i) => i.id === "f1")
        const f2 = tree.find((i) => i.id === "f2")
        expect(f1?.type === "folder" && f1.showCount).toBe(2)
        expect(f2?.type === "folder" && f2.showCount).toBe(1)
    })

    it("filters shows by search query while keeping ancestor folders", () => {
        const tree = buildShowFolderTree(shows, folders, { searchQuery: "dinner" })
        expect(tree.map((i) => i.id)).toEqual(["f1", "f2", "s3"])
    })

    it("sorts by modified date descending", () => {
        const tree = buildShowFolderTree(shows, {}, { sortType: "modified" })
        expect(tree.map((i) => i.id)).toEqual(["s2", "s1", "s3", "s4"])
    })

    it("never loses shows even when folders contain a cycle", () => {
        const cyclic: Folders = {
            a: { name: "A", parent: "b" },
            b: { name: "B", parent: "a" }
        }
        const tree = buildShowFolderTree(
            { s1: { name: "Safe Show", category: null, folder: "a", timestamps: { created: 1, modified: 1, used: null } } },
            cyclic
        )
        expect(tree.some((i) => i.type === "show" && i.id === "s1")).toBe(true)
    })
})

describe("canDropIntoFolder", () => {
    const folders: Folders = {
        a: { name: "A", parent: "/" },
        b: { name: "B", parent: "a" },
        c: { name: "C", parent: "b" }
    }

    it("allows dropping a show into root or any valid folder", () => {
        expect(canDropIntoFolder("show", "s1", "/", folders)).toBe(true)
        expect(canDropIntoFolder("show", "s1", "b", folders)).toBe(true)
        expect(canDropIntoFolder("show", "s1", "missing", folders)).toBe(false)
    })

    it("prevents dropping a folder into itself or its descendants", () => {
        expect(canDropIntoFolder("folder", "a", "a", folders)).toBe(false)
        expect(canDropIntoFolder("folder", "a", "b", folders)).toBe(false)
        expect(canDropIntoFolder("folder", "a", "c", folders)).toBe(false)
        expect(canDropIntoFolder("folder", "c", "a", folders)).toBe(true)
        expect(canDropIntoFolder("folder", "c", "/", folders)).toBe(true)
    })
})

describe("getShowParentAfterFolderDelete", () => {
    const folders: Folders = {
        rootFolder: { name: "Root", parent: "/" },
        subFolder: { name: "Sub", parent: "rootFolder" }
    }

    it("moves shows in a deleted root folder to root (undefined)", () => {
        expect(getShowParentAfterFolderDelete("rootFolder", "rootFolder", folders)).toBeUndefined()
    })

    it("moves shows in a deleted subfolder to its parent folder", () => {
        expect(getShowParentAfterFolderDelete("subFolder", "subFolder", folders)).toBe("rootFolder")
    })

    it("leaves shows in other folders unchanged", () => {
        expect(getShowParentAfterFolderDelete("rootFolder", "subFolder", folders)).toBe("rootFolder")
    })
})

describe("manual order in buildShowFolderTree", () => {
    const folders: Folders = { f1: { name: "Events", parent: "/" } }
    const ts = (n: number) => ({ created: n, modified: n, used: null })

    it("uses manual order inside a folder, with unordered shows after them in name order", () => {
        const shows: TrimmedShows = {
            a: { name: "Alpha", category: null, folder: "f1", order: 2, timestamps: ts(1) },
            b: { name: "Bravo", category: null, folder: "f1", order: 0, timestamps: ts(2) },
            c: { name: "Charlie", category: null, folder: "f1", order: 1, timestamps: ts(3) },
            d: { name: "Delta", category: null, folder: "f1", timestamps: ts(4) },
            e: { name: "Echo", category: null, folder: "f1", timestamps: ts(5) },
            r: { name: "Root Show", category: null, timestamps: ts(6) }
        }
        const tree = buildShowFolderTree(shows, folders)
        expect(tree.filter((i) => i.type === "show").map((i) => i.id)).toEqual(["b", "c", "a", "d", "e", "r"])
    })

    it("manual order wins over a date sort inside that folder", () => {
        const shows: TrimmedShows = {
            a: { name: "Alpha", category: null, folder: "f1", order: 0, timestamps: ts(1) },
            b: { name: "Bravo", category: null, folder: "f1", order: 1, timestamps: ts(9) }
        }
        const tree = buildShowFolderTree(shows, folders, { sortType: "modified" })
        expect(tree.filter((i) => i.type === "show").map((i) => i.id)).toEqual(["a", "b"])
    })
})

describe("reorderShowInFolder", () => {
    const folders: Folders = {
        f1: { name: "Events", parent: "/" },
        f2: { name: "Other", parent: "/" }
    }
    const ts = (n: number) => ({ created: n, modified: n, used: null })
    const apply = (shows: TrimmedShows, updates: ReturnType<typeof reorderShowInFolder>) => {
        const next: TrimmedShows = JSON.parse(JSON.stringify(shows))
        Object.entries(updates).forEach(([id, u]) => {
            if (u.folder) next[id].folder = u.folder
            else delete next[id].folder
            next[id].order = u.order
        })
        return next
    }
    const idsIn = (shows: TrimmedShows, folder?: string) =>
        buildShowFolderTree(shows, folders)
            .filter((i) => i.type === "show" && (folder ? i.parent === folder : i.parent === "/"))
            .map((i) => i.id)

    const base = (): TrimmedShows => ({
        a: { name: "Alpha", category: null, folder: "f1", timestamps: ts(1) },
        b: { name: "Bravo", category: null, folder: "f1", timestamps: ts(2) },
        c: { name: "Charlie", category: null, folder: "f1", timestamps: ts(3) },
        x: { name: "Xray", category: null, timestamps: ts(4) },
        y: { name: "Yankee", category: null, folder: "f2", timestamps: ts(5) }
    })

    it("reorders within a folder by dropping before another show", () => {
        const shows = base()
        const next = apply(shows, reorderShowInFolder(shows, "c", "f1", "a", "before", "name", folders))
        expect(idsIn(next, "f1")).toEqual(["c", "a", "b"])
        expect(next.c.folder).toBe("f1")
        expect([next.c.order, next.a.order, next.b.order]).toEqual([0, 1, 2])
    })

    it("reorders within a folder by dropping after another show", () => {
        const shows = base()
        const next = apply(shows, reorderShowInFolder(shows, "a", "f1", "c", "after", "name", folders))
        expect(idsIn(next, "f1")).toEqual(["b", "c", "a"])
    })

    it("drags a show from root into the middle of a folder", () => {
        const shows = base()
        const next = apply(shows, reorderShowInFolder(shows, "x", "f1", "b", "before", "name", folders))
        expect(next.x.folder).toBe("f1")
        expect(idsIn(next, "f1")).toEqual(["a", "x", "b", "c"])
        expect(idsIn(next)).toEqual([])
    })

    it("drags a show between folders", () => {
        const shows = base()
        const next = apply(shows, reorderShowInFolder(shows, "a", "f2", "y", "after", "name", folders))
        expect(next.a.folder).toBe("f2")
        expect(idsIn(next, "f2")).toEqual(["y", "a"])
        expect(idsIn(next, "f1")).toEqual(["b", "c"])
    })

    it("appends at the end of a folder when dropped on the folder header", () => {
        const shows = base()
        const next = apply(shows, reorderShowInFolder(shows, "x", "f1", null, "end", "name", folders))
        expect(idsIn(next, "f1")).toEqual(["a", "b", "c", "x"])
        expect(next.x.order).toBe(3)
    })

    it("moves a show to root at the end when dropped on empty root space", () => {
        const shows = base()
        const next = apply(shows, reorderShowInFolder(shows, "b", "/", null, "end", "name", folders))
        expect(next.b.folder).toBeUndefined()
        expect(idsIn(next)).toEqual(["x", "b"])
    })

    it("does nothing when a show is dropped onto itself", () => {
        const shows = base()
        expect(reorderShowInFolder(shows, "a", "f1", "a", "before", "name", folders)).toEqual({})
    })

    it("keeps the manual order after the shows list is saved and loaded again (JSON round trip)", () => {
        const shows = base()
        const next = apply(shows, reorderShowInFolder(shows, "c", "f1", "a", "before", "name", folders))
        const reloaded: TrimmedShows = JSON.parse(JSON.stringify(next))
        expect(idsIn(reloaded, "f1")).toEqual(["c", "a", "b"])
        expect(reloaded.c.folder).toBe("f1")
    })
})

describe("preserveShowPlacement", () => {
    it("keeps folder and order from the shows list when the cached show does not have them", () => {
        const trimmed: any = { name: "Guest Media" }
        preserveShowPlacement(trimmed, { name: "Guest Media" } as any, { folder: "f1", order: 2 })
        expect(trimmed.folder).toBe("f1")
        expect(trimmed.order).toBe(2)
    })

    it("prefers the cached placement when it has one", () => {
        const trimmed: any = { name: "Guest Media" }
        preserveShowPlacement(trimmed, { folder: "f2", order: 1 }, { folder: "f1", order: 4 })
        expect(trimmed.folder).toBe("f2")
        expect(trimmed.order).toBe(1)
    })
})
