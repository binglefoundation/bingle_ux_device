#!/usr/bin/env bash
#
# Shared helper: materialise the canonical node config the app bundles.
#
# The app always loads a network-agnostic `nodely_node.json`; this helper copies
# the selected mainnet/testnet source onto that name at the project root, which
# both the iOS bundle and the Android generated assets are built from. Source it
# and call:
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

  # Both platforms bundle from the project root: iOS via project.pbxproj
  # (../nodely_node.json, ../application_build_config.json), Android via the
  # copyNodeConfigToGeneratedAssets task in android/app/build.gradle.
  cp "$source_path" "$project_dir/nodely_node.json"
  cp "$build_config_path" "$project_dir/application_build_config.json"

  # Remove copies older versions of this helper wrote into the Android source
  # assets, which would clash with the generated assets.
  rm -f "$android_assets/nodely_node.json" "$android_assets/application_build_config.json" "$android_assets/nodely_staging_testnet_node.json"

  echo "Selected '$network' network (node: $source_file, build config: $build_config_source)."
}
