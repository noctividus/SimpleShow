// Settings compatibility for data shared with FreeShow. Never modify show content.
export function withoutScriptureSettings<T>(value: T): T {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value
    const data: any = { ...value }
    const retiredProviders = ["planningcenter", "pco", "churchApps", "b1", "amazingLife", "amazinglife", "onStage", "onstage"]
    for (const key of ["scriptures", "scriptureSettings", "scripturesCache", "USAGE", "usageLog", "logSongUsage", "storedChordsData", "lockedOverlays", "overlayCategories", "templates", "templateCategories"]) delete data[key]
    if (data.drawerTabsData && typeof data.drawerTabsData === "object") {
        data.drawerTabsData = { ...data.drawerTabsData }
        delete data.drawerTabsData.scripture
        delete data.drawerTabsData.overlays
        delete data.drawerTabsData.templates
        const mediaTab = data.drawerTabsData.media
        if (mediaTab && retiredProviders.includes(mediaTab.activeSubTab)) {
            data.drawerTabsData.media = { ...mediaTab, activeSubTab: "all" }
        }
    }
    for (const key of ["activeDrawerTab", "activeTab", "view"]) {
        if (["scripture", "lyrics", "overlays", "templates", ...retiredProviders].includes(data[key])) data[key] = "shows"
    }
    if (data.styles && typeof data.styles === "object") {
        data.styles = Object.fromEntries(Object.entries(data.styles).map(([id, value]) => {
            const style: any = { ...(value as object) }
            for (const key of ["template", "templateScripture", "templateScripture_2", "templateScripture_3", "templateScripture_4"]) delete style[key]
            return [id, style]
        }))
    }
    if (["lyrics", "groups", "grouped"].includes(data.slidesOptions?.mode)) data.slidesOptions = { ...data.slidesOptions, mode: "grid" }
    if (data.editMode === "chords") data.editMode = "default"
    if (["choose_chord", "select_overlay", "select_template", "template_info", "template_style_overrides"].includes(data.activePopup)) data.activePopup = ""
    if (data.special && typeof data.special === "object") {
        data.special = { ...data.special }
        delete data.special.logSongUsage
    }
    if (data.ai && typeof data.ai === "object") {
        data.ai = { ...data.ai }
        for (const key of ["scripture", "lyrics"]) delete data.ai[key]
    }
    return data
}
