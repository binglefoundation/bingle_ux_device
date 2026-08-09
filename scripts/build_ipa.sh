#!/usr/bin/env bash
set -euo pipefail
#
# Build a signed, standalone iOS .ipa (development-signed) that can be
# installed on registered devices without rebuilding each time.
#
# The archive is a Release build, so it embeds the JS bundle and the selected
# network's node config — no Metro and no rebuild needed to install it. Produce
# it once, then `--install` it onto as many registered devices as you like.
#
# Usage:
#   bash scripts/build_ipa.sh [--mainnet|--testnet|--network mainnet|testnet]
#                             [--install <udid>]... [--install-all]
#
# The network selection (default: mainnet) picks which node config is bundled;
# --mainnet / --testnet are accepted as shorthands. The .ipa is written to
# deliverables/bingle_ios_<version>_<network>.ipa.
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
INSTALL_UDIDS=()
INSTALL_ALL=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mainnet) NETWORK="mainnet" ;;
    --testnet) NETWORK="testnet" ;;
    --network) shift; NETWORK="${1:-}" ;;
    --network=*) NETWORK="${1#*=}" ;;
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

# The .xcworkspace only exists after pods are installed.
if [[ ! -d "$WORKSPACE" ]]; then
  echo "Error: $WORKSPACE not found. Run 'npm run setup' (or 'npm run pod-install') first." >&2
  exit 1
fi

VERSION="$(node -p "require('$PROJECT_DIR/package.json').version")"

# Bundle the selected network's node config before archiving so it is baked
# into the Release build.
source "$SCRIPT_DIR/select_network.sh"
select_network "$NETWORK" "$PROJECT_DIR"

# Build artifacts go under tmp/ (gitignored); only the final .ipa is published.
BUILD_DIR="$PROJECT_DIR/tmp/ipa-build"
ARCHIVE_PATH="$BUILD_DIR/bingle_ux.xcarchive"
EXPORT_DIR="$BUILD_DIR/export"
EXPORT_OPTIONS="$BUILD_DIR/ExportOptions.plist"
DELIVERABLES_DIR="$PROJECT_DIR/deliverables"
IPA_NAME="bingle_ios_${VERSION}_${NETWORK}.ipa"
IPA_PATH="$DELIVERABLES_DIR/$IPA_NAME"

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR" "$DELIVERABLES_DIR"

# Development export options. A development-signed build gets aps-environment
# 'development' (sandbox APNs), which matches the notify gateway's sandbox push
# target; an Ad Hoc / distribution build would be 'production' and its tokens
# would be rejected as BadDeviceToken. Automatic signing lets Xcode manage the
# development profile; it still installs only on devices whose UDIDs are in it.
cat > "$EXPORT_OPTIONS" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>development</string>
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

echo "Archiving $SCHEME (Release, $NETWORK)..."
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

echo "Exporting signed .ipa (development)..."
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
echo "Done. To install later on a registered device:"
echo "  xcrun devicectl device install app --device <UDID> \"$IPA_PATH\""
