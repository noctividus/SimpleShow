import path from "path"
import { createFolder, getDataFolderPath, sanitizeFileName } from "../../utils/files"
import { parsePptxToJson, type ZipReadHooks } from "./pptMediaExtract"

// Extract .pptx contents (zip) and convert XML files to JSON
// Media and fonts are streamed directly to disk to avoid OOM with large embedded videos.
export async function pptToShow(filePath: string, hooks?: ZipReadHooks) {
    try {
        console.info("Starting PPT importing...")
        const rawName = path.basename(filePath, path.extname(filePath))
        const fileName = sanitizeFileName(rawName)
        const importsFolder = getDataFolderPath("imports", "PowerPoint")
        const contentFolder = createFolder(path.join(importsFolder, fileName))

        return await parsePptxToJson(filePath, contentFolder, hooks)
    } catch (err: any) {
        console.error("PPT convertion failed for", filePath, err)
        // Failures are reported to the user by the caller (import.ts), after the progress dialog closes.
        return null
    }
}
