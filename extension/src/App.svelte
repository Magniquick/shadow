<script>
    import { onMount, onDestroy } from 'svelte'
    import '@fontsource-variable/geist-mono'
    import { settings } from './lib/stores/settings-store.svelte.js'
    import { defaultTheme, defaultCustomColors } from './lib/config/themes.js'
    import {
        applyNativeThemeColors,
        subscribeToNativeTheme,
    } from './lib/native-theme.js'
    import Clock from './lib/components/Clock.svelte'
    import Links from './lib/components/Links.svelte'
    import Settings from './lib/components/Settings.svelte'
    import Stats from './lib/components/Stats.svelte'
    import Tasks from './lib/components/Tasks.svelte'
    import Weather from './lib/components/Weather.svelte'
    import { saveSettings } from './lib/stores/settings-store.svelte.js'
    import iconSvg from '/public/icon.svg?raw'

    let showSettings = $state(false)
    let activePage = $state(0)
    let wheelDelta = 0
    const wheelThreshold = 80
    const pageCount = 2

    // Check if Google Tasks is available (Chrome only)
    const googleTasksAvailable = false

    let needsConfiguration = $derived(
        (settings.locationMode === 'manual' &&
            (settings.latitude === null || settings.longitude === null)) ||
            (settings.taskBackend === 'todoist' && !settings.todoistApiToken) ||
            (settings.taskBackend === 'google-tasks' &&
                googleTasksAvailable &&
                !settings.googleTasksSignedIn)
    )

    function closeSettings() {
        showSettings = false
    }

    function isTypingTarget(target) {
        return (
            target?.tagName === 'INPUT' ||
            target?.tagName === 'TEXTAREA' ||
            target?.isContentEditable
        )
    }

    function setActivePage(page) {
        activePage = Math.max(0, Math.min(pageCount - 1, page))
    }

    function handlePageWheel(event) {
        if (showSettings || pageCount <= 1) return
        if (isTypingTarget(event.target)) return

        const horizontalDelta =
            Math.abs(event.deltaX) >= Math.abs(event.deltaY)
                ? event.deltaX
                : event.shiftKey
                  ? event.deltaY
                  : 0

        if (!horizontalDelta) return

        event.preventDefault()
        wheelDelta += horizontalDelta

        if (Math.abs(wheelDelta) < wheelThreshold) return

        setActivePage(activePage + Math.sign(wheelDelta))
        wheelDelta = 0
    }

    function handleGlobalKeydown(event) {
        if (showSettings) return
        if (event.ctrlKey || event.altKey || event.metaKey) return

        const target = event.target
        const isTypingField = isTypingTarget(target)

        if (isTypingField) return

        if (event.key === 'ArrowRight' || event.key === 'PageDown') {
            event.preventDefault()
            setActivePage(activePage + 1)
            return
        }

        if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
            event.preventDefault()
            setActivePage(activePage - 1)
            return
        }

        if (!settings.linkHotkeys) return

        const link = settings.links.find((l) => l.hotkey === event.key)
        if (link && link.url) {
            event.preventDefault()
            event.stopPropagation()

            if (settings.linkTarget === '_blank') {
                window.open(link.url, '_blank', 'noopener,noreferrer')
            } else {
                window.location.assign(link.url)
            }
        }
    }

    function applyTheme(themeName) {
        document.documentElement.className =
            'theme-' + (themeName || defaultTheme)
    }

    function updateFavicon() {
        const style = getComputedStyle(document.documentElement)
        const bg = style.getPropertyValue('--bg-1').trim() || '#141414'
        const fg = style.getPropertyValue('--txt-2').trim() || '#aeaeae'
        const svg = iconSvg.replace('#141414', bg).replace('#aeaeae', fg)
        const link = document.querySelector('link[rel="icon"]')
        if (link) link.href = 'data:image/svg+xml,' + encodeURIComponent(svg)
    }

    function applyCustomThemeColors(colors) {
        let styleEl = document.getElementById('custom-theme-vars')
        if (!styleEl) {
            styleEl = document.createElement('style')
            styleEl.id = 'custom-theme-vars'
            document.head.appendChild(styleEl)
        }
        const c = colors || defaultCustomColors
        styleEl.textContent = `:root.theme-custom {
            --bg-1: ${c.bg1}; --bg-2: ${c.bg2}; --bg-3: ${c.bg3};
            --txt-1: ${c.txt1}; --txt-2: ${c.txt2}; --txt-3: ${c.txt3};
            --txt-4: ${c.txt4}; --txt-err: ${c.txtErr};
        }`
    }

    onMount(() =>
        subscribeToNativeTheme((colors) => {
            applyNativeThemeColors(colors)
            updateFavicon()
        })
    )

    onMount(() => {
        window.addEventListener('wheel', handlePageWheel, { passive: false })
    })

    onDestroy(() => {
        window.removeEventListener('wheel', handlePageWheel)
    })

    $effect(() => {
        const fontName = settings.font?.trim() || 'Geist Mono Variable'
        document.documentElement.style.setProperty(
            '--font-family',
            `'${fontName}', monospace`
        )
    })

    $effect(() => {
        const w = Number(settings.fontWeight) || 400
        document.documentElement.style.setProperty('--font-weight', String(w))
        document.documentElement.style.setProperty(
            '--font-weight-light',
            String(Math.max(100, w - 100))
        )
    })

    $effect(() => {
        applyTheme(settings.currentTheme)
        updateFavicon()
    })

    $effect(() => {
        applyCustomThemeColors(settings.customThemeColors)
        updateFavicon()
    })

    $effect(() => {
        document.title = settings.tabTitle || '~'
    })

    $effect(() => {
        let styleEl = document.getElementById('custom-css')
        if (!styleEl) {
            styleEl = document.createElement('style')
            styleEl.id = 'custom-css'
            document.head.appendChild(styleEl)
        }
        styleEl.textContent = settings.customCSS || ''
    })

    $effect(() => {
        saveSettings(settings)
    })

    $effect(() => {
        if (activePage >= pageCount) {
            activePage = pageCount - 1
        }
    })
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<main>
    <div class="page-frame">
        <div
            class="pages"
            style:transform={`translateX(-${activePage * 100}%)`}
        >
            <section class="page" aria-hidden={activePage !== 0}>
                <div class="container">
                    {#if settings.showClock || settings.showStats}
                        <div class="top">
                            {#if settings.showClock}
                                <Clock />
                            {/if}
                            {#if settings.showStats}
                                <Stats
                                    class={!settings.showClock ? 'expand' : ''}
                                />
                            {/if}
                        </div>
                    {/if}
                    {#if settings.showWeather || settings.showTasks}
                        <div class="widgets">
                            {#if settings.showWeather}
                                <Weather
                                    class={!settings.showTasks ? 'expand' : ''}
                                />
                            {/if}
                            {#if settings.showTasks}
                                <Tasks />
                            {/if}
                        </div>
                    {/if}
                    {#if settings.showLinks}
                        <Links />
                    {/if}
                </div>
            </section>

            <section class="page empty-page" aria-hidden={activePage !== 1}>
            </section>
        </div>
    </div>

    {#if pageCount > 1}
        <div class="page-tabs" aria-label="pages">
            {#each Array(pageCount) as _, page}
                <button
                    class:active={activePage === page}
                    onclick={() => setActivePage(page)}
                    aria-label={`show page ${page + 1}`}
                    aria-current={activePage === page ? 'page' : undefined}
                ></button>
            {/each}
        </div>
    {/if}

    <button
        class="settings-btn"
        class:needs-config={needsConfiguration}
        onclick={() => (showSettings = true)}
        aria-label="Open settings"
    >
        settings
    </button>

    <Settings {showSettings} {closeSettings} />
</main>

<style>
    main {
        display: grid;
        min-height: 100vh;
        place-items: center;
        padding: 2rem 1rem 4rem;
        overflow: hidden;
    }
    .page-frame {
        width: 100%;
        overflow-x: clip;
        overflow-y: visible;
    }
    .pages {
        display: flex;
        width: 100%;
        transition: transform 240ms ease;
    }
    .page {
        width: 100%;
        min-width: 100%;
        display: flex;
        justify-content: center;
        align-items: center;
    }
    .container {
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
    }
    .top,
    .widgets {
        display: flex;
        gap: 1.5rem;
    }
    .empty-page {
        min-height: 1px;
    }
    .page-tabs {
        position: fixed;
        left: 50%;
        bottom: 1.5rem;
        display: flex;
        gap: 0.75rem;
        transform: translateX(-50%);
        z-index: 50;
    }
    .page-tabs button {
        width: 2.75rem;
        height: 0.25rem;
        background: var(--bg-3);
    }
    .page-tabs button.active {
        background: var(--txt-3);
    }
    @media (prefers-reduced-motion: reduce) {
        .pages {
            transition: none;
        }
    }
    .settings-btn {
        position: fixed;
        top: 0;
        right: 0;
        padding: 1rem 1.5rem;
        opacity: 0;
        z-index: 100;
        color: var(--txt-3);
    }
    .settings-btn:hover {
        opacity: 1;
    }
    .settings-btn.needs-config {
        opacity: 1;
        animation: pulse 1s ease-in-out infinite;
    }
    .settings-btn.needs-config:hover {
        opacity: 1;
        animation: none;
    }
</style>
