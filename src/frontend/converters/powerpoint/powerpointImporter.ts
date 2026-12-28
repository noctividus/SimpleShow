import { get } from "svelte/store"
import { uid } from "uid"
import type { ExtractedPptMediaResult } from "../../../electron/output/ppt/pptMediaExtract"
import type { Media, Show, Slide, SlideData } from "../../../types/Show"
import { ShowObj } from "../../classes/Show"
import { history } from "../../components/helpers/history"
import { insertMediaSlides } from "../../components/helpers/mediaSlides"
import { checkName } from "../../components/helpers/show"
import { activePage, activePopup, activeShow, alertMessage, drawerTabsData, shows, showsCache } from "../../stores"
import { beginImportProgress, finishImportProgress, isImportCanceled, updateImportProgress } from "../../utils/importProgress"
import { newToast } from "../../utils/common"
import { translateText } from "../../utils/language"
import { createCategory, setTempShows } from "../importHelpers"
import { PowerPointPackage } from "./PowerPointHelper"
import { buildPowerpointSlideEntries, buildStrippedMediaEntries, type BuiltSlideEntry } from "./powerpointSlides"

export { buildPowerpointSlideEntries, buildStrippedMediaEntries, type BuiltSlideEntry }

export type PowerpointImportOptions = {
    stripFormatting?: boolean
    targetShowId?: string
    insertIndex?: number
    jobId?: string
}

function appendEntriesToOpenShow(
    targetShowId: string | undefined,
    entries: BuiltSlideEntry[],
    extraMedia: { [key: string]: Media },
    insertIndex?: number,
    customFonts?: { name: string; path: string }[]
): boolean {
    if (!targetShowId || !entries.length) return false
    if (get(shows)[targetShowId]?.locked) return false
    const show = get(showsCache)[targetShowId]
    if (!show) return false

    const activeLayout = show.settings?.activeLayout
    if (!activeLayout || !show.layouts?.[activeLayout]) return false

    const showMedia = { ...(show.media || {}), ...extraMedia }
    const inserted = insertMediaSlides(show, entries, insertIndex, uid)

    if (customFonts?.length) {
        const existingFonts = show.settings.customFonts || []
        const merged = [...existingFonts]
        for (const font of customFonts) {
            if (!merged.some((f) => f.name === font.name && f.path === font.path)) merged.push(font)
        }
        showsCache.update((cache) => {
            if (cache[targetShowId]?.settings) cache[targetShowId].settings.customFonts = merged
            return cache
        })
    }

    const currentShowRef = get(activeShow)?.id === targetShowId ? get(activeShow)! : { id: targetShowId }
    history({
        id: "slide",
        newData: { ...inserted, media: showMedia },
        location: { page: get(activePage), show: currentShowRef, layout: activeLayout }
    })

    activePopup.set(null)
    newToast("main.finished")
    return true
}

function buildShowFromEntries(
    name: string,
    categoryId: string,
    entries: BuiltSlideEntry[],
    extraMedia: { [key: string]: Media },
    origin?: string,
    customFonts?: { name: string; path: string }[]
): { id: string; show: Show } {
    const layoutID = uid()
    const showId = uid()
    const show: Show = new ShowObj(false, categoryId, layoutID, Date.now())
    show.name = checkName(name, showId)
    if (origin) show.origin = origin
    if (customFonts?.length) show.settings.customFonts = customFonts

    const slides: { [key: string]: Slide } = {}
    const layoutSlides: SlideData[] = []

    for (const entry of entries) {
        const id = uid()
        slides[id] = entry.slide
        layoutSlides.push({ ...(entry.layout || {}), id })
    }

    show.slides = slides
    show.media = { ...extraMedia }
    show.layouts = { [layoutID]: { name: translateText("example.default"), notes: "", slides: layoutSlides } }

    return { id: showId, show }
}

function escapeHtml(text: string) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

