#!/usr/bin/env bash
#
# Checks and sets up the toolchain for an Android build (issue #42): JDK 17, which React
# Native 0.87 and the Android Gradle Plugin are built and tested with, and the Android SDK.
#
# Usage (from a script):
#   source "$SCRIPT_DIR/android_env.sh"
#   android_env || exit 1
#
# On success JAVA_HOME names a JDK 17 and ANDROID_HOME the SDK, both exported. A JAVA_HOME
# that already names a JDK 17 is kept; otherwise on macOS the installed JDK 17 is picked.

# The major version of the java in $1 (a JDK home), or nothing.
_android_env_java_major() {
  local version
  version="$("$1/bin/java" -version 2>&1 | awk -F'"' '/version/ { print $2; exit }')"
  # "17.0.10" gives 17; the old "1.8.0" form gives 1.
  printf '%s' "${version%%.*}"
}

android_env() {
  if [[ -z "${JAVA_HOME:-}" || "$(_android_env_java_major "$JAVA_HOME")" != "17" ]]; then
    local found=""
    if [[ -x /usr/libexec/java_home ]]; then
      found="$(/usr/libexec/java_home -v 17 2>/dev/null || true)"
    fi
    if [[ -z "$found" || "$(_android_env_java_major "$found")" != "17" ]]; then
      echo "Error: an Android build needs JDK 17 (JAVA_HOME is '${JAVA_HOME:-unset}')." >&2
      echo "       Install one (for example Amazon Corretto 17), or set JAVA_HOME to it." >&2
      return 1
    fi
    export JAVA_HOME="$found"
  fi

  if [[ -z "${ANDROID_HOME:-}" && -d "$HOME/Library/Android/sdk" ]]; then
    export ANDROID_HOME="$HOME/Library/Android/sdk"
  fi
  if [[ -z "${ANDROID_HOME:-}" || ! -d "$ANDROID_HOME/platform-tools" ]]; then
    echo "Error: the Android SDK was not found (ANDROID_HOME is '${ANDROID_HOME:-unset}')." >&2
    echo "       Install it with Android Studio's SDK Manager, and set ANDROID_HOME to it." >&2
    return 1
  fi
  export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
  echo "Android build: JDK $JAVA_HOME, SDK $ANDROID_HOME"
}
