import crypto from "crypto"
import fs from "fs"
import path from "path"
import { convertHeicFile, isHeicPath } from "./heicConvert"

export const DOWNLOAD_SUBFOLDER = "API Downloads"
export const CONVERTED_SUBFOLDER = "Converted"
export const MAX_DOWNLOAD_BYTES = 500 * 1024 * 1024
const DOWNLOAD_TIMEOUT_MS = 120000

const CONTENT_TYPE_EXTENSIONS: { [type: string]: string } = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/bmp": "bmp",
    "image/svg+xml": "svg",
    "image/webp": "webp",
    "image/tiff": "tiff",
    "image/avif": "avif",
    "image/heic": "heic",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/ogg": "ogv",
    "video/quicktime": "mov",
    "video/x-msvideo": "avi",
    "video/x-matroska": "mkv"
}

export type FailedMedia = { path: string; error: string }
type FetchResponseLike = {
    ok: boolean
    status: number
    headers: { get(name: string): string | null }
    body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel?(): Promise<any> } } | null
    arrayBuffer?(): Promise<ArrayBuffer>
}
type FetchLike = (url: string, init?: any) => Promise<FetchResponseLike>

function localPathOf(value: string): string {
    const unquoted = value.replace(/^"(.*)"$/, "$1")
    if (!/^file:\/\//i.test(unquoted)) return unquoted
    try {
        const url = new URL(unquoted)
        let p = decodeURIComponent(url.pathname)
        if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1)
        if (url.hostname) return `//${url.hostname}${p}`
        return p
    } catch {
        return unquoted
    }
}

function isExistingFile(filePath: string): boolean {
    try {
        return fs.statSync(filePath).isFile()
    } catch {
        return false
    }
}

export const isHttpUrl = (value: string) => /^https?:\/\//i.test(value.trim())

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/

/**
 * True for YouTube / Vimeo video page URLs, which add_media_slides turns into online video slides
 * instead of downloading the web page.
 */
export function isOnlineVideoUrl(value: string): boolean {
    const text = (value || "").trim()
    if (!text) return false
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : "https://" + text.replace(/^\/\//, "")
    if (!/^https?:\/\//i.test(withScheme)) return false

    let url: URL
    try {
        url = new URL(withScheme)
    } catch {
        return false
    }

    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "")
    const segments = url.pathname.split("/").filter(Boolean)

    if (host === "youtu.be") return YOUTUBE_ID.test(segments[0] || "")

    if (host === "youtube.com" || host === "youtube-nocookie.com") {
        const v = url.searchParams.get("v")
        if (v) return YOUTUBE_ID.test(v)
        const routeIndex = segments.findIndex((segment) => ["shorts", "embed", "live", "v"].includes(segment))
        return routeIndex >= 0 && YOUTUBE_ID.test(segments[routeIndex + 1] || "")
    }

    if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
        const queryVideoId = url.searchParams.get("video")
        if (queryVideoId && /^\d+$/.test(queryVideoId)) return true
        return segments.some((segment) => /^\d+$/.test(segment))
    }

    return false
}

/** Google Drive share/view links are rewritten to a direct-download link. */
export function normalizeDownloadUrl(value: string): string {
    const drive = value.match(/^https?:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?(?:[^#]*&)?id=|uc\?(?:[^#]*&)?id=)([\w-]+)/i)
    if (drive) return `https://drive.google.com/uc?export=download&id=${drive[1]}`
    return value
}

/** Make a file name that is safe on Windows, macOS and Linux. */
export function cleanFileName(name: string): string {
    let clean = ""
    for (const ch of name) clean += ch.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(ch) ? "_" : ch
    clean = clean.replace(/^[.\s]+/, "").replace(/[.\s]+$/, "")
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(clean)) clean = "_" + clean
    return clean.slice(0, 150) || "image"
}

function extensionOf(name: string): string {
    const base = name.replace(/\\/g, "/").split("/").pop() || ""
    const dot = base.lastIndexOf(".")
    return dot > 0 ? base.slice(dot + 1).toLowerCase() : ""
}

export function fileNameFromUrl(value: string, contentDisposition?: string | null): string {
    const cd = contentDisposition || ""
    const star = cd.match(/filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i)
    const plain = cd.match(/filename\s*=\s*"?([^";]+)"?/i)
    let name = ""
    if (star) {
        try {
            name = decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""))
        } catch {
            name = star[1].trim()
        }
    } else if (plain) name = plain[1].trim()

    if (!name) {
        try {
            const url = new URL(value)
            name = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || "")
            if (!/\.[a-z0-9]{2,5}$/i.test(name)) name = ""
        } catch {
            name = ""
        }
    }
    return cleanFileName(name)
}

