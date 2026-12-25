import fs from "fs"
import path from "path"

export const DOWNLOAD_SUBFOLDER = "API Downloads"
const MAX_DOWNLOAD_BYTES = 500 * 1024 * 1024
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
type FetchLike = (url: string, init?: any) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; arrayBuffer(): Promise<ArrayBuffer> }>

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

export const isHttpUrl = (value: string) => /^https?:\/\//i.test(value.trim())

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

function uniquePath(folder: string, fileName: string): string {
    const ext = path.extname(fileName)
    const stem = fileName.slice(0, fileName.length - ext.length)
    let candidate = path.join(folder, fileName)
    for (let n = 2; fs.existsSync(candidate); n++) candidate = path.join(folder, `${stem} (${n})${ext}`)
    return candidate
}

/** Download one http(s) URL into folder and return the saved local path. */
export async function downloadMediaUrl(url: string, folder: string, fetchFn: FetchLike = fetch as any): Promise<string> {
    const target = normalizeDownloadUrl(url)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS)
    try {
        const response = await fetchFn(target, { signal: controller.signal, redirect: "follow" })
        if (!response.ok) throw new Error(`Download failed (HTTP ${response.status})`)

        const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()
        if (contentType === "text/html") throw new Error("Download returned a web page instead of a media file (the link may require sign-in)")

        const length = Number(response.headers.get("content-length")) || 0
        if (length > MAX_DOWNLOAD_BYTES) throw new Error("File is too large")

        const bytes = Buffer.from(await response.arrayBuffer())
        if (!bytes.length) throw new Error("Downloaded file is empty")
        if (bytes.length > MAX_DOWNLOAD_BYTES) throw new Error("File is too large")

        let fileName = fileNameFromUrl(url, response.headers.get("content-disposition"))
        if (!extensionOf(fileName) && CONTENT_TYPE_EXTENSIONS[contentType]) fileName = `${fileName}.${CONTENT_TYPE_EXTENSIONS[contentType]}`

        await fs.promises.mkdir(folder, { recursive: true })
        const dest = uniquePath(folder, cleanFileName(fileName))
        await fs.promises.writeFile(dest, bytes)
        return dest
    } finally {
        clearTimeout(timer)
    }
}

/**
 * Replace http(s) URLs in an add_media_slides request with downloaded local paths.
 * Entries that cannot be downloaded are removed and reported in failed.
 */
export async function resolveMediaSlideSources(data: any, folder: string, fetchFn?: FetchLike): Promise<any> {
    const key = ["paths", "images", "files"].find((k) => data?.[k] !== undefined) || "paths"
    const raw = data?.[key]
    const list: any[] = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/\r?\n/) : []

    const resolved: any[] = []
    const failed: FailedMedia[] = Array.isArray(data?.failed) ? [...data.failed] : []
    for (const entry of list) {
        const value = typeof entry === "string" ? entry.trim() : typeof entry?.path === "string" ? entry.path.trim() : ""
        if (!value) continue
        if (!isHttpUrl(value)) {
            const local = localPathOf(value)
            if (!fs.existsSync(local) || !fs.statSync(local).isFile()) {
                failed.push({ path: value, error: "File not found" })
                continue
            }
            resolved.push(value)
            continue
        }
        try {
            resolved.push(await downloadMediaUrl(value, folder, fetchFn))
        } catch (err: any) {
            failed.push({ path: value, error: err?.name === "AbortError" ? "Download timed out" : String(err?.message || err) })
        }
    }

    return { ...data, [key]: resolved, failed }
}
