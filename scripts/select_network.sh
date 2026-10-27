#!/usr/bin/env bash
#
# Shared helper: materialise the canonical configs the app bundles.
#
# The app always loads a network-agnostic `nodely_node.json` and
# `application_build_config.json`; this helper writes both at the project root,
# which both the iOS bundle and the Android generated assets are built from.
# Source it and call:
#
#   select_network <mainnet|testnet> <project_dir> [appstore|development] [prepaid|self_funded]
#
# The network defaults to mainnet and the flavour to development (issue #106).
#
# The application build config is two files merged:
#   - application_build_config_<staging|deployed>.json: the deployment
#     environment's endpoints and values (testnet builds ship the staging stack,
#     mainnet builds the deployed stack);
#   - application_build_flavour_<appstore|development>.json: the app name, the
#     app IDs (iOS bundle ID and Android application ID), the funding mode
#     (prepaid or self-funded), the APNs environment, and every messaging and
#     safety policy. A key may be in only one of the two files.
# The flavour's iOS bundle ID is also written to ios/BuildFlavour.generated.xcconfig,
# which the Xcode project includes (issue #111). A prepaid build always takes the
# App Store flavour's app IDs: its App Attest key and AppTransaction carry the
# bundle ID, and the registration service accepts only the App Store one. It
# keeps its own flavour's name, so a development build is always "Bingle Client".
# The App Store flavour is MainNet-only and always prepaid. A development build
# may override its funding mode (e.g. prepaid on TestNet, to test app-store
# registration against staging).

select_network() {
  local network="${1:-mainnet}"
  local project_dir="$2"
  local flavour="${3:-development}"
  local funding="${4:-}"
  local source_file
  local build_config_source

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

  case "$flavour" in
    appstore)
      if [[ "$network" != "mainnet" ]]; then
        echo "Error: the App Store flavour is MainNet only (got '$network')." >&2
        return 1
      fi
      if [[ -n "$funding" ]]; then
        echo "Error: the App Store flavour is always prepaid; --funding applies to development builds only." >&2
        return 1
      fi
      ;;
    development) ;;
    *)
      echo "Error: unknown flavour '$flavour' (expected 'appstore' or 'development')." >&2
      return 1
      ;;
  esac

  case "$funding" in
    ''|prepaid|self_funded) ;;
    *)
      echo "Error: unknown funding mode '$funding' (expected 'prepaid' or 'self_funded')." >&2
      return 1
      ;;
  esac

  local source_path="$project_dir/$source_file"
  if [[ ! -f "$source_path" ]]; then
    echo "Error: node config source not found: $source_path" >&2
    return 1
  fi

  local build_config_path="$project_dir/$build_config_source"
  local flavour_path="$project_dir/application_build_flavour_${flavour}.json"
  local config_file
  for config_file in "$build_config_path" "$flavour_path"; do
    if [[ ! -f "$config_file" ]]; then
      echo "Error: application build config source not found: $config_file" >&2
      return 1
    fi
  done

  # Merge before copying anything, so a bad merge leaves the previous configs in place.
  node -e '
    const fs = require("fs");
    const path = require("path");
    const [environmentPath, flavourPath, outPath, funding, xcconfigPath, appstorePath] = process.argv.slice(1);
    const environment = JSON.parse(fs.readFileSync(environmentPath, "utf8"));
    const flavour = JSON.parse(fs.readFileSync(flavourPath, "utf8"));
    const both = Object.keys(flavour).filter(key => key in environment);
    if (both.length > 0) {
      console.error(`Error: ${both.join(", ")} set in both ${environmentPath} and ${flavourPath}.`);
      process.exit(1);
    }
    const merged = { ...environment, ...flavour };
    if (funding) {
      merged.funding_mode = funding;
    }
    if (merged.funding_mode === "prepaid" && flavourPath !== appstorePath) {
      const appstore = JSON.parse(fs.readFileSync(appstorePath, "utf8"));
      merged.ios_bundle_id = appstore.ios_bundle_id;
      merged.android_application_id = appstore.android_application_id;
    }
    const ids = {
      ios_bundle_id: /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/,
      android_application_id: /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/,
    };
    for (const [key, pattern] of Object.entries(ids)) {
      if (typeof merged[key] !== "string" || !pattern.test(merged[key])) {
        console.error(`Error: ${key} in ${flavourPath} is missing or not a valid app ID.`);
        process.exit(1);
      }
    }
    if (typeof merged.app_name !== "string" || merged.app_name.trim() === "") {
      console.error(`Error: app_name in ${flavourPath} is missing or blank.`);
      process.exit(1);
    }
    fs.writeFileSync(outPath, JSON.stringify(merged, null, 2) + "\n");
    fs.mkdirSync(path.dirname(xcconfigPath), { recursive: true });
    fs.writeFileSync(xcconfigPath, `// Written by scripts/select_network.sh from ${path.basename(flavourPath)}; do not edit.\nBINGLE_BUNDLE_ID = ${merged.ios_bundle_id}\n`);
  ' "$build_config_path" "$flavour_path" "$project_dir/application_build_config.json" "$funding" "$project_dir/ios/BuildFlavour.generated.xcconfig" "$project_dir/application_build_flavour_appstore.json" || return 1

  local android_assets="$project_dir/android/app/src/main/assets"

  # Both platforms bundle from the project root: iOS via project.pbxproj
  # (../nodely_node.json, ../application_build_config.json), Android via the
  # copyNodeConfigToGeneratedAssets task in android/app/build.gradle.
  cp "$source_path" "$project_dir/nodely_node.json"

  # Remove copies older versions of this helper wrote into the Android source
  # assets, which would clash with the generated assets.
  rm -f "$android_assets/nodely_node.json" "$android_assets/application_build_config.json" "$android_assets/nodely_staging_testnet_node.json"

  echo "Selected '$network' network, '$flavour' flavour, funding: ${funding:-flavour default} (node: $source_file, build config: $build_config_source + application_build_flavour_${flavour}.json)."
}
