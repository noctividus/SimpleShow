<script lang="ts">
    import { onMount } from "svelte"
    import { UPDATES_ENABLED } from "../../../../types/BuildConfig"
    import type { UpdateCheckResult } from "../../../../types/Updates"
    import { alertUpdates, special, version } from "../../../stores"
    import { getUpdateData, showUpdatePrompt } from "../../../utils/checkForUpdates"
    import Loader from "../Loader.svelte"
    import T from "../../helpers/T.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialToggleSwitch from "../../inputs/MaterialToggleSwitch.svelte"
    import InputRow from "../../input/InputRow.svelte"

    let loading = true
    let result: UpdateCheckResult = { status: "none", currentVersion: "" }

    function updateSpecial(value: any, key: string) {
        special.update((a) => {
            if (!value) delete a[key]
            else a[key] = value

            return a
        })
    }

    async function checkUpdates() {
        loading = true
        try {
            const currentVersion = $version
            const includeBeta = currentVersion.includes("-beta") || !!$special.betaVersionAlert
            result = await getUpdateData(currentVersion, includeBeta, true)
        } catch (error) {
            console.warn(error)
            result = { status: "error", currentVersion: $version, message: "Could not check for updates right now." }
        }
        loading = false
    }

    // Opens the same confirmation prompt; the download starts only when the user confirms there.
    function updateNow() {
        if (result.status !== "available") return
        showUpdatePrompt(result)
    }

    onMount(checkUpdates)

    $: isBeta = $version.includes("-beta")
    $: hasUpdate = result.status === "available"
</script>

{#if UPDATES_ENABLED}
    <div class="settings">
        <InputRow arrow={$alertUpdates}>
            <MaterialToggleSwitch style="flex: 1;" label="settings.alert_updates" checked={$alertUpdates} defaultValue={true} on:change={(e) => alertUpdates.set(e.detail)} />
            <div slot="menu">
                <MaterialToggleSwitch label="settings.alert_updates_beta" disabled={isBeta} checked={isBeta ? $alertUpdates : $special.betaVersionAlert} defaultValue={false} on:change={(e) => updateSpecial(e.detail, "betaVersionAlert")} />
            </div>
        </InputRow>
    </div>

    {#if loading}
        <div class="loading">
            <Loader />
        </div>
    {:else if hasUpdate}
        <div class="versions">
            <span class="value">v{$version}</span>
            <span class="label" style="color: var(--secondary);font-weight: bold;">→</span>
            <span class="value">v{result.latestVersion}</span>
        </div>

        <MaterialButton variant="contained" style="margin-top: 10px;" icon="download" on:click={updateNow}>Update now</MaterialButton>

        {#if result.notes}
            <div class="changelog">
                <h3><T id="about.changes" /></h3>
                <div class="changelog-content">{result.notes}</div>
            </div>
        {/if}
    {:else if result.status === "none"}
        <div class="versions">
            <span class="label" style="color: var(--secondary);font-weight: bold;">✓</span>
            <span class="value">v{$version}</span>
            <span class="label">SimpleShow is up to date.</span>
        </div>
    {:else if result.status === "dev"}
        <p class="note">Update checks run in the installed SimpleShow app, not in development mode.</p>
    {:else}
        <div class="changelog">
            <p>Could not check for updates right now.{result.message ? " " + result.message : ""}</p>
            <MaterialButton style="margin-top: 10px;" icon="loop" on:click={checkUpdates}>Try again</MaterialButton>
        </div>
    {/if}

    <p class="note">Updates are downloaded and installed only after you confirm.</p>
{:else}
    <p>Update checks are disabled in SimpleShow.</p>
{/if}

<style>
    .settings {
        display: flex;
        flex-direction: column;
        margin-bottom: 10px;
    }

    .versions {
        display: flex;
        justify-content: center;
        gap: 5px;
        margin-top: 5px;
    }

    .value {
        color: var(--text);
        font-weight: 600;
    }

    .loading {
        margin-top: 15px;
        display: flex;
        justify-content: center;
    }

    .changelog {
        margin-top: 15px;
        padding: 16px;
        background-color: var(--primary-darker);
        border-radius: 8px;
        max-height: 300px;
        overflow-y: auto;
    }

    h3 {
        color: var(--text);
        text-decoration: underline solid var(--secondary);
        margin-bottom: 8px;
    }

    .changelog-content {
        line-height: 1.4;
        white-space: pre-wrap;
    }

    .note {
        margin-top: 14px;
        font-size: 0.85em;
        opacity: 0.8;
        text-align: center;
    }
</style>
