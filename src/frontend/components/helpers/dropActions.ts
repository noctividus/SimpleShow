/* eslint no-shadow: 0 */

import { get, type Writable } from "svelte/store"
import { uid } from "uid"
import type { History } from "../../../types/History"
import { Main } from "../../../types/IPC/Main"
import type { DropData, Selected } from "../../../types/Main"
import type { Item, Slide, SlideAction } from "../../../types/Show"
import { sendMain } from "../../IPC/main"
import { changeLayout, changeSlideGroups } from "../../show/slides"
import { actions, actionTags, activeDrawerTab, activeEdit, activePage, activePopup, activeProject, activeShow, alertMessage, audioFolders, audioPlaylists, audioStreams, drawerTabsData, editingProjectTemplate, effectsLibrary, folders, media, mediaFolders, playerVideos, popupData, projects, projectTemplates, refreshEditSlide, saved, scenes, shows, showsCache, sorted, slidesOptions, timers, timerTags, variables, variableTags } from "../../stores"
import { newToast } from "../../utils/common"
import { beginImportProgress, finishImportProgress, isImportCanceled, updateImportProgress, yieldToUi } from "../../utils/importProgress"
import { getAccess } from "../../utils/profile"
import { audioExtensions, imageExtensions, presentationExtensions, videoExtensions } from "../../values/extensions"
import { actionData } from "../actions/actionData"
import { addSlideAction, getActionTriggerId, isMatchingSlideAction } from "../actions/actions"
import { getVimeoData, getYouTubeData, trimPlayerId } from "../drawer/player/playerHelper"
import { addItem, DEFAULT_ITEM_STYLE } from "../edit/scripts/itemHelpers"
import { addStageItem } from "../stage/stage"
import { clone, removeDuplicates } from "./array"
import { projectDropFolders } from "./drop"
import { canDropIntoFolder, reorderShowInFolder, type ShowDropPosition } from "../show/showFolders"
import { history, historyAwait } from "./history"
import { downloadOnlineMedia, getExtension, getFileName, getMediaLayerType, getMediaStyle, getMediaType, removeExtension } from "./media"
import { createMediaSlide, insertMediaSlides } from "./mediaSlides"
import { addToPos, getIndexes, mover } from "./mover"
import { updateActiveSceneOutputs } from "./output"
import { getLayoutRef } from "./show"
import { getVariableNameId } from "./showActions"
import { _show } from "./shows"

function getId(drag: Selected): string {
    const id = ""
    if (drag.id === "slide" || drag.id === "group") return "slide"
    const extension: string = getExtension(drag.data[0]?.name)
    if (drag.id === "files" && getMediaType(extension) === "audio") return "audio"
    if (drag.id === "show" && drag.data[0]?.type === "audio") return "audio"
    if ((drag.id === "show" && ["media", "image", "video"].includes(drag.data[0]?.type)) || drag.id === "media" || drag.id === "files" || drag.id === "camera" || drag.id === "screen" || drag.id === "ndi" || drag.id === "omt" || drag.id === "blackmagic" || drag.id === "player" || (drag.id === "urls" && (drag.data?.[0]?.includes?.("youtube.com") || drag.data?.[0]?.includes?.("youtu.be") || drag.data?.[0]?.includes?.("vimeo.com")))) return "media"
    // if (drag.id === "audio") return "audio"
    // if (drag.id === "global_group") return "global_group"
    return drag.id || id
}

type Data = { drag: Selected; drop: DropData }
type Keys = { shiftKey: boolean; ctrlKey: boolean; altKey: boolean }

function openPowerpointImportPopup(paths: string[], targetShowId?: string, insertIndex?: number) {
    if (!paths.length) return
    popupData.set({ paths, ...(targetShowId ? { targetShowId } : {}), ...(insertIndex !== undefined ? { insertIndex } : {}) })
    activePopup.set("import_powerpoint")
}

function triggerPdfSlideImport(paths: string[], targetShowId?: string, insertIndex?: number) {
    paths.forEach((filePath) => {
        const jobId = beginImportProgress({ detail: getFileName(filePath), indeterminate: true })
        sendMain(Main.PDF_TO_IMAGE, { filePath, jobId, ...(targetShowId ? { targetShowId } : {}), ...(insertIndex !== undefined ? { insertIndex } : {}), asMediaSlides: true })
    })
}

