import { describe, expect, it } from "vitest"
import fs from "fs"
import path from "path"
import { describeUpdateError, getUpdateFeed, releaseNotesToText, shouldAllowPrerelease } from "./updaterLogic"

describe("SimpleShow updater", () => {
    it("points only at noctividus/SimpleShow releases", () => {
        expect(getUpdateFeed()).toEqual({ provider: "github", owner: "noctividus", repo: "SimpleShow" })
    })

    it("lets beta builds see newer beta and stable releases", () => {
        expect(shouldAllowPrerelease("1.6.8-beta.8")).toBe(true)
        expect(shouldAllowPrerelease("1.6.8-beta.8", false)).toBe(true)
    })

    it("keeps stable builds on stable releases unless beta alerts are enabled", () => {
        expect(shouldAllowPrerelease("1.6.9")).toBe(false)
        expect(shouldAllowPrerelease("1.6.9", true)).toBe(true)
    })

    it("never enables background download or install on quit", () => {
        const source = fs.readFileSync(path.join(__dirname, "updater.ts"), "utf8")
        expect(source).toContain("autoUpdater.autoDownload = false")
        expect(source).toContain("autoUpdater.autoInstallOnAppQuit = false")
        expect(source).not.toMatch(/autoUpdater\.autoDownload = true/)
        expect(source).not.toMatch(/autoUpdater\.autoInstallOnAppQuit = true/)
        expect(source).not.toContain("checkForUpdatesAndNotify")

        // download only happens in the confirmed-download function
        const checkBody = source.slice(source.indexOf("export default async function checkForUpdates"), source.indexOf("export async function downloadAndInstallUpdate"))
        expect(checkBody).not.toContain("downloadUpdate")
        expect(source.slice(source.indexOf("export async function downloadAndInstallUpdate"))).toContain("downloadUpdate")
    })

    it("converts release notes to plain text", () => {
        expect(releaseNotesToText("<p>Fixed <b>timer</b></p><ul><li>One</li><li>Two</li></ul>")).toBe("Fixed timer\n- One\n- Two")
        expect(releaseNotesToText("Line 1\r\nLine 2")).toBe("Line 1\nLine 2")
        expect(releaseNotesToText([{ version: "1.0.1", note: "A" }, { version: "1.0.0", note: "B" }])).toBe("A\n\nB")
        expect(releaseNotesToText(null)).toBe("")
    })

    it("describes common update errors", () => {
        expect(describeUpdateError(new Error("HttpError: 404 Not Found"))).toContain("No compatible SimpleShow release")
        expect(describeUpdateError(new Error("getaddrinfo ENOTFOUND github.com"))).toContain("Could not reach GitHub")
        expect(describeUpdateError(new Error("Something broke\nstack"))).toBe("Something broke")
    })
})
