<script lang="ts">
    import { onMount } from "svelte"
    import { Main } from "../../../../types/IPC/Main"
    import { requestMain, sendMain } from "../../../IPC/main"
    import { activePopup, alertMessage, dictionary, fullColors, groups, labelsDisabled, language, special, timeFormat } from "../../../stores"
    import { getLanguageList, setLanguage, translateText } from "../../../utils/language"
    import { sortByName } from "../../helpers/array"
    import T from "../../helpers/T.svelte"
    import Title from "../../input/Title.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialDropdown from "../../inputs/MaterialDropdown.svelte"
    import MaterialPopupButton from "../../inputs/MaterialPopupButton.svelte"
    import MaterialToggleSwitch from "../../inputs/MaterialToggleSwitch.svelte"

    onMount(() => {
        requestMain(Main.GET_STORE_VALUE, { file: "config", key: "disableHardwareAcceleration" }, (value) => {
            disableHardwareAcceleration = !!value
        })
        requestMain(Main.GET_STORE_VALUE, { file: "config", key: "graphicsDevice" }, (value) => {
            graphicsDevice = value || ""
        })
        // Only shown when platform supports multi-GPU selection (e.g. Linux DRM nodes, macOS power preference)
        requestMain(Main.GET_GRAPHICS_DEVICES, undefined, (devices) => {
            graphicsDeviceOptions = [
                { value: "", label: translateText("settings.auto") },
                ...(devices || []).map((d) => ({
                    value: d.value,
                    label: d.label || translateText(d.value === "high-performance" ? "settings.gpu_high_performance" : "settings.gpu_low_power")
                }))
            ]
            graphicsDeviceSupported = (devices || []).length > 0
        })
    })

    function updateSpecial(value: any, key: string, allowEmpty = false) {
        special.update((a) => {
            if (!allowEmpty && !value) delete a[key]
            else a[key] = value

            return a
        })
    }

    // hardware acceleration
    let disableHardwareAcceleration = false
    function toggleHardwareAcceleration(e: any) {
        disableHardwareAcceleration = e.detail
        sendMain(Main.SET_STORE_VALUE, { file: "config", key: "disableHardwareAcceleration", value: disableHardwareAcceleration })

        alertMessage.set("settings.restart_for_change")
        activePopup.set("alert")
    }

    // graphics device (multi-GPU; applied at next launch — see electron utils/gpu.ts)
    let graphicsDevice = ""
    let graphicsDeviceOptions: { value: string; label: string }[] = []
    let graphicsDeviceSupported = false
    function changeGraphicsDevice(e: any) {
        graphicsDevice = e.detail || ""
        sendMain(Main.SET_STORE_VALUE, { file: "config", key: "graphicsDevice", value: graphicsDevice || null })

        alertMessage.set("settings.restart_for_change")
        activePopup.set("alert")
    }

    /////

    // WIP set calendar starting day
    // WIP change date format (DD.MM.YYYY, YYYY-MM-DD)

    $: groupsString = updateGroups($groups, $dictionary)
    function updateGroups(groups: any, _updater: any) {
        const groupsList: { label: string; color: string }[] = []
        Object.entries(groups).forEach(([_id, a]: [string, any]) => {
            groupsList.push({ label: a.default ? translateText(`groups.${a.name}`) || a.name : a.name, color: a.color })
        })

        const strings: string[] = []
        sortByName(groupsList, "label").forEach((a) => {
            if (a.label) strings.push(`<span style="color: ${a.color};">${a.label}</span>`)
        })

        return strings.join(`<span style="opacity: 0.4;"> | </span>`)
    }
</script>

<MaterialDropdown label="settings.language" value={$language} options={getLanguageList()} on:change={(e) => setLanguage(e.detail)} flags />
<MaterialToggleSwitch label="settings.use24hClock" checked={$timeFormat === "24"} on:change={(e) => timeFormat.set(e.detail ? "24" : "12")} />
<MaterialToggleSwitch label="settings.disable_labels" checked={$labelsDisabled} defaultValue={false} on:change={(e) => labelsDisabled.set(e.detail)} />
<MaterialToggleSwitch label="settings.full_colors" checked={$fullColors} defaultValue={false} on:change={(e) => fullColors.set(e.detail)} />

<!-- SLIDES -->

<Title label="tools.slide" icon="slide" />

<MaterialPopupButton label={translateText("popup.manage_groups", $dictionary)} name={groupsString} value={groupsString ? "." : ""} popupId="manage_groups" icon="groups" />

<!-- shortcuts: -->
<MaterialToggleSwitch label="settings.next_item_on_last_slide" checked={$special.nextItemOnLastSlide !== false} defaultValue={true} on:change={(e) => updateSpecial(e.detail, "nextItemOnLastSlide", true)} />
<MaterialToggleSwitch label="settings.slide_number_keys" checked={$special.numberKeys} defaultValue={false} on:change={(e) => updateSpecial(e.detail, "numberKeys")} />
<MaterialToggleSwitch label="settings.auto_shortcut_first_letter" checked={$special.autoLetterShortcut} defaultValue={false} on:change={(e) => updateSpecial(e.detail, "autoLetterShortcut")} />

<!-- SYSTEM & UPDATES (merged from Other) -->

<Title label="settings.other" icon="settings" />

<MaterialButton variant="outlined" style="width: 100%;margin-bottom: 12px;" icon="loop" on:click={() => activePopup.set("update_manager")}>
    <T id="about.check_updates" />
</MaterialButton>

<MaterialToggleSwitch label="settings.popup_before_close" checked={$special.showClosePopup || false} defaultValue={false} on:change={(e) => updateSpecial(e.detail, "showClosePopup")} />

<p class="telemetry-note">Telemetry and automatic crash reporting are disabled in SimpleShow.</p>

<MaterialToggleSwitch label="settings.disable_hardware_acceleration" checked={disableHardwareAcceleration} defaultValue={false} on:change={toggleHardwareAcceleration} />

{#if graphicsDeviceSupported}
    <MaterialDropdown label="settings.graphics_device" value={graphicsDevice} defaultValue="" options={graphicsDeviceOptions} on:change={changeGraphicsDevice} />
{/if}

<div class="reset-section">
    <MaterialButton icon="reset" style="width: 100%;padding: 12px;" on:click={() => activePopup.set("reset_all")} white red>
        {translateText("settings.reset_all")}
    </MaterialButton>
</div>

<style>
    .telemetry-note {
        opacity: 0.75;
        font-size: 0.9em;
        margin: 8px 0;
    }

    .reset-section {
        margin-top: 20px;
        padding-top: 14px;
        border-top: 1px solid var(--primary-lighter);
    }
</style>