export const dropActions = {
    show_area: async ({ drag, drop }: Data, h: History, keys?: Keys) => {
        if (drag.id !== "files" || !drag.data?.length) return

        const current = get(activeShow)
        const isOpenShow = !!(current?.id && (current.type || "show") === "show" && !get(shows)[current.id]?.locked && get(showsCache)[current.id])
        const targetShowId = isOpenShow ? current!.id : undefined

        const pdfPaths: string[] = []
        const pptPaths: string[] = []
        const remainingFiles: any[] = []

        drag.data.forEach((a: any) => {
            const filePath = a.path || window.api.showFilePath(a)
            const extension = getExtension(filePath || a.name)
            if (extension === "pdf") pdfPaths.push(filePath)
            else if (presentationExtensions.includes(extension)) pptPaths.push(filePath)
            else if (fileDropExtensions.includes(extension)) remainingFiles.push(a)
        })

        if (pdfPaths.length) triggerPdfSlideImport(pdfPaths, targetShowId)
        if (pptPaths.length) openPowerpointImportPopup(pptPaths, targetShowId)

        if (remainingFiles.length && targetShowId) {
            return dropActions.slide({ drag: { ...drag, data: remainingFiles }, drop: { ...drop, id: "slides", center: false, index: undefined } }, h, keys)
        }
    },
    slides: ({ drag, drop }: Data, history: History, keys?: Keys) => dropActions.slide({ drag, drop }, history, keys),
    slide: async ({ drag, drop }: Data, history: History, keys?: Keys) => {
        const customId: string = drag.showId || drag.data[0]?.showId
        const showId = customId || get(activeShow)?.id || ""
        if (!showId || get(shows)[showId]?.locked) return

        history.location = { page: get(activePage), show: customId ? { id: customId } : get(activeShow) || undefined, layout: get(showsCache)[showId]?.settings?.activeLayout }

        const id: string = getId(drag)
        if (slideDrop[id]) {
            const show = _show().get()
            if (show?.locked) {
                alertMessage.set("show.locked")
                activePopup.set("alert")
                return
            }

            const profile = getAccess("shows")
            const readOnly = profile.global === "read" || profile[show?.category || ""] === "read"
            if (readOnly) {
                alertMessage.set("profile.locked")
                activePopup.set("alert")
                return
            }

            history = await slideDrop[id]({ drag, drop }, history, keys)
            return history
        }

        console.error("Missing slide drop action:", drag.id)
        return history
    },
    projects: ({ drag, drop }: Data, h: History) => {
        if (drag.id !== "folder" && drag.id !== "project" && drag.id !== "show_drawer") return
        if (drop.data.type && drop.data.type !== "folder" && drop.data.type !== "project" && drop.data.type !== "show") return

        const currentFolders = get(folders)
        const newParent =
            drop.data.type === "folder"
                ? drop.data.id || "/"
                : drop.data.type === "show"
                  ? get(shows)[drop.data.id]?.folder || "/"
                  : drop.data.type === "project"
                    ? get(projects)[drop.data.id]?.parent || "/"
                    : "/"

        if (drag.id === "show_drawer") {
            const showIds: string[] = (drag.data || []).map((d: any) => d?.id).filter((id: any) => typeof id === "string" && !!get(shows)[id])
            if (!showIds.length) return

            // dropping on a show row: top half = before it, bottom half = after it (and into its folder)
            // dropping on a folder header or empty root space: append at the end
            let targetFolder: string = newParent
            let targetShowId: string | null = null
            let position: ShowDropPosition = "end"
            if (drop.data.type === "show" && drop.data.id) {
                targetShowId = drop.data.id
                const trigger = drop.trigger || ""
                if (trigger === "start") position = "before"
                else if (trigger === "end") position = "after"
            }
            if (targetFolder !== "/" && (!currentFolders[targetFolder] || currentFolders[targetFolder].deleted)) targetFolder = "/"

            const sortType = get(sorted)?.projects?.type || "name"
            const updates = reorderShowInFolder(get(shows), showIds, targetFolder, targetShowId, position, sortType, currentFolders)
            const updatedIds = Object.keys(updates)
            if (!updatedIds.length) return

            const applyPlacement = (a: any) => {
                updatedIds.forEach((id) => {
                    if (!a[id]) return
                    const placement = updates[id]
                    if (placement.folder) a[id].folder = placement.folder
                    else delete a[id].folder
                    a[id].order = placement.order
                })
                return a
            }
            shows.update(applyPlacement)
            showsCache.update(applyPlacement)
            saved.set(false)
            return
        }

        h.location!.page = "show"

        const ids: string[] = []
        drag.data.forEach((data: any) => {
            if (!data?.id) return
            if (data.type === "folder") {
                if (!canDropIntoFolder("folder", data.id, newParent, currentFolders)) return
                ids.push(data.id)
                h.id = "UPDATE"
                h.location!.id = "project_folder_key"
                return
            }

            ids.push(data.id)
            h.id = "UPDATE"
            h.location!.id = "project_key"
        })

        h.newData = { key: "parent", data: newParent || "/" }

        // move multiple
        ids.forEach((id) => {
            h.oldData = { id }
            history(h)
        })
    },
    project: async ({ drag, drop }: Data, h: History) => {
        h.id = "UPDATE"
        const isTemplate = get(editingProjectTemplate)
        const projectId = isTemplate ? get(editingProjectTemplate) : get(activeProject)
        if (!projectId) return

        h.location = { page: "show", id: isTemplate ? "project_template" : "project_ref" }
        h.oldData = { id: projectId }

        const currentProject = isTemplate ? get(projectTemplates)[projectId] : get(projects)[projectId]
        const projectShows = currentProject?.shows || []

        if (drag.id === "action") {
            let index = drop.index
            if (index === undefined) index = projectShows.length
            if (drop.trigger?.includes("end")) index--
            if (projectShows[index]?.type !== "section") return

            const actionId: string = drag.data?.[0]?.id || ""
            projectShows[index].data = { settings: { triggerAction: actionId } }
            h.newData = { key: "shows", data: projectShows }
            return h
        }

        if (drop.index === undefined) drop.index = projectShows.length
        if ((drag.id === "files" || drag.id === "urls") && drop.trigger?.includes("end")) drop.index++

        let data = drag.data
        if (drag.id === "media" || drag.id === "files") {
            const extraFiles: string[] = []
            const pptFiles: string[] = []
            const projectFiles: string[] = []

            data = data
                .map((a) => {
                    let path: string
                    try {
                        path = a.path || window.api.showFilePath(a)
                    } catch (error) {
                        console.error("Error getting file path:", error)
                        return null
                    }
                    const extension: string = getExtension(path || a.name)

                    if (extension === "project") {
                        projectFiles.push(path)
                        return
                    }

                    if (drag.id === "files" && !files[drop.id].includes(extension)) {
                        extraFiles.push(path)
                        return null
                    }

                    // pre-download online media
                    if (typeof path === "string" && path.startsWith("http")) {
                        downloadOnlineMedia(path)
                    }

                    const type: string = getMediaType(extension)

                    if (type === "ppt") {
                        pptFiles.push(path)
                        return null
                    }

                    const name: string = a.name || getFileName(path)
                    return { name: removeExtension(name), id: path, type }
                })
                .filter(Boolean)

            // add folders
            if (extraFiles.length) projectDropFolders(extraFiles, drop.index)
            // prompt Strip Formatting option for dropped PowerPoint files
            if (pptFiles.length) openPowerpointImportPopup(pptFiles)
            // iport projects
            if (projectFiles.length) {
                const jobId = beginImportProgress({ detail: projectFiles.map((p) => getFileName(p)).join(", "), indeterminate: true })
                sendMain(Main.IMPORT_FILES, { id: "freeshow_project", paths: projectFiles, options: { jobId } })
            }
        } else if (drag.id === "urls") {
            data = await Promise.all(
                data.map(async (url) => {
                    if (url.includes("youtube.com") || url.includes("youtu.be")) {
                        const id = trimPlayerId(url, "youtube")
                        const name = (await getYouTubeData(id)).name
                        return { id: uid(5), type: "player", data: { type: "youtube", id, name } }
                    }
                    if (url.includes("vimeo.com")) {
                        const id = trimPlayerId(url, "vimeo")
                        const name = (await getVimeoData(id)).name
                        return { id: uid(5), type: "player", data: { type: "vimeo", id, name } }
                    }

                    return { id: url, type: "url" }
                })
            )
            // WIP no URLs for now!
            data = data.filter((a) => a.type !== "url")
        } else if (drag.id === "audio" || drag.id === "audio_effect") {
            data = data.map((a) => ({ id: a.path, name: removeExtension(a.name), type: "audio" }))
        } else if (drag.id === "effect") {
            data = data.map((a) => ({ id: a, type: "effect" }))
        } else if (drag.id === "player") {
            data = data.map((a) => {
                // store actual player data in project
                const playerData = get(playerVideos)[a] || {}
                return { id: a, type: "player", data: { type: playerData.type, id: playerData.id, name: playerData.name } }
            })
        } else if (drag.id === "camera" || drag.id === "screen" || drag.id === "ndi" || drag.id === "omt" || drag.id === "blackmagic") {
            data = data.map((a) => ({ id: a.id, name: a.name, type: a.type || drag.id, data: { groupId: a.cameraGroup } }))
        }

        h.newData = { key: "shows", data: [] }
        if (drag.id === "show") h.newData.data = mover(projectShows, getIndexes(data), drop.index)
        else h.newData.data = addToPos(projectShows, data, drop.index)

        return h
    },
    navigation: ({ drag, drop }: Data, h: History) => {
        if (drag.id === "files") {
            dropFileInDrawerNavigation(drag)
            return
        }

        if (drop.data !== "all" && get(activeDrawerTab) && (drag.id === "show" || drag.id === "show_drawer")) {
            h.id = "SHOWS"
            const data = drop.data === "unlabeled" ? null : drop.data
            const allShowIds: string[] = drag.data.map(({ id }) => id).filter((id) => get(shows)[id])
            const showsList = allShowIds.map((id) => ({ show: { category: data }, id }))
            h.newData = { replace: true, data: showsList }
            h.location = { page: "drawer" }
            historyAwait(allShowIds, h)
            return
        }

        // outdated:
        if (drop.data === "favourites" && drag.id === "media") {
            drag.data.forEach((card) => {
                const path: string = card.path || card.id
                media.update((a) => {
                    if (!a[path]) a[path] = { filter: "" }
                    a[path].favourite = true
                    return a
                })
            })

            // return history
        }

        // audio playlist
        if (get(audioPlaylists)[drop.data] && (drag.id === "audio" || drag.id === "audio_effect")) {
            h.id = "UPDATE"
            h.location = { page: "drawer", id: "audio_playlist_key" }

            const playlistId = drop.data
            h.oldData = { id: playlistId }

            const songs = clone(get(audioPlaylists)[playlistId]?.songs || [])
            const newSongs = drag.data.map((a) => a.path)
            songs.push(...newSongs)
            h.newData = { key: "songs", data: songs }

            return h
        }

        if (drop.data === "effects_library" && (drag.id === "audio" || drag.id === "audio_effect" || drag.id === "media")) {
            const rawFiles: any[] = drag.data
            effectsLibrary.update((effects) => {
                rawFiles.forEach((file) => {
                    const path = file.path || file.id
                    if (!path) return
                    const ext = getExtension(file.name || path)
                    if (getMediaType(ext) !== "audio" && !audioExtensions.includes(ext.toLowerCase())) return
                    if (effects.some((e) => e.path === path)) return

                    effects.push({
                        path,
                        name: file.name ? removeExtension(getFileName(file.name)) : removeExtension(getFileName(path))
                    })
                })
                return effects
            })
            return
        }

        

        // function tags (actions, timers, variables)
        const tagStores: Record<string, { store: Writable<Record<string, { tags?: string[] }>>; tags: Writable<Record<string, unknown>> }> = {
            action: { store: actions, tags: actionTags },
            global_timer: { store: timers, tags: timerTags },
            variable: { store: variables, tags: variableTags }
        }
        const tagTarget = drag.id ? tagStores[drag.id] : null
        if (tagTarget && get(tagTarget.tags)[drop.data]) {
            tagTarget.store.update((a) => {
                drag.data.forEach(({ id }) => {
                    if (!a[id]) return
                    const tags = a[id].tags || []
                    if (!tags.includes(drop.data)) a[id].tags = [...tags, drop.data]
                })
                return a
            })
            return
        }

        return
    },
    edit: ({ drag }: Data) => {
        const isStage = get(activePage) === "stage"

        if (drag.id === "media" || drag.id === "files") {
            drag.data.forEach((file) => {
                const src = file.path || window.api.showFilePath(file) || (typeof file === "string" ? file : "")
                if (isStage) addStageItem("media", { src })
                else addItem("media", null, { src })
            })
        } else if (drag.id === "omt" || drag.id === "blackmagic") {
            // camera, screen and NDI inputs were removed
            drag.data.forEach((device) => {
                const deviceData = {
                    id: device.id,
                    name: device.name || "",
                    type: device.type || drag.id,
                    group: device.cameraGroup || device.group || ""
                }
                // if (isStage) addStageItem("camera", { device: deviceData })
                addItem("camera", null, { device: deviceData })
            })
        } else if (drag.id === "global_timer") {
            drag.data.forEach((a) => {
                // if (isStage) addStageItem("timer", { timer: { id: a.id } })
                addItem("timer", null, { timer: { id: a.id } })
            })
        } else if (drag.id === "variable") {
            drag.data.forEach((a) => {
                const name = getVariableNameId(a.name || "")
                if (!name) return
                // if (isStage) addStageItem("text", {}, `{$${name}}`)
                addItem("text", null, {}, `{$${name}}`)
            })
        }
    },
    audio_playlist: ({ drag, drop }: Data, h: History) => {
        h.id = "UPDATE"
        h.location = { page: "drawer", id: "audio_playlist_key" }

        const playlistId = get(drawerTabsData).audio?.activeSubTab
        if (!playlistId) return

        h.oldData = { id: playlistId }

        let songs = clone(get(audioPlaylists)[playlistId]?.songs || [])
        let dropIndex = drop.index
        if (dropIndex === undefined) dropIndex = songs.length

        if (drag.id === "files") {
            const audioFiles = drag.data.map((a) => a.path || window.api.showFilePath(a))
            songs = addToPos(songs, audioFiles, dropIndex)
        } else {
            songs = mover(songs, getIndexes(drag.data), dropIndex)
        }

        h.newData = { key: "songs", data: songs }
        return h
    },
    effects_library: ({ drag }: Data) => {
        const rawFiles: any[] = drag.id === "files" ? drag.data.map((a: any) => ({ path: a.path || window.api.showFilePath(a), name: a.name })) : drag.data
        if (!rawFiles?.length) return

        effectsLibrary.update((effects) => {
            rawFiles.forEach((file) => {
                const path = file.path || file.id
                if (!path) return
                const ext = getExtension(file.name || path)
                if (getMediaType(ext) !== "audio" && !audioExtensions.includes(ext.toLowerCase())) return
                if (effects.some((e) => e.path === path)) return

                effects.push({
                    path,
                    name: file.name ? removeExtension(getFileName(file.name)) : removeExtension(getFileName(path))
                })
            })
            return effects
        })
    },
    scenes: ({ drag, drop }: Data, history: History) => {
        const sceneId = drop.data?.id || (typeof drop.data === "string" ? drop.data : "") || (get(activePage) === "edit" && get(activeEdit).type === "scene" ? get(activeEdit).id || "" : "")
        const scene = get(scenes)[sceneId]
        if (!scene) return

        let key: "media" | null = null
        let value: any = null

        if (["camera", "screen", "ndi", "omt", "blackmagic"].includes(drag.id || "") && drag.data?.[0]) {
            const item = drag.data[0]
            key = "media"
            value = { id: item.id || "", name: item.name || "", type: item.type || drag.id, group: item.group || item.cameraGroup || "" }
        }

        if (!key || value === null) return

        history.id = "UPDATE"
        history.newData = { key: "content", data: { ...clone(scene.content || {}), [key]: value } }
        history.oldData = { id: sceneId }
        history.location = { page: "drawer", id: "scene_key", override: `content_${key}_${sceneId}` }

        updateActiveSceneOutputs(sceneId)
        refreshEditSlide.set(true)

        return history
    }
}

