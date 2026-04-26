const COLOR_KEYS = ['bg1', 'bg2', 'bg3', 'txt1', 'txt2', 'txt3', 'txt4', 'txtErr']

const CSS_VARS = {
    bg1: '--bg-1',
    bg2: '--bg-2',
    bg3: '--bg-3',
    txt1: '--txt-1',
    txt2: '--txt-2',
    txt3: '--txt-3',
    txt4: '--txt-4',
    txtErr: '--txt-err',
}

function validColors(colors) {
    return (
        colors &&
        COLOR_KEYS.every((key) => typeof colors[key] === 'string' && colors[key].trim())
    )
}

function cacheNativeTheme(colors) {
    try {
        localStorage.setItem('nativeThemeColors', JSON.stringify(colors))
    } catch (error) {
        console.warn('failed to cache native theme:', error)
    }
}

export function buildNativeThemeCss(colors) {
    return `:root, :root[class][class] {
        ${COLOR_KEYS.map((key) => `${CSS_VARS[key]}: ${colors[key]};`).join('\n')}
    }`
}

export function applyNativeThemeColors(colors) {
    if (!validColors(colors)) return false

    let styleEl = document.getElementById('native-theme-vars')
    if (!styleEl) {
        styleEl = document.createElement('style')
        styleEl.id = 'native-theme-vars'
        document.head.appendChild(styleEl)
    }

    styleEl.textContent = buildNativeThemeCss(colors)
    cacheNativeTheme(colors)
    return true
}

export function subscribeToNativeTheme(onTheme) {
    try {
        const cached = JSON.parse(localStorage.getItem('nativeThemeColors') || 'null')
        if (validColors(cached)) onTheme(cached)
    } catch {
        // Ignore invalid old cache.
    }

    if (!globalThis.chrome?.runtime?.sendMessage) {
        return () => {}
    }

    const handleMessage = (message) => {
        if (message?.subsystem !== 'theme' || message?.action !== 'changed') return
        const colors = message.payload?.colors
        if (validColors(colors)) onTheme(colors)
    }

    chrome.runtime.onMessage.addListener(handleMessage)
    chrome.runtime.sendMessage({ subsystem: 'theme', action: 'get' }, (response) => {
        if (chrome.runtime.lastError) return
        if (validColors(response?.colors)) onTheme(response.colors)
    })

    return () => chrome.runtime.onMessage.removeListener(handleMessage)
}
