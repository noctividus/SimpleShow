<script lang="ts">
    import { onDestroy } from "svelte"
    import type { Slide, SlideData, Show } from "../../../types/Show"
    import { AudioPlayer } from "../../audio/audioPlayer"
    import { media, playingAudio, playingVideoState } from "../../stores"
    import { getVimeoData, getYouTubeData } from "../drawer/player/playerHelper"
    import { VideoPlayer } from "../media/video/videoPlayer"
    import { getMediaTiming, getSlideMediaLabels, getSlideMediaSource, getSlidePlaybackSnapshot } from "../helpers/slideMediaDuration"

    export let slide: Slide
    export let layoutSlide: SlideData
    export let show: Show
    /** "left" renders "in to out", "right" renders "total Total" / "remaining Remaining" */
    export let side: "left" | "right" = "left"

    $: source = getSlideMediaSource(slide, layoutSlide, show?.media, $media)

    // duration discovered before playback (cached by the players)
    let probedDuration = 0
    let probedKey = ""
    $: probeKey = source ? source.kind + "|" + source.path + "|" + (source.player?.id || "") : ""
    $: if (probeKey !== probedKey) {
        probedKey = probeKey
        probedDuration = 0
        if (source) probeDuration(source, probeKey)
    }
    async function probeDuration(src: NonNullable<typeof source>, key: string) {
        let value = 0
        try {
            if (src.player) {
                const data = src.player.type === "vimeo" ? await getVimeoData(src.player.id) : await getYouTubeData(src.player.id)
                value = Number(data?.duration) || 0
            } else if (src.kind === "audio") {
                value = Number(await AudioPlayer.getDuration(src.path)) || 0
            } else {
                value = Number(await VideoPlayer.getDuration(src.path)) || 0
            }
        } catch {
            value = 0
        }
        if (key === probedKey && Number.isFinite(value) && value > 0) probedDuration = value
    }

    // live playback: re-read on every store update and on every tick while playing
    let tick = 0
    $: playback = readPlayback(source, $playingVideoState, $playingAudio, tick)
    function readPlayback(src: typeof source, videoStates: typeof $playingVideoState, audioPlaying: typeof $playingAudio, _tick: number) {
        return getSlidePlaybackSnapshot(src, videoStates, audioPlaying as any)
    }
    $: isPlaying = playback.playing

    // tick while this slide's media is playing (audio position changes without store updates,
    // and the countdown should advance smoothly between video state updates)
    let ticker: ReturnType<typeof setInterval> | null = null
    // started/stopped through functions so the reactive statement doesn't count as writing "tick"
    // (that would make a playback -> tick -> isPlaying -> playback cycle)
    function startTicker() {
        if (!ticker) ticker = setInterval(() => tick++, 200)
    }
    function stopTicker() {
        if (ticker) clearInterval(ticker)
        ticker = null
    }
    $: if (isPlaying) startTicker()
    else stopTicker()
    onDestroy(() => {
        stopTicker()
    })

    $: playbackDuration = playback.duration
    $: duration = probedDuration > 0 ? probedDuration : Number.isFinite(playbackDuration) && playbackDuration > 0 ? playbackDuration : 0
    $: timing = source ? getMediaTiming(duration, source.fromTime, source.toTime) : null
    $: labels = getSlideMediaLabels(timing, { playing: isPlaying, currentTime: isPlaying ? playback.currentTime : undefined })
</script>

{#if labels}
    <span class="mediaDuration {side}" class:playing={labels.playing} data-title={labels.left + "  " + labels.right}>{side === "left" ? labels.left : labels.right}</span>
{/if}

<style>
    .mediaDuration {
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
        font-weight: normal;
        opacity: 0.8;
        font-size: 0.95em;
    }
    .mediaDuration.left {
        margin-inline-start: 6px;
    }
    .mediaDuration.right {
        margin-inline-start: 6px;
        text-align: right;
    }
    .mediaDuration.playing {
        opacity: 1;
    }
</style>
