// ----- FreeShow -----
// Content Provider Helper Functions
// Handles access and settings for external content providers such as Canva.

import type { ContentProviderId } from "../contentProviders/base/types"
import { _store } from "./store"

// ----- CONTENT PROVIDER HELPERS -----

export function getContentProviderAccess(providerId: ContentProviderId, scope: string) {
    if (providerId !== "canva") return null
    const contentProviders = _store.ACCESS?.get("contentProviders") || {}
    const providerData = contentProviders[providerId] || {}

    return providerData[scope] || null
}

export function setContentProviderAccess(providerId: ContentProviderId, scope: string, data: any) {
    if (providerId !== "canva") return
    const contentProviders = _store.ACCESS?.get("contentProviders") || {}
    if (!contentProviders[providerId]) contentProviders[providerId] = {}
    contentProviders[providerId][scope] = data

    _store.ACCESS?.set("contentProviders", contentProviders)
}
