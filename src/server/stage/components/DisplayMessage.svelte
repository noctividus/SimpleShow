<script lang="ts">
    import { displayMessage } from "../util/stores"
</script>

{#if $displayMessage.stage && $displayMessage.text}
    <div class="displayMessage">
        <p>{$displayMessage.text}</p>
    </div>
{/if}

<style>
    .displayMessage {
        position: fixed;
        inset: 0;
        z-index: 50;

        display: flex;
        align-items: center;
        justify-content: center;
        padding: 5%;

        background-color: rgba(0, 0, 0, 0.85);
        pointer-events: none;
    }

    p {
        margin: 0;
        max-width: 100%;
        color: #ffffff;
        font-size: 8vmin;
        font-weight: bold;
        line-height: 1.2;
        text-align: center;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
    }
</style>
