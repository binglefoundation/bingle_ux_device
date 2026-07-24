#!/usr/bin/env bash
#
# Shared helper: materialise the canonical node config the app bundles.
#
# The app always loads a network-agnostic `nodely_node.json`; this helper copies
# the selected mainnet/testnet source onto that name for both the iOS bundle
# (project root) and the Android assets dir. Source it and call:
#
#   select_network <mainnet|testnet> <project_dir>
#
# Defaults to mainnet when the network is empty/unset.

select_network() {
  local network="${1:-mainnet}"
  local project_dir="$2"
  local source_file

  case "$network" in
    testnet) source_file="nodely_staging_testnet_node.json" ;;
    mainnet) source_file="nodely_deployed_mainnet_node.json" ;;
    *)
      echo "Error: unknown network '$network' (expected 'mainnet' or 'testnet')." >&2
      return 1
      ;;
  esac

  local source_path="$project_dir/$source_file"
  if [[ ! -f "$source_path" ]]; then
    echo "Error: node config source not found: $source_path" >&2
    return 1
  fi

  # iOS: bundled from the project root (see project.pbxproj -> ../nodely_node.json).
  cp "$source_path" "$project_dir/nodely_node.json"

  # Android: copied from assets at runtime (see client.ts).
  local android_assets="$project_dir/android/app/src/main/assets"
  if [[ -d "$android_assets" ]]; then
    cp "$source_path" "$android_assets/nodely_node.json"
  fi

  echo "Selected '$network' network (from $source_file)."
}
