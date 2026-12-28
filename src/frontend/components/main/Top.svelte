<script lang="ts">
    import { fade } from "svelte/transition"
    import { Main } from "../../../types/IPC/Main"
    import { sendMain } from "../../IPC/main"
    import { activeEdit, activeShow, focusMode, os, saved, shows, topContextActive, windowState } from "../../stores"
    import { initializeClosing } from "../../utils/save"
    import ContextChild from "../context/ContextChild.svelte"
    import ContextItem from "../context/ContextItem.svelte"
    import { contextMenuItems, contextMenuLayouts } from "../context/contextMenus"
    import Icon from "../helpers/Icon.svelte"
    import T from "../helpers/T.svelte"
    import Button from "../inputs/Button.svelte"
    import TopButton from "../inputs/TopButton.svelte"
    import SettingsMenu from "./SettingsMenu.svelte"

    export let isWindows = false

    ///// PAGE TABS /////

    $: show = $shows[$activeShow?.id || ""]
    $: isLocked = !!show?.locked

    // && !$editHistory.length
    $: editDisabled = $activeEdit.id && ($activeEdit.type || "show") !== "show" ? false : $activeShow && ($activeShow?.type || "show") === "show" ? isLocked : $activeShow?.type === "pdf" || !$activeShow?.id

    ///// MENU BAR (Windows custom title bar) /////

    const menusBeforeSettings: string[] = ["file", "edit", "view"]
    const menusAfterSettings: string[] = ["help"]
    const menus: string[] = [...menusBeforeSettings, ...menusAfterSettings]

    let activeID: null | string = null
    let activeMenu: string[] = []
    let x = 0
    let y = 40
    let barElem: HTMLElement | null = null

    $: maximized = !!$windowState.maximized
    $: isMac = $os.platform === "darwin"

    function menu(e: any) {
        // ignore the Settings dropdown, which lives inside the menu row
        const button = e.target?.closest?.("button")
        const id: string = button?.id || ""
        if (!menus.includes(id)) return

        topContextActive.set(activeID !== id)
        activeID = activeID === id ? null : id

        if (activeID === null) return
        // .menu is position: fixed, so use viewport coordinates
        x = button.getBoundingClientRect().left
        if (barElem) y = barElem.getBoundingClientRect().bottom
        activeMenu = contextMenuLayouts[id] || []
    }

    const click = (e: MouseEvent) => {
        const target = e.target as HTMLElement | null
        if (target?.closest(".menu") || target?.closest(".menus")) return

        topContextActive.set(false)
    }

    $: if ($topContextActive === false) activeID = null

    const move = (e: any) => {
        const button = e.target?.closest?.("button")
        if (!$topContextActive || activeID === button?.id) return
        ;(document.activeElement as any)?.blur()
        menu(e)
    }
</script>

<svelte:window on:click={click} on:contextmenu={click} />

