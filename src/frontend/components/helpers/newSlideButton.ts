import { get } from "svelte/store"
import { uid } from "uid"
import type { Show, Slide } from "../../../types/Show"
import { playerVideos, shows, showsCache } from "../../stores"
import { getVimeoData, getYouTubeData } from "../drawer/player/playerHelper"
import { clone } from "./array"
import { history } from "./history"
import { createMediaSlide, insertMediaSlides } from "./mediaSlides"
import { convertHeicPaths } from "./heicMedia"
import { createBlankSlide, createOnlineVideoSlide, findPlayerVideoKey } from "./newSlideHelpers"

import { loadShows } from "./setShow"
import type { OnlineVideoRef } from "./onlineVideoInput"

export { createBlankSlide, createOnlineVideoSlide, findPlayerVideoKey }

export type NewSlideEntry = { slide: Slide }

/**
 * Append slides to the end of a show's displayed layout, as one undoable history step.
 * Uses the same slide shape as dropping media files into the show.
 */
export async function appendSlidesToShow(showId: string, layoutId: string, entries: NewSlideEntry[]): Promise<string[]> {
    if (!showId || !entries.length) return []
    if (get(shows)[showId]?.locked) return []

    if (!get(showsCache)[showId]) await loadShows([showId])
    const show: Show | undefined = clone(get(showsCache)[showId])
    if (!show || show.locked) return []

    const layout = layoutId || show.settings?.activeLayout
    if (!layout || !show.layouts?.[layout]) return []

    // insertMediaSlides works on the active layout; point a copy at the displayed layout.
    const target: Show = { ...show, settings: { ...show.settings, activeLayout: layout } }
    const createdIds: string[] = []
    const result = insertMediaSlides(target, entries, undefined, () => {
        const id = uid()
        createdIds.push(id)
        return id
    })

    history({
        id: "slide",
        oldData: { slides: show.slides, layout: show.layouts[layout]?.slides || [], media: show.media || {} },
        newData: { slides: result.slides, layout: result.layout, media: show.media || {} },
        location: { page: "show", show: { id: showId }, layout }
    })

    // ids created while flattening legacy slide groups come first; the added slides are the last entries.length ids
    return createdIds.slice(createdIds.length - entries.length)
}

export async function addMediaFileSlides(showId: string, layoutId: string, paths: string[], video: boolean): Promise<string[]> {
    // HEIC images are converted to JPEG so they can be displayed.
    const resolvedPaths = await convertHeicPaths((paths || []).filter(Boolean))
    const entries = resolvedPaths.map((path) => ({ slide: createMediaSlide(path, "", video) }))
    return appendSlidesToShow(showId, layoutId, entries)
}

export async function addBlankSlide(showId: string, layoutId: string): Promise<string[]> {
    return appendSlidesToShow(showId, layoutId, [{ slide: createBlankSlide() }])
}

/** Add (or reuse) the video in playerVideos and append a slide that plays it at the end of the show. */
export async function addOnlineVideoSlide(showId: string, layoutId: string, video: OnlineVideoRef): Promise<string[]> {
    let key = findPlayerVideoKey(get(playerVideos), video)
    let name = key ? get(playerVideos)[key]?.name || "" : ""

    if (!key) {
        try {
            name = video.type === "youtube" ? (await getYouTubeData(video.id)).name : (await getVimeoData(video.id)).name
        } catch {
            name = ""
        }
        // another entry may have been added while the title was loading
        key = findPlayerVideoKey(get(playerVideos), video)
        if (key) {
            name = get(playerVideos)[key]?.name || name
        } else {
            key = uid()
            const newKey = key
            playerVideos.update((all) => {
                all[newKey] = { id: video.id, name, type: video.type }
                return all
            })
        }
    }

    return appendSlidesToShow(showId, layoutId, [{ slide: createOnlineVideoSlide(key, video, name) }])
}