function dropFileInDrawerNavigation(drag) {
    const drawerTab = get(activeDrawerTab)

    // drop folders
    if (drawerTab === "media" || drawerTab === "audio") {
        drag.data.forEach((file) => {
            if (file.type) {
                newToast("Drag media files into a project or a show!")
                return
            }

            addDrawerFolder(file, drawerTab)
        })
    }

    // WIP drop .show/.json into show categories???
}

export function addDrawerFolder(file: any, type: "media" | "audio") {
    // check if folder already exists
    const path: string = file.path || window.api.showFilePath(file)
    const exists = Object.values(type === "media" ? get(mediaFolders) : get(audioFolders)).find((a) => a.path === path)
    if (exists) {
        newToast("error.folder_exists")
        return
    }

    history({
        id: "UPDATE",
        newData: { data: { name: getFileName(path), icon: "folder", path } },
        location: { page: "drawer", id: "category_" + type }
    })
}

// "show", "project"
const projectExtra = ["pdf", ...presentationExtensions]
const fileDropExtensions = [...imageExtensions, ...videoExtensions, ...audioExtensions]

const files = {
    project: [...fileDropExtensions, ...projectExtra],
    slides: [...fileDropExtensions, ...projectExtra],
    slide: [...fileDropExtensions, ...projectExtra],
}

