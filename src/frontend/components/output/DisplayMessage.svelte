<script lang="ts">
    // SimpleShow: typed message shown over the main output or the stage screen
    export let text = ""
</script>

<div class="displayMessage">
    <p>{text}</p>
</div>

<style>
    .displayMessage {
        position: absolute;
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
