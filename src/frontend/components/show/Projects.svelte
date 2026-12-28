<script lang="ts">
    import { activePopup, activeShow, folders, openedFolders, shows, sorted } from "../../stores"
    import { translateText } from "../../utils/language"
    import { getAccess } from "../../utils/profile"
    import { clone } from "../helpers/array"
    import { history } from "../helpers/history"
    import { checkInput } from "../helpers/showActions"
    import T from "../helpers/T.svelte"
    import MaterialButton from "../inputs/MaterialButton.svelte"
    import Autoscroll from "../system/Autoscroll.svelte"
    import DropArea from "../system/DropArea.svelte"
    import ProjectList from "./ProjectList.svelte"
    import { buildShowFolderTree, type ShowTreeItem } from "./showFolders"

    let profile = getAccess("projects")
    let readOnly = profile.global === "read"

    let searchOpen = false
    let searchQuery = ""
    let searchInputElem: HTMLInputElement | undefined

    let tree: ShowTreeItem[] = []
    $: tree = buildShowFolderTree($shows, $folders, {
        sortType: $sorted.projects?.type || "name",
        searchQuery,
        profile
    })

    // Track most recently opened folder so new folders can be created inside it if desired
    let interactedFolder = ""
    let previouslyOpened: string[] = []
    $: if ($openedFolders) checkInteraction()
    function checkInteraction() {
        if ($openedFolders.length > previouslyOpened.length) {
            $openedFolders.forEach((folderId) => {
                if (!previouslyOpened.includes(folderId)) interactedFolder = folderId
            })
        }
        previouslyOpened = clone($openedFolders)
    }
    $: if (!$folders[interactedFolder] || $folders[interactedFolder]?.deleted) interactedFolder = ""

    function createFolder() {
        let parent = interactedFolder || "/"
        if (parent !== "/" && (profile[parent] === "none" || tree.find((a) => a.id === parent)?.readOnly)) parent = "/"
        history({ id: "UPDATE", newData: { replace: { parent } }, location: { page: "show", id: "project_folder" } })
    }

    function createShow() {
        activePopup.set("show")
    }

    function toggleSearch() {
        searchOpen = !searchOpen
        if (!searchOpen) {
            searchQuery = ""
            return
        }
        setTimeout(() => searchInputElem?.focus(), 20)
    }

    function handleSearchKeydown(e: KeyboardEvent) {
        if (e.key === "Escape") {
            searchQuery = ""
            searchOpen = false
        }
    }

    // Scroll shadow
    let listScrollElem: HTMLElement | undefined
    let listScrollY = 0
    let isScrollbarVisible = false
    let stopListScrollListener: (() => void) | undefined
    $: {
        stopListScrollListener?.()
        stopListScrollListener = listScrollElem ? startScrollListener(listScrollElem) : undefined
    }
    function startScrollListener(scrollElem: HTMLElement | undefined) {
        listScrollY = 0
        isScrollbarVisible = false

        const dropAreaElem = scrollElem?.querySelector(".droparea") as HTMLElement | undefined
        if (!dropAreaElem) return
        const elem = dropAreaElem

        elem.addEventListener("scroll", updateState)
        const observer = new ResizeObserver(updateState)
        observer.observe(elem)
        updateState()

        return () => {
            elem.removeEventListener("scroll", updateState)
            observer.disconnect()
        }

        function updateState() {
            listScrollY = elem.scrollTop
            isScrollbarVisible = elem.scrollHeight > elem.clientHeight
        }
    }

    // Autoscroll to active show
    let listOffset = -1
    $: if (listScrollElem && $activeShow?.id) {
        const time = Math.min(tree.length * 0.5 + 20, 120)
        setTimeout(() => {
            if (!listScrollElem) return
            const activeBtn = listScrollElem.querySelector(".fullTree button.isActive") as HTMLElement | null
            if (!activeBtn) return
            listOffset = Math.max(0, ((activeBtn.closest(".projectItem") as HTMLElement)?.offsetTop || 0) + listScrollElem.offsetTop - 40)
        }, time)
    } else {
        listOffset = -1
    }

    let isDragging = false
    function dragStart() {
        isDragging = true
    }
    function dragEnd() {
        isDragging = false
    }
