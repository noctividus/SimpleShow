import { get } from "svelte/store"
import { uid } from "uid"
import { ShowObj } from "../../classes/Show"
import type { ProjectShowRef } from "../../../types/Projects"
import type { Show, Slide } from "../../../types/Show"
import { activeProject, activeShow, folders, playerVideos, projects, shows, showsCache } from "../../stores"
import { clone } from "../helpers/array"
import { history } from "../helpers/history"
import { createMediaSlide, insertMediaSlides } from "../helpers/mediaSlides"
import { convertHeicPath, isHeicPath } from "../helpers/heicMedia"
import { createOnlineVideoSlide, findPlayerVideoKey } from "../helpers/newSlideHelpers"
import { checkName, getGlobalGroup } from "../helpers/show"
import { loadShows } from "../helpers/setShow"
import { getGlobalGroupName } from "../show/tools/groups"
import { imageExtensions, videoExtensions } from "../../values/extensions"
import { save } from "../../utils/save"
import { extensionOf, type FailedMedia, fileUrlToPath, findProjectSectionEnd, findSlideSectionEnd, isTrue, readInsertIndex, type AddMediaSlidesRequest } from "./mediaSlidePlacement"
import { applyMediaTiming, normalizeMediaSlideInputs, type MediaSlideInput, type OnlineVideoRef } from "./mediaSlideInputs"

type Result = { ok: boolean; error?: string; showId?: string; showName?: string; created?: boolean; addedCount: number; slideIds: string[]; failed: FailedMedia[]; insertIndex?: number; section?: string | null; projectId?: string; projectIndex?: number; folder?: string; folderName?: string; folderError?: string; saved?: boolean }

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

const TITLE_TIMEOUT_MS = 3000

/** Fetch a YouTube/Vimeo title through oEmbed, giving up after a short timeout. Never throws. */
async function fetchOnlineVideoTitle(video: OnlineVideoRef): Promise<string> {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null
    const timer = setTimeout(() => controller?.abort(), TITLE_TIMEOUT_MS)
    try {
        const url = video.type === "youtube" ? `https://www.youtube.com/oembed?url=http://www.youtube.com/watch?v=${video.id}&format=json` : `https://vimeo.com/api/oembed.json?url=https://vimeo.com/${video.id}`
        const response = await fetch(url, controller ? { signal: controller.signal } : undefined)
        if (!response.ok) return ""
        const data = await response.json()
        return typeof data?.title === "string" ? data.title.trim() : ""
    } catch {
        return ""
    } finally {
        clearTimeout(timer)
    }
}

/** Add (or reuse) a YouTube/Vimeo video in playerVideos, the same way the UI does, and return its key and name. */
async function registerOnlineVideo(video: OnlineVideoRef, explicitTitle?: string): Promise<{ key: string; name: string }> {
    let key = findPlayerVideoKey(get(playerVideos), video)
    const existingName = key ? get(playerVideos)[key]?.name || "" : ""

    let name = explicitTitle || existingName
    if (!name) name = await fetchOnlineVideoTitle(video)
    if (!name) name = video.id

    // another entry may have been added while the title was loading
    if (!key) key = findPlayerVideoKey(get(playerVideos), video)

    if (!key) {
        key = uid()
        const newKey = key
        playerVideos.update((all) => {
            all[newKey] = { id: video.id, name, type: video.type }
            return all
        })
    } else if (explicitTitle && existingName !== explicitTitle) {
        const existingKey = key
        playerVideos.update((all) => {
            if (all[existingKey]) all[existingKey] = { ...all[existingKey], name: explicitTitle }
            return all
        })
    }

    return { key, name }
}

type FolderRequest = { folder?: unknown; folderName?: unknown; createFolder?: unknown }

