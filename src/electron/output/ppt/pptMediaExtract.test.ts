import fs from "fs"
import os from "os"
import path from "path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("../../../frontend/utils/language", () => ({ translateText: (s: string) => s }))
vi.mock("../../../frontend/components/edit/scripts/textStyle", () => ({
    getItemText: (item: any) => (item?.lines || []).map((l: any) => (l?.text || []).map((t: any) => t?.value || "").join("")).join("\n")
}))
import yazl from "yazl"
import { PowerPointPackage } from "../../../frontend/converters/powerpoint/PowerPointHelper"
import { buildPowerpointSlideEntries, buildStrippedMediaEntries } from "../../../frontend/converters/powerpoint/powerpointSlides"
import { extractPowerpointMedia, parsePptxToJson } from "./pptMediaExtract"

function writeZip(zipPath: string, entries: Record<string, string | Buffer>): Promise<void> {
    return new Promise((resolve, reject) => {
        const zf = new yazl.ZipFile()
        for (const [name, content] of Object.entries(entries)) {
            zf.addBuffer(typeof content === "string" ? Buffer.from(content, "utf8") : content, name)
        }
        const ws = fs.createWriteStream(zipPath)
        zf.outputStream.pipe(ws)
        ws.on("close", () => resolve())
        ws.on("error", reject)
        zf.on("error", reject)
        zf.end()
    })
}

const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main"
const NS_MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"
const NS_P14 = "http://schemas.microsoft.com/office/powerpoint/2010/main"

const relsXml = (rels: { id: string; type: string; target: string; targetMode?: string }[]) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${rels
    .map((r) => `  <Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"${r.targetMode ? ` TargetMode="${r.targetMode}"` : ""}/>`)
    .join("\n")}
</Relationships>`

const slideWrap = (spTreeContent: string) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" xmlns:mc="${NS_MC}" xmlns:p14="${NS_P14}">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
${spTreeContent}
    </p:spTree>
  </p:cSld>
</p:sld>`

const picXml = (id: number, name: string, blipRid: string, nvPrInner = "") => `      <p:pic>
        <p:nvPicPr>
          <p:cNvPr id="${id}" name="${name}"/>
          <p:cNvPicPr/>
          <p:nvPr>${nvPrInner}</p:nvPr>
        </p:nvPicPr>
        <p:blipFill><a:blip r:embed="${blipRid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="5143500"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic>`

describe("PPTX media extraction & normal import", () => {
    let tmpDir = ""
    let pptxPath = ""

    const HERO_BYTES = Buffer.from("FAKE_PNG_HERO_UNIQUE_BYTES_001")
    const CHART_BYTES = Buffer.from("FAKE_JPG_CHART_UNIQUE_BYTES_002")
    const MASTER_LOGO_BYTES = Buffer.from("FAKE_PNG_MASTER_LOGO_003")
    const LEGACY_POSTER_BYTES = Buffer.from("FAKE_PNG_LEGACY_POSTER_004")
    const MODERN_POSTER_BYTES = Buffer.from("FAKE_PNG_MODERN_POSTER_005")
    const SPEAKER_ICON_BYTES = Buffer.from("FAKE_PNG_SPEAKER_ICON_006")
    const LEGACY_VIDEO_BYTES = Buffer.from("FAKE_MP4_LEGACY_VIDEO_007")
    const MODERN_VIDEO_BYTES = Buffer.from("FAKE_MP4_MODERN_VIDEO_008")
    const NARRATION_MP3_BYTES = Buffer.from("FAKE_MP3_NARRATION_009")
    const OUTRO_WAV_BYTES = Buffer.from("FAKE_WAV_OUTRO_010")

    beforeAll(async () => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "simpleshow-pptx-test-"))
        pptxPath = path.join(tmpDir, "ClubTalk.pptx")

        // Non-numeric slide order in presentation.xml: slide3 -> slide1 -> slide2 -> slide4
        const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}">
  <p:sldIdLst>
    <p:sldId id="256" r:id="rIdS3"/>
    <p:sldId id="257" r:id="rIdS1"/>
    <p:sldId id="258" r:id="rIdS2"/>
    <p:sldId id="259" r:id="rIdS4"/>
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
</p:presentation>`

        const presentationRels = relsXml([
            { id: "rIdS3", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide", target: "slides/slide3.xml" },
            { id: "rIdS1", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide", target: "slides/slide1.xml" },
            { id: "rIdS2", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide", target: "slides/slide2.xml" },
            { id: "rIdS4", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide", target: "slides/slide4.xml" }
        ])

        // Slide Master & Slide Layout with a template logo that MUST be skipped by Strip Formatting
        const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}">
  <p:cSld><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr/>
${picXml(2, "MasterLogo", "rIdMasterLogo")}
  </p:spTree></p:cSld>
</p:sldMaster>`

        const slideMasterRels = relsXml([
            { id: "rIdMasterLogo", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/master_logo.png" }
        ])

        const slideLayoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}">
  <p:cSld><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr/>
${picXml(2, "LayoutLogo", "rIdLayoutLogo")}
  </p:spTree></p:cSld>
