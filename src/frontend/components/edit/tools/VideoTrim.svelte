<script lang="ts">
    import type { Item } from "../../../../types/Show"
    import { onDestroy } from "svelte"
    import { activeEdit, activeShow, editorVideoScrub } from "../../../stores"
    import { getYouTubeData, getVimeoData } from "../../drawer/player/playerHelper"
    import { getLayoutRef } from "../../helpers/show"
    import { history } from "../../helpers/history"
    import { getExtension, getMediaType } from "../../helpers/media"
    import { VideoPlayer } from "../../media/video/videoPlayer"
    import { clampTrim, formatTime, parseTimeInput } from "./videoTrim"

    export let item: Item | null = null
    export let allSlideItems: Item[] = []

    $: isVideoItem = !!item && item.type === "media" && !!item.src && (!!item.player || getMediaType(getExtension(item.src)) === "video")

    let duration = 0
    let durationKey = ""
    $: if (isVideoItem && item?.src && item.src !== durationKey) loadDuration(item)
    async function loadDuration(current: Item) {
        const key = current.src || ""
        durationKey = key
        duration = 0
        let value = 0
        try {
            if (current.player) {
                const data = current.player.type === "vimeo" ? await getVimeoData(current.player.id) : await getYouTubeData(current.player.id)
                value = data?.duration || 0
            } else {
                value = await VideoPlayer.getDuration(key)
            }
        } catch {
            value = 0
        }
        if (durationKey === key) duration = value || 0
    }

    $: fromTime = item?.fromTime ?? 0
    $: toTime = item?.toTime || duration || 0
    $: max = duration || Math.max(toTime, fromTime, 1)
    $: inPct = Math.max(0, Math.min(100, (fromTime / max) * 100))
    $: outPct = Math.max(0, Math.min(100, ((toTime || max) / max) * 100))

    let inText = ""
    let outText = ""
    let editing: "" | "in" | "out" = ""
    $: if (editing !== "in") inText = formatTime(fromTime)
    $: if (editing !== "out") outText = formatTime(toTime)

    // show the frame at the point being set in the slide editor preview
    function scrubTo(time: number) {
        if (!item?.src) return
        let t = Math.max(0, time)
        // the very end of a video often shows a blank frame
        if (duration && t >= duration - 0.05) t = Math.max(0, duration - 0.1)
        editorVideoScrub.set({ src: item.src, time: t })
    }
    $: if (item?.src && $editorVideoScrub && $editorVideoScrub.src !== item.src) editorVideoScrub.set(null)
    onDestroy(() => editorVideoScrub.set(null))

    function selectedIndexes(): number[] {
        const selected = [...($activeEdit.items || [])]
        if (selected.length) return selected
        return allSlideItems.map((_, i) => i)
    }

    function save(from: number, to: number, changed: "in" | "out" | "both") {
        if ($activeEdit.id) return // overlays/templates are not used for video slides
        const slideId = getLayoutRef()[$activeEdit.slide!]?.id
        if (!slideId || !$activeShow) return
        const points = clampTrim(from, to, duration, changed === "in" ? "in" : "out")
        const indexes = selectedIndexes().filter((i) => {
            const it = allSlideItems[i]
            return it?.type === "media" && !!it.src && (!!it.player || getMediaType(getExtension(it.src)) === "video")
        })
        if (!indexes.length) return
        // a full-length out point is stored as unset so the video simply ends normally
        const storedTo = duration && points.toTime >= duration - 0.05 ? undefined : points.toTime
        const location = { page: "edit" as const, show: $activeShow!, slide: slideId, items: indexes }
        // only record the point that changed, so one drag is one undo step and the slide updates once per move
        if (changed !== "out") history({ id: "setItems", newData: { style: { key: "fromTime", values: [points.fromTime || undefined] } }, location: { ...location, override: "trim_in_" + slideId + "_" + indexes.join(",") } })
        if (changed !== "in") history({ id: "setItems", newData: { style: { key: "toTime", values: [storedTo] } }, location: { ...location, override: "trim_out_" + slideId + "_" + indexes.join(",") } })
    }

    // ----- slider handles -----
    let track: HTMLElement | undefined
    let dragging: "" | "in" | "out" = ""
    function timeFromPointer(e: PointerEvent) {
        if (!track) return 0
        const rect = track.getBoundingClientRect()
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)))
        return Math.round(ratio * max * 10) / 10
    }
    function startDrag(which: "in" | "out", e: PointerEvent) {
        dragging = which
        ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
        e.preventDefault()
    }
    function moveDrag(e: PointerEvent) {
        if (!dragging) return
        const t = timeFromPointer(e)
        if (dragging === "in") {
            const v = Math.min(t, (toTime || max) - 0.1)
            save(v, toTime, "in")
            scrubTo(v)
        } else {
            const v = Math.max(t, fromTime + 0.1)
            save(fromTime, v, "out")
            scrubTo(v)
        }
    }
    function endDrag(e?: PointerEvent) {
        dragging = ""
        const target = e?.currentTarget as HTMLElement | undefined
        try {
            if (e && target?.hasPointerCapture?.(e.pointerId)) target.releasePointerCapture(e.pointerId)
        } catch {}
    }
    function lostCapture() {
        dragging = ""
    }
    function trackPointerDown(e: PointerEvent) {
        // clicking the track moves the nearest handle
        const t = timeFromPointer(e)
        const which = Math.abs(t - fromTime) <= Math.abs(t - (toTime || max)) ? "in" : "out"
        dragging = which
        moveDrag(e)
    }

    // ----- scroll wheel -----
    function wheel(which: "in" | "out", e: WheelEvent) {
        e.preventDefault()
        const step = e.shiftKey ? 5 : e.ctrlKey || e.metaKey ? 0.1 : 1
        const delta = e.deltaY < 0 ? step : -step
        if (which === "in") {
            save(fromTime + delta, toTime, "in")
            scrubTo(Math.max(0, fromTime + delta))
        } else {
            save(fromTime, (toTime || max) + delta, "out")
            scrubTo(Math.max(fromTime + 0.1, (toTime || max) + delta))
        }
    }

    // ----- typed times -----
    function commitText(which: "in" | "out") {
        const parsed = parseTimeInput(which === "in" ? inText : outText)
        editing = ""
        if (parsed === null) return
        if (which === "in") {
            save(parsed, toTime, "in")
            scrubTo(parsed)
        } else {
            save(fromTime, parsed, "out")
            scrubTo(parsed)
        }
    }
    function keyText(which: "in" | "out", e: KeyboardEvent) {
        if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur()
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault()
            const step = e.shiftKey ? 5 : 1
            const delta = e.key === "ArrowUp" ? step : -step
            if (which === "in") {
                save(fromTime + delta, toTime, "in")
                scrubTo(Math.max(0, fromTime + delta))
            } else {
                save(fromTime, (toTime || max) + delta, "out")
                scrubTo(Math.max(fromTime + 0.1, (toTime || max) + delta))
            }
        }
    }
    function resetTrim() {
        save(0, duration || 0, "both")
    }
