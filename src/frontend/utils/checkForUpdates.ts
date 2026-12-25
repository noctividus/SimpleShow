import { get } from "svelte/store"
import { UPDATES_ENABLED } from "../../types/BuildConfig"
import { Main } from "../../types/IPC/Main"
import type { UpdateCheckResult, UpdateStatus } from "../../types/Updates"
import { requestMain } from "../IPC/main"
import { activePopup, alertUpdates, isDev, popupData, special } from "./../stores"

const CHECK_TIMEOUT = 60000

// Asks the main process to check GitHub Releases (noctividus/SimpleShow) through electron-updater.
// Nothing is downloaded by a check; downloading only starts after the user confirms.
export async function getUpdateData(_currentVersion: string, includeBeta: boolean, manual = true): Promise<UpdateCheckResult> {
    if (!UPDATES_ENABLED) return { status: "disabled", currentVersion: _currentVersion }

    const result = await requestMain(Main.AUTO_UPDATE, { manual, includeBeta }, undefined, CHECK_TIMEOUT)
    return result || { status: "error", currentVersion: _currentVersion, message: "The update check did not respond." }
}

// Startup check: shows the confirmation popup when a newer release exists.
export function checkForUpdates(currentVersion: string) {
    if (!UPDATES_ENABLED || get(isDev) || get(alertUpdates) === false) return
    const includeBeta = currentVersion.includes("-beta") || !!get(special).betaVersionAlert

    getUpdateData(currentVersion, includeBeta, false)
        .then((result) => {
            if (result.status !== "available") return
            showUpdatePrompt(result)
        })
        .catch((error) => {
            console.warn(error)
        })
}

export function showUpdatePrompt(result: UpdateCheckResult, attempt = 0) {
    // don't replace a popup the user is already working in; try again shortly
    if (get(activePopup) !== null && get(activePopup) !== "update_manager") {
        if (attempt < 30) setTimeout(() => showUpdatePrompt(result, attempt + 1), 2000)
        return
    }

    popupData.set({
        latestVersion: result.latestVersion || "",
        currentVersion: result.currentVersion,
        changelog: result.notes || "",
        phase: "available",
        percent: 0
    })
    activePopup.set("new_update")
}

// Progress/result of a download the user confirmed.
export function handleUpdateStatus(status: UpdateStatus) {
    if (!status) return

    const current = get(popupData) || {}
    popupData.set({
        ...current,
        latestVersion: status.version || current.latestVersion || "",
        phase: status.state,
        percent: status.state === "downloaded" ? 100 : status.percent ?? current.percent ?? 0,
        error: status.state === "error" ? status.message || "" : ""
    })

    if (get(activePopup) !== "new_update") activePopup.set("new_update")
}
