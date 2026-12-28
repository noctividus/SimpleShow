<script lang="ts">
    import { Main } from "../../../../types/IPC/Main"
    import { sendMain } from "../../../IPC/main"
    import { activePopup, popupData } from "../../../stores"
    import { registerPopupSubmit } from "../../../utils/popup"
    import { getFileName } from "../../helpers/media"
    import { beginImportProgress, createImportJobId } from "../../../utils/importProgress"
    import InputRow from "../../input/InputRow.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialCheckbox from "../../inputs/MaterialCheckbox.svelte"

    let stripFormatting = false

    $: paths = ($popupData?.paths || []) as string[]
    $: targetShowId = $popupData?.targetShowId as string | undefined
    $: insertIndex = $popupData?.insertIndex as number | undefined
    $: summary = paths.length === 1 ? getFileName(paths[0]) : `${paths.length} PowerPoint files`

    registerPopupSubmit(doImport)

    function doImport() {
        if (!paths.length) return
        const jobId = createImportJobId()
        const options = { stripFormatting, jobId, ...(targetShowId ? { targetShowId } : {}), ...(insertIndex !== undefined ? { insertIndex } : {}) }
        activePopup.set(null)
        popupData.set({})
        beginImportProgress({ jobId, detail: summary, indeterminate: true })
        sendMain(Main.IMPORT_FILES, { id: "powerpoint", paths, options })
    }

    function cancel() {
        activePopup.set(null)
        popupData.set({})
    }
</script>

<div class="container">
    {#if summary}
        <p class="file-name">{summary}</p>
    {/if}

    <MaterialCheckbox
        label="Strip Formatting"
        checked={stripFormatting}
        on:change={(e) => (stripFormatting = !!e.detail)}
    />
    <p class="hint">Pull all images, videos, and audio out onto individual slides in presentation order.</p>

    <InputRow style="display: flex;justify-content: flex-end;gap: 8px;margin-top: 16px;">
        <MaterialButton style="min-width: 110px;" on:click={cancel}>Cancel</MaterialButton>
        <MaterialButton variant="contained" style="min-width: 120px;" icon="import" on:click={doImport}>Import</MaterialButton>
    </InputRow>
</div>

<style>
    .container {
        min-width: 420px;
        max-width: 560px;
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .file-name {
        font-weight: bold;
        opacity: 0.9;
        margin-bottom: 4px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .hint {
        font-size: 0.85em;
        opacity: 0.7;
        margin: 0 0 4px 4px;
        white-space: normal;
        line-height: 1.35;
    }
</style>
