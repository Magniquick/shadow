#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
target_dir="${SHADOW_BRAVE_NATIVE_HOST_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/BraveSoftware/Brave-Browser/NativeMessagingHosts}"
target_file="$target_dir/dev.shadow.local_integration.json"
unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
unit_file="$unit_dir/shadow-native-host.service"
host_bin="$repo_root/native-host/target/release/shadow-native-host"

cargo build --manifest-path "$repo_root/native-host/Cargo.toml" --release
mkdir -p "$target_dir"
sed "s#@HOST_PATH@#$host_bin#" \
  "$repo_root/native-host/dev.shadow.local_integration.json.in" > "$target_file"

mkdir -p "$unit_dir"
sed "s#^ExecStart=.*#ExecStart=$host_bin --daemon#" \
  "$repo_root/native-host/shadow-native-host.service" > "$unit_file"

systemctl --user daemon-reload
systemctl --user enable shadow-native-host.service
systemctl --user restart shadow-native-host.service

printf 'installed %s\n' "$target_file"
printf 'installed %s\n' "$unit_file"
