import path from "path"
// @ts-ignore
import WordExtractor from "word-extractor"
import { ToMain } from "../../types/IPC/ToMain"
import { sendToMain } from "../IPC/main"
import { extractPowerpointMedia } from "../output/ppt/pptMediaExtract"
import { beginMainImportJob, finishMainImportJob, isMainImportCanceled, registerImportCloser } from "./importJobs"
import { powerpointImportFailureMessage, preparePowerpointFile } from "../output/ppt/pptConvert"
import { pptToShow } from "../output/ppt/pptToShow"
import { asyncPool, createFolder, doesPathExist, getDataFolderPath, getExtension, readFileAsync, sanitizeFileName, toUnix } from "../utils/files"
import { filePathHashCode } from "./thumbnails"
import { decompressZip, decompressZipStream, isZip } from "./zip"

type FileData = { content: Buffer | string | object; path?: string; name?: string; extension?: string }

// Errors to show the user once the Importing progress dialog has closed (never fail silently).
let pendingImportAlerts: string[] = []

function queueImportAlert(message: string) {
    if (!pendingImportAlerts.includes(message)) pendingImportAlerts.push(message)
}

function showPendingImportAlerts() {
    const messages = pendingImportAlerts
    pendingImportAlerts = []
    if (!messages.length) return
    sendToMain(ToMain.ALERT, messages.join("<br><br>"))
}

const specialImports = {
    powerpoint: async (files: string[]) => {
        const data: FileData[] = []
        let index = 0
        for await (const filePath of files) {
            if (isMainImportCanceled()) break
            index++
            reportImportProgress(path.basename(filePath), index - 1, files.length)
            // Legacy .ppt files are converted to .pptx first (LibreOffice, then PowerPoint)
            const prepared = await preparePowerpointFile(filePath, currentImportJobId)
            if (prepared.status === "canceled") break
            if (prepared.status === "failed") {
                queueImportAlert(prepared.message)
                continue
            }
            try {
                const json = await pptToShow(prepared.path, zipHooks())
                if (isMainImportCanceled()) break
                if (json) data.push({ name: getFileName(filePath), content: json })
                else queueImportAlert(powerpointImportFailureMessage(filePath))
            } finally {
                prepared.cleanup()
            }
            reportImportProgress(path.basename(filePath), index, files.length)
        }

        return data
    },
    word: async (files: string[]) => {
        const data: FileData[] = []

        // https://www.npmjs.com/package/word-extractor
        const extractor = new WordExtractor()
        for await (const filePath of files) {
            try {
                const extracted = await extractor.extract(filePath)
                data.push({ name: getFileName(filePath), content: extracted.getBody() })
            } catch (err) {
                console.error(`Error importing Word file "${filePath}":`, err)
            }
        }

        return data
    },
    pdf: (files: string[]) => files,
    powerkey: (files: string[]) => files
}

export type ImportOptions = { stripFormatting?: boolean; targetShowId?: string; insertIndex?: number; jobId?: string }

function zipHooks() {
    return { shouldCancel: () => isMainImportCanceled(), registerCloser: (close: () => void) => registerImportCloser(close) }
}

let currentImportJobId: string | null = null

function reportImportProgress(detail: string, current: number, total: number) {
    if (!currentImportJobId) return
    sendToMain(ToMain.IMPORT_PROGRESS, { jobId: currentImportJobId, status: "update", detail, current, total, indeterminate: total <= 1 })
}

function withJob(options?: ImportOptions): ImportOptions {
    return { ...(options || {}), ...(currentImportJobId ? { jobId: currentImportJobId } : {}) }
}

function endImportJob(jobId: string) {
    sendToMain(ToMain.IMPORT_PROGRESS, { jobId, status: isMainImportCanceled(jobId) ? "canceled" : "done" })
    finishMainImportJob(jobId)
}

export async function importShow(id: string, files: string[] | null, options?: ImportOptions) {
    if (!files?.length) return

    const jobId = beginMainImportJob(options?.jobId)
    currentImportJobId = jobId
    const label = files.length === 1 ? path.basename(files[0]) : files.length + " files"
    sendToMain(ToMain.IMPORT_PROGRESS, { jobId, status: "start", detail: label, current: 0, total: files.length, indeterminate: true })

    pendingImportAlerts = []
    let handedToRenderer = false
    try {
        handedToRenderer = (await runImportShow(id, files, options)) === true
    } catch (err) {
        console.error("Import failed:", err)
        if (id === "powerpoint" && !isMainImportCanceled(jobId)) queueImportAlert(powerpointImportFailureMessage(files[0], (err as Error)?.message))
    } finally {
        // When the data was handed to the renderer, the renderer closes the dialog once it has built the show.
        const showAlerts = pendingImportAlerts.length > 0 && !isMainImportCanceled(jobId)
        // Close the progress dialog before showing an error, so the error is not hidden behind it.
        if (!handedToRenderer || isMainImportCanceled(jobId) || showAlerts) endImportJob(jobId)
        if (currentImportJobId === jobId) currentImportJobId = null
        if (showAlerts) showPendingImportAlerts()
        else pendingImportAlerts = []
    }
}

