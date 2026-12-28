import { get } from "svelte/store"
import type { Show } from "../../../types/Show"
import { fixShowIssues } from "../../converters/importHelpers"
import { requestMain } from "../../IPC/main"
import { cachedShowsData, categories, notFound, saved, shows, showsCache, textCache } from "../../stores"
import { invalidateSearchIndex } from "../../utils/searchFast"
import { Main } from "./../../../types/IPC/Main"
import { convertOldShowValues } from "./legacyShow"
import { getShowCacheId, updateCachedShow } from "./show"

export { convertOldShowValues }

export async function setShow(id: string, value: "delete" | Show): Promise<Show> {
    let previousValue: Show

    // update cache data if loading from shows list
    if (value !== "delete" && !get(showsCache)[id]) {
        const showRef = get(shows)[id]
        if (showRef && value) {
            value.name = showRef.name
            value.category = showRef.category || null
            value.timestamps = showRef.timestamps || value.timestamps || { created: Date.now(), modified: null, used: null }
            value.quickAccess = showRef.quickAccess || {}
            if (showRef.origin) value.origin = showRef.origin
            if (showRef.private) value.private = true
            if (showRef.locked) value.locked = true
            // the shows list is the source of truth for sidebar placement:
            // a show moved to root (folder undefined) must not get an old folder back from its file
            if (showRef.folder) value.folder = showRef.folder
            else delete value.folder
            if (typeof showRef.order === "number") value.order = showRef.order
            else delete value.order

            // fix "broken" shows:
            if (!value.settings) value.settings = { activeLayout: "", template: null }
            if (!value.meta) value.meta = {}
            if (!value.slides) value.slides = {}
            if (!value.layouts) value.layouts = {}
            if (!value.media) value.media = {}

            value = await convertOldShowValues(value)
        }
    }

    // remove from not found list
    if (value !== "delete" && get(notFound).show.includes(id)) {
        notFound.update((a) => {
            a.show = a.show.filter((x) => x !== id)
            return a
        })
    }

    showsCache.update((a) => {
        previousValue = a[id]
        if (value === "delete") delete a[id]
        else if (value) {
            saveTextCache(id, value)
            a[id] = value
        }
        // send(OUTPUT, ["SHOWS"], a)

        return a
    })

    shows.update((a) => {
        if (value === "delete") delete a[id]
        else if (!a[id] && value) {
            a[id] = {
                name: value.name,
                category: value.category,
                timestamps: value.timestamps,
                quickAccess: value.quickAccess || {}
            }

            if (value.origin) a[id].origin = value.origin
            if (value.private) a[id].private = true
            if (value.locked) a[id].locked = true
            if (value.folder) a[id].folder = value.folder
            if (typeof value.order === "number") a[id].order = value.order
        }

        return a
    })

    console.info("SHOW UPDATED: ", id, value)

    if (value && value !== "delete") {
        cachedShowsData.update((a) => {
            const customId = getShowCacheId(id, get(showsCache)[id])
            a[customId] = updateCachedShow(id, value)
            return a
        })
    }

    // add to shows index
    // if (update) {
    //   console.log("UPDATE SHOW")
    //   window.api.send(STORE, { channel: "SHOW", data: { id, value: get(shows)[id] } })
    // }

    return previousValue!
}

const currentlyLoading = new Map<string, Promise<void>>()
const lastFailed = new Map<string, number>()

async function loadSingleShow(id: string) {
    let promise = currentlyLoading.get(id)
    if (promise) return promise

    const isNotFound = get(notFound).show.includes(id)
    if (isNotFound && Date.now() - (lastFailed.get(id) || 0) < 5000) return

    if (isNotFound) lastFailed.set(id, Date.now())

    promise = (async () => {
        try {
            const data = await requestMain(Main.SHOW, { name: get(shows)[id]?.name, id })
            if (!data || data.error || !data.content) {
                const targetId = data?.id || id
                notFound.update((a) => {
                    if (!a.show.includes(targetId)) a.show.push(targetId)
                    return a
                })
                lastFailed.set(targetId, Date.now())
                return
            }

            if (get(showsCache)[data.id]) return

            let content = data.content[1]
            if (typeof content === "string") {
                content = JSON.parse(content)
                if (!content?.[1]?.name) return
                content = content[1]
            }

            notFound.update((a) => {
                const index = a.show.indexOf(data.id)
                if (index > -1) a.show.splice(index, 1)
                return a
            })
            lastFailed.delete(data.id)

            const show = fixShowIssues(content)
            if (!show) return

            await setShow(data.id || data.content[0], show)
        } catch (err) {
            console.error("Error loading show:", id, err)
            lastFailed.set(id, Date.now())
        } finally {
            currentlyLoading.delete(id)
        }
    })()

    currentlyLoading.set(id, promise)
    return promise
}

export async function loadShows(s: string[], deleting = false) {
    const savedBeforeLoading = !deleting && get(saved)

    const promises: Promise<void>[] = []
    s.forEach((id) => {
        if (!get(shows)[id]) {
            notFound.update((a) => {
                if (!a.show.includes(id)) a.show.push(id)
                return a
            })
        } else if (!get(showsCache)[id]) {
            const promise = loadSingleShow(id)
            if (promise) promises.push(promise)
        }
    })

    if (promises.length) {
        await Promise.all(promises)
        if (savedBeforeLoading) setTimeout(() => saved.set(true), 200)
    }
}

let updateTimeout: NodeJS.Timeout | null = null
let tempCache: { [key: string]: string } = {}
export function saveTextCache(id: string, show: Show) {
    // Skip generated shows and archived categories; legacy references remain searchable.
    if (!show?.slides || ["calendar", "canva", "interaction"].includes(show?.reference?.type || "") || get(categories)[show.category || ""]?.isArchive) return

    const txt = getTextCacheString(show)
    tempCache[id] = txt

    // prevent rapid updates
    if (updateTimeout) clearTimeout(updateTimeout)
    updateTimeout = setTimeout(() => {
        textCache.set({ ...get(textCache), ...tempCache })
        tempCache = {}
        invalidateSearchIndex()
    }, 1000)
}
function getTextCacheString(show: Show) {
    const getLineText = (line: any) => {
        const text = line?.text
        if (Array.isArray(text)) return text.map((part) => part?.value || "").join("")
        return ""
    }

    return Object.values(show.slides)
        .flatMap((slide) => slide?.items)
        .flatMap((item) => item?.lines || [])
        .map((line) => getLineText(line))
        .join(" ")
        .toLowerCase()
    // .replace(/[^a-z0-9 ]+/g, "")

    // encode
    // txt = window.btoa(txt)
    // txt = Buffer.from(txt).toString("base64")
    // Buffer.from(encode, 'base64').toString('utf-8')
    // window.atob(encode)
}
