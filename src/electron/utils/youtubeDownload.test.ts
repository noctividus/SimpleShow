import { EventEmitter } from "events"
import fs from "fs"
import os from "os"
import path from "path"
import { describe, expect, it } from "vitest"
import { buildYtDlpArgs, cancelYouTubeDownload, cleanupDownloadTempDir, discoverSiblingSubtitles, downloadYouTubeVideo, finalizeDownloadedVideo, resolveYtDlpBinary, sanitizeVideoFilename } from "./youtubeDownload"

describe("sanitizeVideoFilename", () => {
    it("removes illegal filename characters and collapses whitespace", () => {
        expect(sanitizeVideoFilename('The PNT: Section 3 / "Abercrombie"? *Mt.*')).toBe("The PNT Section 3 Abercrombie Mt")
    })

    it("falls back to youtube-<id> when title is empty or all illegal chars", () => {
        expect(sanitizeVideoFilename("", "4K559N0ElX4")).toBe("youtube-4K559N0ElX4")
        expect(sanitizeVideoFilename("???:***", "4K559N0ElX4")).toBe("youtube-4K559N0ElX4")
    })

    it("caps overly long titles", () => {
        const longTitle = "A".repeat(200)
        expect(sanitizeVideoFilename(longTitle).length).toBeLessThanOrEqual(120)
    })
})

describe("buildYtDlpArgs", () => {
    it("builds MP4 H.264/AAC + English VTT subtitle arguments", () => {
        const args = buildYtDlpArgs("https://www.youtube.com/watch?v=4K559N0ElX4", "C:\\Videos\\clip.%(ext)s", {
            ffmpegLocation: "C:\\ffmpeg\\bin"
        })
        expect(args).toContain("--no-playlist")
        expect(args).toContain("--merge-output-format")
        expect(args).toContain("mp4")
        expect(args).toContain("--write-subs")
        expect(args).toContain("--write-auto-subs")
        expect(args).toContain("--sub-format")
        expect(args).toContain("vtt")
        expect(args).toContain("--ffmpeg-location")
        expect(args).toContain("C:\\ffmpeg\\bin")
        expect(args[args.length - 1]).toBe("https://www.youtube.com/watch?v=4K559N0ElX4")
    })
})

describe("resolveYtDlpBinary", () => {
    it("prefers userData/bin/yt-dlp.exe over PATH", () => {
        const existing = new Set([
            "C:\\Users\\Rich\\AppData\\Roaming\\SimpleShow\\bin\\yt-dlp.exe",
            "C:\\Tools\\yt-dlp.exe"
        ])
        const found = resolveYtDlpBinary({
            platform: "win32",
            userDataPath: "C:\\Users\\Rich\\AppData\\Roaming\\SimpleShow",
            localAppData: "C:\\Users\\Rich\\AppData\\Local",
            envPath: "C:\\Tools",
            existsSync: (p) => existing.has(p),
            readdirSync: () => []
        })
        expect(found).toBe("C:\\Users\\Rich\\AppData\\Roaming\\SimpleShow\\bin\\yt-dlp.exe")
    })

    it("finds yt-dlp inside WinGet Packages when not on PATH", () => {
        const pkgDir = "C:\\Users\\Rich\\AppData\\Local\\Microsoft\\WinGet\\Packages"
        const binPath = pkgDir + "\\yt-dlp.yt-dlp_Microsoft.Winget.Source_8wekyb3d8bbwe\\yt-dlp.exe"
        const found = resolveYtDlpBinary({
            platform: "win32",
            localAppData: "C:\\Users\\Rich\\AppData\\Local",
            envPath: "",
            existsSync: (p) => p === pkgDir || p === binPath,
            readdirSync: () => ["yt-dlp.yt-dlp_Microsoft.Winget.Source_8wekyb3d8bbwe"]
        })
        expect(found).toBe(binPath)
    })

    it("returns null when yt-dlp is not installed anywhere", () => {
        const found = resolveYtDlpBinary({
            platform: "win32",
            localAppData: "C:\\Users\\Rich\\AppData\\Local",
            envPath: "C:\\Windows\\System32",
            existsSync: () => false,
            readdirSync: () => []
        })
        expect(found).toBeNull()
    })
})

