<script lang="ts">
    // Static cover art for a YouTube/Vimeo video in the main window (no live player, no streaming).
    import { activeProject, activeShow, playerVideos, projects } from "../../stores"
    import { _show } from "../helpers/shows"
    import { getOnlineVideoThumbnail, getOnlineVideoThumbnailFallback } from "../helpers/onlineVideoPoster"

    export let id: string
    export let style = ""

    let data: { type?: string; id?: string; name?: string; thumbnail?: string } | null = null
    $: if (!$playerVideos[id]) data = findData(id)
    function findData(key: string) {
        const showMedia: any = _show($activeShow?.id || "").get("media")?.[key]
        if (showMedia?.data) return showMedia.data
        if (showMedia?.type === "youtube" || showMedia?.type === "vimeo") return { type: showMedia.type, id: showMedia.id || showMedia.path || key, name: showMedia.name }
        return $projects[$activeProject || ""]?.shows.find((a) => (typeof $activeShow?.index === "number" ? a.index === $activeShow?.index : a.id === key))?.data || null
    }

    $: video = $playerVideos[id] || data
    $: thumbnail = getOnlineVideoThumbnail(video)

    let failedUrl = ""
    let fallbackUrl = ""
    $: if (thumbnail) fallbackUrl = ""
    $: shownUrl = fallbackUrl || thumbnail
    function onError() {
        const fallback = getOnlineVideoThumbnailFallback(shownUrl)
        if (fallback && !fallbackUrl) fallbackUrl = fallback
        else failedUrl = shownUrl
    }
    $: showImage = !!shownUrl && failedUrl !== shownUrl
</script>

<div class="poster" {style} data-online-video-poster={video?.type || ""}>
    {#if showImage}
        <img src={shownUrl} alt={video?.name || ""} draggable="false" on:error={onError} />
    {:else}
        <div class="placeholder" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="48" height="48"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
        </div>
    {/if}
</div>

<style>
    .poster {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
        pointer-events: none;
        background: #000;
    }
    img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
    }
    .placeholder {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        color: rgba(255, 255, 255, 0.45);
        background: #111;
    }
</style>
