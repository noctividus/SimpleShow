<script lang="ts">
    import { onDestroy } from "svelte"
    import { Main } from "../../../../types/IPC/Main"
    import { sendMain } from "../../../IPC/main"
    import { media, outLocked, playerVideos, playingVideos } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import Icon from "../../helpers/Icon.svelte"
    import { getTargetVolume, MAX_MEDIA_VOLUME, setTargetVolume } from "../../helpers/playbackVolume"
    import { VideoPlayer } from "../../media/video/videoPlayer"
    import { videoSync } from "../../media/video/videoSync"
    import { areSubtitlesEnabled, subtitlesEnabled, toggleSubtitles } from "../../helpers/subtitleToggle"
    import { getExtension, getMediaType } from "../../helpers/media"
    import { formatMediaTime, getPlayerMarkers, getPlayerTimes, getRestartTime, getVolumeLabel, interpolateTime, resolvePlayerTrim } from "../../helpers/videoPlayerPanel"
    import { getScrubThumbValue } from "../../helpers/onlinePlayback"

    export let path: string
    export let outputId: string
    export let title = ""
    /** Optional: called when the title is clicked (opens the media preview). */
    export let onTitleClick: (() => void) | null = null

    // playback state
    let currentTime = 0
    let stateAt = 0
    let duration = 0
    let paused = true
    let loop = false
    let muted = false
    let isLive = false

    let syncedKey = ""
    let unsubscribe: (() => void) | null = null
    $: syncTo(path, outputId)
    function syncTo(p: string, o: string) {
        const key = p + "_" + o
        if (key === syncedKey) return
        syncedKey = key
        if (unsubscribe) unsubscribe()
        unsubscribe = null
        currentTime = 0
        stateAt = 0
        duration = 0
        paused = true
        isLive = false
        if (!p || !o) return
        unsubscribe = videoSync(p, o, (data) => {
            currentTime = Number(data.currentTime) || 0
            stateAt = Number(data.at) || 0
            if (Number.isFinite(data.duration) && data.duration > 0) duration = data.duration
            isLive = !!data.isLive
            paused = !!data.paused
            loop = !!data.loop
            muted = !!data.muted
        })
    }

    // live clock: advance the readout between state updates while playing
    let tick = 0
    let ticker: ReturnType<typeof setInterval> | null = null
    $: running = !paused && !isLive
    $: if (running && !ticker) {
        ticker = setInterval(() => tick++, 200)
    } else if (!running && ticker) {
        clearInterval(ticker)
        ticker = null
    }
    onDestroy(() => {
        if (ticker) clearInterval(ticker)
        if (unsubscribe) unsubscribe()
        if (dragSeekTimeout) clearTimeout(dragSeekTimeout)
    })

    $: liveTime = (() => {
        void tick
        return dragging ? sliderValue : interpolateTime(currentTime, stateAt, paused || isLive)
    })()

    // trim points
    $: playingEntry = ($playingVideos || []).find((v) => v.path === path && (!outputId || v.linkedOutputIds?.includes(outputId))) || ($playingVideos || []).find((v) => v.path === path)
    $: trim = resolvePlayerTrim(playingEntry, $media?.[path])

    $: times = getPlayerTimes(duration, liveTime, trim.fromTime, trim.toTime, isLive)

    let barWidth = 0
    $: markers = getPlayerMarkers(duration, trim.fromTime, trim.toTime, barWidth)

    // scrub bar
    let sliderValue = 0
    let dragging = false
    let wasPausedBeforeDrag = false
    let dragSeekTimeout: ReturnType<typeof setTimeout> | null = null
    let lastSeek: number | null = null

    function readValue(e: Event): number | null {
        const value = Number((e.currentTarget as HTMLInputElement)?.value)
        return Number.isFinite(value) ? value : null
    }

    function startDrag() {
        if (!path || $outLocked || dragging) return
        wasPausedBeforeDrag = paused
        dragging = true
        sliderValue = liveTime
        if (!paused) {
            paused = true
            VideoPlayer.pause(path, outputId)
        }
    }

    function onScrubInput(e: Event) {
        const value = readValue(e)
        if (value === null) return
        if (!dragging) startDrag()
        sliderValue = value
        if (!dragSeekTimeout) {
            dragSeekTimeout = setTimeout(() => {
                dragSeekTimeout = null
                if (dragging && path && outputId) {
                    lastSeek = sliderValue
                    VideoPlayer.seekTo(path, outputId, sliderValue)
                }
            }, 150)
        }
    }

    function endDrag(e: Event | null = null) {
        if (dragSeekTimeout) {
            clearTimeout(dragSeekTimeout)
            dragSeekTimeout = null
        }
        if (!dragging) return
        const value = e ? readValue(e) : null
        if (value !== null) sliderValue = value
        dragging = false
        currentTime = sliderValue
        stateAt = Date.now()
        if (path && outputId && lastSeek !== sliderValue) VideoPlayer.seekTo(path, outputId, sliderValue)
        lastSeek = null
        paused = wasPausedBeforeDrag
        if (path && outputId && !wasPausedBeforeDrag) VideoPlayer.play(path, outputId)
    }

    // transport
    function playPause() {
        if (!path || $outLocked) return
        if (paused) {
            paused = false
            VideoPlayer.play(path, outputId)
        } else {
            paused = true
            VideoPlayer.pause(path, outputId)
        }
    }

    function restart() {
        if (!path || !outputId || $outLocked) return
        const target = isLive ? 0 : getRestartTime(duration, trim.fromTime, trim.toTime)
        VideoPlayer.seekTo(path, outputId, target)
        currentTime = target
        stateAt = Date.now()
        sliderValue = target
        VideoPlayer.play(path, outputId)
        paused = false
    }

    function toggleLoop() {
        if (!path) return
        loop = !loop
        VideoPlayer.toggleLoop(path, outputId)
    }

    function toggleMute() {
        if (!path || $outLocked) return
        muted = !muted
        VideoPlayer.toggleMute(path, outputId)
    }

    // subtitles / captions: off by default, toggled per video for this session
    $: subtitlesOn = areSubtitlesEnabled($subtitlesEnabled, path)
    $: isOnlinePlayer = !!path && !!$playerVideos[path]
    $: isLocalVideo = !!path && !isOnlinePlayer && getMediaType(getExtension(path)) === "video"
    // embedded subtitle tracks are only read when the video is opened in the show view;
    // read them here too so the toggle can show them for background / slide videos
    let tracksRequestedFor = ""
    $: if (isLocalVideo && path !== tracksRequestedFor && $media[path]?.tracks === undefined) {
        tracksRequestedFor = path
        sendMain(Main.MEDIA_TRACKS, { path })
    }
    function toggleSubtitlesClick() {
        if (!path) return
        toggleSubtitles(path)
    }

    // volume
    let volumePercent = 100
    $: updateVolume(path, $media, $playingVideos)
    function updateVolume(_path: string, _media: any, _videos: any) {
        volumePercent = Math.round(getTargetVolume(path ? { kind: "video", path } : null) * 100)
    }
    function setVolume(value: number) {
        if (!path || $outLocked) return
        const next = Math.max(0, Math.min(MAX_MEDIA_VOLUME * 100, Math.round(value)))
        volumePercent = next
        setTargetVolume({ kind: "video", path }, next / 100)
    }
    $: volumeMax = MAX_MEDIA_VOLUME * 100
    $: volumeFill = Math.max(0, Math.min(100, (volumePercent / volumeMax) * 100))
    $: volumeLabel = getVolumeLabel(volumePercent, muted)

    $: scrubMax = duration > 0 ? duration : 0
    $: scrubValue = getScrubThumbValue(duration, liveTime, dragging, sliderValue)
    $: progress = isLive ? 0 : times.progressPercent

    $: playLabel = translateText(paused ? "media.play" : "media.pause")
    $: restartLabel = translateText("presentation_control.restart")
    $: loopLabel = translateText("media._loop")
    $: muteLabel = translateText(muted ? "actions.unmute" : "actions.mute")
    $: volumeTitle = translateText("media.volume")
    $: subtitlesLabel = "Subtitles"
