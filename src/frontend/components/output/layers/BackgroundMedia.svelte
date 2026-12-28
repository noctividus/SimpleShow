<script lang="ts">
    import type { MediaStyle } from "../../../../types/Main"
    import type { Styles } from "../../../../types/Settings"
    import type { OutBackground, Transition } from "../../../../types/Show"
    import { media, outputs, playerVideos } from "../../../stores"
    import BmdStream from "../../drawer/live/BMDStream.svelte"
    import OmtStream from "../../drawer/live/OMTStream.svelte"
    import { getMediaStyle } from "../../helpers/media"
    import Player from "../../system/Player.svelte"
    import OutputTransition from "../transitions/OutputTransition.svelte"
    import WebsiteMirror from "../WebsiteMirror.svelte"
    import Media from "./Media.svelte"
    import { mediaLayersEnabled } from "./mediaLayers"

    export let outputId = ""

    export let data: OutBackground
    export let transition: Transition
    export let fadingOut = false
    export let currentStyle: Styles | null = null
    export let animationStyle = ""
    export let mirror = false
    export let allowMirrorAudio = false

    $: id = data.path || data.id || ""

    let type = "media"
    $: type = data.type || "media"
    $: if (type === "video" || type === "image") type = "media"

    // the worker can composite it only when the page changes nothing but its opacity
    $: fadeOnly = [transition?.in?.type || transition?.type, transition?.out?.type || transition?.type].every((t) => !t || t === "fade" || t === "none")
    $: layerable = $mediaLayersEnabled && !mirror && !!outputId && fadeOnly && !animationStyle && !$outputs[outputId]?.transparent

    let mediaStyle: MediaStyle = {}
    $: if (data && currentStyle) mediaStyle = getMediaStyle($media[id], currentStyle) // { ...$media[id], ...data }
</script>

<OutputTransition {transition} inTransition={transition.in} outTransition={transition.out} on:outrostart={() => (fadingOut = true)}>
    {#if type === "media"}
        <!-- on:ended={videoEnded} -->
        <Media {outputId} path={id} {data} {animationStyle} {mirror} {mediaStyle} {fadingOut} {layerable} on:loaded />
    <!-- screen and NDI inputs were removed: old backgrounds of those types show nothing -->
    {:else if type === "omt"}
        {#key id}
            <OmtStream screen={{ id, name: "" }} background outputBackground {mirror} {outputId} on:loaded />
        {/key}
    {:else if type === "blackmagic"}
        <BmdStream screen={{ id, name: "" }} background outputBackground {mirror} {outputId} on:loaded />
    <!-- camera inputs were removed: old camera backgrounds show nothing -->
    {:else if type === "player" && $playerVideos[id]?.type === "website"}
        {#key id}
            <WebsiteMirror {id} fit={mediaStyle.fit} on:loaded />
        {/key}
    {:else if type === "player"}
        <!-- prevent showing controls in output (always, including YouTube) -->
        <div class="overlay" />
        <!-- on:ended={videoEnded} -->
        <Player {outputId} {id} {mirror} {allowMirrorAudio} on:loaded />
    {/if}
</OutputTransition>

<style>
    /* div :global(.media) {
        max-width: 100%;
        max-height: 100%;
    } */

    .overlay {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background-color: transparent;
        z-index: 1;
    }
</style>
