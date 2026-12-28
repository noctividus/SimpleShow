import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { _resetImportJobs, beginMainImportJob, cancelMainImportJob } from "../../data/importJobs"
import { buildWindowsPowerPointConvertScript, convertLegacyPptToPptx, detectPowerpointKind, isLegacyPptFile, legacyPptFailureMessage, preparePowerpointFile } from "./pptConvert"

const OLE2 = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04])

let tmp: string

beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pptconvert-test-"))
    _resetImportJobs()
})

afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true })
})

function writeFile(name: string, header: Buffer): string {
    const p = path.join(tmp, name)
    fs.writeFileSync(p, Buffer.concat([header, Buffer.alloc(64)]))
    return p
}

describe("detecting legacy .ppt vs .pptx", () => {
    it("detects OLE2 binary .ppt by magic bytes", () => {
        const p = writeFile("Old Deck.ppt", OLE2)
        expect(detectPowerpointKind(p)).toBe("legacy-ppt")
        expect(isLegacyPptFile(p)).toBe(true)
    })

    it("detects OLE2 content even when named .pptx", () => {
        expect(detectPowerpointKind(writeFile("renamed.pptx", OLE2))).toBe("legacy-ppt")
    })

    it("treats ZIP content as pptx even when named .ppt", () => {
        const p = writeFile("actually-new.ppt", ZIP)
        expect(detectPowerpointKind(p)).toBe("pptx")
        expect(isLegacyPptFile(p)).toBe(false)
    })

    it("detects normal .pptx by magic bytes", () => {
        expect(isLegacyPptFile(writeFile("Deck.pptx", ZIP))).toBe(false)
    })

    it("falls back to the .ppt extension (case-insensitive) when the header is unreadable", () => {
        expect(detectPowerpointKind(path.join(tmp, "missing.PPT"), Buffer.alloc(0))).toBe("legacy-ppt")
        expect(detectPowerpointKind(path.join(tmp, "missing.pptx"), Buffer.alloc(0))).toBe("unknown")
    })
})

