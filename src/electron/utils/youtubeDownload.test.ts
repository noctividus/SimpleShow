import { describe, expect, it } from "vitest"
import { buildYtDlpArgs, discoverSiblingSubtitles, resolveYtDlpBinary, sanitizeVideoFilename } from "./youtubeDownload"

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
