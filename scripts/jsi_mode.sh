#!/usr/bin/env bash
#
# Tells the build scripts which way the app gets react-native-bingle-jsi.
#
#   local-backend mode — package.json has a `file:` dependency on a local
#                        bingle_rust checkout, whose native libraries we build
#                        (see LOCAL_BACKEND.md and resolve_jsi_dir.sh).
#   npm mode           — package.json has a registry version; the package ships
#                        prebuilt native libraries, so there is nothing to build.
#
# Usage (from a script that has already set PROJECT_DIR):
#   source "$SCRIPT_DIR/jsi_mode.sh"
#   if jsi_is_local_backend; then source "$SCRIPT_DIR/resolve_jsi_dir.sh"; fi

if [[ -z "${PROJECT_DIR:-}" ]]; then
  echo "Error: jsi_mode.sh requires PROJECT_DIR to be set before sourcing." >&2
  exit 1
fi

# Succeeds when react-native-bingle-jsi is a `file:` dependency.
jsi_is_local_backend() {
  node -e "const p=require('$PROJECT_DIR/package.json'); const d=((p.dependencies||{})['react-native-bingle-jsi'])||''; process.exit(d.startsWith('file:') ? 0 : 1);"
}
