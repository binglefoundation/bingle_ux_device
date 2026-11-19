#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Force a writable project-local temp dir for Metro/Jest cache files.
# This avoids EACCES errors from system TMPDIR paths with bad ownership/ACLs.
SAFE_TMPDIR="$PROJECT_DIR/tmp/system-tmp"
mkdir -p "$SAFE_TMPDIR"
chmod 700 "$SAFE_TMPDIR" 2>/dev/null || true
export TMPDIR="$SAFE_TMPDIR"

source "$SCRIPT_DIR/metro_status.sh"

# The port this Metro will use: --port from the arguments, else Metro's default.
METRO_PORT="${RCT_METRO_PORT:-8081}"
ARGS=("$@")
for ((i = 0; i < ${#ARGS[@]}; i++)); do
  case "${ARGS[$i]}" in
    --port) METRO_PORT="${ARGS[$((i + 1))]:-$METRO_PORT}" ;;
    --port=*) METRO_PORT="${ARGS[$i]#*=}" ;;
  esac
done

# Clearing the caches under a live Metro breaks its cache writes, and the new
# one couldn't take the port anyway.
if [[ -n "$(metro_pid "$METRO_PORT")" ]]; then
  echo "Error: a Metro is already running on port $METRO_PORT (serving $(metro_project_root "$METRO_PORT")). Stop it (Ctrl+C in its window) and rerun." >&2
  exit 1
fi

# Start from empty caches. The file map lives in tmp/metro-file-map (see
# metro.config.js); a stale one, kept across a node_modules reinstall, makes
# Metro miss files that are there ("Unable to resolve module ...").
clear_metro_caches "$PROJECT_DIR"

cd "$PROJECT_DIR"
exec npx react-native start "$@"