/** Returns true when the imported data was sent to the renderer (which finishes the job). */
async function runImportShow(id: string, files: string[], options?: ImportOptions): Promise<boolean> {

    const supported = ["freeshow", "freeshow_project", "freeshow_overlay", "freeshow_action", "freeshow_stage", "freeshow_theme", "txt", "word", "pdf", "powerpoint", "powerkey", "calendar"]
    if (!supported.includes(id)) return false
    let data: (FileData | string)[] = []

    if (id === "powerpoint" && options?.stripFormatting) {
        const importsFolder = getDataFolderPath("imports", "PowerPoint")
        let index = 0
        for await (const filePath of files) {
            if (isMainImportCanceled()) break
            index++
            reportImportProgress(path.basename(filePath), index - 1, files.length)
            const rawName = path.basename(filePath, path.extname(filePath))
            // Legacy .ppt files are converted to .pptx first (LibreOffice, then PowerPoint)
            const prepared = await preparePowerpointFile(filePath, currentImportJobId)
            if (prepared.status === "canceled") break
            if (prepared.status === "failed") {
                queueImportAlert(prepared.message)
                continue
            }
            try {
                const safeName = sanitizeFileName(rawName)
                const outputFolder = createFolder(path.join(importsFolder, `${safeName}_${Date.now()}`))
                const extracted = await extractPowerpointMedia(prepared.path, outputFolder, zipHooks())
                if (isMainImportCanceled()) break
                if (extracted) data.push({ name: rawName, content: { ...extracted, name: rawName } })
                else queueImportAlert(powerpointImportFailureMessage(filePath))
            } catch (err) {
                console.error(`Error stripping PowerPoint media from "${filePath}":`, err)
                if ((err as Error)?.message !== "Import canceled" && !isMainImportCanceled()) queueImportAlert(powerpointImportFailureMessage(filePath, (err as Error)?.message))
            } finally {
                prepared.cleanup()
            }
        }
        if (isMainImportCanceled()) return false
        if (data.length) {
            sendToMain(ToMain.IMPORT2, { channel: "powerpoint_media", data, options: withJob(options) })
            return true
        }
        if (!pendingImportAlerts.length) queueImportAlert("Invalid format")
        return false
    }

    if (id === "freeshow_project") {
        return await importProject(files)
    }
    if (id === "freeshow_overlay") {
        return await importOverlay(files)
    }

    const zip = ["zip"]
    const zipFiles = files.filter((a) => zip.includes(a.slice(a.lastIndexOf(".") + 1).toLowerCase()))
    if (zipFiles.length) {
        data = await decompressZip(zipFiles)
        if (isMainImportCanceled()) return false
        if (data.length) {
            sendToMain(ToMain.IMPORT2, { channel: id, data, options: withJob(options) })
            return true
        }
        return false
    }

    if (id in specialImports) data = await specialImports[id as keyof typeof specialImports](files)
    else {
        // Plain text, FreeShow, and Calendar files
        await asyncPool(20, files, async (file) => {
            const batchData = await readFile(file, "utf8")
            data.push(batchData)
        })
    }

    if (isMainImportCanceled()) return false
    if (!data.length) return false

    sendToMain(ToMain.IMPORT2, { channel: id, data, options: withJob(options) })
    return true
}

async function readFile(filePath: string, encoding: BufferEncoding = "utf8") {
    let content = ""

    const name: string = getFileName(filePath) || ""
    const extension: string = getExtension(filePath)

    try {
        content = await readFileAsync(filePath, encoding)
    } catch (err) {
        console.error("Error reading file:", (err as Error).stack)
    }

    return { content, path: filePath, name, extension }
}

const getFileName = (filePath: string) => path.basename(filePath).slice(0, path.basename(filePath).lastIndexOf("."))

// PROJECT

