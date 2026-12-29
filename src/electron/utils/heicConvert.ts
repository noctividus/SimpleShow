// HEIC/HEIF support: Chromium (and therefore Electron) cannot decode HEIC, so HEIC images are converted to JPEG
// when they are added (drag-drop, file pickers, media browser, API add_media_slides, PowerPoint extraction)
// and lazily when an older show still points at a .heic file (display only; the show file is not rewritten).
//
// The JPEG is written next to the original (same base name, ".jpg"). If that name belongs to a different file,
// a unique suffix is added ("name (1).jpg"). A JPEG converted earlier from the same, unchanged HEIC is reused.
// If the source folder is not writable, the JPEG goes to <data root>/Media/Converted.

import crypto from "crypto"
import fs from "fs"
import path from "path"
import { Worker } from "worker_threads"
import { logInfo, logWarn } from "./appLogger"

export const HEIC_EXTENSIONS = ["heic"]
export const CONVERTED_SUBFOLDER = "Converted"
const INDEX_FILE = ".simpleshow-heic-index.json"
const JPEG_QUALITY = 92

export type HeicIndexEntry = {
    output: string
    size: number
    mtimeMs: number
    convertedAt: number
}
export type HeicIndex = { [sourceKey: string]: HeicIndexEntry }

export type HeicConversionResult = {
    /** Path to use: the converted JPEG, or the original path when nothing was converted. */
    path: string
    converted: boolean
    reused?: boolean
    fallback?: boolean
    error?: string
}

