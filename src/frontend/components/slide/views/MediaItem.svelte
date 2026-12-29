<script lang="ts">
    import { onDestroy } from "svelte"
    import type { Unsubscriber } from "svelte/store"
    import type { Item } from "../../../../types/Show"
    import { audioChannelsData, currentWindow, editorVideoScrub, media, outputs, playingVideoState, styles } from "../../../stores"
    import Image from "../../drawer/media/Image.svelte"
    import Player from "../../system/Player.svelte"
    import { getCropState } from "../../helpers/cropping"
    import { enableSubtitle, encodeFilePath, getExtension, getMedia, getMediaType, getThumbnailPath, mediaSize } from "../../helpers/media"
    import { subtitleLanguageToShow, subtitlesEnabled, subtitlesOnForWindow } from "../../helpers/subtitleToggle"
    import { defaultLayers } from "../../helpers/output"
    import { _show } from "../../helpers/shows"
    import { getOnlineVideoThumbnail, shouldPlayOnlineVideoItem } from "../../helpers/onlineVideoPoster"
    import { shouldStopAtOutPoint } from "../../edit/tools/videoTrim"
    import { SoftLoopSync } from "../../media/video/softLoop"
    import { clearVideoSyncState, syncVideoToAudio, videoSync } from "../../media/video/videoSync"

    export let item: Item
    export let outputId = ""
    export let slideRef: any = {}

    export let preview = false
    export let mirror = false
    export let allowMirrorAudio = false
    export let miniPreview = false
    export let edit = false
    export let cropPreviewMode = false

    // replace any media items (with unset path) to the set slide background -- if the background layer is turned off
    function getCustomPath() {
        if (!outputId || !slideRef.showId) return

        const outputStyle = $styles[$outputs[outputId]?.style || ""]
        const layers = Array.isArray(outputStyle?.layers) ? outputStyle.layers : defaultLayers
        if (layers.includes("background")) return

        const layoutRef = _show(slideRef.showId).layouts([slideRef.layoutId]).ref()[0] || []
        const layoutSlide = layoutRef[slideRef.slideIndex]
        let backgroundId = layoutSlide?.data?.background || ""
        if (!backgroundId) {
            // get from first slide if not on current slide
            backgroundId = layoutRef[0]?.data?.background || ""
        }

        const media = _show(slideRef.showId).get()?.media || {}

        mediaPath = media[backgroundId]?.path || ""
    }

    $: shouldAutoUpdate = typeof item.src === "string" && item.src.includes("NowPlayingCover")

    let updater = 0
    let updateInterval: NodeJS.Timeout | null = null
    $: if (shouldAutoUpdate && !updateInterval) {
        updateInterval = setInterval(() => (updater = Date.now()), 1000)
    }
    onDestroy(() => {
        if (updateInterval) clearInterval(updateInterval)
        if (unsubscriber) unsubscriber()

        const cleanupVideo = (el: HTMLVideoElement | null | undefined) => {
            if (!el) return
            clearVideoSyncState(el)
            try {
                el.pause()
                el.removeAttribute("src")
                el.load()
            } catch (e) {
                console.error("Error cleaning up video element:", e)
            }
        }

        if (editorPollTimer) clearInterval(editorPollTimer)
        cleanupVideo(videoElem)
        cleanupVideo(videoBlurElem)
        cleanupVideo(scrubVideo)
    })

    // LOAD MEDIA ITEM

    let mediaPath = ""

    $: bgPath = item?.src
    $: playerThumbnail = item.player ? getOnlineVideoThumbnail(item.player) : ""
    $: if (bgPath) loadMedia()
    else mediaPath = ""
    async function loadMedia() {
        if (item.type !== "media") return
        if (item.player) {
            mediaPath = item.src || ""
            return
        }

        if (typeof bgPath !== "string") return getCustomPath()

        mediaPath = bgPath
        let thumbnailPath = getThumbnailPath(mediaPath, mediaSize.slideSize)

        const media = await getMedia(bgPath, mediaSize.slideSize)
        if (!media) return

        mediaPath = media.path
        thumbnailPath = media.thumbnail

        // only load thumbnails in main preview
        // slide cards: a local video with an in point shows the frame at the in point instead of the generated thumbnail
        if (miniPreview && !$currentWindow && fromTime > 0 && getMediaType(getExtension(bgPath)) === "video") return
        if (shouldAutoUpdate || $currentWindow || (preview && !miniPreview)) return

        mediaPath = thumbnailPath
    }

    $: cropState = getCropState(item?.cropping, cropPreviewMode, item?.style)
    $: showCropOverflowPreview = cropState.showCropOverflowPreview
    $: mediaCropGeometry = cropState.mediaCropGeometry
    $: mediaContainerStyle = cropState.mediaContainerStyle
    $: flipX = item?.flipped ? -1 : 1
    $: flipY = item?.flippedY ? -1 : 1
    $: transformString = `scale(${flipX}, ${flipY})`

    $: mediaStyleString = `filter: ${item?.filter};object-fit: ${item?.fit === "blur" ? "contain" : item?.fit || "contain"};mix-blend-mode: ${item?.blend || "normal"};`
    $: mediaStyleBlurString = `position: absolute;filter: ${item?.filter || ""} blur(6px) opacity(0.3);object-fit: cover;`
    $: mediaStyleCombinedString = `${mediaCropGeometry}transform-origin: center;transform: ${transformString};${edit ? "pointer-events: none;" : ""}`
    $: mediaOverflowPreviewStyle = `position: absolute;width: 100%;height: 100%;left: 0;top: 0;opacity: 0.35;pointer-events: none;transform-origin: center;transform: ${transformString};`

    // VIDEO UPDATE

    let videoElem: HTMLVideoElement | null = null
    let videoBlurElem: HTMLVideoElement | null = null

    let unsubscriber: Unsubscriber | null = null
    let lastSyncedTime: number | null = null

    let softLoopVideo: HTMLVideoElement | null = null
    let softLoopOpacity = 0
    let videoTime = 0
    let isPaused = false

    $: updateVideoSync(bgPath, outputId)
    function updateVideoSync(path: string | undefined, outputId: string) {
        if (unsubscriber) {
            unsubscriber()
            unsubscriber = null
        }
        lastSyncedTime = null
        clearVideoSyncState(videoElem)
        clearVideoSyncState(videoBlurElem)
        clearVideoSyncState(softLoopVideo)

        if (!path || !outputId) return

        unsubscriber = videoSync(path, outputId, (data) => {
            if (!videoElem) return

            const isSoftLoop = !!(data.softLoop && data.softLoop > 0)
            const rate = playbackRate
            let clockNow = data.currentTime
            if (clockNow !== undefined && data.at && !data.paused) {
                clockNow += (Math.max(0, Date.now() - data.at) / 1000) * rate
                if (data.loop && data.duration > 0) clockNow %= data.duration
            }
            syncVideoToAudio(videoElem, clockNow, lastSyncedTime, isSoftLoop, rate, data.isFadingOut, data.paused)
            syncVideoToAudio(videoBlurElem, clockNow, lastSyncedTime, isSoftLoop, rate, data.isFadingOut, data.paused)
            if (clockNow !== undefined) {
                lastSyncedTime = clockNow
                videoTime = clockNow
            }

            if (data.softLoop !== undefined) softLoopValue = data.softLoop
            if (data.softLoopOpacity !== undefined) softLoopOpacity = data.softLoopOpacity
            softLoopAudioTime = data.currentTime
            isPaused = !!data.paused

            if (data.paused && !videoElem.paused) {
                videoElem.pause()
                videoBlurElem?.pause()
            } else if (!data.paused && videoElem.paused) {
                videoElem.play()?.catch(() => {})
                videoBlurElem?.play()?.catch(() => {})
            }
        })
    }


    $: playbackRate = item.speed ?? (Number($media[mediaPath]?.speed) || 1)
    let _lastAppliedRate = 1
    $: if (playbackRate !== _lastAppliedRate) {
        _lastAppliedRate = playbackRate
        if (videoElem) videoElem.playbackRate = playbackRate
        if (videoBlurElem) videoBlurElem.playbackRate = playbackRate
        if (softLoopVideo) softLoopVideo.playbackRate = playbackRate
    }

    $: shouldLoop = item.loop !== false

    // slide card thumbnail of a local video with an in point: hold the frame at the in point
    $: showInPointFrame = miniPreview && !$currentWindow && !outputId && fromTime > 0
    $: if (videoElem && showInPointFrame) seekScrub(videoElem, fromTime)

    // subtitles are off by default; the right-bar "Subtitles" button turns them on
    $: subtitleTracks = $media[mediaPath]?.tracks || (bgPath ? $media[bgPath]?.tracks : undefined) || []
    $: itemSubtitlesOn = subtitlesOnForWindow($currentWindow, $subtitlesEnabled, $playingVideoState, bgPath, outputId) || (!!mediaPath && mediaPath !== bgPath && subtitlesOnForWindow($currentWindow, $subtitlesEnabled, $playingVideoState, mediaPath, outputId))
    $: itemSubtitle = subtitleLanguageToShow(itemSubtitlesOn, { subtitle: $media[mediaPath]?.subtitle ?? (bgPath ? $media[bgPath]?.subtitle : undefined), tracks: subtitleTracks })
    $: if (videoElem && (itemSubtitle !== undefined || subtitleTracks)) applyItemSubtitles(videoElem, itemSubtitle)
    function applyItemSubtitles(video: HTMLVideoElement, language: string) {
        // tracks load asynchronously, so apply now and again shortly after
        enableSubtitle(video, language || "")
        setTimeout(() => videoElem && enableSubtitle(videoElem, itemSubtitle || ""), 50)
    }

    // YouTube/Vimeo slide items: live player in the slide editor, output windows and the top-right
    // preview; static cover art on idle slide cards in the show sequence
    $: playOnlineVideo = shouldPlayOnlineVideoItem({ outputId, currentWindow: $currentWindow, edit, preview, miniPreview })

    // Slide editor: scrub frame and audition playback (VideoTrim) for local videos, YouTube, and Vimeo
    $: isEditorVideo = edit && !$currentWindow && !item.player && getMediaType(getExtension(item?.src || mediaPath)) === "video"
    $: isThisEditorScrub = edit && !$currentWindow && !!item?.src && $editorVideoScrub?.src === item.src
    $: scrubTime = isThisEditorScrub ? $editorVideoScrub!.time : null
    $: editorPlaying = isThisEditorScrub && !!$editorVideoScrub?.playing
    $: editorMuted = isThisEditorScrub ? !!$editorVideoScrub?.muted : false
    $: editorSeekSeq = isThisEditorScrub ? ($editorVideoScrub?.seekSeq ?? 0) : 0
    $: editVolume = Math.min(1, Math.max(0, ($audioChannelsData.main?.volume ?? 1) * (item?.volume ?? $media[mediaPath]?.volume ?? 1)))

    // Online video player in slide editor
    let editPlayerData = { muted: true, paused: true, loop: false, duration: 0 }
    let editPlayerTime = 0
    let editPlayerActualTime = 0
    let lastOnlineSeekSeq = -1
    $: if (item.player && playOnlineVideo && edit && !$currentWindow) {
        const nextPaused = !editorPlaying
        const nextMuted = !editorPlaying || editorMuted
        if (editPlayerData.paused !== nextPaused || editPlayerData.muted !== nextMuted) {
            editPlayerData = { ...editPlayerData, paused: nextPaused, muted: nextMuted }
        }
        if (!editorPlaying) {
            editPlayerTime = scrubTime ?? fromTime ?? 0
            lastOnlineSeekSeq = editorSeekSeq
        } else if (editorSeekSeq !== lastOnlineSeekSeq && scrubTime !== null) {
            lastOnlineSeekSeq = editorSeekSeq
            editPlayerTime = scrubTime
        }
    }
    $: if (item.player && edit && !$currentWindow && isThisEditorScrub) {
        const dur = editPlayerData.duration || 0
        if (dur > 0 && ($editorVideoScrub?.duration || 0) <= 0) {
            editorVideoScrub.update((cur) => (cur && cur.src === item.src ? { ...cur, duration: dur } : cur))
        }
        if (editorPlaying && Number.isFinite(editPlayerActualTime) && editPlayerActualTime >= 0) {
            if (shouldStopAtOutPoint(editPlayerActualTime, toTime, dur)) {
                const stopAt = toTime > 0 ? toTime : dur
                editorVideoScrub.update((cur) => (cur && cur.src === item.src ? { ...cur, playing: false, time: stopAt, currentTime: stopAt } : cur))
            } else if (Math.abs(($editorVideoScrub?.currentTime ?? -1) - editPlayerActualTime) >= 0.05) {
                editorVideoScrub.update((cur) => (cur && cur.src === item.src ? { ...cur, currentTime: editPlayerActualTime } : cur))
            }
        }
    }

    // Local video player in slide editor
    let scrubVideo: HTMLVideoElement | null = null
    let lastLocalSeekSeq = -1
    let editorPollTimer: ReturnType<typeof setInterval> | null = null
    function seekScrub(video: HTMLVideoElement | null, time: number | null) {
        if (!video || time === null) return
        if (video.readyState < 1) return
        try {
            if (Math.abs(video.currentTime - time) > 0.02) video.currentTime = time
        } catch {}
    }
    function syncLocalEditorPlayback() {
        if (!scrubVideo || !isEditorVideo) return
        scrubVideo.volume = editVolume
        if (editorPlaying) {
            scrubVideo.muted = editorMuted
            if (editorSeekSeq !== lastLocalSeekSeq && scrubTime !== null) {
                lastLocalSeekSeq = editorSeekSeq
                seekScrub(scrubVideo, scrubTime)
            }
            if (scrubVideo.paused) scrubVideo.play().catch(() => {})
            if (!editorPollTimer) {
                editorPollTimer = setInterval(() => {
                    if (!scrubVideo || !editorPlaying || !item?.src) return
                    const curTime = scrubVideo.currentTime || 0
                    const dur = Number.isFinite(scrubVideo.duration) ? scrubVideo.duration : 0
                    if (shouldStopAtOutPoint(curTime, toTime, dur)) {
                        const stopAt = toTime > 0 ? toTime : dur
                        scrubVideo.pause()
                        seekScrub(scrubVideo, stopAt)
                        editorVideoScrub.update((cur) => (cur && cur.src === item.src ? { ...cur, playing: false, time: stopAt, currentTime: stopAt } : cur))
                        return
                    }
                    editorVideoScrub.update((cur) => (cur && cur.src === item.src ? { ...cur, currentTime: curTime, duration: dur > 0 ? dur : cur.duration } : cur))
                }, 80)
            }
        } else {
            if (editorPollTimer) {
                clearInterval(editorPollTimer)
                editorPollTimer = null
            }
            scrubVideo.muted = true
            if (!scrubVideo.paused) scrubVideo.pause()
            lastLocalSeekSeq = editorSeekSeq
            seekScrub(scrubVideo, scrubTime ?? fromTime ?? 0)
        }
    }
    $: if (isEditorVideo && scrubVideo) {
        void editorPlaying
        void editorMuted
        void editVolume
        void editorSeekSeq
        void scrubTime
        void fromTime
        syncLocalEditorPlayback()
    }
    $: if (!isEditorVideo && editorPollTimer) {
        clearInterval(editorPollTimer)
        editorPollTimer = null
    }

    // Soft loop

    $: softLoopValue = $media[mediaPath]?.softLoop ?? 0
    $: fromTime = item.fromTime ?? $media[mediaPath]?.fromTime ?? 0
    $: toTime = item.toTime ?? $media[mediaPath]?.toTime ?? 0

    const softLoopSync = new SoftLoopSync()
    onDestroy(() => softLoopSync.destroy())

    let softLoopAudioTime: number | undefined
    $: effectiveSoftLoopOpacity = softLoopSync.update(softLoopOpacity, videoTime, fromTime, softLoopValue, videoElem, softLoopVideo, isPaused, toTime, softLoopAudioTime)
