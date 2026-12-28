import fs from "fs"
import os from "os"
import path from "path"

export interface LocalMediaCopyOptions {
    tempDirs?: string[]
    platform?: NodeJS.Platform
}

const URL_SCHEME_RE = /^(?:https?|data|blob|mailto):/i

function stripExtendedPrefix(rawPath: string): { normalized: string; isUnc: boolean } {
    if (/^\\\\\?\\UNC\\/i.test(rawPath)) {
        return { normalized: "\\\\" + rawPath.slice(8), isUnc: true }
    }
    if (/^\\\\\?\\/.test(rawPath)) {
        return { normalized: rawPath.slice(4), isUnc: false }
    }
    const isUnc = rawPath.startsWith("\\\\") || rawPath.startsWith("//")
    return { normalized: rawPath, isUnc }
}

function isInsideDir(targetPath: string, dirPath: string, caseInsensitive: boolean): boolean {
    if (!dirPath) return false
    const normTarget = targetPath.replaceAll("/", "\\")
    const normDir = dirPath.replaceAll("/", "\\").replace(/\\+$/, "")
    if (!normDir) return false

    const t = caseInsensitive ? normTarget.toLowerCase() : normTarget
    const d = caseInsensitive ? normDir.toLowerCase() : normDir

    return t === d || t.startsWith(d + "\\")
}

/**
 * Returns true if a dropped file path is in a volatile or external location
 * (system temp directory, non-C: drive on Windows, or UNC network share)
 * where SimpleShow's file reference could later go missing.
 */
export function needsLocalMediaCopy(filePath: string, opts: LocalMediaCopyOptions = {}): boolean {
    if (!filePath || typeof filePath !== "string") return false
    const trimmed = filePath.trim()
    if (!trimmed) return false
    if (URL_SCHEME_RE.test(trimmed)) return false

    const platform = opts.platform ?? process.platform
    const isWin = platform === "win32"

    const { normalized, isUnc } = stripExtendedPrefix(trimmed)

    // UNC network paths (\\server\share\... or //server/share/...)
    if (isWin && isUnc) return true

    // Known temp directory patterns across platforms
    const backslashPath = normalized.replaceAll("/", "\\")
    if (/\\appdata\\local\\temp(?:\\|$)/i.test(backslashPath)) return true
    if (/\\windows\\temp(?:\\|$)/i.test(backslashPath)) return true

    const slashPath = normalized.replaceAll("\\", "/")
    if (/^\/(?:private\/)?tmp(?:\/|$)/.test(slashPath)) return true
    if (/^\/(?:private\/)?var\/folders(?:\/|$)/.test(slashPath)) return true

    // Explicit / runtime temp directories (os.tmpdir(), TEMP, TMP)
    const tempDirs = opts.tempDirs ?? [os.tmpdir(), process.env.TEMP, process.env.TMP].filter((d): d is string => Boolean(d))
    for (const dir of tempDirs) {
        if (isInsideDir(normalized, dir, isWin)) return true
    }

    // On Windows, any drive letter other than C: (e.g. USB sticks, external drives, mapped network drives)
    if (isWin) {
        const driveMatch = normalized.match(/^([a-zA-Z]):(?:[\\/]|$)/)
        if (driveMatch && driveMatch[1].toUpperCase() !== "C") {
            return true
        }
    }

    return false
}

export interface DestinationPathResult {
    destPath: string
    reuseExisting: boolean
}

/**
 * Picks a safe destination path inside destDir without clobbering a different existing file.
 * If an existing file matches via isSameFile, reuses it instead of creating a duplicate.
 */
export function getUniqueDestinationPath(
    destDir: string,
    fileName: string,
    existsSync: (p: string) => boolean = fs.existsSync,
    isSameFile?: (existingPath: string) => boolean
): DestinationPathResult {
    const initial = path.join(destDir, fileName)
    if (!existsSync(initial)) {
        return { destPath: initial, reuseExisting: false }
    }
    if (isSameFile?.(initial)) {
        return { destPath: initial, reuseExisting: true }
    }

    const ext = path.extname(fileName)
    const base = ext ? fileName.slice(0, -ext.length) : fileName

    let counter = 1
    while (counter < 10000) {
        const candidate = path.join(destDir, `${base} (${counter})${ext}`)
        if (!existsSync(candidate)) {
            return { destPath: candidate, reuseExisting: false }
        }
        if (isSameFile?.(candidate)) {
            return { destPath: candidate, reuseExisting: true }
        }
        counter++
    }

    return { destPath: path.join(destDir, `${base} (${Date.now()})${ext}`), reuseExisting: false }
}

/**
 * Copies the flagged paths into destDir and returns the resolved path array
 * (new local paths for flagged indices, original paths for non-flagged indices).
 */
export function copyMediaFilesToFolder(paths: string[], flaggedIndices: number[], destDir: string): string[] {
    const flaggedSet = new Set(flaggedIndices)
    fs.mkdirSync(destDir, { recursive: true })

    return paths.map((srcPath, idx) => {
        if (!flaggedSet.has(idx) || !srcPath) return srcPath
        if (!fs.existsSync(srcPath)) return srcPath

        const srcStat = fs.statSync(srcPath)
        const fileName = path.basename(srcPath)
        const resolvedSrc = path.resolve(srcPath).toLowerCase()

        const { destPath, reuseExisting } = getUniqueDestinationPath(destDir, fileName, fs.existsSync, (existingPath) => {
            if (path.resolve(existingPath).toLowerCase() === resolvedSrc) return true
            try {
                const existingStat = fs.statSync(existingPath)
                return !srcStat.isDirectory() && !existingStat.isDirectory() && existingStat.size === srcStat.size
            } catch {
                return false
            }
        })

        if (reuseExisting) return destPath

        if (srcStat.isDirectory()) {
            fs.cpSync(srcPath, destPath, { recursive: true })
        } else {
            fs.copyFileSync(srcPath, destPath)
        }

        return destPath
    })
}
