#!/usr/bin/env bash
set -euo pipefail
#
# Build a signed, standalone iOS .ipa.
#
# The archive is a Release build, so it embeds the JS bundle and the selected
# network's config — no Metro and no rebuild needed to install it.
#
# The flavour is the product (issues bingle_ux_rn#106, bingle_ux_rn#111; see scripts/select_network.sh):
#   generic (default): "Bingle Client", self-funded, every option open.
#   another name under flavours/, or the path of a directory (bingle_ux_rn#227), which can be
#     outside this checkout.
#
# By default the build is development-signed (sandbox APNs) and can be
# installed with `--install` onto registered devices. It is written to
# deliverables/bingle_ios_<version>_<build>_<flavour>_<network>.ipa.
#
# --appstore signs the build for App Store Connect (production APNs). The flavour
# must allow it, with `appstore_signing` (bingle_ux_rn#228).
# Upload it with Transporter or Xcode Organizer; it can't be installed directly.
# It is written to deliverables/bingle_ios_<version>_<build>_<flavour>_<network>_appstore.ipa,
# and needs a checkout, and a flavour directory, with no uncommitted changes, so its
# build number names a real commit. A MainNet build is the release and the TestFlight beta. A TestNet
# build uses the staging stack, for internal TestFlight testing only (bingle_ux_rn#89):
# TestFlight is the only install that gets the sandbox App Store data the
# staging registration service accepts. Never submit it for review.
#
# --upload (with --appstore) then also uploads it to App Store Connect (issue
# bingle_ux_rn#118), using the Apple Account signed in to Xcode (Xcode > Settings > Accounts,
# with the App Manager or Admin role), so no password or API key is needed. The
# .ipa stays in deliverables/ either way. After the upload it sets the build's
# TestFlight "What to Test" from <version>.md in
# release_notes/, or in the directory --notes-dir names (bingle_ux_rn#228), with
# scripts/asc_notes.js, when ASC_KEY_ID and ASC_ISSUER_ID are set (bingle_ux_rn#175).
#
# The version is package.json `version` and the build number is the checkout's
# commit count (issue bingle_ux_rn#116; see scripts/select_network.sh). --build-number <n>
# overrides it, e.g. to upload a second build of the same commit.
#
# Usage:
#   bash scripts/build_ipa.sh [--mainnet|--testnet|--network mainnet|testnet]
#                             [--flavour <name>|<directory>] [--appstore [--upload]]
#                             [--notes-dir <directory>]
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

# The signing team is the flavour's (generic has none). Override it with DEVELOPMENT_TEAM=... if you
# use a different one (development signing only; see scripts/select_network.sh).
SCHEME="bingle_ux"
WORKSPACE="$PROJECT_DIR/ios/bingle_ux.xcworkspace"

NETWORK="mainnet"
FLAVOUR="generic"
SIGNING="development"
UPLOAD=false
BUILD_NUMBER=""
NOTES_DIR="$PROJECT_DIR/release_notes"
NOTES_DIR_GIVEN=false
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
    --upload) UPLOAD=true ;;
    --build-number) shift; BUILD_NUMBER="${1:-}" ;;
    --build-number=*) BUILD_NUMBER="${1#*=}" ;;
    --notes-dir) shift; NOTES_DIR="${1:-}"; NOTES_DIR_GIVEN=true ;;
    --notes-dir=*) NOTES_DIR="${1#*=}"; NOTES_DIR_GIVEN=true ;;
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

if $UPLOAD && [[ "$SIGNING" != "appstore" ]]; then
  echo "Error: --upload needs --appstore; only an App Store build can go to App Store Connect." >&2
  exit 1
fi

# A TestNet App Store build is for internal TestFlight testing against the
# staging stack (bingle_ux_rn#89); beta testers' accounts must be MainNet.
if [[ "$SIGNING" == "appstore" && "$NETWORK" != "mainnet" ]]; then
  echo "Warning: TestNet App Store build. Give it to internal TestFlight testers only, and never submit it for review." >&2
fi

