import type { Folders } from "../../../types/Projects"
import type { TrimmedShows } from "../../../types/Show"

export interface ShowFolderTreeFolder {
    id: string
    type: "folder"
    name: string
    parent: string
    created?: number
    modified?: number
    index: number
    path: string
    readOnly?: boolean
    showCount: number
}

export interface ShowFolderTreeShow {
    id: string
    type: "show"
    name: string
    parent: string
    created: number
    modified: number
    used: number
    index: number
    path: string
    locked?: boolean
    private?: boolean
    category: null | string
    readOnly?: boolean
}

export type ShowTreeItem = ShowFolderTreeFolder | ShowFolderTreeShow

export interface BuildShowTreeOptions {
    sortType?: string
    searchQuery?: string
    profile?: { [key: string]: string }
}

function compareByName(a: { name?: string }, b: { name?: string }): number {
    return (a.name || "").localeCompare(b.name || "", undefined, { numeric: true, sensitivity: "base" })
}

function sortItems<T extends { name?: string; created?: number; modified?: number }>(items: T[], sortType: string): T[] {
    const copy = [...items]
    if (sortType === "created") {
        return copy.sort((a, b) => (b.created || 0) - (a.created || 0) || compareByName(a, b))
    }
    if (sortType === "modified") {
        return copy.sort((a, b) => (b.modified || 0) - (a.modified || 0) || compareByName(a, b))
    }
    if (sortType === "name_des") {
        return copy.sort((a, b) => compareByName(b, a))
    }
    return copy.sort(compareByName)
}

/**
 * Sorts the shows that share one folder (or root).
 * When any sibling has a manual "order" (set by drag-to-reorder), shows with a manual order come first,
 * ascending by order, and shows without one follow in the active sort order.
 */
export function sortShowsInFolder<T extends { name?: string; created?: number; modified?: number; order?: number }>(items: T[], sortType: string): T[] {
    const base = sortItems(items, sortType)
    if (!items.some((s) => typeof s.order === "number")) return base

    const manual = base.filter((s) => typeof s.order === "number").sort((a, b) => (a.order as number) - (b.order as number))
    const rest = base.filter((s) => typeof s.order !== "number")
    return [...manual, ...rest]
}

function resolveValidParent(parentId: string | undefined, activeFolderIds: Set<string>): string {
    if (!parentId || parentId === "/") return "/"
    return activeFolderIds.has(parentId) ? parentId : "/"
}

export type ShowDropPosition = "before" | "after" | "end"

export interface ShowPlacement {
    folder?: string
    order?: number
}

/**
 * Copies the sidebar placement (folder + manual order) onto a rebuilt trimmed show entry.
 * "primary" wins when it has the value, otherwise "fallback" is used, so rebuilding a shows-list
 * entry (loading, renaming, syncing from the cache) never drops a show out of its folder.
 */
export function preserveShowPlacement<T extends ShowPlacement>(target: T, primary?: ShowPlacement | null, fallback?: ShowPlacement | null): T {
    const folder = primary?.folder || fallback?.folder
    if (folder) target.folder = folder
    else delete target.folder

    const order = typeof primary?.order === "number" ? primary.order : fallback?.order
    if (typeof order === "number") target.order = order
    else delete target.order

    return target
}

/**
 * Computes the new { folder, order } for every show affected by dropping dragShowIds
 * into targetFolderId ("/" or undefined = root).
 * - position "before"/"after": insert right before/after targetShowId
 * - position "end" (or no valid target): append at the end of the target folder
 * Target siblings are re-indexed 0..n-1 in their currently displayed order, so ordering is deterministic.
 * Returns {} when nothing should change (e.g. dropping a show onto itself).
 */