async function importProject(files: string[]): Promise<boolean> {

    // some .project files are plain JSON and others are zip
    const zipFiles: string[] = []
    const jsonFiles: string[] = []
    await asyncPool(20, files, async (file) => {
        const zip = await isZip(file)
        if (zip) zipFiles.push(file)
        else jsonFiles.push(file)
    })

    const data: FileData[] = []
    await asyncPool(20, jsonFiles, async (file) => {
        data.push(await readFile(file))
    })

    const importFolder = getDataFolderPath("imports", "Projects")

    for (const zipFile of zipFiles) {
        const dataFile = await extractZipDataAndMedia(zipFile, importFolder)
        if (dataFile) data.push(dataFile)
    }

    // remove folder if no files stored
    // if (!readFolder(importFolder).length) deleteFolder(importFolder)

    // might have alerted an error, so just return if there is no data
    if (!data.length || isMainImportCanceled()) return false

    sendToMain(ToMain.IMPORT2, { channel: "freeshow_project", data, options: withJob() })
    return true
}

// OVERLAY

async function importOverlay(files: string[]): Promise<boolean> {

    // some .fsoverlay files are plain JSON and others are zip
    const zipFiles: string[] = []
    const jsonFiles: string[] = []
    await asyncPool(20, files, async (file) => {
        const zip = await isZip(file)
        if (zip) zipFiles.push(file)
        else jsonFiles.push(file)
    })

    const data: FileData[] = []
    await asyncPool(20, jsonFiles, async (file) => {
        data.push(await readFile(file))
    })

    const importFolder = getDataFolderPath("imports", "Overlays")

    for (const zipFile of zipFiles) {
        const dataFile = await extractZipDataAndMedia(zipFile, importFolder)
        if (dataFile) data.push(dataFile)
    }

    if (!data.length || isMainImportCanceled()) return false

    sendToMain(ToMain.IMPORT2, { channel: "freeshow_overlay", data, options: withJob() })
    return true
}

/// ZIP ///

async function extractZipDataAndMedia(filePath: string, importFolder: string) {
    const initialData = await decompressZip([filePath])
    const dataFile = initialData.find((a) => a.name === "data.json")
    if (!dataFile) return

    let content = dataFile.content as string
    const dataContent = JSON.parse(content)

    const filePathMap = new Map<string, string>()
    const replacedMedia: { [key: string]: string } = {}

    dataContent.files?.forEach((rawPath: string) => {
        if (!rawPath || typeof rawPath !== "string") return
        if (rawPath.startsWith("data:") || rawPath.startsWith("http://") || rawPath.startsWith("https://") || rawPath.startsWith("blob:") || rawPath.startsWith("freeshow-protected://")) return

        // check if path already exists on the system
        if (doesPathExist(rawPath)) return

        const unixPath = toUnix(rawPath)
        const extension = path.posix.extname(unixPath)
        const fileName = path.posix.basename(unixPath)
        const hashedFileName = `${path.posix.basename(unixPath, extension)}__${filePathHashCode(rawPath)}${extension}`

        // get file path hash to prevent the same file importing multiple times
        // this also ensures files with the same name don't get overwritten
        const ext = path.posix.extname(fileName)
        const pathHash = `${path.posix.basename(unixPath, ext)}_${filePathHashCode(unixPath)}${ext}`
        const newMediaPath = path.posix.join(toUnix(importFolder), pathHash)

        replacedMedia[rawPath] = newMediaPath

        if (doesPathExist(newMediaPath)) return

        // map input name to output path for file extraction
        filePathMap.set(hashedFileName, newMediaPath)
        filePathMap.set(fileName, newMediaPath)
    })

    // extract files directly to their final paths
    await decompressZipStream(filePath, true, {
        getOutputPath: (fileName: string) => filePathMap.get(fileName)
    })

    // replace files
    const escapeJSON = (value: string) => value.replace(/\\/g, "\\\\")
    Object.entries(replacedMedia).forEach(([oldPath, newPath]) => {
        const windowsPath = oldPath.replace(/\//g, "\\")
        const unixPath = oldPath.replace(/\\/g, "/")
        const escapedWindowsPath = escapeJSON(windowsPath)

        const pathVariants = [oldPath, windowsPath, unixPath, escapedWindowsPath]

        pathVariants.forEach((variant) => {
            // convert \ to \\
            const escapedPattern = variant.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&")
            const replacementPath = escapeJSON(newPath)
            const regex = new RegExp(escapedPattern, "g")
            content = content.replace(regex, replacementPath)
        })
    })

    dataFile.content = content
    return dataFile
}
