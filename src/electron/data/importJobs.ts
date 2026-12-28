import { spawn, type ChildProcess } from "child_process"

// Tracks in-progress imports in the Electron main process so the renderer's
// "Importing..." dialog can cancel them (stop loops, close zip readers, kill converters).

type ImportJob = {
    id: string
    canceled: boolean
    children: Set<ChildProcess>
    closers: Set<() => void>
}

const jobs = new Map<string, ImportJob>()
const canceledIds = new Set<string>()
let activeJobId: string | null = null

export class ImportCanceledError extends Error {
    constructor() {
        super("Import canceled")
        this.name = "ImportCanceledError"
    }
}

export function createImportJobId(): string {
    return "import_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8)
}

function getOrCreate(id: string): ImportJob {
    let job = jobs.get(id)
    if (!job) {
        job = { id, canceled: canceledIds.has(id), children: new Set(), closers: new Set() }
        jobs.set(id, job)
    }
    return job
}

/** Start (or attach to) a main-process import job. Returns the job id. */
export function beginMainImportJob(jobId?: string | null): string {
    const id = jobId || createImportJobId()
    getOrCreate(id)
    activeJobId = id
    return id
}

export function getActiveMainImportJobId(): string | null {
    return activeJobId
}

export function isMainImportCanceled(jobId?: string | null): boolean {
    const id = jobId === undefined ? activeJobId : jobId
    if (!id) return false
    return canceledIds.has(id) || !!jobs.get(id)?.canceled
}

export function throwIfMainImportCanceled(jobId?: string | null) {
    if (isMainImportCanceled(jobId)) throw new ImportCanceledError()
}

function killChild(child: ChildProcess) {
    try {
        if (process.platform === "win32" && child.pid) {
            // Kill the whole tree (e.g. LibreOffice's soffice.bin launched by soffice.exe)
            spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).on("error", () => {})
        }
        child.kill()
    } catch {}
}

/** Cancel a job (or the active job when no id is given). */
export function cancelMainImportJob(jobId?: string | null) {
    const ids = jobId ? [jobId] : activeJobId ? [activeJobId] : [...jobs.keys()]
    ids.forEach((id) => {
        canceledIds.add(id)
        const job = getOrCreate(id)
        job.canceled = true
        job.children.forEach(killChild)
        job.children.clear()
        job.closers.forEach((close) => {
            try {
                close()
            } catch {}
        })
        job.closers.clear()
    })
    // keep the set bounded
    if (canceledIds.size > 200) {
        const first = canceledIds.values().next().value
        if (first) canceledIds.delete(first)
    }
}

export function trackImportChild(child: ChildProcess, jobId?: string | null) {
    const id = jobId === undefined ? activeJobId : jobId
    if (!id) return
    const job = getOrCreate(id)
    if (job.canceled) {
        killChild(child)
        return
    }
    job.children.add(child)
    child.once("exit", () => job.children.delete(child))
    child.once("error", () => job.children.delete(child))
}

/** Register something to close/abort when the job is canceled (e.g. an open zip file). Returns an unregister function. */
export function registerImportCloser(close: () => void, jobId?: string | null): () => void {
    const id = jobId === undefined ? activeJobId : jobId
    if (!id) return () => {}
    const job = getOrCreate(id)
    if (job.canceled) {
        try {
            close()
        } catch {}
        return () => {}
    }
    job.closers.add(close)
    return () => job.closers.delete(close)
}

export function finishMainImportJob(jobId?: string | null) {
    const id = jobId === undefined ? activeJobId : jobId
    if (!id) return
    jobs.delete(id)
    if (activeJobId === id) activeJobId = null
}

/** Test helper */
export function _resetImportJobs() {
    jobs.clear()
    canceledIds.clear()
    activeJobId = null
}
