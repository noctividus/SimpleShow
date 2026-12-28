import { describe, expect, it } from "vitest"
import type { ApiKeyEntry } from "../../types/Socket"
import { generateApiKey, timingSafeKeyEquals, verifyApiAccess } from "./apiAuth"

const makeKey = (id: string, label: string, key: string): ApiKeyEntry => ({
    id,
    label,
    key,
    createdAt: Date.now()
})

describe("API key authentication (SS-QA-002)", () => {
    it("generates ss_-prefixed random keys", () => {
        const k1 = generateApiKey()
        const k2 = generateApiKey()
        expect(k1.startsWith("ss_")).toBe(true)
        expect(k1.length).toBeGreaterThan(30)
        expect(k1).not.toBe(k2)
    })

    it("rejects all requests when no API keys are configured (fail-closed)", () => {
        const res = verifyApiAccess([{ authorization: "Bearer anything" }], [])
        expect(res.ok).toBe(false)
        if (!res.ok) {
            expect(res.status).toBe(401)
            expect(res.error).toMatch(/no API keys configured/i)
        }
    })

    it("rejects requests with missing or wrong API key", () => {
        const keys = [makeKey("1", "n8n", "ss_secret_alpha_12345")]
        expect(verifyApiAccess([{}], keys).ok).toBe(false)
        expect(verifyApiAccess([{ authorization: "Bearer ss_wrong_key_000000" }], keys).ok).toBe(false)
        expect(verifyApiAccess([{ "x-api-key": "ss_secret_alpha_1234" }], keys).ok).toBe(false)
    })

    it("accepts valid API key via Authorization Bearer, X-API-Key, query api_key, Socket.IO auth, and OSC args", () => {
        const keys = [makeKey("1", "n8n", "ss_secret_alpha_12345")]

        const bearer = verifyApiAccess([{ authorization: "Bearer ss_secret_alpha_12345" }], keys)
        expect(bearer.ok).toBe(true)
        if (bearer.ok) expect(bearer.key.label).toBe("n8n")

        const header = verifyApiAccess([{ "x-api-key": "ss_secret_alpha_12345" }], keys)
        expect(header.ok).toBe(true)

        const query = verifyApiAccess([{ api_key: "ss_secret_alpha_12345" }], keys)
        expect(query.ok).toBe(true)

        const socketAuth = verifyApiAccess([{ apiKey: "ss_secret_alpha_12345" }], keys)
        expect(socketAuth.ok).toBe(true)

        const oscArgs = verifyApiAccess([{ action: "next_slide", apiKey: "ss_secret_alpha_12345" }], keys)
        expect(oscArgs.ok).toBe(true)
    })

    it("supports multiple labeled keys independently and immediately rejects revoked keys", () => {
        const k1 = makeKey("1", "n8n", "ss_key_n8n_111111111111")
        const k2 = makeKey("2", "Stream Deck", "ss_key_deck_222222222222")
        let activeKeys = [k1, k2]

        const r1 = verifyApiAccess([{ "x-api-key": k1.key }], activeKeys)
        const r2 = verifyApiAccess([{ authorization: `Bearer ${k2.key}` }], activeKeys)
        expect(r1.ok && r1.key.label).toBe("n8n")
        expect(r2.ok && r2.key.label).toBe("Stream Deck")

        // Revoke k1
        activeKeys = activeKeys.filter((k) => k.id !== k1.id)
        expect(verifyApiAccess([{ "x-api-key": k1.key }], activeKeys).ok).toBe(false)
        expect(verifyApiAccess([{ authorization: `Bearer ${k2.key}` }], activeKeys).ok).toBe(true)
    })

    it("compares keys in constant time and handles mismatched lengths safely", () => {
        expect(timingSafeKeyEquals("ss_abc", "ss_abc")).toBe(true)
        expect(timingSafeKeyEquals("ss_abc", "ss_abd")).toBe(false)
        expect(timingSafeKeyEquals("ss_abc", "ss_abcdef")).toBe(false)
        expect(timingSafeKeyEquals("", "")).toBe(false)
    })
})
