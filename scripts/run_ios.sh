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

  # Clean stale DerivedData build database locks that cause
  # "unable to attach DB: database is locked" errors.
  # We only do this on rebuild as it forces Xcode to re-evaluate the build graph.
  DERIVED_DATA_DIR="$HOME/Library/Developer/Xcode/DerivedData"
  # The app name in DerivedData usually matches the project name
  for dd in "$DERIVED_DATA_DIR"/bingle_ux-*/Build/Intermediates.noindex/XCBuildData/build.db; do
    if [[ -f "$dd" ]]; then
      echo "Removing stale build database: $dd"
      rm -f "$dd"
    fi
  done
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
cd "$PROJECT_DIR"

EXTRA_PARAMS="-parallelizeTargets"
if $REBUILD; then
  # When rebuilding, also perform a clean action in xcodebuild
  EXTRA_PARAMS="clean $EXTRA_PARAMS"
fi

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
