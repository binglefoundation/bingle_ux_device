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
VERBOSE=false
RUN_IOS_ARGS=()
for arg in "$@"; do
  case "$arg" in
    --rebuild) REBUILD=true ;;
    --no-build) NO_BUILD=true ;;
    --verbose) VERBOSE=true ;;
    *) echo "Unknown argument: $arg"; exit 1 ;;
  esac
done

# Optionally rebuild native libraries
if $REBUILD; then
  # Kill stuck Xcode build services and Simulator services that often cause launch errors
  echo "Killing stuck Xcode and Simulator services..."
  killall -9 com.apple.dt.SKAgent SWBBuildService Simulator CoreSimulatorService 2>/dev/null || true
  
  # Give services a moment to shut down and for the system to recover
  sleep 5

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

# Find the best simulator to use: prefer an already booted one, otherwise pick a recent iPhone
BOOTED_SIM_ID=$(xcrun simctl list devices | grep "(Booted)" | head -n 1 | sed -E 's/.*\(([-0-9A-F]+)\).*/\1/')

if [[ -z "$BOOTED_SIM_ID" ]]; then
  echo "No booted simulator found. Looking for an iPhone simulator..."
  # Prefer iPhone 16 or 15
  TARGET_SIM_ID=$(xcrun simctl list devices | grep -E "iPhone 1[56]" | grep -v "(unavailable)" | head -n 1 | sed -E 's/.*\(([-0-9A-F]+)\).*/\1/')
  if [[ -n "$TARGET_SIM_ID" ]]; then
    echo "Booting simulator $TARGET_SIM_ID..."
    xcrun simctl boot "$TARGET_SIM_ID" 2>/dev/null || true
    open -a Simulator
    BOOTED_SIM_ID="$TARGET_SIM_ID"
  fi
fi

if [[ -n "$BOOTED_SIM_ID" ]]; then
  echo "Using simulator ID: $BOOTED_SIM_ID"
  RUN_IOS_ARGS+=(--udid "$BOOTED_SIM_ID")
  # Check if it's locked (0 = unlocked, 1 = locked)
  LOCK_STATE=$(xcrun simctl spawn "$BOOTED_SIM_ID" notifyutil -g com.apple.springboard.lockstate 2>/dev/null | awk '{print $2}' || echo "0")
  if [ "$LOCK_STATE" = "1" ]; then
    echo "⚠️  Warning: Simulator is LOCKED. Please unlock it manually in the Simulator app."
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

npx react-native run-ios "${RUN_IOS_ARGS[@]}" --extra-params "$EXTRA_PARAMS"
