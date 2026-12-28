import { spawn, type ChildProcess } from "child_process"
import fs from "fs"
import path from "path"
import type { Subtitle } from "../../types/Main"

export type YouTubeDownloadResult =
    | { ok: true; filePath: string; subtitles: string[] }
    | { ok: false; error: string; canceled?: boolean }

export type BinaryResolveOptions = {
    envPath?: string
    localAppData?: string
    userDataPath?: string
    platform?: NodeJS.Platform
    existsSync?: (p: string) => boolean
    readdirSync?: (p: string) => string[]
}

/**
 * Turn a YouTube video title into a safe cross-platform filename stem (no extension).
 */
export function sanitizeVideoFilename(title: string, fallbackId = "video"): string {
    const cleaned = String(title || "")
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[. ]+$/g, "")
        .slice(0, 120)
        .trim()

    if (cleaned) return cleaned
    const safeId = String(fallbackId || "video")
        .replace(/[^A-Za-z0-9_-]/g, "")
        .slice(0, 32)
    return safeId ? `youtube-${safeId}` : "youtube-video"
}

/**
 * Locate yt-dlp on the user's machine: app userData/bin, %LOCALAPPDATA%/SimpleShow/bin,
 * WinGet Links & Packages, and PATH.
 */
export function resolveYtDlpBinary(options: BinaryResolveOptions = {}): string | null {
    const platform = options.platform ?? process.platform
    const isWin = platform === "win32"
    const exeName = isWin ? "yt-dlp.exe" : "yt-dlp"
    const exists = options.existsSync ?? fs.existsSync
    const readdir = options.readdirSync ?? ((dir: string) => fs.readdirSync(dir))
    const pathMod = isWin ? path.win32 : path.posix

    const candidates: string[] = []
    if (options.userDataPath) {
        candidates.push(pathMod.join(options.userDataPath, "bin", exeName))
    }

    const localAppData = options.localAppData ?? process.env.LOCALAPPDATA ?? ""
    if (isWin && localAppData) {
        candidates.push(pathMod.join(localAppData, "SimpleShow", "bin", exeName))
        candidates.push(pathMod.join(localAppData, "Microsoft", "WinGet", "Links", exeName))
        const wingetPkgs = pathMod.join(localAppData, "Microsoft", "WinGet", "Packages")
        try {
            if (exists(wingetPkgs)) {
                for (const entry of readdir(wingetPkgs)) {
                    if (entry.toLowerCase().startsWith("yt-dlp.yt-dlp")) {
                        candidates.push(pathMod.join(wingetPkgs, entry, exeName))
                    }
                }
            }
        } catch {
            // ignore unreadable WinGet directory
        }
    }

    const envPath = options.envPath ?? process.env.PATH ?? process.env.Path ?? ""
    const sep = isWin ? ";" : ":"
    for (const dir of envPath.split(sep)) {
        const trimmed = dir.trim().replace(/^"|"$/g, "")
        if (!trimmed) continue
        candidates.push(pathMod.join(trimmed, exeName))
    }

    for (const candidate of candidates) {
        try {
            if (exists(candidate)) return candidate
        } catch {
            // ignore stat error
        }
    }
    return null
}

/**
 * Locate ffmpeg directory or binary so yt-dlp can merge video+audio into MP4.
 */
export function resolveFfmpegLocation(options: BinaryResolveOptions = {}): string | null {
    const platform = options.platform ?? process.platform
    const isWin = platform === "win32"
    const exeName = isWin ? "ffmpeg.exe" : "ffmpeg"
    const exists = options.existsSync ?? fs.existsSync
    const pathMod = isWin ? path.win32 : path.posix

    const candidates: string[] = []
    if (options.userDataPath) {
        candidates.push(pathMod.join(options.userDataPath, "bin", exeName))
    }
    const localAppData = options.localAppData ?? process.env.LOCALAPPDATA ?? ""
    if (isWin && localAppData) {
        candidates.push(pathMod.join(localAppData, "Microsoft", "WinGet", "Links", exeName))
    }
    if (isWin) {
        candidates.push("C:\\ffmpeg\\bin\\ffmpeg.exe")
    }
    const envPath = options.envPath ?? process.env.PATH ?? process.env.Path ?? ""
    const sep = isWin ? ";" : ":"
    for (const dir of envPath.split(sep)) {
        const trimmed = dir.trim().replace(/^"|"$/g, "")
        if (!trimmed) continue
        candidates.push(pathMod.join(trimmed, exeName))
    }

    for (const candidate of candidates) {
        try {
            if (exists(candidate)) return pathMod.dirname(candidate)
        } catch {
            // ignore
        }
    }
    return null
}

