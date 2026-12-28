<script lang="ts">
    import { settingsTab } from "../../stores"
    import { normalizeSettingsTab, selectSettingsTab } from "../../utils/settingsModal"
    import { settingsTabs } from "../../values/tabs"
    import Icon from "../helpers/Icon.svelte"
    import T from "../helpers/T.svelte"
    import Button from "../inputs/Button.svelte"

    $: activeTab = normalizeSettingsTab($settingsTab)

    function keydown(e: KeyboardEvent) {
        if ((e.target as HTMLElement | null)?.closest?.(".edit") || e.ctrlKey || e.metaKey) return

        let nextTab = -1
        let currentTabIndex = settingsTabs.findIndex((tab) => tab === activeTab)

        if (e.key === "ArrowDown") {
            e.preventDefault()
            nextTab = Math.min(settingsTabs.length - 1, currentTabIndex + 1)
        } else if (e.key === "ArrowUp") {
            e.preventDefault()
            nextTab = Math.max(0, currentTabIndex - 1)
        }

        if (nextTab < 0) return
        selectSettingsTab(settingsTabs[nextTab] || "general")
    }
</script>

<svelte:window on:keydown={keydown} />

<div class="main">
    {#each settingsTabs as tab}
        <Button id="button" on:click={() => selectSettingsTab(tab)} active={activeTab === tab} bold={false}>
            <Icon id={tab} right white={activeTab === tab} />
            <p style="margin: 5px;"><T id="settings.{tab}" /></p>
        </Button>
    {/each}
</div>

<style>
    .main {
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: auto;
    }

    .main :global(#button) {
        padding: 0.35em 0.8em;
        width: 100%;
    }

    .main :global(button:nth-child(even)) {
        background-color: rgb(0 0 20 / 0.08);
    }

    .main :global(button.active) {
        background-color: var(--primary-darker);
    }
</style>
