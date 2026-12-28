import { get } from "svelte/store"
import { beforeEach, describe, expect, it } from "vitest"
import { withoutScriptureSettings } from "../../types/legacySettings"
import { activePage, activeProfile, profiles, settingsOpen, settingsTab } from "../stores"
import { settingsTabs } from "../values/tabs"
import { getAccess, isGroupHidden } from "./profile"
import { closeSettings, DEFAULT_SETTINGS_TAB, getSettingsTabs, normalizeSettingsTab, openSettings, selectSettingsTab } from "./settingsModal"

describe("Settings tabs and normalization", () => {
    it("excludes profiles and other from the remaining settings tabs", () => {
        expect(settingsTabs).toEqual(["general", "display_settings", "styles", "connection", "files", "theme"])
        expect(getSettingsTabs()).toEqual(settingsTabs)
        expect(settingsTabs).not.toContain("profiles")
        expect(settingsTabs).not.toContain("other")
    })

    it("normalizes valid tabs and falls back to general for profiles, other, or invalid values", () => {
        for (const tab of settingsTabs) {
            expect(normalizeSettingsTab(tab)).toBe(tab)
        }
        expect(normalizeSettingsTab("profiles")).toBe(DEFAULT_SETTINGS_TAB)
        expect(normalizeSettingsTab("other")).toBe(DEFAULT_SETTINGS_TAB)
        expect(normalizeSettingsTab("ai")).toBe(DEFAULT_SETTINGS_TAB)
        expect(normalizeSettingsTab("")).toBe(DEFAULT_SETTINGS_TAB)
        expect(normalizeSettingsTab(null)).toBe(DEFAULT_SETTINGS_TAB)
        expect(normalizeSettingsTab(undefined)).toBe(DEFAULT_SETTINGS_TAB)
        expect(normalizeSettingsTab("unknown_tab")).toBe(DEFAULT_SETTINGS_TAB)
    })

    it("normalizes legacy saved settings with profiles/other tab or settings activePage", () => {
        const legacyProfiles = withoutScriptureSettings({ settingsTab: "profiles", activePage: "settings", profiles: { restricted: { name: "Guest", access: { settings: { general: "none" } } } } })
        expect(legacyProfiles.settingsTab).toBe("general")
        expect(legacyProfiles.activePage).toBe("show")

        const legacyOther = withoutScriptureSettings({ settingsTab: "other", activePage: "edit" })
        expect(legacyOther.settingsTab).toBe("general")
        expect(legacyOther.activePage).toBe("edit")
    })
})

describe("Settings modal open, close, and tab selection", () => {
    beforeEach(() => {
        activePage.set("show")
        settingsOpen.set(false)
        settingsTab.set("general")
    })

    it("opens settings as a modal without changing activePage away from current workspace", () => {
        activePage.set("edit")
        const opened = openSettings("display_settings")
        expect(opened).toBe("display_settings")
        expect(get(settingsOpen)).toBe(true)
        expect(get(settingsTab)).toBe("display_settings")
        expect(get(activePage)).toBe("edit")
    })

    it("falls back to general when opening with removed tabs (profiles or other)", () => {
        expect(openSettings("profiles")).toBe("general")
        expect(get(settingsOpen)).toBe(true)
        expect(get(settingsTab)).toBe("general")

        expect(openSettings("other")).toBe("general")
        expect(get(settingsTab)).toBe("general")
    })

    it("selects valid tabs and normalizes invalid ones", () => {
        expect(selectSettingsTab("styles")).toBe("styles")
        expect(get(settingsTab)).toBe("styles")

        expect(selectSettingsTab("profiles")).toBe("general")
        expect(get(settingsTab)).toBe("general")

        expect(selectSettingsTab("other")).toBe("general")
        expect(get(settingsTab)).toBe("general")
    })

    it("closes the modal while leaving the user on their current workspace view", () => {
        activePage.set("stage")
        openSettings("connection")
        expect(get(settingsOpen)).toBe(true)

        closeSettings()
        expect(get(settingsOpen)).toBe(false)
        expect(get(activePage)).toBe("stage")
    })

    it("recovers cleanly to show if activePage was ever left as settings", () => {
        activePage.set("settings")
        openSettings("files")
        expect(get(activePage)).toBe("show")
        expect(get(settingsOpen)).toBe(true)

        activePage.set("settings")
        closeSettings()
        expect(get(settingsOpen)).toBe(false)
        expect(get(activePage)).toBe("show")
    })
})

describe("Profile removal legacy compatibility", () => {
    it("never restricts access even when legacy profiles and activeProfile exist in stores", () => {
        profiles.set({
            restricted: {
                name: "Restricted",
                color: "#ff0000",
                image: "",
                access: {
                    shows: { global: "read" },
                    settings: { general: "none", display_settings: "none" },
                    groups: { global: "none" }
                }
            }
        } as any)
        activeProfile.set("restricted")

        expect(getAccess("shows")).toEqual({})
        expect(getAccess("settings")).toEqual({})
        expect(getAccess("groups")).toEqual({})
        expect(isGroupHidden("any_group")).toBe(false)

        activeProfile.set("")
        profiles.set({})
    })
})