export function reorderShowInFolder(shows: TrimmedShows, dragShowId: string | string[], targetFolderId: string | undefined, targetShowId: string | null | undefined, position: ShowDropPosition, sortType = "name", folders?: Folders): { [id: string]: { folder?: string; order: number } } {
    const dragIds = (Array.isArray(dragShowId) ? dragShowId : [dragShowId]).filter((id, i, arr) => typeof id === "string" && !!shows[id] && arr.indexOf(id) === i)
    if (!dragIds.length) return {}

    const activeFolderIds = folders ? new Set(Object.entries(folders).filter(([, f]) => f && !f.deleted).map(([id]) => id)) : null
    const parentOf = (folder: string | undefined) => (activeFolderIds ? resolveValidParent(folder, activeFolderIds) : !folder || folder === "/" ? "/" : folder)

    let targetFolder = !targetFolderId || targetFolderId === "/" ? "/" : targetFolderId
    if (activeFolderIds && targetFolder !== "/" && !activeFolderIds.has(targetFolder)) targetFolder = "/"

    if (targetShowId && dragIds.includes(targetShowId)) return {}

    const toEntry = (id: string) => {
        const show = shows[id]
        return {
            id,
            name: show.name || "",
            created: show.timestamps?.created || 0,
            modified: show.timestamps?.modified || show.timestamps?.created || 0,
            order: show.order
        }
    }

    const siblingIds = Object.keys(shows).filter((id) => shows[id] && parentOf(shows[id].folder) === targetFolder && !dragIds.includes(id))
    const ordered = sortShowsInFolder(siblingIds.map(toEntry), sortType).map((s) => s.id)

    // Keep dragged shows in the order they are displayed in, grouped by their current folder
    const draggedSorted = sortShowsInFolder(dragIds.map(toEntry), sortType).map((s) => s.id)
    const dragged = [...draggedSorted].sort((a, b) => {
        const pa = parentOf(shows[a].folder)
        const pb = parentOf(shows[b].folder)
        return pa === pb ? 0 : pa.localeCompare(pb)
    })
    // stable grouping: keep displayed order within the same source folder
    const grouped: string[] = []
    const seenSources = new Set<string>()
    for (const id of dragged) {
        const src = parentOf(shows[id].folder)
        if (seenSources.has(src)) continue
        seenSources.add(src)
        grouped.push(...dragged.filter((d) => parentOf(shows[d].folder) === src))
    }

    let insertAt = ordered.length
    if (position !== "end" && targetShowId) {
        const idx = ordered.indexOf(targetShowId)
        if (idx !== -1) insertAt = position === "after" ? idx + 1 : idx
    }

    const next = [...ordered]
    next.splice(insertAt, 0, ...grouped)

    const folderValue = targetFolder === "/" ? undefined : targetFolder
    const updates: { [id: string]: { folder?: string; order: number } } = {}
    next.forEach((id, index) => {
        updates[id] = { folder: folderValue, order: index }
    })
    return updates
}

/**
 * Checks whether dragging a folder or show into targetFolderId ("/" for root) is valid.
 * Prevents dropping a folder into itself or any of its own descendants.
 */
export function canDropIntoFolder(dragType: "folder" | "show", dragId: string, targetFolderId: string, folders: Folders): boolean {
    const target = targetFolderId || "/"
    if (target !== "/" && (!folders[target] || folders[target].deleted)) return false
    if (dragType === "show") return true
    if (dragId === target) return false

    // Walk up from target to root to make sure dragId is not an ancestor of target
    let current = target
    const visited = new Set<string>()
    while (current !== "/" && folders[current] && !visited.has(current)) {
        visited.add(current)
        if (current === dragId) return false
        current = folders[current].parent || "/"
    }
    return true
}

/**
 * Computes the new folder value for a show when a folder is deleted.
 * Moves shows in the deleted folder up to the deleted folder's parent (or root undefined).
 */
export function getShowParentAfterFolderDelete(showFolder: string | undefined, deletedFolderId: string, folders: Folders): string | undefined {
    if (!showFolder || showFolder !== deletedFolderId) return showFolder
    const parent = folders[deletedFolderId]?.parent
    if (!parent || parent === "/" || !folders[parent] || folders[parent].deleted) return undefined
    return parent
}

/**
 * Builds the flat depth-first tree of optional Folders + all Shows for the left sidebar.
 */
