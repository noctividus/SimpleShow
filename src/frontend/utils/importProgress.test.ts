import { get } from "svelte/store"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../IPC/main", () => ({ sendMain: vi.fn() }))

import { sendMain } from "../IPC/main"
import { activePopup } from "../stores"
import { _resetImportProgress, beginImportProgress, cancelImportProgress, expectImportParts, finishImportProgress, importProgress, isImportCanceled, receiveImportProgress, shouldCommitImport, updateImportProgress } from "./importProgress"

describe("import progress dialog state", () => {
    beforeEach(() => {
        _resetImportProgress()
        vi.mocked(sendMain).mockClear()
    })

    it("opens the progress popup when an import begins and closes it when the job finishes", () => {
        const jobId = beginImportProgress({ detail: "slides.pptx", total: 3 })
        expect(get(importProgress).active).toBe(true)
        expect(get(activePopup)).toBe("import_progress")
        expect(get(importProgress).detail).toBe("slides.pptx")

        updateImportProgress(jobId, { current: 2, total: 3 })
        expect(get(importProgress).current).toBe(2)
        expect(get(importProgress).indeterminate).toBe(false)

        finishImportProgress(jobId)
        expect(get(importProgress).active).toBe(false)
        expect(get(activePopup)).toBe(null)
    })

    it("keeps the dialog open until every job in the session is finished", () => {
        const a = beginImportProgress({ detail: "a.pdf" })
        const b = beginImportProgress({ detail: "b.pdf" })
        finishImportProgress(a)
        expect(get(importProgress).active).toBe(true)
        expect(get(activePopup)).toBe("import_progress")
        finishImportProgress(b)
        expect(get(activePopup)).toBe(null)
    })

    it("waits for every part of a multi-part job", () => {
        receiveImportProgress({ jobId: "job-multi", status: "start" })
        expectImportParts("job-multi", 2)
        finishImportProgress("job-multi")
        expect(get(importProgress).active).toBe(true)
        finishImportProgress("job-multi")
        expect(get(importProgress).active).toBe(false)
    })

    it("cancel marks the jobs canceled, tells the main process, and closes the dialog", () => {
        const jobId = beginImportProgress({ jobId: "job-cancel" })
        cancelImportProgress()

        expect(isImportCanceled(jobId)).toBe(true)
        expect(shouldCommitImport(jobId)).toBe(false)
        expect(get(importProgress).active).toBe(false)
        expect(get(activePopup)).toBe(null)
        expect(sendMain).toHaveBeenCalledWith("CANCEL_IMPORT", { jobId })
    })

    it("ignores late progress and does not reopen the dialog for a canceled job", () => {
        beginImportProgress({ jobId: "job-late" })
        cancelImportProgress()

        receiveImportProgress({ jobId: "job-late", status: "start" })
        receiveImportProgress({ jobId: "job-late", status: "update", current: 5, total: 10 })
        expect(get(importProgress).active).toBe(false)
        expect(get(activePopup)).toBe(null)
        expect(shouldCommitImport("job-late")).toBe(false)
    })

    it("does not close another job's dialog when an unknown job finishes", () => {
        beginImportProgress({ jobId: "job-current" })
        finishImportProgress("job-unknown")
        expect(get(importProgress).active).toBe(true)
        expect(get(activePopup)).toBe("import_progress")
    })

    it("allows commits for jobs that were never canceled or have no id", () => {
        expect(shouldCommitImport(undefined)).toBe(true)
        expect(shouldCommitImport("never-seen")).toBe(true)
    })
})
