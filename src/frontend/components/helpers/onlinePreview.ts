export type OnlinePreviewContext = {
    outputId: string
    playingVideos: { isOnline?: boolean; linkedOutputIds?: string[] }[]
    items?: any[]
    background?: any
    playerVideos?: any
}

const isOnline = (type: unknown) => type === "youtube" || type === "vimeo"

function hasOnlineItem(items: any, playerVideos: any): boolean {
    if (!Array.isArray(items)) return false
    return items.some((item) => !!item && (isOnline(item.player?.type) || isOnline(playerVideos?.[item.src]?.type) || hasOnlineItem(item.child?.items, playerVideos)))
}

/** True while the live output shows a streaming YouTube/Vimeo video. Local media returns false. */
export function hasOnlinePreview({ outputId, playingVideos, items, background, playerVideos }: OnlinePreviewContext): boolean {
    if (playingVideos?.some((v) => v.isOnline && (!v.linkedOutputIds?.length || v.linkedOutputIds.includes(outputId)))) return true
    if (hasOnlineItem(items, playerVideos)) return true
    if (background?.type === "player") {
        const player = playerVideos?.[background.path || background.id]
        if (isOnline(player?.type)) return true
    }
    return false
}
