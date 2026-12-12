<script lang="ts">
    import { activeEdit, activeShow, showsCache } from "../../../stores"
    import { clone } from "../../helpers/array"
    import { history } from "../../helpers/history"
    import { getLayoutRef } from "../../helpers/show"
    import { addFilterString } from "../scripts/textStyle"
    import type { EditInput } from "../values/boxes"
    import { slideFilterSections } from "../values/filters"
    import EditValues from "./EditValues.svelte"

    let currentSlideFilterSections = clone(slideFilterSections)
    $: if (currentSlideNumber) currentSlideFilterSections = clone(slideFilterSections)

    $: if (!filterData?.["backdrop-filter"]) {
        delete currentSlideFilterSections.backdrop_filters
    }

    // get slide filters
    $: currentId = $activeShow?.id || ""
    $: currentSlideNumber = $activeEdit.slide || 0
    $: ref = $showsCache[currentId] ? getLayoutRef(currentId) : {}

    $: currentSlideData = ref?.[currentSlideNumber]?.data || null

    $: filterData = currentSlideData || {}

    export function valueChanged(input: EditInput) {
        if (!currentSlideData) return
        let value = input.values.value
        value = addFilterString(currentSlideData[input.id] || "", [input.key, value])

        let indexes = [currentSlideNumber]
        let override = [currentId, currentSlideNumber, input.id, input.key].join("_")
        history({ id: "SHOW_LAYOUT", newData: { key: input.id, data: value, indexes }, location: { page: "edit", override } })
    }
</script>

<EditValues sections={currentSlideFilterSections} item={filterData} on:change={(e) => valueChanged(e.detail)} />
