<script lang="ts">
    import { onMount } from "svelte"
    import { activeEdit, activeRename, activeShow, folders, labelsDisabled, openedFolders, outputs, selected, shows } from "../../stores"
    import { history, historyAwait } from "../helpers/history"
    import Icon from "../helpers/Icon.svelte"
    import { findMatchingOut } from "../helpers/output"
    import { loadShows } from "../helpers/setShow"
    import { checkName } from "../helpers/show"
    import T from "../helpers/T.svelte"
    import HiddenInput from "../inputs/HiddenInput.svelte"
    import MaterialButton from "../inputs/MaterialButton.svelte"
    import Loader from "../main/Loader.svelte"
    import Center from "../system/Center.svelte"
    import SelectElem from "../system/SelectElem.svelte"
    import type { ShowTreeItem } from "./showFolders"

    export let tree: ShowTreeItem[]
    export let readOnly = false
    export let searchActive = false

    function checkIfShown(item: ShowTreeItem, _opened: string[] = $openedFolders, searching = searchActive) {
        if (searching) return true
        if (!item.path) return true
        let allOpened = true
        item.path.split("/").forEach((id: string) => {
            if (id.length && !_opened.includes(id)) allOpened = false
        })
        return allOpened
    }

    let startLoading: boolean = tree.length < 50
    onMount(() => {
        openedFolders.set([...new Set($openedFolders.filter((id) => $folders[id] && !$folders[id].deleted))])
        setTimeout(() => (startLoading = true), 20)
    })

    let foldersWithoutContent: string[] = []
    $: if (tree && $openedFolders) checkFolders()
    function checkFolders() {
        foldersWithoutContent = []
        $openedFolders.forEach((folderId) => {
            if (Object.values($shows).some((s) => s?.folder === folderId)) return
            if (Object.values($folders).some((f) => f && !f.deleted && f.parent === folderId)) return
            foldersWithoutContent.push(folderId)
        })
    }

    let splittedTree: ShowTreeItem[][] = []
    $: if (tree) splitRootFoldersToSections()
    function splitRootFoldersToSections() {
        splittedTree = [[]]
        let rootShows: ShowTreeItem[] = []

        tree.forEach((item) => {
            if (item.parent === "/" && item.type === "show") {
                rootShows.push(item)
                return
            }

            if (item.type === "folder" && item.parent === "/" && splittedTree.at(-1)?.length) {
                splittedTree.push([])
            }

            splittedTree.at(-1)!.push(item)
        })

        if (rootShows.length) {
            splittedTree.push(rootShows)
        }

        splittedTree = splittedTree.filter((section) => section.length)
    }

    let editActive = false

    function renameFolder(id: string, value: string) {
        history({ id: "UPDATE", newData: { key: "name", data: value }, oldData: { id }, location: { page: "show", id: "project_folder_key" } })
    }

    function renameShow(id: string, value: string) {
        if (readOnly) return
        const trimmed = value.trim()
        if (!trimmed) return
        const name = checkName(trimmed, id)
        historyAwait([id], { id: "SHOWS", newData: { data: [{ id, show: { name } }], replace: true }, location: { page: "drawer" } })
    }

    function openShow(e: any, id: string) {
        if (e.detail?.target?.closest?.(".edit") || e.detail?.target?.querySelector?.(".edit") || editActive) return
        if (e.detail?.ctrl) return

        activeShow.set({ id, type: "show" })
        activeEdit.set({ type: "show", slide: 0, items: [], showId: id })
        loadShows([id])
    }

    function toggleFolder(e: any, item: ShowTreeItem, opened: boolean) {
        if (e.detail?.target?.closest?.(".edit") || e.detail?.target?.querySelector?.(".edit") || editActive) return
        if (e.detail?.ctrl) return

        openedFolders.update((a) => {
            if (opened) {
                return a.filter((id) => id !== item.id)
            }
            if (!a.includes(item.id)) a.push(item.id)
            return a
        })
    }

    function createShowInFolder(folderId: string) {
        history({ id: "UPDATE", newData: { replace: { folder: folderId } }, location: { page: "show", id: "show" } })
        setTimeout(() => {
            const newId = $activeShow?.id
            if (newId) activeRename.set("show_drawer_" + newId)
        }, 50)
    }

    function getActiveOutputColor(showId: string, _outs: any): string | null {
        return findMatchingOut(showId)
    }
</script>

