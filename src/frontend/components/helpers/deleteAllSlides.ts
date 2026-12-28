import type { Show } from "../../../types/Show"

/** Number of slides stored in a show (the slide contents, shared by all layouts). */
export function countShowSlides(show: Pick<Show, "slides"> | null | undefined): number {
    return Object.keys(show?.slides || {}).length
}

/** True if the show has any slide contents or any layout still references slides. */
export function showHasSlides(show: Show | null | undefined): boolean {
    if (!show) return false
    if (countShowSlides(show) > 0) return true
    return Object.values(show.layouts || {}).some((layout) => (layout?.slides || []).length > 0)
}

/**
 * Returns a copy of the show with every slide removed: the slide contents are emptied and
 * every layout's slide list is cleared. The show itself (name, metadata, settings, layouts) is kept.
 */
export function clearAllSlidesFromShow<T extends Show>(show: T): T {
    const layouts: Show["layouts"] = {}
    Object.entries(show.layouts || {}).forEach(([layoutId, layout]) => {
        const cleared: any = { ...layout, slides: [] }
        // legacy per-layout child slide data
        if (cleared.children) delete cleared.children
        layouts[layoutId] = cleared
    })

    return { ...show, slides: {}, layouts }
}

function isShowItem(item: any) {
    return !!item?.id && (!item.type || item.type === "show")
}

function contextClass(contextElem: { id?: string; className?: string } | null): string {
    return contextElem?.className ? String(contextElem.className) : ""
}

/** True when the right-click happened on a slide or in the slides area of the open show. */
export function isSlidesAreaContext(contextElem: { id?: string; className?: string } | null): boolean {
    const cls = contextClass(contextElem)
    return cls.includes("#slide") || cls.includes("#shows")
}

/** True when the right-click happened on a show row in the left sidebar. */
export function isSidebarShowContext(contextElem: HTMLElement | null): boolean {
    return contextClass(contextElem).includes("#sidebar_show_button")
}

/**
 * Show ids targeted by "Delete all slides".
 * Sidebar show rows use the show_drawer selection (or the clicked row id).
 * A slide or the empty slides area targets the currently open show.
 */
export function getProjectShowIds(sel: { id?: string | null; data?: any[] } | null, contextElem: { id?: string; className?: string; closest?: (selector: string) => { id?: string } | null } | null, activeShowId = ""): string[] {
    if (isSlidesAreaContext(contextElem)) return activeShowId ? [activeShowId] : []

    let ids: string[] = []
    if (sel?.id === "show" || sel?.id === "show_drawer") ids = (sel.data || []).filter(isShowItem).map((item: any) => item.id)

    if (!ids.length && contextElem) {
        const holder = contextElem.closest("[id^='show_']") 
        const prefixed = holder?.id?.slice("show_".length) || ""
        if (prefixed) ids = [prefixed]
        else if (isSidebarShowContext(contextElem) && contextElem.id) ids = [contextElem.id]
    }

    if (!ids.length && activeShowId && (sel?.id === "slide" || sel?.id === "group" || !sel?.id)) ids = [activeShowId]

    return [...new Set(ids)]
}
