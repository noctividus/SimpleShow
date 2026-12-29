import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { chooseHeicOutputPath, convertHeicFile, isHeicPath, readHeicIndex, resetHeicFailureCache, resolveHeicPaths } from "./heicConvert"

const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])

let root = ""
let fallbackDir = ""
let decodeCalls: string[] = []

const fakeDecode = async (sourcePath: string) => {
    decodeCalls.push(sourcePath)
    return JPEG_BYTES
}

function makeHeic(dir: string, name: string, content = "heic-bytes"): string {
    fs.mkdirSync(dir, { recursive: true })
    const p = path.join(dir, name)
    fs.writeFileSync(p, content)
    return p
}

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "simpleshow-heic-test-"))
    fallbackDir = path.join(root, "Media", "Converted")
    decodeCalls = []
    resetHeicFailureCache()
})

afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
})

describe("isHeicPath", () => {
    it("recognizes .heic regardless of case, and ignores other files and URLs", () => {
        expect(isHeicPath("C:\\Photos\\15. Mojave.heic")).toBe(true)
        expect(isHeicPath("/photos/IMG_0001.HEIC")).toBe(true)
        expect(isHeicPath("C:\\Photos\\a.jpg")).toBe(false)
        expect(isHeicPath("https://example.com/a.heic")).toBe(false)
        expect(isHeicPath("")).toBe(false)
        expect(isHeicPath(undefined)).toBe(false)
    })
})