export function buildShowFolderTree(shows: TrimmedShows, folders: Folders, opts: BuildShowTreeOptions = {}): ShowTreeItem[] {
    const sortType = opts.sortType || "name"
    const query = (opts.searchQuery || "").trim().toLowerCase()
    const profile = opts.profile || {}

    const activeFolders = Object.entries(folders || {})
        .filter(([id, folder]) => folder && !folder.deleted && profile[id] !== "none")
        .map(([id, folder]) => ({
            id,
            type: "folder" as const,
            name: folder.name || "",
            parent: folder.parent || "/",
            created: folder.created || 0,
            modified: folder.modified || 0
        }))

    const activeFolderIds = new Set(activeFolders.map((f) => f.id))
    const normalizedFolders = activeFolders.map((f) => ({
        ...f,
        parent: resolveValidParent(f.parent, activeFolderIds)
    }))

    const allShows = Object.entries(shows || {})
        .filter(([, show]) => Boolean(show))
        .map(([id, show]) => ({
            id,
            type: "show" as const,
            name: show.name || "",
            parent: resolveValidParent(show.folder, activeFolderIds),
            created: show.timestamps?.created || 0,
            modified: show.timestamps?.modified || show.timestamps?.created || 0,
            used: show.timestamps?.used || 0,
            order: show.order,
            locked: show.locked,
            private: show.private,
            category: show.category ?? null
        }))

    const matchingShows = query ? allShows.filter((s) => s.name.toLowerCase().includes(query)) : allShows

    // Count shows per folder (including nested subfolders)
    const folderMap = new Map(normalizedFolders.map((f) => [f.id, f]))
    const showCounts = new Map<string, number>()
    for (const s of matchingShows) {
        let p = s.parent
        const visited = new Set<string>()
        while (p !== "/" && folderMap.has(p) && !visited.has(p)) {
            visited.add(p)
            showCounts.set(p, (showCounts.get(p) || 0) + 1)
            p = folderMap.get(p)!.parent
        }
    }

    // When searching, only include folders that match the query by name or contain matching shows
    const visibleFolders = query
        ? normalizedFolders.filter((f) => (showCounts.get(f.id) || 0) > 0 || f.name.toLowerCase().includes(query))
        : normalizedFolders

    // Also keep ancestors of name-matched folders when searching
    const visibleFolderIds = new Set(visibleFolders.map((f) => f.id))
    if (query) {
        for (const f of visibleFolders) {
            let p = f.parent
            const visited = new Set<string>()
            while (p !== "/" && folderMap.has(p) && !visited.has(p)) {
                visited.add(p)
                visibleFolderIds.add(p)
                p = folderMap.get(p)!.parent
            }
        }
    }

    const sortedFolders = sortItems(
        normalizedFolders.filter((f) => visibleFolderIds.has(f.id)),
        sortType === "modified" ? "name" : sortType
    )
    const sortedShows = sortItems(matchingShows, sortType)

    const result: ShowTreeItem[] = []
    const visitedFolders = new Set<string>()

    function walk(parentId: string, depth: number, currentPath: string) {
        const childFolders = sortedFolders.filter((f) => f.parent === parentId)
        for (const folder of childFolders) {
            if (visitedFolders.has(folder.id)) continue
            visitedFolders.add(folder.id)

            const rootParentId = currentPath.split("/")[0] || folder.id
            if (profile[rootParentId] === "none") continue

            result.push({
                ...folder,
                index: depth,
                path: currentPath,
                readOnly: profile[rootParentId] === "read",
                showCount: showCounts.get(folder.id) || 0
            })
            walk(folder.id, depth + 1, currentPath + folder.id + "/")
        }

        const childShows = sortShowsInFolder(
            sortedShows.filter((s) => s.parent === parentId),
            sortType
        )
        for (const show of childShows) {
            const rootParentId = currentPath.split("/")[0] || ""
            if (rootParentId && profile[rootParentId] === "none") continue

            result.push({
                ...show,
                index: depth,
                path: currentPath,
                readOnly: rootParentId ? profile[rootParentId] === "read" : false
            })
        }
    }

    walk("/", 0, "")

    // Safety net: if any folder had a broken cycle, attach its shows at root so no show is ever hidden
    const includedShowIds = new Set(result.filter((i) => i.type === "show").map((i) => i.id))
    for (const show of sortedShows) {
        if (!includedShowIds.has(show.id)) {
            result.push({
                ...show,
                parent: "/",
                index: 0,
                path: "",
                readOnly: false
            })
        }
    }

    return result
}