/** Resolve the requested sidebar folder (by id or by name), optionally creating it. */
function resolveFolder(data: FolderRequest): { id: string; name: string; created: boolean } | { error: string } | null {
    const all = get(folders) || {}
    const active = Object.entries(all).filter(([, folder]: any) => folder && !folder.deleted)

    const folderId = typeof data.folder === "string" ? data.folder.trim() : ""
    if (folderId) {
        if (all[folderId] && !(all[folderId] as any).deleted) return { id: folderId, name: all[folderId].name || "", created: false }
        // tolerate passing a folder name in "folder"
        const byName = active.find(([, folder]: any) => sameName(folder?.name, folderId))
        if (byName) return { id: byName[0], name: byName[1].name || "", created: false }
        return { error: `Folder not found: ${folderId}` }
    }

    const folderName = typeof data.folderName === "string" ? data.folderName.trim() : ""
    if (!folderName) return null

    const match = active.find(([, folder]: any) => folder?.name === folderName) || active.find(([, folder]: any) => sameName(folder?.name, folderName))
    if (match) return { id: match[0], name: match[1].name || "", created: false }

    if (!isTrue(data.createFolder)) return { error: `Folder not found: ${folderName}` }

    const id = uid()
    folders.update((a) => {
        a[id] = { name: folderName, parent: "/", created: Date.now(), modified: Date.now() } as any
        return a
    })
    return { id, name: folderName, created: true }
}

/** Put a show into a sidebar folder, on both the shows list and the loaded show cache. */
function placeShowInFolder(showId: string, folderId: string) {
    shows.update((a) => {
        if (a[showId]) a[showId].folder = folderId
        return a
    })
    showsCache.update((a) => {
        if (a[showId]) (a[showId] as any).folder = folderId
        return a
    })
}

/**
 * API: add_media_slides
 * Add local image/video files or YouTube/Vimeo videos as regular slides (same slides as adding them in the UI).
 */
export async function addMediaSlides(data: AddMediaSlidesRequest = {}): Promise<Result> {
    const failed: FailedMedia[] = Array.isArray(data.failed) ? [...data.failed] : []

    // validate media
    const media: { path: string; video: boolean; input: MediaSlideInput }[] = []
    for (const input of normalizeMediaSlideInputs(data)) {
        if (input.online) {
            media.push({ path: input.source, video: true, input })
            continue
        }
        const path = fileUrlToPath(input.source)
        const ext = extensionOf(path)
        if (imageExtensions.includes(ext)) media.push({ path, video: false, input })
        else if (videoExtensions.includes(ext)) media.push({ path, video: true, input })
        else failed.push({ path: input.source, error: `Unsupported file type${ext ? " ." + ext : ""}` })
    }

    if (!media.length && !failed.length) return fail("No media paths provided. Pass paths (or images / files / items) as an array of local file paths, http(s) URLs or YouTube/Vimeo URLs.")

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

    // sidebar folder placement
    const folderRequest = resolveFolder(data as FolderRequest)
    let folderPlaced: { id: string; name: string } | undefined
    let folderError: string | undefined
    if (folderRequest && "error" in folderRequest) folderError = folderRequest.error
    else if (folderRequest) {
        placeShowInFolder(showId, folderRequest.id)
        folderPlaced = { id: folderRequest.id, name: folderRequest.name }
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

    const entries: { slide: Slide }[] = []
    for (const { path, video, input } of media) {
        let slide: Slide
        if (input.online) {
            const { key, name } = await registerOnlineVideo(input.online, input.title)
            slide = createOnlineVideoSlide(key, input.online, name)
        } else {
            // The main process normally converts HEIC before this point; convert here too in case it did not.
            const slidePath = isHeicPath(path) ? await convertHeicPath(path) : path
            slide = createMediaSlide(slidePath, "", video, undefined, input.title || undefined)
        }
        if ((video || input.online) && slide.items?.[0]) applyMediaTiming(slide.items[0], input.fromTime, input.toTime)
        entries.push({ slide })
    }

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

    let savedNow: boolean | undefined
    if (isTrue(data.save)) {
        try {
            await save()
            savedNow = true
        } catch {
            savedNow = false
        }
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
        ...(project.id ? { projectId: project.id, projectIndex } : {}),
        ...(folderPlaced ? { folder: folderPlaced.id, folderName: folderPlaced.name } : {}),
        ...(folderError ? { folderError } : {}),
        ...(savedNow !== undefined ? { saved: savedNow } : {})
    }
}
