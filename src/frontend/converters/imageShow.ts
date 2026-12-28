import { get } from "svelte/store"
import { uid } from "uid"
import type { Slide, SlideData } from "../../types/Show"
import { ShowObj } from "../classes/Show"
import { history } from "../components/helpers/history"
import { getFileName, removeExtension } from "../components/helpers/media"
import { createPdfPageEntries, insertMediaSlides } from "../components/helpers/mediaSlides"
import { checkName } from "../components/helpers/show"
import { activePage, activeShow, shows, showsCache } from "../stores"
import { beginImportProgress, finishImportProgress, isImportCanceled } from "../utils/importProgress"
import { createCategory, setTempShows } from "./importHelpers"

export function createImageShow({
    images,
    name,
    targetShowId,
    insertIndex,
    asMediaSlides,
    jobId: requestedJobId
}: {
    images: string[]
    name: string
    targetShowId?: string
    insertIndex?: number
    asMediaSlides?: boolean
    jobId?: string
}) {
    const jobId = beginImportProgress({ jobId: requestedJobId, detail: name, current: images.length, total: images.length, indeterminate: false })
    try {
        if (isImportCanceled(jobId)) return
        buildImageShow({ images, name, targetShowId, insertIndex, asMediaSlides })
    } catch (err) {
        console.error("Image/PDF import failed:", err)
    } finally {
        finishImportProgress(jobId)
    }
}

function buildImageShow({
    images,
    name,
    targetShowId,
    insertIndex,
    asMediaSlides
}: {
    images: string[]
    name: string
    targetShowId?: string
    insertIndex?: number
    asMediaSlides?: boolean
}) {
    if (asMediaSlides) {
        const entries = createPdfPageEntries(images, name)
        if (!entries.length) return

        // Append to the target open show when one is open and unlocked
        if (targetShowId && !get(shows)[targetShowId]?.locked) {
            const openShow = get(showsCache)[targetShowId]
            const activeLayout = openShow?.settings?.activeLayout
            if (openShow && activeLayout && openShow.layouts?.[activeLayout]) {
                const inserted = insertMediaSlides(openShow, entries, insertIndex, uid)
                const currentShowRef = get(activeShow)?.id === targetShowId ? get(activeShow)! : { id: targetShowId }
                history({
                    id: "slide",
                    newData: { ...inserted, media: { ...(openShow.media || {}) } },
                    location: { page: get(activePage), show: currentShowRef, layout: activeLayout }
                })
                return
            }
        }

        // Otherwise create a new show with full-slide media items in the active project
        const categoryId = createCategory("Converted", "presentation", { isArchive: true })
        const layoutId = uid()
        const showId = uid()
        const show = new ShowObj(false, categoryId, layoutId, Date.now())
        show.name = checkName(name, showId)

        const slides: { [key: string]: Slide } = {}
        const layoutShows: SlideData[] = []
        for (const entry of entries) {
            const slideId = uid()
            slides[slideId] = entry.slide
            layoutShows.push({ id: slideId })
        }
        show.slides = slides
        show.layouts[layoutId].slides = layoutShows
        setTempShows([{ id: showId, show }], { suppressFinishedToast: true })
        return
    }

    const categoryId = createCategory("Converted", "presentation", { isArchive: true })

    const layoutId = uid()
    const showId = uid()
    const show = new ShowObj(false, categoryId, layoutId, new Date().getTime())

    show.name = checkName(name, showId)

    const backgrounds: any[] = []
    const slides: { [key: string]: Slide } = {}
    const layoutShows: SlideData[] = []
    let parentSlideId: string = uid()
    images.forEach((path, i) => {
        const slideId = i === 0 ? parentSlideId : uid()
        slides[slideId] = {
            group: i === 0 ? "." : null,
            color: i === 0 ? "" : null,
            settings: {},
            notes: "",
            items: []
        }

        const backgroundId = uid()
        backgrounds.push([backgroundId, path])

        const layoutData = { background: backgroundId, mediaTransition: { type: "none", duration: 0, easing: "linear" } as const }

        if (i === 0) {
            slides[slideId].children = []
            layoutShows.push({ id: slideId, ...layoutData, children: {} })
        } else {
            slides[parentSlideId].children!.push(slideId)
            layoutShows[0].children![slideId] = layoutData
        }
    })

    show.slides = slides
    show.layouts[layoutId].slides = layoutShows

    backgrounds.forEach(([id, path]) => {
        const media = { path, name: removeExtension(getFileName(path)), videoType: "foreground" }
        show.media[id] = media
    })

    setTempShows([{ id: showId, show }], { suppressFinishedToast: true })
}
