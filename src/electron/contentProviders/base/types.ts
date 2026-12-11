export type ContentProviderId = "canva"

/**
 * Common types and interfaces for content providers
 */

/**
 * Standard error types for content provider operations
 */
export enum ContentProviderErrorType {
    AUTHENTICATION_FAILED = "AUTHENTICATION_FAILED",
    TOKEN_EXPIRED = "TOKEN_EXPIRED",
    NETWORK_ERROR = "NETWORK_ERROR",
    INVALID_SCOPE = "INVALID_SCOPE",
    RATE_LIMITED = "RATE_LIMITED",
    RESOURCE_NOT_FOUND = "RESOURCE_NOT_FOUND",
    PERMISSION_DENIED = "PERMISSION_DENIED",
    UNKNOWN_ERROR = "UNKNOWN_ERROR"
}

export class ContentProviderError extends Error {
    constructor(
        public type: ContentProviderErrorType,
        message: string,
        public statusCode?: number,
        public retryAfter?: number
    ) {
        super(message)
        this.name = "ContentProviderError"
    }
}

/**
 * Status information for content providers
 */
export interface ContentProviderStatus {
    connected: boolean
    lastSync?: Date
    error?: ContentProviderError
    scope?: string
}

/**
 * Category tree structure for content library
 */
export interface ContentLibraryCategory {
    name: string
    thumbnail?: string
    children?: ContentLibraryCategory[]
    key?: string
}

/**
 * Result of a provider license check. `null` from checkMediaLicense means
 * the item is not licensed or the check failed.
 */
export interface MediaLicense {
    pingbackUrl: string
    expiresAt: number // unix ms; license is valid while Date.now() < expiresAt
}

/**
 * Content file (image or video) with metadata
 */
export interface ContentFile {
    url: string
    thumbnail?: string
    fileSize: number
    type: "image" | "video"
    name?: string
    decryptionKey?: string
    mediaId?: string // Provider-specific media ID for tracking
    pingbackUrl?: string // URL to ping after 30+ seconds of playback
    providerId?: ContentProviderId // ID of the content provider this file came from
}
