import type { Show } from "../../../types/Show"

/**
 * Legacy show compatibility on open/import.
 *
 * Older FreeShow/SimpleShow files can contain features that are no longer supported,
 * such as slide/layout timelines and pre-1.5.7 slide recordings (which used to be
 * converted into a layout timeline here). Those shows must open cleanly, so the data is
 * left exactly as stored and simply never used: nothing converts, starts, or plays it.
 */
export async function convertOldShowValues(show: Show): Promise<Show> {
    return show
}

