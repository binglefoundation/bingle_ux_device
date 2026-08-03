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
  local alerts_source

  # The alert (notify gateway) config is keyed by deployment environment, not
  # network: testnet builds ship the staging stack, mainnet builds the deployed
  # stack. Kept parallel to the node config so both are materialised together.
  case "$network" in
    testnet)
      source_file="nodely_staging_testnet_node.json"
      alerts_source="alerts_staging.json"
      ;;
    mainnet)
      source_file="nodely_deployed_mainnet_node.json"
      alerts_source="alerts_deployed.json"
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

  local alerts_path="$project_dir/$alerts_source"
  if [[ ! -f "$alerts_path" ]]; then
    echo "Error: alerts config source not found: $alerts_path" >&2
    return 1
  fi

  local android_assets="$project_dir/android/app/src/main/assets"

  # iOS: bundled from the project root (see project.pbxproj -> ../nodely_node.json
  # and ../alerts.json).
  cp "$source_path" "$project_dir/nodely_node.json"
  cp "$alerts_path" "$project_dir/alerts.json"

  # Android: copied from assets at runtime (see client.ts / alertsConfig.ts).
  if [[ -d "$android_assets" ]]; then
    cp "$source_path" "$android_assets/nodely_node.json"
    cp "$alerts_path" "$android_assets/alerts.json"
  fi

  echo "Selected '$network' network (node: $source_file, alerts: $alerts_source)."
}