describe("discoverSiblingSubtitles", () => {
    it("discovers matching .vtt and .en.vtt sibling files and sorts English first", () => {
        const files: Record<string, string> = {
            "Clip.es.vtt": "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHola\n",
            "Clip.en.vtt": "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello\n",
            "Clip.en-US.vtt": "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello US\n",
            "Other.en.vtt": "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nOther\n",
            "Clip.mp4": ""
        }
        const tracks = discoverSiblingSubtitles("C:\\Videos\\Clip.mp4", {
            readdirSync: () => Object.keys(files),
            readFileSync: (p) => {
                const name = p.split(/[\\/]/).pop() || ""
                return files[name] || ""
            }
        })
        expect(tracks.map((t) => t.lang)).toEqual(["en", "en-US", "es"])
        expect(tracks[0].name).toBe("English")
        expect(tracks[0].vtt).toContain("Hello")
        expect(tracks[0].embedded).toBe(false)
    })

    it("matches exact <basename>.vtt as English", () => {
        const tracks = discoverSiblingSubtitles("C:\\Videos\\Talk.mp4", {
            readdirSync: () => ["Talk.mp4", "Talk.vtt"],
            readFileSync: () => "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nWelcome\n"
        })
        expect(tracks).toHaveLength(1)
        expect(tracks[0].lang).toBe("en")
    })
})


import { describe, expect, it } from "vitest"
import { buildYtDlpArgs, parseYtDlpProgressLine } from "./youtubeDownload"

describe("parseYtDlpProgressLine", () => {
    it("parses the SSPROG template with percent, speed and ETA", () => {
        const progress = parseYtDlpProgressLine("SSPROG| 42.3%|5.4MiB/s|00:08")
        expect(progress).toMatchObject({
            stage: "downloading",
            percent: 42.3,
            speed: "5.4MiB/s",
            eta: "00:08",
            indeterminate: false
        })
        expect(progress?.status).toBe("42.3% • 5.4MiB/s • ETA 00:08")
    })

    it("parses the default yt-dlp download line", () => {
        const progress = parseYtDlpProgressLine("[download]  42.3% of   10.00MiB at    5.40MiB/s ETA 00:08")
        expect(progress?.stage).toBe("downloading")
        expect(progress?.percent).toBe(42.3)
        expect(progress?.speed).toBe("5.40MiB/s")
        expect(progress?.eta).toBe("00:08")
        expect(progress?.status).toContain("42.3%")
        expect(progress?.status).toContain("ETA 00:08")
    })

    it("treats unknown percent as indeterminate", () => {
        const progress = parseYtDlpProgressLine("SSPROG|Unknown%|N/A|N/A")
        expect(progress?.percent).toBeNull()
        expect(progress?.indeterminate).toBe(true)
        expect(progress?.speed).toBe("")
        expect(progress?.eta).toBe("")
    })

    it("reports subtitle and merge stages", () => {
        expect(parseYtDlpProgressLine("[info] Writing video subtitles to: clip.en.vtt")).toMatchObject({
            stage: "subtitles",
            status: "Downloading subtitles...",
            indeterminate: true
        })
        expect(parseYtDlpProgressLine("[SubtitlesConvertor] Converting subtitles")).toMatchObject({ stage: "subtitles" })
        expect(parseYtDlpProgressLine('[Merger] Merging formats into "clip.mp4"')).toMatchObject({
            stage: "merging",
            status: "Merging audio & video...",
            indeterminate: true,
            percent: null
        })
    })

    it("ignores unrelated lines", () => {
        expect(parseYtDlpProgressLine("[youtube] Extracting URL")).toBeNull()
        expect(parseYtDlpProgressLine("")).toBeNull()
    })

    it("asks yt-dlp for newline progress output", () => {
        const args = buildYtDlpArgs("https://www.youtube.com/watch?v=4K559N0ElX4", "C:\\Videos\\clip.%(ext)s")
        expect(args).toContain("--newline")
        expect(args).toContain("--progress-template")
        expect(args.some((arg) => arg.startsWith("download:SSPROG|"))).toBe(true)
    })
})