<div class="top" class:mac={isMac && !isWindows} bind:this={barElem} bind:clientHeight={y}>
    {#if isWindows && $topContextActive}
        <div class="contextMenu menu" style="inset-inline-start: {x}px; top: {y}px;" transition:fade={{ duration: 50 }}>
            {#key activeMenu}
                {#each activeMenu as id}
                    {#if id === "SEPARATOR"}
                        <hr />
                    {:else if contextMenuItems[id]?.items}
                        <ContextChild {id} topBar />
                    {:else}
                        <ContextItem {id} topBar />
                    {/if}
                {/each}
            {/key}
        </div>
    {/if}

    <div class="left">
        {#if !$saved && !isWindows}
            <div class="unsaved" />
        {/if}
        <!-- logo -->
        <h1 class="appTitle">SimpleShow</h1>

        {#if isWindows}
            <div class="nocontext menus" on:mousemove={move} on:click={menu} on:contextmenu={menu}>
                {#each menusBeforeSettings as menu}
                    <Button id={menu} active={activeID === menu} red={menu === "file" && !$saved}>
                        <T id="titlebar.{menu}" />
                    </Button>
                {/each}

                <SettingsMenu menubar />

                {#each menusAfterSettings as menu}
                    <Button id={menu} active={activeID === menu}>
                        <T id="titlebar.{menu}" />
                    </Button>
                {/each}
            </div>
        {:else}
            <div class="menus">
                <SettingsMenu menubar />
            </div>
        {/if}

        <!-- empty area: the only draggable part of the left side -->
        <div class="drag-spacer" />
    </div>

    <div class="centerTabs">
        {#if !$focusMode}
            <TopButton id="show" />
            <TopButton id="edit" disabled={editDisabled} />
            <TopButton id="stage" />
        {/if}
    </div>

    <div class="right">
        <!-- empty area: the only draggable part of the right side -->
        <div class="drag-spacer" />

        {#if isWindows}
            <div class="window">
                <Button on:click={() => sendMain(Main.MINIMIZE)} center>
                    <Icon id="remove" size={1.2} white />
                </Button>
                <Button on:click={() => sendMain(Main.MAXIMIZE)} style="transform: rotate(180deg);" center>
                    <Icon id={maximized ? "maximized" : "unmaximized"} size={maximized ? 0.8 : 0.9} white />
                </Button>
                <Button id="close" on:click={() => initializeClosing()} center>
                    <Icon id="close" size={1.2} white />
                </Button>
            </div>
        {/if}
    </div>
</div>

<style>
    .top {
        position: relative;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
        align-items: stretch;
        /* high enough that the menu dropdowns render above all main-view content */
        z-index: 6000;
        min-height: 40px;
        height: 40px;

        background-color: var(--primary-darkest);
        box-shadow: 0 0 4px rgb(0 0 0 / 0.4);
    }
    /* leave room for the macOS traffic lights */
    .top.mac {
        padding-inline-start: 70px;
    }

    /* Only empty spacers (and the plain title text) are window-drag regions.
       Never put drag on .top itself: on Windows that turns the whole bar into a
       native caption area and swallows clicks on menus, tabs and window buttons. */
    .drag-spacer {
        flex: 1;
        align-self: stretch;
        min-width: 0;
        height: 100%;
        -webkit-app-region: drag;
    }

    .left,
    .centerTabs,
    .right {
        display: flex;
        align-items: stretch;
        min-width: 0;
    }
    .centerTabs {
        justify-content: center;
    }
    .right {
        justify-content: flex-end;
    }

    .appTitle {
        align-self: center;
        margin: 0;
        padding: 0 12px;
        font-size: 1.25em;
        white-space: nowrap;
        user-select: none;
        -webkit-app-region: drag;
    }

    .menus {
        display: flex;
        align-items: stretch;
        font-size: 0.9em;
    }
    .menus :global(button) {
        opacity: 0.7;
        cursor: default !important;
        font-weight: normal !important;
        border-radius: 0px !important;
        height: 100%;
    }

    /* window controls */
    .window {
        display: flex;
    }
    .window :global(button) {
        width: 48px;
        height: 100%;
        opacity: 0.7;
        cursor: default !important;
        border-radius: 0px !important;
    }
    .window :global(#close):hover {
        background-color: rgb(255 0 0 / 0.35);
    }
    .window :global(#close):active,
    .window :global(#close):focus {
        background-color: rgb(255 0 0 / 0.3);
    }
    .window :global(#close):hover :global(svg) {
        fill: white;
    }

    /* menu dropdown */
    .menu {
        display: flex;
        flex-direction: column;
        position: fixed;
        min-width: 250px;
        background-color: var(--primary-darker);
        box-shadow: 1px 1px 3px 2px rgb(0 0 0 / 0.2);
        border-radius: 4px;
        padding: 8px 0;
        z-index: 6000;
    }
    .menu :global(div) {
        display: flex;
    }
    .menu :global(button) {
        border-radius: 0px !important;
    }

    hr {
        margin: 8px 0;
        height: 1px;
        border: none;
        background-color: var(--primary);
    }

    .unsaved {
        position: absolute;
        left: 0;
        height: 100%;
        width: 5px;
        background-color: var(--red);
    }

    @media screen and (max-width: 580px) {
        .appTitle {
            display: none;
        }
    }
</style>
