import { get } from "svelte/store"
import type { SyncProviderId } from "../../electron/cloud/syncManager"
import { Main } from "../../types/IPC/Main"
import { isLocalFile } from "../components/helpers/media"
import { loadShows } from "../components/helpers/setShow"
import { requestMain, sendMain } from "../IPC/main"
import { activeEdit, activePopup, activeShow, alertMessage, cloudSyncData, deletedShows, focusMode, popupData, renamedShows, saved, scripturesCache, shows, showsCache, special } from "../stores"
import { isMainWindow, newToast, setStatus } from "./common"
import { save } from "./save"

export async function setupCloudSync(auto: boolean = false, providerId: SyncProviderId = "s3") {

    if (get(cloudSyncData).enabled === false) {
        return
    }
    if (auto && get(cloudSyncData).id && get(cloudSyncData).team) {
        if (!(await requestMain(Main.CAN_SYNC, { id: providerId }))) {
            return
        }
        await syncWithCloud()
        return
    }
    if (!(await requestMain(Main.CAN_SYNC, { id: providerId }))) {
        if (!auto) {
            cloudSyncData.update((a) => ({ ...a, enabled: false }))
            alertMessage.set("Could not connect to cloud storage. Check the connection settings and try again.")
            activePopup.set("alert")
        }
        return
    }

    const teams = (await requestMain(Main.GET_TEAMS, { id: providerId })) || []
    if (!teams.length) {
        return
    }


    if (teams.length === 1) {
        chooseTeam({ id: teams[0].id, churchId: teams[0].churchId, name: teams[0].name, count: 1 }, providerId)
        return
    }

    const teamsOptions = teams.map((a) => ({ id: a.id, churchId: a.churchId, name: a.name, icon: "people" }))
    popupData.set({ type: "choose_team", teams: teamsOptions })
    activePopup.set("cloud_sync")
}

export async function chooseTeam(team: { id: string; churchId: string; name: string; count?: number }, id: SyncProviderId = "s3") {
    const deviceName = get(cloudSyncData).deviceName || (await requestMain(Main.GET_DEVICE_NAME))


    cloudSyncData.update((a) => {
        a = { ...a, id, enabled: true, deviceName, team }
        return a
    })

    const existingData = await requestMain(Main.CLOUD_DATA, { id, churchId: team.churchId, teamId: team.id })
    if (existingData) {
        // ensure previous popup is closed first to prevent Svelte bug "locking" popup
        activePopup.set(null)
        setTimeout(() => activePopup.set("cloud_method"), 250)
        return
    }

    if (get(activePopup) === "cloud_sync") activePopup.set(null)
    syncWithCloud(true)
}

export let isSyncing = false
// let lastSync = 0
export async function syncWithCloud(initialize: boolean = false, isClosing: boolean = false) {
    if (isSyncing) return false
    // skip if synced less than half a minute ago
    // if (!initialize && Date.now() - lastSync < 30000) return false

    const data = get(cloudSyncData)
    if (!data.enabled || data.id !== "s3" || !data.team) {
        return false
    }

    const method = data.cloudMethod || "merge"

    if (initialize) {
        // save & backup
        save(false, { backup: true, isAutoBackup: true })
        return false
    }

    isSyncing = true
    setStatus("syncing")

    // save any unsaved local changes before syncing with cloud
    if (!get(saved)) await save(false)

    if (method === "replace") {
        // reset cached data
        if (!get(focusMode)) showsCache.set({})
        scripturesCache.set({})
        deletedShows.set([])
        renamedShows.set([])
        activeShow.set(null)
        activeEdit.set({ items: [] })
    }


    const timeout = 5 * 60 * 1000 // 5 minutes
    const status = await requestMain(Main.CLOUD_SYNC, { id: data.id as any, churchId: data.team.churchId, teamId: data.team.id, method }, () => {}, timeout)
    isSyncing = false

    if (!status) {
        return
    }

    // set back to merge
    if (method === "replace" || method === "upload") {
        cloudSyncData.update((a) => {
            a.cloudMethod = "merge"
            return a
        })
    }

    if (!status.success) {
        newToast("Error: " + (status.error || "Sync failed"))
        setStatus("error", 1)
        return false
    }

    setStatus("synced", 3)

    if (isClosing) {
        return true
    }

    // reset cached shows that were downloaded from cloud
    const downloaded = status.downloadedShowIds || []
    if (downloaded.length) {
        showsCache.update((a) => {
            downloaded.forEach((id) => delete a[id])
            return a
        })
    }

    // reload current show
    const currentlyActive = get(activeShow)?.id || ""
    if (get(shows)[currentlyActive]) loadShows([currentlyActive])

    // set status back to saved
    setTimeout(() => saved.set(true), 100)

    // console.log(status.changedFiles)

    // lastSync = Date.now()
    return true
}

// copy media files to one media sync folder for easy syncing
export function addToMediaFolder(filePath: string) {
    if (get(cloudSyncData).enabled === false || !get(cloudSyncData).id || !get(special).cloudSyncMediaFolder) return

    // ensure it's a valid local file path
    if (!isLocalFile(filePath)) return
    if (filePath.includes("freeshow-cache") || filePath.includes("media-cache")) return
    if (!isMainWindow()) return

    sendMain(Main.MEDIA_FOLDER_COPY, { paths: [filePath] })
}

