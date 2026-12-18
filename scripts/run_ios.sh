#!/usr/bin/env bash
set -euo pipefail
#
# Build and run the bingle_ux app on the iOS Simulator.
#
# This script optionally rebuilds the native libraries if --rebuild is passed.
#
# Usage:
#   bash scripts/run_ios.sh [--rebuild] [--no-build] [--network mainnet|testnet]
#                           [--flavour <name>|<directory>]
#
# The network selection (default: mainnet) picks which node config is bundled;
# --mainnet / --testnet are accepted as shorthands. --flavour
# (default generic, the self-funded, open "Bingle Client") picks the product: the name
# of a directory under flavours/, or the path of one elsewhere (issues bingle_ux_rn#106,
# bingle_ux_rn#111, bingle_ux_rn#227; see scripts/select_network.sh). All use development signing.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
# JSI_DIR is resolved from package.json only when a --rebuild is requested
# (see the rebuild block below), so plain runs don't require the jsi checkout.

REBUILD=false
NO_BUILD=false
VERBOSE=false
NETWORK="mainnet"
FLAVOUR="generic"
RUN_IOS_ARGS=()

# Force a writable project-local temp dir for Metro/Jest cache files.
# This avoids EACCES errors from system TMPDIR paths with bad ownership/ACLs.
SAFE_TMPDIR="$PROJECT_DIR/tmp/system-tmp"
mkdir -p "$SAFE_TMPDIR"
chmod 700 "$SAFE_TMPDIR" 2>/dev/null || true
export TMPDIR="$SAFE_TMPDIR"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --rebuild) REBUILD=true ;;
    --no-build) NO_BUILD=true ;;
    --verbose) VERBOSE=true ;;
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

source "$SCRIPT_DIR/metro_status.sh"
METRO_PORT=8081

# A Metro already on the port decides two things. If it serves a different
# checkout (e.g. the repo root rather than this worktree), the app would load
# that checkout's JS, so stop. If it serves this checkout, keep it and leave its
# cache directories alone — deleting them under a live Metro breaks its cache
# writes ("[metro-file-map] Cache write error ... ENOENT").
METRO_RUNNING=false
if [[ -n "$(metro_pid "$METRO_PORT")" ]]; then
  METRO_RUNNING=true
  METRO_ROOT="$(metro_project_root "$METRO_PORT")"
  if [[ -n "$METRO_ROOT" ]] && ! same_dir "$METRO_ROOT" "$PROJECT_DIR"; then
    echo "Error: the Metro on port $METRO_PORT is serving $METRO_ROOT, not this checkout ($PROJECT_DIR)." >&2
    echo "Stop it (Ctrl+C in its window) and rerun, so the app loads this checkout's code." >&2
    exit 1
  fi
  if $REBUILD; then
    echo "Error: --rebuild clears Metro's caches, but Metro is running on port $METRO_PORT. Stop it (Ctrl+C in its window) and rerun." >&2
    exit 1
  fi
fi

# Materialise the canonical node config for the selected network before building.
source "$SCRIPT_DIR/select_network.sh"
select_network "$NETWORK" "$PROJECT_DIR" "$FLAVOUR"
if $METRO_RUNNING && ! metro_has_theme "$PROJECT_DIR"; then
  echo "Error: the Metro on port $METRO_PORT has another flavour's colours. Stop it (Ctrl+C in its window) and rerun." >&2
  exit 1
fi
# The selected flavour's bundle ID (issue bingle_ux_rn#111).
APP_BUNDLE_ID="$(node -p "require('$PROJECT_DIR/application_build_config.json').ios_bundle_id")"

