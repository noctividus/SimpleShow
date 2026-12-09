import { describe, expect, it } from "vitest"
import { normalizeCloudSyncSettings } from "./cloudSyncSettings"

describe("saved cloud sync settings", () => {
    it.each(["churchApps", "planningcenter", "unknown", undefined])("disables unsupported provider %s and discards its destination", (id) => {
        expect(normalizeCloudSyncSettings({ id, enabled: true, team: { id: "old-team" }, cloudMethod: "upload" })).toEqual({ enabled: false })
    })

    it("handles missing settings", () => {
        expect(normalizeCloudSyncSettings(null)).toEqual({ enabled: false })
        expect(normalizeCloudSyncSettings(undefined)).toEqual({ enabled: false })
    })

    it.each([true, false])("preserves an S3 connection with enabled=%s", (enabled) => {
        const settings = { id: "s3", enabled, team: { id: "bucket" }, cloudMethod: "read_only" }
        expect(normalizeCloudSyncSettings(settings)).toEqual(settings)
    })
})