/**
 * Atomically place tempPath at a unique non-colliding path in folder using hard-link
 * (which fails with EEXIST if another concurrent download already claimed the name),
 * then remove tempPath.
 */
async function commitTempFileUniquely(tempPath: string, folder: string, fileName: string): Promise<string> {
    const ext = path.extname(fileName)
    const stem = fileName.slice(0, fileName.length - ext.length)

    for (let n = 1; n < 10000; n++) {
        const candidate = path.join(folder, n === 1 ? fileName : `${stem} (${n})${ext}`)
        try {
            await fs.promises.link(tempPath, candidate)
            await fs.promises.unlink(tempPath).catch(() => {})
            return candidate
        } catch (err: any) {
            if (err?.code === "EEXIST") continue
            // Fallback for filesystems that do not support hard links
            if (err?.code === "EPERM" || err?.code === "ENOTSUP" || err?.code === "EXDEV") {
                try {
                    const fh = await fs.promises.open(candidate, "wx")
                    try {
                        const data = await fs.promises.readFile(tempPath)
                        await fh.writeFile(data)
                    } finally {
                        await fh.close()
                    }
                    await fs.promises.unlink(tempPath).catch(() => {})
                    return candidate
                } catch (openErr: any) {
                    if (openErr?.code === "EEXIST") continue
                    throw openErr
                }
            }
            throw err
        }
    }

    const fallback = path.join(folder, `${stem}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`)
    await fs.promises.rename(tempPath, fallback)
    return fallback
}

async function streamResponseToFile(response: FetchResponseLike, tempPath: string, maxBytes: number, controller: AbortController): Promise<number> {
    const fh = await fs.promises.open(tempPath, "w")
    let totalBytes = 0
    try {
        if (response.body && typeof response.body.getReader === "function") {
            const reader = response.body.getReader()
            try {
                while (true) {
                    const { done, value } = await reader.read()
                    if (done) break
                    if (!value || !value.byteLength) continue
                    totalBytes += value.byteLength
                    if (totalBytes > maxBytes) {
                        controller.abort()
                        await reader.cancel?.().catch(() => {})
                        throw new Error("File is too large")
                    }
                    await fh.write(value)
                }
            } finally {
                // reader is finished or canceled
            }
        } else if (typeof response.arrayBuffer === "function") {
            const bytes = Buffer.from(await response.arrayBuffer())
            totalBytes = bytes.length
            if (totalBytes > maxBytes) throw new Error("File is too large")
            if (totalBytes > 0) await fh.write(bytes)
        } else {
            throw new Error("Response body is unreadable")
        }
    } finally {
        await fh.close()
    }
    return totalBytes
}