describe("HEIC conversion", () => {
    it("writes a JPEG next to the original with the same base name", async () => {
        const src = makeHeic(path.join(root, "talk"), "15. Mojave.heic")
        const result = await convertHeicFile(src, { fallbackDir, decode: fakeDecode })
        expect(result.converted).toBe(true)
        expect(result.reused).toBe(false)
        expect(result.path).toBe(path.join(root, "talk", "15. Mojave.jpg"))
        expect(fs.readFileSync(result.path)).toEqual(JPEG_BYTES)
        // original is kept
        expect(fs.existsSync(src)).toBe(true)
        // recorded in the index
        const index = readHeicIndex(fallbackDir)
        expect(Object.values(index)[0]?.output).toBe(result.path)
    })

    it("reuses a JPEG converted earlier from the same unchanged HEIC", async () => {
        const src = makeHeic(path.join(root, "talk"), "photo.heic")
        const first = await convertHeicFile(src, { fallbackDir, decode: fakeDecode })
        const second = await convertHeicFile(src, { fallbackDir, decode: fakeDecode })
        expect(second.path).toBe(first.path)
        expect(second.reused).toBe(true)
        expect(decodeCalls.length).toBe(1)
        expect(fs.readdirSync(path.join(root, "talk")).sort()).toEqual(["photo.heic", "photo.jpg"])
    })

    it("converts again when the HEIC changed, overwriting its own earlier JPEG", async () => {
        const src = makeHeic(path.join(root, "talk"), "photo.heic")
        const first = await convertHeicFile(src, { fallbackDir, decode: fakeDecode })
        fs.writeFileSync(src, "changed-heic-bytes-longer")
        const future = new Date(Date.now() + 5000)
        fs.utimesSync(src, future, future)
        const second = await convertHeicFile(src, { fallbackDir, decode: fakeDecode })
        expect(second.path).toBe(first.path)
        expect(second.reused).toBe(false)
        expect(decodeCalls.length).toBe(2)
    })

    it("uses a unique suffix when a different file already has the .jpg name", async () => {
        const dir = path.join(root, "talk")
        const src = makeHeic(dir, "photo.heic")
        fs.writeFileSync(path.join(dir, "photo.jpg"), "someone else's jpeg")
        fs.writeFileSync(path.join(dir, "photo (1).jpg"), "another jpeg")
        const result = await convertHeicFile(src, { fallbackDir, decode: fakeDecode })
        expect(result.path).toBe(path.join(dir, "photo (2).jpg"))
        expect(fs.readFileSync(path.join(dir, "photo.jpg"), "utf8")).toBe("someone else's jpeg")
        expect(fs.readFileSync(path.join(dir, "photo (1).jpg"), "utf8")).toBe("another jpeg")
    })

    it("does not reuse another HEIC's converted JPEG that has the same base name", async () => {
        const dir = path.join(root, "talk")
        const upper = makeHeic(dir, "Photo.HEIC", "first")
        const first = await convertHeicFile(upper, { fallbackDir, decode: fakeDecode })
        // Simulate a second source that maps to the same .jpg name by recording a different owner in the index.
        const index = readHeicIndex(fallbackDir)
        const key = Object.keys(index)[0]
        const otherKey = key + ".other"
        index[otherKey] = { ...index[key] }
        delete index[key]
        fs.mkdirSync(fallbackDir, { recursive: true })
        fs.writeFileSync(path.join(fallbackDir, ".simpleshow-heic-index.json"), JSON.stringify(index))
        const second = await convertHeicFile(upper, { fallbackDir, decode: fakeDecode })
        expect(second.path).not.toBe(first.path)
        expect(path.basename(second.path)).toBe("Photo (1).jpg")
    })

    it("falls back to the Converted folder when the source folder is not writable", async () => {
        const src = makeHeic(path.join(root, "readonly"), "slide.heic")
        const result = await convertHeicFile(src, { fallbackDir, decode: fakeDecode, dirWritable: () => false })
        expect(result.converted).toBe(true)
        expect(result.fallback).toBe(true)
        expect(result.path).toBe(path.join(fallbackDir, "slide.jpg"))
        expect(fs.existsSync(path.join(root, "readonly", "slide.jpg"))).toBe(false)

        const again = await convertHeicFile(src, { fallbackDir, decode: fakeDecode, dirWritable: () => false })
        expect(again.path).toBe(result.path)
        expect(again.reused).toBe(true)
    })

    it("keeps same-named HEIC files from different read-only folders apart in the fallback folder", async () => {
        const a = makeHeic(path.join(root, "a"), "slide.heic", "aaa")
        const b = makeHeic(path.join(root, "b"), "slide.heic", "bbbb")
        const ra = await convertHeicFile(a, { fallbackDir, decode: fakeDecode, dirWritable: () => false })
        const rb = await convertHeicFile(b, { fallbackDir, decode: fakeDecode, dirWritable: () => false })
        expect(ra.path).toBe(path.join(fallbackDir, "slide.jpg"))
        expect(rb.path).not.toBe(ra.path)
        expect(path.dirname(rb.path)).toBe(fallbackDir)
        expect(fs.existsSync(rb.path)).toBe(true)
    })

    it("keeps the original path and reports an error when conversion fails", async () => {
        const src = makeHeic(path.join(root, "talk"), "broken.heic")
        const failing = async () => {
            throw new Error("decode failed")
        }
        const result = await convertHeicFile(src, { fallbackDir, decode: failing })
        expect(result).toEqual({ path: src, converted: false, error: "decode failed" })
        expect(fs.existsSync(path.join(root, "talk", "broken.jpg"))).toBe(false)

        // remembered failure is not retried while the file is unchanged
        let calls = 0
        const counting = async () => {
            calls++
            throw new Error("decode failed")
        }
        await convertHeicFile(src, { fallbackDir, decode: counting })
        expect(calls).toBe(0)
    })

    it("returns the original path when the HEIC file is missing", async () => {
        const missing = path.join(root, "nope.heic")
        const result = await convertHeicFile(missing, { fallbackDir, decode: fakeDecode })
        expect(result.converted).toBe(false)
        expect(result.path).toBe(missing)
    })

    it("replaces only HEIC paths in a list", async () => {
        const src = makeHeic(path.join(root, "talk"), "one.heic")
        const png = path.join(root, "talk", "two.png")
        fs.writeFileSync(png, "png")
        const out = await resolveHeicPaths([png, src, "https://example.com/a.heic"], { fallbackDir, decode: fakeDecode })
        expect(out).toEqual([png, path.join(root, "talk", "one.jpg"), "https://example.com/a.heic"])
    })

    it("converts the same file only once when requested concurrently", async () => {
        const src = makeHeic(path.join(root, "talk"), "one.heic")
        const [a, b] = await Promise.all([convertHeicFile(src, { fallbackDir, decode: fakeDecode }), convertHeicFile(src, { fallbackDir, decode: fakeDecode })])
        expect(a.path).toBe(b.path)
        expect(decodeCalls.length).toBe(1)
    })
})

describe("chooseHeicOutputPath", () => {
    it("prefers the plain .jpg name when it is free", () => {
        const src = makeHeic(path.join(root, "talk"), "a.heic")
        const stat = fs.statSync(src)
        const choice = chooseHeicOutputPath(src, fallbackDir, {}, stat, () => true)
        expect(choice).toEqual({ output: path.join(root, "talk", "a.jpg"), reuse: false, fallback: false })
    })
})
