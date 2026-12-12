<script lang="ts">
    import { onDestroy } from "svelte"
    import { activePopup, activeTimers, timers } from "../../../stores"
    import { getAccess } from "../../../utils/profile"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import Timer from "../../slide/views/Timer.svelte"
    import { playPauseGlobal, resetTimer } from "./timers"

    export let searchValue = ""
    export let onlyPlaying = false
    $: entry = Object.entries($timers)[0]
    $: id = entry?.[0] || ""
    $: timer = entry?.[1]
    $: active = $activeTimers.find((a) => a.id === id)
    $: playing = active && !active.paused
    let today = new Date()
    const interval = setInterval(() => (today = new Date()), 1000)
    onDestroy(() => clearInterval(interval))
    const readOnly = getAccess("timers").global === "read"
</script>

{#if timer && (!onlyPlaying || active) && (!searchValue || timer.name.toLowerCase().includes(searchValue.toLowerCase()))}
    <div style="display: flex;align-items: center;gap: 10px;padding: 10px;">
        <Timer {id} {today} />
        <MaterialButton disabled={readOnly || timer.type !== "counter"} icon={playing ? "pause" : "play"} title={playing ? "media.pause" : "media.play"} on:click={() => playPauseGlobal(id, timer)} />
        <MaterialButton disabled={readOnly || !active} icon="stop" title="media.stop" on:click={() => resetTimer(id)} />
        {#if !onlyPlaying}
            <MaterialButton disabled={readOnly} icon="edit" title="actions.edit" on:click={() => activePopup.set("timer")} />
        {/if}
    </div>
{/if}
