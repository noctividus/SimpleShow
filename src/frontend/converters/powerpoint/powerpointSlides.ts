import { uid } from "uid"
import type { ExtractedPptMediaItem } from "../../../electron/output/ppt/pptMediaExtract"
import type { Media, Slide, SlideData } from "../../../types/Show"
import { createAudioSlideEntry, createMediaSlide } from "../../components/helpers/mediaSlides"

export type BuiltSlideEntry = {
    slide: Slide
    layout?: Omit<SlideData, "id">
}

export function buildPowerpointSlideEntries(
    convertedSlides: ({ items: any[]; audios?: { path: string; name: string }[]; bgColor?: string; notes?: string; hidden?: boolean } | null)[],
    makeId: () => string = uid
): { entries: BuiltSlideEntry[]; media: { [key: string]: Media } } {
    const entries: BuiltSlideEntry[] = []
    const media: { [key: string]: Media } = {}

    for (const slide of convertedSlides) {
        if (!slide) continue

        const audios = slide.audios || []
        const hasVisualOrTextContent = (slide.items?.length || 0) > 0 || Boolean(slide.notes?.trim())
        const layoutData: Omit<SlideData, "id"> = {
            transition: { type: "none", duration: 0, easing: "linear" },
            ...(slide.hidden ? { disabled: true } : {})
        }

        // If the slide only contained audio (no text/images/notes), put the audio slide in its place.
        if (hasVisualOrTextContent || audios.length === 0) {
            entries.push({
                slide: {
                    group: "",
                    color: null,
                    settings: { color: slide.bgColor || "" },
                    notes: slide.notes || "",
                    items: slide.items || []
                },
                layout: layoutData
            })
        }

        // Give each embedded audio file its own dedicated slide right after the slide it came from.
        for (const audio of audios) {
            const audioEntry = createAudioSlideEntry(audio.path, audio.name, makeId)
            Object.assign(media, audioEntry.media)
            entries.push({
                slide: audioEntry.slide,
                layout: { ...layoutData, ...audioEntry.layout }
            })
        }
    }

    return { entries, media }
}

export function buildStrippedMediaEntries(
    items: ExtractedPptMediaItem[],
    makeId: () => string = uid
): { entries: BuiltSlideEntry[]; media: { [key: string]: Media } } {
    const entries: BuiltSlideEntry[] = []
    const media: { [key: string]: Media } = {}

    for (const item of items) {
        if (item.kind === "audio") {
            const audioEntry = createAudioSlideEntry(item.path, item.name, makeId)
            Object.assign(media, audioEntry.media)
            entries.push({ slide: audioEntry.slide, layout: audioEntry.layout })
        } else {
            entries.push({ slide: createMediaSlide(item.path, item.name, item.kind === "video") })
        }
    }

    return { entries, media }
}
