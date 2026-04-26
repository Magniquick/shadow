let simpleIconsCssPromise = null
let simpleIconsIdleHandle = null

export function loadSimpleIconsCss() {
    if (!simpleIconsCssPromise) {
        simpleIconsCssPromise = import('virtual:simple-icons.css')
    }

    return simpleIconsCssPromise
}

export function loadSimpleIconsCssWhenIdle() {
    if (simpleIconsCssPromise) return simpleIconsCssPromise
    if (simpleIconsIdleHandle) return null

    if ('requestIdleCallback' in window) {
        simpleIconsIdleHandle = window.requestIdleCallback(
            () => {
                simpleIconsIdleHandle = null
                loadSimpleIconsCss()
            },
            { timeout: 3000 }
        )
        return null
    }

    simpleIconsIdleHandle = window.setTimeout(() => {
        simpleIconsIdleHandle = null
        loadSimpleIconsCss()
    }, 1500)

    return null
}
