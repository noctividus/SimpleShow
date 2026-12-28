import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, describe, expect, it } from "vitest"
import { cleanFileName, downloadMediaUrl, fileNameFromUrl, isOnlineVideoUrl, normalizeDownloadUrl, resolveMediaSlideSources } from "./apiMediaDownloads"

const dirs: string[] = []
const tempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-api-"))
    dirs.push(dir)
    return dir
}
afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })))

const fakeFetch =
    (body: string, headers: Record<string, string>, status = 200) =>
    async () => ({
        ok: status >= 200 && status < 300,
        status,
        headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
        arrayBuffer: async () => new TextEncoder().encode(body).buffer
    })

describe("add_media_slides downloads", () => {
    it("rewrites Google Drive share links to direct downloads", () => {
        expect(normalizeDownloadUrl("https://drive.google.com/file/d/1AbC_d-2/view?usp=sharing")).toBe("https://drive.google.com/uc?export=download&id=1AbC_d-2")
        expect(normalizeDownloadUrl("https://drive.google.com/open?id=XYZ")).toBe("https://drive.google.com/uc?export=download&id=XYZ")
        expect(normalizeDownloadUrl("https://example.com/a.png")).toBe("https://example.com/a.png")
    })

    it("picks clean file names", () => {
        expect(fileNameFromUrl("https://example.com/pics/My%20Photo.JPG?x=1")).toBe("My Photo.JPG")
        expect(fileNameFromUrl("https://example.com/download?id=4", 'attachment; filename="Club: Logo?.png"')).toBe("Club_ Logo_.png")
        expect(fileNameFromUrl("https://example.com/download?id=4", "attachment; filename*=UTF-8''Caf%C3%A9.png")).toBe("Café.png")
        expect(fileNameFromUrl("https://example.com/download?id=4")).toBe("image")
        expect(cleanFileName("con.png")).toBe("_con.png")
    })

    it("downloads a URL and avoids overwriting", async () => {
        const dir = tempDir()
        const first = await downloadMediaUrl("https://example.com/Logo.png", dir, fakeFetch("one", { "content-type": "image/png" }))
        const second = await downloadMediaUrl("https://example.com/Logo.png", dir, fakeFetch("two", { "content-type": "image/png" }))
        expect(path.basename(first)).toBe("Logo.png")
        expect(path.basename(second)).toBe("Logo (2).png")
        expect(fs.readFileSync(second, "utf8")).toBe("two")
    })

    it("adds an extension from the content type when the name has none", async () => {
        const dir = tempDir()
        const saved = await downloadMediaUrl("https://drive.google.com/uc?export=download&id=1", dir, fakeFetch("img", { "content-type": "image/jpeg", "content-disposition": 'attachment; filename="Drive Pic"' }))
        expect(path.basename(saved)).toBe("Drive Pic.jpg")
    })

    it("replaces URLs with local paths and reports failures in order", async () => {
        const dir = tempDir()
        const local = path.join(dir, "local.png")
        fs.writeFileSync(local, "x")
        const missing = path.join(dir, "missing.png")
        const result = await resolveMediaSlideSources({ action: "add_media_slides", paths: [local, "https://example.com/a.png", missing, "https://example.com/page"] }, path.join(dir, "dl"), async (url: string) => (url.endsWith("page") ? fakeFetch("<html>", { "content-type": "text/html" })() : fakeFetch("img", { "content-type": "image/png" })()))
        expect(result.paths).toHaveLength(2)
        expect(result.paths[0]).toBe(local)
        expect(path.basename(result.paths[1])).toBe("a.png")
        expect(result.failed).toEqual([
            { path: missing, error: "File not found" },
            { path: "https://example.com/page", error: "Download returned a web page instead of a media file (the link may require sign-in)" }
        ])
    })

    it("reports HTTP errors", async () => {
        const dir = tempDir()
        await expect(downloadMediaUrl("https://example.com/none.png", dir, fakeFetch("", {}, 404))).rejects.toThrow("HTTP 404")
    })
})

