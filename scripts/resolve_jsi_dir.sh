#!/usr/bin/env bash
#
# Shared resolver for the bingle_jsi native-module directory.
#
# The single source of truth is package.json's `react-native-bingle-jsi`
# `file:` dependency — the same path node_modules symlinks to — so the native
# lib we rebuild is always the one the app actually links against. Every build
# script sources this instead of hardcoding a path, which previously drifted
# (e.g. run_ios.sh pointed at a stale sibling checkout missing new APIs).
#
# Usage (from a script that has already set PROJECT_DIR):
#   source "$SCRIPT_DIR/resolve_jsi_dir.sh"
# On success, JSI_DIR is exported. On any failure it prints a clear error and
# exits non-zero, failing the calling script loudly rather than building the
# wrong checkout. The `if ! var=$(...)` form keeps this correct under `set -e`.

if [[ -z "${PROJECT_DIR:-}" ]]; then
  echo "Error: resolve_jsi_dir.sh requires PROJECT_DIR to be set before sourcing." >&2
  exit 1
fi

if ! _JSI_REL="$(node -e "const p=require('$PROJECT_DIR/package.json'); const d=((p.dependencies||{})['react-native-bingle-jsi'])||''; if(!d.startsWith('file:')){console.error('react-native-bingle-jsi is missing or not a file: dependency in package.json'); process.exit(1);} process.stdout.write(d.replace(/^file:/,''));")" || [[ -z "$_JSI_REL" ]]; then
  echo "Error: could not resolve the react-native-bingle-jsi file: path from package.json." >&2
  exit 1
fi

if ! JSI_DIR="$(cd "$PROJECT_DIR/$_JSI_REL" 2>/dev/null && pwd)" || [[ -z "$JSI_DIR" ]]; then
  echo "Error: bingle_jsi directory not found." >&2
  echo "       package.json points react-native-bingle-jsi at: $_JSI_REL" >&2
  echo "       resolved (relative to $PROJECT_DIR) to a path that does not exist." >&2
  exit 1
fi

if [[ ! -f "$JSI_DIR/ts/index.ts" ]]; then
  echo "Error: $JSI_DIR does not look like a bingle_jsi checkout (missing ts/index.ts)." >&2
  echo "       Check the react-native-bingle-jsi file: path in package.json." >&2
  exit 1
fi

export JSI_DIR