// Dropped images and videos become regular slide media items (centered, fitted, labeled with the file name).
// YouTube/Vimeo videos become slide items too. Other sources (websites, OMT, Blackmagic...) stay on the background layer.
const isOnlineVideo = (entry: any) => entry?.type === "player" && (entry.data?.type === "youtube" || entry.data?.type === "vimeo")
const isSlideMedia = (entry: any) => entry?.type === "image" || entry?.type === "video" || isOnlineVideo(entry)
const makeSlide = (entry: any) => (isOnlineVideo(entry) ? createMediaSlide(entry.path, entry.name, true, { type: entry.data.type, id: entry.data.id, name: entry.name || entry.data.name || "" }) : createMediaSlide(entry.path, entry.name, entry.type === "video"))
// NDI, camera and screen inputs were removed: ignore them if they are still dropped or dragged in.
const isRemovedInput = (entry: any) => ["camera", "screen", "ndi"].includes(entry?.type)

const slideDrop = {
    media: async ({ drag, drop }: Data, h: History, keys: Keys) => {
        if (drag.id !== "files" || !drag.data?.length) return slideDropMedia({ drag, drop }, h, keys)

        const names: string[] = drag.data.map((a: any) => a.name || "").filter(Boolean)
        const jobId = beginImportProgress({ detail: names.length > 2 ? names.length + " files" : names.join(", "), current: 0, total: drag.data.length, indeterminate: false })
        try {
            // give the dialog a chance to paint and the user a chance to cancel
            await yieldToUi()
            if (isImportCanceled(jobId)) return
            updateImportProgress(jobId, { current: drag.data.length, total: drag.data.length })
            const result = await slideDropMedia({ drag, drop }, h, keys)
            if (isImportCanceled(jobId)) return
            return result
        } finally {
            finishImportProgress(jobId)
        }
    },
    audio: async ({ drag, drop }: Data, h: History, keys: Keys) => {
        if (drag.id !== "files" || !drag.data?.length) return slideDropAudio({ drag, drop }, h)

        const names: string[] = drag.data.map((a: any) => a.name || "").filter(Boolean)
        const jobId = beginImportProgress({ detail: names.length > 2 ? names.length + " files" : names.join(", "), current: 0, total: drag.data.length, indeterminate: false })
        try {
            // give the dialog a chance to paint and the user a chance to cancel
            await yieldToUi()
            if (isImportCanceled(jobId)) return
            updateImportProgress(jobId, { current: drag.data.length, total: drag.data.length })
            const result = await slideDropAudio({ drag, drop }, h)
            if (isImportCanceled(jobId)) return
            return result
        } finally {
            finishImportProgress(jobId)
        }
    },
    category_audio: ({ drag, drop }: Data) => {
        // drop playlist to create action
        const playlistId = drag.data[0]
        if (!playlistId || !get(audioPlaylists)[playlistId]) return

        addSlideAction(drop.index ?? -1, "start_playlist", { id: playlistId })
    },
    scene: ({ drag, drop }: Data) => {
        drag.data.forEach((scene) => {
            const sceneId = scene?.id || scene
            if (!sceneId || !get(scenes)[sceneId]) return

            addSlideAction(drop.index ?? -1, "start_scene", { id: sceneId })
        })
    },
    audio_effect: ({ drag, drop }: Data, h: History) => slideDrop.audio({ drag, drop }, h),
    microphone: ({ drag, drop }: Data, h: History) => {
        if (drop.index === undefined) return
        h.id = "SHOW_LAYOUT"

        if (drop.trigger?.includes("end")) drop.index--
        const layoutSlide = drop.index

        const oldMics = getLayoutRef()[layoutSlide]?.data?.mics || []
        const mics = drag.data
        // remove duplicates
        oldMics.forEach((oldMic) => {
            if (!mics.find((a) => a.id === oldMic.id)) mics.push(oldMic)
        })

        h.newData = { key: "mics", data: mics, dataIsArray: true, indexes: [layoutSlide] }
        history(h)
    },
    slide: ({ drag, drop }: Data, history: History) => {
        const showId = drag.showId || drag.data[0]?.showId || get(activeShow)?.id || ""
        history.id = "slide"
        let ref = getLayoutRef(showId)
        const slides: { [key: string]: Slide } = _show(showId).get()?.slides || {}

        // remove locked slide groups
        let data: any[] = []
        drag.data.forEach((a: any) => {
            const slideId = ref[a.index]?.parent?.id ?? ref[a.index]?.id
            if (!slides?.[slideId]?.locked) data.push(a)
        })
        if (data.length < drag.data.length) newToast("output.state_locked")

        const oldLayout = _show(showId).layouts("active").get()[0]?.slides || []
        history.oldData = clone({ layout: oldLayout, slides })

        const plain = insertMediaSlides(_show(showId).get(), [], undefined, uid)
        history.newData = { slides: plain.slides, layout: mover(plain.layout, getIndexes(data), drop.index ?? plain.layout.length) }
        return history
    },
    effect: ({ drag, drop }: Data, history: History) => {
        const ref = getLayoutRef()[drop.index!]
        if (!ref) return
        history.id = "SHOW_LAYOUT"
        const data = removeDuplicates([...(ref.data?.effects || []), ...drag.data])
        history.newData = { key: "effects", data, dataIsArray: true, indexes: [drop.index! - (drop.trigger?.includes("end") ? 1 : 0)] }
        return history
    },
    audio_stream: ({ drag, drop }: Data, history: History) => {
        if (drop.index === undefined) return
        history.id = "SHOW_LAYOUT"

        const streamId = drag.data[0].id
        const stream = get(audioStreams)[streamId]
        if (!stream) return

        const data = { id: streamId, ...stream }
        const actions = createSlideAction("start_audio_stream", drop.index, data)
        if (!actions) return

        history.newData = { key: "actions", data: actions, indexes: [drop.index] }
        return history
    },
    metronome: ({ drag, drop }: Data, history: History) => {
        if (drop.index === undefined) return
        history.id = "SHOW_LAYOUT"

        const data = drag.data[0]
        const actions = createSlideAction("start_metronome", drop.index, data, true)
        if (!actions) return

        history.newData = { key: "actions", data: actions, indexes: [drop.index] }
        return history
    },
    global_timer: ({ drag, drop }: Data, history: History) => {
        // let data = drag.data
        // let center = drop.center

        // center drop to add to existing slide?

        history.id = "SLIDES"
        const slides = drag.data.map((a) => ({ id: uid(), group: a.name || "", color: null, settings: {}, notes: "", items: getTimerItem(a) }))
        function getTimerItem(timer): Item[] {
            return [{ type: "timer", style: DEFAULT_ITEM_STYLE, timer: { id: timer.id } }]
        }

        // start timer layout
        const layout = { actions: { slideActions: [{ triggers: ["start_slide_timers"] }] } }
        const layouts = slides.map(({ id }, i) => {
            if (get(timers)[drag.data[i]?.id]?.type === "counter") return { id, ...layout }
            return { id }
        })

        let index = drop.index
        if (index !== undefined && drop.trigger?.includes("end")) index++

        history.newData = { index, data: slides, layouts }

        return history
    },
    variable: ({ drag, drop }: Data, history: History) => {
        history.id = "SLIDES"

        const variables = drag.data.filter((a) => a?.name)
        if (!variables.length) return

        const slides = variables.map((a) => ({ id: uid(), group: a.name || "", color: null, settings: {}, notes: "", items: getItem(a) }))
        function getItem(a): Item[] {
            const variableId = `{$${getVariableNameId(a.name || "")}}`
            const lines = [{ align: "", text: [{ value: variableId, style: "font-size: 150px;" }] }]
            return [{ type: "text", style: DEFAULT_ITEM_STYLE, lines }]
        }

        const layouts = slides.map(({ id }) => ({ id }))

        let index = drop.index
        if (index !== undefined && drop.trigger?.includes("end")) index++

        history.newData = { index, data: slides, layouts }

        return history
    },
    action: ({ drag, drop }: Data, history: History, keys?: Keys) => {
        history.id = "SHOW_LAYOUT"

        const ref = getLayoutRef()[drop.index!]
        const actionsData: any = ref?.data?.actions || {}

        const slideActions = actionsData.slideActions || []
        const newActions: SlideAction[] = []

        drag.data.forEach((action) => {
            if (!action?.triggers) return

            const isSelfTrigger = action.triggers.some((trigger) => {
                const triggerId = getActionTriggerId(trigger)
                if (triggerId !== "index_select_slide") return false
                const targetIndex = action.actionValues?.[trigger]?.index ?? action.actionValues?.index_select_slide?.index
                return targetIndex !== undefined && Number(targetIndex) === Number(drop.index)
            })
            if (isSelfTrigger) {
                alertMessage.set("The action can't be added to this slide because it is set to trigger the same slide which will cause an infinite loop!")
                activePopup.set("alert")
                return
            }

            if (action.triggers.length > 1) {
                const existingRunActionIndex = slideActions.findIndex((a) => a.actionValues?.run_action?.id === action.id)
                if (existingRunActionIndex > -1) return

                const id = uid()
                const newAction: SlideAction = { id, triggers: ["run_action"], name: action.name || "", actionValues: { run_action: { id: action.id } } }
                if (keys?.shiftKey) newAction.customData = { run_action: { overrideCategoryAction: true } }
                newActions.push(newAction)
                return
            }

            const triggerId = getActionTriggerId(action.triggers[0])
            const data = actionData[triggerId]
            if (!data) return

            // replace if existing & and only one or value is the same
            // For actions that can have multiple instances, only replace if values are identical
            const existingIndex = slideActions.findIndex((a) => isMatchingSlideAction(a, triggerId, action.actionValues, data.canAddMultiple))

            if (existingIndex > -1) {
                slideActions[existingIndex] = { ...action, id: slideActions[existingIndex].id }
                return
            }

            if (keys?.shiftKey) action.customData = { [action.triggers[0]]: { overrideCategoryAction: true } }

            newActions.push({ id: uid(), ...action })
        })

        actionsData.slideActions = [...slideActions, ...newActions]
        history.newData = { key: "actions", data: actionsData, indexes: [drop.index] }
        return history
    }
}

