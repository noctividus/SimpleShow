import { beforeEach, describe, expect, it, vi } from "vitest"
import { writable } from "svelte/store"

vi.mock("../stores", () => ({
    activePopup: writable(null),
    activeProject: writable("project"),
    activeShow: writable(null),
    alertMessage: writable(""),
    drawerTabsData: writable({}),
    splitLines: writable(0)
}))
vi.mock("../components/helpers/shows", () => ({ _show: () => ({ get: () => null }) }))
vi.mock("../components/helpers/show", () => ({ checkName: (name: string) => name }))
vi.mock("../components/helpers/history", () => ({ history: vi.fn() }))
vi.mock("../utils/language", () => ({ translateText: (key: string) => key }))
vi.mock("./importHelpers", () => ({ setTempShows: vi.fn() }))
vi.mock("../utils/importProgress", () => ({ beginImportProgress: (o: any) => o?.jobId || "job", finishImportProgress: vi.fn(), isImportCanceled: () => false, updateImportProgress: vi.fn() }))
vi.mock("../components/show/formatTextEditor", () => ({
    defaultItem: { type: "text", style: "" },
    getLine: (value: string) => ({ align: "", text: [{ value, style: "" }] })
}))

import { convertText, convertTexts } from "./txt"
import { splitLines } from "../stores"
import { history } from "../components/helpers/history"
import { setTempShows } from "./importHelpers"
import type { Show } from "../../types/Show"

const textOf = (show: Show) => Object.values(show.slides).map((slide) => slide.items.flatMap((item) => item.lines?.map((line) => line.text.map((text) => text.value).join("")) || []).join("\n"))

beforeEach(() => {
    splitLines.set(0)
    vi.clearAllMocks()
})

describe("plain text import", () => {
    it("preserves headings, chords, metadata, repeat markers and URLs as literal text", () => {
        const text = "[Section]\nVerse 1\nChorus:\nC  G  Am\n[C]Text {literal}\nx2\nTitle: Title\nArtist=Name\nCCLI #12345\nhttps://example.com"
        const { show } = convertText({ text, returnData: true })
        expect(textOf(show)).toEqual([text])
        expect(show.meta).toEqual({})
        expect(
            Object.values(show.slides)
                .flatMap((slide: any) => slide.items.flatMap((item: any) => item.lines))
                .every((line: any) => !line.chords)
        ).toBe(true)
    })
    it("splits CRLF paragraphs and honors the line limit with a plain ordered slide list", () => {
        splitLines.set(2)
        const { show } = convertText({ name: "Example", text: "One\r\nTwo\r\nThree\r\n \r\nFour", returnData: true })
        expect(textOf(show)).toEqual(["One\nTwo", "Three", "Four"])
        const layout = show.layouts[show.settings.activeLayout].slides
        expect(layout).toHaveLength(3)
        expect(layout.map(({ id }) => show.slides[id].children)).toEqual([undefined, undefined, undefined])
        expect(show.media).toEqual({})
        expect(show.settings.template).toBeNull()
        expect(layout.every((entry) => !entry.background)).toBe(true)
    })
    it("creates a show through the normal history path", () => {
        const result = convertText({ text: "Plain text", origin: "legacy", category: "category" })
        expect(history).toHaveBeenCalledOnce()
        expect(result.show.origin).toBe("legacy")
        expect(result.show.category).toBe("category")
    })
    it("retains repeated paragraphs instead of inferring song sections", () => {
        const { show } = convertText({ text: "Same\n\nSame", returnData: true })
        expect(textOf(show)).toEqual(["Same", "Same"])
    })
    it("imports text and Word bodies through the batch entry point", () => {
        vi.useFakeTimers()
        try {
            convertTexts([{ name: "Document", content: "[Heading]\nBody" }])
            vi.runAllTimers()
            expect(setTempShows).toHaveBeenCalledOnce()
            const [{ show }] = vi.mocked(setTempShows).mock.calls[0][0]
            expect(show.name).toBe("Document")
            expect(textOf(show)).toEqual(["[Heading]\nBody"])
        } finally {
            vi.useRealTimers()
        }
    })
})