</p:sldLayout>`

        const slideLayoutRels = relsXml([
            { id: "rIdMaster", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster", target: "../slideMasters/slideMaster1.xml" },
            { id: "rIdLayoutLogo", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/master_logo.png" }
        ])

        // Slide 3 (1st in presentation): hero.png + legacy a:videoFile (legacy_clip.mp4 with poster legacy_poster.png)
        const slide3Xml = slideWrap([
            picXml(2, "Hero", "rIdHero"),
            picXml(3, "LegacyVideo", "rIdLegacyPoster", `<a:videoFile r:link="rIdLegacyVid"/>`)
        ].join("\n"))
        const slide3Rels = relsXml([
            { id: "rIdLayout", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout", target: "../slideLayouts/slideLayout1.xml" },
            { id: "rIdHero", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/hero.png" },
            { id: "rIdLegacyPoster", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/legacy_poster.png" },
            { id: "rIdLegacyVid", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/video", target: "../media/legacy_clip.mp4" }
        ])

        // Slide 1 (2nd in presentation): modern p14:media video (modern_clip.mp4) + p14:media audio (narration.mp3)
        const modernVidNvPr = `<p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><mc:AlternateContent><mc:Choice Requires="p14"><p14:media r:embed="rIdModernVid"/></mc:Choice><mc:Fallback/></mc:AlternateContent></p:ext></p:extLst>`
        const modernAudNvPr = `<a:audioFile r:link="rIdAudLink"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media r:embed="rIdAudEmbed"/></p:ext></p:extLst>`
        const slide1Xml = slideWrap([
            picXml(2, "ModernVideo", "rIdModernPoster", modernVidNvPr),
            picXml(3, "NarrationAudio", "rIdSpeakerIcon", modernAudNvPr)
        ].join("\n"))
        const slide1Rels = relsXml([
            { id: "rIdLayout", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout", target: "../slideLayouts/slideLayout1.xml" },
            { id: "rIdModernPoster", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/modern_poster.png" },
            { id: "rIdModernVid", type: "http://schemas.microsoft.com/office/2007/relationships/media", target: "../media/modern_clip.mp4" },
            { id: "rIdSpeakerIcon", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/speaker_icon.png" },
            { id: "rIdAudLink", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/audio", target: "../media/narration.mp3" },
            { id: "rIdAudEmbed", type: "http://schemas.microsoft.com/office/2007/relationships/media", target: "../media/narration.mp3" }
        ])

        // Slide 2 (3rd in presentation): duplicate of hero.png (same target), byte-duplicate hero_copy.png (diff target), and unique chart_photo.jpg
        const slide2Xml = slideWrap([
            picXml(2, "HeroAgain", "rIdHeroSame"),
            picXml(3, "HeroByteCopy", "rIdHeroCopy"),
            picXml(4, "ChartPhoto", "rIdChart")
        ].join("\n"))
        const slide2Rels = relsXml([
            { id: "rIdLayout", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout", target: "../slideLayouts/slideLayout1.xml" },
            { id: "rIdHeroSame", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/hero.png" },
            { id: "rIdHeroCopy", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/hero_copy.png" },
            { id: "rIdChart", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/chart_photo.jpg" }
        ])

        // Slide 4 (4th in presentation): audio-only slide (outro.wav)
        const slide4Xml = slideWrap(picXml(2, "OutroAudio", "rIdSpeakerIcon4", `<a:audioFile r:link="rIdOutro"/>`)).replace("<p:sld ", '<p:sld showMasterSp="0" ')
        const slide4Rels = relsXml([
            { id: "rIdSpeakerIcon4", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", target: "../media/speaker_icon.png" },
            { id: "rIdOutro", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/audio", target: "../media/outro.wav" }
        ])

        await writeZip(pptxPath, {
            "ppt/presentation.xml": presentationXml,
            "ppt/_rels/presentation.xml.rels": presentationRels,
            "ppt/slideMasters/slideMaster1.xml": slideMasterXml,
            "ppt/slideMasters/_rels/slideMaster1.xml.rels": slideMasterRels,
            "ppt/slideLayouts/slideLayout1.xml": slideLayoutXml,
            "ppt/slideLayouts/_rels/slideLayout1.xml.rels": slideLayoutRels,
            "ppt/slides/slide3.xml": slide3Xml,
            "ppt/slides/_rels/slide3.xml.rels": slide3Rels,
            "ppt/slides/slide1.xml": slide1Xml,
            "ppt/slides/_rels/slide1.xml.rels": slide1Rels,
            "ppt/slides/slide2.xml": slide2Xml,
            "ppt/slides/_rels/slide2.xml.rels": slide2Rels,
            "ppt/slides/slide4.xml": slide4Xml,
            "ppt/slides/_rels/slide4.xml.rels": slide4Rels,
            "ppt/media/hero.png": HERO_BYTES,
            "ppt/media/hero_copy.png": Buffer.from(HERO_BYTES),
            "ppt/media/chart_photo.jpg": CHART_BYTES,
            "ppt/media/master_logo.png": MASTER_LOGO_BYTES,
            "ppt/media/legacy_poster.png": LEGACY_POSTER_BYTES,
            "ppt/media/modern_poster.png": MODERN_POSTER_BYTES,
            "ppt/media/speaker_icon.png": SPEAKER_ICON_BYTES,
            "ppt/media/legacy_clip.mp4": LEGACY_VIDEO_BYTES,
            "ppt/media/modern_clip.mp4": MODERN_VIDEO_BYTES,
            "ppt/media/narration.mp3": NARRATION_MP3_BYTES,
            "ppt/media/outro.wav": OUTRO_WAV_BYTES
        })
    })

    afterAll(() => {
        if (tmpDir && fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true })
    })

    it("Strip Formatting extracts media in presentation order, skips master/layout logos & posters, and dedupes by path and SHA-256", async () => {
        const outDir = path.join(tmpDir, "stripped-out")
        const result = await extractPowerpointMedia(pptxPath, outDir)

        expect(result).not.toBeNull()
        expect(result!.name).toBe("ClubTalk")
        expect(result!.items.map((i) => ({ name: i.name, kind: i.kind, slideIndex: i.slideIndex }))).toEqual([
            { name: "hero", kind: "image", slideIndex: 0 },
            { name: "legacy_clip", kind: "video", slideIndex: 0 },
            { name: "modern_clip", kind: "video", slideIndex: 1 },
            { name: "narration", kind: "audio", slideIndex: 1 },
            { name: "chart_photo", kind: "image", slideIndex: 2 },
            { name: "outro", kind: "audio", slideIndex: 3 }
        ])

        // Kept files exist on disk, skipped/duplicate/master files were cleaned up
        const diskFiles = fs.readdirSync(outDir).sort()
        expect(diskFiles).toEqual(["chart_photo.jpg", "hero.png", "legacy_clip.mp4", "modern_clip.mp4", "narration.mp3", "outro.wav"])

        // Convert stripped items to SimpleShow slide entries
        let idNum = 0
        const built = buildStrippedMediaEntries(result!.items, () => `a${++idNum}`)
        expect(built.entries).toHaveLength(6)
        // Image & video slides are full-slide media items
        expect(built.entries[0].slide.items[0].type).toBe("media")
        expect(built.entries[1].slide.items[0].loop).toBe(false)
        expect(built.entries[2].slide.items[0].loop).toBe(false)
        // Audio slides have layout.audio pointing into media map and audio filename as group label
        expect(built.entries[3].slide.group).toBe("narration")
        expect(built.entries[3].layout?.audio).toEqual(["a1"])
        expect(built.media.a1.type).toBe("audio")
        expect(built.entries[5].slide.group).toBe("outro")
        expect(built.entries[5].layout?.audio).toEqual(["a2"])
        expect(built.media.a2.type).toBe("audio")
    })

    it("Normal mode detects legacy a:videoFile, modern p14:media video, and gives embedded audio its own slide", async () => {
        const outDir = path.join(tmpDir, "normal-out")
        const json = await parsePptxToJson(pptxPath, outDir)
        const pkg = new PowerPointPackage(json)
        const slides = pkg.getSlides()

        // 4 slides in presentation.xml order (slide3, slide1, slide2, slide4)
        expect(slides).toHaveLength(4)

        // Slide 0 (slide3): legacy video replaced poster image
        const s0Media = slides[0]!.items.filter((i) => i.type === "media").map((i) => path.basename(i.src || ""))
        expect(s0Media).toContain("hero.png")
        expect(s0Media).toContain("legacy_clip.mp4")
        expect(s0Media).not.toContain("legacy_poster.png")

        // Slide 1 (slide1): modern p14:media video replaced poster image, and narration.mp3 captured as audio (not speaker icon pic)
        const s1Media = slides[1]!.items.filter((i) => i.type === "media").map((i) => path.basename(i.src || ""))
        expect(s1Media).toContain("modern_clip.mp4")
        expect(s1Media).not.toContain("modern_poster.png")
        expect(s1Media).not.toContain("speaker_icon.png")
        expect(slides[1]!.audios.map((a) => a.name)).toEqual(["narration"])

        // Slide 3 (slide4): audio-only slide
        expect(slides[3]!.audios.map((a) => a.name)).toEqual(["outro"])

        // Build final SimpleShow entries:
        // slide3 (1) + slide1 (1) + narration audio slide (1) + slide2 (1) + outro audio slide replacing audio-only slide4 (1) = 5 entries
        let idNum = 0
        const built = buildPowerpointSlideEntries(slides, () => `aud${++idNum}`)
        expect(built.entries).toHaveLength(5)
        // Narration audio slide sits immediately after slide1 (index 2)
        expect(built.entries[2].slide.group).toBe("narration")
        expect(built.entries[2].layout?.audio).toEqual(["aud1"])
        expect(built.media.aud1.type).toBe("audio")
        // Outro audio slide replaces audio-only slide4 in place (index 4)
        expect(built.entries[4].slide.group).toBe("outro")
        expect(built.entries[4].layout?.audio).toEqual(["aud2"])
        expect(built.media.aud2.type).toBe("audio")
    })
})
