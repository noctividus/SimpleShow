<script lang="ts">
    import type { TabsObj } from "../../../types/Tabs"
    import { activeEdit, activePage, activeStyle, refreshEditSlide, scenes, settingsTab, styles } from "../../stores"
    import { clone } from "../helpers/array"
    import { history } from "../helpers/history"
    import { updateActiveSceneOutputs } from "../helpers/output"
    import InputRow from "../input/InputRow.svelte"
    import MaterialButton from "../inputs/MaterialButton.svelte"
    import MaterialPopupButton from "../inputs/MaterialPopupButton.svelte"
    import Tabs from "../main/Tabs.svelte"

    let tabs: TabsObj = {
        scene: { name: "tools.scene", icon: "scene" }
    }
    let active: string = Object.keys(tabs)[0]

    $: sceneId = $activeEdit.id || ""
    $: scene = $scenes[sceneId] || {}
    $: content = scene.content || {}

    $: styleId = content?.style || ""
    function editStyle() {
        activeStyle.set(styleId)
        settingsTab.set("styles")
        activePage.set("settings")
    }

    function updateContent(key: string, data: any, shouldOverride = false) {
        if (!sceneId) return

        const newContent = { ...clone(scene.content || {}), [key]: data }
        history({
            id: "UPDATE",
            newData: { key: "content", data: newContent },
            oldData: { id: sceneId },
            location: { page: "drawer", id: "scene_key", ...(shouldOverride ? { override: `content_${key}_${sceneId}` } : {}) }
        })

        updateActiveSceneOutputs(sceneId)
        refreshEditSlide.set(true)
    }

</script>

<div class="main border editTools">
    <Tabs {tabs} bind:active />

    <div class="content">
        <!-- Choose media input -->
        <MaterialPopupButton label="popup.choose_media_input" value={content.media} name={content.media?.name || content.media?.id || ""} icon={content.media?.type || "camera"} popupId="choose_media_input" on:change={(e) => updateContent("media", e.detail || null)} allowEmpty />

        <!-- Output style -->
        <InputRow style="margin-top: 5px;">
            <!-- <MaterialPopupButton label="actions.id_select_output_style" value={styleId || "empty"} name={styleId ? $styles[styleId]?.name || "" : "main.empty"} icon="styles" popupId="select_style" on:change={(e) => updateContent("style", e.detail || "")} allowEmpty={!!styleId} /> -->
            <MaterialPopupButton label="actions.id_select_output_style" value={styleId} name={$styles[styleId]?.name || ""} icon="styles" popupId="select_style" on:change={(e) => updateContent("style", e.detail || "")} allowEmpty />
            {#if $styles[styleId]}
                <MaterialButton title="titlebar.edit" icon="edit" on:click={editStyle} />
            {/if}
        </InputRow>

    </div>
</div>

<style>
    .main {
        display: flex;
        flex-direction: column;

        height: 100%;

        overflow: hidden;
    }

    .content {
        display: flex;
        flex-direction: column;

        padding: 10px;
        height: 100%;

        overflow-y: auto;
        overflow-x: hidden;
    }

</style>