/**
 * Build yt-dlp arguments to download an H.264/AAC MP4 (Electron-compatible)
 * along with English WebVTT subtitles if available.
 */
export function buildYtDlpArgs(url: string, outputTemplate: string, options: { ffmpegLocation?: string | null } = {}): string[] {
    const args = [
        "--no-playlist",
        "--no-warnings",
        "--newline",
        "--progress",
        "--progress-template",
        "download:SSPROG|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s",
        "--windows-filenames",
        "-f",
        "bv*[vcodec^=avc1][ext=mp4]+ba[acodec^=mp4a][ext=m4a]/b[ext=mp4]/bv*+ba/best",
        "--merge-output-format",
        "mp4",
        "--write-subs",
        "--write-auto-subs",
        "--sub-langs",
        "en.*,en",
        "--sub-format",
        "vtt",
        "--convert-subs",
        "vtt",
        "--print",
        "after_move:filepath",
        "-o",
        outputTemplate
    ]

    if (options.ffmpegLocation) {
        args.push("--ffmpeg-location", options.ffmpegLocation)
    }

    args.push(url)
    return args
}

/**
 * Pick a non-colliding output stem in destDir so downloading the same title twice
 * does not overwrite an existing file.
 */
export function resolveUniqueOutputStem(destDir: string, stem: string, exists: (p: string) => boolean = fs.existsSync): string {
    const base = path.join(destDir, stem)
    if (!exists(`${base}.mp4`)) return stem
    for (let i = 2; i < 1000; i++) {
        const candidate = `${stem} (${i})`
        if (!exists(path.join(destDir, `${candidate}.mp4`))) return candidate
    }
    return `${stem}-${Date.now()}`
}

export type SiblingSubtitleDeps = {
    readdirSync?: (dir: string) => string[]
    readFileSync?: (filePath: string, encoding: "utf8") => string
}

/**
 * Discover sibling .vtt subtitle files next to a local video file.
 * Matches <basename>.vtt or <basename>.<lang>.vtt (e.g. "Clip.en.vtt", "Clip.en-US.vtt").
 * English tracks are sorted first.
 */
export function discoverSiblingSubtitles(videoPath: string, deps: SiblingSubtitleDeps = {}): Subtitle[] {
    if (!videoPath) return []
    const dir = path.dirname(videoPath)
    const ext = path.extname(videoPath)
    const baseName = path.basename(videoPath, ext)
    if (!dir || !baseName) return []

    const readdir = deps.readdirSync ?? ((d: string) => fs.readdirSync(d))
    const readFile = deps.readFileSync ?? ((p: string, enc: "utf8") => fs.readFileSync(p, enc))

    let entries: string[]
    try {
        entries = readdir(dir)
    } catch {
        return []
    }

    const baseLower = baseName.toLowerCase()
    const matches: { file: string; langTag: string; shortLang: string }[] = []

    for (const file of entries) {
        if (!file.toLowerCase().endsWith(".vtt")) continue
        const stem = file.slice(0, -4)
        const stemLower = stem.toLowerCase()

        if (stemLower === baseLower) {
            matches.push({ file, langTag: "en", shortLang: "en" })
            continue
        }

        if (stemLower.startsWith(baseLower + ".")) {
            const suffix = stem.slice(baseName.length + 1).trim()
            if (!suffix) continue
            // yt-dlp writes e.g. "en", "en-US", "en-orig", "es"
            const shortLang = suffix.split(/[-_.]/)[0].toLowerCase() || "und"
            matches.push({ file, langTag: suffix, shortLang })
        }
    }

    // Prefer English tracks first, then exact <base>.vtt / shortest tag
    matches.sort((a, b) => {
        const aEn = a.shortLang === "en" ? 0 : 1
        const bEn = b.shortLang === "en" ? 0 : 1
        if (aEn !== bEn) return aEn - bEn
        return a.langTag.length - b.langTag.length || a.langTag.localeCompare(b.langTag)
    })

    const tracks: Subtitle[] = []
    const seenLangs = new Set<string>()
    for (const match of matches) {
        const langKey = match.langTag.toLowerCase()
        if (seenLangs.has(langKey)) continue
        try {
            const vtt = readFile(path.join(dir, match.file), "utf8")
            if (!vtt || !vtt.trim()) continue
            seenLangs.add(langKey)
            tracks.push({
                lang: match.langTag,
                name: match.shortLang === "en" ? (match.langTag === "en" ? "English" : `English (${match.langTag})`) : match.langTag,
                vtt,
                embedded: false
            })
        } catch {
            // ignore unreadable subtitle file
        }
    }

    return tracks
}

export type YtDlpProgressStage = "starting" | "downloading" | "subtitles" | "merging" | "processing"

