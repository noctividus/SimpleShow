import { get } from "svelte/store"
import { media, outputs, playingAudio, playingVideos } from "../../stores"
import { AudioPlayer } from "../../audio/audioPlayer"
import { history } from "../helpers/history"
import { updateStore } from "../helpers/update"
import { _show } from "../helpers/shows"
import { VideoPlayer } from "../media/video/videoPlayer"

export type VolumeTarget = { kind: "video"; path: string } | { kind: "audio"; ids: string[] }

export const MAX_MEDIA_VOLUME = 1.25

function clampVolume(volume: number) {
    if (!Number.isFinite(volume)) return 1
    return Math.round(Math.min(MAX_MEDIA_VOLUME, Math.max(0, volume)) * 1000) / 1000
}

function audioPath(id: string) {
    return AudioPlayer.getPath(id) || id
}

/** Volume (0-1.25) of the media a playback volume slider controls. */
export function getTargetVolume(target: VolumeTarget | null): number {
    if (!target) return 1
    if (target.kind === "audio") {
        const id = target.ids[0]
        if (!id) return 1
        return get(media)[audioPath(id)]?.volume ?? get(media)[id]?.volume ?? 1
    }
    return VideoPlayer.getVolume(target.path)
}

function saveMediaVolume(path: string, volume: number) {
    if (!path) return
    updateStore("media", { keys: [path, "volume"], value: volume })
}

/** Save the volume on the slide items that play this video, so it is remembered with the slide. */
function saveSlideItemVolume(path: string, volume: number) {
    const seen = new Set<string>()
    Object.values(get(outputs)).forEach((output: any) => {
        const slide = output?.out?.slide
        if (!slide?.id || slide.id === "temp") return
        const layoutRef = slide.layout ? _show(slide.id).layouts([slide.layout]).ref()[0] || [] : []
        const slideId = layoutRef[slide.index || 0]?.id
        if (!slideId) return
        const key = slide.id + "_" + slideId
        if (seen.has(key)) return
        seen.add(key)

        const items: any[] = _show(slide.id).slides([slideId]).get()?.[0]?.items || []
        const indexes = items.map((item, i) => (item?.type === "media" && item.src === path ? i : -1)).filter((i) => i >= 0)
        if (!indexes.length) return

        history({
            id: "setItems",
            newData: { style: { key: "volume", values: indexes.map(() => volume) } },
            location: { page: "none", show: { id: slide.id }, slide: slideId, items: indexes, override: "playback_volume_" + key + "_" + indexes.join(",") } as any
        })
    })
}

/**
 * Change the volume of currently playing media and remember it:
 * videos save it on the slide item (slide videos) or the media file (backgrounds),
 * audio files, playlists and sound effects save it on the audio file.
 */
export function setTargetVolume(target: VolumeTarget | null, value: number) {
    if (!target) return
    const volume = clampVolume(value)

    if (target.kind === "audio") {
        target.ids.forEach((id) => {
            saveMediaVolume(audioPath(id), volume)
            AudioPlayer.updateVolume(id)
        })
        return
    }

    const path = target.path
    const playing = get(playingVideos).find((v) => v.path === path)

    playingVideos.update((a) => {
        a.forEach((v) => {
            if (v.path === path) v.volume = volume
        })
        return a
    })

    if (playing?.type === "item") saveSlideItemVolume(path, volume)
    else saveMediaVolume(path, volume)

    VideoPlayer.updateVolume(path)
    // push the new volume to the output windows (YouTube/Vimeo play their own sound there)
    VideoPlayer.syncState()
}

/** Audio ids currently loaded in the audio player. */
export function getPlayingAudioIds() {
    return Object.keys(get(playingAudio))
}
