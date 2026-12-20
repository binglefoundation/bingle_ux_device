#!/usr/bin/env bash
set -euo pipefail
#
# This script:
#   1. Builds the bingle_jsi native libraries for iOS and Android (local-backend
#      mode only; the npm package ships them prebuilt — see jsi_mode.sh)
#   2. Runs `npm install`
#   3. Runs `pod install` for iOS dependencies
#
# Usage:
#   bash scripts/setup.sh

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
source "$SCRIPT_DIR/jsi_mode.sh"
JSI_LOCAL=false
if jsi_is_local_backend; then
  JSI_LOCAL=true
  # JSI_DIR is derived from the file: path in package.json — single source of truth
  source "$SCRIPT_DIR/resolve_jsi_dir.sh"
fi

# Force a writable project-local temp dir for Rust/clang temporary files.
# This avoids EACCES errors from system TMPDIR paths with bad ownership/ACLs.
SAFE_TMPDIR="$PROJECT_DIR/tmp/system-tmp"
mkdir -p "$SAFE_TMPDIR"
chmod 700 "$SAFE_TMPDIR" 2>/dev/null || true
export TMPDIR="$SAFE_TMPDIR"

echo "=== bingle_ux Setup ==="
echo "Project root: $PROJECT_DIR"
if $JSI_LOCAL; then
  echo "JSI module:   $JSI_DIR (local backend)"
else
  echo "JSI module:   react-native-bingle-jsi from npm (prebuilt)"
fi
echo ""

# ── Step 1: Build native libraries ──────────────────────────────────

if $JSI_LOCAL; then
  echo "Step 1: Building bingle_jsi native libraries in ${JSI_DIR}"
  cd "$JSI_DIR"
  echo "Building iOS..."
  bash scripts/build_ios.sh
  echo "Building Android..."
  bash scripts/build_android.sh
  echo ""
  cd "$PROJECT_DIR"
else
  echo "Step 1: Skipping native build (the npm package ships prebuilt libraries)"
  echo ""
fi

# ── Step 2: npm install ──────────────────────────────────────────────

echo "Step 2: Installing npm dependencies..."
cd "$PROJECT_DIR"
npm install
echo ""

# ── Step 2b: default node config ─────────────────────────────────────

# Materialise the canonical (gitignored) node config with the default network
# so a bare Xcode/Gradle build works before the first `run_ios.sh`/`run_android.sh`.
# The run scripts re-generate this for the selected network at deploy time.
echo "Step 2b: Selecting default network config (mainnet)..."
source "$SCRIPT_DIR/select_network.sh"
select_network mainnet "$PROJECT_DIR"
echo ""

# ── Step 3: Pod install ──────────────────────────────────────────────

if [[ "$(uname)" == "Darwin" ]]; then
  echo "Step 3: Installing CocoaPods dependencies..."
  cd "$PROJECT_DIR/ios"
  # Clean Pods to ensure fresh installation and pick up podspec changes
  echo "Cleaning old Pods..."
  rm -rf Pods Podfile.lock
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
else
  echo "Step 3: Skipping CocoaPods (not on macOS)"
  echo ""
fi

# ── Step 4: Android toolchain ────────────────────────────────────────

# Checked, not required: an iOS-only set-up needs no Android toolchain, and
# run_android.sh fails with the same message when it builds.
echo "Step 4: Checking the Android toolchain (JDK 17 and the Android SDK)..."
source "$SCRIPT_DIR/android_env.sh"
if ! android_env; then
  echo "Warning: Android builds won't work until this is fixed; iOS is unaffected." >&2
fi
echo ""

echo "=== Setup complete ==="
echo ""
echo "To run the app on iOS Simulator:"
echo "  bash scripts/run_ios.sh"
echo ""
echo "To run the app on Android:"
echo "  bash scripts/run_android.sh"
echo ""
