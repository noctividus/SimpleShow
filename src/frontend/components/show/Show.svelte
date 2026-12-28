<script lang="ts">
    import { activeShow, selected } from "../../stores"
    import { ondrop } from "../helpers/drop"
    import { createGlobalTimerFromLocalTimer } from "../drawer/timers/timers"
    import Splash from "../main/Splash.svelte"
    import Center from "../system/Center.svelte"
    import Layouts from "../slide/Layouts.svelte"
    import AudioPreview from "./AudioPreview.svelte"
    import EffectPreview from "./effect/EffectPreview.svelte"
    import FolderShow from "./folder/FolderShow.svelte"
    import MediaPreview from "./media/MediaPreview.svelte"
    import PdfPreview from "./pdf/PdfPreview.svelte"
    import PowerPointPreview from "./ppt/PowerPointPreview.svelte"
    import ShowNotes from "./ShowNotes.svelte"
    import Slides from "./Slides.svelte"

    $: show = $activeShow

    // check for timer & create global
    $: if (show?.id) createGlobalTimerFromLocalTimer(show?.id)

    function handleShowAreaDrop(e: DragEvent) {
        const files: File[] = []
        if (e.dataTransfer?.items) {
            for (let i = 0; i < e.dataTransfer.items.length; i++) {
                if (e.dataTransfer.items[i].kind === "file") {
                    const f = e.dataTransfer.items[i].getAsFile()
                    if (f) files.push(f)
                }
            }
        } else if (e.dataTransfer?.files) {
            for (let i = 0; i < e.dataTransfer.files.length; i++) files.push(e.dataTransfer.files[i])
        }
        if (!files.length) return
        selected.set({ id: "files", data: files })
        ondrop(e, "show_area")
    }


</script>

<div class="double">
    <div id="showArea" class="main" on:dragover|preventDefault on:drop|preventDefault={handleShowAreaDrop}>
        {#if show}
            {#if show.type === "video" || show.type === "image" || show.type === "player"}
                <MediaPreview />
            {:else if show.type === "audio"}
                <AudioPreview active={$activeShow} />
            {:else if show.type === "section"}
                <!-- Project sections were removed: a legacy section item just shows its name -->
                <Center faded><p>{show.name || ""}</p></Center>

            {:else if show.type === "effect"}
                <EffectPreview {show} />
            {:else if show.type === "pdf"}
                {#key show}
                    <PdfPreview {show} index={show.index || 0} />
                {/key}
            {:else if show.type === "ppt"}
                <!-- DEPRECATED -->
                <PowerPointPreview {show} />
            {:else if show.type === "camera" || show.type === "screen" || show.type === "ndi"}
                <!-- NDI, camera and screen inputs were removed: old project items of these types show their name only -->
                <Center faded><p>{show.name || ""}</p></Center>
            {:else if show.type === "folder"}
                {#key show.id}
                    <FolderShow path={show.id} index={show.index || 0} />
                {/key}
            {:else if (show.type || "show") === "show"}
                <Slides showId={$activeShow?.id || ""} />
                <Layouts />
            {:else if show.type === "show_placeholder"}
                <p style="text-align: center;opacity: 0.6;">{show.name || "—"}</p>
            {:else}
                <p style="text-align: center;text-transform: capitalize;opacity: 0.8;">{show.type}</p>
            {/if}
        {:else}
            <Splash />
        {/if}
    </div>

    {#if show && (show.type || "show") === "show"}
        <ShowNotes />
    {/if}
</div>

<style>
    .double {
        height: 100%;

        display: flex;
        flex-direction: column;

        /* overflow: hidden; */
    }

    .main {
        height: 100%;
        position: relative;
        display: flex;
        flex-direction: column;
        justify-content: center;

        overflow: auto;
    }
</style>
