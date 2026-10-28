#!/usr/bin/env bash
set -euo pipefail
#
# Build a signed, standalone iOS .ipa.
#
# The archive is a Release build, so it embeds the JS bundle and the selected
# network's config — no Metro and no rebuild needed to install it.
#
# The flavour is the product (issues #106, #111; see scripts/select_network.sh):
#   generic (default): "Bingle Client", self-funded, every option open.
#   bingler: "Bingler", prepaid, every option locked to meet App Store
#     requirements.
#
# By default the build is development-signed (sandbox APNs) and can be
# installed with `--install` onto registered devices. It is written to
# deliverables/bingle_ios_<version>_<build>_<flavour>_<network>.ipa.
#
# --appstore signs a bingler MainNet build for App Store Connect (production
# APNs). Upload it with Transporter or Xcode Organizer; it can't be installed
# directly. It is written to deliverables/bingle_ios_<version>_<build>_private_overlaystore.ipa,
# and needs a checkout with no uncommitted changes, so its build number names a
# real commit.
#
# The version is package.json `version` and the build number is the checkout's
# commit count (issue #116; see scripts/select_network.sh). --build-number <n>
# overrides it, e.g. to upload a second build of the same commit.
#
# Usage:
#   bash scripts/build_ipa.sh [--mainnet|--testnet|--network mainnet|testnet]
#                             [--flavour generic|bingler] [--appstore]
#                             [--build-number <n>]
#                             [--install <udid>]... [--install-all]
#
# The network selection (default: mainnet) picks which node config is bundled;
# --mainnet / --testnet are accepted as shorthands.
#
# Development signing installs only on devices whose UDIDs are registered in the
# Apple Developer portal and included in the provisioning profile. List
# connected devices with: xcrun devicectl list devices

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Signing team. Override with DEVELOPMENT_TEAM=... if you use a different team.
DEVELOPMENT_TEAM="${DEVELOPMENT_TEAM:-TEAMID0000}"
SCHEME="bingle_ux"
WORKSPACE="$PROJECT_DIR/ios/bingle_ux.xcworkspace"

NETWORK="mainnet"
FLAVOUR="generic"
SIGNING="development"
BUILD_NUMBER=""
INSTALL_UDIDS=()
INSTALL_ALL=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mainnet) NETWORK="mainnet" ;;
    --testnet) NETWORK="testnet" ;;
    --network) shift; NETWORK="${1:-}" ;;
    --network=*) NETWORK="${1#*=}" ;;
    --flavour) shift; FLAVOUR="${1:-}" ;;
    --flavour=*) FLAVOUR="${1#*=}" ;;
    --appstore) SIGNING="appstore" ;;
    --build-number) shift; BUILD_NUMBER="${1:-}" ;;
    --build-number=*) BUILD_NUMBER="${1#*=}" ;;
    --install) shift; INSTALL_UDIDS+=("${1:-}") ;;
    --install-all) INSTALL_ALL=true ;;
    *) echo "Unknown argument: $1"; exit 1 ;;
  esac
  shift
done

if [[ "$NETWORK" != "mainnet" && "$NETWORK" != "testnet" ]]; then
  echo "Error: unknown network '$NETWORK' (expected 'mainnet' or 'testnet')." >&2
  exit 1
fi

