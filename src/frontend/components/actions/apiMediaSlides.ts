import { get } from "svelte/store"
import { uid } from "uid"
import { ShowObj } from "../../classes/Show"
import type { ProjectShowRef } from "../../../types/Projects"
import type { Show, Slide } from "../../../types/Show"
import { activeProject, activeShow, projects, shows, showsCache } from "../../stores"
import { clone } from "../helpers/array"
import { history } from "../helpers/history"
import { createMediaSlide, insertMediaSlides } from "../helpers/mediaSlides"
import { checkName, getGlobalGroup } from "../helpers/show"
import { loadShows } from "../helpers/setShow"
import { getGlobalGroupName } from "../show/tools/groups"
import { imageExtensions, videoExtensions } from "../../values/extensions"
import { collectMediaInputs, extensionOf, type FailedMedia, fileUrlToPath, findProjectSectionEnd, findSlideSectionEnd, isTrue, readInsertIndex, type AddMediaSlidesRequest } from "./mediaSlidePlacement"

type Result = { ok: boolean; error?: string; showId?: string; showName?: string; created?: boolean; addedCount: number; slideIds: string[]; failed: FailedMedia[]; insertIndex?: number; section?: string | null; projectId?: string; projectIndex?: number }

const fail = (error: string, failed: FailedMedia[] = []): Result => ({ ok: false, error, addedCount: 0, slideIds: [], failed })

const sameName = (a: unknown, b: unknown) => typeof a === "string" && typeof b === "string" && a.trim().toLowerCase() === b.trim().toLowerCase()

function findShowByName(name: string): string {
    const list = Object.entries(get(shows) || {}).filter(([, show]: any) => !show?.deleted)
    return list.find(([, show]: any) => show?.name === name)?.[0] || list.find(([, show]: any) => sameName(show?.name, name))?.[0] || ""
}

function findProject(data: AddMediaSlidesRequest): { id: string; error?: string } {
    const all = get(projects) || {}
    if (data.projectId) return all[data.projectId] ? { id: data.projectId } : { id: "", error: `Project not found: ${data.projectId}` }
    if (data.projectName) {
        const list = Object.entries(all).filter(([, project]: any) => !project?.deleted)
        const id = list.find(([, project]: any) => project?.name === data.projectName)?.[0] || list.find(([, project]: any) => sameName(project?.name, data.projectName))?.[0]
        return id ? { id } : { id: "", error: `Project not found: ${data.projectName}` }
    }
    return { id: "" }
}

/** Add a show to a project, at the end of the named project section when one is given (creating that section if missing). */
function addShowToProject(projectId: string, showId: string, section?: string): number {
    let placedAt = -1
    projects.update((all) => {
        const project = all[projectId]
        if (!project) return all
        const items: ProjectShowRef[] = [...(project.shows || [])]
        const existing = items.findIndex((item) => item?.id === showId && item?.type !== "section")
        if (existing >= 0) {
            placedAt = existing
            return all
        }

        let at = items.length
        if (section) {
            const end = findProjectSectionEnd(items, section)
            if (end !== null) at = end
            else {
                items.push({ id: uid(5), type: "section", name: section })
                at = items.length
            }
        }

        items.splice(at, 0, { id: showId })
        placedAt = at
        project.shows = items
        project.modified = Date.now()
        return all
    })
    return placedAt
}

/**
 * API: add_media_slides
 * Add local image/video files as regular slides (same slides as dragging the files into the show).
 */
