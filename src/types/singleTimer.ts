// Keep ignored FreeShow timers on disk when saving the single visible timer.
export function preserveLegacyTimers(previous: any, next: any) {
    if (!next?.timers) return next
    return { ...next, timers: { ...(previous?.timers || {}), ...next.timers } }
}
