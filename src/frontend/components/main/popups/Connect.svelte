<script lang="ts">
    import qrcode from "qrcode-generator"
    import { onMount } from "svelte"
    import { Main } from "../../../../types/IPC/Main"
    import type { ApiKeyEntry } from "../../../../types/Socket"
    import { AudioAnalyser } from "../../../audio/audioAnalyser"
    import { sendMain } from "../../../IPC/main"
    import { activePopup, maxConnections, os, outputs, popupData, ports, serverData, special } from "../../../stores"
    import { clone, keysToID, sortByName } from "../../helpers/array"
    import Icon from "../../helpers/Icon.svelte"
    import T from "../../helpers/T.svelte"
    import Link from "../../inputs/Link.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialDropdown from "../../inputs/MaterialDropdown.svelte"
    import MaterialNumberInput from "../../inputs/MaterialNumberInput.svelte"
    import MaterialTextInput from "../../inputs/MaterialTextInput.svelte"
    import MaterialToggleSwitch from "../../inputs/MaterialToggleSwitch.svelte"
    import { startRemoteController, stopRemoteController } from "../../../utils/remoteController"
    import Tip from "../Tip.svelte"

    let id: keyof typeof defaultPorts = "stage"
    let ip = "localhost"

    let remoteController = $popupData.remoteController
    let controllerId = $special.remoteControllerId
    if (!controllerId) setRemoteId()
    function setRemoteId() {
        if (controllerId) stopRemoteController(controllerId)

        // a string of 6 random characters
        let id = Math.random().toString(36).substring(2, 8)
        controllerId = id
        special.update((a) => ({ ...a, remoteControllerId: id }))

        startRemoteController(id)
    }

    $: useHostname = $special.connectionHostname

    onMount(() => {
        id = $popupData.id
        ip = $popupData.ip
        popupData.set({})
    })

    const defaultPorts = {
        remote: 5510,
        stage: 5511,
        controller: 5512,
        output_stream: 5513,

        companion: 5505
        // rest: 5506
    }

    $: port = $ports[id] || defaultPorts[id]
    $: hostname = `${$os.name.toLowerCase()}${$os.platform === "win32" ? ".local" : ""}`
    $: url = remoteController ? `https://freeshow.net/control?id=${controllerId}` : `http://${useHostname ? hostname : ip}:${port}`
    $: if (url) generateQR(url)

    function mouseup(e: any) {
        if (e.target.closest("a")) activePopup.set(null)
    }

    let qrImg = ""
    function generateQR(text) {
        if (remoteController ? !controllerId : (!useHostname && ip === "localhost") || id === "companion") return

        var qr = qrcode(0, "L")
        qr.addData(text)
        qr.make()
        qrImg = qr.createImgTag(8, 8)
    }

    let options = false

    const RESERVED_PORTS = { nowPlaying: [5502], WebSocket: [5505], REST: [5506], companion: [5505, 5506], remote: [5510], stage: [5511], controller: [5512], output_stream: [5513] }
    $: isReserved = !RESERVED_PORTS[id]?.includes(port) && Object.values(RESERVED_PORTS).flat().includes(port)

    function updatePort(e: any) {
        port = e.detail
        ports.update((a) => {
            a[id] = port
            return a
        })

        if (id === "companion") restartCompanion()
    }

    function restartCompanion() {
        if (!$serverData?.companion?.enabled) return
        sendMain(Main.WEBSOCKET_START, { port: $ports.companion || 5505, password: $serverData?.companion?.password, apiKeys: $serverData?.companion?.apiKeys || [] })
    }

    // API Keys
    let newKeyLabel = ""
    let revealedKeyIds: { [keyId: string]: boolean } = {}
    let copiedKeyId = ""
    let copyTimer: ReturnType<typeof setTimeout> | null = null

    $: apiKeys = ($serverData?.companion?.apiKeys || []) as ApiKeyEntry[]

    function generateRandomHex(byteCount: number): string {
        const bytes = new Uint8Array(byteCount)
        window.crypto.getRandomValues(bytes)
        return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
    }

    function createApiKey() {
        const label = newKeyLabel.trim() || "API Key"
        const entry: ApiKeyEntry = {
            id: generateRandomHex(8),
            label,
            key: "ss_" + generateRandomHex(24),
            createdAt: Date.now()
        }

        serverData.update((a) => {
            if (!a.companion) a.companion = {}
            a.companion.apiKeys = [...(a.companion.apiKeys || []), entry]
            return a
        })

        sendMain(Main.SERVER_DATA, $serverData)
        newKeyLabel = ""
        revealedKeyIds = { ...revealedKeyIds, [entry.id]: true }
    }

    function deleteApiKey(keyId: string) {
        serverData.update((a) => {
            if (!a.companion) a.companion = {}
            a.companion.apiKeys = (a.companion.apiKeys || []).filter((k) => k.id !== keyId)
            return a
        })

        sendMain(Main.SERVER_DATA, $serverData)
        if (revealedKeyIds[keyId]) {
            const next = { ...revealedKeyIds }
            delete next[keyId]
            revealedKeyIds = next
        }
    }

    function toggleRevealKey(keyId: string) {
        revealedKeyIds = { ...revealedKeyIds, [keyId]: !revealedKeyIds[keyId] }
    }

    function maskKey(key: string): string {
        if (!key || key.length <= 12) return "••••••••"
        return `${key.slice(0, 7)}••••••••${key.slice(-4)}`
    }

    async function copyApiKey(entry: ApiKeyEntry) {
        try {
            await navigator.clipboard.writeText(entry.key)
            copiedKeyId = entry.id
            if (copyTimer) clearTimeout(copyTimer)
            copyTimer = setTimeout(() => {
                copiedKeyId = ""
            }, 1500)
        } catch {}
    }

    // output
    $: outputsList = getList(clone($outputs))
    function getList(outputs) {
        let list = keysToID(outputs).filter((a) => a.enabled === true)
        return sortByName(list)
    }

    function toggleAudio(e: any) {
        let value = e.detail
        updateData(value, "sendAudio")
        if (value) AudioAnalyser.recorderActivate()
    }

    function updateData(e: any, key: string) {
        let value = e.detail ?? e

        serverData.update((a) => {
            if (!a[id]) a[id] = {}
            a[id][key] = value

            return a
        })

        sendMain(Main.SERVER_DATA, $serverData)

        if (id === "companion" && key === "password") restartCompanion()
    }

    function updateSpecial(key: string, value: any) {
        special.update((a) => {
            a[key] = value
            return a
        })
    }

    // $: enableOutputSelector = ($serverData?.output_stream?.outputId && $outputs[$serverData.output_stream.outputId]) || getActiveOutputs($outputs, false, true).length > 1
