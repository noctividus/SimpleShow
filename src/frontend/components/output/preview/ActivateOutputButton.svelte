<script lang="ts">
    import { slide } from "svelte/transition"
    import { dictionary, outputDisplay, outputs } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import { openSettings } from "../../../utils/settingsModal"
    import Icon from "../../helpers/Icon.svelte"
    import { toggleOutputs } from "../../helpers/output"
    import T from "../../helpers/T.svelte"
    import Button from "../../inputs/Button.svelte"

    $: physicalOutputWindows = Object.values($outputs).filter((a) => a.enabled && !a.invisible)

    let confirm = false
    let disableClick = false
    let cancelConfirmTimeout: NodeJS.Timeout | null = null
    function toggleOutput(e: any) {
        if (cancelConfirmTimeout) clearTimeout(cancelConfirmTimeout)

        const forceKey = e.ctrlKey || e.metaKey

        if (!$outputDisplay || confirm) {
            if (confirm) {
                // prevent displaying just after close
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

    function openOutputSettings() {
        openSettings("display_settings")
    }

    $: noPhysicalOutputWindows = (!$outputDisplay && !physicalOutputWindows.length) || disableClick
</script>

<div class="activateOutput">
    <Button id="output_window_button" title={translateText(`menu.${$outputDisplay ? (confirm ? "again_confirm" : "_title_display_stop") : "_title_display"} [Ctrl+O]`, $dictionary)} on:click={toggleOutput} class="context #output display {$outputDisplay ? 'on' : 'off'}" red={$outputDisplay} disabled={noPhysicalOutputWindows}>
        {#if $outputDisplay}
            {#if confirm}
                <Icon id="close" size={1.3} white />
            {:else}
                <Icon id="cancelDisplay" size={1.3} white />
            {/if}
        {:else}
            <Icon id="outputs" size={1.3} white />
        {/if}

        <span class="label">
            {#if $outputDisplay}
                Deactivate Output
            {:else}
                Activate Output
            {/if}
        </span>

        {#if $outputDisplay && confirm}
            <div class="click_again" transition:slide>
                <T id="menu.again_confirm" />
            </div>
        {/if}
    </Button>
    {#if !$outputDisplay && !physicalOutputWindows.length}
        <div data-title={translateText("No 'physical' outputs available!")} class="noOutputs" role="none" on:click={openOutputSettings} />
    {/if}
</div>

<style>
    .activateOutput {
        position: relative;
        display: flex;
        margin: 2px 5px 4px;
    }

    .activateOutput :global(button.display) {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 6px;
        width: 100%;
        min-height: 36px;
        border-radius: 8px;
        border: 1px solid var(--primary-lighter);
        background-color: var(--primary);
        font-weight: 600;
    }
    .activateOutput :global(button.display:hover:not(:disabled)) {
        border-color: var(--secondary);
    }
    .activateOutput :global(button.display.off) {
        border-bottom: 2px solid var(--secondary);
    }
    .activateOutput :global(button.display.on) {
        border-color: var(--secondary);
    }

    .label {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .noOutputs {
        position: absolute;
        top: 0;
        inset-inline-start: 0;
        height: 100%;
        width: 100%;
    }

    .click_again {
        position: absolute;
        bottom: 0;
        inset-inline-end: 0;
        transform: translateY(100%);
        z-index: 5;

        font-size: 1em;
        padding: 4px 10px;
        font-weight: normal;
        background-color: var(--primary-darker);
        color: var(--text);

        border: 2px solid var(--secondary);
        border-top: none;
        border-inline-end: none;
    }
</style>
