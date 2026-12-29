<script lang="ts">
    // Dedicated audio host for streaming YouTube/Vimeo playback.
    // Local video audio is an Audio element owned by VideoPlayer in the main window, independent of any view.
    // This host is the online equivalent: it is mounted once in the main window (App.svelte, beside MainLayout),
    // so it does not depend on the preview, the right panel, or which page is open.
    // It exists only while an online video is in playingVideos, follows that video's playingVideoState
    // (play, pause, seek, trim, loop, mute, volume) through Player, and is destroyed when playback is cleared.
    // Every visible YouTube/Vimeo player stays muted, so exactly one stream is audible.
    import { currentWindow, playingVideos, playingVideoState } from "../../../stores"
    import Player from "../../system/Player.svelte"

    type HostEntry = { path: string; outputId: string }

    $: hosts = (!$currentWindow ? $playingVideos.filter((video) => video.isOnline) : [])
        .map((video): HostEntry | null => {
            const outputIds = video.linkedOutputIds || []
            if (!outputIds.length) return null
            // follow the output that carries the sound (playingVideoState mutes the others)
            const audible = outputIds.find((outputId) => {
                const state = $playingVideoState[`${video.path}_${outputId}`]
                return !!state && !state.muted
            })
            return { path: video.path, outputId: audible || outputIds[0] }
        })
        .filter((entry): entry is HostEntry => !!entry)
</script>

{#if hosts.length}
    <!-- kept rendered and on screen (not display:none / visibility:hidden) so Chromium/YouTube keep playing it,
         but fully transparent and behind the app so it is never visible -->
    <div class="onlineAudioHost" data-online-audio-host aria-hidden="true">
        {#each hosts as host (host.path)}
            <div class="hostPlayer" data-online-audio-path={host.path}>
                <Player id={host.path} outputId={host.outputId} audioHost />
            </div>
        {/each}
    </div>
{/if}

<style>
    .onlineAudioHost {
        position: fixed;
        left: 0;
        bottom: 0;
        width: 160px;
        height: 90px;
        opacity: 0;
        overflow: hidden;
        pointer-events: none;
        z-index: -1;
    }
    .hostPlayer {
        position: absolute;
        inset: 0;
    }
</style>
