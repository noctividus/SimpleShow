<script lang="ts">
    import { onDestroy } from "svelte"
    import { activeProject, activeShow, currentWindow, playerVideos, playingVideoState, projects, showsCache } from "../../stores"
    import { subtitlesEnabled, subtitlesOnForWindow } from "../helpers/subtitleToggle"
    import Vimeo from "../drawer/player/Vimeo.svelte"
    import YouTube from "../drawer/player/YouTube.svelte"
    import { _show } from "../helpers/shows"
    import { videoSync } from "../media/video/videoSync"
    import { shouldShowOnlineVideoPoster } from "../helpers/onlineVideoPoster"
    import OnlineVideoPoster from "./OnlineVideoPoster.svelte"

    export let id: string
    export let outputId = ""
    export let preview = false
    export let mirror = false
    /** true only for the dedicated main-window OnlineAudioHost */
    export let audioHost = false
    // slide editor scrubbing: seek exactly to videoTime, even for small moves
    export let scrub = false
    // idle slide cards in the show sequence: static cover art instead of a live YouTube/Vimeo player
    export let poster = false

    let data: { type: "youtube" | "vimeo"; id: string; name?: string } | null = null
    $: if (!$playerVideos[id]) getProjectData()
    function getProjectData() {
        const showMedia = _show($activeShow?.id || "").get("media")?.[id]
        if ((showMedia as any)?.data) data = (showMedia as any).data
        else if (showMedia?.type === "youtube" || showMedia?.type === "vimeo") data = { type: showMedia.type, id: showMedia.id || showMedia.path || id, name: showMedia.name }
        else data = $projects[$activeProject || ""]?.shows.find((a) => (typeof $activeShow?.index === "number" ? a.index === $activeShow?.index : a.id === id))?.data || null
    }

    // Output windows do not receive playerVideos, and activeShow is unset there, so fall back to the
    // slide item's own player data stored in the synced shows cache. Otherwise the output stays black.
    $: video = $playerVideos[id] || data || findSlidePlayerData($showsCache, id)

    function findSlidePlayerData(cache: any, key: string) {
        if (!key || !cache) return null
        for (const show of Object.values(cache) as any[]) {
            const media = show?.media?.[key]
            if (media?.data?.type === "youtube" || media?.data?.type === "vimeo") return media.data
            if (media?.type === "youtube" || media?.type === "vimeo") return { type: media.type, id: media.id || media.path || key, name: media.name }
            for (const slide of Object.values(show?.slides || {}) as any[]) {
                for (const item of slide?.items || []) {
                    if (item?.src === key && (item.player?.type === "youtube" || item.player?.type === "vimeo")) return item.player
                }
            }
        }
        return null
    }

    // YouTube/Vimeo captions are off by default; the right-bar "Subtitles" button turns them on
    $: subtitlesOn = subtitlesOnForWindow($currentWindow, $subtitlesEnabled, $playingVideoState, id, outputId)

    export let videoData = { muted: true, paused: false, loop: false, duration: 0 }
    export let videoTime = 0

    // TODO: looping player videos does not work!

    export let actualVideoTime = 0
    export let volume = 1
    let lastLive: { time: number; at: number } | null = null
    let muteSynced = false

    let unsubscribe: (() => void) | null = null
    $: if (id && outputId) {
        unsubscribe?.()
        actualVideoTime = 0
        lastLive = null
        muteSynced = false
        unsubscribe = videoSync(id, outputId, (data) => {
            if (!video) return

            if (data.currentTime !== undefined) {
                if (data.isLive) {
                    const now = performance.now()
                    if (lastLive) {
                        const expected = lastLive.time + (data.paused ? 0 : (now - lastLive.at) / 1000)
                        if (Math.abs(data.currentTime - expected) > 1.5) videoTime = data.currentTime
                    }
                    lastLive = { time: data.currentTime, at: now }
                } else if (Math.abs(actualVideoTime - data.currentTime) > (audioHost ? 0.35 : data.paused ? 0.5 : 2)) {
                    // update video time if significant difference
                    videoTime = data.currentTime
                }
            }

            if (videoData.loop !== data.loop) videoData.loop = data.loop
            if (videoData.paused !== data.paused) videoData.paused = data.paused
            muteSynced = true
            if (videoData.muted !== data.muted) videoData.muted = data.muted
            if (data.volume !== undefined && volume !== data.volume) volume = data.volume
        })
    }

    onDestroy(() => {
        unsubscribe?.()
    })
</script>

{#if shouldShowOnlineVideoPoster($currentWindow, poster) && (video?.type === "youtube" || video?.type === "vimeo")}
    <!-- idle slide card (or PDF export): static cover art instead of a live YouTube/Vimeo player.
         The slide editor, the top-right preview and the output windows play the live player. -->
    <OnlineVideoPoster {id} />
{:else if video?.type === "youtube"}
    {#key video.id}
        <YouTube id={video.id} playbackPath={id} {subtitlesOn} {muteSynced} bind:videoData bind:videoTime bind:actualVideoTime {preview} {mirror} {audioHost} {scrub} {volume} on:loaded on:ended />
    {/key}
{:else if video?.type === "vimeo"}
    {#key video.id}
        <Vimeo id={video.id} {subtitlesOn} {muteSynced} bind:videoData bind:videoTime bind:actualVideoTime {preview} {mirror} {audioHost} {scrub} {volume} on:loaded />
    {/key}
{/if}
