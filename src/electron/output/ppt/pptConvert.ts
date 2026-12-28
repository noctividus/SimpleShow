import { spawn } from "child_process"
import fs from "fs"
import os from "os"
import path from "path"
import { isMainImportCanceled, trackImportChild } from "../../data/importJobs"

// Legacy binary PowerPoint (.ppt, OLE2 compound file) support.
// .ppt files are converted to .pptx with LibreOffice (first) or Microsoft PowerPoint (fallback),
// then fed into the normal .pptx importers. Pure Node (no Electron imports) so it can be unit tested.

const OLE2_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
const ZIP_SIGNATURES = [Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from([0x50, 0x4b, 0x05, 0x06]), Buffer.from([0x50, 0x4b, 0x07, 0x08])]

export type PowerpointFileKind = "pptx" | "legacy-ppt" | "unknown"

export function readFileHeader(filePath: string, length = 8): Buffer {
    let fd: number | null = null
    try {
        fd = fs.openSync(filePath, "r")
        const buf = Buffer.alloc(length)
        const read = fs.readSync(fd, buf, 0, length, 0)
        return buf.subarray(0, read)
    } catch {
        return Buffer.alloc(0)
    } finally {
        if (fd !== null) {
            try {
                fs.closeSync(fd)
            } catch {}
        }
    }
}

export function isOle2Signature(header: Buffer): boolean {
    return header.length >= OLE2_SIGNATURE.length && header.subarray(0, OLE2_SIGNATURE.length).equals(OLE2_SIGNATURE)
}

export function isZipSignature(header: Buffer): boolean {
    return ZIP_SIGNATURES.some((sig) => header.length >= sig.length && header.subarray(0, sig.length).equals(sig))
}

/**
 * Classify a PowerPoint file by its magic bytes (preferred) and extension.
 * - ZIP header (PK..) -> pptx, even if the file is named .ppt
 * - OLE2 header (D0 CF 11 E0 A1 B1 1A E1) -> legacy .ppt, even if the file is named .pptx
 * - Otherwise a .ppt extension -> legacy .ppt (conversion will fail with a clear error if unreadable)
 */
export function detectPowerpointKind(filePath: string, header: Buffer = readFileHeader(filePath)): PowerpointFileKind {
    if (isZipSignature(header)) return "pptx"
    if (isOle2Signature(header)) return "legacy-ppt"
    if (path.extname(filePath).toLowerCase() === ".ppt") return "legacy-ppt"
    return "unknown"
}

export function isLegacyPptFile(filePath: string): boolean {
    return detectPowerpointKind(filePath) === "legacy-ppt"
}

// ---- External converters ----

export function runTracked(command: string, args: string[], options: { timeout: number; env?: NodeJS.ProcessEnv }, jobId?: string | null): Promise<boolean> {
    return new Promise((resolve) => {
        let child: ReturnType<typeof spawn>
        try {
            child = spawn(command, args, { windowsHide: true, env: options.env })
        } catch {
            resolve(false)
            return
        }
        trackImportChild(child, jobId)
        const timer = setTimeout(() => {
            try {
                child.kill()
            } catch {}
        }, options.timeout)
        child.on("error", () => {
            clearTimeout(timer)
            resolve(false)
        })
        child.on("exit", (code) => {
            clearTimeout(timer)
            resolve(code === 0)
        })
    })
}

const DEFAULT_SOFFICE_PATHS: Record<string, string[]> = {
    win32: [path.join(process.env.PROGRAMFILES || "C:\\Program Files", "LibreOffice", "program", "soffice.exe"), path.join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "LibreOffice", "program", "soffice.exe")],
    darwin: ["/Applications/LibreOffice.app/Contents/MacOS/soffice"],
    linux: ["/usr/bin/soffice", "/usr/bin/libreoffice"]
}

export function getSofficePath(): string {
    const paths = DEFAULT_SOFFICE_PATHS[process.platform] || []
    return paths.find((p) => fs.existsSync(p)) || "soffice"
}

function pathToFileUrl(p: string): string {
    const normalized = path.resolve(p).replace(/\\/g, "/")
    return "file:///" + normalized.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")
}

