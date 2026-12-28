<script lang="ts">
    import { dictionary, settingsTab } from "../../stores"
    import { translateText } from "../../utils/language"
    import { normalizeSettingsTab } from "../../utils/settingsModal"
    import Icon from "../helpers/Icon.svelte"
    import MaterialButton from "../inputs/MaterialButton.svelte"
    import Tip from "../main/Tip.svelte"
    import Connection from "./tabs/Connection.svelte"
    import Files from "./tabs/Files.svelte"
    import FilesButtons from "./tabs/FilesButtons.svelte"
    import General from "./tabs/General.svelte"
    import Outputs from "./tabs/Outputs.svelte"
    import OutputsGeneral from "./tabs/OutputsGeneral.svelte"
    import OutputsTabs from "./tabs/OutputsTabs.svelte"
    import Styles from "./tabs/Styles.svelte"
    import StylesButtons from "./tabs/StylesButtons.svelte"
    import StylesTabs from "./tabs/StylesTabs.svelte"
    import Theme from "./tabs/Theme.svelte"
    import ThemeButtons from "./tabs/ThemeButtons.svelte"
    import ThemeTabs from "./tabs/ThemeTabs.svelte"

    $: tabId = normalizeSettingsTab($settingsTab)

    let scrolled = false
    $: if (tabId === null) scrolled = false
    function scroll(e) {
        scrolled = e.target.scrollTop > 0
    }

    const hints = {
        display_settings: "settings.outputs_hint",
        styles: "settings.styles_hint",
        audio: "settings.audio_hint"
    }

    let showGlobalOutputOptions = false
</script>

<main>
    <div class="title" style={scrolled ? "box-shadow: 2px 2px 4px 5px rgb(0 0 0 / 0.1);" : ""}>
        <h2>{translateText(`settings.${tabId}`, $dictionary)}</h2>

        <div style="display: flex;align-items: center;gap: 8px;">
            {#if hints[tabId]}
                <Tip type="info" value={translateText(hints[tabId])} style="opacity: 0.7;" hiddenText white />
            {/if}

            {#if tabId === "styles"}
                <StylesButtons />
            {:else if tabId === "theme"}
                <ThemeButtons />
            {:else if tabId === "display_settings"}
                <MaterialButton title="create_show.more_options" on:click={() => (showGlobalOutputOptions = !showGlobalOutputOptions)}>
                    <Icon id="options" white={!showGlobalOutputOptions} />
                </MaterialButton>
            {/if}
        </div>
    </div>

    <div class="scroll" on:scroll={scroll}>
        {#if tabId === "general"}
            <General />
        {:else if tabId === "display_settings"}
            {#if showGlobalOutputOptions}
                <OutputsGeneral />
            {:else}
                <Outputs />
            {/if}
        {:else if tabId === "styles"}
            <Styles />
        {:else if tabId === "connection"}
            <Connection />
        {:else if tabId === "files"}
            <Files />
        {:else if tabId === "theme"}
            <Theme />
        {/if}
    </div>

    <div class="tabs">
        {#if tabId === "display_settings"}
            {#if !showGlobalOutputOptions}
                <OutputsTabs />
            {/if}
        {:else if tabId === "styles"}
            <StylesTabs />
        {:else if tabId === "files"}
            <FilesButtons />
        {:else if tabId === "theme"}
            <ThemeTabs />
        {/if}
    </div>
</main>

<style>
    main {
        display: flex;
        flex-direction: column;
        height: 100%;

        position: relative;

        --padding: 28px;
    }

    .title {
        display: flex;
        align-items: center;
        justify-content: space-between;

        padding: 14px var(--padding);
        border-bottom: 1px solid var(--primary-lighter);

        transition: 0.2s box-shadow ease;
    }

    h2 {
        font-size: 1.45em;
        color: var(--text);

        overflow: visible;
        margin-right: 20px;
    }

    .scroll {
        position: relative;

        overflow-y: auto;
        height: 100%;
        padding: 18px var(--padding);
    }

    .tabs {
        z-index: 1;
    }

    @media (max-width: 800px) {
        main {
            --padding: 16px;
        }
    }
</style>
