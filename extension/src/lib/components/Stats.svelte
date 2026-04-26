<script>
    import { onMount, onDestroy } from 'svelte'
    import { settings } from '../stores/settings-store.svelte.js'

    let { class: className = '' } = $props()

    let loadTime = $state(0)
    let latency = $state(null)
    let viewportWidth = $state(0)
    let viewportHeight = $state(0)
    let heapUsage = $state('')
    let pixelRatio = $state('')

    let perfObserver = null

    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return ''

        const units = ['b', 'kb', 'mb', 'gb']
        let value = bytes
        let unitIndex = 0

        while (value >= 1024 && unitIndex < units.length - 1) {
            value /= 1024
            unitIndex += 1
        }

        return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`
    }

    function updateRuntimeStats() {
        heapUsage = formatBytes(performance.memory?.usedJSHeapSize)
        pixelRatio = `${window.devicePixelRatio.toFixed(2)}x`
    }

    function handleVisibilityChange() {
        if (document.visibilityState === 'visible') {
            updateRuntimeStats()
            measurePing()
        }
    }

    async function measurePing() {
        if (!settings.pingUrl) {
            latency = null
            return
        }

        const start = performance.now()

        try {
            await fetch(settings.pingUrl, {
                method: 'GET',
                mode: 'no-cors',
                cache: 'no-cache',
            })
            latency = Math.round(performance.now() - start)
        } catch (error) {
            latency = null
        }
    }

    function updateViewportSize() {
        viewportWidth = window.innerWidth
        viewportHeight = window.innerHeight
    }

    onMount(() => {
        measurePing()
        updateViewportSize()
        updateRuntimeStats()

        perfObserver = new PerformanceObserver((list) => {
            const entries = list.getEntries()
            if (entries.length > 0) {
                const entry = entries[0].toJSON()
                loadTime = Math.round(entry.duration)
            }
        })
        perfObserver.observe({ type: 'navigation', buffered: true })

        document.addEventListener('visibilitychange', handleVisibilityChange)
        window.addEventListener('resize', updateViewportSize)
    })

    onDestroy(() => {
        if (perfObserver) {
            perfObserver.disconnect()
        }
        window.removeEventListener('resize', updateViewportSize)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
    })
</script>

<div class="panel-wrapper {className}">
    <button class="panel-label" onclick={measurePing}>stats</button>
    <div class="panel">
        <div>load <span class="bright">{loadTime} ms</span></div>
        <div>
            ping <span class="bright"
                >{settings.pingUrl ? (latency || '?') + ' ms' : '-'}</span
            >
        </div>
        <div>
            heap <span class="bright">{heapUsage || pixelRatio || '-'}</span>
        </div>
        <div>
            <span class="bright">{viewportWidth}</span> x
            <span class="bright">{viewportHeight}</span>
        </div>
    </div>
</div>

<style>
    .panel-wrapper.expand {
        flex-grow: 1;
    }
</style>
