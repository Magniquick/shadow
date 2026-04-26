import { describe, expect, test } from 'vitest'
import { buildNativeThemeCss } from './native-theme.js'

const colors = {
    bg1: '#111111',
    bg2: '#222222',
    bg3: '#333333',
    txt1: '#eeeeee',
    txt2: '#cccccc',
    txt3: '#888888',
    txt4: '#666666',
    txtErr: '#ff0000',
}

describe('buildNativeThemeCss', () => {
    test('uses a selector specific enough to override selected re-start themes', () => {
        const css = buildNativeThemeCss(colors)

        expect(css).toContain(':root[class][class]')
        expect(css).toContain('--bg-1: #111111;')
        expect(css).toContain('--txt-err: #ff0000;')
    })
})
