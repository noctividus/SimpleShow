import { describe, expect, it, beforeEach } from "vitest"
import { _resetImportJobs, beginMainImportJob, cancelMainImportJob, finishMainImportJob, isMainImportCanceled, registerImportCloser } from "./importJobs"

describe("main-process import jobs", () => {
    beforeEach(() => _resetImportJobs())

    it("uses the job id from the renderer and tracks cancellation", () => {
        const id = beginMainImportJob("job-1")
        expect(id).toBe("job-1")
        expect(isMainImportCanceled("job-1")).toBe(false)
        cancelMainImportJob("job-1")
        expect(isMainImportCanceled("job-1")).toBe(true)
    })

    it("remembers a cancel that arrives before the job starts", () => {
        cancelMainImportJob("job-early")
        beginMainImportJob("job-early")
        expect(isMainImportCanceled("job-early")).toBe(true)
    })

    it("runs registered closers when canceled", () => {
        const id = beginMainImportJob()
        let closed = false
        registerImportCloser(() => (closed = true), id)
        cancelMainImportJob(id)
        expect(closed).toBe(true)
    })

    it("does not treat other jobs as canceled", () => {
        const a = beginMainImportJob("a")
        const b = beginMainImportJob("b")
        cancelMainImportJob(a)
        expect(isMainImportCanceled(b)).toBe(false)
        finishMainImportJob(b)
        expect(isMainImportCanceled(a)).toBe(true)
    })
})
