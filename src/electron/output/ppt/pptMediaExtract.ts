import crypto from "crypto"
import { XMLParser } from "fast-xml-parser"
import fs from "fs"
import path from "path"
import { convertHeicFile, isHeicPath } from "../../utils/heicConvert"
import yauzl from "yauzl"

export type ExtractedPptMediaKind = "image" | "video" | "audio"

export interface ExtractedPptMediaItem {
    path: string
    name: string
    kind: ExtractedPptMediaKind
    slideIndex: number
    zipPath: string
}

export interface ExtractedPptMediaResult {
    name: string
    items: ExtractedPptMediaItem[]
}

const VIDEO_EXTS = new Set(["mp4", "webm", "ogv", "mov", "m4v", "3gp", "3g2", "avi", "mkv", "flv", "mpeg", "mpg", "wmv"])
const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "aac", "m4a", "flac", "wma", "opus", "aiff", "aif", "weba", "mid"])
const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "bmp", "svg", "webp", "tiff", "tif", "jfif", "avif", "heic"])

const XML_OPTIONS = {
    ignoreAttributes: false,
    attributeNamePrefix: "",
    preserveOrder: true,
    allowBooleanAttributes: true,
    ignoreDeclaration: true,
    trimValues: false,
    parseTagValue: false
}

function sanitizeZipPath(name: string): string {
    return name
        .replace(/\\/g, "/")
        .replace(/^([a-zA-Z]:|\/)/, "")
        .split("/")
        .filter((segment) => segment && segment !== "." && segment !== "..")
        .join("/")
}

export type ZipReadHooks = { shouldCancel?: () => boolean; registerCloser?: (close: () => void) => () => void }

function extractZipEntries(
    filePath: string,
    getOutputPath?: (safeZipPath: string) => string | undefined,
    hooks?: ZipReadHooks
): Promise<{ name: string; content: Buffer | string }[]> {
    return new Promise((resolve, reject) => {
        const entries: { name: string; content: Buffer | string }[] = []
        let finished = false

        const fail = (err: unknown, zipfile?: yauzl.ZipFile) => {
            if (finished) return
            finished = true
            if (zipfile) {
                try {
                    zipfile.close()
                } catch {}
            }
            reject(err instanceof Error ? err : new Error(String(err)))
        }

        const done = () => {
            if (finished) return
            finished = true
            resolve(entries)
        }

        yauzl.open(filePath, { lazyEntries: true, decodeStrings: false } as any, (err, zipfile) => {
            if (err || !zipfile) {
                fail(err || new Error("Failed to open zipfile"))
                return
            }

            const unregister = hooks?.registerCloser?.(() => fail(new Error("Import canceled"), zipfile))
            zipfile.once("close", () => unregister?.())

            zipfile.on("entry", (entry: yauzl.Entry) => {
                if (finished) return
                if (hooks?.shouldCancel?.()) {
                    fail(new Error("Import canceled"), zipfile)
                    return
                }
                const rawName = (entry.fileName as unknown as Buffer).toString("utf8")
                if (/\/$/.test(rawName)) {
                    zipfile.readEntry()
                    return
                }

                const safeName = sanitizeZipPath(rawName)
                const outputPath = getOutputPath?.(safeName)

                zipfile.openReadStream(entry, (streamErr, readStream) => {
                    if (streamErr || !readStream) {
                        fail(streamErr || new Error(`Failed to open entry ${safeName}`), zipfile)
                        return
                    }

                    if (outputPath) {
                        fs.mkdirSync(path.dirname(outputPath), { recursive: true })
                        const ws = fs.createWriteStream(outputPath)
                        readStream.on("error", (e) => fail(e, zipfile))
                        ws.on("error", (e) => fail(e, zipfile))
                        ws.on("finish", () => {
                            entries.push({ name: safeName, content: outputPath })
                            zipfile.readEntry()
                        })
                        readStream.pipe(ws)
                        return
                    }

                    const chunks: Buffer[] = []
                    readStream.on("data", (chunk: Buffer) => chunks.push(chunk))
                    readStream.on("error", (e) => fail(e, zipfile))
                    readStream.on("end", () => {
                        entries.push({ name: safeName, content: Buffer.concat(chunks) })
                        zipfile.readEntry()
                    })
                })
            })

            zipfile.on("end", done)
            zipfile.on("error", (e) => fail(e, zipfile))
            zipfile.readEntry()
        })
    })
}

function parseXml(xmlText: string): any {
    const parser = new XMLParser(XML_OPTIONS)
    return parser.parse(xmlText)
}

/**
 * Extract a .pptx zip archive into parsed XML JSON plus extracted ppt/media and ppt/fonts file paths.
 * Pure Node (no Electron imports) so it can be shared by pptToShow and unit tests.
 */