# Force the bundled network config to be re-copied on the next build. Xcode's
# "Copy Bundle Resources" phase does not reliably notice that nodely_node.json /
# stunservers.txt / application_build_config.json changed on disk (select_network
# rewrites them outside Xcode), so an incremental build can silently keep the
# previously bundled network — e.g. still showing testnet after switching to mainnet.
# Deleting the stale copies from any existing build product forces the copy
# phase to regenerate them from the freshly selected source. (Source +
# simulator state untouched.)
DERIVED_DATA_DIR="$HOME/Library/Developer/Xcode/DerivedData"
for app in "$DERIVED_DATA_DIR"/bingle_ux-*/Build/Products/*/bingle_ux.app; do
  [[ -d "$app" ]] || continue
  rm -f "$app/nodely_node.json" "$app/stunservers.txt" "$app/application_build_config.json"
done

# Optionally rebuild native libraries
if $REBUILD; then
  # Kill stuck Xcode build services and Simulator services that often cause launch errors
  echo "Killing stuck Xcode and Simulator services..."
  killall -9 com.apple.dt.SKAgent SWBBuildService Simulator CoreSimulatorService 2>/dev/null || true
  
  # Give services a moment to shut down and for the system to recover
  echo "Waiting for simulator services to recover..."
  sleep 10
  
  # Wait for CoreSimulatorService to be ready
  for i in {1..10}; do
    if xcrun simctl list devices > /dev/null 2>&1; then
      break
    fi
    sleep 1
  done

  # Clean DerivedData for bingle_ux to ensure a fresh build.
  # This resolves "Build input file cannot be found" errors related to XCFrameworks
  # and stale build database locks.
  # We do this before pod install to ensure a completely clean slate.
  DERIVED_DATA_DIR="$HOME/Library/Developer/Xcode/DerivedData"
  # We use a glob to match the project-specific DerivedData folder (e.g., bingle_ux-geeiz...)
  for dd in "$DERIVED_DATA_DIR"/bingle_ux-*/; do
    if [[ -d "$dd" ]]; then
      echo "Cleaning DerivedData for bingle_ux: $dd"
      rm -rf "$dd"
    fi
  done
  # Clean Pods and Podfile.lock to force CocoaPods to re-read podspecs
  echo "Cleaning CocoaPods artifacts..."
  rm -rf "$PROJECT_DIR/ios/Pods" "$PROJECT_DIR/ios/Podfile.lock"

  # The bingle_jsi native libraries are rebuilt only when the app links a local checkout
  # (local-backend mode); the npm package ships them prebuilt (see jsi_mode.sh).
  source "$SCRIPT_DIR/jsi_mode.sh"
  if jsi_is_local_backend; then
    echo "Rebuilding bingle_jsi iOS native libraries..."
    # Resolve JSI_DIR from package.json (single source of truth) so we rebuild the
    # exact checkout the app links against, not a stale sibling.
    source "$SCRIPT_DIR/resolve_jsi_dir.sh"
    cd "$JSI_DIR"
    bash scripts/build_ios.sh
    cd "$PROJECT_DIR"
  else
    echo "Skipping the bingle_jsi native build (the npm package ships prebuilt libraries)."
  fi
  echo ""

  echo "Cleaning Metro cache..."
  clear_metro_caches "$PROJECT_DIR"

  echo "Re-installing pods..."
  cd "$PROJECT_DIR/ios"
  # Disable prebuilt React Native Core to avoid missing VFS template error
  export RCT_USE_PREBUILT_RNCORE=0
  export RCT_USE_RN_DEP=0
  if [ -f "../Gemfile" ]; then
    bundle exec pod install
  else
    pod install
  fi
  cd "$PROJECT_DIR"
  echo ""
fi

# Verify setup
if [[ ! -d "$PROJECT_DIR/node_modules" ]]; then
  echo "Error: node_modules not found. Run npm install first." >&2
  exit 1
fi

if [[ ! -d "$PROJECT_DIR/ios/Pods" ]]; then
  echo "Error: ios/Pods not found. Run scripts/setup.sh or pod install first." >&2
  exit 1
fi

# Run the app
echo "Starting bingle_ux on iOS Simulator..."

# Clear stale Metro caches, but only when no Metro is using them.
if ! $METRO_RUNNING; then
  clear_metro_caches "$PROJECT_DIR"
fi

# Check if Xcode is running and warn about potential PIF conflicts
if pgrep -x "Xcode" > /dev/null; then
  echo "Warning: Xcode is currently running. This can sometimes cause"
  echo "'unable to initiate PIF transfer session' errors due to build lock conflicts."
  echo "If the build fails, try closing Xcode and running this script again."
  echo ""
fi

# Show a simulator's screen. Xcode 27 replaces Simulator.app with DeviceHub.app, which
# opens a given device through a devices:// link (as the React Native CLI does).
open_simulator_app() {
  local sim_id="$1"
  [[ "$(uname)" == "Darwin" ]] || return 0
  local developer_dir
  developer_dir=$(xcode-select -p)
  if [[ -d "$developer_dir/Applications/Simulator.app" ]]; then
    open "$developer_dir/Applications/Simulator.app" --args -CurrentDeviceUDID "$sim_id"
  elif [[ -d "$developer_dir/../Applications/DeviceHub.app" ]]; then
    open "devices://device/open?id=$sim_id"
  else
    echo "Warning: found neither Simulator.app nor DeviceHub.app under $developer_dir; open the simulator by hand."
  fi
}

