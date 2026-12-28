import { get } from "svelte/store"
import type { SettingsTabs } from "../../types/Tabs"
import { activePage, settingsOpen, settingsTab } from "../stores"
import { settingsTabs } from "../values/tabs"

export const DEFAULT_SETTINGS_TAB: SettingsTabs = "general"

export function getSettingsTabs(): SettingsTabs[] {
    return [...settingsTabs]
}

export function normalizeSettingsTab(tab: unknown): SettingsTabs {
    if (typeof tab === "string" && (settingsTabs as readonly string[]).includes(tab)) {
        return tab as SettingsTabs
    }
    return DEFAULT_SETTINGS_TAB
}

export function selectSettingsTab(tab: SettingsTabs | string): SettingsTabs {
    const normalized = normalizeSettingsTab(tab)
    settingsTab.set(normalized)
    return normalized
}

export function openSettings(tab?: SettingsTabs | string): SettingsTabs {
    const target = normalizeSettingsTab(tab !== undefined ? tab : get(settingsTab))
    settingsTab.set(target)
    settingsOpen.set(true)
    if (get(activePage) === "settings") activePage.set("show")
    return target
}

export function closeSettings(): void {
    settingsOpen.set(false)
    if (get(activePage) === "settings") activePage.set("show")
}