export async function parsePptxToJson(filePath: string, contentFolder: string, hooks?: ZipReadHooks): Promise<any> {
    fs.mkdirSync(contentFolder, { recursive: true })

    const entries = await extractZipEntries(filePath, (safeName) => {
        if (safeName.startsWith("ppt/media/") || safeName.startsWith("ppt/fonts/")) {
            return path.join(contentFolder, path.basename(safeName))
        }
        return undefined
    }, hooks)

    const json: any = {}
    const contentPaths: Record<string, string> = {}

    for (const entry of entries) {
        const entryName = entry.name

        if (entryName.startsWith("ppt/media/") || entryName.startsWith("ppt/fonts/")) {
            contentPaths[entryName] = entry.content as string
            continue
        }

        if (entryName.endsWith(".xml") || entryName.endsWith(".rels")) {
            const xmlText = typeof entry.content === "string" ? entry.content : entry.content.toString("utf8")
            try {
                json[entryName] = parseXml(xmlText)
            } catch (err) {
                console.error("Failed to parse XML for", entryName, err)
                json[entryName] = xmlText
            }
            continue
        }

        json[entryName] = entry.content
    }

    json.contentPaths = contentPaths
    return json
}

// ---- Strip Formatting: ordered, slide-only, deduplicated media extraction ----

type RelEntry = { id: string; type: string; target: string; targetMode: string }

function parseRels(nodes: any): Map<string, RelEntry> {
    const map = new Map<string, RelEntry>()
    if (!Array.isArray(nodes)) return map

    const relsRoot = nodes.find((n) => n?.Relationships)?.Relationships
    if (!Array.isArray(relsRoot)) return map

    for (const node of relsRoot) {
        if (!node || !("Relationship" in node)) continue
        const attrs = node[":@"] || {}
        const id = attrs.Id || attrs.id || ""
        const type = attrs.Type || attrs.type || ""
        const target = attrs.Target || attrs.target || ""
        const targetMode = attrs.TargetMode || attrs.targetMode || ""
        if (id && target) map.set(id, { id, type, target, targetMode })
    }
    return map
}

function resolveOpcPath(basePartPath: string, relativeTarget: string): string {
    const normalizedBase = basePartPath.replace(/\\/g, "/").replace(/^\/+/, "")
    const cleanTarget = relativeTarget.replace(/\\/g, "/")
    if (cleanTarget.startsWith("/")) return cleanTarget.replace(/^\/+/, "")

    const baseDir = normalizedBase.includes("/") ? normalizedBase.slice(0, normalizedBase.lastIndexOf("/")) : ""
    const combined = (baseDir ? baseDir + "/" : "") + cleanTarget
    const parts: string[] = []
    for (const seg of combined.split("/")) {
        if (!seg || seg === ".") continue
        if (seg === "..") parts.pop()
        else parts.push(seg)
    }
    return parts.join("/")
}

function relsPathForPart(partPath: string): string {
    const normalized = partPath.replace(/\\/g, "/").replace(/^\/+/, "")
    const idx = normalized.lastIndexOf("/")
    if (idx === -1) return `_rels/${normalized}.rels`
    return `${normalized.slice(0, idx)}/_rels/${normalized.slice(idx + 1)}.rels`
}

function getOrderedSlidePaths(presentationXml: any, presentationRels: Map<string, RelEntry>, availableEntries: Set<string>): string[] {
    const ordered: string[] = []
    const pres = Array.isArray(presentationXml) ? presentationXml.find((n) => n?.["p:presentation"])?.["p:presentation"] : null
    const sldIdLst = Array.isArray(pres) ? pres.find((n) => n?.["p:sldIdLst"])?.["p:sldIdLst"] : null

    if (Array.isArray(sldIdLst)) {
        for (const node of sldIdLst) {
            if (!node || !("p:sldId" in node)) continue
            const attrs = node[":@"] || {}
            const rId = attrs["r:id"] || attrs.id || ""
            const rel = presentationRels.get(rId)
            if (!rel || rel.targetMode.toLowerCase() === "external") continue
            const resolved = resolveOpcPath("ppt/presentation.xml", rel.target)
            if (availableEntries.has(resolved)) ordered.push(resolved)
        }
    }

    if (ordered.length > 0) return ordered

    // Fallback: numeric order of ppt/slides/slideN.xml
    return [...availableEntries]
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
            const na = Number(a.match(/slide(\d+)\.xml$/i)?.[1] || 0)
            const nb = Number(b.match(/slide(\d+)\.xml$/i)?.[1] || 0)
            return na - nb
        })
}

type MediaRef = { rId: string; hintKind?: ExtractedPptMediaKind }

function nodeTag(node: any): string {
    if (!node || typeof node !== "object") return ""
    return Object.keys(node).find((k) => k !== ":@") || ""
}

