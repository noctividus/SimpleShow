import { get, writable, type Writable } from "svelte/store"
import type { Timer } from "../../types/Show"

export function singleTimerStore(): Writable<Record<string, Timer>> {
    const fallback: Timer = { name: "Timer", type: "counter", start: 300, end: 0 }
    const store = writable<Record<string, Timer>>({ timer: { ...fallback } })
    function set(value: Record<string, Timer>) {
        const entry = Object.entries(value || {}).find(([, timer]) => timer && typeof timer === "object")
        store.set(entry ? { [entry[0]]: entry[1] } : { timer: { ...fallback } })
    }
    return { subscribe: store.subscribe, set, update: (fn) => set(fn(get(store))) }
}

export function singleActiveTimerStore(): Writable<any[]> {
    const store = writable<any[]>([])
    const set = (value: any[]) => store.set(Array.isArray(value) ? value.slice(0, 1) : [])
    return { subscribe: store.subscribe, set, update: (fn) => set(fn(get(store))) }
}
