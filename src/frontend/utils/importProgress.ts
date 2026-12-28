import { get, writable } from "svelte/store"
import { Main } from "../../types/IPC/Main"
import { sendMain } from "../IPC/main"
import { activePopup } from "../stores"

// State for the "Importing..." progress dialog (progress bar + Cancel).
// One import session at a time; a session can contain several jobs (e.g. several dropped PDFs).

export type ImportProgressState = {
    active: boolean
    sessionId: string | null
    title: string
    detail: string
    current: number
    total: number
    indeterminate: boolean
    canceling: boolean
}

export type ImportProgressUpdate = {
    jobId: string
    status: "start" | "update" | "done" | "error" | "canceled"
    detail?: string
    current?: number
    total?: number
    indeterminate?: boolean
}

const idle: ImportProgressState = { active: false, sessionId: null, title: "popup.importing", detail: "", current: 0, total: 0, indeterminate: true, canceling: false }

export const importProgress = writable<ImportProgressState>({ ...idle })

type Job = { id: string; sessionId: string; finished: boolean }
const jobs = new Map<string, Job>()
const canceledJobs = new Set<string>()
const canceledSessions = new Set<string>()
let sessionCounter = 0
// Jobs split into several parts (e.g. several PDFs imported together) finish only when every part is done.
const pendingParts = new Map<string, number>()

/** Declare that this job completes in several parts; each finishImportProgress call completes one part. */
export function expectImportParts(jobId: string | null | undefined, parts: number) {
    if (!jobId || parts <= 1) return
    pendingParts.set(jobId, parts)
}

const cancelListeners = new Set<(jobId: string) => void>()
/** Register work that should be interrupted when the user cancels (e.g. a PDF page render). */
export function onImportCancel(listener: (jobId: string) => void) {
    cancelListeners.add(listener)
}

export function createImportJobId(): string {
    return "import_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8)
}

function rememberCanceled(set: Set<string>, id: string) {
    set.add(id)
    if (set.size > 300) {
        const first = set.values().next().value
        if (first) set.delete(first)
    }
}

function openDialog() {
    const popup = get(activePopup)
    if (popup !== "import_progress") activePopup.set("import_progress")
}

function closeDialogIfOpen() {
    if (get(activePopup) === "import_progress") activePopup.set(null)
}

function activeJobs(): Job[] {
    return [...jobs.values()].filter((j) => !j.finished)
}

/**
 * Begin (or join) an import session and show the progress dialog.
 * Pass an existing jobId when the main process started the job.
 */
export function beginImportProgress(options: { jobId?: string | null; detail?: string; current?: number; total?: number; indeterminate?: boolean } = {}): string {
    const state = get(importProgress)
    const jobId = options.jobId || createImportJobId()

    // A job the user already canceled must not reopen the dialog
    if (canceledJobs.has(jobId)) return jobId

    let sessionId = state.active ? state.sessionId : null
    if (!sessionId) {
        sessionId = "session_" + ++sessionCounter
        importProgress.set({ ...idle, active: true, sessionId })
    }

    const existing = jobs.get(jobId)
    if (!existing) jobs.set(jobId, { id: jobId, sessionId, finished: false })

    importProgress.update((s) => ({
        ...s,
        detail: options.detail ?? s.detail,
        current: options.current ?? s.current,
        total: options.total ?? s.total,
        indeterminate: options.indeterminate ?? (options.total ? false : s.indeterminate)
    }))
    openDialog()
    return jobId
}

/** Update progress for a job. Ignored for unknown, finished or canceled jobs. */
export function updateImportProgress(jobId: string | null | undefined, patch: { detail?: string; current?: number; total?: number; indeterminate?: boolean }) {
    const state = get(importProgress)
    if (!state.active) return
    if (jobId) {
        const job = jobs.get(jobId)
        if (!job || job.finished || job.sessionId !== state.sessionId || canceledJobs.has(jobId)) return
    }
    importProgress.update((s) => ({
        ...s,
        detail: patch.detail ?? s.detail,
        current: patch.current ?? s.current,
        total: patch.total ?? s.total,
        indeterminate: patch.indeterminate ?? (patch.total !== undefined ? patch.total <= 0 : s.indeterminate)
    }))
}

/** Mark a job finished. Closes the dialog when no jobs remain in the session. */
export function finishImportProgress(jobId?: string | null) {
    if (jobId) {
        const job = jobs.get(jobId)
        if (job) {
            const remaining = pendingParts.get(jobId)
            if (remaining && remaining > 1 && !canceledJobs.has(jobId)) {
                pendingParts.set(jobId, remaining - 1)
                return
            }
            pendingParts.delete(jobId)
            job.finished = true
        } else return // unknown job: don't close someone else's dialog
    } else {
        jobs.forEach((j) => (j.finished = true))
    }

    const state = get(importProgress)
    if (!state.active) return
    if (activeJobs().some((j) => j.sessionId === state.sessionId)) return

    jobs.clear()
    importProgress.set({ ...idle })
    closeDialogIfOpen()
}

/** True when this job (or, with no id, the current session) was canceled by the user. */
export function isImportCanceled(jobId?: string | null): boolean {
    if (jobId) {
        if (canceledJobs.has(jobId)) return true
        const job = jobs.get(jobId)
        return !!job && canceledSessions.has(job.sessionId)
    }
    const state = get(importProgress)
    return !!state.sessionId && canceledSessions.has(state.sessionId)
}

/** Guard for committing imported content: false if the job was canceled. Unknown/absent ids are allowed. */
export function shouldCommitImport(jobId?: string | null): boolean {
    if (!jobId) return true
    return !isImportCanceled(jobId)
}

/** Called by the Cancel button. Cancels every job in the current session and tells the main process. */
export function cancelImportProgress() {
    const state = get(importProgress)
    if (!state.active || !state.sessionId) {
        closeDialogIfOpen()
        return
    }
    rememberCanceled(canceledSessions, state.sessionId)
    const sessionJobs = [...jobs.values()].filter((j) => j.sessionId === state.sessionId)
    sessionJobs.forEach((j) => {
        rememberCanceled(canceledJobs, j.id)
        cancelListeners.forEach((listener) => {
            try {
                listener(j.id)
            } catch {}
        })
        j.finished = true
        try {
            sendMain(Main.CANCEL_IMPORT, { jobId: j.id })
        } catch {}
    })
    if (!sessionJobs.length) {
        try {
            sendMain(Main.CANCEL_IMPORT, {})
        } catch {}
    }
    importProgress.set({ ...state, canceling: true })
    jobs.clear()
    importProgress.set({ ...idle })
    closeDialogIfOpen()
}

/** Handle progress messages from the main process. */
export function receiveImportProgress(update: ImportProgressUpdate) {
    if (!update?.jobId) return
    if (update.status === "start") {
        if (canceledJobs.has(update.jobId)) return
        beginImportProgress({ jobId: update.jobId, detail: update.detail, current: update.current, total: update.total, indeterminate: update.indeterminate })
        return
    }
    if (update.status === "update") {
        updateImportProgress(update.jobId, update)
        return
    }
    // done / error / canceled
    finishImportProgress(update.jobId)
}

/** Let the dialog paint before heavy synchronous work. */
export function yieldToUi(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 30))
}

/** Test helper */
export function _resetImportProgress() {
    jobs.clear()
    pendingParts.clear()
    canceledJobs.clear()
    canceledSessions.clear()
    importProgress.set({ ...idle })
    activePopup.set(null)
}
