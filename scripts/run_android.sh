#!/usr/bin/env bash
set -euo pipefail
#
# Build and run the bingle_ux app on an Android emulator or device.
#
# This script optionally rebuilds the native libraries if --rebuild is passed.
#
# Usage:
#   bash scripts/run_android.sh [--rebuild] [--network mainnet|testnet]
#                               [--flavour <name>|<directory>]
#
# The network selection (default: mainnet) picks which node config is bundled;
# --mainnet / --testnet are accepted as shorthands. --flavour
# (default generic, the self-funded, open "Bingle Client") picks the product: the name
# of a directory under flavours/, or the path of one elsewhere (issues bingle_ux_rn#106,
# bingle_ux_rn#111, bingle_ux_rn#227; see scripts/select_network.sh).

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
# JSI_DIR is resolved from package.json only when a --rebuild is requested
# (see the rebuild block below), so plain runs don't require the jsi checkout.

REBUILD=false
NETWORK="mainnet"
FLAVOUR="generic"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --rebuild) REBUILD=true ;;
    --mainnet) NETWORK="mainnet" ;;
    --testnet) NETWORK="testnet" ;;
    --network) shift; NETWORK="${1:-}" ;;
    --network=*) NETWORK="${1#*=}" ;;
    --flavour) shift; FLAVOUR="${1:-}" ;;
    --flavour=*) FLAVOUR="${1#*=}" ;;
    *) echo "Unknown argument: $1"; exit 1 ;;
  esac
  shift
done

# Materialise the canonical node config for the selected network before building.
source "$SCRIPT_DIR/select_network.sh"
select_network "$NETWORK" "$PROJECT_DIR" "$FLAVOUR"

# Force a writable project-local temp dir for Metro/Jest cache files.
# This avoids EACCES errors from system TMPDIR paths with bad ownership/ACLs.
SAFE_TMPDIR="$PROJECT_DIR/tmp/system-tmp"
mkdir -p "$SAFE_TMPDIR"
chmod 700 "$SAFE_TMPDIR" 2>/dev/null || true
export TMPDIR="$SAFE_TMPDIR"

# JDK 17 and the Android SDK (issue #42).
source "$SCRIPT_DIR/android_env.sh"
android_env || exit 1

# Optionally rebuild: the bingle_jsi native libraries when the app links a local
# checkout (local-backend mode; the npm package ships them prebuilt, see jsi_mode.sh),
# then a clean Gradle build.
if $REBUILD; then
  source "$SCRIPT_DIR/jsi_mode.sh"
  if jsi_is_local_backend; then
    echo "Rebuilding bingle_jsi Android native libraries..."
    # Resolve JSI_DIR from package.json (single source of truth) so we rebuild the
    # exact checkout the app links against, not a stale sibling.
    source "$SCRIPT_DIR/resolve_jsi_dir.sh"
    cd "$JSI_DIR"
    bash scripts/build_android.sh
    cd "$PROJECT_DIR"
  else
    echo "Skipping the bingle_jsi native build (the npm package ships prebuilt libraries)."
  fi
  echo "Cleaning the Gradle build..."
  (cd "$PROJECT_DIR/android" && ./gradlew clean)
  echo ""
fi

# Verify setup
if [[ ! -d "$PROJECT_DIR/node_modules" ]]; then
  echo "Error: node_modules not found. Run npm install first." >&2
  exit 1
fi

# Run the app
echo "Starting bingle_ux on Android..."
cd "$PROJECT_DIR"
npx react-native run-android