</script>

<svelte:window on:keydown={checkInput} on:dragenter={dragStart} on:dragstart={dragStart} on:dragend={dragEnd} on:drop={dragEnd} on:mouseup={dragEnd} />

<div class="main">
    <div class="tabs">
        <div class="header context #projects" class:shadow={listScrollY > 0} class:isScrollbarVisible class:passThrough={isDragging}>
            <p><T id="tabs.shows" /></p>

            <div class="right">
                <MaterialButton
                    style="width: 30px;height: 100%;padding: 0.2em;"
                    icon={searchOpen ? "close" : "search"}
                    iconSize={0.95}
                    title={searchOpen ? "actions.close" : "main.search"}
                    on:click={toggleSearch}
                />
            </div>
        </div>
    </div>

    {#if searchOpen}
        <div class="searchBar">
            <input
                bind:this={searchInputElem}
                bind:value={searchQuery}
                on:keydown={handleSearchKeydown}
                placeholder={translateText("main.search")}
                type="text"
            />
        </div>
    {/if}

    <div id="projectsArea" class="list projects context #projects" bind:this={listScrollElem}>
        <Autoscroll offset={listOffset} timeout={150}>
            <DropArea id="projects" selectChildren>
                <ProjectList {tree} {readOnly} searchActive={!!searchQuery.trim()} />
            </DropArea>
        </Autoscroll>
    </div>

    {#if !readOnly}
        <div class="footerActions">
            <MaterialButton variant="outlined" icon="add" title="new.show" style="flex: 1;justify-content: center;padding: 6px 10px;" on:click={createShow} white>
                <T id="new.show" />
            </MaterialButton>
            <MaterialButton variant="outlined" icon="folder" title="new.folder" style="justify-content: center;padding: 6px 10px;" on:click={createFolder} white>
                <T id="new.folder" />
            </MaterialButton>
        </div>
    {/if}
</div>

<style>
    .main {
        position: relative;
        display: flex;
        flex-direction: column;
        flex: 1;
        overflow: hidden;
    }

    .tabs {
        display: flex;
    }

    .tabs .header {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;

        padding: 0.2em 0.8em;
        font-weight: 600;
        height: 30px;

        display: flex;
        justify-content: center;
        align-items: center;

        backdrop-filter: blur(10px);
        border-bottom-left-radius: 10px;
        border-bottom-right-radius: 10px;
        background-color: rgb(0 0 10 / 0.3);

        z-index: 200;
        transition: box-shadow 0.2s ease;
    }

    .tabs .header.shadow {
        background-color: rgb(0 0 10 / 0.12);
        box-shadow: 0 2px 4px rgb(0 0 10 / 0.3);
    }

    .tabs .header.isScrollbarVisible {
        left: 0;
        width: calc(100% - 8px);
    }

    .tabs .header.passThrough {
        pointer-events: none;
    }

    .header .right {
        position: absolute;
        top: 0;
        right: 2px;
        height: 100%;
        display: flex;
        align-items: center;
    }

    .searchBar {
        padding: 34px 8px 4px;
        background-color: var(--primary-darkest);
    }

    .searchBar input {
        width: 100%;
        padding: 5px 10px;
        border-radius: 6px;
        border: 1px solid var(--primary-lighter);
        background-color: var(--primary-darker);
        color: var(--text);
        font-size: 0.85em;
        outline: none;
    }

    .searchBar input:focus {
        border-color: var(--secondary);
    }

    .main :global(.scroll .droparea) {
        padding-top: 30px;
    }

    .searchBar + .list :global(.scroll .droparea) {
        padding-top: 4px;
    }

    .list {
        position: relative;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        flex: 1;
    }

    .list.projects :global(.droparea) {
        padding-bottom: 12px;
    }

    .footerActions {
        display: flex;
        gap: 6px;
        padding: 8px;
        border-top: 1px solid var(--primary-lighter);
        background-color: var(--primary-darkest);
    }
</style>