describe("isolated temp-folder YouTube download cleanup (SS-QA-001)", () => {
    it("never deletes existing files in destDir when a download named Intro is canceled or fails", async () => {
        const destDir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-yt-dest-"))
        try {
            const existingExact = path.join(destDir, "Intro.mp4")
            const existingSibling = path.join(destDir, "Intro 2026.mp4")
            const existingSub = path.join(destDir, "Intro 2026.en.vtt")
            fs.writeFileSync(existingExact, "original-intro")
            fs.writeFileSync(existingSibling, "original-intro-2026")
            fs.writeFileSync(existingSub, "WEBVTT\n\n00:00.000 --> 00:01.000\nKeep me")

            // 1) Simulate canceled download
            let capturedOutTemplate = ""
            const cancelSpawn: any = (_cmd: string, args: string[]) => {
                const oIdx = args.indexOf("-o")
                capturedOutTemplate = oIdx >= 0 ? args[oIdx + 1] : ""
                const tempDir = path.dirname(capturedOutTemplate)
                fs.writeFileSync(path.join(tempDir, "Intro.mp4.part"), "partial-bytes")

                const child: any = new EventEmitter()
                child.stdout = new EventEmitter()
                child.stderr = new EventEmitter()
                child.kill = () => {
                    setTimeout(() => child.emit("close", 1), 5)
                }
                setTimeout(() => cancelYouTubeDownload("dl-cancel-1"), 5)
                return child
            }

            const cancelRes = await downloadYouTubeVideo("https://youtu.be/4K559N0ElX4", destDir, {
                title: "Intro",
                videoId: "4K559N0ElX4",
                downloadId: "dl-cancel-1",
                ytDlpPath: "fake-yt-dlp",
                spawnFn: cancelSpawn
            })

            expect(cancelRes.ok).toBe(false)
            if (!cancelRes.ok) expect(cancelRes.canceled).toBe(true)
            expect(fs.existsSync(existingExact)).toBe(true)
            expect(fs.readFileSync(existingExact, "utf8")).toBe("original-intro")
            expect(fs.existsSync(existingSibling)).toBe(true)
            expect(fs.readFileSync(existingSibling, "utf8")).toBe("original-intro-2026")
            expect(fs.existsSync(existingSub)).toBe(true)
            expect(fs.existsSync(path.dirname(capturedOutTemplate))).toBe(false)

            // 2) Simulate failed download
            let failTempDir = ""
            const failSpawn: any = (_cmd: string, args: string[]) => {
                const oIdx = args.indexOf("-o")
                failTempDir = path.dirname(args[oIdx + 1])
                fs.writeFileSync(path.join(failTempDir, "Intro.f137.mp4"), "partial-stream")
                const child: any = new EventEmitter()
                child.stdout = new EventEmitter()
                child.stderr = new EventEmitter()
                setTimeout(() => {
                    child.stderr.emit("data", Buffer.from("ERROR: network failure\n"))
                    child.emit("close", 1)
                }, 5)
                return child
            }

            const failRes = await downloadYouTubeVideo("https://youtu.be/4K559N0ElX4", destDir, {
                title: "Intro",
                videoId: "4K559N0ElX4",
                ytDlpPath: "fake-yt-dlp",
                spawnFn: failSpawn
            })

            expect(failRes.ok).toBe(false)
            expect(fs.existsSync(existingExact)).toBe(true)
            expect(fs.existsSync(existingSibling)).toBe(true)
            expect(fs.existsSync(existingSub)).toBe(true)
            expect(fs.existsSync(failTempDir)).toBe(false)
        } finally {
            fs.rmSync(destDir, { recursive: true, force: true })
        }
    })

    it("moves final .mp4 and .vtt subtitles into destDir with unique stem and deletes tempDir on success", () => {
        const destDir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-yt-ok-"))
        try {
            // Existing Intro.mp4 forces unique stem "Intro (2)"
            fs.writeFileSync(path.join(destDir, "Intro.mp4"), "existing-video")
            const tempDir = fs.mkdtempSync(path.join(destDir, ".simpleshow-dl-"))
            const tempMp4 = path.join(tempDir, "Intro.mp4")
            const tempVtt = path.join(tempDir, "Intro.en.vtt")
            fs.writeFileSync(tempMp4, "new-video-bytes")
            fs.writeFileSync(tempVtt, "WEBVTT\n\n00:00.000 --> 00:02.000\nHello")

            const finalized = finalizeDownloadedVideo(tempDir, destDir, "Intro", tempMp4)
            expect(finalized).not.toBeNull()
            expect(finalized!.finalPath).toBe(path.join(destDir, "Intro (2).mp4"))
            expect(fs.readFileSync(finalized!.finalPath, "utf8")).toBe("new-video-bytes")
            expect(fs.existsSync(path.join(destDir, "Intro (2).en.vtt"))).toBe(true)
            expect(fs.readFileSync(path.join(destDir, "Intro.mp4"), "utf8")).toBe("existing-video")
            expect(fs.existsSync(tempDir)).toBe(false)

            // Safe no-op on already-removed tempDir
            expect(() => cleanupDownloadTempDir(tempDir)).not.toThrow()
        } finally {
            fs.rmSync(destDir, { recursive: true, force: true })
        }
    })
})