</script>

{#if remoteController}
    <MaterialButton class="popup-options" icon="reset" iconSize={1.1} title="actions.reset" on:click={() => setRemoteId()} white />
{:else}
    <MaterialButton class="popup-options {options ? 'active' : ''}" icon="options" iconSize={1.3} title={options ? "actions.close" : "create_show.more_options"} on:click={() => (options = !options)} white />

    <MaterialButton class="popup-reset" icon="help" iconSize={1.1} title="titlebar.help" on:click={() => sendMain(Main.URL, "https://github.com/noctividus/SimpleShow/blob/main/docs/stage-display.md")} white />
{/if}

{#if options}
    <div class="reserved" class:isReserved>
        <MaterialNumberInput label="settings.port" value={port} defaultValue={RESERVED_PORTS[id]?.[0]} min={1025} max={65535} on:change={(e) => updatePort(e)} />
    </div>

    {#if id === "remote"}
        <MaterialTextInput label="remote.password" value={$serverData?.remote?.password || ""} on:change={(e) => updateData(e.detail || "", "password")} />
    {:else if id === "output_stream"}
        <!-- {#if enableOutputSelector} -->
        <MaterialDropdown label="midi.output" options={outputsList} value={$serverData?.output_stream?.outputId || ""} on:change={(e) => updateData(e.detail, "outputId")} allowEmpty />
        <!-- {/if} -->

        <!-- WIP disable for now until it's working again -->
        {#if $serverData?.output_stream?.sendAudio}
            <MaterialToggleSwitch label="preview.audio" checked={$serverData?.output_stream?.sendAudio} defaultValue={false} on:change={toggleAudio} />
        {/if}
    {/if}

    {#if id !== "companion"}
        <hr />

        <MaterialNumberInput label="settings.max_connections" value={$maxConnections} max={100} on:change={(e) => maxConnections.set(e.detail)} />
        <MaterialToggleSwitch label="settings.use_hostname" checked={$special.connectionHostname} defaultValue={false} on:change={(e) => updateSpecial("connectionHostname", e.detail)} />
    {/if}
{:else}
    <div on:mouseup={mouseup}>
        {#if id === "companion"}
            <div class="api-panel">
                <div class="api-endpoints">
                    <span><b>REST:</b> http://{useHostname ? hostname : ip}:{port + 1}/</span>
                    <span><b>WebSocket / OSC:</b> {useHostname ? hostname : ip}:{port}</span>
                </div>

                {#if $serverData?.companion?.enabled !== true}
                    <p class="api-notice">API is currently turned off. Turn on the API toggle in Connections to accept requests.</p>
                {/if}

                <div class="api-section-header">
                    <Icon id="key" size={1} />
                    <span>API Keys</span>
                </div>

                <div class="api-create-row">
                    <input
                        class="api-label-input"
                        type="text"
                        placeholder="Service label (e.g. n8n, Stream Deck)"
                        bind:value={newKeyLabel}
                        on:keydown={(e) => {
                            if (e.key === "Enter") createApiKey()
                        }}
                    />
                    <MaterialButton variant="contained" icon="add" on:click={createApiKey} style="white-space: nowrap;">
                        New API Key
                    </MaterialButton>
                </div>

                {#if apiKeys.length === 0}
                    <p class="api-notice warning">API access requires at least one API key. Requests are rejected until you create a key.</p>
                {:else}
                    <div class="api-key-list">
                        {#each apiKeys as entry (entry.id)}
                            <div class="api-key-row">
                                <div class="api-key-info">
                                    <span class="api-key-label">{entry.label}</span>
                                    <code class="api-key-value">{revealedKeyIds[entry.id] ? entry.key : maskKey(entry.key)}</code>
                                </div>
                                <div class="api-key-actions">
                                    <MaterialButton
                                        icon={revealedKeyIds[entry.id] ? "hide" : "eye"}
                                        iconSize={1}
                                        title={revealedKeyIds[entry.id] ? "Hide key" : "Show key"}
                                        on:click={() => toggleRevealKey(entry.id)}
                                    />
                                    <MaterialButton
                                        icon={copiedKeyId === entry.id ? "check" : "copy"}
                                        iconSize={1}
                                        title={copiedKeyId === entry.id ? "Copied" : "Copy key"}
                                        on:click={() => copyApiKey(entry)}
                                    />
                                    <MaterialButton
                                        icon="delete"
                                        iconSize={1}
                                        title="Revoke key"
                                        on:click={() => deleteApiKey(entry.id)}
                                        redHover
                                    />
                                </div>
                            </div>
                        {/each}
                    </div>
                {/if}

                <p class="api-hint">Send key via <code>Authorization: Bearer &lt;key&gt;</code> or <code>X-API-Key: &lt;key&gt;</code>.</p>

                <div class="api-links">
                    <Link url="https://github.com/noctividus/SimpleShow/blob/main/docs/api.md">
                        API Docs
                        <Icon id="launch" white />
                    </Link>
                </div>
            </div>
        {:else}
            <p><T id="settings.connect" />:</p>
            <Link {url}>
                {url}
                <Icon id="launch" white />
            </Link>

            <br />

            {#if ip === "localhost"}
                <p style="text-align: start;">
                    <T id="error.ip" />
                    <!-- <br />Should look similar to this: 192.168.1.100 -->
                </p>
            {:else if qrImg}
                <p style="margin-bottom: 5px;"><T id="settings.connect_qr" />:</p>
                {@html qrImg}
            {/if}
        {/if}

        {#if id === "remote" && $serverData?.remote?.password}
            <p style="padding-top: 10px;font-size: 0.9em;"><T id="remote.password" />: <b>{$serverData.remote.password}</b></p>
        {:else if remoteController}
            <Tip value="With this you don't need to connect to the same router." top={15} />
        {/if}
    </div>
{/if}

<style>
    div {
        text-align: center;
    }

    div :global(a) {
        display: flex;
        align-items: center;
        justify-content: center;
    }

    hr {
        border: none;
        height: 2px;
        margin: 20px 0;
        background-color: var(--primary-lighter);
    }

    div :global(img) {
        border-radius: 4px;
    }

    .reserved.isReserved :global(input) {
        color: #ff3232;
    }

    .api-panel {
        text-align: left;
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-width: 440px;
    }

    .api-endpoints {
        display: flex;
        flex-direction: column;
        gap: 3px;
        padding: 8px 10px;
        border-radius: 6px;
        background-color: var(--primary-darker);
        font-size: 0.85em;
        opacity: 0.9;
        text-align: left;
    }

    .api-section-header {
        display: flex;
        align-items: center;
        gap: 8px;
        font-weight: 600;
        font-size: 0.95em;
        margin-top: 4px;
        text-align: left;
    }

    .api-create-row {
        display: flex;
        gap: 8px;
        align-items: stretch;
    }

    .api-label-input {
        flex: 1;
        min-width: 0;
        padding: 8px 10px;
        border-radius: 4px;
        border: 1px solid var(--primary-lighter);
        background-color: var(--primary-darker);
        color: var(--text);
        font-size: 0.9em;
        outline: none;
    }

    .api-label-input:focus {
        border-color: var(--secondary);
    }

    .api-key-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 240px;
        overflow-y: auto;
    }

    .api-key-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 8px 10px;
        border-radius: 6px;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
        text-align: left;
    }

    .api-key-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        flex: 1;
        text-align: left;
    }

    .api-key-label {
        font-weight: 600;
        font-size: 0.9em;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .api-key-value {
        font-family: monospace;
        font-size: 0.8em;
        opacity: 0.8;
        word-break: break-all;
        user-select: all;
    }

    .api-key-actions {
        display: flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
    }

    .api-notice {
        margin: 0;
        padding: 8px 10px;
        border-radius: 6px;
        font-size: 0.85em;
        background-color: var(--primary-darker);
        opacity: 0.9;
    }

    .api-notice.warning {
        border: 1px solid var(--secondary);
    }

    .api-hint {
        margin: 0;
        font-size: 0.8em;
        opacity: 0.7;
    }

    .api-hint code {
        font-family: monospace;
        background-color: var(--primary-darker);
        padding: 1px 4px;
        border-radius: 3px;
    }

    .api-links {
        display: flex;
        justify-content: center;
        margin-top: 4px;
    }
</style>
