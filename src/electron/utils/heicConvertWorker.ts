// HEIC/HEIF -> JPEG conversion, executed inside a worker thread so decoding never blocks the Electron main process.
// Uses libheif compiled to WebAssembly (bundled via heic-decode -> libheif-js), so no Windows codecs are needed.

import { parentPort } from "worker_threads"

type HeifImage = {
    get_width(): number
    get_height(): number
    is_primary(): boolean
    display(target: { data: Uint8ClampedArray; width: number; height: number }, callback: (result: unknown) => void): void
    free(): void
}

/** Decode the primary image of a HEIC/HEIF buffer to RGBA pixels. */
export async function decodePrimaryHeicImage(buffer: Buffer): Promise<{ width: number; height: number; data: Uint8ClampedArray; imageCount: number }> {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const libheif = require("libheif-js/wasm-bundle")
    await libheif.ready

    const decoder = new libheif.HeifDecoder()
    const images: HeifImage[] = decoder.decode(buffer) || []
    if (!images.length) throw new Error("No image found in HEIC file")

    try {
        // Multi-image HEIC (bursts, Live Photo stills): use the primary image, falling back to the first one.
        const primary =
            images.find((image) => {
                try {
                    return image.is_primary()
                } catch {
                    return false
                }
            }) || images[0]

        const width = primary.get_width()
        const height = primary.get_height()
        if (!width || !height) throw new Error("HEIC image has no size")

        const decoded = await new Promise<{ data: Uint8ClampedArray } | null>((resolve) => {
            primary.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (result) => resolve(result as any))
        })
        if (!decoded) throw new Error("HEIF processing error")

        return { width, height, data: decoded.data, imageCount: images.length }
    } finally {
        for (const image of images) {
            try {
                image.free()
            } catch {
                // ignore
            }
        }
        try {
            decoder.decoder?.delete?.()
        } catch {
            // ignore
        }
    }
}

/** Convert a HEIC/HEIF buffer to JPEG bytes (primary image only). */
export async function convertHeicBufferToJpeg(buffer: Buffer, quality = 92): Promise<Buffer> {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const jpeg = require("jpeg-js")
    const decoded = await decodePrimaryHeicImage(buffer)
    const encoded = jpeg.encode({ data: Buffer.from(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength), width: decoded.width, height: decoded.height }, quality)
    return Buffer.from(encoded.data)
}

if (parentPort) {
    const port = parentPort
    port.on("message", async (msg: { id: number; sourcePath: string; quality?: number }) => {
        try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const fs = require("fs")
            const input: Buffer = await fs.promises.readFile(msg.sourcePath)
            const jpegBuffer = await convertHeicBufferToJpeg(input, msg.quality ?? 92)
            port.postMessage({ id: msg.id, ok: true, jpeg: jpegBuffer })
        } catch (err: any) {
            port.postMessage({ id: msg.id, ok: false, error: String(err?.message || err) })
        }
    })
}
