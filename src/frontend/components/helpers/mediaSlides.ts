import type { Item, Show, Slide, SlideData } from "../../../types/Show"

/** Full-slide box; the renderer scales these reference coordinates to each output. */
export const MEDIA_SLIDE_STYLE = "top:0px;left:0px;width:1920px;height:1080px;"

export function mediaFileLabel(path: string): string {
    if (!path || path.startsWith("data:")) return ""
    const clean = path.includes("://") ? path.split(/[?#]/)[0] : path
    const name = clean.replace(/\\/g, "/").split("/").pop() || ""
    return name.replace(/\.[^.]+$/, "")
}

/**
 * A video slide plays once with sound (like the old standalone video slides) instead of looping muted.
 */
export type PlayerSlideData = { type: "youtube" | "vimeo"; id: string; name?: string }

export function createMediaSlide(path: string, name = "", video = false, player?: PlayerSlideData, label?: string): Slide {
    const playback = video || player ? { loop: false } : {}
    return {
        // online videos are keyed by an internal id, so label them with their title
        group: label ?? (player ? player.name || name || "" : mediaFileLabel(path) || mediaFileLabel(name)),
        color: null,
        settings: {},
        notes: "",
        items: [{ type: "media", src: path, fit: "contain", style: MEDIA_SLIDE_STYLE, ...playback, ...(player ? { player } : {}) }]
    }
}

export function createAudioSlide(path: string, name = "", label?: string): Slide {
    return {
        group: label ?? (mediaFileLabel(name) || mediaFileLabel(path)),
        color: null,
        settings: {},
        notes: "",
        items: []
    }
}

export function createAudioSlideEntry(path: string, name = "", makeId: () => string, label?: string) {
    const audioId = makeId()
    const audioName = label ?? (mediaFileLabel(name) || mediaFileLabel(path))
    return {
        slide: createAudioSlide(path, name, audioName),
        layout: { audio: [audioId] } as Omit<SlideData, "id">,
        media: { [audioId]: { name: audioName, path, type: "audio" as const } }
    }
}

export function createPdfPageEntries(images: string[], pdfName: string): { slide: Slide }[] {
    const baseName = mediaFileLabel(pdfName) || pdfName || "PDF"
    return images.map((imagePath, i) => {
        const pageLabel = `${baseName} - Page ${i + 1}`
        return { slide: createMediaSlide(imagePath, pageLabel, false, undefined, pageLabel) }
    })
}

export function mediaSlideLabel(items: Item[] = []): string {
    const media = items.filter((item) => item.type === "media")
    if (media.length !== 1) return ""
    return media[0].player ? media[0].player.name || "" : mediaFileLabel(media[0].src || "")
}

/** Insert into the displayed order without modifying legacy slides used by other layouts. */
export function insertMediaSlides(show: Show, entries: { slide: Slide; layout?: Omit<SlideData, "id"> }[], index: number | undefined, makeId: () => string) {
    const slides = { ...show.slides }
    const layout: SlideData[] = []
    for (const entry of show.layouts[show.settings.activeLayout]?.slides || []) {
        const slide = slides[entry.id]
        if (!slide) continue
        if (!slide.children?.length) {
            layout.push({ ...entry })
            continue
        }
        // Only the edited layout becomes a plain list. Retain the original group for other layouts.
        const id = makeId()
        const { children, ...parent } = slide
        slides[id] = parent
        const { children: childData, ...parentData } = entry
        layout.push({ ...parentData, id })
        for (const child of children) {
            if (slides[child]) layout.push({ ...childData?.[child], id: child })
        }
    }
    const additions = entries.map((entry) => {
        const id = makeId()
        slides[id] = entry.slide
        return { ...entry.layout, id }
    })
    layout.splice(Math.max(0, Math.min(index ?? layout.length, layout.length)), 0, ...additions)
    return { slides, layout }
}
