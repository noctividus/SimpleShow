import { get } from "svelte/store"
import type { Selected } from "../../../types/Main"
import { activeEdit, activeShow, outputs, refreshEditSlide, selected, shows, showsCache } from "../../stores"
import { newToast } from "../../utils/common"
import { translateText } from "../../utils/language"
import { confirmCustom } from "../../utils/popup"
import { clone } from "./array"
import { clearAllSlidesFromShow, countShowSlides, getProjectShowIds, showHasSlides } from "./deleteAllSlides"

export { getProjectShowIds }
import { history } from "./history"
import { setOutput } from "./output"
import { loadShows } from "./setShow"

function escapeHtml(text: string) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

/**
 * "Delete all Slides" from the project show right-click menu.
 * Asks for confirmation, then removes every slide from the selected show(s) without deleting the show.
 */
export async function deleteAllSlidesFromShows(sel: Selected | null, contextElem: HTMLElement | null) {
    const ids = getProjectShowIds(sel, contextElem, get(activeShow)?.id || "")
    if (!ids.length) return

    // shows are loaded lazily, so make sure we have the slide contents
    await loadShows(ids)

    const existing = ids.filter((id) => !!get(showsCache)[id])
    const unlocked = existing.filter((id) => !get(shows)[id]?.locked && !get(showsCache)[id]?.locked)
    if (existing.length && !unlocked.length) {
        newToast("show.locked")
        return
    }

    const targets = unlocked.filter((id) => showHasSlides(get(showsCache)[id]))
    if (!targets.length) return

    const lines = targets.map((id) => {
        const show = get(showsCache)[id]
        const count = countShowSlides(show)
        const name = escapeHtml(show.name || get(shows)[id]?.name || "")
        return `<li><b>${name}</b>: ${count} ${translateText(count === 1 ? "popup.delete_all_slides_slide" : "popup.delete_all_slides_slides")}</li>`
    })

    const prompt = `<b>${translateText("actions.delete_all_slides")}</b><br><br>${translateText("popup.delete_all_slides_confirm")}:<ul style="list-style-position: inside;margin: 8px 0 14px;">${lines.join("")}</ul>${translateText("popup.delete_all_slides_detail")}`
    if (!(await confirmCustom(prompt))) return

    targets.forEach((id) => {
        const current = get(showsCache)[id]
        if (!current) return

        history({ id: "UPDATE", newData: { data: clearAllSlidesFromShow(clone(current)) }, oldData: { id }, location: { page: "show", id: "show" } })
    })

    clearReferencesToShows(targets)
}

/** Drop slide selections and output slides that pointed at slides of the cleared shows. */
function clearReferencesToShows(showIds: string[]) {
    const cleared = new Set(showIds)

    const sel = get(selected)
    const activeId = get(activeShow)?.id || ""
    if ((sel.id === "slide" || sel.id === "group") && cleared.has(activeId)) selected.set({ id: null, data: [] })

    const edit = get(activeEdit)
    if (edit?.slide !== undefined && edit?.slide !== null && cleared.has(edit.showId || activeId)) {
        activeEdit.update((a) => ({ ...a, slide: null, items: [] }))
        refreshEditSlide.set(true)
    }

    Object.entries(get(outputs)).forEach(([outputId, output]: [string, any]) => {
        const slideId = output?.out?.slide?.id
        if (slideId && cleared.has(slideId)) setOutput("slide", null, false, outputId)
    })
}
