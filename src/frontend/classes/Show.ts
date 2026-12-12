import { uid } from "uid"
import type { Show } from "../../types/Show"
import { translateText } from "../utils/language"

export class ShowObj implements Show {
    name: string
    origin?: string
    private?: boolean
    reference?: any
    category: any
    settings: any
    timestamps: any
    quickAccess?: any
    metadata?: {
        // override: boolean
        // display: string
        tags?: string[]
    }
    meta: any
    slides: any
    layouts: any
    media: any

    constructor(isPrivate = false, category: null | string = null, layoutId: string = uid(), created: number = new Date().getTime()) {

        this.name = ""
        this.private = isPrivate
        this.category = category
        this.settings = { activeLayout: layoutId, template: null }
        this.timestamps = {
            created,
            modified: null,
            used: null
        }
        this.quickAccess = {}
        this.meta = {}
        this.slides = {}
        this.layouts = { [layoutId]: { name: translateText("example.default"), notes: "", slides: [] } }
        this.media = {}
    }
}
