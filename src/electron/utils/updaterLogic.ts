// Pure helpers for the SimpleShow GitHub release updater (no Electron imports, unit tested).

export const UPDATE_OWNER = "noctividus"
export const UPDATE_REPO = "SimpleShow"
export const RELEASES_URL = `https://github.com/${UPDATE_OWNER}/${UPDATE_REPO}/releases`

export interface UpdateFeed {
    provider: "github"
    owner: string
    repo: string
}

// Always SimpleShow's own releases, never upstream FreeShow.
export function getUpdateFeed(): UpdateFeed {
    return { provider: "github", owner: UPDATE_OWNER, repo: UPDATE_REPO }
}

// Beta builds (e.g. 1.6.8-beta.8) must see newer beta releases as well as stable ones.
// Stable builds only follow prereleases when the user opted in to beta alerts.
export function shouldAllowPrerelease(currentVersion: string, includeBeta = false): boolean {
    return includeBeta || /-/.test(currentVersion || "")
}

function decodeEntities(text: string): string {
    return text
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&")
}

// Turns electron-updater release notes (string, HTML from the GitHub feed, or an array) into plain text.
export function releaseNotesToText(notes: unknown): string {
    if (!notes) return ""

    if (Array.isArray(notes)) {
        return notes
            .map((entry: any) => releaseNotesToText(typeof entry === "string" ? entry : entry?.note))
            .filter(Boolean)
            .join("\n\n")
    }

    let text = String(notes)
    text = text
        .replace(/<\s*br\s*\/?>/gi, "\n")
        .replace(/<\s*\/\s*(p|div|li|h[1-6]|ul|ol|pre)\s*>/gi, "\n")
        .replace(/<\s*li[^>]*>/gi, "- ")
        .replace(/<[^>]+>/g, "")
    text = decodeEntities(text)
    return text
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
}

// Friendly message for update check/download failures.
export function describeUpdateError(err: unknown): string {
    const message = err instanceof Error ? err.message : String(err ?? "")
    if (/404|Not Found|No published versions|CHANNEL_FILE_NOT_FOUND|LATEST_VERSION_NOT_FOUND/i.test(message)) {
        return "No compatible SimpleShow release was found on GitHub."
    }
    if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|net::/i.test(message)) {
        return "Could not reach GitHub. Check the internet connection and try again."
    }
    return message.split("\n")[0] || "Unknown update error."
}
