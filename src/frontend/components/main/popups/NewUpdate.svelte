<script lang="ts">
    import { Main } from "../../../../types/IPC/Main"
    import { sendMain } from "../../../IPC/main"
    import { activePopup, popupData } from "../../../stores"
    import { registerPopupSubmit } from "../../../utils/popup"
    import T from "../../helpers/T.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import InputRow from "../../input/InputRow.svelte"

    registerPopupSubmit(updateNow)

    $: phase = $popupData.phase || "available"
    $: percent = Math.max(0, Math.min(100, Math.round($popupData.percent || 0)))
    $: changelog = $popupData.changelog || ""
    $: busy = phase === "downloading" || phase === "downloaded"

    function updateNow() {
        if (busy) return
        popupData.update((data) => ({ ...data, phase: "downloading", percent: 0, error: "" }))
        sendMain(Main.UPDATE_DOWNLOAD)
    }

    function later() {
        if (busy) return
        activePopup.set(null)
        popupData.set({})
    }

    function openReleases() {
        sendMain(Main.URL, "https://github.com/noctividus/SimpleShow/releases")
    }
</script>

{#if phase === "available"}
    <p class="message">
        SimpleShow <b>v{$popupData.latestVersion}</b> is available{#if $popupData.currentVersion}&nbsp;(you have v{$popupData.currentVersion}){/if}. Download and install it now? SimpleShow will restart to finish the update.
    </p>

    <InputRow style="display: flex;justify-content: center;gap: 5px;">
        <MaterialButton style="min-width: 150px;" on:click={later}>Later</MaterialButton>
        <MaterialButton variant="contained" style="min-width: 150px;" icon="download" on:click={updateNow}>Update now</MaterialButton>
    </InputRow>
{:else if phase === "downloading"}
    <p class="message">Downloading SimpleShow v{$popupData.latestVersion}... {percent}%</p>
    <progress max="100" value={percent}></progress>
    <p class="hint">SimpleShow will install the update and restart when the download finishes.</p>
{:else if phase === "downloaded"}
    <p class="message">Update downloaded. Installing and restarting SimpleShow...</p>
    <progress max="100" value="100"></progress>
{:else if phase === "error"}
    <p class="message">The update could not be installed. {$popupData.error || ""}</p>

    <InputRow style="display: flex;justify-content: center;gap: 5px;">
        <MaterialButton style="min-width: 150px;" on:click={later}>Close</MaterialButton>
        <MaterialButton variant="contained" style="min-width: 150px;" icon="download" on:click={updateNow}>Try again</MaterialButton>
    </InputRow>
{/if}

{#if changelog}
    <div class="changelog">
        <h3 style="color: var(--text);text-decoration: underline solid var(--secondary);"><T id="about.changes" /></h3>
        <div class="changelog-content">{changelog}</div>
    </div>
{/if}

<p class="releases">
    <MaterialButton variant="outlined" on:click={openReleases}>View releases on GitHub</MaterialButton>
</p>

<style>
    .message {
        max-width: 650px;
        margin-bottom: 16px;
        white-space: initial;
    }

    .hint {
        margin-top: 8px;
        font-size: 0.85em;
        opacity: 0.8;
    }

    progress {
        width: 100%;
        height: 12px;
    }

    .changelog {
        margin-top: 20px;
        max-height: 300px;
        overflow-y: auto;

        padding: 20px;
        background-color: var(--primary-darker);
        border-radius: 8px;
    }

    .changelog-content {
        white-space: pre-wrap;
        line-height: 1.4;
    }

    .releases {
        margin-top: 14px;
        text-align: center;
    }
</style>
