import { get } from "svelte/store"
import { uid } from "uid"
import type { Show } from "../../types/Show"
import { ShowObj } from "../classes/Show"
import { history } from "../components/helpers/history"
import { checkName } from "../components/helpers/show"
import { defaultItem, getLine } from "../components/show/formatTextEditor"
import { activePopup, activeProject, activeShow, alertMessage, drawerTabsData, splitLines } from "../stores"
import { translateText } from "../utils/language"
import { beginImportProgress, finishImportProgress, isImportCanceled, updateImportProgress } from "../utils/importProgress"
import { setTempShows } from "./importHelpers"

export function getQuickExample() {
    const tip = translateText("create_show.quick_text_example_tip")
    const line = translateText("create_show.quick_text_example_text")
    return `${tip}...\n\n${line} 1\n${line} 2\n\n${line} 3\n${line} 4`
}

// convert .txt files to shows
export function convertTexts(files: { content: string; name?: string; extension?: string }[], jobId?: string) {
    jobId = beginImportProgress({ jobId, detail: files.length === 1 ? files[0]?.name || "" : files.length + " files", current: 0, total: files.length, indeterminate: files.length <= 1 })
    const job = jobId

    let activeCategory = get(drawerTabsData).shows?.activeSubTab
    if (activeCategory === "all" || activeCategory === "unlabeled") activeCategory = null
    const tempShows: { id: string; show: Show }[] = []

    setTimeout(() => {
      try {
        let index = 0
        for (const { content, name } of files || []) {
            if (isImportCanceled(job)) return
            updateImportProgress(job, { detail: name || "", current: index++, total: files.length, indeterminate: files.length <= 1 })
            const showData = convertText({ name, category: activeCategory, text: content, returnData: true })
            tempShows.push(showData)
        }

        if (isImportCanceled(job)) return
        setTempShows(tempShows)
      } catch (err) {
        console.error("Text import failed:", err)
      } finally {
        finishImportProgress(job)
      }
    }, 50)
}

// Blank lines separate slides. All nonblank text is literal, including brackets and metadata-like lines.
export function convertText({ name = "", origin = "", category = null, text, returnData = false }: any) {
    text = typeof text === "string" ? text.replace(/\r\n?/g, "\n") : ""
    const layoutID = uid()
    const show: Show = new ShowObj(false, category, layoutID)
    if (origin) show.origin = origin
    show.name = checkName(name || trimNameFromString(text))
    const lineLimit = Math.floor(Number(get(splitLines)))

    text.split(/\n[ \t]*\n/)
        .filter((block: string) => block.trim())
        .forEach((block: string) => {
            const lines = block.split("\n")
            while (lines.length) {
                const id = uid()
                const chunk = lines.splice(0, lineLimit > 0 ? lineLimit : lines.length)
                show.slides[id] = {
                    group: "Slide",
                    color: null,
                    settings: {},
                    notes: "",
                    items: [{ ...defaultItem, lines: chunk.map((line) => getLine(line)) }]
                }
                show.layouts[layoutID].slides.push({ id })
            }
        })

    const showId = uid()
    if (returnData) return { id: showId, show }
    const selectedIndex = get(activeShow)?.index === undefined ? undefined : get(activeShow)!.index! + 1
    history({ id: "UPDATE", newData: { data: show, remember: { project: get(activeProject), index: selectedIndex } }, oldData: { id: showId }, location: { page: "show", id: "show" } })
    return { id: showId, show }
}

export function trimNameFromString(text: string) {
    const name =
        (text || "")
            .split(/\r?\n/)
            .find((line) => line.trim())
            ?.trim() || ""
    return name.slice(0, 38)
}

export function similarity(s1: string, s2: string): number {
    if (!s1.length && !s2.length) return 1.0
    const maxLength = Math.max(s1.length, s2.length)
    if (maxLength === 0) return 1.0

    return (maxLength - editDistance(s1, s2)) / maxLength
}

function editDistance(s1: string, s2: string): number {
    const str1 = s1.toLowerCase()
    const str2 = s2.toLowerCase()
    const costs: number[] = Array.from({ length: str2.length + 1 }, (_, i) => i)

    for (let i = 1; i <= str1.length; i++) {
        let lastValue = i
        for (let j = 1; j <= str2.length; j++) {
            const newValue = str1[i - 1] === str2[j - 1] ? costs[j - 1] : Math.min(costs[j - 1], lastValue, costs[j]) + 1
            costs[j - 1] = lastValue
            lastValue = newValue
        }
        costs[str2.length] = lastValue
    }
    return costs[str2.length]
}
