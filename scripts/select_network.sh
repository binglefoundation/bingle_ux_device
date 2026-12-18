#!/usr/bin/env bash
#
# Shared helper: materialise the canonical configs the app bundles.
#
# The app always loads a network-agnostic `nodely_node.json` and
# `application_build_config.json`; this helper writes both at the project root,
# which both the iOS bundle and the Android generated assets are built from.
# Source it and call:
#
#   select_network <mainnet|testnet> <project_dir> [flavour] [development|appstore] [build_number]
#
# The network defaults to mainnet, the flavour to generic and the signing to
# development.
#
# The flavour is the product (issues bingle_ux_rn#106, bingle_ux_rn#111), given as a directory (bingle_ux_rn#227): the
# name of one under flavours/, or a path, which contains a "/" and can be outside
# the checkout. A relative path is resolved against the current directory. Its name
# labels the build. The generic one is "Bingle Client", with self-funded accounts and
# every setting open. A flavour for the App Store has prepaid accounts and every
# setting locked, to meet its requirements.
# Any flavour runs on either network, on a simulator or a device.
#
# The signing is how the build is distributed, and sets the APNs environment
# (`env`): development signing (simulators, run:ios, a development .ipa) uses
# sandbox APNs, and an App Store Connect upload uses production. Only a flavour
# with `appstore_signing` true can be signed for the App Store: MainNet for release and beta testers,
# TestNet for internal TestFlight testing against the staging stack (bingle_ux_rn#89).
#
# The application build config is two files merged:
#   - environment_<testnet|mainnet>.json in the flavour directory: the deployment
#     environment's endpoints and values (testnet builds ship the staging stack,
#     mainnet builds the deployed stack);
#   - flavour.json in the flavour directory: the app name, the app
#     IDs (iOS bundle ID and Android application ID), the funding mode
#     (prepaid or self-funded), and every messaging and safety policy.
# A key may be in only one of the two files, and neither sets `env`.
#
# A flavour's flavour.json may say `"extends": "generic"` (or the name of another
# flavour under flavours/) and hold only the keys it changes, such as the app name,
# bundle ID and team. The base supplies the rest, and the files the directory lacks:
# environment files merge key by key, the flavour's own on top, and terms.json is
# the flavour's own or the base's, whole (see flavour_files.js). The checks above
# apply to the merged result. A flavour without `extends` is used as it is.
#
# The flavour's iOS bundle ID is also written to ios/BuildFlavour.generated.xcconfig,
# which the Xcode project includes.
#
# The flavour's Terms of Use, terms.json in its directory, are checked and copied
# to application_terms.json (bingle_ux_rn#224), which Metro bundles.
#
# The signing settings (bingle_ux_rn#228) are flavour.json's `ios_team_id`, the Apple team, and
# `appstore_signing`. They stay out of the merged config, which the app bundles. The
# team goes to the generated xcconfig as BINGLE_DEVELOPMENT_TEAM. DEVELOPMENT_TEAM in
# the environment overrides it, but not for the App Store. With neither there is no
# team, which is enough for a simulator.
#
# The app's entitlements (bingle_ux_rn#226) follow the settings that use them: push when
# `push_registration` is on, App Attest unless `funding_mode` is self_funded (the
# app treats any other as prepaid), and Declared Age Range when `age_restrictions` is
# true (#54). Every app has the app group. The generated xcconfig
# names the file in ios/bingle_ux as BINGLE_ENTITLEMENTS.
#
# The flavour's look (bingle_ux_rn#229) is optional: colours in flavour.json (see flavour_theme.js),
# and its own app icons in icons/ (see flavour_icons.js). The generated xcconfig names
# the icon as BINGLE_APP_ICON.
#
# Everything it writes is gitignored, so a flavour from outside the checkout leaves
# no uncommitted changes.
#
# The store version and build number (issue bingle_ux_rn#116) are added to the merged config
# (`app_version`, `build_number`) and the generated xcconfig
# (BINGLE_MARKETING_VERSION, BINGLE_BUILD_NUMBER), for both platforms:
#   - the version is package.json `version`, which tracks bingle_core;
#   - the build number is the commit count of the checkout (it goes up with every
#     merge), or the build_number argument when given. Outside a git checkout it
#     is 1, except for App Store signing, which needs a real one.

