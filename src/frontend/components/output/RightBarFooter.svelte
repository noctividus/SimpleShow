<script lang="ts">
    import { uid } from "uid"
    import { onDestroy } from "svelte"
    import { activePopup, activeTimers, displayMessage, timers } from "../../stores"
    import { getAccess } from "../../utils/profile"
    import Icon from "../helpers/Icon.svelte"
    import Timer from "../slide/views/Timer.svelte"
    import Clock from "../system/Clock.svelte"
    import { playPauseGlobal, resetTimer } from "../drawer/timers/timers"

    // ---------- show timer ----------
    // same timer Timers.svelte shows (the first one), using the same actions
    $: entry = Object.entries($timers)[0]
    $: timerId = entry?.[0] || ""
    $: timer = entry?.[1] as any
    $: activeTimer = $activeTimers.find((a) => a.id === timerId)
    $: timerActive = !!activeTimer
    $: timerPlaying = !!activeTimer && !activeTimer.paused
    $: canPlayPause = !!timer && timer.type === "counter"
    let today = new Date()
    const interval = setInterval(() => (today = new Date()), 1000)
    onDestroy(() => clearInterval(interval))
    const readOnly = getAccess("timers").global === "read"

    function toggleTimer() {
        if (readOnly || !timerId || !canPlayPause) return
        playPauseGlobal(timerId, timer)
    }

    function resetShowTimer() {
        if (readOnly || !timerId || !timerActive) return
        resetTimer(timerId)
    }

    function editTimer() {
        if (readOnly) return
        if (!timerId) {
            // no timer yet: create a default 5 minute countdown, then open the editor
            const id = uid()
            timers.update((a) => (Object.keys(a).length ? a : { ...a, [id]: { name: "Show timer", type: "counter", start: 300, end: 0 } }))
        }
        activePopup.set("timer")
    }

    // ---------- live message ----------
    let text = ""

    $: message = $displayMessage
    $: shown = !!message.text && (message.stage || message.main)

    // keep a message that is already showing in sync with what is typed
    function onInput() {
        if (!shown) return
        if (text.trim()) displayMessage.update((a) => ({ ...a, text }))
        else displayMessage.update((a) => ({ ...a, stage: false, main: false }))
    }

    function show(target: "stage" | "main") {
        if (!text.trim()) return
        displayMessage.update((a) => ({ ...a, text, [target]: !(a[target] && a.text === text) }))
    }

    function clear() {
        displayMessage.update((a) => ({ ...a, stage: false, main: false }))
    }

    function keydown(e: KeyboardEvent) {
        if (e.key === "Enter") show("main")
        else if (e.key === "Escape") {
            clear()
            ;(e.target as HTMLElement)?.blur()
        }
        e.stopPropagation()
    }
</script>

