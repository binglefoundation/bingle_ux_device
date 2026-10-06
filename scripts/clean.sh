#!/usr/bin/env bash
set -euo pipefail

#
# Deep clean script for bingle_ux to ensure fresh builds and pick up changes.
#
# Usage:
#   bash scripts/clean.sh [--full]
#
#   --full: Also removes node_modules and performs 'cargo clean' (slow)
#

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
# In local-backend mode, resolve the jsi checkout from package.json (single
# source of truth) and derive the Rust workspace root from it, so we clean the
# exact worktree the app builds against — not a stale sibling checkout with its
# own target/ and generated dirs. In npm mode there is no Rust build to clean.
source "$SCRIPT_DIR/jsi_mode.sh"
JSI_LOCAL=false
if jsi_is_local_backend; then
  JSI_LOCAL=true
  source "$SCRIPT_DIR/resolve_jsi_dir.sh"
  RUST_DIR="$(cd "$JSI_DIR/.." && pwd)"
fi

FULL_CLEAN=false
for arg in "$@"; do
  case "$arg" in
    --full) FULL_CLEAN=true ;;
  esac
done

echo "=== Deep Clean: bingle_ux ==="
echo "Project root: $PROJECT_DIR"
echo ""

# 1. Kill stuck services
echo "Stopping Xcode, Simulator, and Metro services..."
killall -9 com.apple.dt.SKAgent SWBBuildService Simulator CoreSimulatorService 2>/dev/null || true
# Stop Metro before its caches are deleted below: a running Metro can't
# recreate its cache directories and logs cache write errors until restarted.
source "$SCRIPT_DIR/metro_status.sh"
METRO_PORT=8081
METRO_PID="$(metro_pid "$METRO_PORT")"
if [[ -n "$METRO_PID" ]]; then
  echo "  Stopping Metro on port $METRO_PORT (pid $METRO_PID)..."
  kill "$METRO_PID" 2>/dev/null || true
  for _ in $(seq 1 10); do
    [[ -z "$(metro_pid "$METRO_PORT")" ]] && break
    sleep 1
  done
fi

if command -v watchman &> /dev/null; then
  echo "  Cleaning Watchman watches..."
  watchman watch-del-all || echo "  Warning: Watchman failed to clean watches. This often happens if its dependencies (like boost) are broken."
fi
echo ""

# 2. Clean Xcode DerivedData
echo "Cleaning Xcode DerivedData..."
DERIVED_DATA_DIR="$HOME/Library/Developer/Xcode/DerivedData"
for dd in "$DERIVED_DATA_DIR"/bingle_ux-*/; do
  if [[ -d "$dd" ]]; then
    echo "  Removing: $dd"
    rm -rf "$dd"
  fi
done
echo ""

# 3. Clean CocoaPods
echo "Cleaning CocoaPods artifacts..."
rm -rf "$PROJECT_DIR/ios/Pods"
rm -rf "$PROJECT_DIR/ios/Podfile.lock"
rm -rf "$PROJECT_DIR/ios/build"
if command -v pod &> /dev/null; then
  echo "  Cleaning Pod cache..."
  pod cache clean --all || echo "  Warning: Failed to clean Pod cache."
fi
echo ""

# 4. Clean Metro and JS caches
echo "Cleaning Metro and JS caches..."
clear_metro_caches "$PROJECT_DIR"
rm -rf "$TMPDIR/react-native-packager-cache"* 2>/dev/null || true
rm -rf "$PROJECT_DIR/node_modules/.cache" 2>/dev/null || true
echo ""

# 5. Clean Android build artifacts
if [ -d "$PROJECT_DIR/android" ]; then
  echo "Cleaning Android build artifacts..."
  cd "$PROJECT_DIR/android"
  ./gradlew clean 2>/dev/null || rm -rf build app/build
  cd "$PROJECT_DIR"
  echo ""
fi

# 6. Clean Rust build artifacts
if ! $JSI_LOCAL; then
  echo "Skipping Rust clean (react-native-bingle-jsi comes from npm)."
elif [ -d "$RUST_DIR" ]; then
  echo "Cleaning Rust build artifacts..."
  cd "$RUST_DIR"
  if $FULL_CLEAN; then
    echo "  Running cargo clean (this will make the next build slow)..."
    cargo clean
  else
    # Targeted clean of iOS/Android artifacts to speed up
    echo "  Removing iOS and Android target artifacts..."
    rm -rf target/aarch64-apple-ios*
    rm -rf target/x86_64-apple-ios
    rm -rf target/i686-linux-android
    rm -rf target/armv7-linux-androideabi
    rm -rf target/aarch64-linux-android
    rm -rf target/x86_64-linux-android
  fi
  # Also clean the generated bindings directory in the JSI module (worktree)
  rm -rf "$JSI_DIR/ios/generated"
  rm -rf "$JSI_DIR/android/src/main/java/org/reactjs/native/example/bingle_jsi/generated"
  cd "$PROJECT_DIR"
else
  echo "Warning: Rust directory not found at $RUST_DIR. Skipping Rust clean."
fi
echo ""

# 7. Full clean option (node_modules)
if $FULL_CLEAN; then
  echo "Cleaning node_modules..."
  rm -rf "$PROJECT_DIR/node_modules"
  rm -rf "$PROJECT_DIR/package-lock.json"
  echo ""
fi

echo "=== Deep Clean Complete ==="
echo ""
echo "To re-initialize and build:"
if $FULL_CLEAN; then
  echo "  1. npm install"
fi
echo "  1. bash scripts/setup.sh"
if $JSI_LOCAL; then
  echo "  2. bash scripts/run_ios.sh --rebuild"
else
  echo "  2. bash scripts/run_ios.sh"
fi
echo ""
