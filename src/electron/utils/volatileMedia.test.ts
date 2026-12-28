import fs from "fs"
import os from "os"
import path from "path"
import { describe, expect, it } from "vitest"
import { copyMediaFilesToFolder, getUniqueDestinationPath, needsLocalMediaCopy } from "./volatileMedia"

describe("needsLocalMediaCopy", () => {
    const winOpts = { platform: "win32" as NodeJS.Platform, tempDirs: ["C:\\Users\\Rich\\AppData\\Local\\Temp"] }

    it("returns false for normal local C: drive paths outside Temp", () => {
        expect(needsLocalMediaCopy("C:\\Users\\Rich\\Documents\\FreeShow\\Media\\photo.jpg", winOpts)).toBe(false)
        expect(needsLocalMediaCopy("c:\\Users\\Rich\\Pictures\\slide.png", winOpts)).toBe(false)
        expect(needsLocalMediaCopy("C:/Users/Rich/Videos/clip.mp4", winOpts)).toBe(false)
    })

    it("returns false for URLs and empty strings", () => {
        expect(needsLocalMediaCopy("", winOpts)).toBe(false)
        expect(needsLocalMediaCopy("https://example.com/image.png", winOpts)).toBe(false)
        expect(needsLocalMediaCopy("http://nas.local/media.mp4", winOpts)).toBe(false)
        expect(needsLocalMediaCopy("data:image/png;base64,abc", winOpts)).toBe(false)
    })

    it("returns true for Windows Temp directories (AppData\\Local\\Temp, Windows\\Temp, custom tempDirs)", () => {
        expect(needsLocalMediaCopy("C:\\Users\\Rich\\AppData\\Local\\Temp\\zip123\\photo.jpg", winOpts)).toBe(true)
        expect(needsLocalMediaCopy("c:\\users\\rich\\appdata\\local\\temp\\clip.mp4", winOpts)).toBe(true)
        expect(needsLocalMediaCopy("C:\\Windows\\Temp\\extracted.png", winOpts)).toBe(true)
        expect(needsLocalMediaCopy("C:\\CustomTmp\\a.jpg", { platform: "win32", tempDirs: ["C:\\CustomTmp"] })).toBe(true)
        // Ensure boundary check does not falsely match sibling directories
        expect(needsLocalMediaCopy("C:\\CustomTmp2\\a.jpg", { platform: "win32", tempDirs: ["C:\\CustomTmp"] })).toBe(false)
    })

    it("returns true for POSIX and macOS temp directories", () => {
        const macOpts = { platform: "darwin" as NodeJS.Platform, tempDirs: ["/var/folders/ab/cd/T"] }
        expect(needsLocalMediaCopy("/tmp/archive/photo.jpg", macOpts)).toBe(true)
        expect(needsLocalMediaCopy("/private/tmp/photo.jpg", macOpts)).toBe(true)
        expect(needsLocalMediaCopy("/var/folders/xy/z1/T/img.png", macOpts)).toBe(true)
        expect(needsLocalMediaCopy("/Users/rich/Documents/photo.jpg", macOpts)).toBe(false)
    })

    it("returns true for any non-C: drive letter on Windows", () => {
        expect(needsLocalMediaCopy("D:\\USB_Photos\\slide1.jpg", winOpts)).toBe(true)
        expect(needsLocalMediaCopy("e:\\videos\\intro.mp4", winOpts)).toBe(true)
        expect(needsLocalMediaCopy("Z:/NetworkMapped/deck.png", winOpts)).toBe(true)
    })

    it("returns true for UNC network paths on Windows", () => {
        expect(needsLocalMediaCopy("\\\\nas\\media\\photo.jpg", winOpts)).toBe(true)
        expect(needsLocalMediaCopy("//server/share/video.mp4", winOpts)).toBe(true)
        expect(needsLocalMediaCopy("\\\\?\\UNC\\nas\\share\\photo.jpg", winOpts)).toBe(true)
    })
})

describe("getUniqueDestinationPath", () => {
    it("returns initial path when destination does not exist", () => {
        const res = getUniqueDestinationPath("C:\\Dest", "photo.jpg", () => false)
        expect(res).toEqual({ destPath: path.join("C:\\Dest", "photo.jpg"), reuseExisting: false })
    })

    it("reuses existing path when isSameFile returns true", () => {
        const res = getUniqueDestinationPath("C:\\Dest", "photo.jpg", () => true, () => true)
        expect(res).toEqual({ destPath: path.join("C:\\Dest", "photo.jpg"), reuseExisting: true })
    })

    it("appends numbered suffix when a different file with the same name exists", () => {
        const existing = new Set([path.join("C:\\Dest", "photo.jpg"), path.join("C:\\Dest", "photo (1).jpg")])
        const res = getUniqueDestinationPath("C:\\Dest", "photo.jpg", (p) => existing.has(p), () => false)
        expect(res).toEqual({ destPath: path.join("C:\\Dest", "photo (2).jpg"), reuseExisting: false })
    })
})

describe("copyMediaFilesToFolder", () => {
    it("copies flagged files, keeps non-flagged paths untouched, and avoids clobbering different files", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "simpleshow-volatile-test-"))
        try {
            const srcDir = path.join(root, "src")
            const destDir = path.join(root, "dest")
            fs.mkdirSync(srcDir, { recursive: true })
            fs.mkdirSync(destDir, { recursive: true })

            const fileA = path.join(srcDir, "a.txt")
            const fileB = path.join(srcDir, "b.txt")
            const existingDifferent = path.join(destDir, "a.txt")
            fs.writeFileSync(fileA, "hello world")
            fs.writeFileSync(fileB, "stay")
            fs.writeFileSync(existingDifferent, "diff")

            const resolved = copyMediaFilesToFolder([fileA, fileB], [0], destDir)
            expect(resolved[0]).toBe(path.join(destDir, "a (1).txt"))
            expect(fs.readFileSync(resolved[0], "utf8")).toBe("hello world")
            expect(fs.readFileSync(existingDifferent, "utf8")).toBe("diff")
            expect(resolved[1]).toBe(fileB)
        } finally {
            fs.rmSync(root, { recursive: true, force: true })
        }
    })
})
