import type { ICommonTagsResult } from "music-metadata"
import type { ContentProviderId } from "../../electron/contentProviders/base/types"
import type { RtmpStatus, StreamStats } from "../Output"
import type { TrimmedShows } from "../Show"
import type { UpdateStatus } from "../Updates"

export enum ToMain {
    ALERT = "ALERT",
    TOAST = "TOAST",
    MENU = "MENU",
    API = "API",
    SPELL_CHECK = "SPELL_CHECK",
    BACKUP = "BACKUP",
    RECENTLY_ADDED_FILES = "RECENTLY_ADDED_FILES",
    PRESENTATION_STATE = "PRESENTATION_STATE",
    CAPTURE_CANVAS = "CAPTURE_CANVAS",
    IMAGES_TO_SHOW = "IMAGES_TO_SHOW",
    MEDIA_DOWNLOAD_PROGRESS = "MEDIA_DOWNLOAD_PROGRESS",
    PDF_IMPORT_PROGRESS = "PDF_IMPORT_PROGRESS",
    IMPORT_PROGRESS = "IMPORT_PROGRESS",
    YOUTUBE_DOWNLOAD_PROGRESS = "YOUTUBE_DOWNLOAD_PROGRESS",
    RTMP_STATUS = "RTMP_STATUS",
    STREAM_STATS = "STREAM_STATS",
    ICECAST_STATUS = "ICECAST_STATUS",
    GPU_HEALTH = "GPU_HEALTH",
    // Unified provider callbacks
    PROVIDER_CONNECT = "PROVIDER_CONNECT",
    WEBSOCKET = "WEBSOCKET",
    AUDIO_METADATA = "AUDIO_METADATA",
    GET_DYNAMIC_VALUES = "GET_DYNAMIC_VALUES",
    // Main
    IMPORT2 = "IMPORT2",
    SHOW2 = "SHOW2",
    SAVE2 = "SAVE2",
    REFRESH_SHOWS2 = "REFRESH_SHOWS2",
    RESTORE2 = "RESTORE2",
    API_TRIGGER2 = "API_TRIGGER2",
    OPEN_FOLDER2 = "OPEN_FOLDER2",
    OPEN_FILE2 = "OPEN_FILE2",
    RECEIVE_MIDI2 = "RECEIVE_MIDI2",
    HID_DATA = "HID_DATA",
    UPDATE_STATUS = "UPDATE_STATUS"
}
export interface ToMainSendPayloads {
    [ToMain.ALERT]: string
    [ToMain.TOAST]: string
    [ToMain.MENU]: string
    [ToMain.API]: { action: string; data?: any }
    [ToMain.SPELL_CHECK]: { misspelled: string; suggestions: string[] }
    [ToMain.BACKUP]: { finished: boolean; path: string }
    [ToMain.RECENTLY_ADDED_FILES]: { paths: string[] }
    [ToMain.PRESENTATION_STATE]: { id: string; stat: any; info: any }
    [ToMain.CAPTURE_CANVAS]: { input: string; output: string; size: any; extension: string; config: any; id: string }
    [ToMain.IMAGES_TO_SHOW]: { images: string[]; name: string; targetShowId?: string; insertIndex?: number; asMediaSlides?: boolean; jobId?: string }
    [ToMain.MEDIA_DOWNLOAD_PROGRESS]: { url: string; progress: number; total: number; status: "downloading" | "complete" | "error"; name?: string }
    [ToMain.PDF_IMPORT_PROGRESS]: { filePath: string; name: string; progress: number; total: number; status: "importing" | "complete" | "error"; message?: string }
    [ToMain.IMPORT_PROGRESS]: { jobId: string; status: "start" | "update" | "done" | "error" | "canceled"; detail?: string; current?: number; total?: number; indeterminate?: boolean }
    [ToMain.YOUTUBE_DOWNLOAD_PROGRESS]: { downloadId: string; percent: number | null; status: string; indeterminate: boolean; stage: string }
    [ToMain.RTMP_STATUS]: { outputId: string; destinations: RtmpStatus }
    [ToMain.STREAM_STATS]: { outputId: string; stats: StreamStats | null }
    [ToMain.ICECAST_STATUS]: { connected: boolean; connecting?: boolean; error?: string }
    [ToMain.GPU_HEALTH]: { issue: "compositing" | "video-decode"; platform: string; vendorName: string; vaDriverMissing: boolean; packages: string[]; permissionDenied?: boolean }
    // Unified provider callbacks
    [ToMain.PROVIDER_CONNECT]: { providerId: ContentProviderId; success: boolean; isFirstConnection?: boolean }
    [ToMain.WEBSOCKET]: "connected"
    [ToMain.AUDIO_METADATA]: { filePath: string; metadata: ICommonTagsResult }
    [ToMain.GET_DYNAMIC_VALUES]: string[]
    ///
    [ToMain.IMPORT2]: { channel: string; data: ({ content: Buffer | string | object; name?: string; extension?: string } | string)[]; options?: { stripFormatting?: boolean; targetShowId?: string; insertIndex?: number; jobId?: string } }
    [ToMain.SHOW2]: { error?: string; err?: NodeJS.ErrnoException; id: string }
    [ToMain.SAVE2]: { closeWhenFinished: boolean; customTriggers: any }
    [ToMain.REFRESH_SHOWS2]: TrimmedShows
    [ToMain.RESTORE2]: { starting?: boolean; finished?: boolean }
    [ToMain.API_TRIGGER2]: { action: string; returnId: string; data: any }
    [ToMain.OPEN_FOLDER2]: { channel: string; path: string }
    [ToMain.OPEN_FILE2]: { channel: string; id: string; files: string[]; content: { [key: string]: string } }
    [ToMain.RECEIVE_MIDI2]: { id: string; values: any; type: "noteon" | "noteoff" | "control" }
    [ToMain.HID_DATA]: { path?: string; data: number[] }
    [ToMain.UPDATE_STATUS]: UpdateStatus
}

export interface ToMainReturnPayloads {
    [ToMain.API]: Promise<any>
    [ToMain.GET_DYNAMIC_VALUES]: Promise<{ [key: string]: string }>
}

///////////

// export type ToMainSendValue<ID extends ToMain, V> = ID extends keyof ToMainSendPayloads ? (ToMainSendPayloads[ID] extends V ? V : never) : never
// export type ToMainSendValue<ID extends ToMain, V> = Extract<, V>
export type ToMainSendValue<ID extends ToMain> = ID extends keyof ToMainSendPayloads ? ToMainSendPayloads[ID] : never

export type ToMainReceiveData<ID extends ToMain> = ID extends keyof ToMainSendPayloads ? ToMainSendPayloads[ID] : undefined
export type ToMainReceiveValue<ID extends ToMain = ToMain> = {
    channel: ID
    data: ToMainReceiveData<ID>
}