export type YtDlpProgress = {
    stage: YtDlpProgressStage
    /** 0-100 when known, otherwise null (indeterminate) */
    percent: number | null
    speed: string
    eta: string
    status: string
    indeterminate: boolean
}

function cleanField(value: string | undefined): string {
    const text = (value || "").trim()
    if (!text || /^n\/?a$/i.test(text) || text === "Unknown" || text === "--:--") return ""
    return text
}

function formatPercent(percent: number): string {
    const rounded = Math.round(percent * 10) / 10
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

function downloadStatus(percent: number | null, speed: string, eta: string): string {
    const parts: string[] = []
    if (percent !== null) parts.push(formatPercent(percent) + "%")
    if (speed) parts.push(speed)
    if (eta) parts.push("ETA " + eta)
    return parts.length ? parts.join(" • ") : "Downloading YouTube video..."
}

function parsePercent(raw: string): number | null {
    const match = raw.match(/([0-9]+(?:\.[0-9]+)?)\s*%/)
    if (!match) return null
    const value = Number(match[1])
    if (!Number.isFinite(value)) return null
    return Math.max(0, Math.min(100, value))
}

/**
 * Parse one yt-dlp output line into a progress update.
 * Understands the SSPROG template, the default "[download]  42.3% of ..." line,
 * and subtitle / merge / post-process stage lines. Returns null for unrelated lines.
 */
export function parseYtDlpProgressLine(line: string): YtDlpProgress | null {
    const text = String(line || "").replace(/\r/g, "").trim()
    if (!text) return null

    if (text.startsWith("SSPROG|")) {
        const parts = text.split("|")
        const percent = parsePercent(parts[1] || "")
        const speed = cleanField(parts[2])
        const eta = cleanField(parts[3])
        return {
            stage: "downloading",
            percent,
            speed,
            eta,
            status: downloadStatus(percent, speed, eta),
            indeterminate: percent === null
        }
    }

    const lower = text.toLowerCase()

    if (lower.includes("[merger]") || lower.includes("merging formats")) {
        return { stage: "merging", percent: null, speed: "", eta: "", status: "Merging audio & video...", indeterminate: true }
    }

    if (
        lower.includes("subtitle") ||
        lower.includes("[SubtitlesConvertor]".toLowerCase()) ||
        /destination:.*\.(vtt|srt)\b/.test(lower)
    ) {
        return { stage: "subtitles", percent: null, speed: "", eta: "", status: "Downloading subtitles...", indeterminate: true }
    }

    if (lower.startsWith("[download]")) {
        const percent = parsePercent(text)
        if (percent === null) {
            if (lower.includes("destination:")) {
                return { stage: "downloading", percent: null, speed: "", eta: "", status: "Downloading YouTube video...", indeterminate: true }
            }
            return null
        }
        const speedMatch = text.match(/\bat\s+(\S+)/i)
        const etaMatch = text.match(/\bETA\s+(\S+)/i)
        const speed = cleanField(speedMatch?.[1])
        const eta = cleanField(etaMatch?.[1])
        return {
            stage: "downloading",
            percent,
            speed,
            eta,
            status: downloadStatus(percent, speed, eta),
            indeterminate: false
        }
    }

    if (lower.includes("[videoconvertor]") || lower.includes("[fixup") || lower.includes("post-process")) {
        return { stage: "processing", percent: null, speed: "", eta: "", status: "Finishing video...", indeterminate: true }
    }

    return null
}

type ActiveDownload = {
    child: ChildProcess
    destDir: string
    stem: string
    canceled: boolean
}

const activeDownloads = new Map<string, ActiveDownload>()

function killProcessTree(child: ChildProcess) {
    if (!child.pid) {
        try { child.kill() } catch {}
        return
    }
    if (process.platform === "win32") {
        try {
            spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" })
            return
        } catch {}
    }
    try { child.kill("SIGTERM") } catch {}
}

function cleanupPartialFiles(destDir: string, stem: string) {
    let entries: string[] = []
    try {
        entries = fs.readdirSync(destDir)
    } catch {
        return
    }
    const prefix = stem.toLowerCase()
    for (const name of entries) {
        const lower = name.toLowerCase()
        if (!lower.startsWith(prefix)) continue
        const partial = lower.endsWith(".part") || lower.endsWith(".ytdl") || lower.endsWith(".temp") || /\.f\d+\./.test(lower) || lower.endsWith(".mp4") || lower.endsWith(".vtt") || lower.endsWith(".srt")
        if (!partial) continue
        try {
            fs.unlinkSync(path.join(destDir, name))
        } catch {}
    }
}

/** Cancel a running YouTube download. Returns true if a matching download was running. */
export function cancelYouTubeDownload(downloadId: string): boolean {
    const active = activeDownloads.get(downloadId)
    if (!active) return false
    active.canceled = true
    killProcessTree(active.child)
    return true
}

function splitLines(chunk: string, carry: { text: string }, onLine: (line: string) => void) {
    carry.text += chunk
    const parts = carry.text.split(/\r?\n|\r/)
    carry.text = parts.pop() || ""
    for (const part of parts) onLine(part)
}

/**
 * Download a YouTube video (and English VTT subtitles if available) into destDir using yt-dlp.
 * Progress lines are reported through onProgress. downloadId lets the renderer cancel the process.
 */
export async function downloadYouTubeVideo(
    url: string,
    destDir: string,
    options: { videoId?: string; title?: string; userDataPath?: string; downloadId?: string; onProgress?: (progress: YtDlpProgress) => void } = {}
): Promise<YouTubeDownloadResult> {
    const ytDlp = resolveYtDlpBinary({ userDataPath: options.userDataPath })
    if (!ytDlp) {
        return {
            ok: false,
            error: "yt-dlp was not found on this computer. Install yt-dlp (e.g. 'winget install yt-dlp.yt-dlp') or choose 'Stream from YouTube' instead."
        }
    }

    try {
        fs.mkdirSync(destDir, { recursive: true })
    } catch (err: any) {
        return { ok: false, error: "Could not access destination folder: " + (err?.message || String(err)) }
    }

    const stem = resolveUniqueOutputStem(destDir, sanitizeVideoFilename(options.title || "", options.videoId || "video"))
    const outputTemplate = path.join(destDir, stem + ".%(ext)s")
    const ffmpegLocation = resolveFfmpegLocation({ userDataPath: options.userDataPath })
    const args = buildYtDlpArgs(url, outputTemplate, { ffmpegLocation })
    const downloadId = options.downloadId || ""

    options.onProgress?.({ stage: "starting", percent: null, speed: "", eta: "", status: "Starting download...", indeterminate: true })

    return new Promise((resolve) => {
        let child: ChildProcess
        try {
            child = spawn(ytDlp, args, { windowsHide: true })
        } catch (err: any) {
            return resolve({ ok: false, error: "Could not start yt-dlp: " + (err?.message || String(err)) })
        }

        const active: ActiveDownload = { child, destDir, stem, canceled: false }
        if (downloadId) activeDownloads.set(downloadId, active)

        let stdout = ""
        let stderr = ""
        const outCarry = { text: "" }
        const errCarry = { text: "" }

        const handleLine = (line: string) => {
            const progress = parseYtDlpProgressLine(line)
            if (progress) options.onProgress?.(progress)
        }

        child.stdout?.on("data", (buf: Buffer) => {
            const text = buf.toString("utf8")
            stdout += text
            splitLines(text, outCarry, handleLine)
        })
        child.stderr?.on("data", (buf: Buffer) => {
            const text = buf.toString("utf8")
            stderr += text
            splitLines(text, errCarry, handleLine)
        })

        const finish = (code: number | null, spawnError?: Error) => {
            if (downloadId) activeDownloads.delete(downloadId)
            if (outCarry.text) handleLine(outCarry.text)
            if (errCarry.text) handleLine(errCarry.text)

            if (active.canceled) {
                cleanupPartialFiles(destDir, stem)
                return resolve({ ok: false, canceled: true, error: "Download canceled" })
            }

            if (spawnError || (code !== 0 && code !== null)) {
                const detail = (stderr || spawnError?.message || "Unknown yt-dlp error").trim().split(/\r?\n/).slice(-3).join(" ")
                cleanupPartialFiles(destDir, stem)
                return resolve({ ok: false, error: "YouTube download failed: " + detail })
            }

            const lines = stdout
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter((l) => l && !l.startsWith("SSPROG|"))
            let finalPath = lines[lines.length - 1] || ""
            if (!finalPath || !fs.existsSync(finalPath)) {
                const expectedMp4 = path.join(destDir, stem + ".mp4")
                if (fs.existsSync(expectedMp4)) finalPath = expectedMp4
            }

            if (!finalPath || !fs.existsSync(finalPath)) {
                return resolve({ ok: false, error: "Download finished, but the saved video file could not be found." })
            }

            options.onProgress?.({ stage: "processing", percent: 100, speed: "", eta: "", status: "Download complete", indeterminate: false })
            const subtitles = discoverSiblingSubtitles(finalPath).map((t) => t.lang)
            return resolve({ ok: true, filePath: finalPath, subtitles })
        }

        let settled = false
        child.on("error", (err) => {
            if (settled) return
            settled = true
            finish(null, err)
        })
        child.on("close", (code) => {
            if (settled) return
            settled = true
            finish(code)
        })
    })
}
