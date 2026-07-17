import fs from 'fs'

const themeScriptFileName = 'theme-init.js'

function createThemeScript(defaultTheme) {
    return `(function() {
    const defaultTheme = '${defaultTheme}';
    try {
        const stored = localStorage.getItem('settings');
        let parsed = null;
        let themeName = defaultTheme;
        if (stored) {
            parsed = JSON.parse(stored);
            if (parsed.currentTheme) {
                themeName = parsed.currentTheme;
            }
            if (parsed.font) {
                document.documentElement.style.setProperty('--font-family', "'" + parsed.font.trim() + "', monospace");
            }
            if (parsed.fontWeight) {
                var w = Number(parsed.fontWeight) || 400;
                document.documentElement.style.setProperty('--font-weight', String(w));
                document.documentElement.style.setProperty('--font-weight-light', String(Math.max(100, w - 100)));
            }
        }
        if (themeName === 'custom' && parsed && parsed.customThemeColors) {
            var c = parsed.customThemeColors;
            var s = document.createElement('style');
            s.id = 'custom-theme-vars';
            s.textContent = ':root.theme-custom { --bg-1:' + c.bg1 + '; --bg-2:' + c.bg2 + '; --bg-3:' + c.bg3 + '; --txt-1:' + c.txt1 + '; --txt-2:' + c.txt2 + '; --txt-3:' + c.txt3 + '; --txt-4:' + c.txt4 + '; --txt-err:' + c.txtErr + '; }';
            document.head.appendChild(s);
        }
        var nativeTheme = JSON.parse(localStorage.getItem('nativeThemeColors') || 'null');
        if (nativeTheme) {
            var ns = document.createElement('style');
            ns.id = 'native-theme-vars';
            ns.textContent = ':root, :root[class][class] { --bg-1:' + nativeTheme.bg1 + '; --bg-2:' + nativeTheme.bg2 + '; --bg-3:' + nativeTheme.bg3 + '; --txt-1:' + nativeTheme.txt1 + '; --txt-2:' + nativeTheme.txt2 + '; --txt-3:' + nativeTheme.txt3 + '; --txt-4:' + nativeTheme.txt4 + '; --txt-err:' + nativeTheme.txtErr + '; }';
            document.head.appendChild(ns);
        }
        document.documentElement.className = 'theme-' + themeName;
    } catch (e) {
        document.documentElement.className = 'theme-' + defaultTheme;
    }
})();
`
}

export function injectThemeScript() {
    const themesCSS = fs.readFileSync('./src/lib/config/themes.css', 'utf-8')
    const themesModule = fs.readFileSync(
        './src/lib/config/themes.js',
        'utf-8'
    )
    const defaultThemeMatch = themesModule.match(
        /export const defaultTheme = ['"](.+?)['"]/
    )

    if (!defaultThemeMatch) {
        throw new Error('Failed to extract default theme')
    }

    const themeScript = createThemeScript(defaultThemeMatch[1])

    return {
        name: 'inject-theme-script',
        configureServer(server) {
            server.middlewares.use((request, response, next) => {
                if (request.url?.split('?')[0] !== `/${themeScriptFileName}`) {
                    next()
                    return
                }

                response.setHeader('Content-Type', 'text/javascript')
                response.end(themeScript)
            })
        },
        generateBundle() {
            this.emitFile({
                type: 'asset',
                fileName: themeScriptFileName,
                source: themeScript,
            })
        },
        transformIndexHtml(html) {
            const styleTag = `<style>${themesCSS}</style>`

            return html
                .replace(
                    /<script>[\s\S]*?__THEMES_DATA__[\s\S]*?<\/script>/,
                    `<script src="./${themeScriptFileName}"></script>`
                )
                .replace('</head>', `${styleTag}\n</head>`)
        },
    }
}
