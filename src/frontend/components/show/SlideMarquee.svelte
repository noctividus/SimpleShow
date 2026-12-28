<script lang="ts">
    import { onDestroy, onMount } from "svelte"
    import { selected } from "../../stores"
    import { clone } from "../helpers/array"
    import { isSlideItemTarget, marqueeState, movedEnough, normalizeRect, rectsIntersect, rectToBox, toContainerPoint, toContainerRect, type Box, type Point, type Rect } from "../helpers/marqueeSelect"

    export let showId: string
    export let disabled = false

    let anchor: HTMLElement | undefined
    let grid: HTMLElement | null = null
    let area: HTMLElement | null = null
    let scrollParent: HTMLElement | null = null

    let pending = false
    let active = false
    let additive = false
    let startClient: Point = { x: 0, y: 0 }
    let currentClient: Point = { x: 0, y: 0 }
    let baseSelection: any[] = []
    let box: Box | null = null
    let scrollFrame: number | null = null

    onMount(() => {
        grid = anchor?.parentElement || null
        area = grid?.closest(".droparea") || grid
        scrollParent = findScrollParent(grid)
        area?.addEventListener("mousedown", onMouseDown)
    })

    onDestroy(() => {
        area?.removeEventListener("mousedown", onMouseDown)
        detachWindowListeners()
        stopAutoScroll()
        marqueeState.active = false
    })

    function findScrollParent(el: HTMLElement | null): HTMLElement | null {
        let node = el?.parentElement || null
        while (node) {
            const style = getComputedStyle(node)
            if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node
            node = node.parentElement
        }
        // fall back to the nearest scrollable ancestor even if it doesn't overflow yet
        node = el?.parentElement || null
        while (node) {
            const style = getComputedStyle(node)
            if (/(auto|scroll)/.test(style.overflowY)) return node
            node = node.parentElement
        }
        return null
    }

    function onMouseDown(e: MouseEvent) {
        if (disabled || e.button !== 0 || !grid) return
        const target = e.target as HTMLElement | null
        if (!target) return
        // starting on a slide keeps normal click / Ctrl / Shift selection and drag-to-reorder.
        // Only a slide item (.grid > .main) counts: the whole slides view sits inside an outer
        // <div class="main"> in Slides.svelte, so closest(".main") would match every target here.
        if (isSlideItemTarget(target)) return
        // ignore the show header, buttons, inputs and menus
        if (target.closest(".header, button, input, textarea, select, a, .contextMenu, .popup, .dropdown, .newSlideCard, .newSlideDialog")) return
        // ignore clicks on a scrollbar
        if (target === scrollParent || target.classList.contains("droparea")) {
            const r = target.getBoundingClientRect()
            if (e.clientX - r.left >= target.clientLeft + target.clientWidth) return
            if (e.clientY - r.top >= target.clientTop + target.clientHeight) return
        }

        pending = true
        active = false
        marqueeState.active = true
        additive = e.ctrlKey || e.metaKey || e.shiftKey
        startClient = { x: e.clientX, y: e.clientY }
        currentClient = { ...startClient }
        baseSelection = additive && $selected.id === "slide" && Array.isArray($selected.data) ? clone($selected.data) : []

        window.addEventListener("mousemove", onMouseMove, true)
        window.addEventListener("mouseup", onMouseUp, true)
        window.addEventListener("keydown", onKeyDown, true)
        window.addEventListener("blur", onCancel)
        scrollParent?.addEventListener("scroll", onScroll)
        // avoid selecting text while dragging
        e.preventDefault()
    }

    function detachWindowListeners() {
        window.removeEventListener("mousemove", onMouseMove, true)
        window.removeEventListener("mouseup", onMouseUp, true)
        window.removeEventListener("keydown", onKeyDown, true)
        window.removeEventListener("blur", onCancel)
        scrollParent?.removeEventListener("scroll", onScroll)
    }

    function onMouseMove(e: MouseEvent) {
        if (!pending && !active) return
        // button released outside the window
        if (e.buttons !== 1) {
            finish()
            return
        }
        currentClient = { x: e.clientX, y: e.clientY }

        if (!active) {
            if (!movedEnough(startClient, currentClient)) return
            active = true
            marqueeState.active = true
        }
        e.preventDefault()
        update()
        startAutoScroll()
    }

    function onMouseUp(e: MouseEvent) {
        if (e.button !== 0) return
        finish()
    }

    function onKeyDown(e: KeyboardEvent) {
        if (e.key !== "Escape") return
        if (active || pending) {
            e.preventDefault()
            e.stopPropagation()
            cancel()
        }
    }

    function onCancel() {
        cancel()
    }

    function onScroll() {
        if (active) update()
    }

    // Recompute the box and selection from the stored client coordinates.
    // Client coordinates are mapped relative to the grid's current bounding rect,
    // so the box and hit-testing stay aligned even when the slides area is scrolled.
    function update() {
        if (!grid || !active) return
        const gridRect = grid.getBoundingClientRect()
        const start = toContainerPoint(startClient.x, startClient.y, gridRect)
        const current = toContainerPoint(currentClient.x, currentClient.y, gridRect)
        const marquee = normalizeRect(start.x, start.y, current.x, current.y)
        box = rectToBox(marquee)

        const hits: any[] = []
        grid.querySelectorAll<HTMLElement>(".selectElem#slide").forEach((elem) => {
            let data: any = null
            try {
                data = JSON.parse(elem.getAttribute("data-item") || "null")
            } catch {
                data = null
            }
            if (!data || (data.showId && data.showId !== showId)) return
            const slideRect: Rect = toContainerRect(elem.getBoundingClientRect(), gridRect)
            if (rectsIntersect(marquee, slideRect)) hits.push(data)
        })

        const merged = [...baseSelection]
        hits.forEach((hit) => {
            if (!merged.some((a) => a?.index === hit.index && a?.showId === hit.showId)) merged.push(hit)
        })
        merged.sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0))

        if (merged.length) selected.set({ id: "slide", data: merged })
        else selected.set({ id: null, data: [] })
    }

    function finish() {
        const wasActive = active
        reset()
        // a plain click on empty space keeps the existing deselect behavior
        if (!wasActive) return
    }

    function cancel() {
        const wasActive = active
        const restore = additive || baseSelection.length ? baseSelection : null
        reset()
        if (!wasActive) return
        if (restore && restore.length) selected.set({ id: "slide", data: restore })
        else selected.set({ id: null, data: [] })
    }

    function reset() {
        pending = false
        active = false
        box = null
        marqueeState.active = false
        detachWindowListeners()
        stopAutoScroll()
    }

    // gently scroll when the pointer is dragged near the top or bottom edge
    function startAutoScroll() {
        if (scrollFrame !== null || !active) return
        const step = () => {
            scrollFrame = null
            if (!active || !scrollParent) return
            const r = scrollParent.getBoundingClientRect()
            const edge = 30
            let dy = 0
            if (currentClient.y < r.top + edge) dy = -Math.ceil((r.top + edge - currentClient.y) / 3)
            else if (currentClient.y > r.bottom - edge) dy = Math.ceil((currentClient.y - (r.bottom - edge)) / 3)
            if (!dy) return
            const before = scrollParent.scrollTop
            scrollParent.scrollTop += dy
            if (scrollParent.scrollTop !== before) update()
            scrollFrame = requestAnimationFrame(step)
        }
        scrollFrame = requestAnimationFrame(step)
    }

    function stopAutoScroll() {
        if (scrollFrame !== null) cancelAnimationFrame(scrollFrame)
        scrollFrame = null
    }
</script>

<span class="marqueeAnchor" bind:this={anchor} />
{#if box}
    <div class="marqueeBox" style="left: {box.left}px; top: {box.top}px; width: {box.width}px; height: {box.height}px;" />
{/if}

<style>
    .marqueeAnchor {
        display: none;
    }

    .marqueeBox {
        position: absolute;
        pointer-events: none;
        z-index: 50;
        box-sizing: border-box;
        border: 2px solid var(--secondary, #f0008c);
        outline: 1px solid rgba(0, 0, 0, 0.6);
        outline-offset: 0;
        border-radius: 2px;
    }

    .marqueeBox::before {
        content: "";
        position: absolute;
        inset: 0;
        background-color: var(--secondary);
        opacity: 0.22;
    }
</style>