describe("converting legacy .ppt to .pptx", () => {
    const fakePptx = Buffer.concat([ZIP, Buffer.from("fake pptx")])

    it("uses LibreOffice first and does not call PowerPoint when it succeeds", async () => {
        const input = writeFile("Club Talk.ppt", OLE2)
        const libreOffice = vi.fn(async (_in: string, outDir: string) => {
            fs.writeFileSync(path.join(outDir, "Club Talk.pptx"), fakePptx)
            return true
        })
        const powerPoint = vi.fn(async () => true)

        const result = await convertLegacyPptToPptx(input, null, { libreOffice, powerPoint, tempRoot: tmp })
        expect(result.status).toBe("converted")
        if (result.status !== "converted") return
        expect(result.converter).toBe("libreoffice")
        expect(path.basename(result.pptxPath)).toBe("Club Talk.pptx")
        expect(powerPoint).not.toHaveBeenCalled()
        const dir = path.dirname(path.dirname(result.pptxPath))
        result.cleanup()
        expect(fs.existsSync(dir)).toBe(false)
    })

    it("falls back to PowerPoint when LibreOffice fails", async () => {
        const input = writeFile("Club Talk.ppt", OLE2)
        const libreOffice = vi.fn(async () => false)
        const powerPoint = vi.fn(async (_in: string, out: string) => {
            fs.writeFileSync(out, fakePptx)
            return true
        })

        const result = await convertLegacyPptToPptx(input, null, { libreOffice, powerPoint, tempRoot: tmp })
        expect(libreOffice).toHaveBeenCalledTimes(1)
        expect(powerPoint).toHaveBeenCalledTimes(1)
        expect(result.status).toBe("converted")
        if (result.status !== "converted") return
        expect(result.converter).toBe("powerpoint")
        expect(path.basename(result.pptxPath)).toBe("Club Talk.pptx")
        result.cleanup()
    })

    it("falls back to PowerPoint when LibreOffice throws", async () => {
        const input = writeFile("Deck.ppt", OLE2)
        const libreOffice = vi.fn(async () => {
            throw new Error("soffice missing")
        })
        const powerPoint = vi.fn(async (_in: string, out: string) => {
            fs.writeFileSync(out, fakePptx)
            return true
        })
        const result = await convertLegacyPptToPptx(input, null, { libreOffice, powerPoint, tempRoot: tmp })
        expect(result.status).toBe("converted")
        if (result.status === "converted") result.cleanup()
    })

    it("returns a clear user-facing error when both converters fail", async () => {
        const input = writeFile("Old Deck.ppt", OLE2)
        const before = fs.readdirSync(tmp).length
        const result = await convertLegacyPptToPptx(input, null, { libreOffice: async () => false, powerPoint: async () => false, tempRoot: tmp })
        expect(result.status).toBe("failed")
        if (result.status !== "failed") return
        expect(result.message).toContain("Old Deck.ppt")
        expect(result.message).toContain(".pptx")
        expect(result.message).toMatch(/LibreOffice/)
        // temp folder cleaned up
        expect(fs.readdirSync(tmp).length).toBe(before)
    })

    it("treats an empty output file as a failed conversion", async () => {
        const input = writeFile("Empty.ppt", OLE2)
        const libreOffice = async (_in: string, outDir: string) => {
            fs.writeFileSync(path.join(outDir, "Empty.pptx"), Buffer.alloc(0))
            return true
        }
        const result = await convertLegacyPptToPptx(input, null, { libreOffice, powerPoint: async () => false, tempRoot: tmp })
        expect(result.status).toBe("failed")
    })

    it("aborts cleanly without an error when canceled during LibreOffice conversion", async () => {
        const input = writeFile("Cancel Me.ppt", OLE2)
        const jobId = beginMainImportJob("job-cancel")
        const libreOffice = vi.fn(async () => {
            cancelMainImportJob(jobId)
            return false
        })
        const powerPoint = vi.fn(async () => false)
        const result = await convertLegacyPptToPptx(input, jobId, { libreOffice, powerPoint, tempRoot: tmp })
        expect(result.status).toBe("canceled")
        expect(powerPoint).not.toHaveBeenCalled()
    })

    it("aborts cleanly without an error when canceled during PowerPoint conversion", async () => {
        const input = writeFile("Cancel Me.ppt", OLE2)
        const jobId = beginMainImportJob("job-cancel-2")
        const powerPoint = vi.fn(async () => {
            cancelMainImportJob(jobId)
            return false
        })
        const result = await convertLegacyPptToPptx(input, jobId, { libreOffice: async () => false, powerPoint, tempRoot: tmp })
        expect(result.status).toBe("canceled")
    })

    it("does not start converting when the job was already canceled", async () => {
        const input = writeFile("Cancel Me.ppt", OLE2)
        const jobId = beginMainImportJob("job-cancel-3")
        cancelMainImportJob(jobId)
        const libreOffice = vi.fn(async () => false)
        const result = await convertLegacyPptToPptx(input, jobId, { libreOffice, powerPoint: async () => false, tempRoot: tmp })
        expect(result.status).toBe("canceled")
        expect(libreOffice).not.toHaveBeenCalled()
    })
})

describe("preparePowerpointFile", () => {
    it("passes .pptx files through unchanged without converting", async () => {
        const p = writeFile("Deck.pptx", ZIP)
        const libreOffice = vi.fn(async () => false)
        const result = await preparePowerpointFile(p, null, { libreOffice, tempRoot: tmp })
        expect(result).toMatchObject({ status: "ready", path: p, legacy: false })
        expect(libreOffice).not.toHaveBeenCalled()
    })

    it("converts legacy .ppt files", async () => {
        const p = writeFile("Deck.ppt", OLE2)
        const libreOffice = async (_in: string, outDir: string) => {
            fs.writeFileSync(path.join(outDir, "Deck.pptx"), Buffer.concat([ZIP, Buffer.from("x")]))
            return true
        }
        const result = await preparePowerpointFile(p, null, { libreOffice, tempRoot: tmp })
        expect(result.status).toBe("ready")
        if (result.status !== "ready") return
        expect(result.legacy).toBe(true)
        expect(result.path).not.toBe(p)
        result.cleanup()
    })
})

describe("error messages", () => {
    it("escapes HTML in file names", () => {
        expect(legacyPptFailureMessage("C:/x/A&B <draft>.ppt")).toContain("A&amp;B &lt;draft&gt;.ppt")
    })
})

describe("Windows PowerPoint COM script lifecycle (SS-QA-004)", () => {
    it("closes only the opened presentation and never quits PowerPoint if it was already running or has other decks open", () => {
        const pptxScript = buildWindowsPowerPointConvertScript("pptx")
        const pdfScript = buildWindowsPowerPointConvertScript("pdf")

        expect(pptxScript).toContain("Get-Process -Name POWERPNT")
        expect(pptxScript).toContain("$doc.Close()")
        expect(pptxScript).toContain("if (-not $wasRunning -and $ppt.Presentations.Count -eq 0)")
        expect(pptxScript).toContain("24")
        expect(pdfScript).toContain("32")
    })
})
