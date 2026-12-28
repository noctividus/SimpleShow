<script lang="ts">
    import type { Output } from "../../../../types/Output"
    import type { LayoutRef } from "../../../../types/Show"
    import { activeFocus, activeShow, dictionary, focusMode, outLocked, outputDisplay, outputs, playingAudio, playingMetronome, presentationData, showsCache } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import Icon from "../../helpers/Icon.svelte"
    import { isOutCleared, toggleOutputs } from "../../helpers/output"
    import { openSettings } from "../../../utils/settingsModal"
    import { clearAll } from "../clear"

    export let currentOutput: Output
    export let ref: LayoutRef[] | { temp: boolean; items: any; id: string }[] | undefined
    export let linesIndex: null | number = null
    export let maxLines: null | number = null

    // Show name & slide position
    $: slide = currentOutput?.out?.slide
    $: activeShowName = $activeShow?.id ? $showsCache[$activeShow.id]?.name || "" : ""
    $: showName = slide?.name || $showsCache[slide?.id || ""]?.name || activeShowName || "—"
    $: length = ref?.length || 0
    $: currentIndex = slide?.type === "ppt" ? $presentationData.stat?.position : (slide?.page || slide?.index || 0) + 1
    $: totalLength = slide?.type === "ppt" ? $presentationData.stat?.slides : slide?.pages || length

    function openShow() {
        if (!slide || !slide.id || slide.id === "temp") return
        const slideId = slide.id
        const slideLayout = slide.layout
        const slideType = slide.type || "show"

        if (slideLayout && $showsCache[slideId]) {
            showsCache.update((a) => {
                if (!a[slideId].settings) a[slideId].settings = { activeLayout: "", template: null }
                a[slideId].settings.activeLayout = slideLayout
                return a
            })
        }

        if ($focusMode) activeFocus.set({ id: slideId, type: slideType })
        else activeShow.set({ id: slideId, type: slideType })
    }

    // Activate / Deactivate Output logic (same behavior as ActivateOutputButton)
    $: physicalOutputWindows = Object.values($outputs).filter((a) => a.enabled && !a.invisible)

    let confirm = false
    let cancelConfirmTimeout: ReturnType<typeof setTimeout> | null = null
    let disableClick = false
    function toggleOutput(e: MouseEvent) {
        if (disableClick) return
        if (cancelConfirmTimeout) clearTimeout(cancelConfirmTimeout)

        if (!$outputDisplay && !physicalOutputWindows.length) {
            openSettings("display_settings")
            return
        }

        const forceKey = e.ctrlKey || e.metaKey
        if (!$outputDisplay || confirm) {
            if (confirm) {
                disableClick = true
                setTimeout(() => (disableClick = false), 800)
            }

            confirm = false
            toggleOutputs(null, { force: forceKey })
            return
        }

        if (forceKey) return

        confirm = true
        cancelConfirmTimeout = setTimeout(() => {
            confirm = false
        }, 1800)
    }

    $: noPhysicalOutputWindows = !$outputDisplay && !physicalOutputWindows.length

    // Clear All state
    $: audioClearedWithoutMics = !Object.values($playingAudio).filter((a) => !a.isMic).length && !$playingMetronome
    $: allCleared = isOutCleared(null, $outputs) && audioClearedWithoutMics

    function handleClearAll() {
        if ($outLocked || allCleared) return
        clearAll()
    }
</script>

<div class="controlBar">
    <div class="leftInfo">
        <button class="showName" class:clickable={!!slide && slide.id !== "temp"} title={showName} on:click={openShow}>
            {showName}
        </button>
        {#if slide && totalLength}
            <span class="slideBadge">
                {currentIndex}/{totalLength}{#if linesIndex !== null && maxLines !== null} ({linesIndex + 1}/{maxLines}){/if}
            </span>
        {/if}
    </div>

    <div class="rightActions">
        <button
            id="output_window_button"
            class="barBtn activateBtn context #output"
            class:live={$outputDisplay && !confirm}
            class:confirming={$outputDisplay && confirm}
            class:noPhysical={noPhysicalOutputWindows}
            disabled={disableClick}
            title={noPhysicalOutputWindows
                ? translateText("No 'physical' outputs available!")
                : translateText(`menu.${$outputDisplay ? (confirm ? "again_confirm" : "_title_display_stop") : "_title_display"} [Ctrl+O]`, $dictionary)}
            on:click={toggleOutput}
        >
            {#if $outputDisplay}
                <Icon id={confirm ? "close" : "cancelDisplay"} size={0.95} white />
                <span>{confirm ? "Confirm Stop" : "Deactivate Output"}</span>
            {:else}
                <Icon id="play" size={0.9} />
                <span>Activate Output</span>
            {/if}
        </button>

        <button
            class="barBtn clearBtn"
            disabled={$outLocked || allCleared}
            title={translateText("clear.all") + " [Esc]"}
            on:click={handleClearAll}
        >
            <Icon id="close" size={0.9} white />
            <span>Clear All</span>
        </button>
    </div>
</div>

<style>
    .controlBar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;

        margin: 5px;
        padding: 7px 10px;
        border-radius: 10px;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
    }

    .leftInfo {
        display: flex;
        align-items: center;
        gap: 7px;
        flex: 1;
        min-width: 0;
    }

    .showName {
        appearance: none;
        border: none;
        background: transparent;
        padding: 0;
        margin: 0;

        color: var(--text);
        font-family: inherit;
        font-size: 0.92em;
        font-weight: 700;
        text-align: left;

        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
        cursor: default;
    }
    .showName.clickable {
        cursor: pointer;
    }
    .showName.clickable:hover {
        text-decoration: underline;
    }

    .slideBadge {
        flex-shrink: 0;
        padding: 2px 7px;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: rgba(255, 255, 255, 0.78);
        font-size: 0.76em;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
    }

    .rightActions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
    }

    .barBtn {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;

        height: 30px;
        padding: 0 10px;
        border-radius: 7px;
        border: 1px solid transparent;

        font-family: inherit;
        font-size: 0.8em;
        font-weight: 700;
        white-space: nowrap;
        cursor: pointer;
        transition: filter 0.12s ease, opacity 0.12s ease, background-color 0.12s ease;
    }
    .barBtn:hover:not(:disabled) {
        filter: brightness(1.08);
    }
    .barBtn:disabled {
        opacity: 0.42;
        cursor: default;
    }

    /* Copper Cue accent when inactive */
    .activateBtn {
        background-color: #e07a38;
        border-color: rgba(255, 190, 140, 0.35);
        color: #161210;
    }
    .activateBtn :global(svg) {
        fill: #161210;
    }
    .activateBtn.noPhysical {
        opacity: 0.6;
    }

    /* Clear active state when output is live */
    .activateBtn.live {
        background-color: #237a50;
        border-color: rgba(95, 215, 155, 0.4);
        color: #ffffff;
    }
    .activateBtn.live :global(svg) {
        fill: #ffffff;
    }

    .activateBtn.confirming {
        background-color: #b42634;
        border-color: rgba(255, 130, 140, 0.5);
        color: #ffffff;
    }
    .activateBtn.confirming :global(svg) {
        fill: #ffffff;
    }

    /* Muted crimson Clear All button */
    .clearBtn {
        background-color: #5c1820;
        border-color: rgba(220, 80, 95, 0.38);
        color: #f5d4d8;
    }
    .clearBtn:hover:not(:disabled) {
        background-color: #741f2a;
    }
</style>
