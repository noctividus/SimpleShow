export interface UpdateCheckOptions {
    manual?: boolean
    includeBeta?: boolean
}

export type UpdateCheckStatus = "disabled" | "dev" | "available" | "none" | "error"

export interface UpdateCheckResult {
    status: UpdateCheckStatus
    currentVersion: string
    latestVersion?: string
    notes?: string
    releaseUrl?: string
    message?: string
}

export type UpdateStatusState = "downloading" | "downloaded" | "error"

export interface UpdateStatus {
    state: UpdateStatusState
    version?: string
    percent?: number
    message?: string
}