const slideDropMedia = async ({ drag, drop }: Data, h: History, keys: Keys) => {
        let data = clone(drag.data)
        if (!data.length) return

        // check files
        if (drag.id === "files") {
            const pdfPaths: string[] = []
            const pptPaths: string[] = []
            data = []
            drag.data.forEach((a) => {
                const filePath = a.path || window.api.showFilePath(a)
                const extension: string = getExtension(a.name || filePath)
                if (extension === "pdf") {
                    pdfPaths.push(filePath)
                    return
                }
                if (presentationExtensions.includes(extension)) {
                    pptPaths.push(filePath)
                    return
                }
                if (files[drop.id].includes(extension)) {
                    data.push({
                        path: filePath,
                        name: a.name,
                        type: getMediaType(extension)
                    })
                }
            })
            const activeShowId = get(activeShow)?.id || ""
            if (pdfPaths.length) triggerPdfSlideImport(pdfPaths, activeShowId || undefined, drop.index)
            if (pptPaths.length) openPowerpointImportPopup(pptPaths, activeShowId || undefined, drop.index)
            if (!data.length) return
        } else if (drag.id === "camera") data[0].type = "camera"
        else if (drag.id === "screen") data[0].type = "screen"
        else if (drag.id === "ndi") data[0].type = "ndi"
        else if (drag.id === "omt") data[0].type = "omt"
        else if (drag.id === "blackmagic") data[0].type = "blackmagic"
        else if (drag.id === "player") {
            data = data.map((id: string) => {
                const playerData = get(playerVideos)[id] || {}
                return { path: id, name: playerData.name || playerData.id || id, type: "player", data: { type: playerData.type, id: playerData.id, name: playerData.name } }
            })
        } else if (drag.id === "urls") {
            data = (
                await Promise.all(
                    data.map(async (url: string) => {
                        let videoType: "youtube" | "vimeo" | null = null
                        if (url.includes("youtube.com") || url.includes("youtu.be")) videoType = "youtube"
                        else if (url.includes("vimeo.com")) videoType = "vimeo"

                        if (!videoType) return null

                        const videoId = trimPlayerId(url, videoType)
                        let rid = Object.keys(get(playerVideos)).find((key) => {
                            const p = get(playerVideos)[key]
                            return p?.type === videoType && p?.id === videoId
                        })

                        let name = ""
                        if (rid) {
                            name = get(playerVideos)[rid]?.name || ""
                        } else {
                            name = videoType === "youtube" ? (await getYouTubeData(videoId)).name : (await getVimeoData(videoId)).name
                            rid = uid()
                            playerVideos.update((a) => {
                                a[rid!] = { id: videoId, name, type: videoType! }
                                return a
                            })
                        }

                        return { path: rid, name, type: "player", data: { type: videoType, id: videoId, name } }
                    })
                )
            ).filter(Boolean)
        } else if (!data[0]?.name) data[0].name = data[0].path

        data = data.filter((entry) => !isRemovedInput(entry))
        if (!data.length) return

        // Only an actual center target adds content to an existing slide.
        const center = drop.center

        // videos are probably not meant to be background if they are added in bulk
        const shouldBeStandalone = data.length > 1 && !center

        data = data.map((a) => {
            const path = a.path || a.id
            a.type = a.type && a.type !== "media" ? a.type : getMediaType(getExtension(path?.startsWith("data:") ? a.name : path || a.name))

            // project item
            a.path = path
            delete a.id

            // "background" by default
            let backgroundData: any = { muted: true, loop: true }
            if (a.type === "player") {
                backgroundData = { muted: false, loop: false }
            } else {
                const mediaStyle = getMediaStyle(get(media)[path], undefined)
                let type = getMediaLayerType(path, mediaStyle) || (shouldBeStandalone ? "foreground" : "background")
                if (a.contentProvider) type = "foreground"
                if (type === "foreground") {
                    if (a.type === "video") backgroundData = { muted: false, loop: false, videoType: "foreground" }
                    else backgroundData = { videoType: "foreground" }
                }
            }

            return { ...a, path, ...(a.type === "video" || a.type === "player" ? backgroundData : backgroundData.videoType === "foreground" ? { videoType: "foreground" } : {}) }
        })

        // Ctrl + drop on the center of a slide keeps the old behavior: put the media on the background layer.
        const backgroundChoice = center && !!keys?.ctrlKey

        if (center && !backgroundChoice && data.length && data.some(isSlideMedia)) {
            const showId = get(activeShow)?.id || ""
            const ref = getLayoutRef()
            const targetIndex = drop.trigger?.includes("end") ? drop.index! - 1 : drop.index!
            const slideId = ref[targetIndex]?.id
            const slide = _show(showId).get()?.slides?.[slideId]
            if (!slide || slide.locked || _show(showId).get()?.slides?.[ref[targetIndex]?.parent?.id || ""]?.locked) return
            const slides = clone(_show(showId).get("slides"))
            slides[slideId].items = [...(slide.items || []), ...data.filter(isSlideMedia).map((entry) => makeSlide(entry).items[0])]
            const layout = clone(_show(showId).layouts("active").get()[0]?.slides || [])
            h.id = "slide"
            h.newData = { slides, layout }
            data = data.filter((entry) => !isSlideMedia(entry))
            if (!data.length) return h
            history(clone(h))
        }

        if (center) {
            if (!data[0]) return
            h.id = "showMedia"

            if (drop.trigger?.includes("end")) drop.index!--
            h.location!.layoutSlide = drop.index
            let newData = data[0]
            delete newData.index
            delete newData.id
            delete newData.contentProvider
            h.newData = newData

            // change slide group name if same name as previous media
            const showId = get(activeShow)?.id || ""
            const layoutRef = getLayoutRef()
            const slideId = layoutRef[drop.index!]?.id
            const slide = _show(showId).slides([slideId]).get()?.[0] || {}
            const currentBgId = layoutRef[drop.index!]?.data.background || ""
            const mediaName = removeExtension(_show(showId).media([currentBgId]).get()?.[0]?.name || "")

            if (slide.locked || get(showsCache)[showId]?.slides?.[layoutRef[drop.index!]?.parent?.id || ""]?.locked) {
                newToast("output.state_locked")
                return
            }

            // add as slide bg instead of layout bg
            if (keys.ctrlKey) {
                const slideSettings = _show().slides([slideId]).get("settings")
                const oldData = { style: clone(slideSettings) }
                newData = { style: { ...clone(slideSettings), backgroundImage: newData.path } }

                history({ id: "slideStyle", oldData, newData, location: { page: "edit", show: get(activeShow)!, slide: slideId } })
                return
            }

            if (newData.name && slide.group === mediaName) {
                showsCache.update((shows) => {
                    if (!shows[showId]?.slides?.[slideId]) return shows
                    shows[showId].slides[slideId].group = removeExtension(newData.name)
                    return shows
                })
            }

            return h
        }

        const show = _show().get()
        if (!show || !data.length) return
        const showMedia = { ...show.media }
        const entries = data.map((entry) => {
            if (isSlideMedia(entry) && !backgroundChoice) return { slide: makeSlide(entry) }
            // Ctrl held on a slide center (or website/OMT/Blackmagic sources): keep the background layer.
            const id = uid()
            showMedia[id] = entry
            return { slide: { group: removeExtension(entry.name || ""), color: null, settings: {}, notes: "", items: [] }, layout: { background: id } }
        })
        h.id = "slide"
        h.newData = { ...insertMediaSlides(show, entries, drop.index, uid), media: showMedia }

        return h
}

