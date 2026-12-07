#!/usr/bin/env bash
# Helpers for scripts that need to know about a running Metro packager.
# Source this file; it defines functions only.

# Print the PID of whatever is listening on the given port, or nothing.
metro_pid() {
  local port="$1"
  lsof -nP -t -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | head -n 1 || true
}

# Print the project root a Metro on the given port is serving (Metro reports it
# in the X-React-Native-Project-Root header of /status), or nothing if no Metro
# answers there.
metro_project_root() {
  local port="$1"
  curl -s -m 5 -D - -o /dev/null "http://localhost:$port/status" 2>/dev/null |
    awk -F': ' 'tolower($1) == "x-react-native-project-root" { sub(/\r$/, "", $2); print $2 }' || true
}

# Succeed when the two paths name the same directory (symlinks resolved).
same_dir() {
  [[ -d "$1" && -d "$2" ]] && [[ "$(cd "$1" && pwd -P)" == "$(cd "$2" && pwd -P)" ]]
}

# Succeed when a running Metro has the selected flavour's colours (bingle_ux_rn#229). It compiles
# them into the stylesheets, and keeps the ones it started with. One that recorded none
# started before flavours had them, so it has the standard ones.
metro_has_theme() {
  local project_dir="$1" started="{}"
  if [[ -f "$project_dir/tmp/metro-style-theme" ]]; then
    started="$(cat "$project_dir/tmp/metro-style-theme")"
  fi
  [[ "$started" == "$(node "$project_dir/scripts/flavour_theme.js")" ]]
}

# Remove Metro's on-disk caches for a project. Only call this when no Metro is
# serving the project: a running Metro creates its cache directories once at
# startup, so deleting them underneath it makes every later cache write fail
# with ENOENT.
clear_metro_caches() {
  local project_dir="$1"
  rm -f "$TMPDIR"/metro-file-map-* 2>/dev/null || true
  rm -rf "$TMPDIR/metro-cache"* "$TMPDIR/haste-map"* 2>/dev/null || true
  rm -rf "$project_dir/tmp/metro-cache" "$project_dir/tmp/metro-file-map" 2>/dev/null || true
}

# Wait in the background for the Metro on the given port to come up, then
# request the iOS bundle once so the first app launch doesn't time out while
# Metro is still crawling and transforming. Output goes to the given log file.
prewarm_metro_bundle() {
  local port="$1" bundle_id="$2" log_file="$3"
  (
    for _ in $(seq 1 300); do
      curl -sf -m 2 "http://localhost:$port/status" > /dev/null 2>&1 && break
      sleep 1
    done
    curl -s -m 600 -o /dev/null -w 'prewarm: HTTP %{http_code} in %{time_total}s\n' "http://localhost:$port/index.bundle?platform=ios&dev=true&lazy=true&minify=false&inlineSourceMap=false&modulesOnly=false&runModule=true&excludeSource=true&sourcePaths=url-server&app=$bundle_id"
  ) > "$log_file" 2>&1 &
  disown 2>/dev/null || true
}
