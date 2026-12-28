<script lang="ts">
    import { _set, active, activeProject, activeShow, createShow, dictionary, outShow, outSlide, project, projectsOpened, textCache } from "../../../util/stores"
    import { uid } from "uid"
    import { translate } from "../../../util/helpers"
    import { GetLayout } from "../../../util/output"
    import { send } from "../../../util/socket"

    import Slides from "../../show/Slides.svelte"
    import ShowContent from "../../pages/ShowContent.svelte"
    import TextEdit from "../../pages/TextEdit.svelte"
    import Button from "../../../../common/components/Button.svelte"
    import Icon from "../../../../common/components/Icon.svelte"

    // Logic from TabletMode.svelte

    $: outNumber = $outSlide ?? -1

    let editOpened: boolean = false
    let textValue = ""
    let editSeedValue = ""

    $: {
        const showId = $activeShow?.id || ""

        if (!editOpened) {
            reset()
            editSeedValue = ""
        } else {
            const cachedText = $textCache[showId]
            // Only hydrate from cache while the draft is still untouched.
            if (typeof cachedText === "string" && textValue === editSeedValue && cachedText !== editSeedValue) {
                textValue = cachedText
                editSeedValue = cachedText
            }
        }
    }

    function reset() {
        textValue = ""
    }
    function cancel() {
        editOpened = false
        reset()
    }

    function save() {
        editOpened = false
        if ($textCache[$activeShow?.id || ""] === textValue) return

        send("API:set_plain_text", { id: $activeShow?.id, value: textValue })
    }

    function playSlide(index: number) {
        if (!$activeShow) return

        const showId = $activeShow.id
        const layoutId = $activeShow.settings.activeLayout

        if ($outShow && showId === $outShow.id && layoutId === $outShow.settings.activeLayout && index === outNumber) {
            // reveal lines if it exists
            const ref = GetLayout($activeShow, $activeShow?.settings?.activeLayout)
            const revealExists = $activeShow.slides[ref[index]?.id]?.items?.find((item) => item.lineReveal || item.clickReveal)
            if (revealExists) {
                send("API:next_slide")
            }
            return
        }

        send("API:index_select_slide", { showId, layoutId, index })
        _set("outShow", $activeShow)
    }

    function changeLayout(layoutId: string) {
        send("API:change_layout", { showId: $activeShow?.id, layoutId })
    }

    let scrollElem: HTMLElement | undefined
    function newShowCTA() {
        _set("activeTab", "shows")
        createShow.set(true)
    }

    function newProjectCTA() {
        _set("activeTab", "project")

        const name = prompt(translate("new.project", $dictionary) || "New project")
        if (!name) return

        const projectId = uid()
        send("API:create_project", { name, id: projectId })
        projectsOpened.set(false)
        project.set(projectId)
        activeProject.set({ id: projectId, name, parent: "/", shows: [] } as any)
    }

</script>

<div class="center-panel">
    {#if ($active.type || "show") === "show"}
        {#if $activeShow}
            <div style="flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden;">
                {#if editOpened}

                        <TextEdit bind:value={textValue} />

                {:else}
                    <div bind:this={scrollElem} class="scroll" style="flex: 1;min-height: 0;overflow-y: auto;background-color: var(--primary-darker);scroll-behavior: smooth;display: flex;flex-direction: column;">

                            <Slides {dictionary} {scrollElem} on:click={(e) => playSlide(e.detail)} outSlide={outNumber} columns={3} />

                    </div>
                {/if}
            </div>

            <div class="layouts">
                <div style="display: flex;">
                    {#if !editOpened}
                        {#each Object.keys($activeShow.layouts || {}) as id}
                            {@const layout = $activeShow.layouts[id]}
                            <Button on:click={() => changeLayout(id)} active={$activeShow.settings?.activeLayout === id}>
                                {layout.name}
                            </Button>
                        {/each}
                    {/if}
                </div>

                <div class="buttons">
                    {#if editOpened}
                        <Button on:click={cancel} variant="outlined" center>
                            <Icon id="close" />
                            {translate("actions.cancel", $dictionary)}
                        </Button>
                        <Button on:click={save} dark center>
                            <Icon id="save" />
                            {translate("actions.save", $dictionary)}
                        </Button>
                    {:else}

                        <Button on:click={() => (editOpened = true)} variant="outlined" center class="toolButton">
                            <Icon id="edit" />
                            {translate("titlebar.edit", $dictionary)}
                        </Button>
                    {/if}
                </div>
            </div>
        {:else}
            <div class="empty-hero">
                <h1 class="hero-title">SimpleShow Remote</h1>
                <div class="hero-actions">
                    <button class="hero-row" type="button" on:click={newProjectCTA}>
                        <Icon id="project" size={1.6} />
                        <span>{translate("new.project", $dictionary)}</span>
                    </button>
                    <button class="hero-row" type="button" on:click={newShowCTA}>
                        <Icon id="add" size={1.6} />
                        <span>{translate("new.show", $dictionary)}</span>
                    </button>
                </div>
            </div>
        {/if}
    {:else}
        <ShowContent tablet />
    {/if}
</div>

<style>
    .center-panel {
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        flex: 1;
        min-width: 0;
        overflow: hidden;
        background-color: var(--primary-darker);
    }

    .layouts {
        display: flex;
        justify-content: space-between;
        background-color: var(--primary-darkest);
        border-radius: 0;
        padding: 4px;
        margin: 0;
        gap: 4px;
        min-height: 60px;
        font-size: 0.95em;
        margin-top: auto;
    }

    .layouts .buttons {
        display: flex;
        gap: 4px;
    }

    .layouts :global(button) {
        border-radius: 8px;
        padding: 0.6em 1em !important;
        min-height: auto !important;
    }

    .empty-hero {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 18px;
        color: var(--text);
        opacity: 0.95;
        text-align: center;
        padding: 24px;
    }
    .hero-title {
        font-size: clamp(2.2rem, 4vw, 3.4rem);
        margin: 0;
        color: var(--secondary);
        letter-spacing: 0.4px;
        font-weight: 700;
    }
    .hero-actions {
        display: flex;
        flex-direction: column;
        gap: 16px;
        margin-top: 8px;
    }
    .hero-row {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        color: var(--text);
        font-weight: 600;
        font-size: 1.05rem;
        cursor: pointer;
        background: transparent;
        border: none;
        padding: 6px 12px;
        border-radius: 10px;
        transition:
            background-color 120ms ease,
            transform 120ms ease;
        align-self: center;
    }
    .hero-row :global(svg) {
        fill: var(--secondary);
    }
    .hero-row:hover {
        background: var(--hover);
        transform: translateY(-1px);
    }
    .hero-row:active {
        transform: translateY(0);
    }
</style>
