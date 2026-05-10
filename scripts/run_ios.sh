#!/usr/bin/env bash
set -euo pipefail
#
# Build and run the bingle_ux app on the iOS Simulator.
#
# This script optionally rebuilds the native libraries if --rebuild is passed.
#
# Usage:
#   bash scripts/run_ios.sh [--rebuild] [--no-build]

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
# JSI_DIR is relative to PROJECT_DIR
JSI_DIR="$(cd "$PROJECT_DIR/../bingle_rust_branches/master/bingle_jsi" && pwd)"

REBUILD=false
NO_BUILD=false
for arg in "$@"; do
  case "$arg" in
    --rebuild) REBUILD=true ;;
    --no-build) NO_BUILD=true ;;
    *) echo "Unknown argument: $arg"; exit 1 ;;
  esac
done

# Optionally rebuild native libraries
if $REBUILD; then
  # Kill stuck Xcode build services and Simulator services that often cause launch errors
  echo "Killing stuck Xcode and Simulator services..."
  killall -9 com.apple.dt.SKAgent SWBBuildService Simulator CoreSimulatorService 2>/dev/null || true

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

  echo "Rebuilding bingle_jsi iOS native libraries..."
  cd "$JSI_DIR"
  bash scripts/build_ios.sh
  cd "$PROJECT_DIR"
  echo ""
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

# Check if Xcode is running and warn about potential PIF conflicts
if pgrep -x "Xcode" > /dev/null; then
  echo "Warning: Xcode is currently running. This can sometimes cause"
  echo "'unable to initiate PIF transfer session' errors due to build lock conflicts."
  echo "If the build fails, try closing Xcode and running this script again."
  echo ""
fi

# Ensure a simulator is booted and ready to avoid "Locked" errors
echo "Ensuring iOS Simulator is booted and ready..."
# If no simulator is booted, this might fail, which is fine as run-ios will handle it.
# But if one IS booted, we want to ensure it's ready.
xcrun simctl boot booted 2>/dev/null || true

# Check if it's locked (0 = unlocked, 1 = locked)
LOCK_STATE=$(xcrun simctl spawn booted notifyutil -g com.apple.springboard.lockstate 2>/dev/null | awk '{print $2}' || echo "0")
if [ "$LOCK_STATE" = "1" ]; then
  echo "⚠️  Warning: Simulator is LOCKED. Please unlock it manually in the Simulator app."
  # Attempt to wake it up
  xcrun simctl openurl booted "about:blank" 2>/dev/null || true
fi

echo "Waiting for simulator readiness..."
xcrun simctl bootstatus booted -b 2>/dev/null || true

cd "$PROJECT_DIR"

EXTRA_PARAMS="-parallelizeTargets"

RUN_IOS_ARGS=()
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

npx react-native run-ios "${RUN_IOS_ARGS[@]}" --extra-params "$EXTRA_PARAMS"
