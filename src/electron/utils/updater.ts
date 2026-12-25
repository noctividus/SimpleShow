import { app } from "electron"
import { autoUpdater } from "electron-updater"
import { isProd, mainWindow } from ".."
import { UPDATES_ENABLED } from "../../types/BuildConfig"
import { MAIN } from "../../types/IPC/Main"
import { ToMain } from "../../types/IPC/ToMain"
import type { UpdateCheckOptions, UpdateCheckResult, UpdateStatus } from "../../types/Updates"
import { describeUpdateError, getUpdateFeed, releaseNotesToText, shouldAllowPrerelease } from "./updaterLogic"

// SimpleShow never downloads or installs an update in the background.
// Downloads start only after the user confirms, and the install runs right after that download.
autoUpdater.autoDownload = false
autoUpdater.autoInstallOnAppQuit = false

let listenersReady = false
let userConfirmedDownload = false
let availableVersion = ""

function sendStatus(status: UpdateStatus) {
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents || mainWindow.webContents.isDestroyed?.()) return
    mainWindow.webContents.send(MAIN, { channel: ToMain.UPDATE_STATUS, data: status })
}

function configureUpdater(includeBeta: boolean) {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.allowPrerelease = shouldAllowPrerelease(app.getVersion(), includeBeta)
    autoUpdater.setFeedURL(getUpdateFeed())

    if (listenersReady) return
    listenersReady = true

    autoUpdater.on("download-progress", (progress) => {
        if (!userConfirmedDownload) return
        sendStatus({ state: "downloading", version: availableVersion, percent: Math.round(progress?.percent || 0) })
    })

    autoUpdater.on("update-downloaded", (info) => {
        if (!userConfirmedDownload) return
        userConfirmedDownload = false
        sendStatus({ state: "downloaded", version: info?.version || availableVersion })
        // give the window a moment to show "Installing..." before quitting
        setTimeout(() => autoUpdater.quitAndInstall(true, true), 1500)
    })

    autoUpdater.on("error", (err) => {
        console.error("Auto-update error:", err)
        if (!userConfirmedDownload) return
        userConfirmedDownload = false
        sendStatus({ state: "error", version: availableVersion, message: describeUpdateError(err) })
    })
}

// Checks GitHub Releases for a newer SimpleShow version. Never downloads anything.
export default async function checkForUpdates(options?: UpdateCheckOptions): Promise<UpdateCheckResult> {
    const currentVersion = app.getVersion()

    if (!UPDATES_ENABLED) return { status: "disabled", currentVersion }
    if (!isProd) return { status: "dev", currentVersion }

    try {
        configureUpdater(!!options?.includeBeta)
        const result = await autoUpdater.checkForUpdates()

        if (result?.isUpdateAvailable && result.updateInfo?.version) {
            availableVersion = result.updateInfo.version
            return {
                status: "available",
                currentVersion,
                latestVersion: availableVersion,
                notes: releaseNotesToText(result.updateInfo.releaseNotes),
                releaseUrl: `https://github.com/noctividus/SimpleShow/releases`
            }
        }

        return { status: "none", currentVersion, latestVersion: result?.updateInfo?.version || currentVersion }
    } catch (err) {
        console.error("Auto-update check failed:", err)
        return { status: "error", currentVersion, message: describeUpdateError(err) }
    }
}

// Called only after the user chose "Update now". Downloads, then installs and restarts.
export async function downloadAndInstallUpdate() {
    if (!UPDATES_ENABLED || !isProd) return
    if (userConfirmedDownload) return

    userConfirmedDownload = true
    sendStatus({ state: "downloading", version: availableVersion, percent: 0 })

    try {
        autoUpdater.autoDownload = false
        autoUpdater.autoInstallOnAppQuit = false
        await autoUpdater.downloadUpdate()
    } catch (err) {
        console.error("Auto-update download failed:", err)
        if (userConfirmedDownload) {
            userConfirmedDownload = false
            sendStatus({ state: "error", version: availableVersion, message: describeUpdateError(err) })
        }
    }
}
