import { writable } from "svelte/store"
import { Main } from "../../../types/IPC/Main"
import { requestMain } from "../../IPC/main"

// HEIC images cannot be decoded by Chromium. When a HEIC is added, the main process converts it to JPEG and the
// slide points at the JPEG. Older shows that still point at a .heic file are converted lazily here: the rendered
// image uses the converted JPEG, while the saved show keeps its original path.

const CONVERT_TIMEOUT_MS = 120000

export function isHeicPath(filePath: unknown): boolean {
    if (typeof filePath !== "string" || !filePath) return false
    if (/^(?:https?|data|blob):/i.test(filePath)) return false
    return /\.heic$/i.test(filePath.split(/[?#]/)[0])
}

/** Ask the main process to convert HEIC paths to JPEG. Returns the paths to use (originals when conversion fails). */
export async function convertHeicPaths(paths: string[]): Promise<string[]> {
    if (!Array.isArray(paths) || !paths.some((p) => isHeicPath(p))) return paths
    try {
        const result = await requestMain(Main.CONVERT_HEIC_MEDIA, { paths }, undefined, CONVERT_TIMEOUT_MS)
        if (result?.paths?.length === paths.length) return result.paths
    } catch (err) {
        console.error("Could not convert HEIC media:", err)
    }
    return paths
}

export async function convertHeicPath(filePath: string): Promise<string> {
    if (!isHeicPath(filePath)) return filePath
    return (await convertHeicPaths([filePath]))[0] || filePath
}

/** Convert HEIC paths stored on dragged/dropped entries ({ path } or { id }). */
export async function convertHeicEntries<T extends { path?: string; id?: string }>(entries: T[]): Promise<T[]> {
    if (!Array.isArray(entries) || !entries.some((e) => isHeicPath(e?.path) || isHeicPath(e?.id))) return entries
    const out: T[] = []
    for (const entry of entries) {
        if (!entry || typeof entry !== "object") {
            out.push(entry)
            continue
        }
        if (isHeicPath(entry.path)) out.push({ ...entry, path: await convertHeicPath(entry.path!) })
        else if (isHeicPath(entry.id)) out.push({ ...entry, id: await convertHeicPath(entry.id!) })
        else out.push(entry)
    }
    return out
}

// ---------- lazy display of HEIC paths in existing shows ----------

/** Original HEIC path -> converted JPEG path (only successful conversions). */
export const heicDisplayPaths = writable<Record<string, string>>({})

const requested = new Set<string>()

/** Start converting a HEIC path for display, once per path. */
export function requestHeicDisplay(filePath: string) {
    if (!isHeicPath(filePath) || requested.has(filePath)) return
    requested.add(filePath)
    convertHeicPath(filePath)
        .then((converted) => {
            if (converted && converted !== filePath) {
                heicDisplayPaths.update((map) => ({ ...map, [filePath]: converted }))
            } else {
                // allow a retry later (for example after the file is restored)
                setTimeout(() => requested.delete(filePath), 30000)
            }
        })
        .catch(() => requested.delete(filePath))
}

/** The path to render: the converted JPEG when one is known for this HEIC path, otherwise the path itself. */
export function heicDisplayPath(filePath: string, map: Record<string, string>): string {
    if (!filePath || !map) return filePath
    return map[filePath] || filePath
}