# Print the absolute directory of a flavour: a name under flavours/, or a path.
flavour_dir() {
  local project_dir="$1"
  local flavour="$2"
  local dir="$flavour"
  if [[ "$flavour" != */* ]]; then
    dir="$project_dir/flavours/$flavour"
  fi
  if [[ -z "$flavour" || "$flavour" == "." || "$flavour" == ".." || ! -d "$dir" ]]; then
    echo "Error: unknown flavour '$flavour' (expected 'generic', another name under flavours/, or the path of a flavour directory, containing a '/')." >&2
    return 1
  fi
  (CDPATH='' cd -- "$dir" && pwd -P)
}

# Print the name that labels a flavour's builds, which is part of a file name.
flavour_label() {
  local dir
  dir="$(flavour_dir "$1" "$2")" || return 1
  local label="${dir##*/}"
  if [[ ! "$label" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
    echo "Error: flavour directory name '$label' may hold only letters, digits, '.', '_' and '-', and starts with a letter or digit." >&2
    return 1
  fi
  printf '%s\n' "$label"
}

# Print the directory of the flavour a flavour extends, or nothing if it extends none.
flavour_base_dir() {
  local dir scripts_dir
  dir="$(flavour_dir "$1" "$2")" || return 1
  scripts_dir="$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)" || return 1
  node -e '
    const [scriptsDir, flavourDir, flavoursDir] = process.argv.slice(1);
    try {
      const { base } = require(`${scriptsDir}/flavour_files.js`).loadFlavour(flavourDir, flavoursDir);
      if (base !== null) console.log(base.dir);
    } catch (error) {
      console.error(`Error: ${error.message}.`);
      process.exit(1);
    }
  ' "$scripts_dir" "$dir" "$1/flavours"
}

select_network() {
  local network="${1:-mainnet}"
  local project_dir="$2"
  local flavour="${3:-generic}"
  local signing="${4:-development}"
  local build_number="${5:-}"
  local source_file

  case "$network" in
    testnet)
      source_file="nodely_staging_testnet_node.json"
      ;;
    mainnet)
      source_file="nodely_deployed_mainnet_node.json"
      ;;
    *)
      echo "Error: unknown network '$network' (expected 'mainnet' or 'testnet')." >&2
      return 1
      ;;
  esac

  local dir label
  dir="$(flavour_dir "$project_dir" "$flavour")" || return 1
  label="$(flavour_label "$project_dir" "$flavour")" || return 1

  case "$signing" in
    development|appstore) ;;
    *)
      echo "Error: unknown signing '$signing' (expected 'development' or 'appstore')." >&2
      return 1
      ;;
  esac

  local source_path="$project_dir/$source_file"
  if [[ ! -f "$source_path" ]]; then
    echo "Error: node config source not found: $source_path" >&2
    return 1
  fi

  if [[ -n "$build_number" ]]; then
    if [[ ! "$build_number" =~ ^[1-9][0-9]{0,8}$ ]]; then
      echo "Error: build number '$build_number' is not a positive integer below 1000000000." >&2
      return 1
    fi
  elif build_number="$(git -C "$project_dir" rev-list --count HEAD 2>/dev/null)"; then
    :
  elif [[ "$signing" == "appstore" ]]; then
    echo "Error: $project_dir is not a git checkout; pass a build number for App Store signing." >&2
    return 1
  else
    build_number=1
  fi

  local scripts_dir
  scripts_dir="$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)" || return 1

  # Merge before copying anything, so a bad merge leaves the previous configs in place.
  # It prints the directory of the flavour this one extends, if any.
  local base_dir
  base_dir="$(node -e '
    const fs = require("fs");
    const path = require("path");
    const [scriptsDir, flavourDir, network, flavoursDir, outPath, signing, xcconfigPath, packagePath, buildNumber, termsOutPath, label] = process.argv.slice(1);
    let files, environment, environmentPath, termsPath;
    try {
      files = require(path.join(scriptsDir, "flavour_files.js")).loadFlavour(flavourDir, flavoursDir);
      ({ config: environment, source: environmentPath } = files.environment(network));
      termsPath = files.termsPath();
    } catch (error) {
      console.error(`Error: ${error.message}.`);
      process.exit(1);
    }
    const { flavour, flavourSource: flavourPath } = files;
    const teamPattern = /^[A-Z0-9]{10}$/;
    const { ios_team_id: flavourTeam = "", appstore_signing: appstoreSigning = false, ...appConfig } = flavour;
    if (flavourTeam !== "" && (typeof flavourTeam !== "string" || !teamPattern.test(flavourTeam))) {
      console.error(`Error: ios_team_id in ${flavourPath} is not an Apple team ID.`);
      process.exit(1);
    }
    if (typeof appstoreSigning !== "boolean") {
      console.error(`Error: appstore_signing in ${flavourPath} must be true or false.`);
      process.exit(1);
    }
    for (const key of ["ios_team_id", "appstore_signing"]) {
      if (key in environment) {
        console.error(`Error: ${key} is set in ${environmentPath}; it belongs in ${flavourPath}.`);
        process.exit(1);
      }
    }
    const team = process.env.DEVELOPMENT_TEAM || flavourTeam;
    if (team !== "" && !teamPattern.test(team)) {
      console.error("Error: DEVELOPMENT_TEAM is not an Apple team ID.");
      process.exit(1);
    }
    if (signing === "appstore") {
      if (!appstoreSigning) {
        console.error(`Error: the ${label} flavour can\u0027t be signed for the App Store; set appstore_signing to true in ${flavourPath}.`);
        process.exit(1);
      }
      if (flavourTeam === "") {
        console.error(`Error: App Store signing needs ios_team_id in ${flavourPath}.`);
        process.exit(1);
      }
      if (team !== flavourTeam) {
        console.error(`Error: DEVELOPMENT_TEAM (${team}) is not the ${label} flavour team (${flavourTeam}); unset it for App Store signing.`);
        process.exit(1);
      }
    }
    const generated = {
      env: "it comes from the signing",
      app_version: "it comes from package.json",
      build_number: "it comes from the checkout",
    };
    for (const [file, config] of [[environmentPath, environment], [flavourPath, flavour]]) {
      for (const [key, source] of Object.entries(generated)) {
        if (key in config) {
          console.error(`Error: ${key} is set in ${file}; ${source}.`);
          process.exit(1);
        }
      }
    }
    // Apple allows up to three integers for the store version.
    const appVersion = JSON.parse(fs.readFileSync(packagePath, "utf8")).version;
    if (typeof appVersion !== "string" || !/^\d+(\.\d+){0,2}$/.test(appVersion)) {
      console.error(`Error: version in ${packagePath} must be up to three integers, e.g. 0.3.26.`);
      process.exit(1);
    }
    const both = Object.keys(flavour).filter(key => key in environment);
    if (both.length > 0) {
      console.error(`Error: ${both.join(", ")} set in both ${environmentPath} and ${flavourPath}.`);
      process.exit(1);
    }
    const merged = {
      ...environment,
      ...appConfig,
      env: signing === "appstore" ? "production" : "sandbox",
      app_version: appVersion,
      build_number: Number(buildNumber),
    };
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
    // A misspelt value would otherwise quietly change the entitlements.
    const choices = {
      push_registration: ["on", "off", undefined],
      funding_mode: ["prepaid", "self_funded", undefined],
      age_restrictions: [true, false, undefined],
    };
    for (const [key, values] of Object.entries(choices)) {
      if (!values.includes(merged[key])) {
        console.error(`Error: ${key} in ${flavourPath} is ${JSON.stringify(merged[key])}; expected ${values.slice(0, -1).join(" or ")}.`);
        process.exit(1);
      }
    }
    // An unused service is null. A build that needs a missing one is refused.
    const services = {
      registrar_url: [merged.funding_mode !== "self_funded", "a prepaid flavour registers accounts through it"],
      notify_gateway_url: [merged.push_registration === "on", "push_registration is on"],
    };
    for (const [key, [needed, reason]] of Object.entries(services)) {
      const url = merged[key] ?? null;
      if (url === null && needed) {
        console.error(`Error: ${key} is missing from ${environmentPath}; ${reason}.`);
        process.exit(1);
      }
      if (url !== null && (typeof url !== "string" || !/^https:\/\/[^\s\/]+\S*$/.test(url))) {
        console.error(`Error: ${key} in ${environmentPath} must be an https URL, or null for none.`);
        process.exit(1);
      }
    }
    const entitlements = [
      "bingle_ux",
      ...(merged.push_registration === "on" ? ["push"] : []),
      ...(merged.funding_mode !== "self_funded" ? ["attest"] : []),
      ...(merged.age_restrictions === true ? ["age"] : []),
    ].join("_");
    const colourError = require(path.join(scriptsDir, "flavour_theme.js")).themeError(merged);
    if (colourError !== null) {
      console.error(`Error: ${colourError}, in ${flavourPath}.`);
      process.exit(1);
    }
    let icons;
    try {
      icons = require(path.join(scriptsDir, "flavour_icons.js")).prepareIcons(files.iconsDir(), merged.icon_background);
    } catch (error) {
      console.error(`Error: app icons: ${error.message}.`);
      process.exit(1);
    }
    // The terms are a contract, so a flavour with none, or with broken ones, has
    // no fallback to the terms of another app.
    const termsText = fs.readFileSync(termsPath, "utf8");
    const text = value => typeof value === "string" && value.trim() !== "";
    const link = value => text(value) && value.startsWith("https://");
    const texts = value => value === undefined || (Array.isArray(value) && value.every(text));
    const termsChecks = {
      id: text,
      accepts_records_without_id: value => value === undefined || typeof value === "boolean",
      version: value => Number.isInteger(value) && value > 0,
      title: text,
      terms_url: link,
      privacy_url: value => value === null || link(value),
      sections: value => Array.isArray(value) && value.length > 0 && value.every(section =>
        section !== null && typeof section === "object" &&
        (section.heading === undefined || text(section.heading)) &&
        [section.paragraphs, section.bullets, section.closing].every(texts) &&
        [section.paragraphs, section.bullets].some(part => part !== undefined && part.length > 0)),
    };
    let terms;
    try {
      terms = JSON.parse(termsText);
    } catch (error) {
      console.error(`Error: ${termsPath} is not valid JSON: ${error.message}`);
      process.exit(1);
    }
    for (const [key, valid] of Object.entries(termsChecks)) {
      if (terms === null || typeof terms !== "object" || !valid(terms[key])) {
        console.error(`Error: ${key} in ${termsPath} is missing or not valid.`);
        process.exit(1);
      }
    }
    icons.write(path.dirname(outPath));
    fs.writeFileSync(termsOutPath, termsText);
    fs.writeFileSync(outPath, JSON.stringify(merged, null, 2) + "\n");
    fs.mkdirSync(path.dirname(xcconfigPath), { recursive: true });
    fs.writeFileSync(xcconfigPath, [
      `// Written by scripts/select_network.sh from the ${label} flavour and package.json; do not edit.`,
      `BINGLE_BUNDLE_ID = ${merged.ios_bundle_id}`,
      `BINGLE_DEVELOPMENT_TEAM = ${team}`,
      `BINGLE_APP_ICON = ${icons.name}`,
      `BINGLE_ENTITLEMENTS = ${entitlements}`,
      `BINGLE_MARKETING_VERSION = ${merged.app_version}`,
      `BINGLE_BUILD_NUMBER = ${merged.build_number}`,
      "",
    ].join("\n"));
    if (files.base !== null) console.log(files.base.dir);
  ' "$scripts_dir" "$dir" "$network" "$project_dir/flavours" "$project_dir/application_build_config.json" "$signing" "$project_dir/ios/BuildFlavour.generated.xcconfig" "$project_dir/package.json" "$build_number" "$project_dir/application_terms.json" "$label")" || return 1

  local android_assets="$project_dir/android/app/src/main/assets"

  # Both platforms bundle from the project root: iOS via project.pbxproj
  # (../nodely_node.json, ../application_build_config.json), Android via the
  # copyNodeConfigToGeneratedAssets task in android/app/build.gradle.
  cp "$source_path" "$project_dir/nodely_node.json"

  # Remove copies older versions of this helper wrote into the Android source
  # assets, which would clash with the generated assets.
  rm -f "$android_assets/nodely_node.json" "$android_assets/application_build_config.json" "$android_assets/nodely_staging_testnet_node.json"

  echo "Selected '$network' network, '$label' flavour, $signing signing, build $build_number (node: $source_file, flavour: $dir${base_dir:+, extending $base_dir})."
  if grep -q '^BINGLE_DEVELOPMENT_TEAM = $' "$project_dir/ios/BuildFlavour.generated.xcconfig"; then
    echo "No Apple team is set, so on iOS this can run only on a simulator. See 'Set your Apple team' in README.md."
  fi
}
