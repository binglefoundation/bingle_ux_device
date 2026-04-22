#!/usr/bin/env bash
set -euo pipefail
#
# Build and run the bingle_ux app on the iOS Simulator.
#
# This script optionally rebuilds the native libraries if --rebuild is passed.
#
# Usage:
#   bash scripts/run_ios.sh [--rebuild]

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
# JSI_DIR is relative to PROJECT_DIR
JSI_DIR="$(cd "$PROJECT_DIR/../bingle_rust_branches/master/bingle_jsi" && pwd)"

REBUILD=false
for arg in "$@"; do
  case "$arg" in
    --rebuild) REBUILD=true ;;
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

# Clean stale DerivedData build database locks that cause
# "unable to attach DB: database is locked" errors.
DERIVED_DATA_DIR="$HOME/Library/Developer/Xcode/DerivedData"
# The app name in DerivedData usually matches the project name
for dd in "$DERIVED_DATA_DIR"/bingle_ux-*/Build/Intermediates.noindex/XCBuildData/build.db; do
  if [[ -f "$dd" ]]; then
    echo "Removing stale build database: $dd"
    rm -f "$dd"
  fi
done

# Run the app
echo "Starting bingle_ux on iOS Simulator..."
cd "$PROJECT_DIR"
npx react-native run-ios