export function isHeicPath(filePath: unknown): boolean {
    if (typeof filePath !== "string" || !filePath) return false
    if (/^(?:https?|data|blob):/i.test(filePath)) return false
    const clean = filePath.split(/[?#]/)[0]
    const ext = path.extname(clean).slice(1).toLowerCase()
    return HEIC_EXTENSIONS.includes(ext)
}

function sourceKey(filePath: string): string {
    const resolved = path.resolve(filePath)
    return process.platform === "win32" ? resolved.toLowerCase() : resolved
}

function samePath(a: string, b: string): boolean {
    return sourceKey(a) === sourceKey(b)
}

// ---------- index of converted files ----------

export function readHeicIndex(fallbackDir: string): HeicIndex {
    try {
        const raw = fs.readFileSync(path.join(fallbackDir, INDEX_FILE), "utf8")
        const parsed = JSON.parse(raw)
        return parsed && typeof parsed === "object" ? parsed : {}
    } catch {
        return {}
    }
}

function writeHeicIndex(fallbackDir: string, index: HeicIndex) {
    try {
        fs.mkdirSync(fallbackDir, { recursive: true })
        const target = path.join(fallbackDir, INDEX_FILE)
        const tmp = target + "." + process.pid + ".tmp"
        fs.writeFileSync(tmp, JSON.stringify(index, null, 2))
        fs.renameSync(tmp, target)
    } catch (err: any) {
        logWarn("main", "Could not save the HEIC conversion index: " + String(err?.message || err))
    }
}

function isFile(p: string): boolean {
    try {
        return fs.statSync(p).isFile()
    } catch {
        return false
    }
}

/** True when the folder accepts new files (tested by creating and removing a probe file). */
export function isDirectoryWritable(dir: string): boolean {
    const probe = path.join(dir, ".simpleshow-write-test-" + process.pid + "-" + Date.now())
    try {
        fs.writeFileSync(probe, "")
        fs.unlinkSync(probe)
        return true
    } catch {
        return false
    }
}

function jpegNameFor(sourcePath: string): string {
    const base = path.basename(sourcePath)
    const ext = path.extname(base)
    return (ext ? base.slice(0, -ext.length) : base) + ".jpg"
}

/**
 * Pick where the converted JPEG goes.
 * - Reuse the JPEG converted earlier from this same, unchanged HEIC (from the index).
 * - Otherwise "<base>.jpg" next to the source, or "<base> (n).jpg" when that name is taken by another file.
 * - When the source folder is not writable, use the fallback folder (file names there carry a short hash of the
 *   source path when needed, so files with the same name from different folders do not clash).
 */
export function chooseHeicOutputPath(sourcePath: string, fallbackDir: string, index: HeicIndex, sourceStat: { size: number; mtimeMs: number }, dirWritable: (dir: string) => boolean = isDirectoryWritable): { output: string; reuse: boolean; fallback: boolean } {
    const key = sourceKey(sourcePath)
    const entry = index[key]
    if (entry?.output && entry.size === sourceStat.size && Math.round(entry.mtimeMs) === Math.round(sourceStat.mtimeMs) && isFile(entry.output)) {
        return { output: entry.output, reuse: true, fallback: !samePath(path.dirname(entry.output), path.dirname(sourcePath)) }
    }

    // Outputs recorded for other sources are never reused or overwritten.
    const ownedByOther = new Set(
        Object.entries(index)
            .filter(([k]) => k !== key)
            .map(([, e]) => sourceKey(e.output))
    )

    const sourceDir = path.dirname(sourcePath)
    const useFallback = !dirWritable(sourceDir)
    const dir = useFallback ? fallbackDir : sourceDir
    const jpegName = jpegNameFor(sourcePath)
    const ext = ".jpg"
    const base = jpegName.slice(0, -ext.length)

    const candidates: string[] = [path.join(dir, jpegName)]
    if (useFallback) {
        const hash = crypto.createHash("sha1").update(key).digest("hex").slice(0, 8)
        candidates.push(path.join(dir, base + " (" + hash + ")" + ext))
    }

    for (const candidate of candidates) {
        if (!fs.existsSync(candidate)) return { output: candidate, reuse: false, fallback: useFallback }
        // A stale conversion of this same source (HEIC changed since) may be overwritten.
        if (entry?.output && samePath(entry.output, candidate)) return { output: candidate, reuse: false, fallback: useFallback }
    }

    for (let counter = 1; counter < 10000; counter++) {
        const candidate = path.join(dir, base + " (" + counter + ")" + ext)
        if (!fs.existsSync(candidate)) return { output: candidate, reuse: false, fallback: useFallback }
        if (entry?.output && samePath(entry.output, candidate) && !ownedByOther.has(sourceKey(candidate))) return { output: candidate, reuse: false, fallback: useFallback }
    }

    return { output: path.join(dir, base + " (" + Date.now() + ")" + ext), reuse: false, fallback: useFallback }
}

// ---------- worker thread ----------

type Pending = { resolve: (jpeg: Buffer) => void; reject: (err: Error) => void }
let worker: Worker | null = null
let workerUnavailable = false
let nextJobId = 1
const pendingJobs = new Map<number, Pending>()

function failAllJobs(err: Error) {
    for (const job of pendingJobs.values()) job.reject(err)
    pendingJobs.clear()
}

/** Keep the worker referenced only while conversions are pending, so it never holds the process open when idle. */
function updateWorkerRef() {
    if (!worker) return
    if (pendingJobs.size) worker.ref()
    else worker.unref()
}

function getWorker(): Worker | null {
    if (worker) return worker
    if (workerUnavailable) return null
    try {
        const w = new Worker(path.join(__dirname, "heicConvertWorker.js"))
        w.on("message", (msg: { id: number; ok: boolean; jpeg?: Uint8Array; error?: string }) => {
            const job = pendingJobs.get(msg.id)
            if (!job) return
            pendingJobs.delete(msg.id)
            if (msg.ok && msg.jpeg) job.resolve(Buffer.from(msg.jpeg))
            else job.reject(new Error(msg.error || "HEIC conversion failed"))
        })
        w.on("error", (err) => {
            failAllJobs(err instanceof Error ? err : new Error(String(err)))
            worker = null
        })
        w.on("exit", () => {
            failAllJobs(new Error("HEIC conversion worker stopped"))
            worker = null
        })
        worker = w
        updateWorkerRef()
        return w
    } catch (err: any) {
        workerUnavailable = true
        logWarn("main", "Could not start the HEIC conversion worker, converting in the main process instead: " + String(err?.message || err))
        return null
    }
}

/** Produce JPEG bytes for a HEIC file, off the main thread when possible. */
export async function decodeHeicToJpeg(sourcePath: string): Promise<Buffer> {
    const w = getWorker()
    if (w) {
        const id = nextJobId++
        return await new Promise<Buffer>((resolve, reject) => {
            pendingJobs.set(id, {
                resolve: (jpeg) => {
                    resolve(jpeg)
                    updateWorkerRef()
                },
                reject: (err) => {
                    reject(err)
                    updateWorkerRef()
                }
            })
            updateWorkerRef()
            w.postMessage({ id, sourcePath, quality: JPEG_QUALITY })
        })
    }
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { convertHeicBufferToJpeg } = require("./heicConvertWorker")
    return await convertHeicBufferToJpeg(await fs.promises.readFile(sourcePath), JPEG_QUALITY)
}

// ---------- conversion ----------

export type HeicConverterOptions = {
    /** Folder used when the source folder is not writable (normally <data root>/Media/Converted). */
    fallbackDir: string
    decode?: (sourcePath: string) => Promise<Buffer>
    dirWritable?: (dir: string) => boolean
}

let queue: Promise<void> = Promise.resolve()
const inFlight = new Map<string, Promise<HeicConversionResult>>()
// Sources that failed, remembered with their size/mtime so a broken file is not retried on every render.
const failedSources = new Map<string, string>()

function statSignature(stat: { size: number; mtimeMs: number }): string {
    return stat.size + ":" + Math.round(stat.mtimeMs)
}

async function convertOne(sourcePath: string, options: HeicConverterOptions): Promise<HeicConversionResult> {
    let stat: fs.Stats
    try {
        stat = await fs.promises.stat(sourcePath)
        if (!stat.isFile()) return { path: sourcePath, converted: false, error: "Not a file" }
    } catch {
        return { path: sourcePath, converted: false, error: "File not found" }
    }

    const key = sourceKey(sourcePath)
    const index = readHeicIndex(options.fallbackDir)
    const choice = chooseHeicOutputPath(sourcePath, options.fallbackDir, index, stat, options.dirWritable)
    if (choice.reuse) return { path: choice.output, converted: true, reused: true, fallback: choice.fallback }

    const signature = statSignature(stat)
    if (failedSources.get(key) === signature) return { path: sourcePath, converted: false, error: "Conversion failed earlier" }

    try {
        const jpeg = await (options.decode || decodeHeicToJpeg)(sourcePath)
        if (!jpeg?.length) throw new Error("Decoder returned no data")

        let output = choice.output
        let fallback = choice.fallback
        try {
            fs.mkdirSync(path.dirname(output), { recursive: true })
            await writeFileAtomic(output, jpeg)
        } catch (writeErr) {
            if (fallback) throw writeErr
            // Source folder refused the write after all: use the fallback folder.
            const retryIndex = readHeicIndex(options.fallbackDir)
            const retry = chooseHeicOutputPath(sourcePath, options.fallbackDir, retryIndex, stat, () => false)
            output = retry.output
            fallback = true
            fs.mkdirSync(path.dirname(output), { recursive: true })
            await writeFileAtomic(output, jpeg)
        }

        const latest = readHeicIndex(options.fallbackDir)
        latest[key] = { output, size: stat.size, mtimeMs: stat.mtimeMs, convertedAt: Date.now() }
        writeHeicIndex(options.fallbackDir, latest)
        failedSources.delete(key)
        logInfo("main", "Converted HEIC to JPEG: " + sourcePath + " -> " + output + (fallback ? " (source folder not writable)" : ""))
        return { path: output, converted: true, reused: false, fallback }
    } catch (err: any) {
        const message = String(err?.message || err)
        failedSources.set(key, signature)
        logWarn("main", "Could not convert HEIC image, keeping the original file: " + sourcePath + " (" + message + ")")
        console.error("Could not convert HEIC image, keeping the original file:", sourcePath, message)
        return { path: sourcePath, converted: false, error: message }
    }
}

async function writeFileAtomic(target: string, data: Buffer) {
    const tmp = target + "." + process.pid + "." + Date.now() + ".tmp"
    await fs.promises.writeFile(tmp, data)
    try {
        await fs.promises.rename(tmp, target)
    } catch (err) {
        try {
            await fs.promises.unlink(tmp)
        } catch {
            // ignore
        }
        throw err
    }
}

/** Convert a HEIC file to JPEG (or return the existing conversion). Non-HEIC paths are returned unchanged. Never throws. */
export function convertHeicFile(sourcePath: string, options: HeicConverterOptions): Promise<HeicConversionResult> {
    if (!isHeicPath(sourcePath)) return Promise.resolve({ path: sourcePath, converted: false })
    const key = sourceKey(sourcePath)
    const running = inFlight.get(key)
    if (running) return running
    // Run conversions one after another so the index file is never written by two conversions at once.
    const job = queue.then(() => convertOne(sourcePath, options)).finally(() => inFlight.delete(key))
    queue = job.then(
        () => undefined,
        () => undefined
    )
    inFlight.set(key, job)
    return job
}

/** Replace every HEIC path in the list with its converted JPEG. Other paths are unchanged. Never throws. */
export async function resolveHeicPaths(paths: string[], options: HeicConverterOptions): Promise<string[]> {
    if (!Array.isArray(paths) || !paths.some((p) => isHeicPath(p))) return paths
    const out: string[] = []
    for (const p of paths) {
        if (!isHeicPath(p)) {
            out.push(p)
            continue
        }
        try {
            out.push((await convertHeicFile(p, options)).path)
        } catch {
            out.push(p)
        }
    }
    return out
}

/** Forget remembered failures (used by tests). */
export function resetHeicFailureCache() {
    failedSources.clear()
}
