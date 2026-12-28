<script lang="ts">
    import { fade } from "svelte/transition"
    import type { SettingsTabs } from "../../../types/Tabs"
    import { dictionary, settingsOpen, settingsTab, special, topContextActive } from "../../stores"
    import { translateText } from "../../utils/language"
    import { openSettings } from "../../utils/settingsModal"
    import { settingsTabs } from "../../values/tabs"
    import Icon from "../helpers/Icon.svelte"
    import T from "../helpers/T.svelte"
    import Button from "../inputs/Button.svelte"
    import MaterialButton from "../inputs/MaterialButton.svelte"

    // "menubar" renders the trigger like the File / Edit / View / Help menu bar items
    export let menubar = false

    let menuOpen = false
    let container: HTMLDivElement | null = null

    function toggleMenu() {
        menuOpen = !menuOpen
        // close any open File / Edit / View / Help menu
        if (menuOpen) topContextActive.set(false)
    }

    function selectTab(tab: SettingsTabs) {
        menuOpen = false
        openSettings(tab)
    }

    function handleWindowMouseDown(e: MouseEvent) {
        if (!menuOpen) return
        if (container && e.target instanceof Node && container.contains(e.target)) return
        menuOpen = false
    }

    function handleWindowKeyDown(e: KeyboardEvent) {
        if (!menuOpen) return
        if (e.key === "Escape") {
            e.preventDefault()
            e.stopPropagation()
            menuOpen = false
        }
    }
</script>

<svelte:window on:mousedown={handleWindowMouseDown} on:keydown={handleWindowKeyDown} />

<div class="settings-menu-wrapper" class:menubar bind:this={container}>
    {#if menubar}
        <Button id="settings" active={menuOpen} on:click={toggleMenu}>
            <span class="trigger-label"><T id="menu.settings" /></span>
        </Button>
    {:else}
        <MaterialButton
            style="border-radius: 0;border-bottom: 2px solid var(--primary);padding: 0.3em 0.9em;height: 100%;"
            title={translateText(`menu._title_settings${$special.numberKeys ? "" : " [4]"}`, $dictionary)}
            isActive={$settingsOpen || menuOpen}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            on:click={toggleMenu}
        >
            <span class="trigger-label"><T id="menu.settings" /></span>
            <Icon id="arrow_down" size={0.9} white={$settingsOpen || menuOpen} />
        </MaterialButton>
    {/if}

    {#if menuOpen}
        <div class="dropdown" role="menu" transition:fade={{ duration: 75 }}>
            {#each settingsTabs as tab}
                <button
                    type="button"
                    class="item"
                    class:active={$settingsOpen && $settingsTab === tab}
                    role="menuitem"
                    on:click={() => selectTab(tab)}
                >
                    <Icon id={tab} size={1} right white={$settingsOpen && $settingsTab === tab} />
                    <span><T id="settings.{tab}" /></span>
                </button>
            {/each}
        </div>
    {/if}
</div>

<style>
    .settings-menu-wrapper {
        position: relative;
        display: flex;
        height: 100%;
    }

    .trigger-label {
        font-size: 0.95em;
    }
    .menubar .trigger-label {
        font-size: inherit;
    }

    .dropdown {
        position: absolute;
        top: 100%;
        inset-inline-end: 0;
        min-width: 190px;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
        border-radius: 6px;
        box-shadow: 0 6px 20px rgb(0 0 0 / 0.45);
        padding: 6px 0;
        z-index: 4600;
        display: flex;
        flex-direction: column;
    }
    .menubar .dropdown {
        inset-inline-end: auto;
        inset-inline-start: 0;
        border-radius: 4px;
        z-index: 6000;
    }

    .item {
        display: flex;
        align-items: center;
        width: 100%;
        padding: 8px 14px;
        border: none;
        background: transparent;
        color: var(--text);
        font-family: inherit;
        font-size: 0.9em;
        text-align: start;
        cursor: pointer;
    }

    .item:hover {
        background-color: var(--hover);
    }

    .item.active {
        background-color: var(--primary);
        color: var(--secondary);
    }
</style>
