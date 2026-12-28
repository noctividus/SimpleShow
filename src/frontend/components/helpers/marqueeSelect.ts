// Geometry helpers for the slide drag-select (marquee / rubber-band) box.
// All coordinates are in the same space (relative to the slides grid).

export type Point = { x: number; y: number }
export type Rect = { left: number; top: number; right: number; bottom: number }
export type Box = { left: number; top: number; width: number; height: number }

// Shared flag so slide hover-selection (SelectElem mouseenter) doesn't fight the marquee while it is active.
export const marqueeState = { active: false }

// True when a mousedown target is inside a slide item in the slides grid.
// Slide items are the ".main" wrappers that are direct children of ".grid" (Slide.svelte / SkeletonSlide.svelte).
// The slides view is also wrapped in an outer <div class="main">, so a plain closest(".main") matches
// every element in the slides area (including empty grid space) and must not be used for this check.
export function isSlideItemTarget(target: { closest?: (selector: string) => unknown } | null | undefined): boolean {
    if (!target || typeof target.closest !== "function") return false
    return !!target.closest(".grid > .main")
}

export const MARQUEE_THRESHOLD = 4

// Build a rectangle from the drag start and current pointer, regardless of drag direction.
export function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
    return {
        left: Math.min(x1, x2),
        top: Math.min(y1, y2),
        right: Math.max(x1, x2),
        bottom: Math.max(y1, y2)
    }
}

export function rectToBox(rect: Rect): Box {
    return {
        left: rect.left,
        top: rect.top,
        width: Math.max(0, rect.right - rect.left),
        height: Math.max(0, rect.bottom - rect.top)
    }
}

// True when the two rectangles overlap with a positive area (touching edges alone doesn't count).
export function rectsIntersect(a: Rect, b: Rect): boolean {
    if (a.right <= a.left || a.bottom <= a.top) return false
    if (b.right <= b.left || b.bottom <= b.top) return false
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

// Convert a viewport (client) rectangle into coordinates relative to a container's border box.
// getBoundingClientRect already accounts for scrolling, so this stays correct when the container is scrolled.
export function toContainerRect(rect: { left: number; top: number; right: number; bottom: number }, container: { left: number; top: number }): Rect {
    return {
        left: rect.left - container.left,
        top: rect.top - container.top,
        right: rect.right - container.left,
        bottom: rect.bottom - container.top
    }
}

export function toContainerPoint(clientX: number, clientY: number, container: { left: number; top: number }): Point {
    return { x: clientX - container.left, y: clientY - container.top }
}

export function movedEnough(start: Point, current: Point, threshold = MARQUEE_THRESHOLD): boolean {
    return Math.hypot(current.x - start.x, current.y - start.y) >= threshold
}

// Indexes of items whose rectangles intersect the marquee.
export function intersectingIndexes(marquee: Rect, items: { index: number; rect: Rect }[]): number[] {
    return items.filter((item) => rectsIntersect(marquee, item.rect)).map((item) => item.index)
}

// CSS width for a slide card in a flex-wrap grid that uses --slide-gap between items.
// Falls back to 0px when rendered outside the main slides grid.
export function slideGridItemWidth(columns: number): string {
    const cols = Math.max(1, Math.floor(Number(columns) || 1))
    if (cols === 1) return "100%"
    return "calc((100% - " + (cols - 1) + " * var(--slide-gap, 0px)) / " + cols + ")"
}