export async function addMediaSlides(data: AddMediaSlidesRequest = {}): Promise<Result> {
    const failed: FailedMedia[] = Array.isArray(data.failed) ? [...data.failed] : []

    // validate media
    const media: { path: string; video: boolean }[] = []
    for (const input of collectMediaInputs(data)) {
        const path = fileUrlToPath(input)
        const ext = extensionOf(path)
        if (imageExtensions.includes(ext)) media.push({ path, video: false })
        else if (videoExtensions.includes(ext)) media.push({ path, video: true })
        else failed.push({ path: input, error: `Unsupported file type${ext ? " ." + ext : ""}` })
    }

    if (!media.length && !failed.length) return fail("No media paths provided. Pass paths (or images / files) as an array of local file paths or http(s) URLs.")

    const createShow = isTrue(data.createShow)
    const project = findProject(data)
    if (project.error) return fail(project.error, failed)

    // resolve target show
    let showId = ""
    let created = false
    if (createShow) {
        const show = new ShowObj(false, null, uid())
        show.name = checkName((data.showName || data.name || "").trim())
        showId = uid()
        history({ id: "UPDATE", newData: { data: show }, oldData: { id: showId }, location: { page: "show", id: "show" } })
        created = true
    } else if (data.showId) {
        if (!get(shows)[data.showId]) return fail(`Show not found: ${data.showId}`, failed)
        showId = data.showId
    } else if (data.showName) {
        showId = findShowByName(data.showName)
        if (!showId) return fail(`Show not found: ${data.showName}`, failed)
    } else {
        const active = get(activeShow)
        if (active?.id && active.type !== "section" && get(shows)[active.id]) showId = active.id
        else return fail("No show specified and no active show. Pass showId or showName, or createShow: true.", failed)
    }

    await loadShows([showId])
    const show: Show | undefined = clone(get(showsCache)[showId])
    if (!show) return fail(`Show could not be loaded: ${showId}`, failed)
    if (show.locked || get(shows)[showId]?.locked) return fail(`Show is locked: ${show.name}`, failed)

    // project placement (a new show, or an existing show that is not yet in the project)
    let projectIndex: number | undefined
    if (project.id) {
        // when creating a show, "section" names the project section; "group" can still label slides
        const projectSection = created ? data.section : undefined
        projectIndex = addShowToProject(project.id, showId, projectSection)
        if (get(activeProject) !== project.id && created) activeProject.set(project.id)
    }

    // where to insert inside the show
    const layoutId = show.settings.activeLayout
    const plain = insertMediaSlides(show, [], undefined, uid)
    const order = plain.layout.map((entry) => ({ id: entry.id, group: plain.slides[entry.id]?.group ?? null, globalGroup: plain.slides[entry.id]?.globalGroup }))

    const slideSection = (created && project.id ? data.group : data.group || data.section)?.trim() || ""
    let insertIndex = readInsertIndex(data)
    let sectionMatched: boolean | null = null
    if (slideSection) {
        const end = findSlideSectionEnd(order, slideSection, (id) => (getGlobalGroup(id) ? getGlobalGroupName(id) : ""))
        sectionMatched = end !== null
        if (insertIndex === undefined && end !== null) insertIndex = end
    }
    const at = Math.min(insertIndex ?? order.length, order.length)

    const entries = media.map(({ path, video }) => {
        const slide: Slide = createMediaSlide(path, "", video)
        return { slide }
    })
    // a requested label that does not exist yet becomes the label of the new slides, so they form that section
    if (slideSection && sectionMatched === false && entries.length) {
        entries[0].slide.group = slideSection
        for (let i = 1; i < entries.length; i++) entries[i].slide.group = null
    }

    const slideIds: string[] = []
    const createdIds: string[] = []
    if (entries.length) {
        const result = insertMediaSlides(show, entries, at, () => {
            const id = uid()
            createdIds.push(id)
            return id
        })
        // ids created while flattening legacy slide groups come first; the added slides are the last entries.length ids
        slideIds.push(...createdIds.slice(createdIds.length - entries.length))

        history({
            id: "slide",
            oldData: { slides: show.slides, layout: show.layouts[layoutId]?.slides || [], media: show.media || {} },
            newData: { slides: result.slides, layout: result.layout, media: show.media || {} },
            location: { page: "show", show: { id: showId }, layout: layoutId }
        })
    }

    return {
        ok: slideIds.length > 0 || failed.length === 0,
        ...(slideIds.length === 0 && failed.length ? { error: "No slides were added; see failed." } : {}),
        showId,
        showName: get(showsCache)[showId]?.name || show.name,
        created,
        addedCount: slideIds.length,
        slideIds,
        failed,
        insertIndex: at,
        ...(slideSection ? { section: slideSection } : {}),
        ...(project.id ? { projectId: project.id, projectIndex } : {})
    }
}

