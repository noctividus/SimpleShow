import type { Slide } from "../../../types/Show"
import { createMediaSlide } from "./mediaSlides"
import type { OnlineVideoRef } from "./onlineVideoInput"

/** Same empty slide the existing "New slide" action creates (one empty centered text box). */
export function createBlankSlide(): Slide {
    return {
        group: "",
        color: null,
        settings: {},
        notes: "",
        items: [{ style: "top:120px;left:120px;width:1680px;height:840px;", lines: [{ align: "text-align:center;", text: [{ value: "", style: "font-size:100px;color:#ffffff;" }] }] }]
    }
}

export function createOnlineVideoSlide(playerKey: string, video: OnlineVideoRef, name = ""): Slide {
    return createMediaSlide(playerKey, name, true, { type: video.type, id: video.id, name })
}

/** Find an existing playerVideos entry for this video, so the same video is reused instead of duplicated. */
export function findPlayerVideoKey(videos: { [key: string]: { type?: string; id?: string } | undefined }, video: OnlineVideoRef): string {
    return Object.keys(videos || {}).find((key) => videos[key]?.type === video.type && videos[key]?.id === video.id) || ""
}

