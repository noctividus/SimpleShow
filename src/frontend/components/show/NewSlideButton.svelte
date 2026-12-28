<script lang="ts">
    import { onDestroy, tick } from "svelte"
    import { fade } from "svelte/transition"
    import { uid } from "uid"
    import { Main } from "../../../types/IPC/Main"
    import { ToMain } from "../../../types/IPC/ToMain"
    import { destroyMain, receiveToMain, requestMain, sendMain } from "../../IPC/main"
    import { newToast } from "../../utils/common"
    import { getYouTubeData } from "../drawer/player/playerHelper"
    import { imageExtensions, videoExtensions } from "../../values/extensions"
    import { addBlankSlide, addMediaFileSlides, addOnlineVideoSlide } from "../helpers/newSlideButton"
    import { slideGridItemWidth } from "../helpers/marqueeSelect"
    import { ONLINE_VIDEO_INVALID_MESSAGE, parseOnlineVideoInput } from "../helpers/onlineVideoInput"
    import Icon from "../helpers/Icon.svelte"
    import MaterialButton from "../inputs/MaterialButton.svelte"
    import MaterialTextInput from "../inputs/MaterialTextInput.svelte"

    export let showId: string
    export let layout = ""
    export let columns = 4

    let root: HTMLDivElement | null = null
    let menuOpen = false
    let openUp = false
    let alignRight = false

    $: cardWidth = slideGridItemWidth(columns)

    async function toggleMenu() {
        menuOpen = !menuOpen
        if (!menuOpen) return
        openUp = false
        alignRight = false
        await tick()
        positionMenu()
    }

    function positionMenu() {
        const menu = root?.querySelector<HTMLElement>(".newSlideMenu")
        if (!root || !menu) return
        const card = root.getBoundingClientRect()
        const menuRect = menu.getBoundingClientRect()
        openUp = card.bottom + menuRect.height > window.innerHeight - 8 && card.top - menuRect.height > 8
        alignRight = card.left + menuRect.width > window.innerWidth - 8
    }

    function closeMenu() {
        menuOpen = false
    }

    // FILE DIALOGS

    const pickId = "new_slide_" + uid()
    let pendingPick: { showId: string; layout: string; video: boolean } | null = null

    function pickFiles(video: boolean) {
        closeMenu()
        pendingPick = { showId, layout, video }
        const filter = video ? [{ name: "Video", extensions: videoExtensions }] : [{ name: "Image", extensions: imageExtensions }]
        sendMain(Main.OPEN_FILE, { channel: "MEDIA", id: pickId, filter, multiple: true })
    }

    const listenerId = receiveToMain(ToMain.OPEN_FILE2, (data) => {
        if (!pendingPick || data.id !== pickId || data.channel !== "MEDIA") return
        const pick = pendingPick
        pendingPick = null
        if (!data.files?.length) return
        addMediaFileSlides(pick.showId, pick.layout, data.files, pick.video)
    })
    onDestroy(() => destroyMain(listenerId))

    function addBlank() {
        closeMenu()
        addBlankSlide(showId, layout)
    }

    // YOUTUBE / VIMEO DIALOG

    let dialogOpen = false
    let dialogTarget: { showId: string; layout: string } | null = null
    let videoInput = ""
    let videoError = ""
    let adding = false
    let inputWrap: HTMLDivElement | null = null

    async function openVideoDialog() {
        closeMenu()
        dialogTarget = { showId, layout }
        videoInput = ""
        videoError = ""
        adding = false
        dialogOpen = true
        resetDownloadState()
        await tick()
        inputWrap?.querySelector("input")?.focus()
    }

    function closeVideoDialog() {
        if (dialogStep === "progress" && downloadId && !cancelingDownload) {
            cancelDownload()
            return
        }
        dialogOpen = false
        dialogTarget = null
        adding = false
        resetDownloadState()
    }

    $: detected = videoInput.trim() ? parseOnlineVideoInput(videoInput) : null

    type DialogStep = "url" | "confirm" | "progress"
    let dialogStep: DialogStep = "url"
    let pendingVideo: { type: "youtube" | "vimeo"; id: string } | null = null
    let pendingUrl = ""
    let pendingTitle = ""
    let downloadId = ""
    let downloadPercent: number | null = null
    let downloadStatus = "Starting download..."
    let downloadIndeterminate = true
    let cancelingDownload = false

    const progressListenerId = receiveToMain(ToMain.YOUTUBE_DOWNLOAD_PROGRESS, (data) => {
        if (!downloadId || data.downloadId !== downloadId) return
        downloadPercent = typeof data.percent === "number" ? data.percent : null
        downloadStatus = data.status || downloadStatus
        downloadIndeterminate = !!data.indeterminate || downloadPercent === null
    })
    onDestroy(() => destroyMain(progressListenerId))

    function resetDownloadState() {
        downloadId = ""
        downloadPercent = null
        downloadStatus = "Starting download..."
        downloadIndeterminate = true
        cancelingDownload = false
        pendingVideo = null
        pendingUrl = ""
        pendingTitle = ""
        dialogStep = "url"
    }

    async function submitVideo() {
        if (adding || !dialogTarget) return
        const video = parseOnlineVideoInput(videoInput)
        if (!video) {
            videoError = ONLINE_VIDEO_INVALID_MESSAGE
            return
        }
        videoError = ""
        adding = true
        const target = dialogTarget
        const rawUrl = videoInput.trim()
        try {
            if (video.type === "youtube") {
                pendingVideo = video
                pendingUrl = rawUrl.toLowerCase().startsWith("http://") || rawUrl.toLowerCase().startsWith("https://") ? rawUrl : "https://www.youtube.com/watch?v=" + video.id
                pendingTitle = ""
                try {
                    pendingTitle = (await getYouTubeData(video.id)).name || ""
                } catch {}
                dialogStep = "confirm"
                adding = false
                return
            }
            await addOnlineVideoSlide(target.showId, target.layout, video)
            closeVideoDialog()
        } finally {
            adding = false
        }
    }

    async function streamFromYouTube() {
        if (!dialogTarget || !pendingVideo) return
        const target = dialogTarget
        const video = pendingVideo
        await addOnlineVideoSlide(target.showId, target.layout, video)
        closeVideoDialog()
    }

    async function downloadYouTube() {
        if (!dialogTarget || !pendingVideo) return
        const target = dialogTarget
        const picked = await requestMain(Main.PROMPT_DOWNLOAD_YOUTUBE, { url: pendingUrl, videoId: pendingVideo.id, title: pendingTitle }, undefined, 10 * 60 * 1000)
        if (!picked || picked.canceled || !picked.destDir) {
            closeVideoDialog()
            return
        }

        downloadId = "yt_" + uid()
        downloadPercent = null
        downloadStatus = "Starting download..."
        downloadIndeterminate = true
        cancelingDownload = false
        dialogStep = "progress"

        const dl = await requestMain(
            Main.DOWNLOAD_YOUTUBE_VIDEO,
            { url: pendingUrl, videoId: pendingVideo.id, title: pendingTitle, destDir: picked.destDir, downloadId },
            undefined,
            30 * 60 * 1000
        )

        if (!dl || !dl.ok) {
            const canceled = !!dl && "canceled" in dl && dl.canceled
            closeVideoDialog()
            if (!canceled) newToast(dl?.error || "YouTube download failed")
            return
        }

        await addMediaFileSlides(target.showId, target.layout, [dl.filePath], true)
        sendMain(Main.MEDIA_TRACKS, { path: dl.filePath })
        closeVideoDialog()
        newToast("YouTube video downloaded and added to show")
    }

    function cancelDownload() {
        if (!downloadId || cancelingDownload) return
        cancelingDownload = true
        downloadStatus = "Canceling..."
        sendMain(Main.CANCEL_YOUTUBE_DOWNLOAD, { downloadId })
    }

    function onInputKeydown(e: KeyboardEvent) {
        if (e.key !== "Enter") return
        e.preventDefault()
        e.stopPropagation()
        submitVideo()
    }

    // CLOSE ON OUTSIDE CLICK / ESCAPE

    function handleWindowMouseDown(e: MouseEvent) {
        if (!menuOpen) return
        if (root && e.target instanceof Node && root.contains(e.target)) return
        closeMenu()
    }

    function handleWindowKeyDown(e: KeyboardEvent) {
        if (e.key !== "Escape") return
        if (dialogOpen) {
            e.preventDefault()
            e.stopPropagation()
            closeVideoDialog()
        } else if (menuOpen) {
            e.preventDefault()
            e.stopPropagation()
            closeMenu()
        }
    }

    // don't let typing in the dialog trigger show/slide shortcuts
    function stopKeys(e: KeyboardEvent) {
        if (e.key !== "Escape") e.stopPropagation()
    }
