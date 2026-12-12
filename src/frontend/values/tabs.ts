import type { SettingsTabs } from "../../types/Tabs"

export const settingsTabs: SettingsTabs[] = ["general", "display_settings", "styles", "audio", "connection", "files", "profiles", "theme", "ai", "other"]

export const drawerTabs = {
    shows: { name: "tabs.shows", icon: "shows", title: "tabs.shows_info" },
    media: { name: "tabs.media", icon: "media", title: "" },
    audio: { name: "tabs.audio", icon: "audio", title: "" },
    templates: { name: "tabs.templates", icon: "templates", title: "" },

    calendar: { name: "tabs.calendar", icon: "calendar", title: "" },

    functions: { name: "tabs.functions", icon: "functions", title: "" }
}
