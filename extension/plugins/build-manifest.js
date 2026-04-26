import fs from 'fs'
import path from 'path'

export function buildManifest() {
    let outDir = 'dist/firefox'

    return {
        name: 'manifest-plugin',
        configResolved(config) {
            outDir = config.build.outDir
        },
        generateBundle(options, bundle) {
            delete bundle['manifest.json']
        },
        closeBundle() {
            const manifest = JSON.parse(
                fs.readFileSync('./public/manifest.json', 'utf-8')
            )

            if (outDir.includes('firefox')) {
                throw new Error('This merged local build currently targets Chromium only.')
            } else {
                delete manifest.chrome_settings_overrides
                delete manifest.browser_specific_settings
                delete manifest.oauth2
            }

            if (!fs.existsSync(outDir)) {
                fs.mkdirSync(outDir, { recursive: true })
            }

            fs.writeFileSync(
                path.join(outDir, 'manifest.json'),
                JSON.stringify(manifest, null, 4)
            )

            console.log('✓ Built manifest.json for chromium')
        },
    }
}