/** Convert with LibreOffice into outputFolder. Returns true when the command ran (caller checks the output file). */
export async function libreOfficeConvert(inputPath: string, outputFolder: string, format: "pdf" | "pptx", jobId?: string | null): Promise<boolean> {
    const sofficePath = getSofficePath()
    // A private user profile avoids clashing with a running LibreOffice instance and works when the default profile isn't writable.
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "simpleshow-lo-profile-"))
    try {
        return await runTracked(sofficePath, ["--headless", "--norestore", "-env:UserInstallation=" + pathToFileUrl(profileDir), "--convert-to", format, "--outdir", outputFolder, inputPath], { timeout: 180000 }, jobId)
    } finally {
        try {
            fs.rmSync(profileDir, { recursive: true, force: true })
        } catch {}
    }
}

const POWERPOINT_FORMATS = { pdf: 32, pptx: 24 } as const // ppSaveAsPDF = 32, ppSaveAsOpenXMLPresentation = 24

/**
 * Build the Windows PowerShell COM script to convert a presentation.
 * Closes only the presentation we opened and only calls $ppt.Quit() when PowerPoint
 * was not already running AND no other presentations remain open.
 */
export function buildWindowsPowerPointConvertScript(format: "pdf" | "pptx"): string {
    const fmt = POWERPOINT_FORMATS[format]
    return [
        "$in = $env:PPT_IN;",
        "$out = $env:PPT_OUT;",
        "$wasRunning = @(Get-Process -Name POWERPNT -ErrorAction SilentlyContinue).Count -gt 0;",
        "$ppt = New-Object -ComObject PowerPoint.Application;",
        "$doc = $null;",
        "try {",
        "    $ppt.DisplayAlerts = 1;",
        "    $doc = $ppt.Presentations.Open([IO.Path]::GetFullPath($in), -1, 0, 0);",
        `    $doc.SaveAs([IO.Path]::GetFullPath($out), ${fmt});`,
        "} finally {",
        "    if ($doc -ne $null) {",
        "        try { $doc.Close() } catch {}",
        "        [Runtime.InteropServices.Marshal]::ReleaseComObject($doc) | Out-Null;",
        "    }",
        "    if (-not $wasRunning -and $ppt.Presentations.Count -eq 0) {",
        "        try { $ppt.Quit() } catch {}",
        "    }",
        "    [Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null;",
        "}"
    ].join(" ")
}