</script>

<svelte:window on:mousedown={handleWindowMouseDown} on:keydown={handleWindowKeyDown} />

<div class="newSlideCard" class:menuOpen bind:this={root} style="width: {cardWidth};">
    <button type="button" class="newSlideButton" aria-haspopup="menu" aria-expanded={menuOpen} title="New Slide" on:click={toggleMenu}>
        <span class="preview">
            <span class="plus"><Icon id="add" size={2.2} white /></span>
            <span class="label">New Slide</span>
        </span>
    </button>

    {#if menuOpen}
        <div class="newSlideMenu" class:openUp class:alignRight role="menu" transition:fade={{ duration: 75 }}>
            <button type="button" class="item" role="menuitem" on:click={() => pickFiles(false)}>
                <Icon id="image" size={1} right white />
                <span>Image</span>
            </button>
            <button type="button" class="item" role="menuitem" on:click={() => pickFiles(true)}>
                <Icon id="video" size={1} right white />
                <span>Video</span>
            </button>
            <button type="button" class="item" role="menuitem" on:click={openVideoDialog}>
                <Icon id="youtube" size={1} right white />
                <span>YouTube / Vimeo</span>
            </button>
            <div class="separator" />
            <button type="button" class="item" role="menuitem" on:click={addBlank}>
                <Icon id="slide" size={1} right white />
                <span>Blank Slide</span>
            </button>
        </div>
    {/if}
</div>

{#if dialogOpen}
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div class="newSlideDialog" on:mousedown|self={() => dialogStep !== "progress" && closeVideoDialog()} on:keydown={stopKeys}>
        <div class="dialogBox" role="dialog" aria-modal="true" aria-label={dialogStep === "confirm" ? "Download YouTube Video?" : dialogStep === "progress" ? "Downloading YouTube video" : "Add YouTube / Vimeo video"}>
            {#if dialogStep === "url"}
                <div class="dialogHeader">
                    <Icon id="youtube" size={1.1} right white />
                    <span>YouTube / Vimeo</span>
                    <span class="spacer" />
                    <MaterialButton icon="close" iconSize={1.2} title="Close [Esc]" on:click={closeVideoDialog} />
                </div>

                <p class="hint">Paste a YouTube or Vimeo URL, or a video ID.</p>
                <div bind:this={inputWrap} on:keydown={onInputKeydown}>
                    <MaterialTextInput label="URL or video ID" value={videoInput} placeholder="https://www.youtube.com/watch?v=... or https://vimeo.com/..." pasteBtn on:input={(e) => { videoInput = e.detail; videoError = "" }} />
                </div>

                <div class="status" class:error={!!videoError}>
                    {#if videoError}
                        {videoError}
                    {:else if detected}
                        Detected: {detected.type === "youtube" ? "YouTube" : "Vimeo"} video ({detected.id})
                    {:else if videoInput.trim()}
                        {ONLINE_VIDEO_INVALID_MESSAGE}
                    {/if}
                </div>

                <div class="dialogButtons">
                    <MaterialButton style="min-width: 100px;" on:click={closeVideoDialog}>Cancel</MaterialButton>
                    <MaterialButton variant="contained" style="min-width: 110px;" icon="add" disabled={adding || !detected} on:click={submitVideo}>{adding ? "Adding..." : "Add Slide"}</MaterialButton>
                </div>
            {:else if dialogStep === "confirm"}
                <div class="dialogHeader">
                    <Icon id="youtube" size={1.1} right white />
                    <span>Download YouTube Video?</span>
                    <span class="spacer" />
                    <MaterialButton icon="close" iconSize={1.2} title="Close [Esc]" on:click={closeVideoDialog} />
                </div>
                {#if pendingTitle}
                    <p class="videoTitle" title={pendingTitle}>{pendingTitle}</p>
                {/if}
                <p class="hint">Download to your computer for instant, ad-free offline playback, or stream from YouTube.</p>
                <div class="dialogButtons confirmButtons">
                    <button type="button" class="choiceBtn subtle" on:click={closeVideoDialog}>Cancel</button>
                    <button type="button" class="choiceBtn secondary" on:click={streamFromYouTube}>Stream from YouTube</button>
                    <button type="button" class="choiceBtn primary" on:click={downloadYouTube}>Download Video...</button>
                </div>
            {:else}
                <div class="dialogHeader">
                    <Icon id="youtube" size={1.1} right white />
                    <span>Downloading YouTube video</span>
                </div>
                <p class="videoTitle" title={pendingTitle || pendingUrl}>{pendingTitle || pendingUrl}</p>
                <div class="bar" class:indeterminate={downloadIndeterminate} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={downloadIndeterminate ? undefined : Math.round(downloadPercent || 0)}>
                    {#if downloadIndeterminate}
                        <div class="fill moving"></div>
                    {:else}
                        <div class="fill" style="width: {Math.max(0, Math.min(100, downloadPercent || 0))}%;"></div>
                    {/if}
                </div>
                <div class="progressStatus">{downloadStatus}</div>
                <div class="dialogButtons">
                    <MaterialButton variant="outlined" class="cancel" disabled={cancelingDownload} on:click={cancelDownload}>
                        {cancelingDownload ? "Canceling..." : "Cancel"}
                    </MaterialButton>
                </div>
            {/if}
        </div>
    </div>
{/if}

<style>
    .newSlideCard {
        position: relative;
        display: flex;
        padding: 2px;
        box-sizing: border-box;
    }

    .newSlideCard.menuOpen {
        z-index: 60;
    }

    .newSlideButton {
        display: flex;
        flex-direction: column;
        width: 100%;
        padding: 0;
        border: none;
        background: transparent;
        color: var(--text);
        font-family: inherit;
        cursor: pointer;
    }

    .preview {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 100%;
        aspect-ratio: 16 / 9;
        box-sizing: border-box;
        border: 2px dashed var(--primary-lighter);
        border-radius: 4px;
        background-color: rgb(255 255 255 / 0.02);
        transition:
            border-color 0.12s ease,
            background-color 0.12s ease;
    }

    .newSlideButton:hover .preview,
    .newSlideButton:focus-visible .preview,
    .menuOpen .preview {
        border-color: var(--secondary);
        background-color: rgb(255 255 255 / 0.06);
    }

    .plus {
        display: flex;
        opacity: 0.75;
    }

    .label {
        font-size: 0.85em;
        font-weight: bold;
        opacity: 0.75;
    }

    .newSlideMenu {
        position: absolute;
        top: calc(100% - 2px);
        left: 2px;
        min-width: 180px;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
        border-radius: 6px;
        box-shadow: 0 6px 20px rgb(0 0 0 / 0.45);
        padding: 6px 0;
        z-index: 70;
        display: flex;
        flex-direction: column;
    }

    .newSlideMenu.openUp {
        top: auto;
        bottom: calc(100% - 2px);
    }

    .newSlideMenu.alignRight {
        left: auto;
        right: 2px;
    }

    .item {
        display: flex;
        align-items: center;
        width: 100%;
        padding: 8px 14px;
        border: none;
        background: transparent;
        color: var(--text);
        font-family: inherit;
        font-size: 0.9em;
        text-align: start;
        white-space: nowrap;
        cursor: pointer;
    }

    .item:hover {
        background-color: var(--hover);
    }

    .separator {
        height: 1px;
        margin: 4px 0;
        background-color: var(--primary-lighter);
    }

    .newSlideDialog {
        position: fixed;
        inset: 0;
        z-index: 5000;
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: rgb(0 0 0 / 0.45);
    }

    .dialogBox {
        width: 480px;
        max-width: calc(100vw - 40px);
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 14px 18px 18px;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
        border-radius: 8px;
        box-shadow: 0 10px 30px rgb(0 0 0 / 0.5);
        color: var(--text);
    }

    .dialogHeader {
        display: flex;
        align-items: center;
        font-size: 1.05em;
        font-weight: bold;
    }

    .dialogHeader .spacer {
        flex: 1;
    }

    .hint {
        margin: 0;
        font-size: 0.88em;
        opacity: 0.75;
    }

    .status {
        min-height: 1.2em;
        font-size: 0.85em;
        opacity: 0.8;
    }

    .status.error {
        color: #ff6b6b;
        opacity: 1;
    }

    .dialogButtons {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 4px;
    }

    .videoTitle {
        margin: 0;
        font-size: 0.95em;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .confirmButtons {
        flex-wrap: wrap;
    }

    .choiceBtn {
        appearance: none;
        border-radius: 6px;
        border: 1px solid var(--primary-lighter);
        padding: 7px 12px;
        font-family: inherit;
        font-size: 0.88em;
        font-weight: 700;
        cursor: pointer;
        color: var(--text);
        background: transparent;
    }
    .choiceBtn.primary {
        background-color: #e07a38;
        border-color: rgba(255, 190, 140, 0.4);
        color: #161210;
    }
    .choiceBtn.secondary {
        background-color: var(--primary);
        border-color: var(--primary-lighter);
    }
    .choiceBtn.subtle {
        opacity: 0.8;
    }
    .choiceBtn:hover {
        filter: brightness(1.08);
    }

    .bar {
        position: relative;
        width: 100%;
        height: 18px;
        border-radius: 9px;
        background: var(--primary-lighter);
        overflow: hidden;
    }
    .fill {
        height: 100%;
        border-radius: 9px;
        background: #e07a38;
        transition: width 0.2s ease;
    }
    .fill.moving {
        position: absolute;
        width: 35%;
        animation: ytSlide 1.2s ease-in-out infinite;
    }
    @keyframes ytSlide {
        0% { left: -35%; }
        100% { left: 100%; }
    }
    .progressStatus {
        font-size: 0.88em;
        opacity: 0.85;
        min-height: 1.2em;
    }
</style>
