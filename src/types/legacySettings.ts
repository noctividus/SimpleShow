// Settings compatibility for data shared with FreeShow. Never modify show content.
export function withoutScriptureSettings<T>(value: T): T {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value
    const data: any = { ...value }
    const retiredProviders = ["planningcenter", "pco", "churchApps", "b1", "amazingLife", "amazinglife", "onStage", "onstage"]
    for (const key of ["scriptures", "scriptureSettings", "scripturesCache", "USAGE", "usageLog", "logSongUsage", "storedChordsData", "lockedOverlays", "overlayCategories", "templates", "templateCategories", "deletedTemplates", "templateApplied"]) delete data[key]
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
            if (style.metadata && typeof style.metadata === "object") {
                style.metadata = { ...style.metadata }
                for (const key of ["template", "templateFirst", "templateAll"]) delete style.metadata[key]
            }
            delete style.metadataTemplate
            delete style.messageTemplate
            return [id, style]
        }))
    }
    if (data.activeEdit?.type === "template") data.activeEdit = { type: "show", slide: 0, items: [] }
    if (data.deletedDefaults && typeof data.deletedDefaults === "object") {
        data.deletedDefaults = { ...data.deletedDefaults }
        delete data.deletedDefaults.templates
    }
    if (["lyrics", "groups", "grouped", "list"].includes(data.slidesOptions?.mode)) data.slidesOptions = { ...data.slidesOptions, mode: "grid" }
    if (data.editMode === "chords") data.editMode = "default"
    if (["choose_chord", "select_overlay", "select_template", "template_info", "template_style_overrides"].includes(data.activePopup)) data.activePopup = ""
    if (data.special && typeof data.special === "object") {
        data.special = { ...data.special }
        delete data.special.logSongUsage
    }
    // retired drawing and built-in AI settings are ignored
    delete data.drawSettings
    delete data.ai
    if (data.activePage === "draw" || data.activePage === "settings") data.activePage = "show"
    if (["ai", "profiles", "other"].includes(data.settingsTab)) data.settingsTab = "general"
    if (["ai_chat", "ai_model_manager"].includes(data.activePopup)) data.activePopup = ""
    return data
}
