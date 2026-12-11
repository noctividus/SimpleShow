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
    NETWORK_ERROR = "NETWORK_ERROR"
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
 * Category tree structure for content library
 */
export interface ContentLibraryCategory {
    name: string
    thumbnail?: string
    children?: ContentLibraryCategory[]
    key?: string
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
    mediaId?: string // Canva design ID
    providerId?: ContentProviderId // ID of the content provider this file came from
}