describe("add_media_slides online videos", () => {
    it("recognizes YouTube and Vimeo URLs but not normal media URLs", () => {
        for (const url of ["https://www.youtube.com/watch?v=4K559N0ElX4", "https://m.youtube.com/watch?v=4K559N0ElX4", "https://youtu.be/4K559N0ElX4?t=86", "https://www.youtube.com/shorts/4K559N0ElX4", "https://www.youtube.com/embed/4K559N0ElX4", "https://www.youtube.com/live/4K559N0ElX4", "https://vimeo.com/144160599", "https://player.vimeo.com/video/144160599"]) expect(isOnlineVideoUrl(url), url).toBe(true)

        for (const url of ["https://example.com/a.png", "https://drive.google.com/file/d/1AbC/view", "C:\\Videos\\youtube.mp4", "https://www.youtube.com/", "https://vimeo.com/channels/staffpicks"]) expect(isOnlineVideoUrl(url), url).toBe(false)
    })

    it("passes YouTube/Vimeo URLs through without downloading and keeps structured fields", async () => {
        const dir = tempDir()
        const local = path.join(dir, "local.mp4")
        fs.writeFileSync(local, "x")
        let downloads = 0
        const fetchFn = async () => {
            downloads++
            return fakeFetch("img", { "content-type": "image/png" })()
        }
        const result = await resolveMediaSlideSources({ action: "add_media_slides", paths: ["https://www.youtube.com/watch?v=4K559N0ElX4", { url: "https://vimeo.com/144160599", fromTime: "1:26" }, { path: local, fromTime: 5, toTime: 20 }, "https://example.com/a.png"] }, path.join(dir, "dl"), fetchFn)
        expect(downloads).toBe(1)
        expect(result.paths[0]).toBe("https://www.youtube.com/watch?v=4K559N0ElX4")
        expect(result.paths[1]).toEqual({ url: "https://vimeo.com/144160599", fromTime: "1:26" })
        expect(result.paths[2]).toEqual({ path: local, fromTime: 5, toTime: 20 })
        expect(path.basename(result.paths[3])).toBe("a.png")
        expect(result.failed).toEqual([])
    })

    it("reads the items key when paths is not given", async () => {
        const dir = tempDir()
        const result = await resolveMediaSlideSources({ action: "add_media_slides", items: [{ url: "https://youtu.be/4K559N0ElX4", title: "Clip" }] }, path.join(dir, "dl"))
        expect(result.items).toEqual([{ url: "https://youtu.be/4K559N0ElX4", title: "Clip" }])
    })
})

describe("streaming, size limits, atomic naming, and statSync safety (SS-QA-005)", () => {
    const streamFetch = (chunks: Uint8Array[], headers: Record<string, string> = {}) => {
        const map = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
        return async (_url: string, init?: any) => {
            let idx = 0
            return {
                ok: true,
                status: 200,
                headers: { get: (n: string) => map[n.toLowerCase()] ?? null },
                body: {
                    getReader() {
                        return {
                            async read() {
                                if (init?.signal?.aborted) throw new Error("Aborted")
                                if (idx >= chunks.length) return { done: true as const, value: undefined }
                                return { done: false as const, value: chunks[idx++] }
                            },
                            async cancel() {}
                        }
                    }
                }
            }
        }
    }

    it("streams chunks to disk without leaving temporary files behind", async () => {
        const dir = tempDir()
        const saved = await downloadMediaUrl(
            "https://example.com/clip.mp4",
            dir,
            streamFetch([new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])], { "content-type": "video/mp4" })
        )
        expect(path.basename(saved)).toBe("clip.mp4")
        expect(Array.from(fs.readFileSync(saved))).toEqual([1, 2, 3, 4, 5])
        expect(fs.readdirSync(dir)).toEqual(["clip.mp4"])
    })

    it("rejects oversized streaming responses mid-stream and removes the temp file", async () => {
        const dir = tempDir()
        await expect(
            downloadMediaUrl(
                "https://example.com/huge.mp4",
                dir,
                streamFetch([new Uint8Array(60), new Uint8Array(60)], { "content-type": "video/mp4" }),
                100
            )
        ).rejects.toThrow("File is too large")
        expect(fs.readdirSync(dir)).toEqual([])
    })

    it("handles concurrent downloads with the same filename atomically without overwriting", async () => {
        const dir = tempDir()
        const [p1, p2] = await Promise.all([
            downloadMediaUrl("https://example.com/same.png", dir, streamFetch([new Uint8Array([11, 12])], { "content-type": "image/png" })),
            downloadMediaUrl("https://example.com/same.png", dir, streamFetch([new Uint8Array([21, 22])], { "content-type": "image/png" }))
        ])
        expect(p1).not.toBe(p2)
        const contents = [Array.from(fs.readFileSync(p1)), Array.from(fs.readFileSync(p2))].sort((a, b) => a[0] - b[0])
        expect(contents).toEqual([
            [11, 12],
            [21, 22]
        ])
    })

    it("reports missing or directory local paths cleanly without throwing from statSync", async () => {
        const dir = tempDir()
        const result = await resolveMediaSlideSources(
            { action: "add_media_slides", paths: [path.join(dir, "does-not-exist.png"), dir] },
            path.join(dir, "dl")
        )
        expect(result.paths).toEqual([])
        expect(result.failed).toHaveLength(2)
        expect(result.failed[0].error).toBe("File not found")
        expect(result.failed[1].error).toBe("File not found")
    })
})
