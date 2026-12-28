import crypto from "crypto"
import type { ApiKeyEntry } from "../../types/Socket"

export const API_KEY_PREFIX = "ss_"

export function generateApiKey(): string {
    return API_KEY_PREFIX + crypto.randomBytes(24).toString("hex")
}

export function timingSafeKeyEquals(a: string, b: string): boolean {
    if (!a || !b) return false
    const bufA = Buffer.from(a, "utf8")
    const bufB = Buffer.from(b, "utf8")
    if (bufA.length !== bufB.length) return false
    return crypto.timingSafeEqual(bufA, bufB)
}

function normalizeTokenValue(raw: unknown): string | undefined {
    if (Array.isArray(raw)) {
        for (const item of raw) {
            const parsed = normalizeTokenValue(item)
            if (parsed) return parsed
        }
        return undefined
    }
    if (typeof raw !== "string") return undefined
    const trimmed = raw.trim()
    if (!trimmed) return undefined
    if (/^bearer\s+/i.test(trimmed)) return trimmed.replace(/^bearer\s+/i, "").trim() || undefined
    return trimmed
}

const OBJECT_TOKEN_KEYS = ["authorization", "Authorization", "x-api-key", "X-API-Key", "api_key", "apiKey", "auth", "token", "key", "authKey", "password"]

export function extractApiKeyCandidates(...sources: any[]): string[] {
    const candidates: string[] = []
    const pushUnique = (val?: string) => {
        if (val && !candidates.includes(val)) candidates.push(val)
    }

    for (const src of sources) {
        if (!src) continue
        if (typeof src === "string") {
            pushUnique(normalizeTokenValue(src))
        } else if (Array.isArray(src)) {
            for (const item of src) {
                if (typeof item === "string") pushUnique(normalizeTokenValue(item))
                else if (item && typeof item === "object") {
                    for (const k of OBJECT_TOKEN_KEYS) pushUnique(normalizeTokenValue((item as any)[k]))
                }
            }
        } else if (typeof src === "object") {
            for (const k of OBJECT_TOKEN_KEYS) {
                if (src[k] !== undefined) pushUnique(normalizeTokenValue(src[k]))
            }
        }
    }

    return candidates
}

export type ApiAuthResult =
    | { ok: true; key: ApiKeyEntry }
    | { ok: false; status: 401; error: string }

/**
 * Verify that at least one configured API key matches a credential supplied in sources.
 * When no API keys are configured, all requests are rejected (fail-closed).
 */
export function verifyApiAccess(sources: any[], apiKeys?: ApiKeyEntry[]): ApiAuthResult {
    const activeKeys = Array.isArray(apiKeys) ? apiKeys.filter((entry) => entry && typeof entry.key === "string" && entry.key.trim().length > 0) : []
    if (activeKeys.length === 0) {
        return {
            ok: false,
            status: 401,
            error: "Unauthorized: no API keys configured. Create an API key in Settings -> Connection -> API."
        }
    }

    const candidates = extractApiKeyCandidates(...sources)
    for (const candidate of candidates) {
        for (const entry of activeKeys) {
            if (timingSafeKeyEquals(candidate, entry.key.trim())) {
                return { ok: true, key: entry }
            }
        }
    }

    return {
        ok: false,
        status: 401,
        error: "Unauthorized: valid API key required"
    }
}
