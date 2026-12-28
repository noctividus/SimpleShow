import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { _resetImportJobs, cancelMainImportJob, finishMainImportJob, beginMainImportJob } from "../data/importJobs"
import { convertLegacyPptToPptx, detectPowerpointKind } from "../output/ppt/pptConvert"
import { resolveMediaSlideSources } from "./apiMediaDownloads"
import { copyMediaFilesToFolder, needsLocalMediaCopy } from "./volatileMedia"
import {
    buildYtDlpArgs,
    cancelYouTubeDownload,
    discoverSiblingSubtitles,
    parseYtDlpProgressLine,
    resolveUniqueOutputStem,
    sanitizeVideoFilename
} from "./youtubeDownload"

const tempDirs: string[] = []
function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
    tempDirs.push(dir)
    return dir
}

afterEach(() => {
    _resetImportJobs()
    while (tempDirs.length) {
        const dir = tempDirs.pop()!
        try {
            fs.rmSync(dir, { recursive: true, force: true })
        } catch {}
    }
})

describe("QA Workflows (Electron)", () => {
    describe("WF-003: Volatile/external media detection and local copy workflow", () => {
        it("flags volatile/external paths and leaves safe local paths and URLs untouched", () => {
            expect(needsLocalMediaCopy("C:\\Users\\Rich\\AppData\\Local\\Temp\\clip.mp4", { platform: "win32", tempDirs: [] })).toBe(true)
            expect(needsLocalMediaCopy("D:\\USB\\photo.jpg", { platform: "win32", tempDirs: [] })).toBe(true)
            expect(needsLocalMediaCopy("\\\\nas\\media\\intro.mp4", { platform: "win32", tempDirs: [] })).toBe(true)
            expect(needsLocalMediaCopy("/private/var/folders/ab/cd/T/img.png", { platform: "darwin", tempDirs: [] })).toBe(true)
            expect(needsLocalMediaCopy("C:\\Users\\Rich\\Documents\\Show\\photo.jpg", { platform: "win32", tempDirs: [] })).toBe(false)
            expect(needsLocalMediaCopy("https://youtu.be/dQw4w9WgXcQ", { platform: "win32", tempDirs: [] })).toBe(false)
            expect(needsLocalMediaCopy("", { platform: "win32", tempDirs: [] })).toBe(false)
        })

        it("copies flagged files to destDir without clobbering different existing files and tolerates missing sources", () => {
            const srcDir = makeTempDir("ss-qa-src-")
            const destDir = makeTempDir("ss-qa-dest-")

            const srcA = path.join(srcDir, "slide.png")
            const srcB = path.join(srcDir, "stay.jpg")
            const missing = path.join(srcDir, "missing.png")
            fs.writeFileSync(srcA, Buffer.from("NEW-PNG-CONTENT-12345"))
            fs.writeFileSync(srcB, Buffer.from("STAY-LOCAL"))
            // Pre-existing file with same name but different size
            fs.writeFileSync(path.join(destDir, "slide.png"), Buffer.from("OLD"))

            const resolved = copyMediaFilesToFolder([srcA, srcB, missing], [0, 2], destDir)
            expect(resolved[0]).toBe(path.join(destDir, "slide (1).png"))
            expect(fs.readFileSync(resolved[0], "utf8")).toBe("NEW-PNG-CONTENT-12345")
            expect(fs.readFileSync(path.join(destDir, "slide.png"), "utf8")).toBe("OLD")
            // Unflagged file keeps original path
            expect(resolved[1]).toBe(srcB)
            // Missing source keeps original path without throwing
            expect(resolved[2]).toBe(missing)
        })
    })

    describe("WF-009: REST API add_media_slides mixed source resolution workflow", () => {
        it("resolves local files, passes online video URLs through, downloads HTTP media, and reports failures without aborting the batch", async () => {
            const workDir = makeTempDir("ss-qa-api-")
            const downloadDir = path.join(workDir, "downloads")
            const localImg = path.join(workDir, "hero.jpg")
            fs.writeFileSync(localImg, Buffer.from("JPGDATA"))

            const mockFetch = async (url: string) => {
                if (url.includes("drive.google.com/uc?export=download&id=FILE123")) {
                    return {
                        ok: true,
                        status: 200,
                        headers: {
                            get: (name: string) => {
                                const k = name.toLowerCase()
                                if (k === "content-type") return "image/png"
                                if (k === "content-disposition") return 'attachment; filename="club-banner.png"'
                                if (k === "content-length") return "7"
                                return null
                            }
                        },
                        arrayBuffer: async () => Buffer.from("PNGDATA").buffer.slice(0, 7)
                    }
                }
                if (url.includes("login-page")) {
                    return {
                        ok: true,
                        status: 200,
                        headers: { get: (n: string) => (n.toLowerCase() === "content-type" ? "text/html; charset=utf-8" : null) },
                        arrayBuffer: async () => Buffer.from("<html>Sign in</html>").buffer
                    }
                }
                if (url.includes("huge-file")) {
                    return {
                        ok: true,
                        status: 200,
                        headers: { get: (n: string) => (n.toLowerCase() === "content-length" ? String(600 * 1024 * 1024) : "video/mp4") },
                        arrayBuffer: async () => new ArrayBuffer(0)
                    }
                }
                if (url.includes("timeout")) {
                    const err: any = new Error("Aborted")
                    err.name = "AbortError"
                    throw err
                }
                return {
                    ok: false,
                    status: 404,
                    headers: { get: () => null },
                    arrayBuffer: async () => new ArrayBuffer(0)
                }
            }

            const result = await resolveMediaSlideSources(
                {
                    action: "add_media_slides",
                    items: [
                        localImg,
                        path.join(workDir, "does-not-exist.jpg"),
                        { url: "https://youtu.be/dQw4w9WgXcQ", fromTime: 10, toTime: 30, title: "Intro" },
                        "https://vimeo.com/144160599",
                        { url: "https://drive.google.com/file/d/FILE123/view?usp=sharing", title: "Banner" },
                        "https://example.com/login-page",
                        "https://example.com/huge-file.mp4",
                        "https://example.com/timeout.jpg",
                        "https://example.com/missing.jpg"
                    ]
                },
                downloadDir,
                mockFetch as any
            )

            expect(result.items).toHaveLength(4)
            expect(result.items[0]).toBe(localImg)
            expect(result.items[1]).toEqual({ url: "https://youtu.be/dQw4w9WgXcQ", fromTime: 10, toTime: 30, title: "Intro" })
            expect(result.items[2]).toBe("https://vimeo.com/144160599")
            expect(result.items[3].title).toBe("Banner")
            expect(fs.existsSync(result.items[3].url)).toBe(true)
            expect(path.basename(result.items[3].url)).toBe("club-banner.png")

            expect(result.failed).toHaveLength(5)
            expect(result.failed.map((f: any) => f.error)).toEqual([
                "File not found",
                "Download returned a web page instead of a media file (the link may require sign-in)",
                "File is too large",
                "Download timed out",
                "Download failed (HTTP 404)"
            ])
        })
    })

    describe("WF-005: Legacy PowerPoint (.ppt) conversion fallback, cleanup, and cancellation", () => {
        it("classifies OLE2 vs ZIP headers even when file extensions are mismatched", () => {
            const ole2 = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
            const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00])
            expect(detectPowerpointKind("misnamed.pptx", ole2)).toBe("legacy-ppt")
            expect(detectPowerpointKind("misnamed.ppt", zip)).toBe("pptx")
            expect(detectPowerpointKind("unknown.bin", Buffer.from([1, 2, 3, 4]))).toBe("unknown")
        })

        it("falls back from LibreOffice to PowerPoint, returns a valid .pptx, and removes temp files on cleanup", async () => {
            const workDir = makeTempDir("ss-qa-ppt-")
            const inputPpt = path.join(workDir, "Deck.ppt")
            fs.writeFileSync(inputPpt, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))

            const res = await convertLegacyPptToPptx(inputPpt, "job-fallback", {
                tempRoot: workDir,
                libreOffice: async () => false,
                powerPoint: async (_in, outPath) => {
                    fs.writeFileSync(outPath, Buffer.from("PKmock-pptx"))
                    return true
                }
            })

            expect(res.status).toBe("converted")
            if (res.status === "converted") {
                expect(res.converter).toBe("powerpoint")
                expect(fs.existsSync(res.pptxPath)).toBe(true)
                const tempParent = path.dirname(path.dirname(res.pptxPath))
                res.cleanup()
                expect(fs.existsSync(tempParent)).toBe(false)
            }
        })

        it("stops immediately when the import job is canceled mid-conversion", async () => {
            const workDir = makeTempDir("ss-qa-ppt-cancel-")
            const inputPpt = path.join(workDir, "Deck.ppt")
            fs.writeFileSync(inputPpt, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))

            beginMainImportJob("job-cancel-1")
            let ppCalled = false
            const res = await convertLegacyPptToPptx(inputPpt, "job-cancel-1", {
                tempRoot: workDir,
                libreOffice: async () => {
                    cancelMainImportJob("job-cancel-1")
                    return false
                },
                powerPoint: async () => {
                    ppCalled = true
                    return true
                }
            })
            finishMainImportJob("job-cancel-1")

            expect(res.status).toBe("canceled")
            expect(ppCalled).toBe(false)
        })
    })

    describe("WF-004: YouTube download helper pipeline (args, progress, subtitles, cancel)", () => {
        it("sanitizes titles, avoids output collisions, parses multi-stage progress, and discovers English subtitles first", () => {
            const destDir = makeTempDir("ss-qa-yt-")
            const stem = sanitizeVideoFilename('Expedition: "South Pole" / 2026?', "abc12345678")
            expect(stem).toBe("Expedition South Pole 2026")

            fs.writeFileSync(path.join(destDir, `${stem}.mp4`), "existing")
            const uniqueStem = resolveUniqueOutputStem(destDir, stem)
            expect(uniqueStem).toBe(`${stem} (2)`)

            const args = buildYtDlpArgs("https://youtu.be/abc12345678", path.join(destDir, uniqueStem + ".%(ext)s"), { ffmpegLocation: "C:\\ffmpeg\\bin" })
            expect(args).toContain("--merge-output-format")
            expect(args).toContain("--ffmpeg-location")
            expect(args[args.length - 1]).toBe("https://youtu.be/abc12345678")

            expect(parseYtDlpProgressLine("SSPROG| 42.5%| 3.2MiB/s|00:12")?.stage).toBe("downloading")
            expect(parseYtDlpProgressLine("[info] Writing video subtitles to: clip.en.vtt")?.stage).toBe("subtitles")
            expect(parseYtDlpProgressLine('[Merger] Merging formats into "clip.mp4"')?.stage).toBe("merging")
            expect(parseYtDlpProgressLine("[FixupM3u8] Post-processing")?.stage).toBe("processing")

            const videoPath = path.join(destDir, "clip.mp4")
            fs.writeFileSync(videoPath, "mp4")
            fs.writeFileSync(path.join(destDir, "clip.es.vtt"), "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHola")
            fs.writeFileSync(path.join(destDir, "clip.en.vtt"), "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello")
            fs.writeFileSync(path.join(destDir, "clip.fr.vtt"), "   ") // empty track ignored

            const tracks = discoverSiblingSubtitles(videoPath)
            expect(tracks.map((t) => t.lang)).toEqual(["en", "es"])
            expect(cancelYouTubeDownload("non-existent-download-id")).toBe(false)
        })
    })
})