function collectMediaRefsFromSubtree(nodes: any[], out: MediaRef[], includeImages: boolean) {
    if (!Array.isArray(nodes)) return

    for (const node of nodes) {
        const tag = nodeTag(node)
        if (!tag) continue
        const children = Array.isArray(node[tag]) ? node[tag] : []
        const attrs = node[":@"] || {}

        // Avoid double-counting mc:AlternateContent (prefer mc:Choice when non-empty)
        if (tag === "mc:AlternateContent") {
            const choice = children.find((c: any) => nodeTag(c) === "mc:Choice")
            const fallback = children.find((c: any) => nodeTag(c) === "mc:Fallback")
            const before = out.length
            if (choice) collectMediaRefsFromSubtree(choice["mc:Choice"] || [], out, includeImages)
            if (out.length === before && fallback) collectMediaRefsFromSubtree(fallback["mc:Fallback"] || [], out, includeImages)
            continue
        }

        if (tag === "a:videoFile") {
            const rId = attrs["r:link"] || attrs["r:embed"] || ""
            if (rId) out.push({ rId, hintKind: "video" })
            continue
        }

        if (tag === "a:audioFile" || tag === "a:wavAudioFile") {
            const rId = attrs["r:link"] || attrs["r:embed"] || ""
            if (rId) out.push({ rId, hintKind: "audio" })
            continue
        }

        if (tag === "p14:media" || tag.endsWith(":media")) {
            const rId = attrs["r:embed"] || attrs["r:link"] || ""
            if (rId) out.push({ rId })
            continue
        }

        if (includeImages && tag === "a:blip") {
            const rId = attrs["r:embed"] || attrs["r:link"] || ""
            if (rId) out.push({ rId, hintKind: "image" })
            continue
        }

        if (children.length) collectMediaRefsFromSubtree(children, out, includeImages)
    }
}

function walkSlideForMediaRefs(nodes: any[], out: MediaRef[]) {
    if (!Array.isArray(nodes)) return

    for (const node of nodes) {
        const tag = nodeTag(node)
        if (!tag) continue
        const children = Array.isArray(node[tag]) ? node[tag] : []

        if (tag === "mc:AlternateContent") {
            const choice = children.find((c: any) => nodeTag(c) === "mc:Choice")
            const fallback = children.find((c: any) => nodeTag(c) === "mc:Fallback")
            const before = out.length
            if (choice) walkSlideForMediaRefs(choice["mc:Choice"] || [], out)
            if (out.length === before && fallback) walkSlideForMediaRefs(fallback["mc:Fallback"] || [], out)
            continue
        }

        if (tag === "p:pic") {
            // Check for embedded/linked video or audio on this picture first.
            // If found, skip its a:blip poster/speaker icon so we don't emit a duplicate static image.
            const avRefs: MediaRef[] = []
            collectMediaRefsFromSubtree(children, avRefs, false)
            if (avRefs.length > 0) {
                out.push(...avRefs)
            } else {
                collectMediaRefsFromSubtree(children, out, true)
            }
            continue
        }

        if (tag === "p:bg") {
            collectMediaRefsFromSubtree(children, out, true)
            continue
        }

        if (tag === "p:sp") {
            const avRefs: MediaRef[] = []
            collectMediaRefsFromSubtree(children, avRefs, false)
            if (avRefs.length > 0) out.push(...avRefs)
            else collectMediaRefsFromSubtree(children, out, true)
            continue
        }

        if (tag === "p:timing") {
            // Catch slide-level audio/video referenced in timing nodes (without images)
            collectMediaRefsFromSubtree(children, out, false)
            continue
        }

        if (children.length) walkSlideForMediaRefs(children, out)
    }
}

function classifyMediaKind(zipPath: string, relType: string, hintKind?: ExtractedPptMediaKind): ExtractedPptMediaKind | null {
    const ext = path.extname(zipPath).slice(1).toLowerCase()
    if (VIDEO_EXTS.has(ext)) return "video"
    if (AUDIO_EXTS.has(ext)) return "audio"
    if (IMAGE_EXTS.has(ext)) return "image"

    // Skip unsupported binary/metafile formats like .emf, .wmf, .bin, .wdp
    if (ext) return null

    const lowerType = relType.toLowerCase()
    if (lowerType.includes("video")) return "video"
    if (lowerType.includes("audio")) return "audio"
    if (lowerType.includes("image")) return "image"
    return hintKind || null
}

function hashFileSha256(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const hash = crypto.createHash("sha256")
        const stream = fs.createReadStream(filePath)
        stream.on("data", (chunk) => hash.update(chunk))
        stream.on("error", reject)
        stream.on("end", () => resolve(hash.digest("hex")))
    })
}

