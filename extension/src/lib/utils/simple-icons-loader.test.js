import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('virtual:simple-icons.css', () => ({}))

describe('loadSimpleIconsCss', () => {
    beforeEach(() => {
        vi.resetModules()
        vi.unstubAllGlobals()
    })

    test('loads the icon stylesheet lazily and reuses the same request', async () => {
        const { loadSimpleIconsCss } = await import('./simple-icons-loader.js')

        const first = loadSimpleIconsCss()
        const second = loadSimpleIconsCss()

        expect(first).toBe(second)
        await expect(first).resolves.toEqual({})
    })

    test('can defer the icon stylesheet until idle time', async () => {
        const idleCallback = vi.fn()
        vi.stubGlobal('window', {
            requestIdleCallback: idleCallback,
        })
        const { loadSimpleIconsCssWhenIdle } = await import(
            './simple-icons-loader.js'
        )

        expect(loadSimpleIconsCssWhenIdle()).toBeNull()
        expect(idleCallback).toHaveBeenCalledOnce()

        const callback = idleCallback.mock.calls[0][0]
        callback()
    })
})
