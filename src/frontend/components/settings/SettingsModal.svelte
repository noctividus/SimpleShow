<script lang="ts">
    import { fade, scale } from "svelte/transition"
    import { isOptimizedMode, os, settingsOpen, settingsTab } from "../../stores"
    import { MENU_BAR_HEIGHT } from "../../utils/common"
    import { closeSettings, normalizeSettingsTab } from "../../utils/settingsModal"
    import Icon from "../helpers/Icon.svelte"
    import T from "../helpers/T.svelte"
    import MaterialButton from "../inputs/MaterialButton.svelte"
    import Settings from "./Settings.svelte"
    import SettingsTabs from "./SettingsTabs.svelte"
    import SettingsTools from "./SettingsTools.svelte"

    $: isWindows = $os.platform === "win32"

    // Guard against any legacy/invalid tab id
    $: if ($settingsOpen) {
        const normalized = normalizeSettingsTab($settingsTab)
        if (normalized !== $settingsTab) settingsTab.set(normalized)
    }

    function onBackdropMouseDown(e: MouseEvent) {
        if (e.target === e.currentTarget) closeSettings()
    }
</script>

{#if $settingsOpen}
    <div
        class="backdrop"
        class:isOptimized={$isOptimizedMode}
        style="top: {isWindows ? MENU_BAR_HEIGHT : 0}px;"
        role="none"
        transition:fade={{ duration: $isOptimizedMode ? 0 : 100 }}
        on:mousedown={onBackdropMouseDown}
    >
        <div
            class="dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            transition:scale={{ duration: $isOptimizedMode ? 0 : 120, start: 0.96 }}
        >
            <div class="modal-header">
                <div class="modal-title">
                    <Icon id="settings" size={1.15} right white />
                    <span><T id="menu.settings" /></span>
                </div>
                <MaterialButton class="modal-close" icon="close" iconSize={1.2} title="actions.close [esc]" on:click={closeSettings} />
            </div>

            <div class="modal-body">
                <aside class="modal-sidebar">
                    <div class="sidebar-tabs">
                        <SettingsTabs />
                    </div>
                    <div class="sidebar-tools">
                        <SettingsTools />
                    </div>
                </aside>

                <section class="modal-content">
                    <Settings />
                </section>
            </div>

            <div class="modal-footer">
                <MaterialButton variant="outlined" icon="close" on:click={closeSettings} small>
                    <T id="actions.close" />
                </MaterialButton>
            </div>
        </div>
    </div>
{/if}

<style>
    .backdrop {
        position: fixed;
        inset: 0;
        background-color: rgb(0 0 0 / 0.55);
        backdrop-filter: blur(4px);
        z-index: 4500;

        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
    }

    .backdrop.isOptimized {
        background-color: rgb(0 0 0 / 0.8);
        backdrop-filter: none;
    }

    .dialog {
        width: min(1060px, 92vw);
        height: min(760px, 86vh);
        max-width: 100%;
        max-height: 100%;

        display: flex;
        flex-direction: column;
        overflow: hidden;

        background-color: var(--primary);
        border: 2px solid var(--primary-lighter);
        border-radius: 10px;
        box-shadow: 0 10px 35px rgb(0 0 0 / 0.45);
    }

    .modal-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 14px;
        min-height: 44px;
        background-color: var(--primary-darkest);
        border-bottom: 1px solid var(--primary-lighter);
    }

    .modal-title {
        display: flex;
        align-items: center;
        font-size: 1.05em;
        font-weight: 600;
        color: var(--text);
    }

    .modal-header :global(.modal-close) {
        padding: 6px !important;
        min-height: unset;
    }

    .modal-body {
        flex: 1;
        min-height: 0;
        display: flex;
        overflow: hidden;
    }

    .modal-sidebar {
        width: 215px;
        min-width: 185px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        background-color: var(--primary-darkest);
        border-inline-end: 1px solid var(--primary-lighter);
        overflow-y: auto;
    }

    .sidebar-tabs {
        flex: 1;
        min-height: 0;
    }

    .sidebar-tools {
        border-top: 1px solid var(--primary-lighter);
    }

    .modal-content {
        flex: 1;
        min-width: 0;
        height: 100%;
        overflow: hidden;
        background-color: var(--primary-darker);
    }

    .modal-footer {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        padding: 8px 14px;
        background-color: var(--primary-darkest);
        border-top: 1px solid var(--primary-lighter);
    }

    @media (max-width: 720px) {
        .modal-sidebar {
            width: 165px;
            min-width: 145px;
        }
    }
</style>
