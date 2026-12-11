import { getContentProviderAccess } from "../data/contentProviders"
import { CanvaProvider } from "./canva/CanvaProvider"
import type { ContentProviderId } from "./base/types"

export class ContentProviderRegistry {
    private static canva: CanvaProvider | null = null

    static getProvider(providerId: ContentProviderId): CanvaProvider | null {
        if (providerId !== "canva") return null // Ignore obsolete provider IDs in saved data.
        return this.canva ??= new CanvaProvider()
    }

    static getConnectedProviders(): { canva?: boolean } {
        const provider = this.getProvider("canva")!
        return { canva: provider.supportedScopes.some((scope) => !!getContentProviderAccess("canva", scope)) }
    }

    static disconnect(providerId: ContentProviderId, scope?: string): void {
        this.getProvider(providerId)?.disconnect(scope as any)
    }

    static async loadServices(providerId: ContentProviderId, data?: any): Promise<void> {
        await this.getProvider(providerId)?.loadServices(data)
    }

    static async startupLoad(providerId: ContentProviderId, scope: string): Promise<void> {
        await this.getProvider(providerId)?.startupLoad(scope as any)
    }
}
