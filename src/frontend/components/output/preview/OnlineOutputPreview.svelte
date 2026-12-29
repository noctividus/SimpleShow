<script lang="ts">
    import { onDestroy, onMount } from "svelte"
    import { OUTPUT } from "../../../../types/Channels"

    export let outputId: string

    let video: HTMLVideoElement
    let stream: MediaStream | null = null
    let sourceWindowId: number | null = null
    let sourceSize = ""
    let destroyed = false
    let busy = false
    let timer: ReturnType<typeof setInterval> | null = null
    const pending = new Map<string, (data: any) => void>()
    const listenerId = "online-preview-" + Math.random().toString(36).slice(2)
    let frames = 0

    type Source = { webContentsId: number; sourceId?: string; kind: string; width: number; height: number } | null

    function requestSource(probe: boolean): Promise<Source> {
        const requestId = listenerId + "-" + Math.random().toString(36).slice(2)
        return new Promise((resolve) => {
            const timeout = setTimeout(() => {
                pending.delete(requestId)
                resolve(null)
            }, 1500)
            pending.set(requestId, (data) => {
                clearTimeout(timeout)
                pending.delete(requestId)
                resolve(data)
            })
            window.api?.send(OUTPUT, { channel: "PREVIEW_OUTPUT_SOURCE", data: { id: outputId, requestId, probe } })
        })
    }

    function stop() {
        stream?.getTracks().forEach((track) => track.stop())
        stream = null
        sourceWindowId = null
        if (video) {
            video.srcObject = null
            delete video.dataset.sourceWindow
        }
    }

    async function connect() {
        if (destroyed || busy || !window.api) return
        busy = true
        try {
            const alive = !!stream && stream.getVideoTracks().some((track) => track.readyState === "live")
            if (alive) {
                const current = await requestSource(true)
                if (destroyed) return
                if (current && current.webContentsId === sourceWindowId && current.width + "x" + current.height === sourceSize) return
                stop()
            } else {
                stop()
            }

            const source = await requestSource(false)
            if (destroyed || !source?.sourceId) return
            const next = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: {
                    mandatory: {
                        chromeMediaSource: "tab",
                        chromeMediaSourceId: source.sourceId,
                        maxFrameRate: 60,
                        minWidth: source.width,
                        maxWidth: source.width,
                        minHeight: source.height,
                        maxHeight: source.height
                    }
                } as any
            })
            if (destroyed) {
                next.getTracks().forEach((track) => track.stop())
                return
            }
            stream = next
            sourceWindowId = source.webContentsId
            sourceSize = source.width + "x" + source.height
            video.muted = true
            video.srcObject = next
            video.dataset.sourceWindow = String(source.webContentsId)
            video.dataset.sourceKind = source.kind
            await video.play().catch(() => {})
            if (!destroyed) trackFrames()
        } catch (error) {
            stop()
            console.warn("Online output preview capture failed:", error)
        } finally {
            busy = false
        }
    }

    let frameCallback = 0
    function onFrame(now: number, metadata: VideoFrameCallbackMetadata) {
        if (destroyed) return
        frames++
        video.dataset.frames = String(frames)
        const capturedAt = (metadata as VideoFrameCallbackMetadata & { captureTime?: number }).captureTime
        if (typeof capturedAt === "number") video.dataset.frameAgeMs = Math.max(0, now - capturedAt).toFixed(2)
    }
    // each connection starts a chain; ignore stale callbacks after reconnecting
    let generation = 0
    function trackFrames() {
        const current = ++generation
        const callback = (now: number, metadata: VideoFrameCallbackMetadata) => {
            if (destroyed || current !== generation) return
            onFrame(now, metadata)
            frameCallback = video.requestVideoFrameCallback(callback)
        }
        frameCallback = video.requestVideoFrameCallback(callback)
    }
    onMount(() => {
        window.api?.receive(
            OUTPUT,
            (msg: any) => {
                if (msg?.channel === "PREVIEW_OUTPUT_SOURCE") pending.get(msg.data?.requestId)?.(msg.data.source || null)
            },
            listenerId
        )
        connect()
        // follow the output if its rendering window is recreated or switches to/from a capture surface
        timer = setInterval(connect, 1000)
    })

    onDestroy(() => {
        destroyed = true
        generation++
        if (timer) clearInterval(timer)
        if (video && frameCallback) video.cancelVideoFrameCallback(frameCallback)
        window.api?.removeListener(OUTPUT, listenerId)
        pending.forEach((resolve) => resolve(null))
        pending.clear()
        stop()
    })
</script>

<video class="onlineOutputPreview" bind:this={video} muted autoplay playsinline aria-label="Live output preview"></video>

<style>
    .onlineOutputPreview {
        width: 100%;
        height: 100%;
        object-fit: contain;
        background-color: black;
        pointer-events: none;
    }
</style>
