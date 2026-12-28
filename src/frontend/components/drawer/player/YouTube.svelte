<script lang="ts">
    import { createEventDispatcher, onDestroy } from "svelte"
    import { currentWindow, focusMode } from "../../../stores"
    import { applyYouTubeCaptions } from "../../helpers/subtitleToggle"
    import { youtubePlayerOptions } from "./youtubePlayerOptions"
    import YouTubePlayer from "./YouTubePlayer.svelte"
    import { breadcrumb, runtimeLog } from "../../../utils/runtimeLog"
    import { VideoPlayer } from "../../media/video/videoPlayer"
    import { shouldMuteOnlineOutput } from "../../helpers/onlinePlayback"

    export let videoData = { paused: false, muted: true, loop: false, duration: 0 }
    export let videoTime = 0
    export let actualVideoTime = 0
    export let id
    /** playingVideos path (slide item src), used to report duration back */
    export let playbackPath = ""
    // export let outputId
    export let preview = false
    export let mirror = false
    export let scrub = false
    export let volume = 1
    /** captions on/off (off by default) */
    export let subtitlesOn = false
    /** true once playingVideoState has delivered the mute flag for this output */
    export let muteSynced = false

    // export let startAt = 0

    // <= 0.5.4
    $: id = id.includes("?list") ? id.slice(0, id.indexOf("?list")) : id
    $: id = id.slice(-11)

    // https://developers.google.com/youtube/player_parameters
    // YouTube's own controls are never shown (not at start, not on hover):
    // playback is driven by SimpleShow's media controls. See youtubePlayerOptions.ts
    const options = youtubePlayerOptions(videoData.loop)

    let dispatch = createEventDispatcher()
    let player: any | null = null
    let loaded = false
    function onReady(e) {
        player = e.detail.target

        // if (videoData.muted || (!preview && $currentWindow !== "output")) player.mute()

        loaded = true

        videoData.paused = $focusMode || scrub

        dispatch("loaded", true)
    }

    $: if (loaded) updateTime()
    let timeInterval: NodeJS.Timeout | null = null
    function updateTime() {
        if (timeInterval) clearInterval(timeInterval)
        timeInterval = setInterval(() => {
            if (!player) return
            try {
                if (player.getPlayerState() === 1) actualVideoTime = player.getCurrentTime()

                // report back to the VideoShow preview
                if (preview && !seeking) videoTime = player.getCurrentTime()
                const duration = player.getDuration()
                if (duration > 0) {
                    videoData.duration = duration
                    // main window players (editor, preview mirror) can fill a duration
                    // that metadata lookup missed, so the scrub bar is not treated as live
                    if (!$currentWindow && playbackPath) VideoPlayer.applyOnlineDuration(playbackPath, duration)
                } else if (preview && videoTime > (videoData.duration || 0)) {
                    videoData.duration = videoTime
                }
            } catch {}
        }, 250)
    }
    onDestroy(() => {
        if (timeInterval) clearInterval(timeInterval)
    })

    let seeking = false
    $: if (videoTime !== undefined) seekPlayer(videoTime)
    function seekPlayer(time: number) {
        if (!player || !loaded || seeking || Math.abs(player.getCurrentTime() - time) < (scrub ? 0.05 : 2)) return

        seeking = true
        player.seekTo(time, true)

        setTimeout(() => {
            seeking = false
        }, 500)
    }

    // pause/play state
    $: paused = videoData.paused
    $: if (player && loaded && paused !== undefined) {
        if (paused) player.pauseVideo()
        else player.playVideo()
    }

    // mute state
    $: shouldBeMuted = shouldMuteOnlineOutput({ preview, mirror, currentWindow: $currentWindow, muted: !!videoData.muted, muteSynced, playbackStarted })
    $: if (player && loaded && shouldBeMuted !== undefined) {
        if (shouldBeMuted) {
            if (!player.isMuted()) player.mute()
        } else if ($currentWindow === "output" || preview) {
            player.unMute()
        }
    }

    $: if (!id && player) player.stopVideo()

    // WIP update frontend state if changing output values directly?

    // $: if ($outputWindow && player && videoData.paused) player.seekTo(videoTime)

    // let loopStop = false
    // function change() {
    //     if (loopStop || !loaded || updating || seeking) return

    //     loopStop = true
    //     setTimeout(() => (loopStop = false), 50)

    //     // unstarted (-1), ended (0), playing (1), paused (2), buffering (3), cued (5)
    //     videoData.paused = player.getPlayerState() === 1 ? false : true
    //     if (preview) videoTime = player.getCurrentTime()
    // }

    // breadcrumbs for the runtime log: only when playback starts (not on every state change) and on errors
    let wasPlaying = false
    let playbackStarted = false
    function logStateChange(e: any) {
        const playing = e?.detail?.data === 1
        if (playing) playbackStarted = true
        if (playing && !wasPlaying && !preview && !mirror) breadcrumb("YouTube playback started: " + id + ($currentWindow === "output" ? " (output)" : ""))
        if (playing && player) applyYouTubeCaptions(player, subtitlesOn)
        wasPlaying = playing
    }
    function logPlayerError(e: any) {
        runtimeLog("ERROR", "YouTube playback error: " + id, "code " + String(e?.detail?.data ?? e?.detail ?? ""))
    }

    function ended() {
        dispatch("ended", true)
    }

    // captions: off by default. YouTube can switch captions on by itself shortly after
    // playback starts (viewer preference), so while off the "off" state is re-applied a few times.
    let captionTimers: ReturnType<typeof setTimeout>[] = []
    function clearCaptionTimers() {
        captionTimers.forEach((t) => clearTimeout(t))
        captionTimers = []
    }
    $: if (player && loaded && subtitlesOn !== undefined) scheduleCaptions(subtitlesOn)
    function scheduleCaptions(on: boolean) {
        clearCaptionTimers()
        applyYouTubeCaptions(player, on)
        const delays = on ? [300, 1000, 2500] : [500, 1500, 3000, 6000]
        delays.forEach((delay) => {
            captionTimers.push(
                setTimeout(() => {
                    if (player && subtitlesOn === on) applyYouTubeCaptions(player, on)
                }, delay)
            )
        })
    }
    onDestroy(() => clearCaptionTimers())

    // volume of this video (set from the playback volume slider), 0-1 (YouTube uses 0-100)
    let appliedVolume = -1
    $: if (player && loaded && volume !== undefined) applyVolume(volume, shouldBeMuted)
    function applyVolume(vol: number, _muted: boolean) {
        if (!player || typeof player.setVolume !== "function") return
        const target = Math.round(Math.min(1, Math.max(0, vol ?? 1)) * 100)
        if (target === appliedVolume) return
        appliedVolume = target
        try {
            player.setVolume(target)
        } catch {}
    }

    // WIP main volume channel should control player videos even though it's not connected at the moment ?
    // $: mainVol = $audioChannelsData.main?.isMuted ? 0 : ($audioChannelsData.main?.volume ?? 1)
    // $: if (!shouldBeMuted && mainVol !== undefined) updateVolume()
    // function updateVolume() {
    //     if (!player) return
    //     player.setVolume(mainVol * 100)
    // }
</script>

<div class="main" class:hide={!id}>
    {#if id}
        <!-- {#if $currentWindow === "output"} -->
        <!-- on:stateChange={change} -->
        <YouTubePlayer class="yt" videoId={id} {options} on:ready={onReady} on:end={ended} on:stateChange={logStateChange} on:error={logPlayerError} />
        <!-- {:else}
            <div style="width: 100%;height: 100%;display: flex;align-items: center;justify-content: center;">
                <Icon id="youtube" size={6} white />
            </div>
        {/if} -->
    {/if}
</div>

<style>
    /* no pointer/hover events reach the YouTube iframe, so its hover overlays never appear */
    .main {
        pointer-events: none;
    }

    .main,
    .main :global(.yt),
    .main :global(iframe) {
        height: 100%;
        width: 100%;
        pointer-events: none;
    }

    .hide :global(.yt) {
        display: none;
    }
</style>
