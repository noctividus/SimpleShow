<script lang="ts">
    import type { Output } from "../../../../types/Output"
    import { outLocked, outputs, playerVideos, playingVideoState } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import Icon from "../../helpers/Icon.svelte"
    import { getFileName } from "../../helpers/media"
    import { resolvePlayingVideoTitle } from "../../helpers/onlineVideoPoster"
    import { formatUrl, getOutputtedWebsites, sendWebsiteKey, toggleWebsiteMute, triggerWebsiteAction } from "../../helpers/websiteControls"
    import Button from "../../inputs/Button.svelte"
    import VideoPlayerPanel from "./VideoPlayerPanel.svelte"

    export let currentOutput: Output

    $: slide = currentOutput?.out?.slide
    $: itemVideos = Object.entries($playingVideoState).filter(([_, data]) => data.type === "item")

    let mutedWebsites: { [src: string]: boolean } = {}
    function toggleMute(src: string) {
        const isMuted = !mutedWebsites[src]
        mutedWebsites[src] = isMuted
        toggleWebsiteMute(src, isMuted)
    }

    // Website controls
    $: websites = getOutputtedWebsites($outputs)
    function handleWebsiteKeydown(e: KeyboardEvent, websiteSrc: string) {
        if (e.key === "ArrowLeft") {
            e.preventDefault()
            e.stopPropagation()
            sendWebsiteKey(websiteSrc, "Left")
        } else if (e.key === "ArrowRight") {
            e.preventDefault()
            e.stopPropagation()
            sendWebsiteKey(websiteSrc, "Right")
        }
    }
</script>

{#if slide}
    {#if itemVideos.length}
        {#each itemVideos as [key]}
            {@const sepIndex = key.lastIndexOf("_")}
            {@const path = sepIndex !== -1 ? key.slice(0, sepIndex) : key}
            {@const outputId = sepIndex !== -1 ? key.slice(sepIndex + 1) : ""}
            <VideoPlayerPanel {path} {outputId} title={resolvePlayingVideoTitle(path, $playerVideos, getFileName)} />
        {/each}
    {/if}
{/if}

{#each websites as website}
    <div class="videoValues websiteValues" tabindex="0" role="button" on:keydown={(e) => handleWebsiteKeydown(e, website.src)}>
        <p title={website.src}>{formatUrl(website.src)}</p>

        <span class="group">
            <Button center title={translateText("media.previous")} disabled={$outLocked} on:click={() => sendWebsiteKey(website.src, "Left")}>
                <Icon id="previous" white />
            </Button>
            <Button center title={translateText("media.next")} disabled={$outLocked} on:click={() => sendWebsiteKey(website.src, "Right")}>
                <Icon id="next" white />
            </Button>

            <Button center title={translateText("preview.reload")} disabled={$outLocked} on:click={() => triggerWebsiteAction({ src: website.src, type: "reload" })}>
                <Icon id="refresh" white />
            </Button>

            <Button center title={translateText(mutedWebsites[website.src] ? "actions.unmute" : "actions.mute")} disabled={$outLocked} on:click={() => toggleMute(website.src)}>
                <Icon id={mutedWebsites[website.src] ? "muted" : "volume"} white={mutedWebsites[website.src]} />
            </Button>
        </span>
    </div>
{/each}

<style>
    .name {
        display: flex;
        justify-content: center;
        padding: 5px 10px;
        opacity: 0.8;

        cursor: pointer;
    }

    .name:hover {
        background-color: var(--primary-darker);
    }

    /* video */

    .videoValues {
        display: flex;
        flex-direction: column;

        border-top: 2px solid var(--primary-lighter);
    }

    .websiteValues {
        outline: none;
    }
    .websiteValues:focus,
    .websiteValues:focus-within {
        outline: 2px solid var(--secondary);
        outline-offset: -2px;
    }

    .videoValues p {
        /* text-align: center; */
        font-size: 0.8em;
        opacity: 0.8;

        padding: 3px 10px;
    }

    .group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
    }
    .group :global(button) {
        padding: 0.3em !important;
    }
</style>
