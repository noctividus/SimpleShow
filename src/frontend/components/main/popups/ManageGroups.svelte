<script lang="ts">
    import { groupNumbers, groups, groupsMoreOptionsEnabled, special } from "../../../stores"
    import { newToast } from "../../../utils/common"
    import { translateText } from "../../../utils/language"
    import { isGroupHidden } from "../../../utils/profile"
    import T from "../../helpers/T.svelte"
    import { clone, sortByName } from "../../helpers/array"
    import { history } from "../../helpers/history"
    import InputRow from "../../input/InputRow.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialTextInput from "../../inputs/MaterialTextInput.svelte"
    import MaterialToggleSwitch from "../../inputs/MaterialToggleSwitch.svelte"

    $: g = sortByName(
        Object.entries($groups)
            .filter(([id]) => !isGroupHidden(id))
            .map(([id, a]) => ({ ...a, id, name: a.default ? translateText("groups." + a.name) || a.name : a.name }))
    )

    function changeGroup(e: any, id: string, key = "name") {
        // remove default tag if name is changed (used for translation)
        // WIP undo won't work here...
        if (key === "name" && $groups[id].default) {
            groups.update((a) => {
                delete a[id].default

                return a
            })
        }

        let value = e?.target?.value || e
        // if (key === "shortcut") value = e.detail.name
        // if (value === "—") value = ""

        history({ id: "UPDATE", newData: { key, data: value }, oldData: { id: id }, location: { page: "none", id: "global_group", override: "group_" + key } })

        // if name ends with space and a single digit, alert that numbers are auto assigned
        if (key === "name" && $groupNumbers && /\s\d$/.test(value)) {
            newToast("tips.group_numbers")
        }
    }

    const defaultGroups = {}

    function addGroup() {
        // if (!value.group.length) {
        //     newToast("toast.no_name")
        //     return
        // }

        let value = { group: "", groupColor: "#ffffff" }
        history({ id: "UPDATE", newData: { data: { name: value.group, color: value.groupColor } }, location: { page: "none", id: "global_group" } })
        // value.group = ""
    }

    function reset() {
        groups.set(clone(defaultGroups))
        groupNumbers.set(true)
    }

    $: showMore = $groupsMoreOptionsEnabled
</script>

<MaterialButton class="popup-options {showMore ? 'active' : ''}" icon="options" iconSize={1.3} title={showMore ? "actions.close" : "create_show.more_options"} on:click={() => groupsMoreOptionsEnabled.set(!showMore)} white />

{#if showMore}
    <MaterialButton class="popup-reset" icon="reset" iconSize={1.1} title="actions.reset" on:click={reset} white />
{/if}

<div style="min-width: calc(100vw - var(--navigation-width) * 2 - 51px);">
    {#if showMore}
        <MaterialToggleSwitch label="settings.auto_group_numbers" checked={$groupNumbers} defaultValue={true} on:change={(e) => groupNumbers.set(e.detail)} />
    {/if}

    {#if g.length}
        {#each g as group}
            <InputRow>
                <MaterialTextInput label="inputs.name" style="flex: 1;" value={group.name} on:change={(e) => changeGroup(e.detail, group.id)} />

                <MaterialButton
                    style="flex: 0;"
                    icon="delete"
                    title="actions.delete"
                    on:click={() => {
                        history({ id: "UPDATE", newData: { id: group.id }, location: { page: "none", id: "global_group" } })
                    }}
                    white
                />
            </InputRow>
        {/each}
    {:else}
        <div style="width: 100%;text-align: center;padding: 15px;opacity: 0.4;">
            <T id="empty.general" />
        </div>
    {/if}

    <MaterialButton variant="outlined" style="width: 100%;" icon="add" on:click={addGroup}>
        <T id="settings.add" />
    </MaterialButton>
</div>
