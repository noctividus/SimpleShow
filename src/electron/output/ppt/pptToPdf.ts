import fs from "fs"
import path from "path"
import { isMac, isWindows } from "../.."
import { ToMain } from "../../../types/IPC/ToMain"
import { sendToMain } from "../../IPC/main"
import { openURL } from "../../IPC/responsesMain"
import { beginMainImportJob, finishMainImportJob, isMainImportCanceled } from "../../data/importJobs"
import { getSofficePath, powerPointConvert, runTracked } from "./pptConvert"
import { getDataFolderPath, sanitizeFileName, selectFilesDialog } from "../../utils/files"

export async function pptToPdf() {
    const files = await selectFilesDialog("", { name: "PowerPoint", extensions: ["ppt", "pptx"] }, false)
    if (!files.length) return

    const pptPath = files[0]
    const outputFolder = getDataFolderPath("imports", "PowerPoint")
    const safeName = sanitizeFileName(path.basename(pptPath, path.extname(pptPath)))
    const pdfPath = path.join(outputFolder, `${safeName}.pdf`)

    processPptToPdf(pptPath, pdfPath, outputFolder)
}

async function processPptToPdf(inputPath: string, outputPath: string, outputFolder: string) {
    if (!fs.existsSync(inputPath) || !fs.lstatSync(inputPath).isFile()) {
        sendToMain(ToMain.TOAST, "Input file does not exist or is a directory")
        return
    }

    const jobId = beginMainImportJob()
    sendToMain(ToMain.IMPORT_PROGRESS, { jobId, status: "start", detail: path.basename(inputPath), indeterminate: true })
    let handedOff = false

    try {
    // 1. Try LibreOffice first
    if (await convertWithLibreOffice(inputPath, outputPath, outputFolder, jobId)) {
        if (isMainImportCanceled(jobId)) return
        sendToMain(ToMain.IMPORT2, { channel: "pdf", data: [outputPath], options: { jobId } })
        handedOff = true
        return
    }
    if (isMainImportCanceled(jobId)) return

    // 2. Try PowerPoint if LibreOffice is not installed or failed
    if (await convertWithPowerPoint(inputPath, outputPath, jobId)) {
        if (isMainImportCanceled(jobId)) return
        sendToMain(ToMain.IMPORT2, { channel: "pdf", data: [outputPath], options: { jobId } })
        handedOff = true
        return
    }
    if (isMainImportCanceled(jobId)) return

    // 3. Both failed or not installed -> Alert user and open LibreOffice download link
    sendToMain(ToMain.ALERT, isWindows ? "LibreOffice or PowerPoint is not installed or not found in default location.<br>Upon LibreOffice installation, it's recommended to enable the 'Add to PATH' option." : isMac ? "LibreOffice or PowerPoint is not installed or not found" : "LibreOffice is not installed or not found")
    setTimeout(() => openURL("https://www.libreoffice.org/download/"), 500)
    } finally {
        // Canceled or failed: close the dialog. On success the PDF import step continues the same job.
        if (!handedOff) sendToMain(ToMain.IMPORT_PROGRESS, { jobId, status: isMainImportCanceled(jobId) ? "canceled" : "done" })
        if (!handedOff) finishMainImportJob(jobId)
    }
}

// SHELL (runTracked / getSofficePath / PowerPoint conversion are shared with the legacy .ppt -> .pptx converter in pptConvert.ts)

async function convertWithLibreOffice(inputPath: string, outputPath: string, outputFolder: string, jobId: string): Promise<boolean> {
    try {
        const sofficePath = getSofficePath()
        await runTracked(sofficePath, ["--headless", "--convert-to", "pdf", "--outdir", outputFolder, inputPath], { timeout: 120000 }, jobId)
        return !isMainImportCanceled(jobId) && fs.existsSync(outputPath)
    } catch (err) {
        return false
    }
}

async function convertWithPowerPoint(inputPath: string, outputPath: string, jobId: string): Promise<boolean> {
    // PowerPoint not available or failed -> false
    await powerPointConvert(inputPath, outputPath, "pdf", jobId)
    return !isMainImportCanceled(jobId) && fs.existsSync(outputPath)
}
