<script lang="ts">
    import { displayMessage, dictionary } from "../../stores"
    import { translateText } from "../../utils/language"
    import Timers from "../drawer/timers/Timers.svelte"
    import Icon from "../helpers/Icon.svelte"
    import Clock from "../system/Clock.svelte"
    import MaterialButton from "../inputs/MaterialButton.svelte"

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

<div class="rightBarFooter border">
    <div class="row clocks">
        <div class="timer" data-title="Show timer">
            <Icon id="timer" size={1.1} white />
            <Timers />
        </div>
        <div class="clock" data-title="Current time">
            <Icon id="clock" size={1.1} white />
            <Clock style={false} />
        </div>
    </div>

    <div class="row message">
        <input class="edit" type="text" placeholder="Type message" bind:value={text} on:input={onInput} on:keydown={keydown} />
    </div>
    <div class="row buttons">
        <MaterialButton variant="outlined" icon="stage" title="Show the message on the stage screen" isActive={shown && message.stage} disabled={!text.trim()} on:click={() => show("stage")}>
            <span>Stage</span>
        </MaterialButton>
        <MaterialButton variant="outlined" icon="display" title="Show the message on the main output" isActive={shown && message.main} disabled={!text.trim()} on:click={() => show("main")}>
            <span>Main output</span>
        </MaterialButton>
        <MaterialButton variant="outlined" icon="clear" title={translateText("clear.all", $dictionary)} disabled={!shown} on:click={clear}>
            <span>Clear</span>
        </MaterialButton>
    </div>
</div>

<style>
    .rightBarFooter {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 6px;
        flex-shrink: 0;

        background-color: var(--primary-darkest);
    }

    .row {
        display: flex;
        align-items: center;
        gap: 4px;
    }

    .clocks {
        justify-content: space-between;
        font-size: 1.3em;
        font-variant-numeric: tabular-nums;
    }

    .timer,
    .clock {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
    }

    .timer :global(div[style*="padding: 10px"]) {
        padding: 0 !important;
        gap: 4px !important;
    }

    .message input {
        width: 100%;
        padding: 6px 8px;
        background-color: var(--primary-darker);
        color: var(--text);
        border: none;
        border-radius: 4px;
        font: inherit;
    }

    .buttons :global(button) {
        flex: 1;
        justify-content: center;
        padding: 4px 6px;
    }
</style>
