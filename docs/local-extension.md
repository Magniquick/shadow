# Shadow Local Extension

This is a Brave-first unpacked extension that combines the full `re-start`
newtab UI with Plasma Browser Integration's download reporting surface.

## Build

```sh
cd /home/magni/Projects/shadow/extension
npm run build
```

Load `/home/magni/Projects/shadow/extension/dist/chromium` in Brave, or launch
directly:

```sh
brave --load-extension=/home/magni/Projects/shadow/extension/dist/chromium
```

## Native Host

Install the Brave native messaging manifest:

```sh
/home/magni/Projects/shadow/scripts/install-brave-native-host.sh
```

The extension ID is stable: `nnkannfjgjmdjjcjdbikonhpaijkgcac`.

The Rust native host installs as a user systemd service and proxies download
messages to `plasma-browser-integration-host` when that binary is installed.
Override it with `SHADOW_PLASMA_HOST=/path/to/host` if needed.

## Theme Updates

Matugen writes `~/.config/shadow/newtab-theme.json` through the
`shadow_newtab` template in `~/.config/matugen/config.toml`, then reloads the
user service:

```sh
systemctl --user reload-or-restart shadow-native-host.service
```

The theme JSON is `{ "colors": { ... } }` with:

```json
{
  "bg1": "#141414",
  "bg2": "#1d1d1d",
  "bg3": "#262626",
  "txt1": "#dedede",
  "txt2": "#aeaeae",
  "txt3": "#636363",
  "txt4": "#484848",
  "txtErr": "#d6809c"
}
```