</script>

{#if isVideoItem}
    <div class="trim">
        <div class="title">
            <span>In / out points</span>
            <span class="length">{formatTime(Math.max(0, (toTime || max) - fromTime))} of {duration ? formatTime(duration) : "?"}</span>
        </div>

        <div class="track" bind:this={track} on:pointerdown={trackPointerDown} on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:lostpointercapture={lostCapture} on:wheel={(e) => wheel(Math.abs(e.offsetX / (track?.clientWidth || 1)) * 100 < (inPct + outPct) / 2 ? "in" : "out", e)} role="group" aria-label="In and out points">
            <div class="range" style="left: {inPct}%; width: {Math.max(0, outPct - inPct)}%;"></div>
            <div class="handle in" style="left: {inPct}%;" on:pointerdown|stopPropagation={(e) => startDrag("in", e)} on:wheel|stopPropagation={(e) => wheel("in", e)} title="In point: drag, or scroll to adjust" role="slider" aria-valuenow={fromTime} tabindex="-1"></div>
            <div class="handle out" style="left: {outPct}%;" on:pointerdown|stopPropagation={(e) => startDrag("out", e)} on:wheel|stopPropagation={(e) => wheel("out", e)} title="Out point: drag, or scroll to adjust" role="slider" aria-valuenow={toTime} tabindex="-1"></div>
        </div>

        <div class="fields">
            <label on:wheel={(e) => wheel("in", e)}>
                <span>In</span>
                <input bind:value={inText} on:focus={() => (editing = "in")} on:blur={() => commitText("in")} on:keydown={(e) => keyText("in", e)} spellcheck="false" title="Type m:ss or seconds. Scroll to adjust (Shift: 5 s, Ctrl: 0.1 s)." />
            </label>
            <label on:wheel={(e) => wheel("out", e)}>
                <span>Out</span>
                <input bind:value={outText} on:focus={() => (editing = "out")} on:blur={() => commitText("out")} on:keydown={(e) => keyText("out", e)} spellcheck="false" title="Type m:ss or seconds. Scroll to adjust (Shift: 5 s, Ctrl: 0.1 s)." />
            </label>
            <button class="reset" on:click={resetTrim} title="Play the whole video">Reset</button>
        </div>
        <p class="hint">Drag the handles, scroll over a handle or field, or type a time (m:ss or seconds). The preview shows the frame at the point you are setting. Scroll step: 1 s, Shift 5 s, Ctrl 0.1 s.</p>
    </div>
{/if}

<style>
    .trim {
        padding: 10px;
        border-bottom: 1px solid var(--primary-lighter);
    }
    .title {
        display: flex;
        justify-content: space-between;
        font-size: 0.85em;
        opacity: 0.85;
        margin-bottom: 10px;
    }
    .track {
        position: relative;
        height: 26px;
        margin: 0 8px 10px;
        background: var(--primary-darkest);
        border-radius: 4px;
        cursor: pointer;
        touch-action: none;
    }
    .range {
        position: absolute;
        top: 0;
        bottom: 0;
        background: var(--secondary);
        opacity: 0.45;
    }
    .handle {
        position: absolute;
        top: -3px;
        width: 12px;
        height: 32px;
        margin-left: -6px;
        border-radius: 3px;
        cursor: ew-resize;
    }
    .handle.in {
        background: #4caf50;
    }
    .handle.out {
        background: #e05555;
    }
    .fields {
        display: flex;
        gap: 8px;
        align-items: center;
    }
    label {
        display: flex;
        align-items: center;
        gap: 4px;
        flex: 1;
        min-width: 0;
    }
    input {
        width: 100%;
        min-width: 0;
        background: var(--primary-darkest);
        color: inherit;
        border: 1px solid var(--primary-lighter);
        border-radius: 3px;
        padding: 4px 6px;
    }
    .reset {
        background: var(--primary-darker);
        color: inherit;
        border: none;
        border-radius: 3px;
        padding: 5px 8px;
        cursor: pointer;
    }
    .hint {
        margin: 8px 0 0;
        font-size: 0.75em;
        opacity: 0.6;
    }
</style>
