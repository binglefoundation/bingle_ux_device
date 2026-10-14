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
  local build_config_source

  # The application build config (notify gateway etc.) is keyed by deployment
  # environment, not network: testnet builds ship the staging stack, mainnet
  # builds the deployed stack. Kept parallel to the node config so both are
  # materialised together.
  case "$network" in
    testnet)
      source_file="nodely_staging_testnet_node.json"
      build_config_source="application_build_config_staging.json"
      ;;
    mainnet)
      source_file="nodely_deployed_mainnet_node.json"
      build_config_source="application_build_config_deployed.json"
      ;;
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

  local build_config_path="$project_dir/$build_config_source"
  if [[ ! -f "$build_config_path" ]]; then
    echo "Error: application build config source not found: $build_config_path" >&2
    return 1
  fi

  local android_assets="$project_dir/android/app/src/main/assets"

  # iOS: bundled from the project root (see project.pbxproj -> ../nodely_node.json
  # and ../application_build_config.json).
  cp "$source_path" "$project_dir/nodely_node.json"
  cp "$build_config_path" "$project_dir/application_build_config.json"

  # Android: copied from assets at runtime (see client.ts /
  # applicationBuildConfig.ts).
  if [[ -d "$android_assets" ]]; then
    cp "$source_path" "$android_assets/nodely_node.json"
    cp "$build_config_path" "$android_assets/application_build_config.json"
  fi

  echo "Selected '$network' network (node: $source_file, build config: $build_config_source)."
}