if [[ "$SIGNING" == "appstore" ]] && { $INSTALL_ALL || [[ ${#INSTALL_UDIDS[@]} -gt 0 ]]; }; then
  echo "Error: an App Store build can't be installed directly; upload it to App Store Connect and use TestFlight." >&2
  exit 1
fi

# The .xcworkspace only exists after pods are installed.
if [[ ! -d "$WORKSPACE" ]]; then
  echo "Error: $WORKSPACE not found. Run 'npm run setup' (or 'npm run pod-install') first." >&2
  exit 1
fi

# An App Store build's number must name the commit it was built from.
if [[ "$SIGNING" == "appstore" && -n "$(git -C "$PROJECT_DIR" status --porcelain)" ]]; then
  echo "Error: an App Store build needs a checkout with no uncommitted changes:" >&2
  git -C "$PROJECT_DIR" status --short >&2
  exit 1
fi

# Bundle the selected network's configs before archiving so they are baked
# into the Release build. This also validates the flavour and signing, sets
# the APNs environment the signing gives the app, and sets the version and
# build number.
source "$SCRIPT_DIR/select_network.sh"
select_network "$NETWORK" "$PROJECT_DIR" "$FLAVOUR" "$SIGNING" "$BUILD_NUMBER"

read -r VERSION BUILD_NUMBER < <(node -e '
  const c = require(process.argv[1]);
  console.log(c.app_version, c.build_number);
' "$PROJECT_DIR/application_build_config.json")
echo "Version $VERSION, build $BUILD_NUMBER."

# Build artifacts go under tmp/ (gitignored); only the final .ipa is published.
BUILD_DIR="$PROJECT_DIR/tmp/ipa-build"
ARCHIVE_PATH="$BUILD_DIR/bingle_ux.xcarchive"
EXPORT_DIR="$BUILD_DIR/export"
EXPORT_OPTIONS="$BUILD_DIR/ExportOptions.plist"
DELIVERABLES_DIR="$PROJECT_DIR/deliverables"
if [[ "$SIGNING" == "appstore" ]]; then
  IPA_NAME="bingle_ios_${VERSION}_${BUILD_NUMBER}_${FLAVOUR}_appstore.ipa"
  EXPORT_METHOD="app-store-connect"
else
  IPA_NAME="bingle_ios_${VERSION}_${BUILD_NUMBER}_${FLAVOUR}_${NETWORK}.ipa"
  EXPORT_METHOD="development"
fi
IPA_PATH="$DELIVERABLES_DIR/$IPA_NAME"

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR" "$DELIVERABLES_DIR"

# Export options. A development-signed build gets aps-environment 'development'
# (sandbox APNs), matching the `env: sandbox` select_network writes for it. An
# App Store Connect export gets 'production', matching `env: production`; the
# notify gateway must target production APNs for those tokens. Automatic
# signing lets Xcode manage the profiles; a development build still installs
# only on devices whose UDIDs are in its profile.
cat > "$EXPORT_OPTIONS" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>$EXPORT_METHOD</string>
  <key>teamID</key>
  <string>$DEVELOPMENT_TEAM</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>stripSwiftSymbols</key>
  <true/>
  <key>compileBitcode</key>
  <false/>
  <key>destination</key>
  <string>export</string>
</dict>
</plist>
PLIST

echo "Archiving $SCHEME $VERSION ($BUILD_NUMBER) (Release, $NETWORK, $FLAVOUR, $SIGNING signing)..."
xcodebuild \
  -quiet \
  -workspace "$WORKSPACE" \
  -scheme "$SCHEME" \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -archivePath "$ARCHIVE_PATH" \
  -allowProvisioningUpdates \
  archive

echo "Exporting signed .ipa ($EXPORT_METHOD)..."
xcodebuild -exportArchive \
  -quiet \
  -archivePath "$ARCHIVE_PATH" \
  -exportOptionsPlist "$EXPORT_OPTIONS" \
  -exportPath "$EXPORT_DIR" \
  -allowProvisioningUpdates

# xcodebuild names the exported .ipa after the scheme/product; move it to the
# canonical deliverables name.
EXPORTED_IPA="$(find "$EXPORT_DIR" -maxdepth 1 -name '*.ipa' | head -n 1)"
if [[ -z "$EXPORTED_IPA" ]]; then
  echo "Error: export produced no .ipa in $EXPORT_DIR." >&2
  exit 1
fi
mv -f "$EXPORTED_IPA" "$IPA_PATH"

echo ""
echo "Built: $IPA_PATH"

# Optionally install to devices. --install-all discovers connected devices.
if $INSTALL_ALL; then
  DEVICES_JSON="$BUILD_DIR/devices.json"
  xcrun devicectl list devices --json-output "$DEVICES_JSON" >/dev/null 2>&1 || true
  if [[ -f "$DEVICES_JSON" ]]; then
    while IFS= read -r udid; do
      [[ -n "$udid" ]] && INSTALL_UDIDS+=("$udid")
    done < <(node -e '
      const d = require(process.argv[1]);
      const devs = (d.result && d.result.devices) || [];
      for (const dev of devs) {
        const c = dev.connectionProperties || {};
        const h = dev.hardwareProperties || {};
        if (c.tunnelState === "connected" && h.udid) console.log(h.udid);
      }
    ' "$DEVICES_JSON" 2>/dev/null || true)
  fi
  if [[ ${#INSTALL_UDIDS[@]} -eq 0 ]]; then
    echo "Warning: --install-all found no connected devices." >&2
  fi
fi

if [[ ${#INSTALL_UDIDS[@]} -gt 0 ]]; then
  for udid in "${INSTALL_UDIDS[@]}"; do
    echo "Installing to device $udid..."
    xcrun devicectl device install app --device "$udid" "$IPA_PATH"
  done
fi

echo ""
if [[ "$SIGNING" == "appstore" ]]; then
  echo "Done. Upload it to App Store Connect with Transporter (or Xcode Organizer), then distribute it with TestFlight."
else
  echo "Done. To install later on a registered device:"
  echo "  xcrun devicectl device install app --device <UDID> \"$IPA_PATH\""
fi