<div class="rightBarFooter">
    <!-- CURRENT TIME -->
    <div class="card clockCard" data-title="Current time">
        <div class="cardHeader">
            <Icon id="clock" size={1.2} />
            <span class="cardLabel">Current Time</span>
        </div>
        <div class="clockReadout">
            <Clock style={false} seconds />
        </div>
    </div>

    <!-- SHOW TIMER -->
    <div class="card timerCard" data-title="Show timer">
        <div class="cardHeader">
            <Icon id="timer" size={1.2} />
            <span class="cardLabel">Show Timer</span>
            {#if timer}
                <span class="status" class:running={timerPlaying} class:paused={timerActive && !timerPlaying}>
                    <span class="dot" />
                    {timerPlaying ? "RUNNING" : timerActive ? "PAUSED" : "STOPPED"}
                </span>
            {/if}
        </div>

        {#if timer}
            {#if timer.name}
                <div class="timerName" title={timer.name}>{timer.name}</div>
            {/if}
            <div class="timerReadout" class:idle={!timerActive}>
                <Timer id={timerId} {today} />
            </div>
            <div class="buttons three">
                <button class="fbtn" class:active={timerPlaying} disabled={readOnly || !canPlayPause} title={timerPlaying ? "Pause the show timer" : "Start the show timer"} on:click={toggleTimer}>
                    <Icon id={timerPlaying ? "pause" : "play"} white size={1.4} />
                    <span>{timerPlaying ? "Pause" : "Start"}</span>
                </button>
                <button class="fbtn" disabled={readOnly || !timerActive} title="Reset the show timer" on:click={resetShowTimer}>
                    <Icon id="reset" white size={1.4} />
                    <span>Reset</span>
                </button>
                <button class="fbtn" disabled={readOnly} title="Edit the show timer" on:click={editTimer}>
                    <Icon id="edit" white size={1.4} />
                    <span>Edit</span>
                </button>
            </div>
        {:else}
            <div class="timerReadout empty">--:--</div>
            <div class="buttons one">
                <button class="fbtn" disabled={readOnly} title="Create a show timer" on:click={editTimer}>
                    <Icon id="add" white size={1.4} />
                    <span>New Timer</span>
                </button>
            </div>
        {/if}
    </div>

    <!-- LIVE MESSAGE -->
    <div class="card messageCard">
        <div class="cardHeader">
            <Icon id="message" size={1.2} />
            <span class="cardLabel">Live Message</span>
        </div>
        <input class="messageInput" type="text" placeholder="Type message" bind:value={text} on:input={onInput} on:keydown={keydown} aria-label="Live message" />
        <div class="buttons three">
            <button class="fbtn" class:active={shown && message.stage} aria-pressed={shown && message.stage} disabled={!text.trim()} title="Show the message on the stage screen" on:click={() => show("stage")}>
                <Icon id="stage" white size={1.4} />
                <span>Stage</span>
            </button>
            <button class="fbtn" class:active={shown && message.main} aria-pressed={shown && message.main} disabled={!text.trim()} title="Show the message on the main output (Enter)" on:click={() => show("main")}>
                <Icon id="display" white size={1.4} />
                <span>Main Output</span>
            </button>
            <button class="fbtn" disabled={!shown} title="Clear the message (Escape)" on:click={clear}>
                <Icon id="clear" white size={1.4} />
                <span>Clear</span>
            </button>
        </div>
    </div>
</div>

<style>
    .rightBarFooter {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 8px 6px;
        flex-shrink: 0;

        background-color: var(--primary-darkest);
        border-top: 1px solid var(--primary);
    }

    .card {
        display: flex;
        flex-direction: column;
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px 12px;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary);
        border-radius: 10px;
        color: var(--text);
        text-align: left;
    }

    .cardHeader {
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: 24px;
    }
    .cardLabel {
        flex: 1;
        min-width: 0;
        font-size: 0.78em;
        font-weight: 600;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        opacity: 0.7;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    /* current time */

    .clockReadout {
        display: flex;
        justify-content: center;
        align-items: baseline;
        margin-top: 4px;
        font-size: 2.7em;
        font-weight: 700;
        line-height: 1.15;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
    }
    .clockReadout :global(.align) {
        height: auto;
        font-variant-numeric: tabular-nums;
    }

    /* show timer */

    .status {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
        padding: 3px 10px;
        border-radius: 999px;
        border: 1px solid var(--primary);
        background-color: var(--primary-darkest);
        font-size: 0.7em;
        font-weight: 700;
        letter-spacing: 0.08em;
        opacity: 0.8;
    }
    .status .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: var(--text);
        opacity: 0.5;
    }
    .status.running {
        opacity: 1;
        color: #4cd964;
        border-color: rgba(76, 217, 100, 0.45);
        background-color: rgba(76, 217, 100, 0.12);
    }
    .status.running .dot {
        background-color: #4cd964;
        opacity: 1;
    }
    .status.paused {
        opacity: 1;
        color: #ffb340;
        border-color: rgba(255, 179, 64, 0.45);
        background-color: rgba(255, 179, 64, 0.12);
    }
    .status.paused .dot {
        background-color: #ffb340;
        opacity: 1;
    }

    .timerName {
        margin-top: 4px;
        text-align: center;
        font-size: 0.8em;
        opacity: 0.6;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .timerReadout {
        display: flex;
        justify-content: center;
        align-items: center;
        margin: 4px 0 10px;
        font-size: 3.3em;
        font-weight: 700;
        line-height: 1.1;
        color: var(--secondary);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
    }
    .timerReadout :global(.align) {
        height: auto;
        font-variant-numeric: tabular-nums;
    }
    .timerReadout.idle {
        opacity: 0.75;
    }
    .timerReadout.empty {
        opacity: 0.35;
    }

    /* live message */

    .messageInput {
        display: block;
        width: 100%;
        box-sizing: border-box;
        min-height: 68px;
        margin: 8px 0 10px;
        padding: 10px 12px;
        background-color: var(--primary-darkest);
        color: var(--text);
        border: 1px solid var(--primary);
        border-radius: 8px;
        font: inherit;
        font-size: 1.15em;
        line-height: 1.35;
        outline: none;
    }
    .messageInput::placeholder {
        opacity: 0.45;
    }
    .messageInput:focus {
        border-color: var(--secondary);
    }

    /* buttons */

    .buttons {
        display: grid;
        gap: 6px;
    }
    .buttons.three {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .buttons.one {
        grid-template-columns: minmax(0, 1fr);
    }
    .fbtn {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 46px;
        min-width: 0;
        padding: 6px 4px;
        border-radius: 8px;
        border: 1px solid var(--primary);
        background-color: var(--primary);
        color: var(--text);
        font: inherit;
        font-size: 0.95em;
        cursor: pointer;
    }
    .fbtn span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .fbtn :global(svg) {
        flex-shrink: 0;
    }
    .fbtn:hover:not(:disabled) {
        background-color: var(--primary-darkest);
        border-color: var(--secondary);
    }
    .fbtn:focus-visible {
        outline: 2px solid var(--secondary);
        outline-offset: 1px;
    }
    .fbtn:disabled {
        opacity: 0.5;
        cursor: default;
    }
    .fbtn.active {
        background-color: var(--secondary);
        border-color: var(--secondary);
        color: #ffffff;
        font-weight: 600;
    }
</style>