/** Download one http(s) URL into folder and return the saved local path. */
export async function downloadMediaUrl(url: string, folder: string, fetchFn: FetchLike = fetch as any, maxBytes = MAX_DOWNLOAD_BYTES): Promise<string> {
    const target = normalizeDownloadUrl(url)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS)
    let tempPath = ""
    try {
        const response = await fetchFn(target, { signal: controller.signal, redirect: "follow" })
        if (!response.ok) throw new Error(`Download failed (HTTP ${response.status})`)

        const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()
        if (contentType === "text/html") throw new Error("Download returned a web page instead of a media file (the link may require sign-in)")

        const length = Number(response.headers.get("content-length")) || 0
        if (length > maxBytes) throw new Error("File is too large")

        let fileName = fileNameFromUrl(url, response.headers.get("content-disposition"))
        if (!extensionOf(fileName) && CONTENT_TYPE_EXTENSIONS[contentType]) fileName = `${fileName}.${CONTENT_TYPE_EXTENSIONS[contentType]}`

        await fs.promises.mkdir(folder, { recursive: true })
        tempPath = path.join(folder, `.simpleshow-api-${crypto.randomBytes(8).toString("hex")}.tmp`)

        const totalBytes = await streamResponseToFile(response, tempPath, maxBytes, controller)
        if (!totalBytes) throw new Error("Downloaded file is empty")

        const dest = await commitTempFileUniquely(tempPath, folder, cleanFileName(fileName))
        tempPath = ""
        return dest
    } finally {
        clearTimeout(timer)
        if (tempPath) await fs.promises.unlink(tempPath).catch(() => {})
    }
}

const SOURCE_KEYS = ["path", "url", "src", "file"]

/** Read the media source of a string entry or a structured entry ({ path | url | src | file, ... }). */
function sourceOf(entry: any): { value: string; key: string } {
    if (typeof entry === "string") return { value: entry.trim(), key: "" }
    if (!entry || typeof entry !== "object") return { value: "", key: "" }
    const key = SOURCE_KEYS.find((k) => typeof entry[k] === "string" && entry[k].trim()) || "path"
    return { value: typeof entry[key] === "string" ? entry[key].trim() : "", key }
}

/** Put a resolved local path back into an entry, keeping structured entries (and their fromTime / toTime / title) structured. */
function withSource(entry: any, key: string, value: string): any {
    if (typeof entry === "string" || !entry || typeof entry !== "object") return value
    return { ...entry, [key || "path"]: value }
}

/**
 * Replace http(s) URLs in an add_media_slides request with downloaded local paths.
 * YouTube / Vimeo URLs are passed through untouched so the renderer can create online video slides.
 * Structured entries keep their extra fields (fromTime, toTime, title).
 * Entries that cannot be downloaded are removed and reported in failed.
 */
export async function resolveMediaSlideSources(data: any, folder: string, fetchFn?: FetchLike): Promise<any> {
    const key = ["paths", "images", "files", "items"].find((k) => data?.[k] !== undefined) || "paths"
    const raw = data?.[key]
    const list: any[] = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/\r?\n/) : []

    const resolved: any[] = []
    const failed: FailedMedia[] = Array.isArray(data?.failed) ? [...data.failed] : []
    for (const entry of list) {
        const { value, key: sourceKey } = sourceOf(entry)
        if (!value) continue

        if (isOnlineVideoUrl(value)) {
            resolved.push(entry)
            continue
        }

        if (!isHttpUrl(value)) {
            const local = localPathOf(value)
            if (!isExistingFile(local)) {
                failed.push({ path: value, error: "File not found" })
                continue
            }
            resolved.push(withSource(entry, sourceKey, value))
            continue
        }
        try {
            resolved.push(withSource(entry, sourceKey, await downloadMediaUrl(value, folder, fetchFn)))
        } catch (err: any) {
            failed.push({ path: value, error: err?.name === "AbortError" ? "Download timed out" : String(err?.message || err) })
        }
    }

    // HEIC images cannot be displayed by Chromium: convert them to JPEG and point the slide at the JPEG.
    const converted: any[] = []
    for (const entry of resolved) {
        const { value, key: sourceKey } = sourceOf(entry)
        const local = value ? localPathOf(value) : ""
        if (!local || !isHeicPath(local)) {
            converted.push(entry)
            continue
        }
        const result = await convertHeicFile(local, { fallbackDir: path.join(path.dirname(folder), CONVERTED_SUBFOLDER) })
        converted.push(result.converted ? withSource(entry, sourceKey, result.path) : entry)
    }

    return { ...data, [key]: converted, failed }
}