const slideDropAudio = async ({ drag, drop }: Data, h: History) => {
        h.id = "showAudio"

        let data = drag.data

        if (drag.id === "files") {
            data = []
            drag.data.forEach((a) => {
                const extension: string = getExtension(a.name)
                if (files[drop.id].includes(extension)) {
                    data.push({
                        path: a.path || window.api.showFilePath(a),
                        name: removeExtension(a.name),
                        type: getMediaType(extension)
                    })
                }
            })
        }

        if (drop.trigger?.includes("end")) drop.index!--
        h.location!.layoutSlide = drop.index

        data.forEach((audio) => {
            h.newData = { name: audio.name || audio.path || audio.id, path: audio.path || audio.id, type: "audio" }
            history(h)
        })
}

// HELPERS

function createSlideAction(triggerId: string, slideIndex: number, data: any, removeExisting = false) {
    const ref = getLayoutRef()[slideIndex]
    if (!ref) return
    const actions: any = ref.data?.actions || {}
    const slideActions: any[] = actions.slideActions || []

    // Check if this action type can have multiple instances
    const actionDataConfig = actionData[triggerId]
    const canAddMultiple = actionDataConfig?.canAddMultiple

    if (removeExisting || !canAddMultiple) {
        const existingIndex = slideActions.findIndex((a) => a.triggers?.[0] === triggerId)
        if (existingIndex > -1) slideActions.splice(existingIndex, 1)
    }

    const actionValues = { [triggerId]: data }
    slideActions.push({ id: uid(), triggers: [triggerId], actionValues })

    actions.slideActions = slideActions
    return actions
}