/** Convert with Microsoft PowerPoint (Windows COM or macOS AppleScript). Returns true when the command ran. */
export async function powerPointConvert(inputPath: string, outputPath: string, format: "pdf" | "pptx", jobId?: string | null): Promise<boolean> {
    const platform = process.platform
    if (platform !== "win32" && platform !== "darwin") return false
    try {
        if (platform === "win32") {
            const script = buildWindowsPowerPointConvertScript(format)
            return await runTracked("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { timeout: 120000, env: { ...process.env, PPT_IN: inputPath, PPT_OUT: outputPath } }, jobId)
        }
        const saveAs = format === "pdf" ? "save as PDF" : "save as Open XML presentation"
        const script = 'tell application "Microsoft PowerPoint"\nset theDoc to open (POSIX file "' + inputPath.replace(/"/g, '\\"') + '")\nsave theDoc in (POSIX file "' + outputPath.replace(/"/g, '\\"') + '") as ' + saveAs + "\nclose theDoc saving no\nend tell"
        return await runTracked("osascript", ["-e", script], { timeout: 120000 }, jobId)
    } catch {
        return false
    }
}

// ---- Legacy .ppt -> .pptx ----

export type LegacyPptConversion =
    | { status: "converted"; pptxPath: string; converter: "libreoffice" | "powerpoint"; cleanup: () => void }
    | { status: "canceled" }
    | { status: "failed"; message: string }

export type LegacyPptConvertDeps = {
    libreOffice?: (inputPath: string, outputFolder: string, jobId?: string | null) => Promise<boolean>
    powerPoint?: (inputPath: string, outputPath: string, jobId?: string | null) => Promise<boolean>
    isCanceled?: (jobId?: string | null) => boolean
    tempRoot?: string
}

function escapeHtml(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

/** User-facing message when a legacy .ppt file could not be converted. */
export function legacyPptFailureMessage(filePath: string): string {
    const name = escapeHtml(path.basename(filePath))
    const apps = process.platform === "linux" ? "LibreOffice" : "LibreOffice or Microsoft PowerPoint"
    return "Could not import <b>" + name + "</b>.<br><br>This is an older PowerPoint (.ppt) file, which SimpleShow converts to .pptx using " + apps + ". The conversion failed, usually because " + apps + " is not installed.<br><br>Install " + apps + ", or open the file in PowerPoint and save it as .pptx, then import it again."
}

/** User-facing message when a PowerPoint file could not be read/imported. */
export function powerpointImportFailureMessage(filePath: string, reason?: string): string {
    const name = escapeHtml(path.basename(filePath))
    const detail = reason ? "<br><br>" + escapeHtml(reason) : ""
    return "Could not import <b>" + name + "</b>.<br><br>The PowerPoint file could not be read. It may be damaged, password protected, or not a PowerPoint file." + detail
}

function findConvertedPptx(folder: string, inputPath: string): string | null {
    const expected = path.join(folder, path.basename(inputPath, path.extname(inputPath)) + ".pptx")
    if (fs.existsSync(expected) && fs.statSync(expected).size > 0) return expected
    try {
        const found = fs.readdirSync(folder).find((f) => f.toLowerCase().endsWith(".pptx"))
        if (found) {
            const full = path.join(folder, found)
            if (fs.statSync(full).size > 0) return full
        }
    } catch {}
    return null
}

function removeFolder(folder: string) {
    try {
        fs.rmSync(folder, { recursive: true, force: true })
    } catch {}
}

/**
 * Convert a legacy .ppt file to .pptx in a fresh temp folder.
 * Tries LibreOffice first, then Microsoft PowerPoint. Never throws.
 */
export async function convertLegacyPptToPptx(inputPath: string, jobId?: string | null, deps: LegacyPptConvertDeps = {}): Promise<LegacyPptConversion> {
    const libreOffice = deps.libreOffice || ((input: string, outDir: string, job?: string | null) => libreOfficeConvert(input, outDir, "pptx", job))
    const powerPoint = deps.powerPoint || ((input: string, out: string, job?: string | null) => powerPointConvert(input, out, "pptx", job))
    const isCanceled = deps.isCanceled || ((job?: string | null) => isMainImportCanceled(job))

    if (isCanceled(jobId)) return { status: "canceled" }

    let tempDir: string
    try {
        tempDir = fs.mkdtempSync(path.join(deps.tempRoot || os.tmpdir(), "simpleshow-ppt-"))
    } catch {
        return { status: "failed", message: legacyPptFailureMessage(inputPath) }
    }
    const cleanup = () => removeFolder(tempDir)

    // Keep the original base name so downstream importers name things after the original deck.
    const baseName = path.basename(inputPath, path.extname(inputPath))

    // 1. LibreOffice
    const loDir = path.join(tempDir, "lo")
    try {
        fs.mkdirSync(loDir, { recursive: true })
        await libreOffice(inputPath, loDir, jobId)
    } catch {}
    if (isCanceled(jobId)) {
        cleanup()
        return { status: "canceled" }
    }
    const loOut = findConvertedPptx(loDir, inputPath)
    if (loOut) return { status: "converted", pptxPath: loOut, converter: "libreoffice", cleanup }

    // 2. Microsoft PowerPoint
    const ppDir = path.join(tempDir, "pp")
    const ppOut = path.join(ppDir, baseName + ".pptx")
    try {
        fs.mkdirSync(ppDir, { recursive: true })
        await powerPoint(inputPath, ppOut, jobId)
    } catch {}
    if (isCanceled(jobId)) {
        cleanup()
        return { status: "canceled" }
    }
    const ppFound = findConvertedPptx(ppDir, inputPath)
    if (ppFound) return { status: "converted", pptxPath: ppFound, converter: "powerpoint", cleanup }

    cleanup()
    return { status: "failed", message: legacyPptFailureMessage(inputPath) }
}

export type PreparedPowerpointFile =
    | { status: "ready"; path: string; legacy: boolean; cleanup: () => void }
    | { status: "canceled" }
    | { status: "failed"; message: string }

/** If the file is a legacy .ppt, convert it to a temp .pptx; otherwise return it unchanged. */
export async function preparePowerpointFile(filePath: string, jobId?: string | null, deps: LegacyPptConvertDeps = {}): Promise<PreparedPowerpointFile> {
    if (!isLegacyPptFile(filePath)) return { status: "ready", path: filePath, legacy: false, cleanup: () => {} }
    const result = await convertLegacyPptToPptx(filePath, jobId, deps)
    if (result.status === "converted") return { status: "ready", path: result.pptxPath, legacy: true, cleanup: result.cleanup }
    return result
}