/** Show a user-facing error after the Importing progress dialog has closed. */
function alertImportFailure(jobId: string | null | undefined, names: string[], reason?: string) {
    if (isImportCanceled(jobId)) return
    finishImportProgress(jobId)
    const list = names.filter(Boolean).map((n) => "<b>" + escapeHtml(n) + "</b>").join(", ")
    const detail = reason ? "<br><br>" + escapeHtml(reason) : ""
    alertMessage.set("Could not import " + (list || "the PowerPoint file") + ".<br><br>The PowerPoint file could not be read. It may be damaged, password protected, or not a PowerPoint file." + detail)
    activePopup.set("alert")
}

export function convertPowerpoint(files: any[], options?: PowerpointImportOptions) {
    const jobId = beginImportProgress({ jobId: options?.jobId, detail: files.length === 1 ? files[0]?.name || "PowerPoint" : files.length + " PowerPoint files", current: 0, total: files.length, indeterminate: true })
    if (isImportCanceled(jobId)) {
        finishImportProgress(jobId)
        return
    }

    // use selected category (or Presentation if no specific is selected)
    let categoryId = get(drawerTabsData).shows?.activeSubTab
    if (categoryId === "all" || categoryId === "unlabeled") categoryId = createCategory("presentation", "presentation", { isDefault: true })

    const tempShows: any[] = []

    setTimeout(() => {
      const failedFiles: string[] = []
      let importedSomething = false
      try {
        if (isImportCanceled(jobId)) return
        const allAppendedEntries: BuiltSlideEntry[] = []
        const allAppendedMedia: { [key: string]: Media } = {}
        const allFonts: { name: string; path: string }[] = []

        files.forEach(({ name, content }: any, fileIndex: number) => {
            if (isImportCanceled(jobId)) return
            updateImportProgress(jobId, { detail: name || "PowerPoint", current: fileIndex, total: files.length, indeterminate: files.length <= 1 })
            let pkg: PowerPointPackage
            try {
                pkg = new PowerPointPackage(content)
            } catch {
                failedFiles.push(name || "PowerPoint")
                return
            }
            const presentationPart = pkg.getPresentation()
            if (!presentationPart) {
                failedFiles.push(name || "PowerPoint")
                return
            }

            const contentPaths = content.contentPaths || {}
            const fonts = getAllFontNames(contentPaths)
            allFonts.push(...fonts)

            const convertedSlides = pkg.getSlides()
            const { entries, media } = buildPowerpointSlideEntries(convertedSlides, uid)

            if (options?.targetShowId) {
                allAppendedEntries.push(...entries)
                Object.assign(allAppendedMedia, media)
                importedSomething = importedSomething || entries.length > 0
                return
            }

            const built = buildShowFromEntries(name, categoryId, entries, media, "powerpoint", fonts)
            const meta = getCoreProperties(content["docProps/core.xml"])
            if (meta) {
                built.show.meta = {
                    title: meta["dc:title"] || built.show.name,
                    artist: meta["dc:creator"] || ""
                }
                const created = new Date(meta["dcterms:created"] || 0).getTime()
                const modified = new Date(meta["dcterms:modified"] || 0).getTime()
                if (created || modified) built.show.timestamps = { created: created || modified, modified: modified || created, used: null }
            }

            tempShows.push(built)
        })

        if (isImportCanceled(jobId)) return

        if (options?.targetShowId) {
            if (appendEntriesToOpenShow(options.targetShowId, allAppendedEntries, allAppendedMedia, options.insertIndex, allFonts)) {
                importedSomething = true
                return
            }
            // Fallback if target show disappeared before import finished
            if (allAppendedEntries.length) {
                const fallbackName = files[0]?.name || "PowerPoint"
                tempShows.push(buildShowFromEntries(fallbackName, categoryId, allAppendedEntries, allAppendedMedia, "powerpoint", allFonts))
            }
        }

        if (tempShows.length) {
            setTempShows(tempShows)
            importedSomething = true
        }
      } catch (err) {
        console.error("PowerPoint import failed:", err)
        failedFiles.push(...files.map((f: any) => f?.name || "PowerPoint").filter((n: string) => !failedFiles.includes(n)))
        ;(failedFiles as any).reason = (err as Error)?.message
      } finally {
        finishImportProgress(jobId)
        if (!isImportCanceled(jobId) && (failedFiles.length || !importedSomething)) {
            alertImportFailure(jobId, failedFiles.length ? failedFiles : files.map((f: any) => f?.name || "PowerPoint"), (failedFiles as any).reason)
        }
      }
    }, 10)
}