/**
 * Strip Formatting extractor:
 * - Walks slides in actual presentation.xml order
 * - Ignores slideMaster / slideLayout media (only inspects slide XML + slide .rels)
 * - Detects images, legacy a:videoFile, modern p14:media video/audio, and a:audioFile
 * - Deduplicates by zip entry path AND by SHA-256 content hash
 * - Extracts kept media files to outputFolder and removes unkept extracted files
 */
export async function extractPowerpointMedia(filePath: string, outputFolder: string, hooks?: ZipReadHooks): Promise<ExtractedPptMediaResult | null> {
    const rawName = path.basename(filePath, path.extname(filePath))
    fs.mkdirSync(outputFolder, { recursive: true })

    const extractedMediaDiskPaths = new Map<string, string>()
    const xmlBuffers = new Map<string, string>()

    const entries = await extractZipEntries(filePath, (safeName) => {
        if (safeName.startsWith("ppt/media/")) {
            return path.join(outputFolder, path.basename(safeName))
        }
        return undefined
    }, hooks)

    const availableEntries = new Set<string>()
    for (const entry of entries) {
        availableEntries.add(entry.name)
        if (entry.name.startsWith("ppt/media/")) {
            extractedMediaDiskPaths.set(entry.name, entry.content as string)
        } else if (entry.name.endsWith(".xml") || entry.name.endsWith(".rels")) {
            xmlBuffers.set(entry.name, typeof entry.content === "string" ? entry.content : entry.content.toString("utf8"))
        }
    }

    const presXmlText = xmlBuffers.get("ppt/presentation.xml")
    const presRelsText = xmlBuffers.get("ppt/_rels/presentation.xml.rels")
    const presXml = presXmlText ? parseXml(presXmlText) : null
    const presRels = presRelsText ? parseRels(parseXml(presRelsText)) : new Map<string, RelEntry>()

    const slidePaths = getOrderedSlidePaths(presXml, presRels, availableEntries)

    const items: ExtractedPptMediaItem[] = []
    const seenZipPaths = new Set<string>()
    const seenHashes = new Set<string>()
    const keptDiskPaths = new Set<string>()

    for (let slideIndex = 0; slideIndex < slidePaths.length; slideIndex++) {
        const slidePath = slidePaths[slideIndex]
        const slideXmlText = xmlBuffers.get(slidePath)
        if (!slideXmlText) continue

        const slideRelsText = xmlBuffers.get(relsPathForPart(slidePath))
        const slideRels = slideRelsText ? parseRels(parseXml(slideRelsText)) : new Map<string, RelEntry>()

        const slideXml = parseXml(slideXmlText)
        const refs: MediaRef[] = []
        walkSlideForMediaRefs(slideXml, refs)

        const seenOnThisSlide = new Set<string>()
        for (const ref of refs) {
            const rel = slideRels.get(ref.rId)
            if (!rel || rel.targetMode.toLowerCase() === "external") continue

            const resolvedZipPath = resolveOpcPath(slidePath, rel.target)
            if (!resolvedZipPath.startsWith("ppt/media/")) continue
            if (seenOnThisSlide.has(resolvedZipPath)) continue
            seenOnThisSlide.add(resolvedZipPath)

            const diskPath = extractedMediaDiskPaths.get(resolvedZipPath)
            if (!diskPath || !fs.existsSync(diskPath)) continue

            const kind = classifyMediaKind(resolvedZipPath, rel.type, ref.hintKind)
            if (!kind) continue

            if (seenZipPaths.has(resolvedZipPath)) continue
            const contentHash = await hashFileSha256(diskPath)
            if (seenHashes.has(contentHash)) continue

            seenZipPaths.add(resolvedZipPath)
            seenHashes.add(contentHash)
            keptDiskPaths.add(diskPath)

            items.push({
                path: diskPath,
                name: path.basename(diskPath, path.extname(diskPath)),
                kind,
                slideIndex,
                zipPath: resolvedZipPath
            })
        }
    }

    // Remove extracted media files that were skipped (master/layout logos, poster thumbnails, duplicates)
    for (const diskPath of extractedMediaDiskPaths.values()) {
        if (!keptDiskPaths.has(diskPath)) {
            try {
                fs.unlinkSync(diskPath)
            } catch {}
        }
    }

    // HEIC images cannot be displayed by Chromium: convert them to JPEG and use the JPEG instead.
    for (const item of items) {
        if (item.kind !== "image" || !isHeicPath(item.path)) continue
        try {
            const result = await convertHeicFile(item.path, { fallbackDir: path.join(outputFolder, "Converted") })
            if (result.converted) item.path = result.path
        } catch (err) {
            console.error("Could not convert HEIC image from PowerPoint:", item.path, err)
        }
    }

    return { name: rawName, items }
}