{#if tree.length}
    {#if startLoading}
        <div class="fullTree">
            {#each splittedTree as section}
                <div class="rootFolder">
                    {#each section as item (item.id)}
                        {@const isFolder = item.type === "folder"}
                        {@const opened = searchActive || $openedFolders.includes(item.id)}
                        {@const shown = checkIfShown(item, $openedFolders, searchActive)}

                        {#if shown}
                            <div class="projectItem" style="margin-inline-start: {item.index * 10}px;" class:indented={item.index > 0}>
                                {#if isFolder}
                                    <SelectElem id="folder" data={{ type: "folder", id: item.id, path: item.path }} draggable={!item.readOnly} borders="center" trigger="column">
                                        <MaterialButton
                                            id={item.id}
                                            class="context #folder{item.readOnly ? '_readonly' : ''}"
                                            style="width: 100%;padding: 0.25rem 0.65rem;justify-content: space-between;font-weight: 500;"
                                            on:click={(e) => toggleFolder(e, item, opened)}
                                            tab
                                        >
                                            <div class="row">
                                                <Icon id={opened ? "folderOpen" : "folder"} size={0.95} white={opened} />
                                                <HiddenInput value={item.name} id={"folder_" + item.id} on:edit={(e) => renameFolder(item.id, e.detail.value)} bind:edit={editActive} allowEdit={!item.readOnly} />
                                            </div>

                                            {#if item.showCount > 0}
                                                <span class="count">{item.showCount}</span>
                                            {/if}
                                        </MaterialButton>
                                    </SelectElem>

                                    {#if opened && !searchActive && foldersWithoutContent.includes(item.id) && !item.readOnly}
                                        <div class="emptyFolder" style="margin-inline-start: {(item.index + 1) * 10}px;">
                                            <p class="emptyLabel"><T id="empty.general" /></p>
                                            <MaterialButton variant="outlined" icon="add" title="new.show" style="justify-content: start;padding: 5px 12px;" on:click={() => createShowInFolder(item.id)}>
                                                {#if !$labelsDisabled}<p><T id="new.show" /></p>{/if}
                                            </MaterialButton>
                                        </div>
                                    {/if}
                                {:else}
                                    {@const isActive = $activeShow?.id === item.id && ($activeShow?.type || "show") === "show"}
                                    {@const outColor = getActiveOutputColor(item.id, $outputs)}
                                    <SelectElem id="show_drawer" data={{ type: "show", id: item.id, path: item.path }} draggable={!item.readOnly} trigger={$selected.id === "show_drawer" ? "column" : null} borders="edges">
                                        <MaterialButton
                                            id={item.id}
                                            class="context #sidebar_show_button{item.readOnly ? '_readonly' : ''}"
                                            style="width: 100%;padding: 0.25rem 0.65rem;justify-content: space-between;font-weight: normal;--outline-color: {outColor || 'var(--secondary)'};"
                                            {isActive}
                                            showOutline={outColor !== null}
                                            on:click={(e) => openShow(e, item.id)}
                                            tab
                                        >
                                            <div class="row">
                                                <Icon id={item.locked ? "locked" : "slide"} size={0.9} white={!isActive} />
                                                <HiddenInput value={item.name} id={"show_drawer_" + item.id} on:edit={(e) => renameShow(item.id, e.detail.value)} bind:edit={editActive} allowEmpty={false} allowEdit={!item.readOnly && !item.locked} />
                                            </div>
                                        </MaterialButton>
                                    </SelectElem>
                                {/if}
                            </div>
                        {/if}
                    {/each}
                </div>
            {/each}
        </div>
    {:else}
        <Center>
            <Loader />
        </Center>
    {/if}
{:else}
    <Center faded>
        <T id="empty.shows" />
    </Center>
{/if}

<style>
    .fullTree {
        display: flex;
        flex-direction: column;
        gap: 6px;

        margin: 8px 0;
        margin-right: 5px;
    }

    .rootFolder {
        background-color: var(--primary-darker);

        border: 1px solid var(--primary-lighter);
        border-left: 0;

        border-radius: 10px;
        border-top-left-radius: 0;
        border-bottom-left-radius: 0;

        overflow: hidden;
    }

    .row {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
    }

    .count {
        opacity: 0.5;
        font-size: 0.78em;
        min-width: 22px;
        text-align: end;
        font-weight: normal;
        flex-shrink: 0;
    }

    .indented {
        border-inline-start: 1px solid var(--primary-lighter);
    }

    .emptyFolder {
        padding: 8px 12px 10px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        border-inline-start: 1px solid var(--primary-lighter);
    }

    .emptyLabel {
        opacity: 0.5;
        font-size: 0.85em;
    }
</style>
