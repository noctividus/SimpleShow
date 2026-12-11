import { ContentProvider } from "../base/ContentProvider"
import type { ContentFile, ContentLibraryCategory } from "../base/types"
import { CanvaConnect } from "./CanvaConnect"
import { CanvaContentLibrary } from "./CanvaContentLibrary"

export type CanvaScopes = "folder:read design:content:read design:meta:read"

export interface CanvaAuthData {
    access_token: string
    refresh_token: string
    token_type: "Bearer"
    created_at: number
    expires_in: number
    scope: CanvaScopes
}

export const CANVA_API_URL = "https://api.canva.com/rest"

export class CanvaProvider extends ContentProvider<CanvaScopes, CanvaAuthData> {
    constructor() {
        super(["folder:read design:content:read design:meta:read"])
    }

    async connect(scope: CanvaScopes, data?: any): Promise<CanvaAuthData | null> {
        const result = await CanvaConnect.connect(scope, data)
        return result
    }

    disconnect(scope: CanvaScopes = "folder:read design:content:read design:meta:read"): void {
        CanvaConnect.disconnect(scope)
        CanvaContentLibrary.clearCache()
    }

    async loadServices(data?: any): Promise<void> {
        const connected = await this.connect("folder:read design:content:read design:meta:read", data)
        if (!connected) {
            console.error("Failed to connect to Canva")
        }
    }

    async startupLoad(scope: CanvaScopes): Promise<void> {
        CanvaConnect.initialize()

        const connected = await this.connect(scope)
        if (!connected) return

        await this.loadServices()
    }

    async getContentLibrary(): Promise<ContentLibraryCategory[]> {
        try {
            return CanvaContentLibrary.getContentLibrary()
        } catch (err) {
            return []
        }
    }

    async getContent(folderId: string): Promise<ContentFile[]> {
        return CanvaContentLibrary.getContent(folderId)
    }

}
