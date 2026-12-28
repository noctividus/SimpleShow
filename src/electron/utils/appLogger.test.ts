import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { RotatingFileLogger, describeError, formatLogLine, redactSecrets } from "./appLogger"

let dir = ""

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "simpleshow-logger-"))
})

afterEach(() => {
    try {
        fs.rmSync(dir, { recursive: true, force: true })
    } catch {}
})

const read = (file: string) => fs.readFileSync(file, "utf8")
const listLogs = () => fs.readdirSync(dir).sort()

describe("formatLogLine", () => {
    it("writes ISO timestamp, level, source and message", () => {
        const line = formatLogLine({ level: "WARN", source: "renderer", message: "Window became unresponsive: main", time: new Date("2026-12-27T21:33:00.000Z") })
        expect(line).toBe("2026-12-27T21:33:00.000Z [WARN] [renderer] Window became unresponsive: main\n")
    })

    it("appends details after a separator and keeps one entry per line", () => {
        const line = formatLogLine({ level: "ERROR", source: "main", message: "Uncaught exception", details: "Error: boom\n    at foo", time: new Date("2026-12-27T00:00:00.000Z") })
        expect(line).toBe("2026-12-27T00:00:00.000Z [ERROR] [main] Uncaught exception | Error: boom \\n     at foo\n")
        expect(line.split("\n").length).toBe(2)
    })

    it("falls back to INFO for unknown levels and uses the current time when none is given", () => {
        const line = formatLogLine({ level: "LOUD" as any, source: "output", message: "hi" })
        expect(line).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z \[INFO\] \[output\] hi\n$/)
    })
})

describe("redactSecrets", () => {
    it("removes passwords, tokens and bearer credentials", () => {
        const out = redactSecrets('login password=hunter2 token: "abc123" Authorization: Bearer xyz.987 {"apiKey":"k-1"} https://user:pw@example.com/x')
        expect(out).not.toContain("hunter2")
        expect(out).not.toContain("abc123")
        expect(out).not.toContain("xyz.987")
        expect(out).not.toContain("k-1")
        expect(out).not.toContain(":pw@")
        expect(out).toContain("[REDACTED]")
    })

    it("leaves ordinary messages alone", () => {
        expect(redactSecrets("Show loaded: Sunday Service")).toBe("Show loaded: Sunday Service")
    })

    it("redacts secrets in formatted lines", () => {
        const line = formatLogLine({ level: "INFO", source: "main", message: "refresh_token=verysecret" })
        expect(line).not.toContain("verysecret")
    })
})

describe("RotatingFileLogger", () => {
    it("creates the logs folder and appends lines", () => {
        const logger = new RotatingFileLogger({ directory: path.join(dir, "logs") })
        logger.writeSync(formatLogLine({ level: "INFO", source: "main", message: "start" }))
        logger.write(formatLogLine({ level: "INFO", source: "main", message: "queued" }))
        logger.flush()
        const content = read(logger.filePath)
        expect(content).toContain("[INFO] [main] start")
        expect(content).toContain("[INFO] [main] queued")
    })

    it("writes queued lines before a synchronous line", () => {
        const logger = new RotatingFileLogger({ directory: dir })
        logger.write("first\n")
        logger.writeSync("crash\n")
        expect(read(logger.filePath)).toBe("first\ncrash\n")
    })

    it("rotates when the file would exceed the size threshold", () => {
        const logger = new RotatingFileLogger({ directory: dir, maxBytes: 100, maxFiles: 5 })
        logger.writeSync("a".repeat(60) + "\n")
        expect(listLogs()).toEqual(["simpleshow.log"])
        logger.writeSync("b".repeat(60) + "\n")
        expect(listLogs()).toEqual(["simpleshow.log", "simpleshow.log.1"])
        expect(read(logger.filePath)).toBe("b".repeat(60) + "\n")
        expect(read(logger.filePath + ".1")).toBe("a".repeat(60) + "\n")
    })

    it("does not rotate while the file is still under the threshold", () => {
        const logger = new RotatingFileLogger({ directory: dir, maxBytes: 1000, maxFiles: 5 })
        for (let i = 0; i < 10; i++) logger.writeSync("line " + i + "\n")
        expect(listLogs()).toEqual(["simpleshow.log"])
    })

    it("keeps at most maxFiles rotated files", () => {
        const logger = new RotatingFileLogger({ directory: dir, maxBytes: 50, maxFiles: 5 })
        for (let i = 0; i < 12; i++) logger.writeSync("file-" + i + " " + "x".repeat(40) + "\n")
        expect(listLogs()).toEqual(["simpleshow.log", "simpleshow.log.1", "simpleshow.log.2", "simpleshow.log.3", "simpleshow.log.4", "simpleshow.log.5"])
        // newest rotated file is the previous active file, oldest kept is 5 rotations back
        expect(read(logger.filePath)).toContain("file-11")
        expect(read(logger.filePath + ".1")).toContain("file-10")
        expect(read(logger.filePath + ".5")).toContain("file-6")
    })

    it("respects a smaller maxFiles setting", () => {
        const logger = new RotatingFileLogger({ directory: dir, maxBytes: 50, maxFiles: 2 })
        for (let i = 0; i < 6; i++) logger.writeSync("n" + i + " " + "y".repeat(45) + "\n")
        expect(listLogs()).toEqual(["simpleshow.log", "simpleshow.log.1", "simpleshow.log.2"])
    })

    it("never throws when the log location cannot be written", () => {
        const blocker = path.join(dir, "not-a-folder")
        fs.writeFileSync(blocker, "x")
        const logger = new RotatingFileLogger({ directory: path.join(blocker, "logs") })
        expect(() => logger.writeSync("hello\n")).not.toThrow()
        expect(() => logger.write("hello\n")).not.toThrow()
        expect(() => logger.flush()).not.toThrow()
        expect(() => logger.rotate()).not.toThrow()
    })

    it("never throws when the log file path is a folder", () => {
        fs.mkdirSync(path.join(dir, "simpleshow.log"))
        const logger = new RotatingFileLogger({ directory: dir })
        expect(() => logger.writeSync("hello\n")).not.toThrow()
    })
})

describe("describeError", () => {
    it("extracts message and stack from errors and strings", () => {
        const err = new Error("boom")
        expect(describeError(err).message).toBe("boom")
        expect(describeError(err).details).toContain("boom")
        expect(describeError("plain").message).toBe("plain")
    })
})
