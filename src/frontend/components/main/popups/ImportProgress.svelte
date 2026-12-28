<script lang="ts">
    import { cancelImportProgress, importProgress } from "../../../utils/importProgress"
    import { translateText } from "../../../utils/language"
    import MaterialButton from "../../inputs/MaterialButton.svelte"

    $: state = $importProgress
    $: determinate = !state.indeterminate && state.total > 0
    $: percent = determinate ? Math.max(0, Math.min(100, Math.round((state.current / state.total) * 100))) : 0
</script>

<div class="import-progress">
    <h3>{translateText("popup.importing")}</h3>

    <div class="bar" class:indeterminate={!determinate} role="progressbar">
        {#if determinate}
            <div class="fill" style="width: {percent}%;"></div>
        {:else}
            <div class="fill moving"></div>
        {/if}
    </div>

    <div class="status">
        <span class="detail" title={state.detail}>{state.detail || ""}</span>
        {#if determinate}
            <span class="count">{state.current} / {state.total} ({percent}%)</span>
        {/if}
    </div>

    <MaterialButton variant="outlined" class="cancel" disabled={state.canceling} on:click={cancelImportProgress}>
        {state.canceling ? "Canceling..." : translateText("popup.cancel")}
    </MaterialButton>
</div>

<style>
    .import-progress {
        min-width: 440px;
        max-width: 560px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        padding: 6px 4px;
    }

    h3 {
        margin: 0;
        font-size: 1.25em;
    }

    .bar {
        position: relative;
        width: 100%;
        height: 18px;
        border-radius: 9px;
        background: var(--primary-lighter);
        overflow: hidden;
    }

    .fill {
        height: 100%;
        border-radius: 9px;
        background: var(--secondary);
        transition: width 0.2s ease;
    }

    .fill.moving {
        position: absolute;
        width: 35%;
        animation: slide 1.2s ease-in-out infinite;
    }

    @keyframes slide {
        0% {
            left: -35%;
        }
        100% {
            left: 100%;
        }
    }

    .status {
        width: 100%;
        display: flex;
        justify-content: space-between;
        gap: 12px;
        font-size: 0.9em;
        opacity: 0.85;
        min-height: 1.2em;
    }

    .detail {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .count {
        white-space: nowrap;
    }

    .import-progress :global(.cancel) {
        min-width: 140px;
        font-size: 1.05em;
        padding: 8px 18px;
    }
</style>
