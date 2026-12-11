import type { ContentFile, ContentLibraryCategory } from "./types"

export interface BaseAuthData {
    access_token: string
    refresh_token: string
    token_type: "Bearer"
    created_at: number
    expires_in: number
    scope: string
}

// Shared OAuth data and the content operations used by Canva.
export abstract class ContentProvider<TScope extends string, TAuthData extends BaseAuthData> {
    constructor(readonly supportedScopes: readonly TScope[]) {}

    abstract connect(scope: TScope, data?: any): Promise<TAuthData | null>
    abstract disconnect(scope?: TScope): void
    abstract loadServices(data?: any): Promise<void>
    abstract startupLoad(scope: TScope): Promise<void>
    abstract getContentLibrary(): Promise<ContentLibraryCategory[]>
    abstract getContent(key: string): Promise<ContentFile[]>
}
