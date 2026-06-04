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

# Clear stale file-map cache entries from previous runs.
rm -f "$TMPDIR"/metro-file-map-* 2>/dev/null || true

cd "$PROJECT_DIR"
exec npx react-native start "$@"