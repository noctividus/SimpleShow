<script lang="ts">
    import { media, outLocked, playingAudio, playingVideos } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import { getTargetVolume, MAX_MEDIA_VOLUME, setTargetVolume, type VolumeTarget } from "../../helpers/playbackVolume"

    export let target: VolumeTarget | null = null
    export let big = false

    // re-read the stored volume whenever media settings or playing videos change
    let percent = 100
    $: updatePercent(target, $media, $playingVideos, $playingAudio)
    function updatePercent(_target: VolumeTarget | null, _media: any, _videos: any, _audio: any) {
        percent = Math.round(getTargetVolume(target) * 100)
    }

    function onInput(e: Event) {
        const value = Number((e.currentTarget as HTMLInputElement).value)
        percent = value
        setTargetVolume(target, value / 100)
    }
    function onChange(e: Event) {
        const value = Number((e.currentTarget as HTMLInputElement).value)
        percent = value
        setTargetVolume(target, value / 100)
    }
</script>

{#if target}
    <input
        class="volumeSlider"
        class:big
        type="range"
        min="0"
        max={MAX_MEDIA_VOLUME * 100}
        step="1"
        value={percent}
        disabled={$outLocked}
        title="{translateText('media.volume')}: {percent}%"
        aria-label={translateText("media.volume")}
        on:input={onInput}
        on:change={onChange}
        on:wheel={(e) => {
            if ($outLocked) return
            e.preventDefault()
            const next = Math.max(0, Math.min(MAX_MEDIA_VOLUME * 100, percent + (e.deltaY < 0 ? 5 : -5)))
            percent = next
            setTargetVolume(target, next / 100)
        }}
    />
{/if}

<style>
    .volumeSlider {
        -webkit-appearance: none;
        appearance: none;
        width: 64px;
        min-width: 40px;
        height: 6px;
        margin: 0 6px;
        background: var(--primary-darkest);
        border-radius: 6px;
        outline: none;
        cursor: pointer;
        flex-shrink: 1;
    }
    .volumeSlider.big {
        width: 110px;
    }
    .volumeSlider:disabled {
        opacity: 0.5;
        cursor: default;
    }
    .volumeSlider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 12px;
        height: 12px;
        background: var(--secondary);
        border-radius: 50%;
        cursor: pointer;
    }
</style>