</script>

<svelte:window on:mouseup={() => dragging && endDrag()} on:touchend={() => dragging && endDrag()} />

<div class="playerPanel">
    <div class="header">
        <div class="heading">
            <div class="eyebrow">VIDEO PLAYER</div>
            {#if onTitleClick}
                <button class="title" title={title} on:click={onTitleClick}>{title || "—"}</button>
            {:else}
                <div class="title" title={title}>{title || "—"}</div>
            {/if}
        </div>
        <div class="status" class:playing={!paused}>
            <span class="dot" />
            {paused ? "PAUSED" : "PLAYING"}
        </div>
    </div>

    <div class="section times">
        <div class="tile">
            <div class="label">TIME ELAPSED</div>
            <div class="readout" class:live={isLive}>{times.elapsed}</div>
        </div>
        <div class="tile">
            <div class="label">TIME REMAINING</div>
            <div class="readout accent" class:live={isLive}>{times.remaining}</div>
        </div>
    </div>

    <div class="section position">
        <div class="label">POSITION</div>
        <div class="scrub" class:hasMarkers={markers.visible} bind:clientWidth={barWidth}>
            {#if markers.visible}
                <div class="markerLabels">
                    {#each markers.markers as marker (marker.kind)}
                        <span class="markerLabel {marker.kind}" style="left: {marker.labelPercent}%;">{marker.label}</span>
                    {/each}
                </div>
            {/if}
            <div class="track">
                <div class="fill" style="width: {progress}%;" />
                {#if markers.visible}
                    <div class="outside left" style="width: {markers.inPercent}%;" />
                    <div class="outside right" style="width: {100 - markers.outPercent}%;" />
                {/if}
                <input
                    class="range"
                    type="range"
                    min="0"
                    max={scrubMax}
                    step="0.1"
                    value={scrubValue}
                    disabled={$outLocked || isLive || scrubMax <= 0}
                    aria-label="Position"
                    on:mousedown={startDrag}
                    on:touchstart={startDrag}
                    on:input={onScrubInput}
                    on:change={(e) => endDrag(e)}
                    style="--thumb: {progress}%;"
                />
                {#if markers.visible}
                    {#each markers.markers as marker (marker.kind)}
                        <span class="pin {marker.kind}" style="left: {marker.percent}%;" />
                    {/each}
                {/if}
            </div>
        </div>
        <div class="ends">
            <span>0:00</span>
            <span>{isLive ? "LIVE" : formatMediaTime(duration)}</span>
        </div>
    </div>

    <div class="section transport">
        <button class="tbtn" class:active={!paused} disabled={$outLocked} title={playLabel} on:click={playPause}>
            <Icon id={paused ? "play" : "pause"} white size={1.7} />
            <span>{playLabel}</span>
        </button>
        <button class="tbtn" disabled={$outLocked} title={restartLabel} on:click={restart}>
            <Icon id="restart" white size={1.7} />
            <span>{restartLabel}</span>
        </button>
        <button class="tbtn" class:active={loop} aria-pressed={loop} title={loopLabel + (loop ? ": " + translateText("settings.enabled") : "")} on:click={toggleLoop}>
            <Icon id="loop" white size={1.7} />
            <span>{loopLabel}</span>
        </button>
        <button class="tbtn" class:active={muted} aria-pressed={muted} disabled={$outLocked} title={muteLabel} on:click={toggleMute}>
            <Icon id={muted ? "muted" : "volume"} white size={1.7} />
            <span>{translateText("actions.mute")}</span>
        </button>
        <button class="tbtn" class:active={subtitlesOn} aria-pressed={subtitlesOn} title={subtitlesLabel + (subtitlesOn ? ": " + translateText("settings.enabled") : "")} on:click={toggleSubtitlesClick}>
            <Icon id="captions" white size={1.7} />
            <span>{subtitlesLabel}</span>
        </button>
    </div>

    <div class="section volume">
        <div class="volumeHeader">
            <span class="label">{volumeTitle.toUpperCase()}</span>
            <span class="volumeValue" class:muted>{volumeLabel}</span>
        </div>
        <input
            class="volumeRange"
            type="range"
            min="0"
            max={volumeMax}
            step="1"
            value={volumePercent}
            disabled={$outLocked}
            title="{volumeTitle}: {volumePercent}%"
            aria-label={volumeTitle}
            style="--fill: {volumeFill}%;"
            on:input={(e) => setVolume(Number(e.currentTarget.value))}
            on:change={(e) => setVolume(Number(e.currentTarget.value))}
            on:wheel={(e) => {
                if ($outLocked) return
                e.preventDefault()
                setVolume(volumePercent + (e.deltaY < 0 ? 5 : -5))
            }}
        />
    </div>
</div>

<style>
    .playerPanel {
        display: flex;
        flex-direction: column;
        width: 100%;
        box-sizing: border-box;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary);
        border-radius: 10px;
        margin: 4px 0;
        color: var(--text);
        overflow: hidden;
        text-align: left;
    }

    .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        border-bottom: 1px solid var(--primary);
    }
    .heading {
        min-width: 0;
        flex: 1;
    }
    .eyebrow {
        font-size: 0.68em;
        letter-spacing: 0.12em;
        font-weight: 600;
        opacity: 0.6;
        text-transform: uppercase;
    }
    .title {
        display: block;
        max-width: 100%;
        margin: 2px 0 0;
        padding: 0;
        border: none;
        background: none;
        color: var(--text);
        font: inherit;
        font-size: 1.35em;
        font-weight: 700;
        line-height: 1.2;
        text-align: left;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    button.title {
        cursor: pointer;
    }
    button.title:hover {
        color: var(--secondary);
    }
    button.title:focus-visible {
        outline: 2px solid var(--secondary);
        outline-offset: 2px;
    }

    .status {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--primary);
        background-color: var(--primary-darkest);
        font-size: 0.72em;
        font-weight: 700;
        letter-spacing: 0.08em;
        opacity: 0.8;
    }
    .status .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: var(--text);
        opacity: 0.5;
    }
    .status.playing {
        opacity: 1;
        color: #4cd964;
        border-color: rgba(76, 217, 100, 0.45);
        background-color: rgba(76, 217, 100, 0.12);
    }
    .status.playing .dot {
        background-color: #4cd964;
        opacity: 1;
    }

    .section {
        padding: 10px 12px;
        border-bottom: 1px solid var(--primary);
    }
    .section:last-child {
        border-bottom: none;
    }

    .label {
        font-size: 0.7em;
        font-weight: 600;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        opacity: 0.65;
    }

    .times {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
    }
    .tile {
        background-color: var(--primary);
        border: 1px solid rgba(255, 255, 255, 0.04);
        border-radius: 8px;
        padding: 8px 10px 10px;
        min-width: 0;
    }
    .readout {
        margin-top: 2px;
        font-size: 2.1em;
        font-weight: 700;
        line-height: 1.1;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
    }
    .readout.accent {
        color: var(--secondary);
    }
    .readout.live {
        font-size: 1.6em;
        letter-spacing: 0.06em;
    }

    /* position */

    .scrub {
        position: relative;
        margin-top: 6px;
    }
    .scrub.hasMarkers {
        padding-top: 18px;
    }
    .markerLabels {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 16px;
        pointer-events: none;
    }
    .markerLabel {
        position: absolute;
        top: 0;
        transform: translateX(-50%);
        font-size: 0.7em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        opacity: 0.85;
    }
    .markerLabel.out {
        color: var(--secondary);
    }

    .track {
        position: relative;
        height: 22px;
        display: flex;
        align-items: center;
    }
    .track::before {
        content: "";
        position: absolute;
        left: 0;
        right: 0;
        top: 50%;
        height: 10px;
        transform: translateY(-50%);
        border-radius: 10px;
        background-color: var(--primary-darkest);
    }
    .fill {
        position: absolute;
        left: 0;
        top: 50%;
        height: 10px;
        transform: translateY(-50%);
        border-radius: 10px;
        background-color: var(--secondary);
        pointer-events: none;
        z-index: 1;
    }
    .outside {
        position: absolute;
        top: 50%;
        height: 10px;
        transform: translateY(-50%);
        background-color: var(--primary-darker);
        opacity: 0.65;
        pointer-events: none;
        z-index: 2;
    }
    .outside.left {
        left: 0;
        border-radius: 10px 0 0 10px;
    }
    .outside.right {
        right: 0;
        border-radius: 0 10px 10px 0;
    }
    .pin {
        position: absolute;
        top: 50%;
        width: 3px;
        height: 20px;
        transform: translate(-50%, -50%);
        border-radius: 2px;
        background-color: var(--text);
        box-shadow: 0 0 0 1px var(--primary-darkest);
        pointer-events: none;
        z-index: 3;
    }
    .pin.out {
        background-color: var(--secondary);
    }
    .pin::before {
        content: "";
        position: absolute;
        top: -4px;
        left: 50%;
        width: 7px;
        height: 7px;
        transform: translateX(-50%);
        border-radius: 50%;
        background-color: inherit;
    }

    .range {
        position: relative;
        z-index: 4;
        -webkit-appearance: none;
        appearance: none;
        width: 100%;
        height: 22px;
        margin: 0;
        background: transparent;
        outline: none;
        cursor: pointer;
    }
    .range:disabled {
        cursor: default;
        opacity: 0.6;
    }
    .range::-webkit-slider-runnable-track {
        height: 22px;
        background: transparent;
    }
    .range::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 18px;
        height: 18px;
        margin-top: 2px;
        border-radius: 50%;
        background: #ffffff;
        border: 2px solid var(--secondary);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
        cursor: grab;
    }

    .ends {
        display: flex;
        justify-content: space-between;
        margin-top: 2px;
        font-size: 0.75em;
        font-variant-numeric: tabular-nums;
        opacity: 0.7;
    }

    /* transport */

    .transport {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 6px;
    }
    .tbtn {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
        min-height: 64px;
        padding: 8px 2px;
        border-radius: 8px;
        border: 1px solid var(--primary);
        background-color: var(--primary);
        color: var(--text);
        font: inherit;
        font-size: 0.78em;
        cursor: pointer;
        min-width: 0;
    }
    .tbtn span {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .tbtn:hover:not(:disabled) {
        background-color: var(--primary-darkest);
        border-color: var(--secondary);
    }
    .tbtn:focus-visible {
        outline: 2px solid var(--secondary);
        outline-offset: 1px;
    }
    .tbtn:disabled {
        opacity: 0.5;
        cursor: default;
    }
    .tbtn.active {
        background-color: var(--secondary);
        border-color: var(--secondary);
        color: #ffffff;
        font-weight: 600;
    }

    /* volume */

    .volumeHeader {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        margin-bottom: 8px;
    }
    .volumeValue {
        font-size: 0.95em;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
    }
    .volumeValue.muted {
        color: var(--secondary);
    }
    .volumeRange {
        -webkit-appearance: none;
        appearance: none;
        display: block;
        width: 100%;
        height: 12px;
        margin: 6px 0;
        border-radius: 12px;
        outline: none;
        cursor: pointer;
        background: linear-gradient(to right, var(--secondary) 0%, var(--secondary) var(--fill, 0%), var(--primary-darkest) var(--fill, 0%), var(--primary-darkest) 100%);
    }
    .volumeRange:disabled {
        opacity: 0.5;
        cursor: default;
    }
    .volumeRange::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        background: #ffffff;
        border: 2px solid var(--secondary);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
        cursor: grab;
    }
</style>
