// Saved settings can contain providers that are no longer supported. Never
// reinterpret their team or upload settings as an S3 connection.
export function normalizeCloudSyncSettings<T extends { id?: string; enabled?: boolean }>(data: T | null | undefined): T | { enabled: false } {
    return data?.id === "s3" ? data : { enabled: false }
}