if [[ "$SIGNING" == "appstore" ]] && { $INSTALL_ALL || [[ ${#INSTALL_UDIDS[@]} -gt 0 ]]; }; then
  echo "Error: an App Store build can't be installed directly; upload it to App Store Connect and use TestFlight." >&2
  exit 1
fi

# The default one may not exist; the notes are optional. One that was asked for must.
if $NOTES_DIR_GIVEN && [[ ! -d "$NOTES_DIR" ]]; then
  echo "Error: release notes directory not found: '$NOTES_DIR'." >&2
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

source "$SCRIPT_DIR/select_network.sh"
FLAVOUR_DIR="$(flavour_dir "$PROJECT_DIR" "$FLAVOUR")"

# Nor can it be built from a flavour that no commit holds (bingle_ux_rn#228). An ignored file
# doesn't show as a change, so each one the build reads must be tracked too.
if [[ "$SIGNING" == "appstore" ]]; then
  if ! FLAVOUR_CHANGES="$(git -C "$FLAVOUR_DIR" status --porcelain --untracked-files=all -- . 2>/dev/null)"; then
    echo "Error: an App Store build needs a flavour directory in a git checkout: $FLAVOUR_DIR" >&2
    exit 1
  fi
  if [[ -n "$FLAVOUR_CHANGES" ]]; then
    echo "Error: an App Store build needs a flavour directory with no uncommitted changes ($FLAVOUR_DIR):" >&2
    echo "$FLAVOUR_CHANGES" >&2
    exit 1
  fi
  # A file a flavour that extends another lacks is the base's, in this checkout,
  # which has no uncommitted changes.
  BASE_DIR="$(flavour_base_dir "$PROJECT_DIR" "$FLAVOUR")" || exit 1
  for flavour_file in flavour.json "environment_$NETWORK.json" terms.json; do
    if [[ -n "$BASE_DIR" && ! -e "$FLAVOUR_DIR/$flavour_file" ]]; then
      continue
    fi
    if ! git -C "$FLAVOUR_DIR" ls-files --error-unmatch -- "$flavour_file" >/dev/null 2>&1; then
      echo "Error: an App Store build needs $flavour_file committed in $FLAVOUR_DIR." >&2
      exit 1
    fi
  done
fi

# The same goes for its icons, if it has its own (bingle_ux_rn#229).
if [[ "$SIGNING" == "appstore" && -n "$(git -C "$FLAVOUR_DIR" ls-files --others --ignored --exclude-standard -- icons)" ]]; then
  echo "Error: an App Store build needs every file in $FLAVOUR_DIR/icons committed." >&2
  exit 1
fi

# Bundle the selected network's configs before archiving so they are baked
# into the Release build. This also validates the flavour and signing, sets
# the APNs environment the signing gives the app, and sets the version and
# build number.
select_network "$NETWORK" "$PROJECT_DIR" "$FLAVOUR" "$SIGNING" "$BUILD_NUMBER"
FLAVOUR="$(flavour_label "$PROJECT_DIR" "$FLAVOUR")"

read -r VERSION BUILD_NUMBER < <(node -e '
  const c = require(process.argv[1]);
  console.log(c.app_version, c.build_number);
' "$PROJECT_DIR/application_build_config.json")
TEAM_ID="$(sed -n 's/^BINGLE_DEVELOPMENT_TEAM = //p' "$PROJECT_DIR/ios/BuildFlavour.generated.xcconfig")"
if [[ -z "$TEAM_ID" ]]; then
  echo "Error: an .ipa needs a signing team, and the $FLAVOUR flavour has none. Set DEVELOPMENT_TEAM to your Apple team ID, or use your own flavour with its ios_team_id set. See 'Set your Apple team' in README.md." >&2
  exit 1
fi
echo "Version $VERSION, build $BUILD_NUMBER."

# Build artifacts go under tmp/ (gitignored); only the final .ipa is published.
BUILD_DIR="$PROJECT_DIR/tmp/ipa-build"
ARCHIVE_PATH="$BUILD_DIR/bingle_ux.xcarchive"
EXPORT_DIR="$BUILD_DIR/export"
EXPORT_OPTIONS="$BUILD_DIR/ExportOptions.plist"
DELIVERABLES_DIR="$PROJECT_DIR/deliverables"
if [[ "$SIGNING" == "appstore" ]]; then
  IPA_NAME="bingle_ios_${VERSION}_${BUILD_NUMBER}_${FLAVOUR}_${NETWORK}_appstore.ipa"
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
  <string>$TEAM_ID</string>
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

# Upload the same archive with Xcode's signed-in account. manageAppVersionAndBuildNumber
# is off so Xcode keeps the version and build number select_network set (bingle_ux_rn#116)
# instead of choosing its own.
if $UPLOAD; then
  UPLOAD_OPTIONS="$BUILD_DIR/UploadOptions.plist"
  cat > "$UPLOAD_OPTIONS" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>app-store-connect</string>
  <key>teamID</key>
  <string>$TEAM_ID</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>destination</key>
  <string>upload</string>
  <key>manageAppVersionAndBuildNumber</key>
  <false/>
  <key>uploadSymbols</key>
  <true/>
</dict>
</plist>
PLIST
  echo ""
  echo "Uploading $VERSION ($BUILD_NUMBER) to App Store Connect..."
  if ! xcodebuild -exportArchive \
    -archivePath "$ARCHIVE_PATH" \
    -exportOptionsPlist "$UPLOAD_OPTIONS" \
    -exportPath "$BUILD_DIR/upload" \
    -allowProvisioningUpdates; then
    echo "" >&2
    echo "Error: the upload failed (see xcodebuild's message above). Check that an Apple Account with the App Manager or Admin role is signed in to Xcode > Settings > Accounts, and that build $BUILD_NUMBER hasn't been uploaded before. The .ipa is still at $IPA_PATH to upload by hand." >&2
    exit 1
  fi

  # Set the build's "What to Test" from its release notes (bingle_ux_rn#175). The
  # upload has succeeded by now, so a missing key or notes file only warns.
  NOTES_ARGS=(--flavour "$FLAVOUR_DIR" --notes-dir "$NOTES_DIR" --version "$VERSION" --build "$BUILD_NUMBER")
  [[ "$NETWORK" == "testnet" ]] && NOTES_ARGS+=(--testnet)
  if [[ ! -f "$NOTES_DIR/$VERSION.md" ]]; then
    echo "No $NOTES_DIR/$VERSION.md, so no \"What to Test\" was set; draft it with scripts/release_notes.sh."
  elif [[ -z "${ASC_KEY_ID:-}" || -z "${ASC_ISSUER_ID:-}" ]]; then
    echo "ASC_KEY_ID and ASC_ISSUER_ID aren't set, so no \"What to Test\" was set. Once they are: node scripts/asc_notes.js $(printf "%q " "${NOTES_ARGS[@]}")"
  elif ! node "$SCRIPT_DIR/asc_notes.js" "${NOTES_ARGS[@]}"; then
    echo "Warning: the upload worked but \"What to Test\" wasn't set. Retry with: node scripts/asc_notes.js $(printf "%q " "${NOTES_ARGS[@]}")" >&2
  fi
fi

# Optionally install to devices. --install-all finds every paired device that is reachable.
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
        // A paired device that is idle reports tunnelState "disconnected";
        // the install opens the tunnel itself. Skip only unpaired or
        // unreachable ("unavailable") devices.
        if (c.pairingState === "paired" && c.tunnelState !== "unavailable" && h.udid) console.log(h.udid);
      }
    ' "$DEVICES_JSON" 2>/dev/null || true)
  fi
  if [[ ${#INSTALL_UDIDS[@]} -eq 0 ]]; then
    echo "Warning: --install-all found no paired, reachable devices." >&2
  fi
fi

# Try every device: a locked or sleeping one fails, and shouldn't stop the rest.
INSTALL_FAILED=()
if [[ ${#INSTALL_UDIDS[@]} -gt 0 ]]; then
  for udid in "${INSTALL_UDIDS[@]}"; do
    echo "Installing to device $udid..."
    if ! xcrun devicectl device install app --device "$udid" "$IPA_PATH"; then
      INSTALL_FAILED+=("$udid")
    fi
  done
fi

echo ""
if $UPLOAD; then
  echo "Done. Uploaded $VERSION ($BUILD_NUMBER). When App Store Connect has processed it, add it to a TestFlight group. (No export compliance question: Info.plist sets ITSAppUsesNonExemptEncryption to false.)"
elif [[ "$SIGNING" == "appstore" ]]; then
  echo "Done. Upload it to App Store Connect with Transporter (or Xcode Organizer), or rebuild with --upload, then distribute it with TestFlight."
else
  echo "Done. To install later on a registered device:"
  echo "  xcrun devicectl device install app --device <UDID> \"$IPA_PATH\""
fi

if [[ ${#INSTALL_FAILED[@]} -gt 0 ]]; then
  echo "" >&2
  echo "Install failed on ${#INSTALL_FAILED[@]} device(s). Unlock the device and keep it nearby, then retry:" >&2
  for udid in "${INSTALL_FAILED[@]}"; do
    echo "  xcrun devicectl device install app --device $udid \"$IPA_PATH\"" >&2
  done
  exit 1
fi