export function importStrippedPowerpoint(files: { name?: string; content: ExtractedPptMediaResult }[], options?: PowerpointImportOptions) {
    const jobId = beginImportProgress({ jobId: options?.jobId, detail: files.length === 1 ? files[0]?.name || "PowerPoint" : files.length + " PowerPoint files", current: 0, total: files.length, indeterminate: true })
    try {
    if (isImportCanceled(jobId)) return
    let categoryId = get(drawerTabsData).shows?.activeSubTab
    if (categoryId === "all" || categoryId === "unlabeled") categoryId = createCategory("presentation", "presentation", { isDefault: true })

    const allEntries: BuiltSlideEntry[] = []
    const allMedia: { [key: string]: Media } = {}
    const tempShows: { id: string; show: Show }[] = []

    let fileIndex = 0
    for (const file of files) {
        if (isImportCanceled(jobId)) return
        updateImportProgress(jobId, { detail: file.name || "PowerPoint", current: fileIndex++, total: files.length, indeterminate: files.length <= 1 })
        const extracted = file.content
        if (!extracted?.items?.length) continue
        const { entries, media } = buildStrippedMediaEntries(extracted.items, uid)
        if (options?.targetShowId) {
            allEntries.push(...entries)
            Object.assign(allMedia, media)
        } else {
            tempShows.push(buildShowFromEntries(file.name || extracted.name || "PowerPoint", categoryId, entries, media, "powerpoint"))
        }
    }

    if (isImportCanceled(jobId)) return

    if (options?.targetShowId) {
        if (allEntries.length && appendEntriesToOpenShow(options.targetShowId, allEntries, allMedia, options.insertIndex)) {
            return
        }
        if (allEntries.length) {
            tempShows.push(buildShowFromEntries(files[0]?.name || "PowerPoint", categoryId, allEntries, allMedia, "powerpoint"))
        }
    }

    if (tempShows.length) {
        setTempShows(tempShows)
    } else {
        newToast("No media files found in PowerPoint")
    }
    } catch (err) {
        console.error("PowerPoint media import failed:", err)
        alertImportFailure(jobId, files.map((f) => f.name || "PowerPoint"), (err as Error)?.message)
    } finally {
        finishImportProgress(jobId)
    }
}

// docProps/core.xml (parsed with preserveOrder) -> { "dc:title": "..." }
function getCoreProperties(json: any): { [key: string]: string } | null {
    const props = Array.isArray(json) ? json.find((n) => n?.["cp:coreProperties"])?.["cp:coreProperties"] : null
    if (!Array.isArray(props)) return null

    const values: { [key: string]: string } = {}
    props.forEach((prop) => {
        const key = Object.keys(prop || {}).find((k) => k !== ":@")
        const text = key ? prop[key]?.[0]?.["#text"] : null
        if (key && text != null) values[key] = String(text)
    })
    return values
}

function getAllFontNames(contentPaths: Record<string, string>) {
    const fontNames: { name: string; path: string }[] = []
    Object.keys(contentPaths).forEach((key) => {
        if (key.startsWith("ppt/fonts/") && key.endsWith(".fntdata")) {
            const fileName = key.slice(key.lastIndexOf("/") + 1)
            const match = fileName.match(/^(.+?)-?(regular|bold|italic|boldItalic)?\.fntdata$/i)
            if (match) {
                const name = spaceOnUppercase(match[1])
                fontNames.push({ name, path: contentPaths[key] })
            }
        }
    })
    return fontNames
}

function spaceOnUppercase(str: string) {
    // should not have space if there are multiple uppercase in a row (e.g., "PT Sans" not "P T Sans")
    return str.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
}
