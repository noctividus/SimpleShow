import type { ProjectShowRef } from "../../../types/Projects"
import type { Slide } from "../../../types/Show"

export type AddMediaSlidesRequest = {
    paths?: unknown
    images?: unknown
    files?: unknown
    showId?: string
    showName?: string
    createShow?: boolean | string
    name?: string
    projectId?: string
    projectName?: string
    section?: string
    group?: string
    insertIndex?: number | string
    index?: number
    failed?: FailedMedia[]
    items?: unknown
    fromTime?: unknown
    toTime?: unknown
    title?: string
    folder?: string
    folderName?: string
    createFolder?: boolean | string
    save?: boolean | string
}

export type FailedMedia = { path: string; error: string }

export const isTrue = (value: unknown) => value === true || value === "true" || value === 1 || value === "1"

const sameName = (a: unknown, b: unknown) => typeof a === "string" && typeof b === "string" && a.trim().toLowerCase() === b.trim().toLowerCase()

/** Collect the requested media entries (paths / images / files), keeping the given order. */
export function collectMediaInputs(data: AddMediaSlidesRequest): string[] {
    const raw = data.paths ?? data.images ?? data.files
    const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/\r?\n/) : []
    return list
        .map((entry: any) => (typeof entry === "string" ? entry : typeof entry?.path === "string" ? entry.path : ""))
        .map((entry: string) => entry.trim().replace(/^"(.*)"$/, "$1"))
        .filter(Boolean)
}

export function extensionOf(name: string): string {
    const base = name.replace(/\\/g, "/").split("/").pop() || ""
    const dot = base.lastIndexOf(".")
    return dot > 0 ? base.slice(dot + 1).toLowerCase() : ""
}

/** Turn a file:// URL into a local path; other values are returned unchanged. */
export function fileUrlToPath(value: string): string {
    if (!/^file:\/\//i.test(value)) return value
    try {
        const url = new URL(value)
        let p = decodeURIComponent(url.pathname)
        if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1)
        if (url.hostname) p = `//${url.hostname}${p}`
        return /^\/\//.test(p) ? p.replace(/\//g, "\\") : p
    } catch {
        return value
    }
}

/**
 * Find where a labeled slide group/section ends in the displayed slide order.
 * A section starts at the slide carrying the label and continues through following slides with no label (group null).
 * Returns the index just after the section's last slide, or null if no slide has that label.
 */
export function findSlideSectionEnd(slides: Pick<Slide, "group" | "globalGroup">[], label: string, globalGroupName: (id: string) => string = () => ""): number | null {
    const start = slides.findIndex((slide) => sameName(slide.group, label) || (!!slide.globalGroup && (sameName(slide.globalGroup, label) || sameName(globalGroupName(slide.globalGroup), label))))
    if (start < 0) return null

    let end = start + 1
    while (end < slides.length && slides[end].group === null) end++
    return end
}

/**
 * Find where a project section ends: the index of the next section item, or the end of the project.
 * Returns null if the project has no section with that name.
 */
export function findProjectSectionEnd(items: Pick<ProjectShowRef, "type" | "name">[], section: string): number | null {
    const start = items.findIndex((item) => item?.type === "section" && sameName(item.name, section))
    if (start < 0) return null

    let end = start + 1
    while (end < items.length && items[end]?.type !== "section") end++
    return end
}

/** Read an explicit insertion index. insertIndex is 0-based; index arrives already converted to 0-based by the API dispatcher. */
export function readInsertIndex(data: AddMediaSlidesRequest): number | undefined {
    const raw = data.insertIndex ?? data.index
    if (raw === undefined || raw === null || (raw as any) === "") return undefined
    const n = Number(raw)
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : undefined
}
