// Settings compatibility for data shared with FreeShow. Never modify show content.
export function withoutScriptureSettings<T>(value: T): T {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value
    const data: any = { ...value }
    for (const key of ["scriptures", "scriptureSettings", "scripturesCache"]) delete data[key]
    if (data.drawerTabsData && typeof data.drawerTabsData === "object") {
        data.drawerTabsData = { ...data.drawerTabsData }
        delete data.drawerTabsData.scripture
    }
    for (const key of ["activeDrawerTab", "activeTab", "view"]) {
        if (data[key] === "scripture") data[key] = "shows"
    }
    if (data.styles && typeof data.styles === "object") {
        data.styles = Object.fromEntries(Object.entries(data.styles).map(([id, value]) => {
            const style: any = { ...(value as object) }
            for (const key of ["templateScripture", "templateScripture_2", "templateScripture_3", "templateScripture_4"]) delete style[key]
            return [id, style]
        }))
    }
    return data
}
