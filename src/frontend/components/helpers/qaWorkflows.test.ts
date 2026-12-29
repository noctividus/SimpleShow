import { describe, expect, it } from "vitest"
import type { Folders } from "../../../types/Projects"
import type { Show, TrimmedShows } from "../../../types/Show"
import { clearAllSlidesFromShow, countShowSlides, showHasSlides } from "./deleteAllSlides"
import { getScrubThumbValue, isOnlineVideoLive, shouldMuteOnlineOutput } from "./onlinePlayback"
import { canDropIntoFolder, preserveShowPlacement, reorderShowInFolder } from "../show/showFolders"

describe("QA Workflows (Frontend)", () => {
    describe("WF-002: Show folder hierarchy, drag-reorder, and placement preservation", () => {
        const folders: Folders = {
            fRoot: { name: "Programs", parent: "/" },
            fChild: { name: "2026", parent: "fRoot" },
            fDeleted: { name: "Old", parent: "/", deleted: true } as any
        }

        it("prevents folder self-drop, ancestor-into-descendant cycles, and drops into deleted folders", () => {
            expect(canDropIntoFolder("folder", "fRoot", "fRoot", folders)).toBe(false)
            expect(canDropIntoFolder("folder", "fRoot", "fChild", folders)).toBe(false)
            expect(canDropIntoFolder("folder", "fChild", "fRoot", folders)).toBe(true)
            expect(canDropIntoFolder("show", "s1", "fDeleted", folders)).toBe(false)
            expect(canDropIntoFolder("show", "s1", "fChild", folders)).toBe(true)
            expect(canDropIntoFolder("show", "s1", "/", folders)).toBe(true)
        })

        it("moves and reorders shows across folders deterministically and falls back to root for invalid folders", () => {
            const shows: TrimmedShows = {
                s1: { name: "Alpha", category: null, timestamps: { created: 1, modified: 1, used: 0 }, folder: "fRoot", order: 0 },
                s2: { name: "Beta", category: null, timestamps: { created: 2, modified: 2, used: 0 }, folder: "fRoot", order: 1 },
                s3: { name: "Gamma", category: null, timestamps: { created: 3, modified: 3, used: 0 }, folder: "fChild", order: 0 }
            }

            // Move s3 from fChild before s2 in fRoot
            const updates = reorderShowInFolder(shows, "s3", "fRoot", "s2", "before", "name", folders)
            expect(updates).toEqual({
                s1: { folder: "fRoot", order: 0 },
                s3: { folder: "fRoot", order: 1 },
                s2: { folder: "fRoot", order: 2 }
            })

            // Dropping a show onto itself is a no-op
            expect(reorderShowInFolder(shows, "s1", "fRoot", "s1", "before", "name", folders)).toEqual({})

            // Unknown/deleted target folder falls back cleanly to root (folder: undefined)
            const fallbackUpdates = reorderShowInFolder(shows, "s1", "fDeleted", null, "end", "name", folders)
            expect(fallbackUpdates.s1).toEqual({ folder: undefined, order: 0 })
        })

        it("preserves show folder and manual order when rebuilding trimmed show entries", () => {
            const rebuilt = preserveShowPlacement({ name: "Alpha" } as any, { folder: undefined, order: undefined }, { folder: "fChild", order: 2 })
            expect(rebuilt.folder).toBe("fChild")
            expect(rebuilt.order).toBe(2)

            const primaryWins = preserveShowPlacement({ name: "Alpha" } as any, { folder: "fRoot", order: 0 }, { folder: "fChild", order: 2 })
            expect(primaryWins.folder).toBe("fRoot")
            expect(primaryWins.order).toBe(0)
        })
    })

    describe("WF-008: Delete all slides with layout cleanup and idempotency", () => {
        it("clears all slides and layout references while preserving show metadata and supporting repeated calls", () => {
            const show = {
                name: "Club Night",
                category: null,
                settings: { activeLayout: "l1", template: null },
                timestamps: { created: 100, modified: 200, used: 0 },
                slides: {
                    sl1: { group: "Slide 1", color: null, settings: {}, notes: "", items: [] },
                    sl2: { group: "Slide 2", color: null, settings: {}, notes: "", items: [] }
                },
                layouts: {
                    l1: { name: "Default", notes: "", slides: [{ id: "sl1" }, { id: "sl2" }], children: { sl1: {} } },
                    l2: { name: "Backup", notes: "", slides: [{ id: "sl1" }] }
                },
                media: {}
            } as unknown as Show

            expect(countShowSlides(show)).toBe(2)
            expect(showHasSlides(show)).toBe(true)

            const cleared = clearAllSlidesFromShow(show)
            expect(cleared.name).toBe("Club Night")
            expect(countShowSlides(cleared)).toBe(0)
            expect(showHasSlides(cleared)).toBe(false)
            expect(cleared.layouts.l1.slides).toEqual([])
            expect((cleared.layouts.l1 as any).children).toBeUndefined()
            expect(cleared.layouts.l2.slides).toEqual([])

            // Original object is not mutated
            expect(countShowSlides(show)).toBe(2)

            // Idempotent when called repeatedly on an already empty show
            const clearedAgain = clearAllSlidesFromShow(cleared)
            expect(showHasSlides(clearedAgain)).toBe(false)
            expect(countShowSlides(clearedAgain)).toBe(0)
        })

        it("handles null and undefined shows safely", () => {
            expect(countShowSlides(null)).toBe(0)
            expect(countShowSlides(undefined)).toBe(0)
            expect(showHasSlides(null)).toBe(false)
            expect(showHasSlides(undefined)).toBe(false)
        })
    })

    describe("WF-006: Online video playback scrub bar and output audio mute transitions", () => {
        it("does not treat unknown duration (0) as live and keeps scrub thumb at 0 until duration loads", () => {
            expect(isOnlineVideoLive({ name: "Clip", duration: 0 })).toBe(false)
            expect(isOnlineVideoLive({ name: "Stream", duration: 0, isLive: true })).toBe(true)
            expect(isOnlineVideoLive(null)).toBe(false)

            // Unknown duration: keep thumb at 0 even if liveTime > 0
            expect(getScrubThumbValue(0, 15, false, 15)).toBe(0)
            expect(getScrubThumbValue(NaN, 15, false, 15)).toBe(0)
            // Known duration: clamp liveTime to [0, duration]
            expect(getScrubThumbValue(120, 45, false, 0)).toBe(45)
            expect(getScrubThumbValue(120, 180, false, 0)).toBe(120)
            expect(getScrubThumbValue(120, -5, false, 0)).toBe(0)
            // Dragging: follow slider value directly
            expect(getScrubThumbValue(120, 10, true, 75)).toBe(75)
            expect(getScrubThumbValue(0, 10, true, "bad")).toBe(0)
        })

        it("keeps output windows muted and plays YouTube/Vimeo audio from the main preview", () => {
            // Preview, mirror, and main windows stay muted always
            expect(shouldMuteOnlineOutput({ preview: true, currentWindow: "output", playbackStarted: true, muteSynced: true, muted: false })).toBe(true)
            expect(shouldMuteOnlineOutput({ mirror: true, currentWindow: "output", playbackStarted: true, muteSynced: true, muted: false })).toBe(true)
            expect(shouldMuteOnlineOutput({ currentWindow: null, playbackStarted: true, muteSynced: true, muted: false })).toBe(true)

            // Real output starts muted before playback begins
            expect(shouldMuteOnlineOutput({ currentWindow: "output", playbackStarted: false, muteSynced: false, muted: true })).toBe(true)
            // Unmutes once playback starts even if sync hasn't arrived
            expect(shouldMuteOnlineOutput({ currentWindow: "output", playbackStarted: true, muteSynced: false, muted: true })).toBe(true)
            // Once synced, explicit mute wins
            expect(shouldMuteOnlineOutput({ currentWindow: "output", playbackStarted: true, muteSynced: true, muted: true })).toBe(true)
            expect(shouldMuteOnlineOutput({ currentWindow: "output", playbackStarted: true, muteSynced: true, muted: false })).toBe(true)
            expect(shouldMuteOnlineOutput({ mirror: true, allowMirrorAudio: true, outputDisplay: true, currentWindow: null, playbackStarted: true, muteSynced: true, muted: false })).toBe(false)
        })
    })
})