# Ensure a simulator is booted and ready to avoid "Locked" errors
echo "Ensuring iOS Simulator is booted and ready..."

# Find the best simulator to use: prefer an already booted one, otherwise pick a recent iPhone
BOOTED_SIM_ID=$(xcrun simctl list devices | grep "(Booted)" | head -n 1 | sed -E 's/.*\(([-0-9A-F]+)\).*/\1/' || true)

if [[ -z "$BOOTED_SIM_ID" ]]; then
  echo "No booted simulator found. Looking for an iPhone simulator..."
  # Prefer iPhone 16 or 15
  TARGET_SIM_ID=$(xcrun simctl list devices | grep -E "iPhone 1[56]" | grep -v "(unavailable)" | head -n 1 | sed -E 's/.*\(([-0-9A-F]+)\).*/\1/' || true)
  
  if [[ -z "$TARGET_SIM_ID" ]]; then
    # Fallback to any iPhone
    TARGET_SIM_ID=$(xcrun simctl list devices | grep "iPhone" | grep -v "(unavailable)" | head -n 1 | sed -E 's/.*\(([-0-9A-F]+)\).*/\1/' || true)
  fi

  if [[ -n "$TARGET_SIM_ID" ]]; then
    echo "Booting simulator $TARGET_SIM_ID..."
    xcrun simctl boot "$TARGET_SIM_ID" 2>/dev/null || true
    BOOTED_SIM_ID="$TARGET_SIM_ID"
  fi
fi

if [[ -n "$BOOTED_SIM_ID" ]]; then
  echo "Using simulator ID: $BOOTED_SIM_ID"
  RUN_IOS_ARGS+=(--udid "$BOOTED_SIM_ID")
  
  # Ensure the simulator app is open
  open_simulator_app "$BOOTED_SIM_ID"

  # Check if it's locked (0 = unlocked, 1 = locked)
  LOCK_STATE=$(xcrun simctl spawn "$BOOTED_SIM_ID" notifyutil -g com.apple.springboard.lockstate 2>/dev/null | awk '{print $2}' || echo "0")
  if [ "$LOCK_STATE" = "1" ]; then
    echo "⚠️  Warning: Simulator is LOCKED. Please unlock it manually in the Simulator app (DeviceHub on Xcode 27)."
    # Attempt to wake it up
    xcrun simctl openurl "$BOOTED_SIM_ID" "about:blank" 2>/dev/null || true
  fi
  echo "Waiting for simulator readiness..."
  xcrun simctl bootstatus "$BOOTED_SIM_ID" -b 2>/dev/null || true
else
  echo "Warning: Could not find or boot a specific simulator. Falling back to default 'booted'."
  xcrun simctl boot booted 2>/dev/null || true
  xcrun simctl bootstatus booted -b 2>/dev/null || true
fi

cd "$PROJECT_DIR"

# Keep existing Metro instances, otherwise let `react-native run-ios`
# launch Metro itself (which preserves the expected Metro window behavior).
if $METRO_RUNNING; then
  echo "Metro packager is already running on port $METRO_PORT."
  RUN_IOS_ARGS+=(--no-packager)
else
  echo "Metro packager is not running. It will be started by react-native run-ios."
fi

# Build the bundle while Xcode compiles, so the app's first request on launch
# is served promptly instead of failing with "Could not connect to development
# server" while Metro is still busy.
prewarm_metro_bundle "$METRO_PORT" "$APP_BUNDLE_ID" "$PROJECT_DIR/tmp/metro-prewarm.log"

EXTRA_PARAMS="-parallelizeTargets"

if $VERBOSE; then
  RUN_IOS_ARGS+=(--verbose)
fi
if $NO_BUILD; then
  # Try to find a pre-built app to skip building
  APP_PATH=$(find "$HOME/Library/Developer/Xcode/DerivedData" -name "bingle_ux.app" -path "*/Build/Products/Debug-iphonesimulator/*" -type d -print -quit 2>/dev/null || true)
  if [[ -n "$APP_PATH" ]]; then
    echo "Using pre-built app at: $APP_PATH"
    RUN_IOS_ARGS+=(--binary-path "$APP_PATH")
  else
    echo "Warning: No pre-built app found, proceeding with build."
  fi
fi

echo "Executing: npx react-native run-ios ${RUN_IOS_ARGS[@]} --extra-params $EXTRA_PARAMS"
npx react-native run-ios "${RUN_IOS_ARGS[@]}" --extra-params "$EXTRA_PARAMS"