</script>

{#if mediaPath}
    {#if showCropOverflowPreview}
        <Image style="{mediaStyleString}{mediaOverflowPreviewStyle}" src={mediaPath} {updater} alt="" transition={false} />
    {/if}

    <div class="mediaContainer" style={mediaContainerStyle}>
        {#if isEditorVideo}
            <video
                class="scrubPreview"
                bind:this={scrubVideo}
                src={encodeFilePath(item.src || mediaPath)}
                style="{mediaStyleString}{mediaStyleCombinedString}"
                muted={!editorPlaying || editorMuted}
                preload="auto"
                on:loadedmetadata={() => {
                    if (scrubVideo && Number.isFinite(scrubVideo.duration) && scrubVideo.duration > 0 && isThisEditorScrub) {
                        editorVideoScrub.update((cur) => (cur && cur.src === item.src ? { ...cur, duration: scrubVideo?.duration } : cur))
                    }
                    seekScrub(scrubVideo, scrubTime ?? fromTime ?? 0)
                    syncLocalEditorPlayback()
                }}
                on:ended={() => {
                    if (isThisEditorScrub) editorVideoScrub.update((cur) => (cur && cur.src === item.src ? { ...cur, playing: false } : cur))
                }}
            />
        {/if}
        {#if item.player}
            {#if playOnlineVideo && edit && !$currentWindow}
                <div class="playerItem" style="{mediaStyleCombinedString}pointer-events: none;">
                    <Player id={item.src || ""} scrub bind:videoTime={editPlayerTime} bind:actualVideoTime={editPlayerActualTime} bind:videoData={editPlayerData} volume={editVolume} />
                </div>
            {:else if playOnlineVideo}
                <div class="playerItem" style="{mediaStyleCombinedString}">
                    <Player id={item.src || ""} {outputId} preview={!outputId} {mirror} {allowMirrorAudio} />
                </div>
            {:else}
                <Image style="{mediaStyleString}{mediaStyleCombinedString}" src={playerThumbnail} {updater} alt="" transition={false} />
            {/if}
        {:else if ($currentWindow || preview) && getMediaType(getExtension(mediaPath)) === "video"}
            {#if item.fit === "blur"}
                <video bind:this={videoBlurElem} src={encodeFilePath(mediaPath)} style="{mediaStyleBlurString}{mediaStyleCombinedString}" muted autoplay loop={shouldLoop} />
            {/if}
            {@const itemVol = item.volume ?? $media[mediaPath]?.volume ?? 1}
            {@const mainVol = ($audioChannelsData.main?.volume ?? 1) * itemVol}
            <video bind:this={videoElem} src={encodeFilePath(mediaPath)} style="{mediaStyleString}{mediaStyleCombinedString}" muted volume={mainVol} autoplay={!showInPointFrame} loop={shouldLoop} preload="auto" on:loadedmetadata={() => {
                    if (videoElem && showInPointFrame) seekScrub(videoElem, fromTime)
                    if (videoElem) enableSubtitle(videoElem, itemSubtitle || "")
                }}>
                {#each subtitleTracks as track}
                    <track label={track.name} srclang={track.lang} kind="subtitles" default={false} src="data:text/vtt;charset=utf-8,{encodeURIComponent(track.vtt)}" />
                {/each}
            </video>

            {#if softLoopValue > 0 && shouldLoop}
                <video bind:this={softLoopVideo} src={encodeFilePath(mediaPath)} style="{mediaStyleString}{mediaStyleCombinedString} position: absolute;top: 0;left: 0;transition: 0.2s opacity;opacity: {effectiveSoftLoopOpacity};pointer-events: none;" muted loop={shouldLoop} />
            {/if}
        {:else}
            <!-- WIP image flashes when loading new image (when changing slides with the same image) -->
            <!-- TODO: use custom transition... -->
            {#if item.fit === "blur"}
                <Image style="{mediaStyleBlurString}{mediaStyleCombinedString}" src={mediaPath} {updater} alt="" transition={!edit && !miniPreview && item.actions?.transition?.type !== "none" ? item.actions?.transition?.duration || false : false} />
            {/if}
            <Image style="{mediaStyleString}{mediaStyleCombinedString}" src={mediaPath} {updater} alt="" transition={!edit && !miniPreview && item.actions?.transition?.type !== "none" ? item.actions?.transition?.duration || false : false} />
        {/if}
    </div>
{/if}

<style>
    .playerItem {
        width: 100%;
        height: 100%;
    }
    .scrubPreview {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 1;
    }
</style>
