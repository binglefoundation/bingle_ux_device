#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

LOG_FILE="${1:-}"

if [[ -z "$LOG_FILE" ]]; then
  CANDIDATE_LOGS=(
    "$PROJECT_DIR/tmp/ios_xcodebuild_retry.log"
    "$PROJECT_DIR/tmp/ios_retry.log"
    "$PROJECT_DIR/current_build.log"
    "$PROJECT_DIR/build_app.log"
    "$PROJECT_DIR/build.log"
  )

  for candidateLog in "${CANDIDATE_LOGS[@]}"; do
    if [[ -f "$candidateLog" ]]; then
      LOG_FILE="$candidateLog"
      break
    fi
  done
fi

if [[ ! -f "$LOG_FILE" ]]; then
  echo "❌ Build log not found." >&2
  echo "Usage: bash scripts/diagnose_ios_build.sh [path/to/build.log]" >&2
  echo "Checked default locations under project root: tmp/ios_xcodebuild_retry.log, tmp/ios_retry.log, current_build.log, build_app.log, build.log" >&2
  exit 2
fi

echo "🔎 Analyzing iOS build log: $LOG_FILE"
echo ""

if ! grep -qE "error:|\*\* BUILD FAILED \*\*|Failed to build iOS project" "$LOG_FILE"; then
  echo "✅ No build failure signature detected in this log."
  exit 0
fi

echo "Detected failure markers:"
grep -nE "error:|\*\* BUILD FAILED \*\*|Failed to build iOS project" "$LOG_FILE" | head -n 20 || true
echo ""

if grep -qE "BingleJsiBridge\.swift:.*missing argument for parameter 'cipherSuite' in call" "$LOG_FILE"; then
  echo "🧭 Diagnosis: Bingle JSI Swift API mismatch (bridge code vs generated bindings)."
  echo "   Suggested fix: regenerate/update bingle_jsi iOS generated bindings and bridge together,"
  echo "   then rebuild pods/app."
  exit 1
fi

if grep -q "Build input file cannot be found" "$LOG_FILE"; then
  echo "🧭 Diagnosis: stale Xcode/Pods artifacts (missing build input file)."
  echo "   Suggested fix: run 'bash scripts/run_ios.sh --rebuild' (or clean DerivedData + reinstall pods)."
  exit 1
fi

if grep -qi "unable to initiate PIF transfer session" "$LOG_FILE"; then
  echo "🧭 Diagnosis: Xcode build service lock/PIF session conflict."
  echo "   Suggested fix: close Xcode/Simulator build services and retry clean build."
  exit 1
fi

if grep -qi "database is locked" "$LOG_FILE"; then
  echo "🧭 Diagnosis: Xcode build database lock conflict."
  echo "   Suggested fix: clear DerivedData and retry."
  exit 1
fi

echo "🧭 Diagnosis: generic iOS build failure."
echo "   Suggested next step: inspect the first 'error:' lines above and resolve compiler/build-system issues."
exit 1